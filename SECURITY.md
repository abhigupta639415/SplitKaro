# Security policy

## Reporting a problem

Please **don't open a public issue** for security problems. Report them privately through
[GitHub security advisories](https://github.com/abhigupta639415/SplitKaro/security/advisories/new).
You'll get a reply within a week.

Helpful details: what an attacker could do, steps to reproduce, and which version or commit you tested.

## How SplitKaro protects data

- **A group code works like a password.** Every sync request must include the group's 6-character code
  (31⁶ ≈ 887 million possibilities). Joining is rate-limited to 30 attempts per 15 minutes per IP.
- **Group ids are random UUIDs**, and a record can never be moved into a group the device has no code for.
- **Every record is validated** with Zod on the server, and invalid records are rejected one by one.
- **Device clocks can't win conflicts forever**: timestamps more than a minute in the future are clamped.
- **Standard hardening**: Helmet security headers with a Content Security Policy, JSON body size limits,
  and CSV exports that neutralise spreadsheet formulas.

## Known limits

- There are no user accounts. Anyone who has a group's code can read and edit that group, so share codes
  only with the people in it. Deleting a group for everyone makes its code stop working.
- Data on a phone is stored in the browser's IndexedDB without extra encryption, like most web apps.

## Supported versions

Only the latest version on `main` (deployed at https://splitkaro-9asa.onrender.com) gets security fixes.
