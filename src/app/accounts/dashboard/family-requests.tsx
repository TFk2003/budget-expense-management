'use client';

import { useEffect, useState } from 'react';
type Requester = { id: number; name: string };
export default function FamilyRequests() {
  const [owner, setOwner] = useState<number | null>(null);
  const [requests, setRequests] = useState<Requester[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    fetch('/api/family-requests', { cache: 'no-store' }).then(async response => {
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not load requests.');
      if (active) { setOwner(data.ownerId); setRequests(data.requests); }
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, [reload]);
  async function decide(id: number, status: 'approved' | 'rejected') {
    if (!owner) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/family-requests', { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ viewerId: id, status }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.error || 'Could not update request.');
      setReload(n => n + 1);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not update request.'); }
    finally { setBusy(false); }
  }
  if (!requests.length && !message) return null;
  return <section className="rounded-xl border bg-white p-5">
    <h2 className="mb-2 text-xl font-bold">Family viewing requests</h2>
    {message && <p role="status" className="text-sm text-red-800">{message}</p>}
    <ul className="divide-y">{requests.map(r => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
      <span>{r.name} requested your Father-related ledger.</span>
      <div className="flex gap-2">
        <button disabled={busy} onClick={() => decide(r.id, 'approved')} className="rounded-lg bg-emerald-700 px-3 py-1 text-white">Approve</button>
        <button disabled={busy} onClick={() => decide(r.id, 'rejected')} className="rounded-lg border px-3 py-1">Decline</button>
      </div>
    </li>)}</ul>
  </section>;
}
