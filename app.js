(function () {
  'use strict';
  const C = window.SplitCore;
  const STORE = 'splitbill.v2'; // { current: groupId, groups: { [id]: group } }
  const OLD_KEY = 'splitbill.v1'; // single-trip format from the first version
  const SEED_ID = 'taiwan-trip'; // the group that trip.json describes
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

  // ---------- currencies ----------
  const CURRENCIES = {
    SGD: ['S$', 'Singapore dollar'], MYR: ['RM', 'Malaysian ringgit'], TWD: ['NT$', 'Taiwan dollar'],
    JPY: ['¥', 'Japanese yen'], KRW: ['₩', 'Korean won'], THB: ['฿', 'Thai baht'], IDR: ['Rp', 'Indonesian rupiah'],
    VND: ['₫', 'Vietnamese dong'], PHP: ['₱', 'Philippine peso'], HKD: ['HK$', 'Hong Kong dollar'], CNY: ['CN¥', 'Chinese yuan'],
    MOP: ['MOP$', 'Macau pataca'], INR: ['₹', 'Indian rupee'], AUD: ['A$', 'Australian dollar'], NZD: ['NZ$', 'New Zealand dollar'],
    USD: ['US$', 'US dollar'], CAD: ['C$', 'Canadian dollar'], EUR: ['€', 'Euro'], GBP: ['£', 'British pound'], CHF: ['CHF ', 'Swiss franc'],
    AED: ['AED ', 'UAE dirham'],
  };
  const NO_DECIMALS = new Set(['JPY', 'KRW', 'VND', 'IDR', 'TWD']); // shown as whole numbers
  const sym = (code) => (CURRENCIES[code] ? CURRENCIES[code][0] : code + ' ');
  function money(cents, code) {
    const whole = NO_DECIMALS.has(code);
    const v = cents / 100;
    return sym(code) + v.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  }
  const currencyOptions = (sel) => Object.entries(CURRENCIES)
    .map(([k, [s, n]]) => `<option value="${k}" ${k === sel ? 'selected' : ''} title="${esc(n)}">${k} ${esc(s.trim())}</option>`).join('');

  // ---------- storage ----------
  let db = loadDb();
  let state = null; // the open group
  let tab = 'expenses';
  let screen = null; // null = normal app, or 'setup' / 'whoami'

  function blankGroup() {
    return { id: uid(), tripName: '', tripCurrency: 'SGD', homeCurrency: 'SGD', rate: 1, members: [], expenses: [], payments: [], lastPayer: null, me: null };
  }
  function normalize(s, fallbackId) {
    const b = blankGroup();
    const g = {
      id: typeof s.id === 'string' && s.id ? s.id : fallbackId || b.id,
      tripName: typeof s.tripName === 'string' && s.tripName ? s.tripName : 'Trip',
      // groups saved before currencies were configurable were the TWD/SGD Taiwan trip
      tripCurrency: s.tripCurrency || 'TWD',
      homeCurrency: s.homeCurrency || 'SGD',
      rate: Number(s.rate) > 0 ? Number(s.rate) : 1,
      members: Array.isArray(s.members) ? s.members : [],
      expenses: Array.isArray(s.expenses) ? s.expenses : [],
      payments: Array.isArray(s.payments) ? s.payments : [],
      lastPayer: s.lastPayer || null,
      me: s.me || null,
    };
    if (g.homeCurrency === g.tripCurrency) g.rate = 1;
    return g;
  }
  function loadDb() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (_) {}
    if (!d || typeof d.groups !== 'object') d = { current: null, groups: {} };
    // migrate the single-trip data from the first version
    try {
      const old = localStorage.getItem(OLD_KEY);
      if (old && !Object.keys(d.groups).length) {
        const g = normalize(JSON.parse(old), SEED_ID);
        d.groups[g.id] = g; d.current = g.id;
      }
    } catch (_) {}
    Object.keys(d.groups).forEach((id) => (d.groups[id] = normalize(d.groups[id], id)));
    return d;
  }
  function persist() {
    try {
      localStorage.setItem(STORE, JSON.stringify(db));
      localStorage.removeItem(OLD_KEY);
    } catch (_) {}
  }
  function save() {
    if (state) { db.groups[state.id] = state; db.current = state.id; }
    persist();
    render();
  }
  function openGroup(id) {
    state = db.groups[id];
    db.current = id;
    tab = 'expenses';
    screen = null;
    persist();
    const url = new URL(location.href);
    url.searchParams.delete('new');
    url.searchParams.set('g', id);
    history.replaceState(null, '', url.pathname + url.search);
    render();
  }

  // ---------- formatting ----------
  const tc = () => state.tripCurrency;
  const hc = () => state.homeCurrency;
  const converts = () => hc() !== tc();
  const trip = (cents) => money(cents, tc());
  const home = (cents) => money(cents / state.rate, hc());
  const approx = (cents) => (converts() ? `≈ ${home(cents)}` : '');
  const name = (id) => (state.members.find((m) => m.id === id) || { name: '(removed)' }).name;
  const youTag = (id) => (id && id === state.me ? '<span class="you">you</span>' : '');
  const fmtDate = (d) => {
    const dt = new Date(d + 'T00:00:00');
    return isNaN(dt) ? d : dt.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const exTrip = (e) => C.expenseTripCents(e, state.rate, hc(), tc());
  const exShares = (e) => C.expenseShares(e, state.rate, hc(), tc());

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // ---------- render ----------
  function render() {
    const inApp = !screen && state;
    $('#screen').hidden = !!inApp;
    $('nav').hidden = !inApp;
    $('#rateRow').hidden = !inApp || !converts();
    $('#addBtn').hidden = !inApp || tab !== 'expenses';
    ['expenses', 'balances', 'settings'].forEach((t) => ($('#tab-' + t).hidden = !inApp || t !== tab));
    $('#tripName').textContent = state ? state.tripName : 'Split Bill';
    document.title = (state ? state.tripName + ' · ' : '') + 'Split Bill';
    if (!inApp) return screen === 'whoami' ? renderWhoAmI() : renderSetup();
    $('#rateHome').textContent = `1 ${hc()} =`;
    $('#rateTrip').textContent = tc();
    if (document.activeElement !== $('#rate')) $('#rate').value = state.rate;
    document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
    if (tab === 'expenses') renderExpenses();
    if (tab === 'balances') renderBalances();
    if (tab === 'settings') renderSettings();
  }

  // ----- new group setup -----
  let setupDraft = null;
  function startSetup() {
    const lastHome = state ? state.homeCurrency : 'SGD';
    setupDraft = { tripName: '', tripCurrency: lastHome, homeCurrency: lastHome, me: '', others: ['', ''] };
    screen = 'setup';
    $('#groupDialog').open && $('#groupDialog').close();
    render();
    window.scrollTo(0, 0);
  }
  function renderSetup() {
    if (!setupDraft) startSetupDraftOnly();
    const d = setupDraft;
    const cancel = Object.keys(db.groups).length ? '<button type="button" id="setupCancel">Cancel</button>' : '<span></span>';
    $('#screen').innerHTML = `<form id="setupForm" autocomplete="off">
      <div class="hero"><div style="font-size:40px">🏮</div><h2>Start a new group</h2>
        <div class="muted">Log who paid for whom; the app works out who owes what.</div></div>
      <div class="card"><h2>Trip</h2>
        <label for="s-name">Group / trip name</label>
        <input id="s-name" value="${esc(d.tripName)}" placeholder="e.g. Bali 2027" maxlength="60">
        <div class="grid2">
          <div><label for="s-trip">Spending in</label><select id="s-trip">${currencyOptions(d.tripCurrency)}</select></div>
          <div><label for="s-home">Home currency</label><select id="s-home">${currencyOptions(d.homeCurrency)}</select></div>
        </div>
        <div class="muted" style="margin-top:6px">Expenses are logged in the spending currency and also shown in the home currency.</div>
      </div>
      <div class="card"><h2>People</h2>
        <label for="s-me">Your name</label>
        <input id="s-me" value="${esc(d.me)}" placeholder="Your name" maxlength="30">
        <label>Everyone else</label>
        <div id="s-others">${d.others.map((n, i) => `<div class="name-row"><input data-other="${i}" value="${esc(n)}" placeholder="Friend's name" maxlength="30">
          <button type="button" class="small" data-del-other="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>
        <button type="button" class="small" id="s-add" style="margin-top:8px">+ Add person</button>
        <div class="muted" style="margin-top:8px">You can add or rename people later. Friends can also add themselves when they open your invite link.</div>
      </div>
      <div id="s-err"></div>
      <div class="actions" style="justify-content:space-between">${cancel}<button type="submit" class="primary">Create group</button></div>
    </form>`;
  }
  function startSetupDraftOnly() { setupDraft = { tripName: '', tripCurrency: 'SGD', homeCurrency: 'SGD', me: '', others: ['', ''] }; }

  async function createGroup() {
    const d = setupDraft;
    const names = [d.me, ...d.others].map((n) => n.trim()).filter(Boolean);
    const errs = [];
    if (!d.tripName.trim()) errs.push('Give the group a name.');
    if (!d.me.trim()) errs.push('Enter your name.');
    if (names.length < 2) errs.push('Add at least one other person.');
    const lower = names.map((n) => n.toLowerCase());
    if (new Set(lower).size !== lower.length) errs.push('Two people have the same name.');
    if (errs.length) { $('#s-err').innerHTML = `<div class="err">${errs.map(esc).join('<br>')}</div>`; return; }
    const g = blankGroup();
    g.tripName = d.tripName.trim();
    g.tripCurrency = d.tripCurrency;
    g.homeCurrency = d.homeCurrency;
    g.members = names.map((n) => ({ id: uid(), name: n }));
    g.me = g.members[0].id;
    db.groups[g.id] = g;
    openGroup(g.id);
    setupDraft = null;
    if (converts()) {
      const ok = await fetchRate(true);
      if (!ok) toast(`Set the rate: how many ${tc()} is 1 ${hc()}?`);
    }
    toast('Group created. Invite friends from People & data.');
  }

  // ----- "who are you?" after opening an invite -----
  function renderWhoAmI() {
    $('#screen').innerHTML = `<div class="hero"><div style="font-size:40px">👋</div><h2>${esc(state.tripName)}</h2>
      <div class="muted">${state.members.length} people · spending in ${esc(tc())}${converts() ? ', shown in ' + esc(hc()) : ''}</div></div>
      <div class="card"><h2>Who are you?</h2>
        <div class="picks">${state.members.map((m) => `<button type="button" class="pick" data-iam="${m.id}">${esc(m.name)}</button>`).join('')}</div>
        <form id="joinForm" autocomplete="off" style="margin-top:16px"><label for="j-name">Not on the list? Add your name</label>
          <div class="name-row"><input id="j-name" placeholder="Your name" maxlength="30"><button class="primary" type="submit">Join</button></div></form>
      </div>
      <div class="actions" style="justify-content:space-between"><button type="button" id="newInstead">Start my own group instead</button>
        <button type="button" id="skipWho">Skip</button></div>`;
  }

  // ----- main tabs -----
  function renderExpenses() {
    const el = $('#tab-expenses');
    if (!state.members.length) {
      el.innerHTML = `<div class="card empty">Add the people in the group first.<div class="actions" style="justify-content:center">
        <button class="primary" data-go="settings">Add people</button></div></div>`;
      return;
    }
    const total = state.expenses.reduce((a, e) => a + exTrip(e), 0);
    const days = new Set(state.expenses.map((e) => e.date)).size;
    const count = `${state.expenses.length} expense${state.expenses.length === 1 ? '' : 's'}${days ? ` over ${days} day${days === 1 ? '' : 's'}` : ''}`;
    let html = `<div class="card"><div class="muted">Total spent</div><div class="big">${trip(total)}</div>
      <div class="muted">${converts() ? approx(total) + ' · ' : ''}${count}</div></div>`;
    if (!state.expenses.length) {
      html += `<div class="card empty">No expenses yet. Tap <b>+ Expense</b> to log one.</div>`;
    } else {
      const sorted = [...state.expenses].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created || 0) - (a.created || 0));
      let lastDate = null, open = false;
      sorted.forEach((e) => {
        if (e.date !== lastDate) {
          if (open) html += '</div>';
          html += `<div class="date-h">${esc(fmtDate(e.date))}</div><div class="card">`;
          lastDate = e.date; open = true;
        }
        const c = exTrip(e);
        const ids = Object.keys(exShares(e));
        const forWho = ids.length === state.members.length ? 'everyone' : ids.map(name).join(', ');
        html += `<div class="exp" data-edit="${e.id}"><div class="row"><div><b>${esc(name(e.paidBy))}</b>${youTag(e.paidBy)} paid for ${esc(forWho)}
          ${e.desc ? `<div class="muted">${esc(e.desc)}</div>` : ''}</div>
          <div class="num">${trip(c)}<div class="muted">${approx(c)}</div></div></div></div>`;
      });
      if (open) html += '</div>';
    }
    el.innerHTML = html;
  }

  function renderBalances() {
    const el = $('#tab-balances');
    if (!state.members.length) { el.innerHTML = `<div class="card empty">No people yet.</div>`; return; }
    const bal = C.balances(state);
    const transfers = C.settle(bal);
    let html = `<div class="card"><h2>Settle up</h2>`;
    if (!transfers.length) html += `<div class="muted">Everyone is square. 🎉</div>`;
    transfers.forEach((t, i) => {
      html += `<div class="row exp" style="cursor:default"><div><b>${esc(name(t.from))}</b>${youTag(t.from)} pays <b>${esc(name(t.to))}</b>${youTag(t.to)}</div>
        <div class="row"><div class="num">${trip(t.cents)}<div class="muted">${approx(t.cents)}</div></div>
        <button class="small" data-paid="${i}" title="Record this as paid">Paid</button></div></div>`;
    });
    html += `<div class="muted" style="margin-top:8px">${converts() ? `${esc(hc())} amounts use 1 ${esc(hc())} = ${state.rate} ${esc(tc())}. ` : ''}Tap <b>Paid</b> once a transfer is done.</div></div>`;

    html += `<div class="card"><h2>Per person</h2>`;
    const spend = C.balances({ ...state, payments: [] }); // paid/share lines show trip spending only
    state.members.forEach((m) => {
      const b = { ...bal[m.id], paid: spend[m.id].paid, owed: spend[m.id].owed };
      const cls = b.net > 0 ? 'pos' : b.net < 0 ? 'neg' : '';
      const label = b.net > 0 ? 'gets back' : b.net < 0 ? 'owes' : 'square';
      html += `<div class="row exp" style="cursor:default"><div><b>${esc(m.name)}</b>${youTag(m.id)}
        <div class="muted">paid ${trip(b.paid)} · share ${trip(b.owed)}</div></div>
        <div class="num ${cls}">${label === 'square' ? 'square' : label + ' ' + trip(Math.abs(b.net))}<div class="muted">${b.net ? approx(Math.abs(b.net)) : ''}</div></div></div>`;
    });
    html += `</div>`;

    if (state.payments.length) {
      html += `<div class="card"><h2>Recorded repayments</h2>`;
      state.payments.forEach((p) => {
        html += `<div class="row exp" style="cursor:default"><div>${esc(name(p.from))} → ${esc(name(p.to))}<div class="muted">${esc(fmtDate(p.date))}</div></div>
          <div class="row"><span class="num">${trip(C.toCents(p.amount))}</span><button class="small danger" data-unpay="${p.id}">Undo</button></div></div>`;
      });
      html += `</div>`;
    }
    el.innerHTML = html;
    el._transfers = transfers;
  }

  function renderSettings() {
    const el = $('#tab-settings');
    const used = new Set();
    state.expenses.forEach((e) => { used.add(e.paidBy); Object.keys(e.split || {}).forEach((id) => used.add(id)); });
    state.payments.forEach((p) => { used.add(p.from); used.add(p.to); });
    const locked = state.expenses.length > 0;
    let html = `<div class="card"><h2>Invite friends</h2>
      <div class="muted">Send this link to the group. When they open it, they get the group with everyone's names and pick who they are.</div>
      <div class="actions"><button class="primary" id="shareLink">Share invite link</button></div></div>

      <div class="card"><h2>Group</h2><label for="tripInput">Group / trip name</label>
      <input id="tripInput" value="${esc(state.tripName)}" maxlength="60">
      <div class="grid2">
        <div><label for="g-trip">Spending in</label><select id="g-trip" ${locked ? 'disabled' : ''}>${currencyOptions(tc())}</select></div>
        <div><label for="g-home">Home currency</label><select id="g-home">${currencyOptions(hc())}</select></div>
      </div>
      ${locked ? '<div class="muted" style="margin-top:6px">The spending currency is locked once expenses are logged.</div>' : ''}
      </div>
      <div class="card"><h2>People</h2>`;
    if (!state.members.length) html += `<div class="muted">Add everyone in the group.</div>`;
    state.members.forEach((m) => {
      html += `<div class="row exp" style="cursor:default"><input data-rename="${m.id}" value="${esc(m.name)}" aria-label="Name" maxlength="30">
        ${m.id === state.me ? '<span class="you">you</span>' : `<button class="small" data-setme="${m.id}" title="This is me">Me</button>`}
        <button class="small danger" data-remove="${m.id}" ${used.has(m.id) ? 'disabled title="Used in expenses"' : ''}>Remove</button></div>`;
    });
    html += `<form id="addMember" class="row" style="margin-top:10px"><input id="newMember" placeholder="Name" autocomplete="off" maxlength="30">
      <button class="primary" type="submit">Add</button></form></div>

      <div class="card"><h2>Back up</h2>
      <div class="muted">Data is saved on this phone only. One person logging everything and re-sharing the invite link keeps everyone up to date.</div>
      <div class="actions">
        ${state.id === SEED_ID ? '<button id="loadShared">Reload group\'s shared data</button>' : ''}
        <button id="exportJson">Download backup</button>
        <button id="importJson">Restore backup</button>
        <button id="exportCsv">Export CSV</button>
      </div></div>
      <div class="card"><h2>Danger zone</h2><button class="danger" id="deleteGroup">Delete this group from this phone</button></div>`;
    el.innerHTML = html;
  }

  // ----- group switcher -----
  function openGroups() {
    const ids = Object.keys(db.groups);
    let html = `<div class="row"><h2 style="margin:0;font-size:17px">Your groups</h2><button type="button" class="small" data-gclose aria-label="Close">✕</button></div>`;
    ids.forEach((id) => {
      const g = db.groups[id];
      html += `<button type="button" class="group-item" data-group="${id}" aria-current="${state && id === state.id}">
        <span><b>${esc(g.tripName)}</b><br><span class="muted">${g.members.length} people · ${g.expenses.length} expenses</span></span>
        <span class="muted">${esc(g.tripCurrency)}</span></button>`;
    });
    html += `<div class="actions"><button type="button" class="primary" data-gnew>+ New group</button></div>`;
    $('#groupList').innerHTML = html;
    $('#groupDialog').showModal();
  }

  // ---------- expense form (deliberately minimal: amount, who paid, who it was for) ----------
  let draft = null;
  function openExpense(id) {
    if (!state.members.length) { tab = 'settings'; render(); return; }
    const existing = state.expenses.find((e) => e.id === id);
    const allIds = state.members.map((m) => m.id);
    if (existing) {
      // older entries may use other split modes; show them as "split among these people"
      const ids = Object.keys(exShares(existing));
      draft = { ...JSON.parse(JSON.stringify(existing)), forIds: ids.length ? ids : allIds };
    } else {
      const pick = [state.lastPayer, state.me].find((x) => x && allIds.includes(x)) || null;
      draft = { id: null, desc: '', amount: '', paidBy: pick, forIds: allIds.slice() };
    }
    renderForm();
    $('#expDialog').showModal();
    setTimeout(() => $('#f-amount').focus(), 50);
  }

  function chips(kind, selected) {
    return state.members.map((m) =>
      `<button type="button" class="pick" data-${kind}="${m.id}" aria-pressed="${selected(m.id)}">${esc(m.name)}</button>`).join('');
  }

  function renderForm() {
    const d = draft;
    const everyone = d.forIds.length === state.members.length;
    $('#expForm').innerHTML = `<div class="row"><h2 style="margin:0;font-size:17px">${d.id ? 'Edit' : 'Add'} expense</h2>
      <button type="button" class="small" data-close aria-label="Close">✕</button></div>
      <label for="f-amount">Amount (${esc(sym(tc()).trim())})</label>
      <input id="f-amount" class="amount" type="number" inputmode="decimal" step="${NO_DECIMALS.has(tc()) ? '1' : '0.01'}" min="0" value="${esc(d.amount)}" placeholder="0">
      <label>Who paid?</label>
      <div class="picks">${chips('payer', (id) => id === d.paidBy)}</div>
      <label>For whom? <button type="button" class="link" data-everyone>${everyone ? 'clear' : 'everyone'}</button></label>
      <div class="picks">${chips('for', (id) => d.forIds.includes(id))}</div>
      <div class="muted" id="f-each" style="margin-top:8px"></div>
      <label for="f-desc">What for (optional)</label>
      <input id="f-desc" value="${esc(d.desc)}" placeholder="e.g. dinner" autocomplete="off">
      <div id="f-err"></div>
      <div class="actions" style="justify-content:space-between">
        ${d.id ? '<button type="button" class="danger" data-delete>Delete</button>' : '<span></span>'}
        <button type="button" class="primary" data-save>Save</button>
      </div>`;
    updateEach();
  }

  function updateEach() {
    const c = C.toCents(Number(draft.amount) || 0);
    const n = draft.forIds.length;
    const parts = [];
    if (c && converts()) parts.push(approx(c));
    if (c && n) parts.push(`<b>${trip(c / n)}</b> each for ${n} ${n === 1 ? 'person' : 'people'}`);
    $('#f-each').innerHTML = parts.join(' · ');
  }

  function saveExpense() {
    const d = draft;
    const exp = {
      id: d.id, created: d.created, date: d.date || today(),
      desc: (d.desc || '').trim(), notes: d.notes || '', category: d.category || '',
      amount: Number(d.amount), currency: tc(), paidBy: d.paidBy,
      splitMode: 'equal', split: Object.fromEntries(d.forIds.map((id) => [id, true])),
    };
    const errs = C.validateExpense(exp, state.members);
    if (errs.length) { $('#f-err').innerHTML = `<div class="err">${errs.map(esc).join('<br>')}</div>`; return; }
    if (exp.id) state.expenses = state.expenses.map((e) => (e.id === exp.id ? exp : e));
    else state.expenses.push({ ...exp, id: uid(), created: Date.now() });
    state.lastPayer = exp.paidBy;
    $('#expDialog').close();
    save();
    toast('Saved');
  }

  const form = $('#expForm');
  form.addEventListener('input', (ev) => {
    if (ev.target.id === 'f-amount') { draft.amount = ev.target.value; updateEach(); }
    else if (ev.target.id === 'f-desc') draft.desc = ev.target.value;
  });
  form.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.payer) { draft.paidBy = b.dataset.payer; renderFormKeep(); }
    else if (b.dataset.for) {
      const id = b.dataset.for;
      const on = draft.forIds.includes(id);
      draft.forIds = state.members.map((m) => m.id).filter((x) => (x === id ? !on : draft.forIds.includes(x)));
      renderFormKeep();
    } else if (b.hasAttribute('data-everyone')) {
      draft.forIds = draft.forIds.length === state.members.length ? [] : state.members.map((m) => m.id);
      renderFormKeep();
    } else if (b.hasAttribute('data-close')) $('#expDialog').close();
    else if (b.hasAttribute('data-save')) saveExpense();
    else if (b.hasAttribute('data-delete')) {
      if (confirm('Delete this expense?')) {
        state.expenses = state.expenses.filter((e) => e.id !== draft.id);
        $('#expDialog').close(); save(); toast('Deleted');
      }
    }
  });
  form.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); saveExpense(); }
  });
  // re-render after a chip tap without the dialog jumping to the top
  function renderFormKeep() {
    const y = $('#expDialog').scrollTop;
    renderForm();
    $('#expDialog').scrollTop = y;
  }

  // ---------- page events ----------
  document.querySelector('nav').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-tab]');
    if (b) { tab = b.dataset.tab; render(); window.scrollTo(0, 0); }
  });
  $('#addBtn').addEventListener('click', () => openExpense(null));
  $('#tripName').addEventListener('click', openGroups);
  $('#groupDialog').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (ev.target === $('#groupDialog') || (b && b.hasAttribute('data-gclose'))) return $('#groupDialog').close();
    if (!b) return;
    if (b.dataset.group) { $('#groupDialog').close(); openGroup(b.dataset.group); }
    else if (b.hasAttribute('data-gnew')) startSetup();
  });
  $('#rate').addEventListener('change', (ev) => {
    const v = Number(ev.target.value);
    if (v > 0) { state.rate = v; save(); toast('Rate updated'); } else ev.target.value = state.rate;
  });
  async function fetchRate(quiet) {
    try {
      const r = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(hc())}`);
      const j = await r.json();
      const v = j && j.rates && j.rates[tc()];
      if (!v) throw new Error('no rate');
      state.rate = Number(v.toPrecision(4)); save();
      if (!quiet) toast(`Live rate: 1 ${hc()} = ${state.rate} ${tc()}`);
      return true;
    } catch (_) {
      if (!quiet) toast('Could not fetch rate. Enter it by hand.');
      return false;
    }
  }
  $('#fetchRate').addEventListener('click', () => fetchRate(false));

  $('main').addEventListener('click', async (ev) => {
    const t = ev.target.closest('[data-edit],[data-go],[data-paid],[data-unpay],[data-remove],[data-setme],[data-iam],[data-del-other],button[id]');
    if (!t) return;
    if (t.dataset.edit) return openExpense(t.dataset.edit);
    if (t.dataset.go) { tab = t.dataset.go; return render(); }
    if (t.dataset.iam) { state.me = t.dataset.iam; screen = null; save(); return toast(`Hi ${name(state.me)}!`); }
    if (t.dataset.setme) { state.me = t.dataset.setme; return save(); }
    if (t.dataset.delOther !== undefined) { setupDraft.others.splice(Number(t.dataset.delOther), 1); return renderSetup(); }
    if (t.dataset.paid !== undefined) {
      const tr = $('#tab-balances')._transfers[Number(t.dataset.paid)];
      const amt = Math.round(tr.cents) / 100;
      if (confirm(`Record ${name(tr.from)} paid ${name(tr.to)} ${trip(tr.cents)}?`)) {
        state.payments.push({ id: uid(), from: tr.from, to: tr.to, amount: amt, currency: tc(), date: today() });
        save(); toast('Recorded');
      }
      return;
    }
    if (t.dataset.unpay) { state.payments = state.payments.filter((p) => p.id !== t.dataset.unpay); return save(); }
    if (t.dataset.remove) {
      if (confirm(`Remove ${name(t.dataset.remove)}?`)) {
        state.members = state.members.filter((m) => m.id !== t.dataset.remove);
        if (state.me === t.dataset.remove) state.me = null;
        save();
      }
      return;
    }
    switch (t.id) {
      case 's-add': setupDraft.others.push(''); renderSetup(); return $(`[data-other="${setupDraft.others.length - 1}"]`).focus();
      case 'setupCancel': {
        screen = null; setupDraft = null;
        if (state) return render();
        return openGroup(db.groups[db.current] ? db.current : Object.keys(db.groups)[0]);
      }
      case 'skipWho': screen = null; return render();
      case 'newInstead': return startSetup();
      case 'shareLink': return shareLink();
      case 'loadShared':
        try { importGroup(await fetchShared(), 'shared trip file'); } catch (_) { toast('Could not load the shared trip file'); }
        return;
      case 'exportJson': return download(`${slug()}-backup.json`, JSON.stringify(shareable(), null, 2), 'application/json');
      case 'importJson': return $('#importFile').click();
      case 'exportCsv': return download(`${slug()}-expenses.csv`, toCSV(), 'text/csv');
      case 'deleteGroup':
        if (confirm(`Delete "${state.tripName}" and all its expenses from this phone? Download a backup first if unsure.`)) {
          delete db.groups[state.id];
          const next = Object.keys(db.groups)[0];
          state = null; db.current = null; persist();
          if (next) openGroup(next); else startSetup();
        }
    }
  });
  $('main').addEventListener('input', (ev) => {
    const t = ev.target;
    if (!setupDraft || screen !== 'setup') return;
    if (t.id === 's-name') setupDraft.tripName = t.value;
    else if (t.id === 's-me') setupDraft.me = t.value;
    else if (t.dataset.other !== undefined) setupDraft.others[Number(t.dataset.other)] = t.value;
  });
  $('main').addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (ev.target.id === 'setupForm') return createGroup();
    if (ev.target.id === 'joinForm') {
      const n = $('#j-name').value.trim();
      if (!n) return;
      const existing = state.members.find((m) => m.name.toLowerCase() === n.toLowerCase());
      if (existing) state.me = existing.id;
      else { const m = { id: uid(), name: n }; state.members.push(m); state.me = m.id; }
      screen = null; save();
      return toast(existing ? `Hi ${existing.name}!` : 'Added you. Send your name to whoever logs expenses.');
    }
    if (ev.target.id !== 'addMember') return;
    const n = $('#newMember').value.trim();
    if (!n) return;
    if (state.members.some((m) => m.name.toLowerCase() === n.toLowerCase())) return toast('That name is already added');
    state.members.push({ id: uid(), name: n });
    save();
    setTimeout(() => $('#newMember') && $('#newMember').focus(), 0);
  });
  $('main').addEventListener('change', (ev) => {
    const t = ev.target;
    if (screen === 'setup') {
      if (t.id === 's-trip') setupDraft.tripCurrency = t.value;
      if (t.id === 's-home') setupDraft.homeCurrency = t.value;
      return;
    }
    if (t.id === 'tripInput') { state.tripName = t.value.trim() || 'Trip'; save(); }
    if (t.id === 'g-trip' || t.id === 'g-home') {
      if (t.id === 'g-trip') state.tripCurrency = t.value; else state.homeCurrency = t.value;
      if (!converts()) { state.rate = 1; save(); } else { save(); fetchRate(true).then((ok) => ok || toast('Set the exchange rate at the top')); }
    }
    if (t.dataset.rename) {
      const m = state.members.find((x) => x.id === t.dataset.rename);
      if (m && t.value.trim()) { m.name = t.value.trim(); save(); }
    }
  });
  $('#importFile').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try { importGroup(JSON.parse(await file.text()), 'backup file'); } catch (_) { toast('That file is not a valid backup'); }
  });

  // ---------- import / export ----------
  const slug = () => (state.tripName || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip';
  // what leaves this phone: everything except who "you" are on this device
  const shareable = () => { const { me, lastPayer, ...rest } = state; return rest; };
  function download(fname, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = fname; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function toCSV() {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Date', 'Paid by', 'For', 'Description', `Amount ${tc()}`, ...(converts() ? [`Amount ${hc()}`] : []),
      ...state.members.map((m) => `${m.name} share ${tc()}`)];
    const rows = [...state.expenses].sort((a, b) => (a.date || '').localeCompare(b.date || '')).map((e) => {
      const c = exTrip(e);
      const sh = exShares(e);
      return [e.date, name(e.paidBy), Object.keys(sh).map(name).join(' / '), e.desc, (c / 100).toFixed(2),
        ...(converts() ? [(c / 100 / state.rate).toFixed(2)] : []),
        ...state.members.map((m) => ((sh[m.id] || 0) / 100).toFixed(2))];
    });
    return '﻿' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
  }
  const b64enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
  async function shareLink() {
    const url = location.origin + location.pathname + '#data=' + b64enc(JSON.stringify(shareable()));
    const text = `Join "${state.tripName}" to split our bills`;
    try {
      if (navigator.share) await navigator.share({ title: state.tripName, text, url });
      else { await navigator.clipboard.writeText(url); toast('Invite link copied'); }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      prompt('Copy this link:', url);
    }
  }
  // Add a group from a link/backup. If this phone already has it, ask before replacing.
  function importGroup(obj, source) {
    const g = normalize(obj);
    const existing = db.groups[g.id];
    if (existing) {
      const msg = `Update "${existing.tripName}" from the ${source}? (${g.members.length} people, ${g.expenses.length} expenses)` +
        `\n\nThis replaces the ${existing.expenses.length} expenses on this phone.`;
      if (!confirm(msg)) return openGroup(existing.id);
      g.me = existing.me && g.members.some((m) => m.id === existing.me) ? existing.me : null;
      g.lastPayer = existing.lastPayer;
    }
    db.groups[g.id] = g;
    openGroup(g.id);
    if (!g.me) { screen = 'whoami'; render(); } else toast('Updated');
  }

  // trip.json (next to index.html) is the original Taiwan group's shared starting data.
  async function fetchShared() {
    const r = await fetch('trip.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('no trip.json');
    return r.json();
  }

  // ---------- start ----------
  async function start() {
    const params = new URLSearchParams(location.search);
    const hash = location.hash.match(/^#data=(.+)$/);
    if (hash) {
      history.replaceState(null, '', location.pathname);
      try { return importGroup(JSON.parse(b64dec(hash[1])), 'invite link'); } catch (_) { toast('That invite link is broken'); }
    }
    if (params.has('new')) return startSetup();
    const want = params.get('g') || db.current;
    if (want && db.groups[want]) return openGroup(want);
    const any = Object.keys(db.groups)[0];
    if (any) return openGroup(any);
    // first visit with nothing saved: the plain link opens the Taiwan group from trip.json
    try {
      const g = normalize(await fetchShared(), SEED_ID);
      db.groups[g.id] = g;
      openGroup(g.id);
      screen = 'whoami';
      render();
    } catch (_) { startSetup(); }
  }
  start();
})();
