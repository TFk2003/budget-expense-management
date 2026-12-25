import { isDate, type AccountKind } from './budget-accounts';
import { decimal } from './budget-rules';

export type DashboardAccount = {
  id: number; name: string; kind: AccountKind; includeInTotal: boolean; opening: string; closing: string;
};
export type DashboardEvent = {
  id: number; date: string; kind: string; description: string; amount: string | null;
  category: string | null; incomeKind: string | null;
};
function units(value: string): bigint {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) throw new Error('Invalid ledger amount.');
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const n = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
  return negative ? -n : n;
}
export function isDashboardMonth(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}$/.test(value) && isDate(value + '-01');
}
export function buildPersonalDashboard(month: string, accounts: DashboardAccount[], events: DashboardEvent[]) {
  if (!isDashboardMonth(month)) throw new Error('Invalid month.');
  let opening = BigInt(0), closing = BigInt(0), income = BigInt(0), spending = BigInt(0);
  let father = BigInt(0), ami = BigInt(0), nani = BigInt(0), transfers = BigInt(0);
  let fatherExpenses = BigInt(0), amiExpenses = BigInt(0), naniExpenses = BigInt(0);
  const categories = new Map<string, bigint>();
  const incomeSources = new Map<string, bigint>();
  for (const a of accounts) {
    if (a.includeInTotal) { opening += units(a.opening); closing += units(a.closing); }
    if (a.kind === 'father') father = units(a.closing);
    if (a.kind === 'ami') ami = units(a.closing);
    if (a.kind === 'nani') nani = units(a.closing);
  }
  const current = events.filter(e => e.date.slice(0, 7) === month && e.kind !== 'opening_balance');
  for (const e of current) {
    if (e.amount === null) throw new Error('Transaction amount is missing.');
    const amount = units(e.amount);
    switch (e.kind) {
      case 'income': {
        income += amount;
        const source = e.incomeKind || 'Unspecified';
        incomeSources.set(source, (incomeSources.get(source) || BigInt(0)) + amount);
        break;
      }
      case 'personal_expense': {
        spending += amount;
        const category = e.category || 'Uncategorized';
        categories.set(category, (categories.get(category) || BigInt(0)) + amount);
        break;
      }
      case 'father_expense': fatherExpenses += amount; break;
      case 'ami_expense': amiExpenses += amount; break;
      case 'nani_expense': naniExpenses += amount; break;
      case 'transfer': transfers += amount; break;
    }
  }
  const breakdown = (map: Map<string, bigint>) => Array.from(map.entries())
    .sort((a, b) => a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1)
    .map(([name, amount]) => ({ name, amount: decimal(amount) }));
  return { opening: decimal(opening), closing: decimal(closing), income: decimal(income),
    spending: decimal(spending), father: decimal(father), ami: decimal(ami), nani: decimal(nani),
    fatherExpenses: decimal(fatherExpenses), amiExpenses: decimal(amiExpenses), naniExpenses: decimal(naniExpenses),
    transfers: decimal(transfers), categories: breakdown(categories), incomeSources: breakdown(incomeSources),
    accounts, recent: current.slice(0, 25) };
}
