'use client';

import { useEffect, useState } from 'react';
import type { buildFamilyDashboard, SharedOwner } from '@/lib/family-dashboard';

type Dashboard = ReturnType<typeof buildFamilyDashboard>;
type Result = { month: string; viewerId: number; relationships: SharedOwner[]; dashboard: Dashboard };
function money(value: string, signed = false) {
  const negative = value.startsWith('-');
  const raw = negative ? value.slice(1) : value;
  const [whole, fraction = '00'] = raw.split('.');
  return (negative && /[1-9]/.test(raw) ? '−' : signed && /[1-9]/.test(raw) ? '+' : '') +
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0');
}
const labels: Record<string, string> = {
  opening_balance: 'Opening setup', father_expense: 'Father-related expense',
  father_received: 'Father transfer', ami_settlement: 'Month-end adjustment'
};
export default function FamilyDashboardPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [result, setResult] = useState<Result | null>(null);
  const [owner, setOwner] = useState('all');
  const [category, setCategory] = useState('all');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    if (!month) return () => { active = false; };
    fetch('/api/family-dashboard?month=' + encodeURIComponent(month), { cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Could not load family dashboard.');
        if (active) { setResult(data); setMessage(''); }
      }).catch(error => { if (active) { setMessage(error.message); setResult(null); } });
    return () => { active = false; };
  }, [month, reload]);

  async function requestAccess(id: number) {
    if (!result) return;
    setBusy(id); setMessage('');
    try {
      const response = await fetch('/api/family-dashboard', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerId: id }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not request access.');
      setReload(n => n + 1);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not request access.'); }
    finally { setBusy(null); }
  }
  const data = result?.month === month ? result.dashboard : null;
  const rows = data?.rows.filter(r => (owner === 'all' || String(r.ownerId) === owner) &&
    (category === 'all' || r.kind === 'father_expense' && 'cat:' + (r.category || 'Uncategorized') === category)) ?? [];
  return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 md:p-8">
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-bold">Father’s family dashboard</h1>
          <p className="mt-2 text-slate-600">Combined Father-related activity and separate balances.</p></div>
        <label className="grid gap-1 text-sm font-semibold">Month
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} className="rounded-lg border bg-white px-3 py-2" />
        </label>
      </header>
      {message && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">{message}</p>}
      {result && <section className="rounded-xl border bg-white p-5">
        <h2 className="mb-2 text-xl font-bold">Sharing connections</h2>
        <p className="mb-3 text-sm text-slate-600">Each brother approves his own connection. Only Father-related entries are included.</p>
        <ul className="divide-y">{result.relationships.map(r => <li key={r.id} className="flex items-center justify-between gap-3 py-2">
          <span>{r.name} · {r.status || 'Not connected'}</span>
          {r.status !== 'approved' && r.status !== 'requested' &&
            <button disabled={busy !== null} onClick={() => requestAccess(r.id)} className="rounded-lg bg-emerald-700 px-3 py-1 text-white">Request access</button>}
        </li>)}</ul>
        {result.relationships.length === 0 && <p>No editor accounts found.</p>}
        <button className="mt-3 text-sm font-semibold text-emerald-800 underline" onClick={() => setReload(n => n + 1)}>Refresh connections</button>
      </section>}
      {!data && !message && <p className="text-slate-600">Loading the selected month.</p>}
      {data && data.owners.length === 0 && <p className="rounded-xl bg-white p-4">Request a connection above to see a brother’s Father-related ledger.</p>}
      {data && data.owners.length > 0 && <>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[['Combined opening', data.summary.opening], ['Combined closing', data.summary.closing],
            ['Father-related expenses', data.summary.expenses], ['Transfers from Father', data.summary.received]].map(([label, value]) =>
            <div key={label} className={'rounded-xl border p-4 ' + (label === 'Combined closing' ? 'bg-emerald-50' : 'bg-white')}>
              <p className="text-sm text-slate-600">{label}</p><p className="text-2xl font-bold">{money(value)}</p>
            </div>)}
        </section>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="mb-3 text-xl font-bold">Separate balances</h2>
          <div className="grid gap-3 md:grid-cols-2">{data.owners.map(o => <div key={o.id} className="rounded-lg border p-4">
            <h3 className="font-bold">{o.name}</h3><p className="text-2xl font-bold text-emerald-800">{money(o.closing)}</p>
            <p className="text-sm text-slate-600">Opening {money(o.opening)} · Expenses {money(o.expenses)}</p>
            <p className="text-sm text-slate-600">Transfers {money(o.received)} · Adjustments {money(o.adjustments, true)}</p>
          </div>)}</div>
          <p className="mt-3 text-xs text-slate-600">Balances use each brother’s signed Father account. Combined adjustments {money(data.summary.adjustments, true)}.</p>
        </section>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="mb-3 text-xl font-bold">Father-related expenses by category</h2>
          {data.categories.length ? <ul className="divide-y">{data.categories.map(c => <li key={c.name} className="flex justify-between py-2">
            <span>{c.name}</span><strong>{money(c.amount)}</strong>
          </li>)}</ul> : <p className="text-slate-600">No Father-related expenses this month.</p>}
        </section>
        <section className="overflow-x-auto rounded-xl border bg-white p-5">
          <h2 className="mb-3 text-xl font-bold">Combined monthly ledger</h2>
          <div className="mb-4 flex flex-wrap gap-3">
            <label className="grid gap-1 text-sm font-semibold">Person
              <select value={owner} onChange={e => setOwner(e.target.value)} className="rounded-lg border bg-white px-3 py-2">
                <option value="all">Both / all</option>{data.owners.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">Category
              <select value={category} onChange={e => setCategory(e.target.value)} className="rounded-lg border bg-white px-3 py-2">
                <option value="all">All entries</option>{data.categories.map(c => <option key={c.name} value={'cat:' + c.name}>{c.name}</option>)}
              </select>
            </label>
          </div>
          {rows.length ? <table className="w-full whitespace-nowrap text-left text-sm">
            <thead><tr className="border-b"><th className="p-2">Date</th><th className="p-2">Person</th>
              <th className="p-2">Entry</th><th className="p-2 text-right">Transfer</th><th className="p-2 text-right">Expense</th>
              <th className="p-2 text-right">Change</th><th className="p-2 text-right">Person balance</th><th className="p-2 text-right">Combined</th></tr></thead>
            <tbody>{rows.map(r => <tr key={r.id} className="border-b last:border-0">
              <td className="p-2">{r.date}</td><td className="p-2">{r.ownerName}</td>
              <td className="p-2"><strong>{r.description}</strong><p className="text-xs text-slate-500">{labels[r.kind]}{r.category ? ' · ' + r.category : ''}</p></td>
              <td className="p-2 text-right">{r.incoming !== '0.00' ? money(r.incoming) : '—'}</td>
              <td className="p-2 text-right">{r.outgoing !== '0.00' ? money(r.outgoing) : '—'}</td>
              <td className="p-2 text-right">{money(r.change, true)}</td><td className="p-2 text-right">{money(r.ownerBalance)}</td>
              <td className="p-2 text-right">{money(r.combinedBalance)}</td>
            </tr>)}</tbody>
          </table> : <p className="text-slate-600">No entries match these filters.</p>}
          <p className="mt-3 text-xs text-slate-500">Running balances include all approved entries, even when the table is filtered.</p>
        </section>
      </>}
    </div>
  </main>;
}
