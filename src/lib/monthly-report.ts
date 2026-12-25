import { isDashboardMonth, buildPersonalDashboard, type DashboardAccount, type DashboardEvent } from './personal-dashboard';
import { decimal } from './budget-rules';

export function reportUnits(value: string): bigint {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) throw new Error('Invalid balance.');
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const n = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
  return negative ? -n : n;
}
export function shiftMonth(month: string, offset: number) {
  if (!isDashboardMonth(month) || !Number.isSafeInteger(offset)) throw new Error('Invalid month.');
  const [year, m] = month.split('-').map(Number);
  const index = year * 12 + m - 1 + offset;
  const y = Math.floor(index / 12), next = index - y * 12 + 1;
  if (y < 1 || y > 9999) throw new Error('Month is out of range.');
  return String(y).padStart(4, '0') + '-' + String(next).padStart(2, '0');
}
export function lastDay(month: string) {
  if (!isDashboardMonth(month)) throw new Error('Invalid month.');
  const [y, m] = month.split('-').map(Number);
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return month + '-' + String(days);
}
export type ReportAccount = DashboardAccount & { setup: string; activity: string };
export function buildMonthlyReport(month: string, accounts: ReportAccount[], events: DashboardEvent[]) {
  const base = buildPersonalDashboard(month, accounts, events);
  let fatherReceived = BigInt(0), amiReceived = BigInt(0), naniReceived = BigInt(0), adjustments = BigInt(0);
  for (const event of events) {
    if (event.date.slice(0, 7) !== month || event.amount === null) continue;
    const n = reportUnits(event.amount);
    if (event.kind === 'father_received') fatherReceived += n;
    if (event.kind === 'ami_received') amiReceived += n;
    if (event.kind === 'nani_received') naniReceived += n;
    if (event.kind === 'ami_settlement') adjustments += n;
  }
  for (const a of accounts) {
    if (reportUnits(a.opening) + reportUnits(a.setup) + reportUnits(a.activity) !== reportUnits(a.closing))
      throw new Error('Account roll-forward does not reconcile: ' + a.name);
  }
  return { month, opening: base.opening, closing: base.closing, income: base.income, spending: base.spending,
    fatherExpenses: base.fatherExpenses, amiExpenses: base.amiExpenses, naniExpenses: base.naniExpenses,
    fatherReceived: decimal(fatherReceived), amiReceived: decimal(amiReceived), naniReceived: decimal(naniReceived),
    adjustments: decimal(adjustments), transfers: base.transfers, categories: base.categories,
    incomeSources: base.incomeSources, accounts };
}
export function reconcileActuals(accounts: ReportAccount[], actuals: Record<string, string>) {
  for (const [id, value] of Object.entries(actuals)) {
    const account = accounts.find(a => String(a.id) === id);
    if (!account || ['father', 'ami', 'nani'].includes(account.kind)) throw new Error('Choose a physical account for reconciliation.');
    if (reportUnits(value) !== reportUnits(account.closing)) throw new Error('Actual balance differs for ' + account.name + '.');
  }
}
