'use client';

import { useState, useEffect, useCallback } from 'react';

type SheetEntry = {
  id: number;
  month: string;
  date_formatted: string;
  provider: string;
  user_id: number;
  expense_type: string;
  expenses_nature: string;
  incoming: number;
  outgoing: number;
  balance: number;
};

type Category = {
  id: number;
  name: string;
  is_shared_with_father: boolean;
};

type User = {
  user_id: number;
  username: string;
};

const getCookieValue = (name: string): string | null => {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
  return match ? decodeURIComponent(match[2]) : null;
};

export default function FatherViewPage() {
  const [entries, setEntries] = useState<SheetEntry[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'pivot' | 'table'>('pivot');
  
  // Filter States
  const [selectedMonth, setSelectedMonth] = useState('September 2026');
  const [selectedProvider, setSelectedProvider] = useState('All');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [availableMonths, setAvailableMonths] = useState<string[]>([]);

  // Role & Viewing Names
  const [userRole] = useState<'editor' | 'viewer' | 'admin'>(() => {
    const roleCookie = getCookieValue('user_role');
    return roleCookie === 'editor' || roleCookie === 'viewer' ? roleCookie : 'editor';
  });
  const [currentUserId] = useState<number | null>(() => {
    const idCookie = getCookieValue('user_id');
    return idCookie ? parseInt(idCookie, 10) : null;
  });
  const [targetViewingUser, setTargetViewingUser] = useState<string>('1');


  // Initial / Opening Balance States
  const [openingBalances, setOpeningBalances] = useState<Record<number, number>>({});
  const [isSettingOpening, setIsSettingOpening] = useState(false);
  const [savingOpeningBalance, setSavingOpeningBalance] = useState(false);

  // Expanded Rows for Pivot Table
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  const fetchUsers = useCallback(async () => {
    try {
      const url = userRole === 'viewer' && currentUserId !== null
        ? `/api/shares?viewerId=${currentUserId}`
        : currentUserId !== null
          ? `/api/users?userId=${currentUserId}`
          : '/api/users';
      const res = await fetch(url);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setUsers(
          json.data.map((user: { id: number; name: string }) => ({
            user_id: user.id,
            username: user.name,
          }))
        );
      } else if (json.success && json.data) {
        setUsers([{ user_id: json.data.id, username: json.data.name }]);
      }
    } catch (err) {
      console.error('Failed fetching users:', err);
    }
  }, [currentUserId, userRole]);

  const handleLogout = () => {
    // Clear the authentication cookies by setting max-age to 0
    document.cookie = 'user_role=; path=/; max-age=0;';
    document.cookie = 'user_id=; path=/; max-age=0;';
    
    // Replace current history so back button cannot return to protected views
    window.location.replace('/login');
  };

  const fetchSheetData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/shared-sheet?month=${encodeURIComponent(selectedMonth)}&provider=${encodeURIComponent(selectedProvider)}&category=${encodeURIComponent(selectedCategory)}`
      );
      const json = await res.json();
      if (json.success) {
        setEntries(json.data);
        if (Array.isArray(json.availableMonths)) {
          setAvailableMonths(json.availableMonths);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, selectedMonth, selectedProvider]);

  const fetchCategories = useCallback(async () => {
    if (users.length === 0) return;
    try {
      const userIds = users.map(u => u.user_id).join(',');
      
      // Pass the active user IDs as a query parameter to your endpoint
      const res = await fetch(`/api/categories?userId=${userIds}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setCategories(json.data.filter((category: Category) => category.is_shared_with_father));
      }
    } catch (err) {
      console.error(err);
    }
  }, [users]);

  const fetchOpeningBalance = useCallback(async () => {
    if (selectedMonth === 'All' || currentUserId === null || users.length === 0) {
      setOpeningBalances({});
      return;
    }

    try {
      const responses = await Promise.all(
        users.map(async (user) => {
          const res = await fetch(
            `/api/opening-balances?month=${encodeURIComponent(selectedMonth)}&userId=${user.user_id}`
          );
          return res.json();
        })
      );
      const balanceMap: Record<number, number> = {};
      responses.forEach((json, index) => {
        if (json.success) {
          const value = json.data?.opening_balance ?? json.data?.openingBalance ?? 0;
          balanceMap[users[index].user_id] = Number(value) || 0;
        }
      });
      setOpeningBalances(balanceMap);
    } catch (err) {
      console.error(err);
    }
  }, [currentUserId, selectedMonth, users]);

  const handleSaveOpeningBalance = async () => {
    if (selectedMonth === 'All') {
      alert('Please select a specific month to save opening balance.');
      return;
    }

    setSavingOpeningBalance(true);
    try {
      // Editors can only update their own balance row entries
      // Admins can update all users' balance row entries
      const usersToSave = userRole === 'editor' && currentUserId 
        ? users.filter(u => u.user_id === currentUserId)
        : users;

      const saveRequests = usersToSave.map((user) => 
        fetch('/api/opening-balances', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            month: selectedMonth,
            userId: user.user_id,
            openingBalance: openingBalances[user.user_id] || 0,
          }),
        })
      );
      await Promise.all(saveRequests);
      setIsSettingOpening(false);
    } catch (err) {
      console.error(err);
      alert('Failed to save opening balances.');
    } finally {
      setSavingOpeningBalance(false);
    }
  };

  // Helper method filtering visible users array according to security roles
  const getVisibleUsers = useCallback(() => {

    if (userRole === 'editor' || userRole === 'admin') {
      return users.filter((u) => u.user_id === currentUserId);
    }
    return users; // Viewers can safely inspect all aggregated rows
  }, [users, userRole, currentUserId]);

  const handleRefreshData = async () => {
    await fetchUsers();
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchUsers();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchUsers]);// Changes only if these core handlers change

  // 3. Data Filters Fetch: Runs only when a user explicitly alters dropdown filters or when user list populates
  useEffect(() => {
    if (users.length > 0) {
      const timer = window.setTimeout(() => {
        void fetchCategories();
        void fetchSheetData();
        void fetchOpeningBalance();
      }, 0);

      return () => window.clearTimeout(timer);
    }
  }, [selectedMonth, selectedProvider, selectedCategory, users, fetchCategories, fetchSheetData, fetchOpeningBalance]);

  // Excel / CSV Export Feature
  const handleExportCSV = () => {
    const balanceHeaders = visibleUsersList.map((user) => `Balance (${user.username})`);
    const headers = ['Month', 'Date', 'Provider', 'Expense Type', 'Nature', 'Incoming', 'Outgoing', ...balanceHeaders];
    
    const rows = entries.map(e => {
      const balances = visibleUsersList.map((user) =>
        e.user_id === user.user_id ? e.balance : ''
      );
      return [
        e.month, e.date_formatted, e.provider, e.expense_type, e.expenses_nature, 
        e.incoming, e.outgoing, ...balances
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `shared_expense_report_${selectedMonth}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleUpdateViewerTarget = async () => {
    if (userRole !== 'viewer') {
      alert('Only viewer accounts are authorized to change viewing links.');
      return;
    }
    try {
      const res = await fetch('/api/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUserId, viewingUserId: parseInt(targetViewingUser, 10) }),
      });
      const json = await res.json();
      if (json.success) alert('Target viewing user linked successfully!');
    } catch (err) { console.error(err); }
  };

  // Pivot Table Aggregation Logic
  const pivotMap = entries.reduce((acc, row) => {
    const cat = row.expense_type || 'Uncategorized';
    if (!acc[cat]) {
      acc[cat] = {
        categoryName: cat,
        sumIncoming: 0,
        sumOutgoing: 0,
        items: [],
      };
    }
    const incoming = Number(row.incoming) || 0;
    const outgoing = Number(row.outgoing) || 0;
    const normalizedNature = (row.expenses_nature || 'Unnamed').trim().toLowerCase();
    const existingItem = acc[cat].items.find((item) => item.normalizedNature === normalizedNature);

    acc[cat].sumIncoming += incoming;
    acc[cat].sumOutgoing += outgoing;

    if (existingItem) {
      existingItem.incoming += incoming;
      existingItem.outgoing += outgoing;
    } else {
      acc[cat].items.push({
        nature: row.expenses_nature,
        normalizedNature,
        incoming,
        outgoing,
      });
    }

    return acc;
  }, {} as Record<string, { categoryName: string; sumIncoming: number; sumOutgoing: number; items: { nature: string; normalizedNature: string; incoming: number; outgoing: number }[] }>);

  const pivotList = Object.values(pivotMap);
  const grandTotalIncoming = pivotList.reduce((sum, item) => sum + item.sumIncoming, 0);
  const grandTotalOutgoing = pivotList.reduce((sum, item) => sum + item.sumOutgoing, 0);

  const toggleCategoryExpand = (catName: string) => {
    setExpandedCategories((prev) => ({ ...prev, [catName]: !prev[catName] }));
  };

  const visibleUsersList = getVisibleUsers();
  // const lastEntriesByUser = visibleUsersList.reduce<Record<number, SheetEntry | null>>((result, user) => {
  //   result[user.user_id] = entries.findLast((entry) => entry.user_id === user.user_id) ?? null;
  //   return result;
  // }, {});


  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8 text-gray-900">
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* Top Header & View Switcher */}
        <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-200 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h1 className="text-2xl font-black text-gray-900">Generic Expense Management View</h1>
            <p className="text-sm font-bold text-gray-600">
              Role: <span className="uppercase text-emerald-600">{userRole}</span>
            </p>
          </div>
          <div className="flex gap-2">
           <button onClick={handleExportCSV} className="px-4 py-2 bg-emerald-700 text-white font-bold text-sm rounded-xl hover:bg-emerald-800 transition">
              Export Excel / CSV
            </button>
            <button
              onClick={() => { void handleRefreshData(); }}
              className="px-4 py-2 font-extrabold text-sm rounded-xl transition bg-emerald-600 text-white hover:bg-emerald-700"
            >
              Refresh
            </button>
            <button 
              onClick={() => setViewMode('pivot')}
              className={`px-4 py-2 font-extrabold text-sm rounded-xl transition ${viewMode === 'pivot' ? 'bg-black text-white' : 'bg-gray-200 text-gray-800'}`}
            >
              Pivot Table
            </button>
            <button 
              onClick={() => setViewMode('table')}
              className={`px-4 py-2 font-extrabold text-sm rounded-xl transition ${viewMode === 'table' ? 'bg-black text-white' : 'bg-gray-200 text-gray-800'}`}
            >
              Detailed Sheet
            </button>
            <button 
              onClick={handleLogout}
              className="px-4 py-2 bg-red-600 text-white font-bold text-sm rounded-xl hover:bg-red-700 transition"
            >
              Logout
            </button>
          </div>
        </div>

        {/* Filter Controls (Month, Provider, Category) */}
        <div className="bg-white p-6 rounded-2xl shadow-md border border-gray-200 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-black uppercase text-gray-700 mb-1">Month</label>
            <select 
              value={selectedMonth} 
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl font-bold text-sm text-gray-900"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
              <option value="All">All Months</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-black uppercase text-gray-700 mb-1">Provider</label>
            <select 
              value={selectedProvider} 
              onChange={(e) => setSelectedProvider(e.target.value)}
              className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl font-bold text-sm text-gray-900"
            >
              <option value="All">All Providers</option>
              {users.map((user) => (
                <option key={user.user_id} value={user.username}>{user.username}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-black uppercase text-gray-700 mb-1">Category</label>
            <select 
              value={selectedCategory} 
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="w-full px-3 py-2.5 bg-gray-50 border border-gray-300 rounded-xl font-bold text-sm text-gray-900"
            >
              <option value="All">All Categories</option>
              {categories.map((category) => (
                <option key={category.id} value={category.name}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Opening Balance Banner for Month Start */}
        <div className="bg-slate-900 text-white p-6 rounded-2xl shadow-md flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <span className="text-xs uppercase font-extrabold text-gray-400">Month Starting Previous Balances</span>
            <div className="flex flex-wrap gap-6 mt-1">
              {visibleUsersList.map((user) => (
                <div key={user.user_id} className="border-l border-emerald-500 pl-2">
                  <span className="text-xs text-gray-300 block">Balance ({user.username})</span>
                  <span className="text-xl font-black text-emerald-400">Rs. {(openingBalances[user.user_id] || 0).toLocaleString()}</span>
                </div>
              ))}
              {visibleUsersList.length === 0 && <span className="text-sm font-bold text-gray-400">Loading user metadata sync...</span>}
            </div>
          </div>

          {userRole === 'editor' && (
            <button 
              onClick={() => setIsSettingOpening(!isSettingOpening)}
              className="px-4 py-2 bg-emerald-600 text-white font-extrabold text-sm rounded-xl hover:bg-emerald-700 whitespace-nowrap"
            >
              ⚙ Set Previous Month Balance
            </button>
          )}
        </div>

        {/* Viewer Link Target Config Controls - Only displayed for viewers */}
        {userRole === 'viewer' && (
          <div className="bg-white p-4 rounded-2xl shadow-sm border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black uppercase text-gray-700">Select User Account to View:</span>
              <input 
                type="number" 
                value={targetViewingUser} 
                onChange={(e) => setTargetViewingUser(e.target.value)}
                className="w-20 px-3 py-1.5 border rounded-xl text-sm font-bold"
              />
            </div>
            <button onClick={handleUpdateViewerTarget} className="px-4 py-2 bg-black text-white text-xs font-bold rounded-xl">
              Save Target Account
            </button>
          </div>
        )}

        {/* Current Running Balances Display Container */}
        <div className="bg-slate-900 text-white p-6 rounded-2xl shadow-md flex justify-between items-center">
          <div>
            <span className="text-xs uppercase font-extrabold text-gray-400">Current Running Balances</span>
            <div className="flex flex-wrap gap-8 mt-1">
              {visibleUsersList.map((user) => {
                // 1. Filter entries belonging to this specific user
                const userEntries = entries.filter((e) => e.user_id === user.user_id);

                // 2. Sum up all Incoming and Outgoing figures
                const totalIncoming = userEntries.reduce((sum, e) => sum + (Number(e.incoming) || 0), 0);
                const totalOutgoing = userEntries.reduce((sum, e) => sum + (Number(e.outgoing) || 0), 0);

                // 3. Add to the starting balance configuration
                const initialOpBal = openingBalances[user.user_id] || 0;
                const computedSumBalance = initialOpBal + totalIncoming - totalOutgoing;

                return (
                  <div key={user.user_id}>
                    <span className="text-xs text-gray-300 block">Balance ({user.username})</span>
                    <span className="text-xl font-black text-emerald-400">
                      Rs. {computedSumBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Opening Balance Setup Drawer Form */}
        {isSettingOpening && (
          <div className="bg-white p-6 rounded-2xl border border-gray-300 shadow-lg space-y-4">
            <h3 className="text-sm font-black text-gray-900 uppercase">Set Previous Month Starting Balance</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {visibleUsersList.map((user) => (
                <div key={user.user_id}>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Previous Balance ({user.username})</label>
                  <input 
                    type="number" 
                    value={openingBalances[user.user_id] || 0} 
                    onChange={(e) => setOpeningBalances(prev => ({
                      ...prev,
                      [user.user_id]: parseFloat(e.target.value) || 0
                    }))}
                    className="w-full px-3 py-2 border rounded-xl font-bold text-gray-900"
                  />
                </div>
              ))}
            </div>
            <button
              onClick={handleSaveOpeningBalance}
              disabled={savingOpeningBalance}
              className="px-4 py-2 bg-black text-white font-bold text-xs rounded-xl disabled:opacity-60"
            >
              {savingOpeningBalance ? 'Saving...' : 'Save Opening Balances'}
            </button>
          </div>
        )}

        {/* MAIN VIEW MODE: PIVOT TABLE */}
        {viewMode === 'pivot' ? (
          <div className="bg-white rounded-2xl shadow-md border border-gray-200 overflow-hidden">
            <div className="p-4 bg-gray-50 border-b font-black text-sm uppercase text-gray-800 flex justify-between">
              <span>Pivot Summary for {selectedMonth}</span>
              <span>Provider: {selectedProvider}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead className="bg-emerald-900 text-white font-black uppercase text-xs">
                  <tr>
                    <th className="p-3 border-r border-emerald-800">Row Labels</th>
                    <th className="p-3 text-right border-r border-emerald-800">Sum of Incoming</th>
                    <th className="p-3 text-right">Sum of Outgoing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 font-bold">
                  {loading ? (
                    <tr><td colSpan={3} className="p-8 text-center text-gray-500 font-bold">Loading pivot data...</td></tr>
                  ) : pivotList.length === 0 ? (
                    <tr><td colSpan={3} className="p-8 text-center text-gray-400 font-bold">No records match the selected filters.</td></tr>
                  ) : (
                    pivotList.map((row) => (
                      <>
                        <tr 
                          key={row.categoryName} 
                          onClick={() => toggleCategoryExpand(row.categoryName)}
                          className="hover:bg-slate-50 cursor-pointer bg-white"
                        >
                          <td className="p-3 font-extrabold text-gray-900 flex items-center gap-2">
                            <span>{expandedCategories[row.categoryName] ? '[-] ' : '[+] '}</span>
                            <span>{row.categoryName}</span>
                          </td>
                          <td className="p-3 text-right font-black text-emerald-700">
                            {row.sumIncoming ? row.sumIncoming.toLocaleString() : ''}
                          </td>
                          <td className="p-3 text-right font-black text-red-600">
                            {row.sumOutgoing ? row.sumOutgoing.toLocaleString() : ''}
                          </td>
                        </tr>

                        {/* Expandable Inner Sub-items */}
                        {expandedCategories[row.categoryName] && row.items.map((item, idx) => (
                          <tr key={`${row.categoryName}-${item.normalizedNature}-${idx}`} className="bg-slate-50 text-xs text-gray-700 font-medium">
                            <td className="p-2 pl-8 font-semibold text-gray-800 border-r">{item.nature}</td>
                            <td className="p-2 text-right text-emerald-800 border-r">{item.incoming ? item.incoming.toLocaleString() : ''}</td>
                            <td className="p-2 text-right text-red-700">{item.outgoing ? item.outgoing.toLocaleString() : ''}</td>
                          </tr>
                        ))}
                      </>
                    ))
                  )}
                  {/* Grand Total Row */}
                  <tr className="bg-slate-900 text-white font-black text-sm">
                    <td className="p-3 uppercase">Grand Total</td>
                    <td className="p-3 text-right text-emerald-400">{grandTotalIncoming.toLocaleString()}</td>
                    <td className="p-3 text-right text-red-400">{grandTotalOutgoing.toLocaleString()}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          ) : (
          /* DETAILED SHEET VIEW */
          <div className="bg-white rounded-2xl shadow-md border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-emerald-900 text-white font-bold uppercase text-xs">
                  <tr>
                    <th className="p-3">Month</th>
                    <th className="p-3">Date</th>
                    <th className="p-3">Provider</th>
                    <th className="p-3">Expense Type</th>
                    <th className="p-3">Expenses Nature</th>
                    <th className="p-3 text-right">Incoming</th>
                    <th className="p-3 text-right">Outgoing</th>
                    {visibleUsersList.map((user) => (
                      <th key={user.user_id} className="p-3 text-right bg-emerald-950 whitespace-nowrap">
                        Bal ({user.username})
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 font-semibold">
                  {entries.map((row) => (
                    <tr key={row.id} className="hover:bg-emerald-50/50">
                      <td className="p-3 text-gray-700 font-bold">{row.month}</td>
                      <td className="p-3 text-gray-800">{row.date_formatted}</td>
                      <td className="p-3 font-bold text-emerald-900">{row.provider}</td>
                      <td className="p-3 font-bold text-gray-900">{row.expense_type}</td>
                      <td className="p-3 font-bold text-gray-900">{row.expenses_nature}</td>
                      <td className="p-3 text-right text-emerald-700 font-black">{row.incoming ? `Rs. ${Number(row.incoming).toLocaleString()}` : '-'}</td>
                      <td className="p-3 text-right text-red-600 font-black">{row.outgoing ? `Rs. ${Number(row.outgoing).toLocaleString()}` : '-'}</td>
                      {visibleUsersList.map((user) => (
                        <td key={user.user_id} className="p-3 text-right font-black text-gray-900 bg-gray-50/50">
                          {row.user_id === user.user_id ? `Rs. ${Number(row.balance).toLocaleString()}` : '-'}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="bg-slate-900 text-white font-black">
                    <td className="p-3 uppercase" colSpan={7}>Updated Balance (Opening + Last Running Row)</td>
                    {visibleUsersList.map((user) => {
                      // 1. Filter entries belonging to this specific user
                      const userEntries = entries.filter((e) => e.user_id === user.user_id);

                      // 2. Sum up all Incoming and Outgoing figures
                      const totalIncoming = userEntries.reduce((sum, e) => sum + (Number(e.incoming) || 0), 0);
                      const totalOutgoing = userEntries.reduce((sum, e) => sum + (Number(e.outgoing) || 0), 0);

                      // 3. Add to the starting balance configuration
                      const initialOpBal = openingBalances[user.user_id] || 0;
                      const computedSumBalance = initialOpBal + totalIncoming - totalOutgoing;

                      return (
                        <div key={user.user_id}>
                          <span className="text-xs text-gray-300 block">Balance ({user.username})</span>
                          <span className="text-xl font-black text-emerald-400">
                            Rs. {computedSumBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}