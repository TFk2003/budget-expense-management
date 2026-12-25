'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { buildMonthlyReport } from '@/lib/monthly-report';

type Report = ReturnType<typeof buildMonthlyReport>;
type Result = { month: string; report: Report; actuals: Record<string, string>; closedAt: string | null;
  next: string | null; latest: string | null; first: string | null; current: string; canClose: boolean; canReopen: boolean };
function money(value: string) {
  const negative = value.startsWith('-');
  const [whole, fraction = '00'] = (negative ? value.slice(1) : value).split('.');
  return (negative && /[1-9]/.test(value) ? '−' : '') + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + fraction.padEnd(2, '0');
}
export default function MonthlyReportsPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [result, setResult] = useState<Result | null>(null);
  const [actuals, setActuals] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (!month) return () => { active = false; };
    fetch('/api/monthly-report?month=' + encodeURIComponent(month), { cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Could not load report.');
        if (active) { setResult(data); setActuals(data.actuals || {}); setReason(''); }
      }).catch(error => { if (active) { setResult(null); setMessage(error.message); } });
    return () => { active = false; };
  }, [month, reload]);
  async function action(kind: 'close' | 'reopen') {
    const prompt = kind === 'close'
      ? 'Close this month? Ami will be adjusted with Father and entries through this month will be locked.'
      : 'Reopen this month for corrections? The recorded Ami adjustment will remain and recalculate if affected.';
    if (!window.confirm(prompt)) return;
    setBusy(true); setMessage('');
    try {
      const clean = Object.fromEntries(Object.entries(actuals).filter(([, value]) => value.trim() !== '').map(([id, value]) => [id, value.trim()]));
      const response = await fetch('/api/monthly-report', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, action: kind, actuals: kind === 'close' ? clean : undefined, reason }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not update month.');
      setMessage(kind === 'close' ? 'Month closed.' : 'Month reopened.'); setReload(n => n + 1);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update month.'); }
    finally { setBusy(false); }
  }
  const data = result?.month === month ? result : null;
  const report = data?.report;
  const physical = report?.accounts.filter(a => !['father', 'ami', 'nani'].includes(a.kind)) ?? [];
  return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 md:p-8">
    <div className="mx-auto max-w-5xl space-y-6">
      <Link href="/accounts/dashboard" className="text-sm font-semibold text-emerald-800">← Personal dashboard</Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-bold">Monthly reports</h1><p className="mt-2 text-slate-600">Review balances and close completed months.</p></div>
        <label className="grid gap-1 text-sm font-semibold">Month
          <input type="month" className="rounded-lg border bg-white px-3 py-2" value={month} onChange={e => { setMonth(e.target.value); setMessage(''); }} />
        </label>
      </header>
      {message && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">{message}</p>}
      {!data && !message && <p>Loading report.</p>}
      {data && report && <>
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[['Opening total', report.opening], ['Closing total', report.closing], ['Income', report.income], ['Personal spending', report.spending]].map(([name, value]) =>
            <div key={name} className="rounded-xl border bg-white p-4"><p className="text-sm text-slate-600">{name}</p><p className="text-2xl font-bold">{money(value)}</p></div>)}
        </section>
        <section className="overflow-x-auto rounded-xl border bg-white p-5">
          <h2 className="mb-3 text-xl font-bold">Account roll-forward</h2>
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead><tr className="border-b"><th className="p-2">Account</th><th className="p-2 text-right">Opening</th><th className="p-2 text-right">Setup</th><th className="p-2 text-right">Activity</th><th className="p-2 text-right">Closing</th></tr></thead>
            <tbody>{report.accounts.map(a => <tr key={a.id} className="border-b last:border-0">
              <td className="p-2">{a.name}{!a.includeInTotal && <span className="text-xs text-slate-500"> · Outside total</span>}</td>
              {[a.opening, a.setup, a.activity, a.closing].map((n, i) => <td key={i} className="p-2 text-right">{money(n)}</td>)}
            </tr>)}</tbody>
          </table>
          {report.accounts.length === 0 && <p>No accounts in this period.</p>}
        </section>
        <section className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border bg-white p-5"><h2 className="mb-3 text-xl font-bold">Family activity</h2>
            <ul className="divide-y">{[['Father expenses', report.fatherExpenses], ['From Father', report.fatherReceived],
              ['Mother expenses', report.amiExpenses], ['From Mother', report.amiReceived],
              ['Nani advances', report.naniExpenses], ['Nani repayments', report.naniReceived],
              ['Ami adjustments', report.adjustments], ['Internal transfers', report.transfers]].map(([name, value]) =>
                <li key={name} className="flex justify-between gap-2 py-2"><span>{name}</span><strong>{money(value)}</strong></li>)}</ul>
          </div>
          <div className="rounded-xl border bg-white p-5"><h2 className="mb-3 text-xl font-bold">Personal spending by category</h2>
            {report.categories.length ? <ul className="divide-y">{report.categories.map(c => <li key={c.name} className="flex justify-between py-2"><span>{c.name}</span><strong>{money(c.amount)}</strong></li>)}</ul> : <p>No personal spending this month.</p>}
            <h3 className="mb-2 mt-5 font-bold">Income sources</h3>
            {report.incomeSources.length ? <ul>{report.incomeSources.map(s => <li key={s.name} className="flex justify-between py-1"><span>{s.name}</span><strong>{money(s.amount)}</strong></li>)}</ul> : <p>No income this month.</p>}
          </div>
        </section>
        <section className="rounded-xl border bg-white p-5">
          <h2 className="mb-2 text-xl font-bold">Month closing</h2>
          <p className="mb-3 text-sm text-slate-600">{data.closedAt ? 'Closed and saved.' : 'Open for entries.'} {data.next && 'Next month to close · ' + data.next}</p>
          {data.next && data.next !== month && <button onClick={() => { setMonth(data.next!); setMessage(''); }} className="mb-3 rounded-lg border px-3 py-2">Go to next month to close</button>}
          {data.canClose && <>
            <p className="mb-3 text-sm text-slate-600">Optionally enter actual account balances to reconcile before closing. Blank fields are skipped. Ami is settled automatically.</p>
            <div className="grid gap-3 sm:grid-cols-2">{physical.map(a => <label key={a.id} className="grid gap-1 text-sm font-semibold">
              {a.name} actual · recorded {money(a.closing)}
              <input className="rounded-lg border px-3 py-2" inputMode="decimal" value={actuals[String(a.id)] ?? ''}
                onChange={e => setActuals(previous => ({ ...previous, [String(a.id)]: e.target.value }))} placeholder="Optional" />
            </label>)}</div>
            <button disabled={busy} onClick={() => action('close')} className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white">Close month</button>
          </>}
          {data.canReopen && <>
            <p className="mb-2 text-sm text-slate-600">Reopen the latest month to make corrections.</p>
            <input className="rounded-lg border px-3 py-2" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} placeholder="Reason (optional)" />
            <button disabled={busy} onClick={() => action('reopen')} className="ml-2 rounded-lg border px-4 py-2 font-semibold">Reopen month</button>
          </>}
        </section>
      </>}
    </div>
  </main>;
}
