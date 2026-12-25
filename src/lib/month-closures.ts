import type { PoolClient } from 'pg';
import { isDashboardMonth, type DashboardEvent } from './personal-dashboard';
import { buildMonthlyReport, type ReportAccount, shiftMonth } from './monthly-report';

export class ClosedPeriodError extends Error {}
export async function closureState(client: PoolClient, owner: number) {
  const result = await client.query(
    "SELECT to_char(min(month_start), 'YYYY-MM') AS first_closed, to_char(max(month_start), 'YYYY-MM') AS latest " +
    'FROM budget_month_closures WHERE owner_user_id = $1 AND reopened_at IS NULL', [owner]);
  const first = await client.query(
    "SELECT to_char(min(v.effective_date), 'YYYY-MM') AS first FROM budget_events v " +
    "WHERE v.owner_user_id = $1 AND v.kind = 'opening_balance' AND v.voided_at IS NULL", [owner]);
  const latest: string | null = result.rows[0].latest;
  return { latest, first: first.rows[0].first as string | null, next: latest ? shiftMonth(latest, 1) : first.rows[0].first as string | null };
}
export async function assertOpenDates(client: PoolClient, owner: number, dates: string[]) {
  const state = await closureState(client, owner);
  if (state.latest && dates.some(date => date.slice(0, 7) <= state.latest!))
    throw new ClosedPeriodError('This period is closed. Reopen the latest closed month before changing it.');
}
export async function loadMonthlyReport(client: PoolClient, owner: number, month: string) {
  if (!isDashboardMonth(month)) throw new Error('Invalid month.');
  const result = await client.query(
    'SELECT a.id, a.name, a.kind, a.include_in_total, ' +
    'COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date < $2::date), 0)::text AS opening, ' +
    "COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date >= $2::date AND v.effective_date < ($2::date + interval '1 month') AND v.kind = 'opening_balance'), 0)::text AS setup, " +
    "COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date >= $2::date AND v.effective_date < ($2::date + interval '1 month') AND v.kind <> 'opening_balance'), 0)::text AS activity, " +
    "COALESCE(sum(e.change_amount) FILTER (WHERE v.effective_date < ($2::date + interval '1 month')), 0)::text AS closing " +
    'FROM budget_accounts a JOIN budget_account_entries e ON e.account_id = a.id JOIN budget_events v ON v.id = e.event_id ' +
    'WHERE a.owner_user_id = $1 AND v.voided_at IS NULL GROUP BY a.id ' +
    "HAVING min(v.effective_date) < ($2::date + interval '1 month') ORDER BY a.id", [owner, month + '-01']);
  const accounts: ReportAccount[] = result.rows.map(a => ({ id: a.id, name: a.name, kind: a.kind,
    includeInTotal: a.include_in_total, opening: a.opening, setup: a.setup, activity: a.activity, closing: a.closing }));
  const eventRows = await client.query(
    "SELECT v.id, to_char(v.effective_date, 'YYYY-MM-DD') AS date, v.kind, v.description, v.amount::text, " +
    'v.income_kind, c.name AS category FROM budget_events v LEFT JOIN categories c ON c.id = v.category_id ' +
    "WHERE v.owner_user_id = $1 AND v.voided_at IS NULL AND v.kind <> 'opening_balance' " +
    "AND v.effective_date >= $2::date AND v.effective_date < ($2::date + interval '1 month') ORDER BY v.effective_date DESC, v.id DESC", [owner, month + '-01']);
  const events: DashboardEvent[] = eventRows.rows.map(e => ({ id: e.id, date: e.date, kind: e.kind,
    description: e.description, amount: e.amount, category: e.category, incomeKind: e.income_kind }));
  return buildMonthlyReport(month, accounts, events);
}
