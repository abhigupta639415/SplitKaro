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

async function checkDraftGuard(page, { offline = false } = {}) {
  await click(page, '::-p-text(Add expense)');
  await page.waitForSelector('#amount');
  await click(page, '::-p-aria([name="Back"][role="button"])');
  await page.waitForFunction(() => !location.pathname.includes('/expense/'));
  check(true, 'untouched expense form goes Back without a confirmation');

  await click(page, '::-p-text(Add expense)');
  await page.waitForSelector('#amount');
  await fill(page, '#amount', '31.50');
  await fill(page, '#note', 'Draft note');
  await click(page, '::-p-aria([name="Back"][role="button"])');
  const dialog = await page.waitForSelector('[role="dialog"][aria-label="Discard unsaved changes?"]', { timeout: 2500 }).catch(() => null);
  check(Boolean(dialog), `${offline ? 'offline: ' : ''}Back asks before discarding unsaved expense fields`);
  await shot(page, offline ? 'draft-offline' : 'draft-online');
  await click(page, '::-p-aria([name="Keep editing"][role="button"])');
  check(await page.$eval('#amount', (input) => input.value) === '31.50' && await page.$eval('#note', (input) => input.value) === 'Draft note', 'Keep editing preserves the amount and note');

  if (offline) {
    await click(page, '::-p-aria([name="Back"][role="button"])');
    await click(page, '::-p-aria([name="Discard changes"][role="button"])');
    await page.waitForFunction(() => !location.pathname.includes('/expense/'));
    await page.waitForFunction(() => document.body.innerText.includes('Uber to Baga'));
    check(!(await bodyText(page)).includes('Draft note'), 'offline discard leaves without adding an expense');
  } else {
    for (const field of ['#amount', '#note']) {
      await page.focus(field);
      await page.keyboard.down('Control');
      await page.keyboard.press('a');
      await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      check(await page.$eval(field, (input) => input.value) === '', `reverted ${field} to its initial value`);
    }
    await click(page, '::-p-aria([name="Back"][role="button"])');
    await page.waitForFunction(() => !location.pathname.includes('/expense/'));
    check(true, 'reverting all changes lets Back leave without a confirmation');
  }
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

  await checkDraftGuard(asha);
  await addExpense(asha, { desc: 'Shack dinner', amount: 3600 });
  await click(asha, '::-p-text(Shack dinner)');
  await asha.waitForSelector('#desc');
  await fill(asha, '#desc', 'Changed dinner');
  await click(asha, '::-p-aria([name="Back"][role="button"])');
  await click(asha, '::-p-aria([name="Discard changes"][role="button"])');
  await asha.waitForFunction(() => !location.pathname.includes('/expense/'));
  await asha.waitForFunction(() => document.body.innerText.includes('Shack dinner'));
  const afterDiscard = await bodyText(asha);
  check(afterDiscard.includes('Shack dinner') && !afterDiscard.includes('Changed dinner'), 'discarding an edit preserves the saved expense');
  await addExpense(asha, { desc: 'Scooter rental', amount: 1200, paidBy: 'Bunty', exclude: ['Chintu', 'Dolly'] });
  await addExpense(asha, { desc: 'Hotel stay', amount: 8000, exact: { Asha: 2000, Bunty: 2000, Chintu: 2000, Dolly: 2000 } });
  await click(asha, '::-p-text(Add expense)');
  await fill(asha, '#desc', 'Uber to Baga');
  await fill(asha, '#amount', '450');
  const travel = await asha.$eval('::-p-aria([name="Travel"][role="button"])', (el) => el.getAttribute('aria-pressed'));
  check(travel === 'true', '"Uber to Baga" is auto-categorised as Travel');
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
  await checkDraftGuard(bunty, { offline: true });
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
