'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Row = { id: number; date: string; kind: string; description: string; change: string; balance: string; category: string | null };
type Ledger = { opening: string; expenses: string; received: string; adjustments: string; initial: string;
  other: string; closing: string; rows: Row[] };
type Result = { account: { id: number; name: string } | null; ledger: Ledger; month: string };
const labels: Record<string, string> = {
  opening_balance: 'Opening setup', father_expense: 'Father-related expense',
  father_received: 'Received from Father', ami_settlement: 'Ami adjustment'
};
function money(value: string, signed = false) {
  const negative = value.startsWith('-');
  const raw = negative ? value.slice(1) : value;
  const [whole, fraction = '00'] = raw.split('.');
  const nonzero = /[1-9]/.test(raw);
  return (negative && nonzero ? '−' : signed && nonzero ? '+' : '') +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0');
}
export default function FatherBalancePage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!month) return () => { active = false; };
    fetch('/api/father-balance?month=' + encodeURIComponent(month), { cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Could not load ledger.');
        if (active) { setResult(data); setError(''); }
      }).catch(e => { if (active) { setError(e.message); setResult(null); } });
    return () => { active = false; };
  }, [month]);
  const current = result?.month === month ? result : null;
  const ledger = current?.ledger;
  const cards = ledger ? [
    ['Opening balance', ledger.opening], ['Father-related expenses', ledger.expenses],
    ['Received from Father', ledger.received], ['Ami adjustments', ledger.adjustments],
    ['Opening setup', ledger.initial], ['Other changes', ledger.other], ['Closing balance', ledger.closing]
  ] : [];
  const link = 'rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white';
  return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 md:p-8">
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href="/accounts" className="text-sm font-semibold text-emerald-800">← Accounts setup</Link>
      <header><h1 className="text-3xl font-bold">Your Father balance</h1>
        <p className="mt-2 text-slate-600">Your individual balance with Father, carried across months.</p></header>
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-semibold">Month
          <input type="month" className="rounded-lg border bg-white px-3 py-2" value={month} onChange={e => setMonth(e.target.value)} required />
        </label>
        <Link className={link} href="/accounts/transactions?type=father_expense">Add Father expense</Link>
        <Link className={link} href="/accounts/transactions?type=father_received">Record Father transfer</Link>
      </div>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      {!current && !error && <p className="text-slate-600">Select a month to view its ledger.</p>}
      {current && !current.account && <p className="rounded-lg bg-white p-4">Create your Father account in <Link className="underline" href="/accounts">Accounts setup</Link> first.</p>}
      {current?.account && ledger && <>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.filter(([name, value]) => !['Opening setup', 'Other changes'].includes(name) || !/^0(?:\.0+)?$/.test(value)).map(([name, value]) =>
            <div key={name} className={'rounded-xl border p-4 ' + (name === 'Closing balance' ? 'bg-emerald-50' : 'bg-white')}>
              <p className="text-sm text-slate-600">{name}</p><p className="text-xl font-bold">{money(value, name === 'Ami adjustments')}</p>
            </div>)}
        </section>
        <section className="overflow-x-auto rounded-xl border bg-white p-4">
          <h2 className="mb-2 text-xl font-bold">Monthly ledger</h2>
          <p className="mb-4 text-sm text-slate-600">Positive changes increase your Father balance. Transfers received decrease it.</p>
          {ledger.rows.length === 0 ? <p>No Father balance entries this month.</p> :
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b"><th className="p-2">Date</th><th className="p-2">Entry</th>
                <th className="p-2 text-right">Change</th><th className="p-2 text-right">Balance</th></tr></thead>
              <tbody>{ledger.rows.map(row => <tr key={row.id} className="border-b last:border-0">
                <td className="whitespace-nowrap p-2">{row.date}</td>
                <td className="p-2"><strong>{row.description || labels[row.kind] || row.kind}</strong>
                  <p className="text-xs text-slate-500">{labels[row.kind] || row.kind}{row.category ? ' · ' + row.category : ''}</p></td>
                <td className="whitespace-nowrap p-2 text-right">{money(row.change, true)}</td>
                <td className="whitespace-nowrap p-2 text-right">{money(row.balance)}</td>
              </tr>)}</tbody>
            </table>}
        </section>
      </>}
      <p className="text-sm text-slate-600">This is your personal ledger. Each brother has his own Father balance.</p>
    </div>
  </main>;
}
