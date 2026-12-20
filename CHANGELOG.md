# Changelog

All notable changes to SplitKaro. Dates are in IST.

## 1.1.0 (21 December 2026)

### New features
- **Pay via UPI.** Save a UPI ID for each person; payments you owe get a one-tap link that opens GPay, PhonePe or Paytm with the amount filled in. ([#17](https://github.com/abhigupta639415/SplitKaro/pull/17))
- **Share the settle-up list on WhatsApp**, or copy it for any chat app. ([#16](https://github.com/abhigupta639415/SplitKaro/pull/16))
- **Search expenses** by description, person, category or amount, with a running total of what matches. ([#15](https://github.com/abhigupta639415/SplitKaro/pull/15))
- **Add again today** copies an expense (same amount, payer and split) for things that repeat. ([#20](https://github.com/abhigupta639415/SplitKaro/pull/20))
- **Undo** after deleting an expense or payment. ([#21](https://github.com/abhigupta639415/SplitKaro/pull/21))
- **Export to CSV** for Excel or Google Sheets, with a column for each person's share. ([#1](https://github.com/abhigupta639415/SplitKaro/pull/1))
- **Dark mode** that follows your phone's setting. ([#18](https://github.com/abhigupta639415/SplitKaro/pull/18))
- **Link previews**: SplitKaro links show a card on WhatsApp, LinkedIn and Twitter/X. ([#19](https://github.com/abhigupta639415/SplitKaro/pull/19))

### Quality and security
- A two-phone browser test (offline edits, offline reload, sync, settle-up) now runs in CI on every change. ([#22](https://github.com/abhigupta639415/SplitKaro/pull/22))
- Fixed all `npm audit` advisories in development tools (vitest 5, patched glob and minimatch). ([#23](https://github.com/abhigupta639415/SplitKaro/pull/23))
- Dependabot opens weekly dependency update PRs. ([#4](https://github.com/abhigupta639415/SplitKaro/pull/4))
- MongoDB credentials can be kept in separate environment variables (`MONGODB_USER`, `MONGODB_PASSWORD`).

### Project
- Contributor guide ([#9](https://github.com/abhigupta639415/SplitKaro/pull/9)), security policy ([#12](https://github.com/abhigupta639415/SplitKaro/pull/12)), issue forms and a pull request template ([#7](https://github.com/abhigupta639415/SplitKaro/pull/7)), and README badges ([#2](https://github.com/abhigupta639415/SplitKaro/pull/2)).

## 1.0.0 (20 December 2026)

First release, live at https://splitkaro-9asa.onrender.com.

- Offline-first PWA: groups, expenses and payments are saved on the phone (IndexedDB) and work without internet
- Two-way sync through an Express + MongoDB API, with conflict rules shared by server and phones (newest edit wins, deletes are sticky, members merge one by one)
- Share a group with a 6-letter code or invite link
- Equal, exact, percentage and share splits in integer paise
- Settle up in the fewest payments (at most one fewer than the number of people)
- Insights: spending by category, paid vs. share, spending by day
- Tests for money maths, the API, and two-device sync
