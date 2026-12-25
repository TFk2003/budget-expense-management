'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { accountKinds, type AccountKind } from '@/lib/budget-accounts';

type Account = {
  id: number; name: string; kind: AccountKind; include_in_total: boolean;
  balance: string; opening_date: string; opening_amount: string; activity_count: string;
};
const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};

export default function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('cash');
  const [amount, setAmount] = useState('0');
  const [date, setDate] = useState(today);
  const [editing, setEditing] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch('/api/budget-accounts', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Could not load accounts.');
    setAccounts(data.data);
  }
  useEffect(() => {
    let active = true;
    fetch('/api/budget-accounts', { cache: 'no-store' })
      .then(async response => {
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Could not load accounts.');
        if (active) setAccounts(data.data);
      })
      .catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);

  function reset() {
    setEditing(null); setName(''); setKind('cash'); setAmount('0'); setDate(today());
  }
  function edit(account: Account) {
    setEditing(account.id); setName(account.name); setKind(account.kind);
    setAmount(account.opening_amount); setDate(account.opening_date); setMessage('');
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/budget-accounts', {
        method: editing === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editing, name, kind, amount, openingDate: date })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not save account.');
      reset(); await load(); setMessage('Opening balance saved.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save account.'); }
    finally { setBusy(false); }
  }
  const input = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';
  return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 md:p-8">
    <div className="mx-auto max-w-3xl space-y-6">
      <Link className="text-sm font-semibold text-emerald-800" href="/accounts/dashboard">← Dashboard</Link>
      <div className="flex flex-wrap gap-3">
        <Link className="inline-block rounded-lg border bg-white px-4 py-2 text-emerald-800" href="/accounts/dashboard">Personal dashboard</Link>
        <Link className="inline-block rounded-lg bg-emerald-700 px-4 py-2 text-white" href="/accounts/transactions">Add transactions</Link>
        <Link className="inline-block rounded-lg border bg-white px-4 py-2 text-emerald-800" href="/accounts/father">Father balance</Link>
        <Link className="inline-block rounded-lg border bg-white px-4 py-2 text-emerald-800" href="/accounts/categories">Categories</Link>
      </div>
      <header><h1 className="text-3xl font-bold">Accounts and opening balances</h1>
        <p className="mt-2 text-slate-600">Continuous accounts for your budget. Set each opening balance once.</p>
      </header>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-bold">{editing === null ? 'Add account' : 'Edit opening balance'}</h2>
        <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Account name
            <input className={input} value={name} onChange={e => setName(e.target.value)} required maxLength={100} disabled={editing !== null} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Account type
            <select className={input} value={kind} onChange={e => setKind(e.target.value as AccountKind)} disabled={editing !== null}>
              {accountKinds.map(k => <option key={k} value={k}>{k[0].toUpperCase()+k.slice(1)}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Opening amount
            <input className={input} value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">Opening date
            <input className={input} type="date" value={date} onChange={e => setDate(e.target.value)} required />
          </label>
          <div className="flex gap-3 sm:col-span-2">
            <button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">Save</button>
            {editing !== null && <button type="button" onClick={reset} className="rounded-lg border px-4 py-2">Cancel</button>}
          </div>
        </form>
        {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-xl font-bold">Your accounts</h2>
        {accounts.length === 0 && <p className="text-slate-600">No continuous accounts configured yet.</p>}
        <ul className="divide-y">{accounts.map(a => <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><strong>{a.name}</strong><p className="text-sm text-slate-600">{a.kind} · {a.include_in_total ? 'Included in total' : 'Excluded from total'} · {a.balance}</p>
            <p className="text-xs text-slate-500">Opening {a.opening_amount} on {a.opening_date}</p></div>
          {Number(a.activity_count) === 0 && <button className="rounded-lg border px-3 py-1 text-sm" onClick={() => edit(a)}>Edit opening</button>}
        </li>)}</ul>
      </section>
      <p className="text-sm text-slate-600">Nani is tracked separately from the personal total. These continuous accounts are separate from the existing monthly wallet dashboard.</p>
    </div>
  </main>;
}
