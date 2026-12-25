import { cents, decimal } from './budget-rules';
import { isDate } from './budget-accounts';

export type FatherEntry = {
  id: number; date: string; kind: string; description: string; change: string; category: string | null;
};
export function isLedgerMonth(month: unknown): month is string {
  return typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) && isDate(month + '-01');
}

// Entries arrive in effective-date and event-ID order, including earlier history.
export function buildFatherLedger(month: string, entries: FatherEntry[]) {
  if (!isLedgerMonth(month)) throw new Error('Invalid month.');
  let opening = BigInt(0), running = BigInt(0), expenses = BigInt(0);
  let received = BigInt(0), adjustments = BigInt(0), initial = BigInt(0), other = BigInt(0);
  const rows: (FatherEntry & { balance: string })[] = [];
  for (const entry of entries) {
    if (entry.date.slice(0, 7) > month) continue;
    const change = cents(entry.change);
    running += change;
    if (entry.date.slice(0, 7) < month) { opening = running; continue; }
    switch (entry.kind) {
      case 'father_expense': expenses += change; break;
      case 'father_received': received -= change; break;
      case 'ami_settlement': adjustments += change; break;
      case 'opening_balance': initial += change; break;
      default: other += change;
    }
    rows.push({ ...entry, balance: decimal(running) });
  }
  return { opening: decimal(opening), expenses: decimal(expenses), received: decimal(received),
    adjustments: decimal(adjustments), initial: decimal(initial), other: decimal(other),
    closing: decimal(running), rows };
}
