import { NextResponse } from 'next/server';
import { budgetEditorId, withBudgetTransaction } from '@/lib/budget-store';
import { buildFatherLedger, isLedgerMonth, type FatherEntry } from '@/lib/father-ledger';

export async function GET(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return NextResponse.json({ success: false, error: 'An editor account is required.' }, { status: 403 });
    const month = new URL(request.url).searchParams.get('month');
    if (!isLedgerMonth(month)) return NextResponse.json({ success: false, error: 'Choose a valid month.' }, { status: 400 });
    const { result, account } = await withBudgetTransaction(owner, async client => {
    const result = await client.query(
      'SELECT a.id AS account_id, a.name AS account_name, v.id, ' +
      "to_char(v.effective_date, 'YYYY-MM-DD') AS date, v.kind, v.description, " +
      'e.change_amount::text AS change, c.name AS category ' +
      'FROM budget_accounts a JOIN budget_account_entries e ON e.account_id = a.id ' +
      'JOIN budget_events v ON v.id = e.event_id LEFT JOIN categories c ON c.id = v.category_id ' +
      "WHERE a.owner_user_id = $1 AND a.kind = 'father' AND v.effective_date < ($2::date + interval '1 month') " +
      'ORDER BY v.effective_date, v.id', [owner, month + '-01']);
    const account = await client.query(
      "SELECT id, name FROM budget_accounts WHERE owner_user_id = $1 AND kind = 'father'", [owner]);
    return { result, account };
    });
    const entries: FatherEntry[] = result.rows.map(r => ({
      id: r.id, date: r.date, kind: r.kind, description: r.description, change: r.change, category: r.category
    }));
    return NextResponse.json({ success: true, month, account: account.rows[0] ?? null,
      ledger: buildFatherLedger(month, entries) });
  } catch {
    return NextResponse.json({ success: false, error: 'Could not load the Father ledger. Check the Stage 3 and 4 migrations.' }, { status: 500 });
  }
}
