import { NextResponse } from 'next/server';
import { budgetEditorId, withBudgetTransaction } from '@/lib/budget-store';
import { isDashboardMonth } from '@/lib/personal-dashboard';
import { lastDay, reconcileActuals } from '@/lib/monthly-report';
import { closureState, loadMonthlyReport } from '@/lib/month-closures';
import { insertPostings, loadRuleAccounts, rebuildAmiSettlements } from '@/lib/budget-corrections';
import { planPostings, type BudgetInput } from '@/lib/budget-rules';

class ActionError extends Error {}
function failure(error: unknown) {
  if (error instanceof ActionError) return NextResponse.json({ success: false, error: error.message }, { status: 409 });
  return NextResponse.json({ success: false, error: error instanceof Error && !('code' in error) ? error.message :
    'Could not process the monthly report. Check the Stage 9 migration.' }, { status: 500 });
}
export async function GET(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
    const month = new URL(request.url).searchParams.get('month');
    if (!isDashboardMonth(month)) return NextResponse.json({ success: false, error: 'Choose a valid month.' }, { status: 400 });
    const data = await withBudgetTransaction(owner, async client => {
      const state = await closureState(client, owner);
      const current = await client.query("SELECT to_char(CURRENT_DATE, 'YYYY-MM') AS month");
      const closure = await client.query(
        'SELECT id, snapshot, actual_balances, closed_at FROM budget_month_closures ' +
        'WHERE owner_user_id = $1 AND month_start = $2::date AND reopened_at IS NULL', [owner, month + '-01']);
      const saved = closure.rows[0];
      const report = saved ? saved.snapshot : await loadMonthlyReport(client, owner, month);
      return { report, actuals: saved?.actual_balances ?? {}, closedAt: saved?.closed_at ?? null,
        next: state.next, latest: state.latest, first: state.first, current: current.rows[0].month as string,
        canClose: !saved && state.next === month && month < current.rows[0].month,
        canReopen: !!saved && state.latest === month };
    });
    return NextResponse.json({ success: true, month, ...data });
  } catch (error) { return failure(error); }
}
export async function POST(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
    const body = await request.json();
    if (!isDashboardMonth(body.month) || !['close', 'reopen'].includes(body.action))
      return NextResponse.json({ success: false, error: 'Choose a valid month and action.' }, { status: 400 });
    const month: string = body.month;
    await withBudgetTransaction(owner, async client => {
      const state = await closureState(client, owner);
      if (body.action === 'reopen') {
        if (state.latest !== month) throw new ActionError('Only the latest closed month can be reopened.');
        const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
        await client.query('UPDATE budget_month_closures SET reopened_at = now(), reopen_reason = $3 ' +
          'WHERE owner_user_id = $1 AND month_start = $2::date AND reopened_at IS NULL', [owner, month + '-01', reason]);
        return;
      }
      if (state.next !== month) throw new ActionError('Close months in order. Next month is ' + (state.next || 'unavailable') + '.');
      const past = await client.query("SELECT $1::date < date_trunc('month', CURRENT_DATE)::date AS past", [month + '-01']);
      if (!past.rows[0].past) throw new ActionError('Close the month after it has ended.');
      const end = lastDay(month);
      const accounts = await loadRuleAccounts(client, owner);
      const ami = accounts.find(a => a.kind === 'ami' && a.openingDate <= end);
      const father = accounts.find(a => a.kind === 'father' && a.openingDate <= end);
      if (ami) {
        const existing = await client.query(
          "SELECT id FROM budget_events WHERE owner_user_id = $1 AND kind = 'ami_settlement' AND effective_date = $2::date AND voided_at IS NULL", [owner, end]);
        if (!existing.rows.length) {
          const balance = await client.query(
            'SELECT COALESCE(sum(e.change_amount), 0)::text AS balance FROM budget_account_entries e ' +
            'JOIN budget_events v ON v.id = e.event_id WHERE e.account_id = $1 AND v.effective_date <= $2::date AND v.voided_at IS NULL', [ami.id, end]);
          if (!father && !/^0(?:\.0+)?$/.test(balance.rows[0].balance))
            throw new ActionError('Set up the Father account before settling the Ami balance.');
          if (father) {
            const input: BudgetInput = { kind: 'ami_settlement', date: end, description: 'Month-end Ami adjustment',
              amount: '', accountId: null, targetAccountId: null, categoryId: null, incomeKind: null, requestKey: '' };
            const postings = planPostings(input, accounts, balance.rows[0].balance);
            const event = await client.query(
              "INSERT INTO budget_events (owner_user_id, kind, effective_date, description, amount) VALUES ($1,'ami_settlement',$2::date,$3,$4::numeric) RETURNING id",
              [owner, end, input.description, balance.rows[0].balance]);
            await insertPostings(client, event.rows[0].id, postings);
            await rebuildAmiSettlements(client, owner);
          }
        }
      }
      const report = await loadMonthlyReport(client, owner, month);
      const actuals: Record<string, string> = {};
      if (body.actuals != null) {
        if (typeof body.actuals !== 'object' || Array.isArray(body.actuals)) throw new ActionError('Invalid actual balances.');
        for (const [id, value] of Object.entries(body.actuals)) {
          if (!/^\d+$/.test(id) || typeof value !== 'string' || !/^-?\d{1,24}(\.\d{1,2})?$/.test(value))
            throw new ActionError('Enter valid decimal actual balances.');
          actuals[id] = value;
        }
      }
      try { reconcileActuals(report.accounts, actuals); }
      catch (error) { throw new ActionError(error instanceof Error ? error.message : 'Balances do not reconcile.'); }
      await client.query('INSERT INTO budget_month_closures (owner_user_id, month_start, snapshot, actual_balances) ' +
        'VALUES ($1,$2::date,$3::jsonb,$4::jsonb)', [owner, month + '-01', JSON.stringify(report), JSON.stringify(actuals)]);
    });
    return NextResponse.json({ success: true });
  } catch (error) { return failure(error); }
}
