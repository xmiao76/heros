// G3 evidence capture: phase thresholds in the HUD, the full grab sequence
// at exact ticks (debug manual stepper), the Spinning Breakaway, and an
// attempted fully-organic rush (no forcing) as a bonus check.
// Usage: node scripts/capture-g3.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g3');
fs.mkdirSync(outDir, { recursive: true });
const log = { base, steps: [], pageErrors: [] };

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => log.pageErrors.push(String(e)));
const probe = () => page.evaluate(() => {
  const s = window.__duel.scene.sim;
  return { tick: s.tick, phase: s.phase, luHp: s.lu.hp, guanHp: s.guan.hp, guanState: s.guan.state, luMove: s.lu.moveId, outcome: s.outcome };
});
const snap = async (name) => {
  await page.screenshot({ path: path.join(outDir, name) });
  const st = await probe();
  log.steps.push({ shot: name, ...st });
  console.log(name, JSON.stringify(st));
  return st;
};
const until = async (fn, what, timeout = 14000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(fn)) return true;
    await page.waitForTimeout(80);
  }
  throw new Error(`until(${what}) timed out: ${JSON.stringify(await probe())}`);
};

await page.goto(`${base}/?seed=11`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1200);
await page.keyboard.press('Enter');
await page.waitForTimeout(300);

// --- Phase thresholds: 206/340 -> one slash crosses 60% (204) ---
await page.evaluate(() => {
  const d = window.__duel; const s = d.scene.sim;
  s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
  s.lu.state = 'free'; s.lu.moveId = null; s.lu.x = 720; s.lu.z = 75; s.lu.facing = -1;
  s.guan.x = 560; s.guan.z = 75; s.guan.state = 'free'; s.guan.moveId = null; s.guan.facing = 1;
  d.setLuHp(206);
});
await snap('01-phase1-206hp.png');
await page.keyboard.press('j');
await until(() => window.__duel.scene.sim.phase === 2, 'phase 2');
await page.waitForTimeout(500);
await snap('02-phase2-crossed-60pct.png');

await page.evaluate(() => {
  const d = window.__duel; const s = d.scene.sim;
  s.lu.state = 'free'; s.lu.moveId = null; s.lu.wakeProtect = 0; s.lu.x = s.guan.x + 140; s.lu.z = s.guan.z;
  d.setLuHp(104);
});
await page.keyboard.press('j');
await until(() => window.__duel.scene.sim.phase === 3, 'phase 3');
await page.waitForTimeout(500);
await snap('03-phase3-crossed-30pct.png');

// --- Grab sequence at exact ticks (manual stepper) ---
await page.evaluate(() => {
  const d = window.__duel;
  d.scene.restart();
  const s = d.scene.sim;
  d.setManual(true);
  s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
  d.setLuHp(200); // phase 2 territory, where grab unlocks
  s.guan.x = 560; s.guan.z = 75; s.guan.facing = 1; s.guan.state = 'free'; s.guan.moveId = null;
  s.lu.x = 625; s.lu.z = 75; s.lu.facing = -1; s.lu.state = 'free'; s.lu.moveId = null;
  d.forceLu('grab');
});
const grabShots = { windup: false, hold: false, thrown: false, landed: false };
const grabTrace = [];
for (let i = 0; i < 160; i++) {
  const st = await page.evaluate(() => window.__duel.step({}));
  grabTrace.push({ tick: st.tick, guanState: st.guan.state, guanHp: st.guan.hp, luMove: st.lu.move, events: st.events });
  const shot = async (key, file) => {
    if (grabShots[key]) return;
    grabShots[key] = true;
    await page.waitForTimeout(50);
    await page.screenshot({ path: path.join(outDir, file), clip: { x: 350, y: 120, width: 640, height: 520 } });
    log.steps.push({ shot: file, tick: st.tick, guanState: st.guan.state, guanHp: st.guan.hp, luMove: st.lu.move });
    console.log(file, st.tick, st.guan.state, st.guan.hp, st.lu.move);
  };
  if (st.lu.move === 'grab' && st.lu.moveT >= 8) await shot('windup', '04-grab-windup.png');
  if (st.guan.state === 'grabbed') await shot('hold', '05-grab-hold.png');
  if (st.guan.state === 'thrown') await shot('thrown', '06-thrown.png');
  if (st.guan.state === 'down') { await shot('landed', '07-throw-landed.png'); break; }
}
log.grabShots = grabShots;
log.grabTraceFile = 'grab-trace.json';
fs.writeFileSync(path.join(outDir, 'grab-trace.json'), JSON.stringify(grabTrace));

// --- Spinning Breakaway (forced, phase 3 HP) at exact ticks ---
await page.evaluate(() => {
  const d = window.__duel;
  const s = d.scene.sim;
  d.setLuHp(90);
  s.guan.state = 'free'; s.guan.x = 560; s.guan.z = 75; s.guan.y = 0;
  s.lu.state = 'free'; s.lu.moveId = null; s.lu.x = 700; s.lu.z = 75;
  d.forceLu('spin');
});
let spinWindup = false; let spinActive = false;
for (let i = 0; i < 80; i++) {
  const st = await page.evaluate(() => window.__duel.step({}));
  if (!spinWindup && st.lu.move === 'spin' && st.lu.moveT >= 10) {
    spinWindup = true;
    await page.waitForTimeout(50);
    await page.screenshot({ path: path.join(outDir, '08-spin-windup.png'), clip: { x: 350, y: 120, width: 640, height: 520 } });
    log.steps.push({ shot: '08-spin-windup.png', tick: st.tick, luMove: st.lu.move, luMoveT: st.lu.moveT });
  }
  if (!spinActive && st.lu.move === 'spin' && st.lu.moveT >= 24) {
    spinActive = true;
    await page.waitForTimeout(50);
    await page.screenshot({ path: path.join(outDir, '09-spin-active.png'), clip: { x: 350, y: 120, width: 640, height: 520 } });
    log.steps.push({ shot: '09-spin-active.png', tick: st.tick, luMove: st.lu.move, luMoveT: st.lu.moveT });
    break;
  }
}
await page.evaluate(() => window.__duel.setManual(false));

// --- Bonus: fully organic rush (no forcing, AI live, Guan holds position) ---
await page.evaluate(() => {
  const d = window.__duel;
  d.scene.restart();
  const s = d.scene.sim;
  s.guan.x = 250; s.lu.x = 1000;
});
const organic = await until(
  () => window.__duel.scene.sim.lu.moveId === 'rushWarn' || window.__duel.scene.sim.lu.moveId === 'rush',
  'organic rush', 30000,
).then(() => true).catch(() => false);
log.organicRushObserved = organic;
if (organic) await snap('10-organic-rush.png');

fs.writeFileSync(path.join(outDir, 'g3-capture-log.json'), JSON.stringify(log, null, 1));
console.log(JSON.stringify({ grabShots, spinWindup, spinActive, organicRushObserved: organic, pageErrors: log.pageErrors.length }));
await browser.close();
