export const accountKinds = ['cash', 'bank', 'father', 'ami', 'nani', 'home', 'trade', 'other'] as const;
export type AccountKind = typeof accountKinds[number];

export function isAccountKind(value: unknown): value is AccountKind {
  return typeof value === 'string' && (accountKinds as readonly string[]).includes(value);
}

// Keep decimal amounts as strings through the API and PostgreSQL.
export function isMoney(value: unknown): value is string {
  return typeof value === 'string' && /^-?\d{1,16}(\.\d{1,2})?$/.test(value);
}
export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
