import { isDate, isMoney, type AccountKind } from './budget-accounts';

export const eventKinds = ['personal_expense', 'father_expense', 'ami_expense', 'nani_expense',
  'father_received', 'ami_received', 'nani_received', 'income', 'transfer', 'ami_settlement'] as const;
export type EventKind = typeof eventKinds[number];
export type IncomeKind = 'salary' | 'gift' | 'prize';
export type BudgetInput = {
  kind: EventKind; date: string; description: string; amount: string;
  accountId: number | null; targetAccountId: number | null;
  categoryId: number | null; incomeKind: IncomeKind | null; requestKey: string;
};
export type RuleAccount = { id: number; kind: AccountKind; openingDate: string };
export type Posting = { accountId: number; cents: bigint };

export function cents(value: string): bigint {
  if (!isMoney(value)) throw new Error('Invalid decimal amount.');
  const negative = value.startsWith('-');
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const result = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
  return negative ? -result : result;
}
export function decimal(value: bigint): string {
  const negative = value < BigInt(0);
  const n = negative ? -value : value;
  return (negative ? '-' : '') + (n / BigInt(100)).toString() + '.' + (n % BigInt(100)).toString().padStart(2, '0');
}
export function monthEnd(date: string): boolean {
  if (!isDate(date)) return false;
  const next = new Date(date + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  return next.getUTCDate() === 1;
}
export function parseBudgetInput(raw: unknown): BudgetInput {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid transaction.');
  const b = raw as Record<string, unknown>;
  if (typeof b.kind !== 'string' || !(eventKinds as readonly string[]).includes(b.kind) ||
      !isDate(b.date) || typeof b.requestKey !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.requestKey))
    throw new Error('Invalid type, date or request identifier.');
  const kind = b.kind as EventKind;
  const id = (v: unknown): number | null => {
    if (v == null || v === '') return null;
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v <= 0) throw new Error('Invalid account or category.');
    return v;
  };
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  if (!description || description.length > 500) throw new Error('Enter a description of up to 500 characters.');
  const accountId = id(b.accountId), targetAccountId = id(b.targetAccountId), categoryId = id(b.categoryId);
  const incomeKind = b.incomeKind == null || b.incomeKind === '' ? null : b.incomeKind;
  if (kind === 'income' && !['salary', 'gift', 'prize'].includes(String(incomeKind)))
    throw new Error('Choose salary, gift or prize.');
  if (kind !== 'income' && incomeKind !== null) throw new Error('Income source only applies to income.');
  if (kind === 'ami_settlement') {
    if (!monthEnd(b.date) || accountId || targetAccountId || b.amount != null && b.amount !== '')
      throw new Error('A settlement requires a month-end date and no amount or account.');
  } else {
    if (!isMoney(b.amount) || cents(b.amount) <= BigInt(0)) throw new Error('Amount must be positive with at most two decimals.');
    if (!accountId) throw new Error('Choose an account.');
    if (kind === 'transfer' ? !targetAccountId || targetAccountId === accountId : targetAccountId !== null)
      throw new Error('Choose two different accounts for a transfer only.');
  }
  return { kind, date: b.date, description, amount: kind === 'ami_settlement' ? '' : String(b.amount),
    accountId, targetAccountId, categoryId, incomeKind: incomeKind as IncomeKind | null, requestKey: b.requestKey };
}

export function planPostings(input: BudgetInput, accounts: RuleAccount[], amiBalance = '0'): Posting[] {
  const physical = (id: number | null): RuleAccount => {
    const a = accounts.find(x => x.id === id);
    if (!a || ['father', 'ami', 'nani'].includes(a.kind)) throw new Error('Choose a cash, bank, home, trade or other account.');
    return a;
  };
  const settlement = (kind: AccountKind): RuleAccount => {
    const a = accounts.find(x => x.kind === kind);
    if (!a) throw new Error('Set up the ' + kind + ' account first.');
    return a;
  };
  const entries: Posting[] = [];
  const add = (a: RuleAccount, amount: bigint) => {
    if (input.date < a.openingDate) throw new Error('Transaction predates the opening balance for ' + a.kind + '.');
    entries.push({ accountId: a.id, cents: amount });
  };
  if (input.kind === 'ami_settlement') {
    const balance = cents(amiBalance);
    add(settlement('ami'), -balance);
    add(settlement('father'), balance);
    return entries;
  }
  const amount = cents(input.amount);
  if (amount <= BigInt(0)) throw new Error('Amount must be positive.');
  const account = physical(input.accountId);
  switch (input.kind) {
    case 'personal_expense': add(account, -amount); break;
    case 'income': add(account, amount); break;
    case 'transfer': add(account, -amount); add(physical(input.targetAccountId), amount); break;
    case 'father_expense': add(account, -amount); add(settlement('father'), amount); break;
    case 'ami_expense': add(account, -amount); add(settlement('ami'), amount); break;
    case 'nani_expense': add(account, -amount); add(settlement('nani'), amount); break;
    case 'father_received': add(account, amount); add(settlement('father'), -amount); break;
    case 'ami_received': add(account, amount); add(settlement('ami'), -amount); break;
    case 'nani_received': add(account, amount); add(settlement('nani'), -amount); break;
  }
  return entries;
}
