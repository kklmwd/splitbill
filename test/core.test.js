// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../core.js');

const members = [{ id: 'a', name: 'Amy' }, { id: 'b', name: 'Ben' }, { id: 'c', name: 'Cal' }];
const eq = (ids) => Object.fromEntries(ids.map((i) => [i, true]));
const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);

test('equal split sums exactly even when not divisible', () => {
  const s = C.expenseShares({ amount: 100, currency: 'TWD', splitMode: 'equal', split: eq(['a', 'b', 'c']) }, 24);
  assert.equal(sum(s), 10000);
  assert.deepEqual(Object.values(s).sort(), [3333, 3333, 3334].sort());
});

test('SGD expense converts at rate', () => {
  assert.equal(C.expenseTWDCents({ amount: 10, currency: 'SGD' }, 24.15), 24150);
});

test('shares split by weight', () => {
  const s = C.expenseShares({ amount: 300, currency: 'TWD', splitMode: 'shares', split: { a: 2, b: 1, c: 0 } }, 24);
  assert.deepEqual(s, { a: 20000, b: 10000 });
});

test('exact split validation', () => {
  const e = { desc: 'x', amount: 500, currency: 'TWD', paidBy: 'a', splitMode: 'exact', split: { a: 200, b: 250 } };
  assert.equal(C.exactRemainder(e), 50);
  assert.equal(C.validateExpense(e, members).length, 1);
  e.split.c = 50;
  assert.deepEqual(C.validateExpense(e, members), []);
  assert.deepEqual(C.expenseShares(e, 24), { a: 20000, b: 25000, c: 5000 });
});

test('balances net to zero and settle clears them', () => {
  const state = {
    rate: 24,
    members,
    expenses: [
      { amount: 900, currency: 'TWD', paidBy: 'a', splitMode: 'equal', split: eq(['a', 'b', 'c']) },
      { amount: 10, currency: 'SGD', paidBy: 'b', splitMode: 'equal', split: eq(['b', 'c']) },
      { amount: 101, currency: 'TWD', paidBy: 'c', splitMode: 'equal', split: eq(['a', 'b', 'c']) },
    ],
    payments: [],
  };
  const bal = C.balances(state);
  assert.equal(Object.values(bal).reduce((x, b) => x + b.net, 0), 0);
  const t = C.settle(bal);
  assert.ok(t.length <= members.length - 1);
  // apply transfers; everyone should end at zero
  const net = Object.fromEntries(Object.entries(bal).map(([k, b]) => [k, b.net]));
  t.forEach(({ from, to, cents }) => { net[from] += cents; net[to] -= cents; });
  assert.deepEqual(Object.values(net), [0, 0, 0]);
});

test('recorded payments reduce what is owed', () => {
  const state = {
    rate: 24, members,
    expenses: [{ amount: 300, currency: 'TWD', paidBy: 'a', splitMode: 'equal', split: eq(['a', 'b', 'c']) }],
    payments: [{ from: 'b', to: 'a', amount: 100, currency: 'TWD' }],
  };
  const t = C.settle(C.balances(state));
  assert.deepEqual(t, [{ from: 'c', to: 'a', cents: 10000 }]);
});

test('other currencies: home-currency amounts convert, trip-currency amounts do not', () => {
  const base = { amount: 100, splitMode: 'equal', split: { a: true } };
  // spending JPY, home MYR, 1 MYR = 33 JPY
  assert.equal(C.expenseTripCents({ ...base, currency: 'JPY' }, 33, 'MYR', 'JPY'), 10000);
  assert.equal(C.expenseTripCents({ ...base, currency: 'MYR' }, 33, 'MYR', 'JPY'), 330000);
  // same home and trip currency never converts, whatever the stored rate
  assert.equal(C.expenseTripCents({ ...base, currency: 'SGD' }, 24, 'SGD', 'SGD'), 10000);
});

test('balances use the group currencies from state', () => {
  const state = {
    rate: 33, homeCurrency: 'MYR', tripCurrency: 'JPY', members,
    expenses: [{ amount: 3000, currency: 'JPY', paidBy: 'a', splitMode: 'equal', split: eq(['a', 'b', 'c']) }],
    payments: [],
  };
  const t = C.settle(C.balances(state));
  assert.deepEqual(t.map((x) => x.cents), [100000, 100000]);
});
