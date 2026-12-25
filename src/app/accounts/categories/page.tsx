'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type Category = { id: number; name: string; editable: boolean };

export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch('/api/categories', { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.error || 'Could not load categories.');
    setCategories(data.data);
  }
  useEffect(() => {
    let active = true;
    fetch('/api/categories', { cache: 'no-store' }).then(async response => {
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not load categories.');
      if (active) setCategories(data.data);
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/categories', {
        method: editing === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: editing, name })
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not save category.');
      setName(''); setEditing(null); await load(); setMessage('Category saved.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save category.'); }
    finally { setBusy(false); }
  }

  return <main className="min-h-screen bg-slate-100 p-4 text-slate-900 md:p-8">
    <div className="mx-auto max-w-2xl space-y-5">
      <Link href="/accounts/transactions" className="text-sm text-emerald-800 underline">Back to transactions</Link>
      <h1 className="text-3xl font-bold">Categories</h1>
      <form onSubmit={save} className="flex flex-wrap items-end gap-3 rounded-2xl border bg-white p-5">
        <label className="grid flex-1 gap-1 text-sm font-semibold">Category name
          <input value={name} onChange={e => setName(e.target.value)} maxLength={100} required
            className="rounded-lg border px-3 py-2" />
        </label>
        <button disabled={busy} className="rounded-lg bg-emerald-700 px-4 py-2 text-white">{editing === null ? 'Add' : 'Save'}</button>
        {editing !== null && <button type="button" onClick={() => { setEditing(null); setName(''); }} className="px-3 py-2">Cancel</button>}
      </form>
      {message && <p role="status">{message}</p>}
      <ul className="divide-y rounded-2xl border bg-white px-5">
        {categories.map(c => <li key={c.id} className="flex justify-between py-3">
          <span>{c.name}{!c.editable && <small className="ml-2 text-slate-500">Shared category</small>}</span>
          {c.editable && <button onClick={() => { setEditing(c.id); setName(c.name); setMessage(''); }}
            className="text-sm text-emerald-800 underline">Rename</button>}
        </li>)}
      </ul>
    </div>
  </main>;
}
