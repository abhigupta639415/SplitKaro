# Contributing to SplitKaro

Thanks for helping! SplitKaro is small on purpose, so this guide is short.

## Run it locally

```bash
npm install
npm run dev        # API on :5000, app on :5173 (uses an in-memory store)
```

Open http://localhost:5173. To test sharing between two "phones", use a normal window and an incognito window.

## Before you open a pull request

```bash
npm test           # shared logic, API and two-device sync tests
npm run build      # the PWA must still build
npm run test:e2e   # two phones in headless Chrome: offline, sync, settle-up
```

Then try your change in the browser **offline too** (DevTools → Network → Offline). Most bugs in this app only show up when two devices edit while offline and sync later.

## Where things live

| You want to change… | Look in |
| --- | --- |
| How amounts are split or rounded | `shared/splits.js`, `shared/money.js` |
| Who owes whom / settle-up | `shared/balances.js` |
| How offline edits merge | `shared/merge.js` (runs on server **and** phones, so keep it pure) |
| What gets saved on the phone | `client/src/lib/data.js` |
| Syncing | `client/src/lib/sync.js` and `server/src/sync.js` |
| Validation of what the server accepts | `server/src/validation.js` |
| Screens | `client/src/pages/` |

## Rules that keep the app correct

1. **Money is always an integer number of paise.** Never store or add rupees as floats. Use `toMinor`, `fromMinor`, `formatMoney` and `allocate`.
2. **Every write goes to IndexedDB first** and sets `dirty: 1`. Never call the API from a screen to save data; the sync engine does that.
3. **Every record needs `updatedAt`** (`Date.now()` on the device). Merging depends on it.
4. **Changing `shared/merge.js` changes how all phones resolve conflicts.** Add a test in `shared/shared.test.js` showing that two orders of the same edits end in the same result.
5. New fields on a record must be added to the Zod schema in `server/src/validation.js`, or the server will drop them.

## Writing style for the UI

Plain, friendly English. Buttons say exactly what happens ("Record payment", not "Submit"). Errors say what to do next.

## Commit messages

Short and in the imperative: "Add CSV export", "Fix rounding in percent splits". Reference the issue if there is one: "Fixes #12".
