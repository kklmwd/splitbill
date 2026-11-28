// Pure split-bill logic. No DOM. Works in the browser (window.SplitCore) and Node (require).
// All money is handled internally as integer TWD cents to avoid floating-point drift.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SplitCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const toCents = (n) => Math.round(Number(n) * 100);
  const fromCents = (c) => c / 100;

  // All totals are in the trip (spending) currency. rate = how many trip-currency units one
  // home-currency unit buys (e.g. 1 SGD = 24.1 TWD). An amount entered in the home currency is
  // converted; anything else is taken as trip currency. Defaults keep the original TWD/SGD trip working.
  function isHome(currency, home, trip) { return currency === home && home !== trip; }
  function expenseTripCents(expense, rate, home = 'SGD', trip = 'TWD') {
    const amt = Number(expense.amount) || 0;
    return isHome(expense.currency, home, trip) ? toCents(amt * rate) : toCents(amt);
  }

  // Split `total` cents across `ids` in proportion to `weights`, distributing
  // leftover cents one at a time (largest remainder first) so parts always sum to total.
  function allocate(total, ids, weights) {
    const sumW = weights.reduce((a, b) => a + b, 0);
    if (!ids.length || sumW <= 0) return {};
    const raw = ids.map((id, i) => {
      const exact = (total * weights[i]) / sumW;
      return { id, floor: Math.floor(exact), rem: exact - Math.floor(exact), i };
    });
    let left = total - raw.reduce((a, r) => a + r.floor, 0);
    const order = [...raw].sort((a, b) => b.rem - a.rem || a.i - b.i);
    for (let k = 0; left > 0; k = (k + 1) % order.length, left--) order[k].floor++;
    const out = {};
    raw.forEach((r) => (out[r.id] = r.floor));
    return out;
  }

  // Returns { memberId: cents owed } for one expense.
  // splitMode: 'equal'  -> split = { id: true } for each participant
  //            'shares' -> split = { id: weight }
  //            'exact'  -> split = { id: amount in the expense's currency }
  function expenseShares(expense, rate, home, trip) {
    const total = expenseTripCents(expense, rate, home, trip);
    const split = expense.split || {};
    const ids = Object.keys(split).filter((id) => {
      const v = split[id];
      return expense.splitMode === 'equal' ? !!v : Number(v) > 0;
    });
    if (expense.splitMode === 'equal') return allocate(total, ids, ids.map(() => 1));
    if (expense.splitMode === 'shares') return allocate(total, ids, ids.map((id) => Number(split[id])));
    // exact: convert each entered amount, then allocate total by those amounts so rounding still sums exactly
    return allocate(total, ids, ids.map((id) => Number(split[id])));
  }

  // For 'exact' mode: returns the difference (in the expense's currency) between
  // the total and the sum of the entered parts. 0 means valid.
  function exactRemainder(expense) {
    const parts = Object.values(expense.split || {}).reduce((a, v) => a + toCents(v || 0), 0);
    return fromCents(toCents(expense.amount) - parts);
  }

  function validateExpense(expense, members) {
    const errs = [];
    const ids = new Set(members.map((m) => m.id));
    if (!(Number(expense.amount) > 0)) errs.push('Enter the amount.');
    if (!ids.has(expense.paidBy)) errs.push('Tap who paid.');
    const split = expense.split || {};
    const active = Object.keys(split).filter((id) => (expense.splitMode === 'equal' ? !!split[id] : Number(split[id]) > 0));
    if (!active.length) errs.push('Tap who it was for.');
    if (active.some((id) => !ids.has(id))) errs.push('Split includes an unknown person.');
    if (expense.splitMode === 'exact' && active.length && exactRemainder(expense) !== 0) {
      const r = exactRemainder(expense);
      errs.push(`Exact amounts are ${r > 0 ? 'short by' : 'over by'} ${Math.abs(r).toFixed(2)} ${expense.currency}.`);
    }
    return errs;
  }

  // Returns { memberId: { paid, owed, net } } in TWD cents. net > 0 means they are owed money.
  const cur = (state) => [state.homeCurrency || 'SGD', state.tripCurrency || 'TWD'];

  function balances(state) {
    const [home, trip] = cur(state);
    const out = {};
    state.members.forEach((m) => (out[m.id] = { paid: 0, owed: 0, net: 0 }));
    state.expenses.forEach((e) => {
      const total = expenseTripCents(e, state.rate, home, trip);
      if (out[e.paidBy]) out[e.paidBy].paid += total;
      const shares = expenseShares(e, state.rate, home, trip);
      Object.entries(shares).forEach(([id, c]) => {
        if (out[id]) out[id].owed += c;
      });
    });
    (state.payments || []).forEach((p) => {
      // a recorded repayment: `from` paid `to` money directly
      const c = isHome(p.currency, home, trip) ? toCents(p.amount * state.rate) : toCents(p.amount);
      if (out[p.from]) out[p.from].paid += c;
      if (out[p.to]) out[p.to].owed += c;
    });
    Object.values(out).forEach((b) => (b.net = b.paid - b.owed));
    return out;
  }

  // Greedy settlement: repeatedly match the biggest debtor with the biggest creditor.
  // Produces at most n-1 transfers. Amounts in TWD cents.
  function settle(bal) {
    const debtors = [], creditors = [];
    Object.entries(bal).forEach(([id, b]) => {
      if (b.net < 0) debtors.push({ id, amt: -b.net });
      else if (b.net > 0) creditors.push({ id, amt: b.net });
    });
    const transfers = [];
    while (debtors.length && creditors.length) {
      debtors.sort((a, b) => b.amt - a.amt);
      creditors.sort((a, b) => b.amt - a.amt);
      const d = debtors[0], c = creditors[0];
      const amt = Math.min(d.amt, c.amt);
      transfers.push({ from: d.id, to: c.id, cents: amt });
      d.amt -= amt; c.amt -= amt;
      if (!d.amt) debtors.shift();
      if (!c.amt) creditors.shift();
    }
    return transfers;
  }

  function categoryTotals(state) {
    const [home, trip] = cur(state);
    const out = {};
    state.expenses.forEach((e) => {
      const k = e.category || 'Other';
      out[k] = (out[k] || 0) + expenseTripCents(e, state.rate, home, trip);
    });
    return out;
  }

  return { toCents, fromCents, expenseTripCents, expenseTWDCents: expenseTripCents, allocate, expenseShares, exactRemainder, validateExpense, balances, settle, categoryTotals };
});
