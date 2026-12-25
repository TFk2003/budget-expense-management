import { NextResponse } from 'next/server';
import { budgetEditorId, withBudgetTransaction } from '@/lib/budget-store';
import { buildPersonalDashboard, isDashboardMonth, type DashboardAccount, type DashboardEvent } from '@/lib/personal-dashboard';

export async function GET(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
    const month = new URL(request.url).searchParams.get('month');
    if (!isDashboardMonth(month)) return NextResponse.json({ success: false, error: 'Choose a valid month.' }, { status: 400 });
    const data = await withBudgetTransaction(owner, async client => {
      const accountRows = await client.query(
        'SELECT a.id, a.name, a.kind, a.include_in_total, ' +
        'COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date < $2::date), 0)::text AS opening, ' +
        "COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date < ($2::date + interval '1 month')), 0)::text AS closing " +
        'FROM budget_accounts a LEFT JOIN budget_account_entries e ON e.account_id = a.id ' +
        'LEFT JOIN budget_events v ON v.id = e.event_id WHERE a.owner_user_id = $1 ' +
        "AND EXISTS (SELECT 1 FROM budget_account_entries oe JOIN budget_events ov ON ov.id = oe.event_id WHERE oe.account_id = a.id AND ov.kind = 'opening_balance' AND ov.effective_date < ($2::date + interval '1 month')) " +
        'GROUP BY a.id ORDER BY a.id', [owner, month + '-01']);
      const eventRows = await client.query(
        "SELECT v.id, to_char(v.effective_date, 'YYYY-MM-DD') AS date, v.kind, v.description, v.amount::text, " +
        'v.income_kind, c.name AS category FROM budget_events v LEFT JOIN categories c ON c.id = v.category_id ' +
        "WHERE v.owner_user_id = $1 AND v.effective_date >= $2::date AND v.effective_date < ($2::date + interval '1 month') " +
        "AND v.kind <> 'opening_balance' AND v.voided_at IS NULL ORDER BY v.effective_date DESC, v.id DESC", [owner, month + '-01']);
      const accounts: DashboardAccount[] = accountRows.rows.map(a => ({
        id: a.id, name: a.name, kind: a.kind, includeInTotal: a.include_in_total, opening: a.opening, closing: a.closing
      }));
      const events: DashboardEvent[] = eventRows.rows.map(e => ({
        id: e.id, date: e.date, kind: e.kind, description: e.description, amount: e.amount,
        category: e.category, incomeKind: e.income_kind
      }));
      return buildPersonalDashboard(month, accounts, events);
    });
    return NextResponse.json({ success: true, month, data });
  } catch {
    return NextResponse.json({ success: false, error: 'Could not load the dashboard. Check the Stage 3 and 4 migrations.' }, { status: 500 });
  }
}
