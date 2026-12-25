import { buildFatherLedger, type FatherEntry } from './father-ledger';
import { decimal } from './budget-rules';

export type SharedOwner = { id: number; name: string; status: string | null };
export type SharedEntry = FatherEntry & { ownerId: number };
function units(value: string): bigint {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value)) throw new Error('Invalid balance.');
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const n = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
  return negative ? -n : n;
}
export function buildFamilyDashboard(month: string, owners: SharedOwner[], entries: SharedEntry[]) {
  const approved = owners.filter(o => o.status === 'approved');
  const ledgers = approved.map(owner => ({
    owner, ledger: buildFatherLedger(month, entries.filter(e => e.ownerId === owner.id &&
      ['opening_balance', 'father_expense', 'father_received', 'ami_settlement'].includes(e.kind)))
  }));
  let opening = BigInt(0), closing = BigInt(0), expenses = BigInt(0), received = BigInt(0);
  let adjustments = BigInt(0), initial = BigInt(0), other = BigInt(0);
  const balances = new Map<number, bigint>();
  const categories = new Map<string, bigint>();
  for (const { owner, ledger } of ledgers) {
    opening += units(ledger.opening); closing += units(ledger.closing);
    expenses += units(ledger.expenses); received += units(ledger.received);
    adjustments += units(ledger.adjustments); initial += units(ledger.initial); other += units(ledger.other);
    balances.set(owner.id, units(ledger.opening));
    for (const row of ledger.rows) if (row.kind === 'father_expense') {
      const category = row.category || 'Uncategorized';
      categories.set(category, (categories.get(category) || BigInt(0)) + units(row.change));
    }
  }
  const allRows = ledgers.flatMap(({ owner, ledger }) => ledger.rows.map(row => ({ ...row, ownerId: owner.id, ownerName: owner.name })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  let combined = opening;
  const rows = allRows.map(row => {
    const delta = units(row.change);
    combined += delta;
    const own = (balances.get(row.ownerId) || BigInt(0)) + delta;
    balances.set(row.ownerId, own);
    const incoming = row.kind === 'father_received' ? -delta : BigInt(0);
    const outgoing = row.kind === 'father_expense' ? delta : BigInt(0);
    return { ...row, incoming: decimal(incoming), outgoing: decimal(outgoing),
      ownerBalance: decimal(own), combinedBalance: decimal(combined) };
  });
  return {
    summary: { opening: decimal(opening), closing: decimal(closing), expenses: decimal(expenses),
      received: decimal(received), adjustments: decimal(adjustments), initial: decimal(initial), other: decimal(other) },
    owners: ledgers.map(({ owner, ledger }) => ({ id: owner.id, name: owner.name, opening: ledger.opening,
      closing: ledger.closing, expenses: ledger.expenses, received: ledger.received, adjustments: ledger.adjustments })),
    categories: Array.from(categories.entries()).sort((a, b) => a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] > b[1] ? -1 : 1)
      .map(([name, amount]) => ({ name, amount: decimal(amount) })),
    rows
  };
}
