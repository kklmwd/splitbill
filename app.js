(function () {
  'use strict';
  const C = window.SplitCore;
  const KEY = 'splitbill.v1';
  const CATEGORIES = ['Food', 'Transport', 'Lodging', 'Activities', 'Shopping', 'Other'];
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Math.random().toString(36).slice(2, 10);
  const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time

  // ---------- state ----------
  const blank = () => ({ tripName: 'Taiwan Trip', rate: 24.0, members: [], expenses: [], payments: [] });
  let state = load();
  let tab = 'expenses';

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return normalize(JSON.parse(raw));
    } catch (_) {}
    return blank();
  }
  function normalize(s) {
    const b = blank();
    return {
      tripName: typeof s.tripName === 'string' ? s.tripName : b.tripName,
      rate: Number(s.rate) > 0 ? Number(s.rate) : b.rate,
      members: Array.isArray(s.members) ? s.members : [],
      expenses: Array.isArray(s.expenses) ? s.expenses : [],
      payments: Array.isArray(s.payments) ? s.payments : [],
      lastPayer: s.lastPayer || null,
    };
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
    render();
  }

  // ---------- formatting ----------
  const twd = (cents) => 'NT$' + Math.round(cents / 100).toLocaleString('en-US');
  const sgd = (cents) => 'S$' + (cents / 100 / state.rate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const both = (cents) => `${twd(cents)} <span class="muted">≈ ${sgd(cents)}</span>`;
  const name = (id) => (state.members.find((m) => m.id === id) || { name: '(removed)' }).name;
  const fmtDate = (d) => {
    const dt = new Date(d + 'T00:00:00');
    return isNaN(dt) ? d : dt.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
  }

  // ---------- render ----------
  function render() {
    $('#tripName').textContent = state.tripName || 'Trip';
    document.title = (state.tripName || 'Trip') + ' · Split Bill';
    if (document.activeElement !== $('#rate')) $('#rate').value = state.rate;
    document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === tab));
    ['expenses', 'balances', 'settings'].forEach((t) => ($('#tab-' + t).hidden = t !== tab));
    $('#addBtn').hidden = tab !== 'expenses';
    if (tab === 'expenses') renderExpenses();
    if (tab === 'balances') renderBalances();
    if (tab === 'settings') renderSettings();
  }

  function renderExpenses() {
    const el = $('#tab-expenses');
    if (!state.members.length) {
      el.innerHTML = `<div class="card empty">Add the people on the trip first.<div class="actions" style="justify-content:center">
        <button class="primary" data-go="settings">Add people</button></div></div>`;
      return;
    }
    const total = state.expenses.reduce((a, e) => a + C.expenseTWDCents(e, state.rate), 0);
    const days = new Set(state.expenses.map((e) => e.date)).size;
    let html = `<div class="card"><div class="muted">Total spent</div><div class="big">${twd(total)}</div>
      <div class="muted">≈ ${sgd(total)} · ${state.expenses.length} expense${state.expenses.length === 1 ? '' : 's'}${days ? ` over ${days} day${days === 1 ? '' : 's'}` : ''}</div></div>`;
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
        const c = C.expenseTWDCents(e, state.rate);
        const n = Object.keys(C.expenseShares(e, state.rate)).length;
        const orig = e.currency === 'SGD' ? ` <span class="muted">(S$${Number(e.amount).toFixed(2)})</span>` : '';
        html += `<div class="exp" data-edit="${e.id}"><div class="row"><div><b>${esc(e.desc)}</b>${orig}
          <div class="muted"><span class="chip">${esc(e.category)}</span>${esc(name(e.paidBy))} paid · split ${n} way${n === 1 ? '' : 's'}${e.splitMode !== 'equal' ? ' (' + e.splitMode + ')' : ''}</div></div>
          <div class="num">${twd(c)}<div class="muted">≈ ${sgd(c)}</div></div></div></div>`;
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
      html += `<div class="row exp" style="cursor:default"><div><b>${esc(name(t.from))}</b> pays <b>${esc(name(t.to))}</b></div>
        <div class="row"><div class="num">${twd(t.cents)}<div class="muted">≈ ${sgd(t.cents)}</div></div>
        <button class="small" data-paid="${i}" title="Record this as paid">Paid</button></div></div>`;
    });
    html += `<div class="muted" style="margin-top:8px">SGD amounts use 1 SGD = ${state.rate} TWD. Tap <b>Paid</b> once a transfer is done.</div></div>`;

    html += `<div class="card"><h2>Per person</h2>`;
    const spend = C.balances({ ...state, payments: [] }); // paid/share lines show trip spending only
    state.members.forEach((m) => {
      const b = { ...bal[m.id], paid: spend[m.id].paid, owed: spend[m.id].owed };
      const cls = b.net > 0 ? 'pos' : b.net < 0 ? 'neg' : '';
      const label = b.net > 0 ? 'gets back' : b.net < 0 ? 'owes' : 'square';
      html += `<div class="row exp" style="cursor:default"><div><b>${esc(m.name)}</b>
        <div class="muted">paid ${twd(b.paid)} · share ${twd(b.owed)}</div></div>
        <div class="num ${cls}">${label === 'square' ? 'square' : label + ' ' + twd(Math.abs(b.net))}<div class="muted">${b.net ? '≈ ' + sgd(Math.abs(b.net)) : ''}</div></div></div>`;
    });
    html += `</div>`;

    const cats = Object.entries(C.categoryTotals(state)).sort((a, b) => b[1] - a[1]);
    if (cats.length) {
      const max = cats[0][1];
      html += `<div class="card"><h2>By category</h2>`;
      cats.forEach(([k, v]) => {
        html += `<div style="margin:8px 0"><div class="row"><span>${esc(k)}</span><span class="num">${both(v)}</span></div>
          <div class="bar" style="width:${Math.max(2, (v / max) * 100)}%"></div></div>`;
      });
      html += `</div>`;
    }

    if (state.payments.length) {
      html += `<div class="card"><h2>Recorded repayments</h2>`;
      state.payments.forEach((p) => {
        html += `<div class="row exp" style="cursor:default"><div>${esc(name(p.from))} → ${esc(name(p.to))}<div class="muted">${esc(fmtDate(p.date))}</div></div>
          <div class="row"><span class="num">NT$${Number(p.amount).toLocaleString('en-US')}</span><button class="small danger" data-unpay="${p.id}">Undo</button></div></div>`;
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
    let html = `<div class="card"><h2>Trip</h2><label for="tripInput">Trip name</label>
      <input id="tripInput" value="${esc(state.tripName)}"></div>
      <div class="card"><h2>People</h2>`;
    if (!state.members.length) html += `<div class="muted">Add everyone on the trip.</div>`;
    state.members.forEach((m) => {
      html += `<div class="row exp" style="cursor:default"><input data-rename="${m.id}" value="${esc(m.name)}" aria-label="Name">
        <button class="small danger" data-remove="${m.id}" ${used.has(m.id) ? 'disabled title="Used in expenses"' : ''}>Remove</button></div>`;
    });
    html += `<form id="addMember" class="row" style="margin-top:10px"><input id="newMember" placeholder="Name" autocomplete="off">
      <button class="primary" type="submit">Add</button></form></div>

      <div class="card"><h2>Share &amp; back up</h2>
      <div class="muted">Data is saved on this device only. To sync the group, one person keeps the log and shares a link, or send the backup file around.</div>
      <div class="actions">
        <button id="shareLink">Copy share link</button>
        <button id="exportJson">Download backup</button>
        <button id="importJson">Restore backup</button>
        <button id="exportCsv">Export CSV</button>
      </div></div>
      <div class="card"><h2>Danger zone</h2><button class="danger" id="resetAll">Delete all trip data</button></div>`;
    el.innerHTML = html;
  }

  // ---------- expense form ----------
  let draft = null;
  function openExpense(id) {
    if (!state.members.length) { tab = 'settings'; render(); return; }
    const existing = state.expenses.find((e) => e.id === id);
    draft = existing ? JSON.parse(JSON.stringify(existing)) : {
      id: null, desc: '', amount: '', currency: 'TWD', date: today(), category: 'Food',
      paidBy: state.lastPayer && state.members.some((m) => m.id === state.lastPayer) ? state.lastPayer : state.members[0].id,
      splitMode: 'equal', split: Object.fromEntries(state.members.map((m) => [m.id, true])), notes: '',
    };
    renderForm();
    $('#expDialog').showModal();
    if (!existing) setTimeout(() => $('#f-desc').focus(), 50);
  }

  function renderForm() {
    const d = draft;
    const f = $('#expForm');
    const opts = (arr, sel) => arr.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('');
    f.innerHTML = `<div class="row"><h2 style="margin:0;font-size:17px">${d.id ? 'Edit expense' : 'New expense'}</h2>
      <button type="button" class="small" data-close>✕</button></div>
      <label for="f-desc">What for</label><input id="f-desc" value="${esc(d.desc)}" placeholder="e.g. Din Tai Fung dinner" autocomplete="off">
      <div class="grid3"><div><label for="f-amount">Amount</label>
        <input id="f-amount" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(d.amount)}" placeholder="0"></div>
        <div><label for="f-cur">Currency</label><select id="f-cur">${opts([['TWD', 'TWD'], ['SGD', 'SGD']], d.currency)}</select></div></div>
      <div class="muted" id="f-conv" style="margin-top:4px"></div>
      <div class="grid2"><div><label for="f-paid">Paid by</label><select id="f-paid">${opts(state.members.map((m) => [m.id, m.name]), d.paidBy)}</select></div>
        <div><label for="f-cat">Category</label><select id="f-cat">${opts(CATEGORIES.map((c) => [c, c]), d.category)}</select></div></div>
      <label for="f-date">Date</label><input id="f-date" type="date" value="${esc(d.date)}">
      <label>Split</label>
      <div class="seg" role="group">${['equal', 'shares', 'exact'].map((m) =>
        `<button type="button" data-mode="${m}" aria-pressed="${d.splitMode === m}">${m === 'equal' ? 'Equally' : m === 'shares' ? 'By shares' : 'Exact amounts'}</button>`).join('')}</div>
      <div id="f-split" style="margin-top:6px"></div>
      <label for="f-notes">Notes (optional)</label><input id="f-notes" value="${esc(d.notes || '')}" autocomplete="off">
      <div id="f-err"></div>
      <div class="actions" style="justify-content:space-between">
        ${d.id ? '<button type="button" class="danger" data-delete>Delete</button>' : '<span></span>'}
        <div class="actions" style="margin:0"><button type="button" data-close>Cancel</button><button type="button" class="primary" data-save>Save</button></div>
      </div>`;
    renderSplit();
  }

  function renderSplit() {
    const d = draft;
    const shares = C.expenseShares({ ...d, amount: Number(d.amount) || 0 }, state.rate);
    const head = d.splitMode === 'equal' ? 'Include' : d.splitMode === 'shares' ? 'Shares' : `Amount (${d.currency})`;
    let html = `<div class="split-row muted" style="border-top:0"><span>Person</span><span>${head}</span><span class="num">Share</span></div>`;
    state.members.forEach((m) => {
      const v = d.split[m.id];
      const input = d.splitMode === 'equal'
        ? `<input type="checkbox" data-split="${m.id}" ${v ? 'checked' : ''} aria-label="Include ${esc(m.name)}">`
        : `<input type="number" inputmode="decimal" min="0" step="${d.splitMode === 'shares' ? '1' : '0.01'}" data-split="${m.id}" value="${v === true ? 1 : esc(v ?? '')}" placeholder="0">`;
      html += `<div class="split-row"><span>${esc(m.name)}</span>${input}<span class="num">${shares[m.id] ? twd(shares[m.id]) : '—'}</span></div>`;
    });
    if (d.splitMode === 'equal') {
      html += `<div class="actions" style="margin-top:6px"><button type="button" class="small" data-all="1">All</button><button type="button" class="small" data-all="0">None</button></div>`;
    }
    if (d.splitMode === 'exact' && Number(d.amount) > 0) {
      const r = C.exactRemainder(d);
      html += `<div class="muted" style="margin-top:6px">${r === 0 ? '✓ Adds up' : `${Math.abs(r).toFixed(2)} ${d.currency} ${r > 0 ? 'left to assign' : 'too much'}`}</div>`;
    }
    $('#f-split').innerHTML = html;
    const amt = Number(d.amount) || 0;
    $('#f-conv').textContent = amt ? (d.currency === 'TWD'
      ? `≈ S$${(amt / state.rate).toFixed(2)}` : `≈ NT$${Math.round(amt * state.rate).toLocaleString('en-US')} at ${state.rate}`) : '';
  }

  function setMode(mode) {
    const prev = draft.splitMode;
    if (prev === mode) return;
    const included = state.members.filter((m) => (prev === 'equal' ? !!draft.split[m.id] : Number(draft.split[m.id]) > 0)).map((m) => m.id);
    const ids = included.length ? included : state.members.map((m) => m.id);
    draft.splitMode = mode;
    if (mode === 'equal') draft.split = Object.fromEntries(ids.map((id) => [id, true]));
    else if (mode === 'shares') draft.split = Object.fromEntries(ids.map((id) => [id, 1]));
    else {
      // prefill exact amounts with the current equal split so users only tweak
      const shares = C.allocate(C.toCents(Number(draft.amount) || 0), ids, ids.map(() => 1));
      draft.split = Object.fromEntries(ids.map((id) => [id, shares[id] / 100]));
    }
    renderForm();
  }

  function saveExpense() {
    const d = draft;
    d.desc = $('#f-desc').value.trim();
    d.notes = $('#f-notes').value.trim();
    d.amount = Number(d.amount);
    const split = {};
    Object.entries(d.split).forEach(([id, v]) => {
      if (d.splitMode === 'equal') { if (v) split[id] = true; }
      else if (Number(v) > 0) split[id] = Number(v);
    });
    const exp = { ...d, split };
    const errs = C.validateExpense(exp, state.members);
    if (errs.length) { $('#f-err').innerHTML = `<div class="err">${errs.map(esc).join('<br>')}</div>`; return; }
    if (exp.id) state.expenses = state.expenses.map((e) => (e.id === exp.id ? exp : e));
    else state.expenses.push({ ...exp, id: uid(), created: Date.now() });
    state.lastPayer = exp.paidBy;
    $('#expDialog').close();
    save();
    toast('Saved');
  }

  // form events
  const form = $('#expForm');
  form.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.id === 'f-desc') draft.desc = t.value;
    else if (t.id === 'f-notes') draft.notes = t.value;
    else if (t.id === 'f-amount') { draft.amount = t.value; renderSplitKeepFocus(); }
    else if (t.dataset.split && t.type !== 'checkbox') { draft.split[t.dataset.split] = t.value; renderSplitKeepFocus(t); }
  });
  form.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'f-cur') { draft.currency = t.value; renderSplit(); }
    else if (t.id === 'f-paid') draft.paidBy = t.value;
    else if (t.id === 'f-cat') draft.category = t.value;
    else if (t.id === 'f-date') draft.date = t.value;
    else if (t.dataset.split && t.type === 'checkbox') { draft.split[t.dataset.split] = t.checked; renderSplit(); }
  });
  form.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.mode) setMode(b.dataset.mode);
    else if (b.hasAttribute('data-close')) $('#expDialog').close();
    else if (b.hasAttribute('data-save')) saveExpense();
    else if (b.dataset.all) {
      state.members.forEach((m) => (draft.split[m.id] = b.dataset.all === '1'));
      renderSplit();
    } else if (b.hasAttribute('data-delete')) {
      if (confirm(`Delete “${draft.desc}”?`)) {
        state.expenses = state.expenses.filter((e) => e.id !== draft.id);
        $('#expDialog').close(); save(); toast('Deleted');
      }
    }
  });
  form.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && ev.target.tagName === 'INPUT') { ev.preventDefault(); saveExpense(); }
  });
  // re-render only the split table / share column without losing the caret in the field being typed in
  function renderSplitKeepFocus(input) {
    const shares = C.expenseShares({ ...draft, amount: Number(draft.amount) || 0 }, state.rate);
    if (!input) return renderSplit(); // amount field lives outside the split table, so focus is kept
    document.querySelectorAll('#f-split .split-row').forEach((row) => {
      const inp = row.querySelector('[data-split]');
      if (inp) row.lastElementChild.textContent = shares[inp.dataset.split] ? twd(shares[inp.dataset.split]) : '—';
    });
    const note = $('#f-split > .muted:last-child');
    if (draft.splitMode === 'exact' && note && Number(draft.amount) > 0) {
      const r = C.exactRemainder(draft);
      note.textContent = r === 0 ? '✓ Adds up' : `${Math.abs(r).toFixed(2)} ${draft.currency} ${r > 0 ? 'left to assign' : 'too much'}`;
    }
  }

  // ---------- page events ----------
  document.querySelector('nav').addEventListener('click', (ev) => {
    const b = ev.target.closest('button[data-tab]');
    if (b) { tab = b.dataset.tab; render(); window.scrollTo(0, 0); }
  });
  $('#addBtn').addEventListener('click', () => openExpense(null));
  $('#rate').addEventListener('change', (ev) => {
    const v = Number(ev.target.value);
    if (v > 0) { state.rate = v; save(); toast('Rate updated'); } else ev.target.value = state.rate;
  });
  $('#fetchRate').addEventListener('click', async () => {
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/SGD');
      const j = await r.json();
      const v = j && j.rates && j.rates.TWD;
      if (!v) throw new Error('no rate');
      state.rate = Math.round(v * 100) / 100; save();
      toast(`Live rate: 1 SGD = ${state.rate} TWD`);
    } catch (_) { toast('Could not fetch rate. Enter it by hand.'); }
  });

  $('main').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-edit],[data-go],[data-paid],[data-unpay],[data-remove],button[id]');
    if (!t) return;
    if (t.dataset.edit) return openExpense(t.dataset.edit);
    if (t.dataset.go) { tab = t.dataset.go; return render(); }
    if (t.dataset.paid !== undefined) {
      const tr = $('#tab-balances')._transfers[Number(t.dataset.paid)];
      const amt = Math.round(tr.cents) / 100;
      if (confirm(`Record ${name(tr.from)} paid ${name(tr.to)} NT$${amt.toLocaleString('en-US')}?`)) {
        state.payments.push({ id: uid(), from: tr.from, to: tr.to, amount: amt, currency: 'TWD', date: today() });
        save(); toast('Recorded');
      }
      return;
    }
    if (t.dataset.unpay) { state.payments = state.payments.filter((p) => p.id !== t.dataset.unpay); return save(); }
    if (t.dataset.remove) {
      if (confirm(`Remove ${name(t.dataset.remove)}?`)) { state.members = state.members.filter((m) => m.id !== t.dataset.remove); save(); }
      return;
    }
    switch (t.id) {
      case 'shareLink': return shareLink();
      case 'exportJson': return download(`${slug()}-backup.json`, JSON.stringify(state, null, 2), 'application/json');
      case 'importJson': return $('#importFile').click();
      case 'exportCsv': return download(`${slug()}-expenses.csv`, toCSV(), 'text/csv');
      case 'resetAll':
        if (confirm('Delete ALL people, expenses and repayments on this device? Download a backup first if unsure.')) { state = blank(); save(); }
    }
  });
  $('main').addEventListener('submit', (ev) => {
    if (ev.target.id !== 'addMember') return;
    ev.preventDefault();
    const n = $('#newMember').value.trim();
    if (!n) return;
    if (state.members.some((m) => m.name.toLowerCase() === n.toLowerCase())) return toast('That name is already added');
    state.members.push({ id: uid(), name: n });
    // new people join future "equal" splits by default only; old expenses are unchanged
    save();
    setTimeout(() => $('#newMember') && $('#newMember').focus(), 0);
  });
  $('main').addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.id === 'tripInput') { state.tripName = t.value.trim() || 'Trip'; save(); }
    if (t.dataset.rename) {
      const m = state.members.find((x) => x.id === t.dataset.rename);
      if (m && t.value.trim()) { m.name = t.value.trim(); save(); }
    }
  });
  $('#importFile').addEventListener('change', async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    try { replaceState(JSON.parse(await file.text()), 'backup file'); } catch (_) { toast('That file is not a valid backup'); }
  });

  // ---------- import / export ----------
  const slug = () => (state.tripName || 'trip').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip';
  function download(fname, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = fname; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function toCSV() {
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Date', 'Description', 'Category', 'Paid by', 'Amount', 'Currency', 'Amount TWD', 'Amount SGD', 'Split', ...state.members.map((m) => m.name + ' share TWD'), 'Notes'];
    const rows = [...state.expenses].sort((a, b) => (a.date || '').localeCompare(b.date || '')).map((e) => {
      const c = C.expenseTWDCents(e, state.rate);
      const sh = C.expenseShares(e, state.rate);
      return [e.date, e.desc, e.category, name(e.paidBy), e.amount, e.currency, (c / 100).toFixed(2), (c / 100 / state.rate).toFixed(2), e.splitMode,
        ...state.members.map((m) => ((sh[m.id] || 0) / 100).toFixed(2)), e.notes];
    });
    return '﻿' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n');
  }
  const b64enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const b64dec = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
  async function shareLink() {
    const url = location.href.split('#')[0] + '#data=' + b64enc(JSON.stringify(state));
    try {
      if (navigator.share) await navigator.share({ title: state.tripName, url });
      else { await navigator.clipboard.writeText(url); toast('Link copied'); }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      prompt('Copy this link:', url);
    }
  }
  function replaceState(obj, source) {
    const next = normalize(obj);
    const msg = `Load ${next.members.length} people and ${next.expenses.length} expenses from the ${source}?` +
      (state.expenses.length ? `\n\nThis REPLACES the ${state.expenses.length} expenses on this device.` : '');
    if (confirm(msg)) { state = next; save(); toast('Loaded'); }
  }
  function checkHash() {
    const m = location.hash.match(/^#data=(.+)$/);
    if (!m) return;
    history.replaceState(null, '', location.pathname + location.search);
    try { replaceState(JSON.parse(b64dec(m[1])), 'shared link'); } catch (_) { toast('That share link is broken'); }
  }

  render();
  checkHash();
})();
