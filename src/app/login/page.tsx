'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [isRegistering, setIsRegistering] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'editor' | 'viewer'>('editor');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const cookies = document.cookie.split(';').map(c => c.trim());
    const roleCookie = cookies.find(c => c.startsWith('user_role='));
    if (roleCookie) {
      const role = roleCookie.split('=')[1];
      if (role === 'viewer') {
        router.push('/family-dashboard');
      } else if (role === 'editor' || role === 'admin') {
        router.push('/accounts/dashboard');
      }
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isRegistering ? 'register' : 'login',
          name,
          email,
          password,
          role,
        }),
      });

      const json = await res.json();
      if (json.success) {
        const user = json.data;

        document.cookie = `user_role=${user.role}; path=/; max-age=86400`;
        document.cookie = `user_id=${user.id}; path=/; max-age=86400`;
        window.dispatchEvent(new Event('budget-auth-change'));

        if (user.role === 'viewer') {
          router.push('/family-dashboard');
        } else if (user.role === 'editor' || user.role === 'admin') {
          router.push('/accounts/dashboard');
        }
      } else {
        setError(json.error || 'Authentication failed');
      }
    } catch (err) {
      console.error(err);
      setError('An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 relative overflow-hidden">
      {/* Decorative dynamic ambient glass background elements */}
      <div className="absolute top-[-20%] left-[-10%] w-125 h-125 rounded-full bg-emerald-100 blur-[120px] opacity-60 pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-125 h-125 rounded-full bg-blue-100 blur-[120px] opacity-60 pointer-events-none" />

      <div className="bg-white/80 backdrop-blur-xl p-8 rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full space-y-6 relative z-10 transition-all duration-300">
        <div className="text-center space-y-1.5">
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">
            {isRegistering ? 'Create an Account' : 'Welcome Back'}
          </h1>
          <p className="text-sm font-semibold text-slate-500">
            Family Expense Tracker & Multi-User Sync
          </p>
        </div>

        {error && (
          <div className="bg-red-50/80 backdrop-blur-sm border border-red-200 text-red-700 p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 animate-shake">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegistering && (
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 tracking-wide uppercase">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="John Doe"
                className="w-full px-4 py-2.5 border border-slate-200 bg-white rounded-xl text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-all shadow-sm"
                required={isRegistering}
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-700 tracking-wide uppercase">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@domain.com"
              className="w-full px-4 py-2.5 border border-slate-200 bg-white rounded-xl text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-all shadow-sm"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-700 tracking-wide uppercase">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-2.5 border border-slate-200 bg-white rounded-xl text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-all shadow-sm"
              required
            />
          </div>

          {isRegistering && (
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700 tracking-wide uppercase">Select Access Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}
                className="w-full px-4 py-2.5 border border-slate-200 bg-white rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:border-slate-900 transition-all shadow-sm cursor-pointer appearance-none"
                style={{ backgroundImage: `url("data:image/svg+xml;utf8,<svg xmlns='http://w3.org' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'></polyline></svg>")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center', backgroundSize: '16px' }}
              >
                <option value="editor">Editor (Dashboard + Father View)</option>
                <option value="viewer">Viewer (Father View Only)</option>
              </select>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-slate-900 text-white font-bold rounded-xl text-sm shadow-md hover:bg-slate-800 focus:ring-4 focus:ring-slate-900/20 active:scale-[0.99] transition-all disabled:opacity-50 disabled:pointer-events-none mt-2 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
                Processing...
              </>
            ) : isRegistering ? 'Register Account' : 'Sign In'}
          </button>
        </form>

        <div className="text-center pt-4 border-t border-slate-100">
          <button
            onClick={() => setIsRegistering(!isRegistering)}
            className="text-xs font-bold text-indigo-600 hover:text-indigo-700 hover:underline transition-all"
          >
            {isRegistering ? 'Already have an account? Login here' : "Don't have an account? Register here"}
          </button>
        </div>
      </div>
    </div>
  );
}
