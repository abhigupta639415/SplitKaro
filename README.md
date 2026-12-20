# SplitKaro 🧾

[![CI](https://github.com/abhigupta639415/SplitKaro/actions/workflows/ci.yml/badge.svg)](https://github.com/abhigupta639415/SplitKaro/actions/workflows/ci.yml)
[![Live demo](https://img.shields.io/badge/demo-live-1D7A4C?logo=render&logoColor=white)](https://splitkaro-9asa.onrender.com)
![PWA](https://img.shields.io/badge/PWA-works%20offline-16263A)
![Stack](https://img.shields.io/badge/stack-MERN-E9B428)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Split trip and flat expenses with friends, even with no internet.**

SplitKaro is an offline-first Progressive Web App for keeping the *hisaab* on trips, in shared flats and at office lunches. Add expenses at a beach shack with no signal or on a flight. Everything is saved on your phone first and syncs with your friends once you're back online. Then it works out the fewest payments needed to settle everyone up.

**Live demo:** https://splitkaro-9asa.onrender.com (free server, so the first load after a quiet spell can take ~30 seconds)

Built with the **MERN** stack (MongoDB, Express, React, Node.js), plus IndexedDB and a service worker for offline support.

<p align="center">
  <img src="docs/screenshots/expenses.png" width="260" alt="Expense list for a Goa trip, styled like a ruled ledger" />
  <img src="docs/screenshots/balances.png" width="260" alt="Settle-up screen showing three suggested payments" />
  <img src="docs/screenshots/offline.png" width="260" alt="Expense added while the phone is offline" />
</p>

## Features

- **Works offline, really.** Create groups, add and edit expenses and record payments with no connection. The app opens offline too, because it's installable as a PWA.
- **Syncs on its own.** Edits are pushed as soon as you're online. Two people editing the same group offline get merged automatically when they reconnect.
- **Four ways to split:** equally, exact amounts, percentages, or shares (say 2× for a couple).
- **Settle up in the fewest payments.** A debt-simplification algorithm clears a group of *n* people in at most *n − 1* payments.
- **Share with a 6-letter code** or an invite link like `/join/H8CGTE`. Friends don't need an account.
- **Insights:** where the money went by category, who paid vs. who owes, and spending by day.
- **Export to CSV**: download every expense and payment, with a column per person, for Excel or Google Sheets.
- **Auto-categorises** what you type ("Uber to Baga" → Travel, "Zomato" → Food).
- **Exact money maths.** Amounts are stored as integer paise, never floats, and leftover paise are distributed deterministically so totals always match.
- **Indian formatting** (₹1,00,000), plus USD, EUR, GBP, AED, THB, SGD and NPR.

## How the offline sync works

```mermaid
sequenceDiagram
    participant P as Asha's phone (IndexedDB)
    participant S as Server (Express + MongoDB)
    participant L as Bunty's phone (IndexedDB)
    Note over P,L: Both offline on the flight home
    P->>P: Add "Scooters" (saved locally, marked dirty)
    L->>L: Add "Cab to airport" (saved locally, marked dirty)
    Note over P,L: Back online
    P->>S: POST /api/sync: my dirty records, plus "what changed since T?"
    S->>S: Merge with last-write-wins, stamp serverUpdatedAt
    S-->>P: Changes since T
    L->>S: POST /api/sync
    S-->>L: Changes since T (includes "Scooters")
    Note over P,L: Both phones now hold identical data
```

- **The local database is the source of truth.** Every screen reads from IndexedDB (via [Dexie](https://dexie.org)), so the UI never waits on the network.
- **Every record has a client-generated UUID**, so a phone can create data offline without asking the server for an id.
- **Conflict rules are shared code** ([`shared/merge.js`](shared/merge.js)), run identically on the server and on every phone:
  1. Deletes are sticky: a deleted expense never comes back.
  2. Otherwise the newest edit wins (last-write-wins on `updatedAt`).
  3. Group members are merged one by one, so friends added on two phones are both kept.
- **Incremental pulls** use a server-side timestamp (`serverUpdatedAt`) rather than phone clocks. Phone clocks that are far in the future are clamped, so a wrong clock can't win every conflict forever.
- **Bad records don't block sync.** The server validates each record with Zod and rejects only the invalid ones.

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | React 19, React Router 7, Vite, Tailwind CSS 4, Recharts, Lucide icons |
| Offline | IndexedDB via Dexie, `vite-plugin-pwa` (Workbox service worker), web app manifest |
| Backend | Node.js, Express 5, Zod validation, Helmet, CORS, rate limiting, compression |
| Database | MongoDB with Mongoose (or an in-memory store for local dev) |
| Testing | `node:test` + Supertest (API), Vitest + fake-indexeddb (two-device sync), Puppeteer two-phone browser test in CI |

## Getting started

**Requirements:** Node.js 20+.

```bash
git clone https://github.com/abhigupta639415/SplitKaro.git
cd SplitKaro
npm install        # installs client + server (npm workspaces)
npm run dev        # API on :5000, React app on :5173
```

Open http://localhost:5173. With no database configured, the API uses an in-memory store, which is fine for trying things out. To keep data, add MongoDB:

```bash
cp server/.env.example server/.env
# then set MONGODB_URI, e.g. a free MongoDB Atlas cluster:
# MONGODB_URI=mongodb+srv://user:pass@cluster0.xxxxx.mongodb.net/splitkaro
```

To try sync between two "phones", open the app in a normal window and in an incognito window. Share the group from one and join with the code in the other. Use DevTools → Network → **Offline** to test offline mode.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Run API and React dev server together |
| `npm test` | Run all tests (shared logic, API, two-device sync) |
| `npm run test:e2e` | Browser test with two phones in headless Chrome (run `npm run build` first; set `CHROME_PATH` if Chrome isn't at `/usr/bin/google-chrome`) |
| `npm run build` | Build the PWA into `client/dist` |
| `npm start` | Start the API; it also serves `client/dist` if built |

## Deploying

The Express server serves the built React app, so **one web service runs the whole thing**.

**Render (free tier):** this repo includes [`render.yaml`](render.yaml). On Render, choose **New → Blueprint**, pick this repo and set `MONGODB_URI` when asked.

Or set it up by hand on any Node host:

```bash
npm install && npm run build   # build command
npm start                      # start command
```

Environment variables: `MONGODB_URI` (required in production), `PORT`, `TRUST_PROXY=1` behind a proxy. If you host the React app separately (for example on Vercel), build it with `VITE_API_URL=https://your-api.example.com` and set `CORS_ORIGINS` on the API.

> Service workers need HTTPS. Render, Railway and Vercel all provide it.

## API

All endpoints take and return JSON.

| Method | Path | Body | Returns |
| --- | --- | --- | --- |
| `GET` | `/api/health` | | `{ ok, store, db }` |
| `POST` | `/api/groups/share` | `{ group, expenses[], settlements[] }` | `{ code, since }`: uploads a local group and gives it a share code |
| `POST` | `/api/groups/join` | `{ code }` | `{ group, expenses[], settlements[], since }` |
| `POST` | `/api/sync` | `{ groups: [{ id, code, since }], changes: { groups[], expenses[], settlements[] } }` | `{ groups: { [id]: { status, since } }, changes, rejected[] }` |

A share code works like a password for its group: every sync request must include the group's code. `/api/groups/join` is rate-limited to 30 tries per 15 minutes per IP to stop guessing (31⁶ ≈ 887 million possible codes).

## Project structure

```
SplitKaro/
├── shared/                 # Pure JS used by both client and server
│   ├── money.js            # paise parsing/formatting, largest-remainder allocation
│   ├── splits.js           # equal / exact / percent / shares
│   ├── balances.js         # net balances + debt simplification
│   └── merge.js            # conflict resolution for sync
├── server/
│   ├── src/
│   │   ├── app.js          # Express app, security middleware, static PWA hosting
│   │   ├── sync.js         # share / join / two-way sync service
│   │   ├── validation.js   # Zod schemas
│   │   └── store/          # MongoDB store + in-memory store (same interface)
│   └── test/               # API tests
└── client/
    └── src/
        ├── lib/
        │   ├── db.js       # IndexedDB schema (Dexie)
        │   ├── data.js     # local writes (offline)
        │   └── sync.js     # sync engine + two-device tests
        ├── pages/          # Home, New group, Join, Group (tabs), Expense form, Settle up
        └── components/
```

## Ideas for what's next

- Live updates with Server-Sent Events, instead of syncing every 30 seconds
- "Pay via UPI" deep links on settle-up suggestions
- Receipt photos stored offline and uploaded on sync
- Accounts (optional), to see all your groups on a new phone
- Recurring expenses for monthly rent and bills

## License

MIT © Abhishek Gupta
