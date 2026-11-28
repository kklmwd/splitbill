# splitbill

## Groups

Anyone can start their own group at **`https://kklmwd.github.io/splitbill/?new`**:
enter a group name, the currency you're spending in, your home currency, your name and your friends' names.
Then **People & data → Share invite link** sends the group to friends. When they open it, they tap their name
(or add themselves) and are in. One phone can hold several groups; tap the group name at the top to switch.

The plain link (`https://kklmwd.github.io/splitbill/`) still opens the original Taiwan trip for first-time visitors.

A small, offline-friendly web app for logging group-trip expenses and splitting the bill.
Built for a Taiwan trip: amounts are tracked in **TWD**, with **SGD** equivalents shown everywhere.

## Features

- **Quick logging:** type the amount in NT$, tap who paid, tap who it was for (everyone by default). A note is optional; the date is filled in automatically. The amount is split equally among the people it was for.
- **Balances:** what each person paid and owes, in TWD and SGD.
- **Settle up:** the fewest transfers needed to square everyone up. Tap **Paid** to record a repayment.
- **Exchange rate:** set `1 SGD = x TWD` by hand, or tap **Live rate** (from open.er-api.com).
- **Share and back up:** copy a share link (the whole log is in the URL), download/restore a JSON backup, or export a CSV for Excel/Sheets.

**Shared starting data:** `trip.json` holds the group's people and expenses. Anyone opening the site for the
first time gets that data automatically. To pull in later updates to `trip.json`, use
**People & data → Reload group's shared data**.

After that first load, data is stored in the browser's `localStorage` on each device. There is no server.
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
