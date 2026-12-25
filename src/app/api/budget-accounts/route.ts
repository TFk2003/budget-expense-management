import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { assertOpenDates, ClosedPeriodError } from '@/lib/month-closures';
import { budgetEditorId, withBudgetTransaction } from '@/lib/budget-store';
import { isAccountKind, isDate, isMoney } from '@/lib/budget-accounts';

function failure(message: string, status: number) {
  return NextResponse.json({ success: false, error: message }, { status });
}
export async function GET(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return failure('An editor account is required.', 403);
    const result = await db.query(
      'SELECT a.id, a.name, a.kind, a.include_in_total, COALESCE(sum(e.change_amount), 0)::text AS balance, ' +
      "to_char(min(v.effective_date) FILTER (WHERE v.kind = 'opening_balance'), 'YYYY-MM-DD') AS opening_date, " +
      "max(e.change_amount) FILTER (WHERE v.kind = 'opening_balance')::text AS opening_amount, " +
      "count(e.event_id) FILTER (WHERE v.kind <> 'opening_balance') AS activity_count " +
      'FROM budget_accounts a LEFT JOIN budget_account_entries e ON e.account_id = a.id ' +
      'LEFT JOIN budget_events v ON v.id = e.event_id WHERE a.owner_user_id = $1 ' +
      'GROUP BY a.id ORDER BY a.id', [owner]);
    return NextResponse.json({ success: true, data: result.rows });
  } catch {
    return failure('Could not load accounts. Check that the Stage 3 migration has been applied.', 500);
  }
}
export async function POST(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return failure('An editor account is required.', 403);
    const body = await request.json();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100 || !isAccountKind(body.kind) || !isDate(body.openingDate) || !isMoney(body.amount))
      return failure('Enter a name, account type, valid date and decimal opening amount.', 400);
    const result = await withBudgetTransaction(owner, async client => {
      await assertOpenDates(client, owner, [body.openingDate]);
      return client.query(
      'WITH a AS (INSERT INTO budget_accounts (owner_user_id, name, kind, include_in_total) ' +
      'VALUES ($1,$2,$3,$4) RETURNING id), ' +
      "v AS (INSERT INTO budget_events (owner_user_id, kind, effective_date) SELECT $1,'opening_balance',$5::date FROM a RETURNING id) " +
      'INSERT INTO budget_account_entries (event_id, account_id, change_amount) ' +
      'SELECT v.id, a.id, $6::numeric FROM v CROSS JOIN a RETURNING account_id',
      [owner, name, body.kind, body.kind !== 'nani', body.openingDate, body.amount]);
    });
    return NextResponse.json({ success: true, id: result.rows[0].account_id }, { status: 201 });
  } catch (error) {
    if (error instanceof ClosedPeriodError) return failure(error.message, 409);
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '23505')
      return failure('An account with this name or settlement type already exists.', 409);
    return failure('Could not create the account. Check the Stage 3 migration.', 500);
  }
}
export async function PUT(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return failure('An editor account is required.', 403);
    const body = await request.json();
    if (!Number.isSafeInteger(body.id) || body.id <= 0 || !isDate(body.openingDate) || !isMoney(body.amount))
      return failure('Enter a valid date and decimal opening amount.', 400);
    const result = await withBudgetTransaction(owner, async client => {
      await assertOpenDates(client, owner, [body.openingDate]);
      const previous = await client.query(
        "SELECT to_char(v.effective_date, 'YYYY-MM-DD') AS date FROM budget_accounts a " +
        'JOIN budget_account_entries e ON e.account_id = a.id JOIN budget_events v ON v.id = e.event_id ' +
        "WHERE a.id = $1 AND a.owner_user_id = $2 AND v.kind = 'opening_balance'", [body.id, owner]);
      if (previous.rows.length) await assertOpenDates(client, owner, [previous.rows[0].date]);
      return client.query(
      'WITH eligible AS (SELECT a.id, e.event_id FROM budget_accounts a ' +
      'JOIN budget_account_entries e ON e.account_id = a.id JOIN budget_events v ON v.id = e.event_id ' +
      "WHERE a.id = $1 AND a.owner_user_id = $2 AND v.kind = 'opening_balance' " +
      'AND NOT EXISTS (SELECT 1 FROM budget_account_entries x JOIN budget_events y ON y.id = x.event_id ' +
      "WHERE x.account_id = a.id AND y.kind <> 'opening_balance')), " +
      'updated AS (UPDATE budget_events SET effective_date = $3::date ' +
      'WHERE id IN (SELECT event_id FROM eligible) RETURNING id) ' +
      'UPDATE budget_account_entries SET change_amount = $4::numeric ' +
      'WHERE account_id IN (SELECT id FROM eligible) AND event_id IN (SELECT id FROM updated) RETURNING account_id',
      [body.id, owner, body.openingDate, body.amount]);
    });
    if (!result.rows.length) return failure('Account not found or it already has activity.', 409);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ClosedPeriodError) return failure(error.message, 409);
    return failure('Could not update the opening balance.', 500);
  }
}
