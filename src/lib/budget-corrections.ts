import type { PoolClient } from 'pg';
import { replayAmi } from './ami-replay';
import { assertOpenDates } from './month-closures';
import { type RuleAccount, type Posting, type BudgetInput, decimal } from './budget-rules';

export async function loadRuleAccounts(client: PoolClient, owner: number): Promise<RuleAccount[]> {
  const result = await client.query(
    "SELECT a.id, a.kind, to_char(v.effective_date, 'YYYY-MM-DD') AS opening_date " +
    'FROM budget_accounts a JOIN budget_account_entries e ON e.account_id = a.id ' +
    "JOIN budget_events v ON v.id = e.event_id AND v.kind = 'opening_balance' " +
    'WHERE a.owner_user_id = $1', [owner]);
  return result.rows.map(r => ({ id: r.id, kind: r.kind, openingDate: r.opening_date }));
}
export async function validateEventDetails(client: PoolClient, owner: number, input: BudgetInput) {
  if (input.categoryId) {
    const result = await client.query('SELECT id FROM categories WHERE id = $1 AND (user_id = $2 OR user_id IS NULL)', [input.categoryId, owner]);
    if (!result.rows.length) throw new Error('Choose one of your categories.');
  }
  if (input.kind === 'ami_settlement') {
    const result = await client.query('SELECT $1::date > CURRENT_DATE AS future', [input.date]);
    if (result.rows[0].future) throw new Error('A future month cannot be settled yet.');
  }
}
export async function insertPostings(client: PoolClient, eventId: number, postings: Posting[]) {
  for (const posting of postings) await client.query(
    'INSERT INTO budget_account_entries (event_id, account_id, change_amount) VALUES ($1,$2,$3::numeric)',
    [eventId, posting.accountId, decimal(posting.cents)]);
}
export async function archiveRevision(client: PoolClient, eventId: number, action: string) {
  await client.query(
    'INSERT INTO budget_event_revisions (event_id, revision, action, snapshot) ' +
    "SELECT v.id, v.revision, $2, jsonb_build_object('event', to_jsonb(v), 'entries', " +
    "COALESCE((SELECT jsonb_agg(jsonb_build_object('accountId', e.account_id, 'change', e.change_amount::text) ORDER BY e.account_id) " +
    "FROM budget_account_entries e WHERE e.event_id = v.id), '[]'::jsonb)) FROM budget_events v WHERE v.id = $1",
    [eventId, action]);
}
export function affectsAmi(kind: string) {
  return ['ami_expense', 'ami_received', 'ami_settlement'].includes(kind);
}
// Rebuild each month-end from the preceding signed Ami balance, in the same transaction.
export async function rebuildAmiSettlements(client: PoolClient, owner: number) {
  const result = await client.query(
    'SELECT v.id, v.kind, e.change_amount::text AS change FROM budget_accounts a ' +
    'JOIN budget_account_entries e ON e.account_id = a.id JOIN budget_events v ON v.id = e.event_id ' +
    "WHERE a.owner_user_id = $1 AND v.owner_user_id = $1 AND a.kind = 'ami' AND v.voided_at IS NULL " +
    "ORDER BY v.effective_date, CASE WHEN v.kind = 'ami_settlement' THEN 1 ELSE 0 END, v.id", [owner]);
  const settlements = replayAmi(result.rows);
  if (!settlements.length) return;
  const father = await client.query("SELECT id FROM budget_accounts WHERE owner_user_id = $1 AND kind = 'father'", [owner]);
  const ami = await client.query("SELECT id FROM budget_accounts WHERE owner_user_id = $1 AND kind = 'ami'", [owner]);
  if (!father.rows.length || !ami.rows.length) throw new Error('Father and Ami accounts are required for settlement.');
  const fatherId = father.rows[0].id, amiId = ami.rows[0].id;
  for (const s of settlements) {
    const existing = await client.query(
      "SELECT v.amount::text AS amount, to_char(v.effective_date, 'YYYY-MM-DD') AS date, a.change_amount::text AS ami, f.change_amount::text AS father " +
      'FROM budget_events v JOIN budget_account_entries a ON a.event_id = v.id AND a.account_id = $2 ' +
      'JOIN budget_account_entries f ON f.event_id = v.id AND f.account_id = $3 WHERE v.id = $1', [s.id, amiId, fatherId]);
    if (!existing.rows.length) throw new Error('A settlement is missing an account entry. No changes were saved.');
    const old = existing.rows[0];
    if (decimalFromDb(old.amount) === s.amount && decimalFromDb(old.ami) === s.amiChange && decimalFromDb(old.father) === s.fatherChange) continue;
    await assertOpenDates(client, owner, [old.date]);
    await archiveRevision(client, s.id, 'recalculate');
    await client.query('UPDATE budget_account_entries SET change_amount = CASE WHEN account_id = $2 THEN $4::numeric ELSE $5::numeric END ' +
      'WHERE event_id = $1 AND account_id IN ($2,$3)', [s.id, amiId, fatherId, s.amiChange, s.fatherChange]);
    await client.query('UPDATE budget_events SET amount = $2::numeric, revision = revision + 1 WHERE id = $1', [s.id, s.amount]);
  }
}
function decimalFromDb(value: string | null) {
  if (value === null) return '';
  const n = value.startsWith('-') ? value.slice(1) : value;
  const [whole, fraction = ''] = n.split('.');
  const amount = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
  return decimal(value.startsWith('-') ? -amount : amount);
}
