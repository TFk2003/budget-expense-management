'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { buildPersonalDashboard } from '@/lib/personal-dashboard';
import FamilyRequests from './family-requests';

type Dashboard = ReturnType<typeof buildPersonalDashboard>;
type Result = { month: string; data: Dashboard };
const labels: Record<string, string> = {
  personal_expense: 'Personal expense', father_expense: 'Father expense', ami_expense: 'Mother expense',
  nani_expense: 'Nani expense', father_received: 'Received from Father', ami_received: 'Received from Mother',
  nani_received: 'Nani repayment', income: 'Income', transfer: 'Transfer', ami_settlement: 'Ami adjustment'
};
function money(value: string) {
  const negative = value.startsWith('-');
  const [whole, fraction = '00'] = (negative ? value.slice(1) : value).split('.');
  return (negative && /[1-9]/.test(value) ? '−' : '') + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0');
}
export default function PersonalDashboardPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (!month) return () => { active = false; };
    fetch('/api/personal-dashboard?month=' + encodeURIComponent(month), { cache: 'no-store' })
      .then(async response => {
        const body = await response.json();
        if (!response.ok || !body.success) throw new Error(body.error || 'Could not load dashboard.');
        if (active) { setResult(body); setError(''); }
      }).catch(e => { if (active) { setError(e.message); setResult(null); } });
    return () => { active = false; };
  }, [month]);
  const data = result?.month === month ? result.data : null;
  const button = 'rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white';
  return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 md:p-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href="/accounts" className="text-sm font-semibold text-emerald-800">← Accounts setup</Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-bold">Personal budget dashboard</h1>
          <p className="mt-2 text-slate-600">Balances and activity for your own budget.</p></div>
        <label className="grid gap-1 text-sm font-semibold">Month
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} className="rounded-lg border bg-white px-3 py-2" />
        </label>
      </header>
      <nav className="flex flex-wrap gap-3">
        <Link href="/accounts/transactions?type=personal_expense" className={button}>Add expense</Link>
        <Link href="/accounts/transactions?type=income" className={button}>Add income</Link>
        <Link href="/accounts/transactions?type=transfer" className={button}>Transfer</Link>
        <Link href="/accounts/reports" className="rounded-lg border bg-white px-4 py-2 font-semibold">Monthly reports</Link>
        <Link href="/accounts/father" className="rounded-lg border bg-white px-4 py-2 font-semibold">Father balance</Link>
      </nav>
      <FamilyRequests />
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      {!data && !error && <p className="text-slate-600">Loading the selected month.</p>}
      {data && <>
        <p className="text-xs text-slate-600">Opening totals use balances before the month. Accounts opened during the month contribute to the closing total.</p>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[['Opening total', data.opening], ['Closing total', data.closing], ['Monthly income', data.income],
            ['Personal spending', data.spending]].map(([label, value]) =>
            <div key={label} className={'rounded-xl border p-4 ' + (label === 'Closing total' ? 'bg-emerald-50' : 'bg-white')}>
              <p className="text-sm text-slate-600">{label}</p><p className="text-2xl font-bold">{money(value)}</p>
            </div>)}
        </section>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="mb-3 text-xl font-bold">Account balances</h2>
          {data.accounts.length === 0 ? <p className="text-slate-600">Set up your opening balances in Accounts setup.</p> :
          <div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead><tr className="border-b"><th className="p-2">Account</th><th className="p-2 text-right">Opening</th><th className="p-2 text-right">Closing</th></tr></thead>
            <tbody>{data.accounts.map(a => <tr key={a.id} className="border-b last:border-0">
              <td className="p-2"><strong>{a.name}</strong><p className="text-xs text-slate-500">{a.kind}{!a.includeInTotal ? ' · Outside total' : ''}</p></td>
              <td className="whitespace-nowrap p-2 text-right">{money(a.opening)}</td>
              <td className="whitespace-nowrap p-2 text-right">{money(a.closing)}</td>
            </tr>)}</tbody>
          </table></div>}
        </section>
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-white p-5"><h2 className="mb-3 text-xl font-bold">Personal spending by category</h2>
            {data.categories.length ? <ul className="divide-y">{data.categories.map(c => <li key={c.name} className="flex justify-between py-2"><span>{c.name}</span><strong>{money(c.amount)}</strong></li>)}</ul> : <p className="text-slate-600">No personal expenses this month.</p>}
          </div>
          <div className="rounded-xl border bg-white p-5"><h2 className="mb-3 text-xl font-bold">Family settlements</h2>
            <ul className="divide-y">{[['Father balance', data.father], ['Ami balance', data.ami], ['Nani balance', data.nani],
              ['Father expenses this month', data.fatherExpenses], ['Mother expenses this month', data.amiExpenses],
              ['Nani advances this month', data.naniExpenses]].map(([name, value]) =>
              <li key={name} className="flex justify-between gap-2 py-2"><span>{name}</span><strong>{money(value)}</strong></li>)}</ul>
            <p className="mt-2 text-xs text-slate-500">Nani is excluded from the total. Family expenses are tracked separately from personal spending.</p>
          </div>
        </section>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="mb-3 text-xl font-bold">Income sources</h2>
          {data.incomeSources.length ? <ul className="divide-y">{data.incomeSources.map(s => <li key={s.name} className="flex justify-between py-2">
            <span className="capitalize">{s.name}</span><strong>{money(s.amount)}</strong>
          </li>)}</ul> : <p className="text-slate-600">No income this month.</p>}
          <p className="mt-3 text-sm text-slate-600">Internal transfers this month · {money(data.transfers)}</p>
        </section>
        <section className="rounded-xl border bg-white p-5"><h2 className="mb-3 text-xl font-bold">Recent activity</h2>
          {data.recent.length ? <ul className="divide-y">{data.recent.map(e => <li key={e.id} className="flex justify-between gap-2 py-3">
            <div><strong>{e.description}</strong><p className="text-sm text-slate-600">{e.date} · {labels[e.kind] || e.kind}</p></div>
            <strong className="whitespace-nowrap">{e.amount !== null ? money(e.amount) : ''}</strong>
          </li>)}</ul> : <p className="text-slate-600">No activity this month.</p>}
        </section>
      </>}
    </div>
  </main>;
}
