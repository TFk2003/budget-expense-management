'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { eventKinds, monthEnd, type EventKind } from '@/lib/budget-rules';

type Account = { id: number; name: string; kind: string; balance: string };
type Category = { id: number; name: string };
type EventRow = { id: number; revision: number; kind: EventKind; date: string; description: string; amount: string;
  category_id: number | null; income_kind: string | null;
  entries: { accountId: number; name: string; kind: string; change: string }[] };
const labels: Record<EventKind, string> = {
  personal_expense: 'Personal expense', father_expense: 'Father-related expense',
  ami_expense: 'Mother-related expense', nani_expense: 'Nani-side expense',
  father_received: 'Received from Father', ami_received: 'Received from Mother',
  nani_received: 'Received from Nani side', income: 'Income', transfer: 'Transfer between accounts',
  ami_settlement: 'Month-end Ami adjustment'
};
const today = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};
const physicalKind = (kind: string) => !['father', 'ami', 'nani'].includes(kind);

export default function TransactionsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [editing, setEditing] = useState<EventRow | null>(null);
  const [kind, setKind] = useState<EventKind>('personal_expense');
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [targetId, setTargetId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [incomeKind, setIncomeKind] = useState('salary');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const requestKey = useRef<string | null>(null);

  async function refresh() {
    const [a, t] = await Promise.all([fetch('/api/budget-accounts', { cache: 'no-store' }),
      fetch('/api/budget-transactions', { cache: 'no-store' })]);
    const [aj, tj] = await Promise.all([a.json(), t.json()]);
    if (!a.ok || !aj.success) throw new Error(aj.error || 'Could not load accounts.');
    if (!t.ok || !tj.success) throw new Error(tj.error || 'Could not load transactions.');
    setAccounts(aj.data); setEvents(tj.data); setCategories(tj.categories); setHasMore(tj.hasMore);
  }
  useEffect(() => {
    let active = true;
    Promise.all([fetch('/api/budget-accounts', { cache: 'no-store' }),
      fetch('/api/budget-transactions', { cache: 'no-store' })])
      .then(async ([a, t]) => {
        const [aj, tj] = await Promise.all([a.json(), t.json()]);
        if (!a.ok || !aj.success) throw new Error(aj.error || 'Could not load accounts.');
        if (!t.ok || !tj.success) throw new Error(tj.error || 'Could not load transactions.');
        if (active) {
          setAccounts(aj.data); setEvents(tj.data); setCategories(tj.categories); setHasMore(tj.hasMore);
          const requested = new URLSearchParams(window.location.search).get('type');
          if (requested && (eventKinds as readonly string[]).includes(requested)) setKind(requested as EventKind);
        }
      }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);
  const physical = accounts.filter(a => physicalKind(a.kind));
  const settlement = kind === 'ami_settlement';
  function resetForm() {
    setEditing(null); setAmount(''); setDescription(''); setCategoryId('');
    setAccountId(''); setTargetId(''); setKind('personal_expense'); setDate(today()); setIncomeKind('salary');
    requestKey.current = null;
  }
  function edit(row: EventRow) {
    setEditing(row); setKind(row.kind); setDate(row.date); setDescription(row.description);
    setAmount(row.kind === 'ami_settlement' ? '' : row.amount);
    setCategoryId(row.category_id ? String(row.category_id) : ''); setIncomeKind(row.income_kind || 'salary');
    const cash = row.entries.filter(a => physicalKind(a.kind));
    const from = row.kind === 'transfer' ? cash.find(a => a.change.startsWith('-')) : cash[0];
    const to = row.kind === 'transfer' ? cash.find(a => !a.change.startsWith('-')) : undefined;
    setAccountId(from ? String(from.accountId) : ''); setTargetId(to ? String(to.accountId) : '');
    requestKey.current = null; setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setBusy(true); setMessage('');
    try {
      if (settlement && !monthEnd(date)) throw new Error('Choose the last day of the month.');
      if (!requestKey.current) requestKey.current = crypto.randomUUID();
      const input = { kind, date, description, amount: settlement ? '' : amount,
        accountId: settlement ? null : Number(accountId) || null,
        targetAccountId: kind === 'transfer' ? Number(targetId) || null : null,
        categoryId: settlement ? null : Number(categoryId) || null, incomeKind: kind === 'income' ? incomeKind : null,
        requestKey: requestKey.current };
      const response = await fetch('/api/budget-transactions', {
        method: editing ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editing ? { id: editing.id, revision: editing.revision, input } : input)
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not save transaction.');
      resetForm(); setMessage(editing ? 'Transaction updated.' : 'Transaction saved.');
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save transaction.'); }
    finally { setBusy(false); }
  }
  async function remove(row: EventRow) {
    const warning = row.kind === 'ami_settlement' ? ' Later Ami settlements will be recalculated.' : '';
    if (!window.confirm('Delete this transaction and reverse its balance changes?' + warning)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/budget-transactions', { method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: row.id, revision: row.revision }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not delete transaction.');
      if (editing?.id === row.id) resetForm();
      setMessage('Transaction deleted.'); await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not delete transaction.'); }
    finally { setBusy(false); }
  }
  async function more() {
    setBusy(true);
    try {
      const response = await fetch('/api/budget-transactions?offset=' + events.length, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Could not load more.');
      setEvents(previous => [...previous, ...result.data.filter((r: EventRow) => !previous.some(e => e.id === r.id))]);
      setHasMore(result.hasMore);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not load more.'); }
    finally { setBusy(false); }
  }
  const input = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900';
  return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 md:p-8">
    <div className="mx-auto max-w-3xl space-y-6">
      <Link className="text-sm font-semibold text-emerald-800" href="/accounts">← Accounts setup</Link>
      <header><h1 className="text-3xl font-bold">Budget transactions</h1>
        <p className="mt-2 text-slate-600">Record and correct activity against your continuous accounts.</p></header>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="mb-4 text-xl font-bold">{editing ? 'Edit transaction' : 'Add transaction'}</h2>
        <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Type
            <select className={input} value={kind} disabled={editing?.kind === 'ami_settlement'} onChange={e => setKind(e.target.value as EventKind)}>
              {eventKinds.filter(k => !editing || (k === 'ami_settlement') === (editing.kind === 'ami_settlement'))
                .map(k => <option key={k} value={k}>{labels[k]}</option>)}
            </select></label>
          <label className="grid gap-1 text-sm font-semibold">Date
            <input className={input} type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
          <label className="grid gap-1 text-sm font-semibold sm:col-span-2">Description
            <input className={input} required maxLength={500} value={description} onChange={e => setDescription(e.target.value)} /></label>
          {!settlement && <>
            <label className="grid gap-1 text-sm font-semibold">Amount
              <input className={input} required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
            <label className="grid gap-1 text-sm font-semibold">{kind === 'transfer' ? 'From account' : 'Payment or receiving account'}
              <select className={input} required value={accountId} onChange={e => setAccountId(e.target.value)}>
                <option value="">Choose account</option>{physical.map(a => <option key={a.id} value={a.id}>{a.name} · {a.balance}</option>)}
              </select></label>
            {kind === 'transfer' && <label className="grid gap-1 text-sm font-semibold">To account
              <select className={input} required value={targetId} onChange={e => setTargetId(e.target.value)}>
                <option value="">Choose account</option>{physical.filter(a => String(a.id) !== accountId).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select></label>}
            {kind === 'income' && <label className="grid gap-1 text-sm font-semibold">Income source
              <select className={input} value={incomeKind} onChange={e => setIncomeKind(e.target.value)}>
                <option value="salary">Salary</option><option value="gift">Gift</option><option value="prize">Prize</option>
              </select></label>}
          </>}
          {!settlement && <label className="grid gap-1 text-sm font-semibold">Category
            <select className={input} value={categoryId} onChange={e => setCategoryId(e.target.value)}>
              <option value="">Uncategorized</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>}
          {settlement && <p className="text-sm text-slate-600 sm:col-span-2">Ami is calculated at month-end. Changes can recalculate later settlements.</p>}
          <div className="flex gap-3 sm:col-span-2">
            <button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-50">{editing ? 'Save changes' : 'Save transaction'}</button>
            {editing && <button type="button" disabled={busy} onClick={resetForm} className="rounded-lg border px-4 py-2">Cancel</button>}
          </div>
        </form>
        {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      </section>
      <section className="rounded-2xl border bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-xl font-bold">Transactions</h2>
        {events.length === 0 && <p className="text-slate-600">No transactions yet.</p>}
        <ul className="divide-y">{events.map(v => <li key={v.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><strong>{v.description}</strong><p className="text-sm text-slate-600">{v.date} · {labels[v.kind]} · {v.amount}</p>
            <p className="text-xs text-slate-500">{v.entries.map(e => e.name + ' ' + e.change).join(' / ')}</p></div>
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => edit(v)} className="rounded-lg border px-3 py-1">Edit</button>
            <button disabled={busy} onClick={() => remove(v)} className="rounded-lg border border-red-300 px-3 py-1 text-red-800">Delete</button>
          </div>
        </li>)}</ul>
        {hasMore && <button disabled={busy} onClick={more} className="mt-3 rounded-lg border px-4 py-2">Load older transactions</button>}
      </section>
    </div>
  </main>;
}
