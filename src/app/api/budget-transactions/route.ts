import { NextResponse } from 'next/server';
import db from '@/lib/db';
import { assertOpenDates, ClosedPeriodError } from '@/lib/month-closures';
import { budgetEditorId, withBudgetTransaction } from '@/lib/budget-store';
import { parseBudgetInput, planPostings } from '@/lib/budget-rules';
import { affectsAmi, archiveRevision, insertPostings, loadRuleAccounts, rebuildAmiSettlements, validateEventDetails } from '@/lib/budget-corrections';

function failure(error: string, status: number) {
  return NextResponse.json({ success: false, error }, { status });
}
function handle(error: unknown) {
  if (error instanceof ClosedPeriodError) return failure(error.message, 409);
  if (typeof error === 'object' && error !== null && 'code' in error) {
    if (error.code === '23505') return failure('A settlement already exists on that date. No changes were saved.', 409);
    if (error.code === '23503') return failure('A referenced account or category is missing.', 400);
    return failure('Could not save changes. Check the Stage 8 migration.', 500);
  }
  return failure(error instanceof Error ? error.message : 'Could not save transaction.', 400);
}
export async function GET(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return failure('An editor account is required.', 403);
    const rawOffset = new URL(request.url).searchParams.get('offset') ?? '0';
    const offset = Number(rawOffset);
    if (!/^\d+$/.test(rawOffset) || !Number.isSafeInteger(offset) || offset > 1000000) return failure('Invalid page offset.', 400);
    const result = await db.query(
      "SELECT v.id, v.revision, v.kind, to_char(v.effective_date, 'YYYY-MM-DD') AS date, v.description, v.amount::text, " +
      'v.income_kind, v.category_id, c.name AS category_name, ' +
      "COALESCE(json_agg(json_build_object('accountId', a.id, 'name', a.name, 'kind', a.kind, 'change', e.change_amount::text) ORDER BY a.id) " +
      "FILTER (WHERE a.id IS NOT NULL), '[]'::json) AS entries " +
      'FROM budget_events v LEFT JOIN budget_account_entries e ON e.event_id = v.id ' +
      'LEFT JOIN budget_accounts a ON a.id = e.account_id LEFT JOIN categories c ON c.id = v.category_id ' +
      "WHERE v.owner_user_id = $1 AND v.kind <> 'opening_balance' AND v.voided_at IS NULL " +
      'GROUP BY v.id, c.name ORDER BY v.effective_date DESC, v.id DESC LIMIT 101 OFFSET $2', [owner, offset]);
    const categories = await db.query('SELECT id, name FROM categories WHERE user_id = $1 OR user_id IS NULL ORDER BY name', [owner]);
    return NextResponse.json({ success: true, data: result.rows.slice(0, 100), hasMore: result.rows.length > 100, categories: categories.rows });
  } catch { return failure('Could not load transactions. Check the Stage 8 migration.', 500); }
}
export async function POST(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return failure('An editor account is required.', 403);
    const input = parseBudgetInput(await request.json());
    const payload = JSON.stringify(input);
    const result = await withBudgetTransaction(owner, async client => {
      const duplicate = await client.query(
        'SELECT id, voided_at, request_data = $3::jsonb AS matches FROM budget_events WHERE owner_user_id = $1 AND request_key = $2::uuid',
        [owner, input.requestKey, payload]);
      if (duplicate.rows.length) {
        if (duplicate.rows[0].voided_at) throw new Error('This transaction was deleted. Start a new entry if needed.');
        if (!duplicate.rows[0].matches) throw new Error('This request identifier was already used for different data.');
        return { id: duplicate.rows[0].id, repeated: true };
      }
      await assertOpenDates(client, owner, [input.date]);
      await validateEventDetails(client, owner, input);
      const accounts = await loadRuleAccounts(client, owner);
      const postings = planPostings(input, accounts, '0');
      const amount = input.kind === 'ami_settlement' ? '0' : input.amount;
      const event = await client.query(
        'INSERT INTO budget_events (owner_user_id, kind, effective_date, description, amount, category_id, income_kind, request_key, request_data) ' +
        'VALUES ($1,$2,$3::date,$4,$5::numeric,$6,$7,$8::uuid,$9::jsonb) RETURNING id',
        [owner, input.kind, input.date, input.description, amount, input.categoryId, input.incomeKind, input.requestKey, payload]);
      await insertPostings(client, event.rows[0].id, postings);
      if (affectsAmi(input.kind)) await rebuildAmiSettlements(client, owner);
      return { id: event.rows[0].id, repeated: false };
    });
    return NextResponse.json({ success: true, ...result }, { status: result.repeated ? 200 : 201 });
  } catch (error) { return handle(error); }
}

async function currentEvent(client: import('pg').PoolClient, owner: number, id: number, revision: number) {
  const result = await client.query(
    "SELECT id, kind, revision, voided_at, to_char(effective_date, 'YYYY-MM-DD') AS date FROM budget_events WHERE id = $1 AND owner_user_id = $2", [id, owner]);
  const event = result.rows[0];
  if (!event || event.voided_at || event.kind === 'opening_balance' || event.revision !== revision) return null;
  return event as { id: number; kind: string; revision: number; date: string };
}
function validVersion(body: { id?: unknown; revision?: unknown } | null) {
  return body && Number.isSafeInteger(body.id) && Number(body.id) > 0 &&
    Number.isSafeInteger(body.revision) && Number(body.revision) > 0;
}
export async function PUT(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return failure('An editor account is required.', 403);
    const body = await request.json();
    if (!validVersion(body)) return failure('Invalid transaction version.', 400);
    const input = parseBudgetInput(body.input);
    const changed = await withBudgetTransaction(owner, async client => {
      const old = await currentEvent(client, owner, body.id, body.revision);
      if (!old) return false;
      await assertOpenDates(client, owner, [old.date, input.date]);
      if ((old.kind === 'ami_settlement') !== (input.kind === 'ami_settlement'))
        throw new Error('An Ami settlement cannot be converted to or from another transaction type.');
      await assertOpenDates(client, owner, [input.date]);
      await validateEventDetails(client, owner, input);
      const accounts = await loadRuleAccounts(client, owner);
      const postings = planPostings(input, accounts, '0');
      await archiveRevision(client, old.id, 'edit');
      await client.query('DELETE FROM budget_account_entries WHERE event_id = $1', [old.id]);
      await client.query(
        'UPDATE budget_events SET kind = $2, effective_date = $3::date, description = $4, amount = $5::numeric, ' +
        'category_id = $6, income_kind = $7, revision = revision + 1 WHERE id = $1',
        [old.id, input.kind, input.date, input.description, input.kind === 'ami_settlement' ? '0' : input.amount,
          input.categoryId, input.incomeKind]);
      await insertPostings(client, old.id, postings);
      if (affectsAmi(old.kind) || affectsAmi(input.kind)) await rebuildAmiSettlements(client, owner);
      return true;
    });
    if (!changed) return failure('This transaction changed or was deleted. Refresh and try again.', 409);
    return NextResponse.json({ success: true });
  } catch (error) { return handle(error); }
}
export async function DELETE(request: Request) {
  try {
    const owner = await budgetEditorId(request);
    if (!owner) return failure('An editor account is required.', 403);
    const body = await request.json();
    if (!validVersion(body)) return failure('Invalid transaction version.', 400);
    const removed = await withBudgetTransaction(owner, async client => {
      const old = await currentEvent(client, owner, body.id, body.revision);
      if (!old) return false;
      await assertOpenDates(client, owner, [old.date]);
      await archiveRevision(client, old.id, 'delete');
      await client.query('DELETE FROM budget_account_entries WHERE event_id = $1', [old.id]);
      await client.query('UPDATE budget_events SET voided_at = now(), revision = revision + 1 WHERE id = $1', [old.id]);
      if (affectsAmi(old.kind)) await rebuildAmiSettlements(client, owner);
      return true;
    });
    if (!removed) return failure('This transaction changed or was deleted. Refresh and try again.', 409);
    return NextResponse.json({ success: true });
  } catch (error) { return handle(error); }
}
