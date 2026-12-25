'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useSyncExternalStore } from 'react';

const authChangeEvent = 'budget-auth-change';

function subscribeToAuth(callback: () => void) {
  window.addEventListener(authChangeEvent, callback);
  return () => window.removeEventListener(authChangeEvent, callback);
}

function getRoleSnapshot() {
  const roleCookie = document.cookie
    .split(';')
    .map(cookie => cookie.trim())
    .find(cookie => cookie.startsWith('user_role='));
  return roleCookie?.split('=')[1] ?? '';
}

export default function AuthHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const storedRole = useSyncExternalStore(subscribeToAuth, getRoleSnapshot, () => '');
  const role = pathname === '/login' ? '' : storedRole;

  function logout() {
    document.cookie = 'user_role=; path=/; max-age=0; SameSite=Lax';
    document.cookie = 'user_id=; path=/; max-age=0; SameSite=Lax';
    window.dispatchEvent(new Event(authChangeEvent));
    router.replace('/login');
    router.refresh();
  }

  if (!role) return null;

  return (
    <header className="border-b border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 19V5m0 14h16M8 15v-4m4 4V7m4 8v-6" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">Family Budget</p>
            <p className="text-xs font-medium text-slate-500">
              {role === 'viewer' ? 'Family viewer' : 'Personal budget'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 17l5-5-5-5m5 5H3m9-9h6a2 2 0 012 2v14a2 2 0 01-2 2h-6" />
          </svg>
          Sign out
        </button>
      </div>
    </header>
  );
}
