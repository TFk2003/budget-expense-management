'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';

type Wallet = { id: number; name: string; balance: number };
type Category = { id: number; name: string; is_shared_with_father: boolean };
type Transaction = {
  id: number;
  date: string;
  description: string;
  amount: number;
  type: string;
  wallet_id?: number;
  wallet_name?: string;
  target_wallet_id?: number;
  target_wallet_name?: string;
  category_id?: number;
  category_name?: string;
};

const MONTH_INDEX_LOOKUP: Record<string, number> = {
  January: 0, February: 1, March: 2, April: 3, May: 4, June: 5,
  July: 6, August: 7, September: 8, October: 9, November: 10, December: 11,
};

const getCurrentMonthLabel = () =>
  new Date().toLocaleString('default', { month: 'long', year: 'numeric' });

const getMonthStartFromLabel = (monthLabel: string) => {
  const [monthName, yearText] = monthLabel.split(' ');
  const monthIndex = MONTH_INDEX_LOOKUP[monthName] ?? 0;
  const yearNumber = Number(yearText);
  return `${yearNumber}-${String(monthIndex + 1).padStart(2, '0')}-01`;
};

const formatDateInputValue = (value: string) => value.slice(0, 10);

const formatDateForDisplay = (value: string) => {
  const [year, month, day] = formatDateInputValue(value).split('-').map(Number);
  if (!year || !month || !day) return value;
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(year, month - 1, day));
};

export default function DashboardPage() {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);

  // New Month Initialization Modal State
  const [showNewMonthModal, setShowNewMonthModal] = useState(false);
  const [newMonthInput, setNewMonthInput] = useState('');
  const [copyPreviousWallets, setCopyPreviousWallets] = useState(true);

  // Sync / Viewer Request State
  const [targetUserId, setTargetUserId] = useState<string>('2');

  // Selected Month Filter for Dashboard
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthLabel);

  // Daily Entry Form State
  const [date, setDate] = useState(() => getMonthStartFromLabel(getCurrentMonthLabel()));
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [walletId, setWalletId] = useState('');
  const [targetWalletId, setTargetWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [provider, setProvider] = useState<'Talha' | 'Father'>('Talha');
  const [loading, setLoading] = useState(false);

  // Edit Modal State
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editType, setEditType] = useState<'expense' | 'income' | 'transfer'>('expense');
  const [editWalletId, setEditWalletId] = useState('');
  const [editTargetWalletId, setEditTargetWalletId] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');

  // Category Manager Modal State
  const [showCatModal, setShowCatModal] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catNameInput, setCatNameInput] = useState('');
  const [catSharedInput, setCatSharedInput] = useState(true);

  // Wallet Manager Modal State
  const [showWalletModal, setShowWalletModal] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);
  const [walletNameInput, setWalletNameInput] = useState('');
  const [walletBalanceInput, setWalletBalanceInput] = useState('');

  const [userId] = useState<number | null>(() => {
    if (typeof document === 'undefined') return null;

    const userIdCookie = document.cookie
      .split(';')
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith('user_id='));
    const parsedUserId = Number(userIdCookie?.split('=')[1]);

    return Number.isInteger(parsedUserId) && parsedUserId > 0 ? parsedUserId : null;
  });

  const fetchCategories = useCallback(async () => {
    try {
      const res = await fetch(`/api/categories?userId=${userId}`);
      const json = await res.json();
      if (json.success) setCategories(json.data);
    } catch (err) {
      console.error(err);
    }
  }, [userId]);

  const fetchData = useCallback(async () => {
    if (userId === null) return;

    try {
      const resW = await fetch(`/api/wallets?userId=${userId}&month=${encodeURIComponent(selectedMonth)}`);
      const jsonW = await resW.json();
      if (jsonW.success) {
        setWallets(jsonW.data);
        if (jsonW.data.length > 0 && !walletId) setWalletId(String(jsonW.data[0].id));
      }

      const resT = await fetch(`/api/transactions?userId=${userId}&month=${encodeURIComponent(selectedMonth)}`);
      const jsonT = await resT.json();
      if (jsonT.success) {
        setTransactions(jsonT.data);
        setAvailableMonths(jsonT.availableMonths ?? []);
      }
    } catch (err) {
      console.error(err);
    }
  }, [userId, walletId, selectedMonth]);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchCategories();
      void fetchData();
    });
  }, [fetchCategories, fetchData]);

  const selectedMonthDate = useMemo(() => {
    const [monthName, yearText] = selectedMonth.split(' ');
    const monthIndex = MONTH_INDEX_LOOKUP[monthName] ?? 0;
    const yearNumber = Number(yearText);
    const monthStart = new Date(yearNumber, monthIndex, 1);
    const monthEnd = new Date(yearNumber, monthIndex + 1, 0);
    return {
      start: `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}-01`,
      end: `${monthEnd.getFullYear()}-${String(monthEnd.getMonth() + 1).padStart(2, '0')}-${String(monthEnd.getDate()).padStart(2, '0')}`,
      endDate: monthEnd,
    };
  }, [selectedMonth]);

  const monthOptions = useMemo(() => {
    const labels = new Set<string>();
    labels.add(selectedMonth);
    labels.add(getCurrentMonthLabel());

    availableMonths.forEach((month) => labels.add(month));

    transactions.forEach((transaction) => {
      if (!transaction.date) return;
      const txDate = new Date(`${transaction.date}T00:00:00`);
      if (Number.isNaN(txDate.getTime())) return;
      labels.add(txDate.toLocaleString('default', { month: 'long', year: 'numeric' }));
    });

    return [...labels].sort((a, b) => {
      const [aMonthName, aYearText] = a.split(' ');
      const [bMonthName, bYearText] = b.split(' ');
      const aDate = new Date(Number(aYearText), MONTH_INDEX_LOOKUP[aMonthName] ?? 0, 1);
      const bDate = new Date(Number(bYearText), MONTH_INDEX_LOOKUP[bMonthName] ?? 0, 1);
      return bDate.getTime() - aDate.getTime();
    });
  }, [availableMonths, selectedMonth, transactions]);

  // Create New Month Logic
  const handleCreateMonth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMonthInput) return;

    try {
      const res = await fetch('/api/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'initializeMonth',
          userId,
          month: newMonthInput,
          copyPrevious: copyPreviousWallets,
          previousMonth: selectedMonth,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setSelectedMonth(newMonthInput);
        setDate(getMonthStartFromLabel(newMonthInput));
        setShowNewMonthModal(false);
        setNewMonthInput('');
        fetchData();
      } else {
        alert(json.error);
      }
    } catch (err) { console.error(err); }
  };

  // Target User Access Request Sync
  const handleUpdateUserSync = async () => {
    try {
      const res = await fetch('/api/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, viewingUserId: parseInt(targetUserId) }),
      });
      const json = await res.json();
      if (json.success) alert('User access request updated successfully!');
    } catch (err) { console.error(err); }
  };

  const handleLogout = () => {
    // Clear the authentication cookies by setting max-age to 0
    document.cookie = 'user_role=; path=/; max-age=0;';
    document.cookie = 'user_id=; path=/; max-age=0;';
    
    // Replace current history so back button cannot return to protected views
    window.location.replace('/login');
  };

  const walletBalancesForSelectedMonth = useMemo(() => {
    const balanceMap = new Map<number, number>();

    wallets.forEach((wallet) => {
      balanceMap.set(wallet.id, Number(wallet.balance) || 0);
    });

    const fatherWallet = wallets.find((w) => w.name?.toLowerCase() === 'father');
    const fatherWalletId = fatherWallet?.id;

    const categoryMap = new Map(categories.map((c) => [c.id, c]));

    const futureTransactions = [...transactions]
      .filter((transaction) => {
        const txDate = transaction.date ? new Date(`${transaction.date}T00:00:00`) : null;
        return !!txDate && txDate > selectedMonthDate.endDate;
      })
      .sort((a, b) => new Date(`${b.date}T00:00:00`).getTime() - new Date(`${a.date}T00:00:00`).getTime());

    for (const transaction of futureTransactions) {
      const amount = Number(transaction.amount) || 0;
      const sourceWalletId = transaction.wallet_id;
      const targetWalletId = transaction.target_wallet_id;

      if (sourceWalletId && transaction.type === 'expense') {
        balanceMap.set(sourceWalletId, (balanceMap.get(sourceWalletId) ?? 0) + amount);
        const category = transaction.category_id ? categoryMap.get(transaction.category_id) : null;
        if (category?.is_shared_with_father && fatherWalletId) {
            balanceMap.set(fatherWalletId, (balanceMap.get(fatherWalletId) ?? 0) - amount);
        }
      }

      if (sourceWalletId && transaction.type === 'income') {
        balanceMap.set(sourceWalletId, (balanceMap.get(sourceWalletId) ?? 0) - amount);
      }

      if (sourceWalletId && transaction.type === 'transfer') {
        balanceMap.set(sourceWalletId, (balanceMap.get(sourceWalletId) ?? 0) + amount);
      }

      if (targetWalletId && transaction.type === 'transfer') {
        balanceMap.set(targetWalletId, (balanceMap.get(targetWalletId) ?? 0) - amount);
      }
    }

    return wallets.map((wallet) => ({
      ...wallet,
      balance: Number(balanceMap.get(wallet.id) ?? wallet.balance),
    }));
  }, [selectedMonthDate.endDate, transactions, wallets, categories]);

  useEffect(() => {
    if (userId === null || walletBalancesForSelectedMonth.length === 0) return;

    const saveMonthlySnapshot = async () => {
      try {
        await fetch('/api/wallets', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: 'upsertMonthlyBalances',
            userId,
            month: selectedMonth,
            wallets: walletBalancesForSelectedMonth.map((wallet) => ({
              name: wallet.name,
              balance: Number(wallet.balance) || 0,
            })),
          }),
        });
      } catch (err) {
        console.error(err);
      }
    };

    void saveMonthlySnapshot();
  }, [selectedMonth, userId, walletBalancesForSelectedMonth]);

  // Calculate Total Net Balance across all wallets for the selected month
  const totalNetBalance = walletBalancesForSelectedMonth.reduce((acc, w) => acc + Number(w.balance), 0);

  // Filter transactions by selected month and sort in ASCENDING order (oldest to newest)
  const filteredTransactions = transactions
    .filter(t => t.date && new Date(t.date).toLocaleString('default', { month: 'long', year: 'numeric' }) === selectedMonth)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // Calculate Total Spend in recent records
  // const totalSpend = filteredTransactions
  //   .filter(t => {
  //     if (t.type === 'expense' && t.category_name !== 'nani') return true;
  //     if (t.type === 'transfer' && (t.target_wallet_name?.toLowerCase() !== 'wallet' && t.target_wallet_name?.toLowerCase() !== 'bank')) return true; // Exclude bank-to-wallet increases
  //     return false;
  //   })
  //   .reduce((acc, t) => acc + Number(t.amount), 0);
  const totalSpend = filteredTransactions
    .filter(t => t.type === 'expense' && t.category_name !== 'nani')
    .reduce((acc, t) => acc + Number(t.amount), 0);

  // Date constraints for input validation based on selected month
  const dateLimits = useMemo(
    () => ({ min: selectedMonthDate.start, max: selectedMonthDate.end }),
    [selectedMonthDate.end, selectedMonthDate.start]
  );

  // CATEGORY CRUD ACTIONS
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNameInput) return;

    const method = editingCat ? 'PUT' : 'POST';
    const body = editingCat
      ? { id: editingCat.id, name: catNameInput, isSharedWithFather: catSharedInput }
      : { name: catNameInput, isSharedWithFather: catSharedInput };

    const res = await fetch('/api/categories', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (json.success) {
      setCatNameInput('');
      setEditingCat(null);
      fetchCategories();
    } else {
      alert(json.error);
    }
  };

  const handleDeleteCategory = async (id: number) => {
    if (!confirm('Are you sure you want to delete this category?')) return;
    const res = await fetch(`/api/categories?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.success) {
      fetchCategories();
    } else {
      alert(json.error);
    }
  };

  // WALLET CRUD ACTIONS
  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletNameInput) return;

    const method = editingWallet ? 'PUT' : 'POST';
    const body = editingWallet
      ? { id: editingWallet.id, name: walletNameInput, balance: parseFloat(walletBalanceInput) || 0 }
      : { userId, name: walletNameInput, balance: parseFloat(walletBalanceInput) || 0 };

    const res = await fetch('/api/wallets', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (json.success) {
      setWalletNameInput('');
      setWalletBalanceInput('');
      setEditingWallet(null);
      fetchData();
    } else {
      alert(json.error);
    }
  };

  const handleDeleteWallet = async (id: number) => {
    if (!confirm('Are you sure you want to delete this wallet account?')) return;
    const res = await fetch(`/api/wallets?id=${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (json.success) {
      fetchData();
    } else {
      alert(json.error);
    }
  };

  // DAILY ENTRY SUBMIT
  const handleSubmitEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description || !amount || !walletId) {
      alert('Please fill out date, item description, and amount.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          date,
          description,
          amount: parseFloat(amount),
          type: type,
          walletId: parseInt(walletId),
          targetWalletId: targetWalletId ? parseInt(targetWalletId) : null,
          categoryId: categoryId ? parseInt(categoryId) : null,
          provider,
        }),
      });

      const json = await res.json();
      if (json.success) {
        setDescription('');
        setAmount('');
        setTargetWalletId('');
        setCategoryId('');
        setType('expense');
        setProvider('Talha');
        setTargetWalletId('');
        setWalletId(wallets.length > 0 ? String(wallets[0].id) : '');
        fetchData();
      } else {
        alert(json.error);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;

    try {
      const res = await fetch('/api/transactions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingTx.id,
          date: editDate,
          description: editDesc,
          amount: parseFloat(editAmount),
          type: editType,
          walletId: parseInt(editWalletId),
          targetWalletId: editType === 'transfer' ? (editTargetWalletId ? parseInt(editTargetWalletId) : null) : null,
          categoryId: editCategoryId ? parseInt(editCategoryId) : null,
        }),
      });

      const json = await res.json();
      if (json.success) {
        setEditingTx(null);
        fetchData();
      } else {
        alert(json.error);
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 p-4 md:p-8 text-gray-900">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Header */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl shadow-md border border-gray-200">
          <div>
            <h1 className="text-2xl font-extrabold text-gray-900">Expense Tracker Dashboard</h1>
            <p className="text-sm text-gray-600 font-semibold">Multi-User Sync & Automated Balance Management</p>
          </div>
          {/* Widen the controls container to full width on mobile, and allow expansion on desktop */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto md:flex-1 md:justify-end">
            {/* Left-grouped control actions */}
            <div className="flex flex-wrap gap-2">
              <button 
                onClick={() => setShowNewMonthModal(true)}
                className="px-4 py-2 bg-emerald-700 text-white font-bold text-sm rounded-xl hover:bg-emerald-800 transition shadow-sm"
              >
                + Add New Month
              </button>
              <button 
                onClick={() => { setEditingWallet(null); setWalletNameInput(''); setWalletBalanceInput(''); setShowWalletModal(true); }}
                className="px-4 py-2 bg-slate-800 text-white font-bold text-sm rounded-xl hover:bg-black transition shadow-sm"
              >
                ⚙ Manage Wallets
              </button>
              <button 
                onClick={() => { setEditingCat(null); setCatNameInput(''); setCatSharedInput(true); setShowCatModal(true); }}
                className="px-4 py-2 bg-slate-800 text-white font-bold text-sm rounded-xl hover:bg-black transition shadow-sm"
              >
                ⚙ Manage Categories
              </button>
              <a href="/father-view" target="_blank" className="px-4 py-2 bg-emerald-700 text-white font-bold text-sm rounded-xl hover:bg-emerald-800 transition shadow-sm">
                Open Father View ↗
              </a>
            </div>

            {/* Logout Button pushed to the absolute right side using md:ml-auto */}
            <button 
              onClick={handleLogout}
              className="px-4 py-2 bg-red-600 text-white font-bold text-sm rounded-xl hover:bg-red-700 transition md:ml-auto"
            >
              Logout
            </button>
          </div>
        </div>

        {/* Sync & Target Viewer Access Option */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase text-gray-700">Link / Grant View Access to User ID:</span>
            <input 
              type="number" 
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="w-20 px-3 py-1.5 border rounded-xl text-sm font-bold"
            />
          </div>
          <button onClick={handleUpdateUserSync} className="px-4 py-2 bg-black text-white text-xs font-bold rounded-xl">
            Update Viewer Approval
          </button>
        </div>

        {/* Month Selector Filter Bar for Dashboard */}
        <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-200 flex items-center justify-between">
          <span className="text-xs font-black uppercase text-gray-700">Active Working Month:</span>
          <select 
            value={selectedMonth} 
            onChange={(e) => {
              const nextMonth = e.target.value;
              setSelectedMonth(nextMonth);
              setDate(getMonthStartFromLabel(nextMonth));
            }}
            className="px-4 py-2 bg-gray-50 border border-gray-300 rounded-xl font-extrabold text-sm text-gray-900"
          >
            {monthOptions.map((month) => (
              <option key={month} value={month}>{month}</option>
            ))}
          </select>
        </div>

        {/* Total Net Balance & Account Balances */}
        <div className="space-y-4">
          <div className="bg-black text-white p-6 rounded-2xl shadow-md flex justify-between items-center">
            <div>
              <span className="text-xs uppercase tracking-widest text-gray-400 font-bold">Total Net Balance (Sum of All Accounts)</span>
              <h2 className="text-3xl font-black mt-1">Rs. {totalNetBalance.toLocaleString()}</h2>
            </div>
            <div className="text-right">
              <span className="px-3 py-1 bg-gray-800 text-gray-300 text-xs font-bold rounded-lg">Live Sync</span>
            </div>
          </div>

           <div className="flex justify-between items-center mb-3">
            <h2 className="text-lg font-extrabold text-gray-900">Account Balances</h2>
            <button 
              onClick={() => setShowWalletModal(true)} 
              className="text-xs font-bold text-emerald-800 hover:underline"
            >
              + Edit / Add Wallets
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
            {walletBalancesForSelectedMonth.map((w) => (
              <div key={w.id} className="bg-white p-4 rounded-2xl shadow-sm border border-gray-200">
                <span className="text-xs font-bold uppercase tracking-wider text-gray-500">{w.name}</span>
                <span className="block text-lg font-black text-gray-900 mt-1">Rs. {Number(w.balance).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Entry Form & History */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* Daily Record Entry Form */}
          <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-200 lg:col-span-1 h-fit">
            <h2 className="text-lg font-extrabold text-gray-900 mb-4 border-b pb-2">Add Daily Entry</h2>
            <form onSubmit={handleSubmitEntry} className="space-y-4">
              
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">Transaction Type</label>
                <select 
                  value={type} 
                  onChange={(e) => setType(e.target.value as 'expense' | 'income' | 'transfer')}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                >
                  <option value="expense">Expense (Deduct)</option>
                  <option value="income">Income / Received (Add)</option>
                  <option value="transfer">Transfer (Bank ➔ Trade, etc.)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">Provider</label>
                <select 
                  value={provider} 
                  onChange={(e) => setProvider(e.target.value as 'Talha' | 'Father')}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                >
                  <option value="Talha">Talha</option>
                  <option value="Father">Father</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">Date (Must be in {selectedMonth})</label>
                <input 
                  type="date" 
                  value={date} 
                  min={dateLimits.min}
                  max={dateLimits.max}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">Item / Description</label>
                <input 
                  type="text" 
                  placeholder="e.g. bike, vegetable, fuel" 
                  value={description} 
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 placeholder-gray-400 focus:bg-white focus:ring-2 focus:ring-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">Amount (Rs.)</label>
                <input 
                  type="number" 
                  step="any"
                  placeholder="1300" 
                  value={amount} 
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 placeholder-gray-400 focus:bg-white focus:ring-2 focus:ring-black"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">
                  {type === 'transfer' ? 'From Account (Source)' : 'Source Account'}
                </label>
                <select 
                  value={walletId} 
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name} (Bal: {w.balance})</option>
                  ))}
                </select>
              </div>

              {type === 'transfer' && (
                <div>
                  <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">To Account (Destination)</label>
                  <select 
                    value={targetWalletId} 
                    onChange={(e) => setTargetWalletId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                  >
                    <option value="">-- Select Target Account --</option>
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {/* Category Field available for all record types */}
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase tracking-wide mb-1">Category</label>
                <select 
                  value={categoryId} 
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                >
                  <option value="">-- Select Category --</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <button 
                type="submit" 
                disabled={loading}
                className="w-full py-3.5 bg-black text-white font-black rounded-xl hover:bg-gray-800 transition text-sm shadow-md"
              >
                {loading ? 'Saving...' : 'Add Record'}
              </button>
            </form>
          </div>

          {/* Records Table */}
          <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-200 lg:col-span-2 space-y-4">
            <div className="flex justify-between items-center border-b pb-2">
              <h2 className="text-lg font-extrabold text-gray-900">Recent Records</h2>
              <div className="text-sm font-bold text-red-600 bg-red-50 px-3 py-1 rounded-xl border border-red-200">
                Total Expenses: Rs. {totalSpend.toLocaleString()}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-700 font-extrabold uppercase text-xs">
                    <th className="pb-3">Date</th>
                    <th className="pb-3">Item</th>
                    <th className="pb-3">Account</th>
                    <th className="pb-3">Category</th>
                    <th className="pb-3 text-right">Amount</th>
                    <th className="pb-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-gray-400 font-bold">No records found for {selectedMonth}.</td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-gray-50">
                        <td className="py-3 font-semibold text-gray-800">{formatDateForDisplay(tx.date)}</td>
                        <td className="py-3 font-bold text-gray-900">{tx.description}</td>
                        <td className="py-3 font-semibold text-gray-700">{tx.wallet_name}</td>
                        <td className="py-3">
                          <span className="px-2.5 py-1 rounded-md text-xs font-extrabold bg-gray-100 text-gray-800 border">
                            {tx.category_name || 'Uncategorized'}
                          </span>
                        </td>
                        <td className={`py-3 text-right font-black ${tx.type === 'expense' ? 'text-red-600' : 'text-emerald-600'}`}>
                          {tx.type === 'expense' ? '-' : '+'}Rs. {Number(tx.amount).toLocaleString()}
                        </td>
                        <td className="py-3 text-center">
                          <button 
                            onClick={() => {
                            setEditingTx(tx);
                            setEditDate(formatDateInputValue(tx.date));
                            setEditDesc(tx.description);
                            setEditAmount(String(tx.amount));
                              setEditType(tx.type as 'expense' | 'income' | 'transfer');
                              setEditWalletId(tx.wallet_id ? String(tx.wallet_id) : '');
                              setEditTargetWalletId(tx.target_wallet_id ? String(tx.target_wallet_id) : '');
                            setEditCategoryId(tx.category_id ? String(tx.category_id) : '');
                          }}
                           className="px-3 py-1 bg-slate-200 text-slate-800 font-bold text-xs rounded-lg hover:bg-slate-300"
                            >
                            Edit
                            </button>
                        </td> 
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>

      </div>
      
      {/* NEW MONTH MODAL */}
      {showNewMonthModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-2xl max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="text-lg font-extrabold">Create New Working Month</h3>
            <form onSubmit={handleCreateMonth} className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase mb-1">Month Label (e.g. November 2026)</label>
                <input 
                  type="text" 
                  placeholder="November 2026"
                  value={newMonthInput}
                  onChange={(e) => setNewMonthInput(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-sm font-bold"
                  required
                />
              </div>
              <div className="flex items-center gap-2">
                <input 
                  type="checkbox" 
                  id="copyWallets"
                  checked={copyPreviousWallets}
                  onChange={(e) => setCopyPreviousWallets(e.target.checked)}
                  className="w-4 h-4 cursor-pointer"
                />
                <label htmlFor="copyWallets" className="text-xs font-bold text-gray-700 cursor-pointer">
                  Copy previous month&apos;s wallet balances (or create at least one fresh wallet)
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowNewMonthModal(false)} className="px-4 py-2 bg-gray-200 text-sm font-bold rounded-xl">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-black text-white text-sm font-extrabold rounded-xl">Create Month</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT TRANSACTION MODAL */}
      {editingTx && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-2xl max-w-md w-full space-y-4 shadow-2xl border border-gray-300">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-extrabold text-gray-900">Edit Transaction Row</h3>
              <button onClick={() => setEditingTx(null)} className="text-gray-500 font-bold hover:text-black">✕</button>
            </div>
            <form onSubmit={handleUpdateTransaction} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1">Transaction Type</label>
                <select
                  value={editType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'expense' | 'income' | 'transfer';
                    setEditType(nextType);
                    if (nextType !== 'transfer') setEditTargetWalletId('');
                  }}
                  className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-gray-900"
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                  <option value="transfer">Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1">Date</label>
                <input 
                  type="date" 
                  value={editDate} 
                  min={dateLimits.min}
                  max={dateLimits.max}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1">Description</label>
                <input 
                  type="text" 
                  value={editDesc} 
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1">Amount</label>
                <input 
                  type="number" 
                  step="any"
                  value={editAmount} 
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-gray-900"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1">
                  {editType === 'transfer' ? 'From Account (Source)' : 'Wallet Account'}
                </label>
                <select 
                  value={editWalletId} 
                  onChange={(e) => setEditWalletId(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-gray-900"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              {editType === 'transfer' && (
                <div>
                  <label className="block text-xs font-bold text-gray-800 uppercase mb-1">To Account (Destination)</label>
                  <select
                    value={editTargetWalletId}
                    onChange={(e) => setEditTargetWalletId(e.target.value)}
                    className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-gray-900"
                  >
                    <option value="">-- Select Target Account --</option>
                    {wallets.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1">Category</label>
                <select 
                  value={editCategoryId} 
                  onChange={(e) => setEditCategoryId(e.target.value)}
                  className="w-full px-3 py-2 border rounded-xl text-sm font-bold text-gray-900"
                >
                  <option value="">-- None --</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingTx(null)} className="px-4 py-2 bg-gray-200 font-bold text-sm text-gray-700 rounded-xl">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-black text-white font-extrabold text-sm rounded-xl">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANAGERIAL MODAL: CATEGORIES CRUD */}
      {showCatModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-2xl max-w-lg w-full space-y-4 shadow-2xl border border-gray-300">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-extrabold text-gray-900">Manage Categories</h3>
              <button onClick={() => { setShowCatModal(false); setEditingCat(null); setCatNameInput(''); }} className="text-gray-500 font-bold hover:text-black">✕</button>
            </div>

            {/* Category Add/Edit Form */}
            <form onSubmit={handleSaveCategory} className="space-y-3 bg-slate-50 p-4 rounded-xl border">
              <h4 className="text-xs font-extrabold uppercase text-gray-700">{editingCat ? 'Edit Category' : 'Create New Category'}</h4>
              <div>
                <label className="block text-xs font-bold text-gray-800 uppercase mb-1">Category Name</label>
                <input 
                    type="text" 
                    placeholder="e.g. maintenance, clothes" 
                    value={catNameInput}
                    onChange={(e) => setCatNameInput(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                />
              </div>
              {/* Checkbox for Shared With Father */}
              <div className="flex items-center gap-2">
                <input 
                    type="checkbox"
                    id="catSharedToggle"
                    checked={catSharedInput}
                    onChange={(e) => setCatSharedInput(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-black focus:ring-black cursor-pointer"
                />
                <label htmlFor="catSharedToggle" className="text-xs font-bold text-gray-800 cursor-pointer">
                    Share this category in Father&apos;s Monthly Report?
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-1">
                {editingCat && (
                    <button 
                    type="button" 
                    onClick={() => { setEditingCat(null); setCatNameInput(''); setCatSharedInput(true); }} 
                    className="px-3 py-2 bg-gray-200 font-bold text-sm text-gray-700 rounded-xl hover:bg-gray-300"
                    >
                    Cancel
                    </button>
                )}
                <button 
                    type="submit" 
                    className="px-4 py-2 bg-black text-white font-extrabold text-sm rounded-xl hover:bg-gray-800"
                >
                    {editingCat ? 'Update Category' : 'Add Category'}
                </button>
              </div>
            </form>

            {/* Existing Categories List */}
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {categories.map((c) => (
                <div key={c.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-xl border hover:bg-gray-100">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-gray-900">{c.name}</span>
                    <span className={`px-2 py-0.5 text-[10px] font-bold rounded-md ${c.is_shared_with_father ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-600'}`}>
                        {c.is_shared_with_father ? 'Father Shared' : 'Private'}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button 
                        onClick={() => { 
                        setEditingCat(c); 
                        setCatNameInput(c.name); 
                        setCatSharedInput(c.is_shared_with_father); 
                        }}
                        className="px-2.5 py-1 bg-slate-200 text-slate-800 font-bold text-xs rounded-lg hover:bg-slate-300"
                    >
                        Edit
                    </button>
                    <button 
                        onClick={() => handleDeleteCategory(c.id)}
                        className="px-2.5 py-1 bg-red-100 text-red-700 font-bold text-xs rounded-lg hover:bg-red-200"
                    >
                        Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MANAGERIAL MODAL: WALLETS CRUD */}
      {showWalletModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white p-6 rounded-2xl max-w-lg w-full space-y-4 shadow-2xl border border-gray-300">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-lg font-extrabold text-gray-900">Manage Account Wallets</h3>
              <button onClick={() => setShowWalletModal(false)} className="text-gray-500 font-bold hover:text-black">✕</button>
            </div>

            {/* Wallet Add/Edit Form */}
            <form onSubmit={handleSaveWallet} className="space-y-3 bg-slate-50 p-4 rounded-xl border">
              <h4 className="text-xs font-extrabold uppercase text-gray-700">{editingWallet ? 'Edit Wallet' : 'Create New Wallet'}</h4>
              <div className="grid grid-cols-2 gap-2">
                <input 
                  type="text" 
                  placeholder="Wallet Name (e.g., Cash)" 
                  value={walletNameInput}
                  onChange={(e) => setWalletNameInput(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                />
                <input 
                  type="number" 
                  step="any"
                  placeholder="Initial Balance" 
                  value={walletBalanceInput}
                  onChange={(e) => setWalletBalanceInput(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-xl text-sm font-bold text-gray-900 focus:bg-white focus:ring-2 focus:ring-black"
                />
              </div>
              <div className="flex justify-end gap-2 pt-1">
                {editingWallet && (
                  <button type="button" onClick={() => { setEditingWallet(null); setWalletNameInput(''); setWalletBalanceInput(''); }} className="px-3 py-2 bg-gray-200 font-bold text-sm text-gray-700 rounded-xl">
                    Cancel
                  </button>
                )}
                <button type="submit" className="px-4 py-2 bg-black text-white font-extrabold text-sm rounded-xl hover:bg-gray-800">
                  {editingWallet ? 'Update Wallet' : 'Add Wallet'}
                </button>
              </div>
            </form>

            {/* Existing Wallets List */}
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {wallets.map((w) => (
                <div key={w.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-xl border hover:bg-gray-100">
                  <div>
                    <span className="font-bold text-sm text-gray-900 block">{w.name}</span>
                    <span className="text-xs font-bold text-gray-500">Balance: Rs. {Number(w.balance).toLocaleString()}</span>
                  </div>
                  <div className="flex gap-2">
                    <button 
                      onClick={() => { setEditingWallet(w); setWalletNameInput(w.name); setWalletBalanceInput(String(w.balance)); }}
                      className="px-2.5 py-1 bg-slate-200 text-slate-800 font-bold text-xs rounded-lg hover:bg-slate-300"
                    >
                      Edit
                    </button>
                    <button 
                      onClick={() => handleDeleteWallet(w.id)}
                      className="px-2.5 py-1 bg-red-100 text-red-700 font-bold text-xs rounded-lg hover:bg-red-200"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}