// End-to-end test: two "phones" (separate browser profiles) use the real built app.
//
//   npm run build && npm run test:e2e
//
// Needs Chrome or Chromium. Set CHROME_PATH if it isn't at /usr/bin/google-chrome.
// Set SCREENSHOTS=some/folder to save screenshots of each step.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.E2E_PORT) || 5099;
const BASE = `http://localhost:${PORT}`;
const SHOTS = process.env.SCREENSHOTS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(path.join(root, 'client/dist/index.html'))) {
  console.error('Build the app first: npm run build');
  process.exit(1);
}

// In-memory store, so the test needs no database.
const server = spawn('node', ['server/src/index.js'], {
  cwd: root,
  env: { ...process.env, PORT: String(PORT), MONGODB_URI: '' },
  stdio: 'ignore',
});
for (let i = 0; i < 50; i++) {
  try {
    if ((await fetch(`${BASE}/api/health`)).ok) break;
  } catch {
    /* not up yet */
  }
  await sleep(100);
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

const errors = [];
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error(`✗ ${msg}`);
  passed++;
  console.log(`  ✓ ${msg}`);
}
async function phone(name) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  return page;
}
async function shot(page, name) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}
const click = (page, sel) => page.locator(sel).click();
const fill = (page, sel, text) => page.locator(sel).fill(text);
const bodyText = (page) => page.evaluate(() => document.body.innerText);
const tab = async (page, name, waitFor) => {
  await click(page, `::-p-aria([name="${name}"][role="radio"])`);
  if (waitFor) await page.waitForFunction((t) => document.body.innerText.includes(t), {}, waitFor);
};

async function checkDateLimit(page, formName) {
  const setDate = (value) => page.$eval('#date', (input, nextDate) => {
    // Use the native setter so React observes the input change.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, nextDate);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
  await setDate('9999-12-31');
  await click(page, 'form button[type=submit]');
  const error = 'Choose a date no more than one year from today';
  await page.waitForFunction((message) =>
    !document.querySelector('#date') ||
    [...document.querySelectorAll('[role="alert"]')].some((el) => el.textContent.includes(message)),
  {}, error);
  check((await bodyText(page)).includes(error), `${formName} rejects a date too far in the future`);
  const maxDate = await page.$eval('#date', (input) => input.max);
  const days = await page.evaluate((max) => {
    const today = new Date().toLocaleDateString('en-CA');
    return (Date.parse(max) - Date.parse(today)) / 86400000;
  }, maxDate);
  check(days === 365 || days === 366, `${formName} advertises a one-year limit`);
  await setDate(maxDate);
}

async function addExpense(page, { desc, amount, paidBy, exclude = [], exact }) {
  await click(page, '::-p-text(Add expense)');
  await page.waitForSelector('#desc');
  await fill(page, '#desc', desc);
  await fill(page, '#amount', String(amount));
  if (paidBy) await click(page, `::-p-aria([name="${paidBy}"][role="button"])`);
  if (exact) {
    await click(page, '::-p-aria([name="Exact"][role="radio"])');
    for (const [who, v] of Object.entries(exact)) await fill(page, `::-p-aria(Amount for ${who})`, String(v));
  }
  for (const who of exclude) await click(page, `::-p-aria(Include ${who})`);
  await click(page, 'form button[type=submit]');
  await page.waitForFunction(() => !location.pathname.includes('/expense/'));
}

try {
  console.log('Phone 1: Asha creates a group and adds expenses');
  const asha = await phone('asha');
  await asha.goto(BASE, { waitUntil: 'networkidle0' });
  check((await bodyText(asha)).includes('Keep the hisaab'), 'welcome screen');
  await click(asha, '::-p-text(Make your first group)');
  await fill(asha, '::-p-aria(Group name)', 'Goa Trip');
  await fill(asha, '::-p-aria(Your name)', 'Asha');
  await fill(asha, '::-p-aria(Friend 1)', 'Bunty');
  await fill(asha, '::-p-aria(Friend 2)', 'Chintu');
  await click(asha, '::-p-text(Add another friend)');
  await fill(asha, '::-p-aria(Friend 3)', 'Dolly');
  await click(asha, '::-p-text(Create group)');
  await asha.waitForFunction(() => location.pathname.startsWith('/g/'));

  await addExpense(asha, { desc: 'Shack dinner', amount: 3600 });
  await addExpense(asha, { desc: 'Scooter rental', amount: 1200, paidBy: 'Bunty', exclude: ['Chintu', 'Dolly'] });
  await addExpense(asha, { desc: 'Hotel stay', amount: 8000, exact: { Asha: 2000, Bunty: 2000, Chintu: 2000, Dolly: 2000 } });
  await click(asha, '::-p-text(Add expense)');
  await fill(asha, '#desc', 'Uber to Baga');
  await fill(asha, '#amount', '450');
  const travel = await asha.$eval('::-p-aria([name="Travel"][role="button"])', (el) => el.getAttribute('aria-pressed'));
  check(travel === 'true', '"Uber to Baga" is auto-categorised as Travel');
  await checkDateLimit(asha, 'Expense form');
  await click(asha, 'form button[type=submit]');
  await asha.waitForFunction(() => !location.pathname.includes('/expense/'));
  // Asha paid 3600 + 8000 + 450 = 12050; her share is 900 + 600 + 2000 + 112.50 = 3612.50
  check((await bodyText(asha)).includes('₹8,437.50'), 'Asha gets back ₹8,437.50');
  await shot(asha, '1-expenses');

  await tab(asha, 'Balances', 'Each person');
  check((await bodyText(asha)).includes('Settle up in 3 payments'), '4 people settle in 3 payments');
  await shot(asha, '2-balances');
  await tab(asha, 'Insights');
  await asha.waitForSelector('svg.recharts-surface');
  check(true, 'insights charts render');

  await tab(asha, 'Settings', 'Share with friends');
  await click(asha, '::-p-text(Share group)');
  await asha.waitForFunction(() => document.body.innerText.includes('Group code'));
  const code = await asha.evaluate(() => {
    const label = [...document.querySelectorAll('p')].find((el) => el.textContent === 'Group code');
    return label.nextElementSibling.textContent;
  });
  check(/^[A-Z2-9]{6}$/.test(code), `group shared with code ${code}`);

  console.log('Phone 2: Bunty joins with the invite link, goes offline, adds an expense');
  const bunty = await phone('bunty');
  await bunty.goto(`${BASE}/join/${code}`, { waitUntil: 'networkidle0' });
  await bunty.waitForFunction(() => document.body.innerText.includes('Which one is you?'));
  await click(bunty, '::-p-aria([name="Bunty"][role="button"])');
  await bunty.waitForFunction(() => document.body.innerText.includes('Overall'));
  check((await bodyText(bunty)).includes('Uber to Baga'), 'Bunty sees Asha’s expenses');

  await bunty.setOfflineMode(true);
  await addExpense(bunty, { desc: 'Cab to airport', amount: 1600 });
  await sleep(300);
  check((await bodyText(bunty)).includes('Offline'), 'Bunty’s app shows it is offline');
  check((await bodyText(bunty)).includes('Cab to airport'), 'offline expense appears immediately');

  await tab(asha, 'Expenses');
  await addExpense(asha, { desc: 'Beach drinks', amount: 900 });
  await sleep(2500); // let Asha's phone push

  await bunty.reload({ waitUntil: 'domcontentloaded' });
  await bunty.waitForFunction(() => document.body.innerText.includes('Cab to airport'), { timeout: 8000 });
  check(true, 'app reloads fully offline with local data (service worker)');

  console.log('Back online: both phones converge');
  await bunty.setOfflineMode(false);
  await bunty.evaluate(() => window.dispatchEvent(new Event('online')));
  await bunty.waitForFunction(() => document.body.innerText.includes('Beach drinks'), { timeout: 10000 });
  check(true, 'Bunty receives Asha’s new expense');
  await asha.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await asha.waitForFunction(() => document.body.innerText.includes('Cab to airport'), { timeout: 10000 });
  check(true, 'Asha receives Bunty’s offline expense');

  const amounts = async (page) => {
    await tab(page, 'Balances', 'Each person');
    const t = await page.evaluate(() => document.querySelector('main').innerText);
    await tab(page, 'Expenses');
    return (t.match(/₹[\d,.]+/g) ?? []).sort().join(' ');
  };
  const a = await amounts(asha);
  check(a === (await amounts(bunty)), `both phones show the same balances (${a})`);

  await tab(bunty, 'Balances', 'Each person');
  await click(bunty, '::-p-text(Mark paid)');
  await bunty.waitForSelector('#amount');
  await checkDateLimit(bunty, 'Payment form');
  await click(bunty, 'form button[type=submit]');
  await bunty.waitForFunction(() => location.search.includes('balances'));
  await sleep(1500);
  await asha.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await asha.waitForFunction(() => /\w+ paid \w+/.test(document.body.innerText), { timeout: 10000 });
  check(true, 'a payment recorded on one phone shows on the other');
  await shot(asha, '3-after-payment');

  check(errors.length === 0, `no page errors${errors.length ? `: ${errors.join('; ')}` : ''}`);
  console.log(`\n${passed} checks passed`);
} catch (e) {
  console.error(`\n${e.message}`);
  if (errors.length) console.error(`Page errors:\n${errors.join('\n')}`);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}
