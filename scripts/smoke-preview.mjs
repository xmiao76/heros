// G6 remote smoke test against the IMMUTABLE preview deployment URL:
// load (zero errors, same-origin assets only), start the duel, play an
// exchange (approach + landed slash), staged victory, and instant retry.
// Usage: node scripts/smoke-preview.mjs https://<hash>.heros-muse.pages.dev
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2];
if (!base) { console.error('usage: node scripts/smoke-preview.mjs <immutable-url>'); process.exit(2); }
const outDir = path.resolve('docs/screenshots/g6');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
const requests = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('request', (r) => requests.push(r.url()));

const probe = () => page.evaluate(() => {
  const d = window.__duel;
  if (!d) return { mode: 'loading', tick: -1, outcome: '', guanHp: -1, luHp: -1, guanX: 0, luX: 0, center: '' };
  const s = d.scene.sim;
  return { mode: d.scene.mode, tick: s.tick, outcome: s.outcome, guanHp: s.guan.hp, luHp: s.lu.hp, guanX: Math.round(s.guan.x), luX: Math.round(s.lu.x), center: d.scene.centerText.text };
});
const until = async (fn, what, timeout = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (fn(await probe())) return;
    await page.waitForTimeout(150);
  }
  throw new Error(`until(${what}) timed out: ${JSON.stringify(await probe())}`);
};

const log = { base, steps: [] };
const step = async (name) => {
  const p = await probe();
  log.steps.push({ name, ...p });
  console.log(name, JSON.stringify(p));
  return p;
};

await page.goto(`${base}/?seed=7`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await until((p) => p.mode === 'ready', 'ready');
await step('ready');
await page.screenshot({ path: path.join(outDir, 'preview-01-ready.png') });

await page.keyboard.press('Enter');
await until((p) => p.mode === 'fighting', 'fighting');
await page.evaluate(() => {
  const ai = window.__duel.scene.sim.ai;
  ai.cooldown = 1e9; ai.guardCooldown = 1e9; ai.spinCooldown = 1e9;
});
await page.keyboard.down('d');
await until((p) => Math.abs(p.luX - p.guanX) <= 150, 'slash range');
await page.keyboard.up('d');
await page.keyboard.down('j');
await page.waitForTimeout(80);
await page.keyboard.up('j');
await until((p) => p.luHp < 340, 'slash landed');
await step('exchange-landed');
await page.screenshot({ path: path.join(outDir, 'preview-02-exchange.png') });

await page.evaluate(() => window.__duel.setLuHp(3));
await page.keyboard.down('j');
await page.waitForTimeout(80);
await page.keyboard.up('j');
await until((p) => p.outcome === 'guanWin', 'victory');
await step('victory');
await page.screenshot({ path: path.join(outDir, 'preview-03-victory.png') });

await page.keyboard.press('Enter');
await until((p) => p.mode === 'fighting' && p.tick <= 90, 'retry ticking');
const retry = await step('retry');

log.exchangeLanded = log.steps.find((s) => s.name === 'exchange-landed')?.luHp < 340;
log.retryReset = retry.guanHp === 120 && retry.luHp === 340;
log.errors = errors;
log.externalRequests = requests.filter((u) => !u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:'));
log.requestCount = requests.length;
fs.writeFileSync(path.join(outDir, 'smoke-log.json'), JSON.stringify(log, null, 1));
console.log(JSON.stringify({ exchangeLanded: log.exchangeLanded, retryReset: log.retryReset, errors: errors.length, externalRequests: log.externalRequests, requestCount: requests.length }));
await browser.close();
