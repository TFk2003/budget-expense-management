const { rules } = require('./load-budget-modules.cjs');

// Events must include all active history for one owner. Amounts remain decimal strings.
function auditLedger(accounts, events) {
  const issues = [], accountById = new Map(accounts.map(a => [a.id, a]));
  const openings = new Map(), balances = new Map(accounts.map(a => [a.id, 0n]));
  const add = (event, message) => issues.push({ eventId: event?.id ?? null, message });
  for (const a of accounts) {
    if (a.includeInTotal !== (a.kind !== 'nani')) add(null, 'Incorrect total inclusion for account ' + a.id);
  }
  const order = (a,b) => a.date.localeCompare(b.date) ||
    (a.kind === 'ami_settlement' ? 1 : 0) - (b.kind === 'ami_settlement' ? 1 : 0) || a.id - b.id;
  for (const event of [...events].sort(order)) {
    try {
      const entries = new Map();
      for (const p of event.entries) {
        if (!accountById.has(p.accountId)) throw new Error('Entry refers to an unknown account.');
        if (entries.has(p.accountId)) throw new Error('Duplicate account entry.');
        entries.set(p.accountId, rules.cents(p.change));
      }
      if (!entries.size) throw new Error('Event has no entries.');
      if (event.kind === 'opening_balance') {
        if (entries.size !== 1) throw new Error('Opening balance must belong to one account.');
        const id = entries.keys().next().value;
        if (openings.has(id)) throw new Error('Duplicate opening balance.');
        openings.set(id, event.date);
      } else {
        if (!rules.eventKinds.includes(event.kind)) throw new Error('Unknown transaction kind.');
        const physical = [...entries.keys()].filter(id => !['father','ami','nani'].includes(accountById.get(id).kind));
        let accountId = null, targetAccountId = null, amiBalance = '0';
        if (event.kind === 'ami_settlement') {
          const ami = accounts.find(a => a.kind === 'ami');
          if (!ami || !rules.monthEnd(event.date)) throw new Error('Invalid Ami settlement date or account.');
          amiBalance = rules.decimal(balances.get(ami.id));
          if (event.amount === null || rules.cents(event.amount) !== rules.cents(amiBalance))
            throw new Error('Settlement amount differs from the preceding Ami balance.');
        } else if (event.kind === 'transfer') {
          if (physical.length !== 2) throw new Error('Transfer requires two physical accounts.');
          accountId = physical.find(id => entries.get(id) < 0n);
          targetAccountId = physical.find(id => entries.get(id) > 0n);
          if (!accountId || !targetAccountId) throw new Error('Transfer must have an outgoing and incoming entry.');
        } else {
          if (physical.length !== 1) throw new Error('Transaction requires one physical account.');
          accountId = physical[0];
        }
        const ruleAccounts = accounts.map(a => ({ id:a.id, kind:a.kind, openingDate:openings.get(a.id) || '9999-12-31' }));
        const input = rules.parseBudgetInput({ kind:event.kind, date:event.date, amount:event.kind === 'ami_settlement' ? '' : event.amount || '',
          accountId, targetAccountId, categoryId:null, incomeKind:event.incomeKind, description:'audit',
          requestKey:'00000000-0000-4000-8000-000000000000' });
        const expected = rules.planPostings(input, ruleAccounts, amiBalance);
        const expectedMap = new Map(expected.map(p => [p.accountId, p.cents]));
        if (entries.size !== expectedMap.size || [...entries].some(([id,n]) => expectedMap.get(id) !== n))
          throw new Error('Account entries differ from the financial rules.');
      }
      for (const [id,n] of entries) balances.set(id, balances.get(id) + n);
    } catch (error) { add(event, error.message); }
  }
  for (const a of accounts) if (!openings.has(a.id)) add(null, 'Missing opening balance for account ' + a.id);
  return { issues, balances: [...balances].map(([id,n]) => ({ id, balance:rules.decimal(n) })) };
}
module.exports = { auditLedger };
