# splitbill

A small, offline-friendly web app for logging group-trip expenses and splitting the bill.
Built for a Taiwan trip: amounts are tracked in **TWD**, with **SGD** equivalents shown everywhere.

## Features

- **Log expenses** in TWD (or SGD, which is converted at the trip rate), with description, category, date, payer and notes.
- **Three ways to split:** equally among selected people, by shares (e.g. 2:1:1), or by exact amounts.
- **Balances:** what each person paid and owes, in TWD and SGD.
- **Settle up:** the fewest transfers needed to square everyone up. Tap **Paid** to record a repayment.
- **Exchange rate:** set `1 SGD = x TWD` by hand, or tap **Live rate** (from open.er-api.com).
- **Spending by category.**
- **Share and back up:** copy a share link (the whole log is in the URL), download/restore a JSON backup, or export a CSV for Excel/Sheets.

Data is stored in the browser's `localStorage` on each device. There is no server.
To keep the group in sync, the easiest approach is for one person to log everything and send a share link
when people want to see it. A link opened on another phone replaces that phone's copy, after asking first.

## Use it

No build step. Either:

- open `index.html` in a browser, or
- host it with **GitHub Pages** (Settings → Pages → Deploy from branch → `main` / root), then open
  `https://<user>.github.io/splitbill/` on your phone and use "Add to Home Screen".

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page layout and styles |
| `app.js` | UI, storage, import/export |
| `core.js` | Pure split/settle maths (integer cents, so rounding always adds up) |
| `test/core.test.js` | Tests for `core.js`; run with `node --test` |
