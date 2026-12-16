// G2 evidence capture: overlays, pause/resume, mute persistence, focus-loss
// pause, victory + instant retry, defeat — all in the real built game.
// Debug hook is used only to set HP for KO paths and to read state.
// Usage: node scripts/capture-g2.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g2');
fs.mkdirSync(outDir, { recursive: true });
const log = { base, steps: [], console: [], pageErrors: [] };

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => { if (m.type() === 'error') log.console.push(m.text()); });
page.on('pageerror', (e) => log.pageErrors.push(String(e)));

const probe = () => page.evaluate(() => {
  const scene = window.__duel.scene;
  const s = scene.sim;
  let stored = null;
  try { stored = window.localStorage.getItem('huarong-duel-records-v1'); } catch { stored = '(unavailable)'; }
  return {
    mode: scene.mode, tick: s.tick, outcome: s.outcome,
    guanHp: s.guan.hp, luHp: s.lu.hp, guanX: Math.round(s.guan.x), luX: Math.round(s.lu.x),
    guanZ: Math.round(s.guan.z), guanY: Math.round(s.guan.y), guanMove: s.guan.moveId,
    center: scene.centerText.text, stored,
  };
});
const snap = async (name) => {
  await page.screenshot({ path: path.join(outDir, name) });
  const st = await probe();
  log.steps.push({ shot: name, ...st });
  console.log(name, JSON.stringify(st));
  return st;
};
const until = async (fn, what, timeout = 12000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(fn)) return;
    await page.waitForTimeout(80);
  }
  throw new Error(`until(${what}) timed out: ${JSON.stringify(await probe())}`);
};

await page.goto(`${base}/?seed=3`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1200);
await snap('01-ready.png');

// Start fighting, then pause with P.
await page.keyboard.press('Enter');
await page.waitForTimeout(500);
await page.keyboard.down('d'); // hold movement, then steal focus -> must pause + clear keys
await page.waitForTimeout(300);
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
await page.waitForTimeout(300);
const afterBlur = await snap('02-focus-loss-paused.png');
log.focusLossPaused = afterBlur.mode === 'paused';
const tickAtBlur = afterBlur.tick;
await page.waitForTimeout(700);
const stillPaused = await probe();
log.simFrozenWhilePaused = stillPaused.tick === tickAtBlur;
await page.keyboard.up('d');

// Explicit resume with P, fight a moment, pause with Esc, resume with Enter.
await page.keyboard.press('p');
await page.waitForTimeout(400);
log.resumedWithP = (await probe()).mode === 'fighting';
await page.keyboard.press('Escape');
await page.waitForTimeout(250);
await snap('03-pause-overlay.png');
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
log.resumedWithEnter = (await probe()).mode === 'fighting';

// Mute toggle persists to localStorage.
await page.keyboard.press('m');
await page.waitForTimeout(200);
log.mutePersisted = ((await probe()).stored ?? '').includes('"muted":true');
await snap('04-muted.png');
await page.keyboard.press('m');
await page.waitForTimeout(150);

// Victory: stage Lü Bu at 3 HP, freeze AI decisions, walk in and slash.
// Also clear any in-flight boss move and reposition (disclosed staging) so
// a swing decided before the freeze cannot interrupt the staged slash.
await page.evaluate(() => {
  const d = window.__duel; const s = d.scene.sim;
  s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
  s.lu.state = 'free'; s.lu.moveId = null; s.lu.x = 720; s.lu.z = 75; s.lu.facing = -1;
  s.guan.x = 470; s.guan.z = 75; s.guan.hp = 120; s.guan.state = 'free'; s.guan.moveId = null;
  d.setLuHp(3);
});
await page.keyboard.down('d');
await until(() => Math.abs(window.__duel.scene.sim.lu.x - window.__duel.scene.sim.guan.x) <= 150, 'victory slash range');
await page.keyboard.up('d');
await page.keyboard.press('j');
await until(() => window.__duel.scene.sim.outcome === 'guanWin', 'victory');
await page.waitForTimeout(400);
const victory = await snap('05-victory.png');
log.victoryShown = victory.center === 'Victory';
log.fastestWinStored = ((victory.stored ?? '')).includes('fastestWinMs');

// Enter to retry "immediately": full HP, start positions, outcome reset.
// Probe within the first ticks (Lü Bu starts approaching at once by design).
await page.keyboard.press('Enter');
await until(() => window.__duel.scene.sim.tick >= 2, 'retry ticking');
const retryProbe = await probe();
log.retryProbe = retryProbe;
log.retryReset = retryProbe.mode === 'fighting' && retryProbe.guanHp === 120 && retryProbe.luHp === 300 && retryProbe.guanX === 505 && retryProbe.luX >= 755 && retryProbe.tick <= 12;
await snap('06-retry.png');

// Defeat: stage Guan Yu at 5 HP in front of Lü Bu, let a forced swing land.
await page.evaluate(() => {
  const d = window.__duel; const s = d.scene.sim;
  s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
  d.setGuanHp(5);
  s.guan.x = 700; s.guan.z = 75; s.lu.x = 870; s.lu.z = 75; s.lu.facing = -1;
  d.forceLu('swing');
});
await until(() => window.__duel.scene.sim.outcome === 'luWin', 'defeat', 15000);
await page.waitForTimeout(400);
const defeat = await snap('07-defeat.png');
log.defeatShown = defeat.center === 'Defeat';

// Retry once more from defeat (repeated retries, §6).
await page.keyboard.press('Enter');
await until(() => window.__duel.scene.sim.tick >= 2, 'second retry ticking');
const retry2Probe = await probe();
log.secondRetryProbe = retry2Probe;
log.secondRetryReset = retry2Probe.mode === 'fighting' && retry2Probe.guanHp === 120 && retry2Probe.luHp === 300 && retry2Probe.guanX === 505;
await snap('08-retry-again.png');

// Arrow keys + depth movement (AI decisions frozen again for determinism).
await page.evaluate(() => {
  const s = window.__duel.scene.sim;
  s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
});
const beforeArrows = await probe();
await page.keyboard.down('ArrowRight');
await page.waitForTimeout(450);
await page.keyboard.up('ArrowRight');
await page.keyboard.down('ArrowDown');
await page.waitForTimeout(450);
await page.keyboard.up('ArrowDown');
const afterArrows = await probe();
log.arrowKeysMove = afterArrows.guanX > beforeArrows.guanX + 20 && afterArrows.guanZ > beforeArrows.guanZ + 10;

// Paused-R restart while D is physically held: the held direction must not
// move Guan Yu until it is released and pressed again (reviewer retest).
await page.keyboard.press('p');
await page.waitForTimeout(250);
await page.keyboard.down('d');
await page.keyboard.press('r');
await until(() => window.__duel.scene.sim.tick >= 30, 'paused-R restart ticking');
const heldProbe = await probe();
log.heldDirectionSuppressedAfterPausedR = heldProbe.guanX === 505 && heldProbe.mode === 'fighting';
log.heldProbe = heldProbe;
await page.keyboard.up('d');
await page.keyboard.down('d');
await page.waitForTimeout(350);
await page.keyboard.up('d');
log.movesAfterReleaseAndRepress = (await probe()).guanX > 520;

// Held J across a retry + fresh K must be a plain jump, not Dragon Burst.
await page.keyboard.press('p');
await page.waitForTimeout(250);
await page.keyboard.down('j');
await page.keyboard.press('r');
await page.waitForTimeout(200);
await page.keyboard.press('k'); // fresh K while J still physically held
await page.waitForTimeout(220);
const jumpProbe = await probe();
log.heldJFreshKIsJumpNotBurst = jumpProbe.guanMove !== 'burst' && jumpProbe.guanY > 0;
log.jumpProbe = jumpProbe;
await page.keyboard.up('j');
await snap('09-held-input-guards.png');

// Boss-bar threshold markers: at exactly 180 HP (60%) and 90 HP (30%) the
// red fill's left edge must coincide with a white marker (right-anchored bar).
await page.evaluate(() => window.__duel.setLuHp(180));
await page.waitForTimeout(250);
await snap('10-bar-at-180hp.png');
await page.evaluate(() => window.__duel.setLuHp(90));
await page.waitForTimeout(250);
await snap('11-bar-at-90hp.png');
log.barMarkerShots = '10-bar-at-180hp.png / 11-bar-at-90hp.png: marker x = 834 + 430*(1-t); fill left edge at 180 HP = 834+430*0.4=1006, at 90 HP = 834+430*0.7=1135';

fs.writeFileSync(path.join(outDir, 'g2-capture-log.json'), JSON.stringify(log, null, 1));
console.log(JSON.stringify({ focusLossPaused: log.focusLossPaused, simFrozenWhilePaused: log.simFrozenWhilePaused, resumedWithP: log.resumedWithP, resumedWithEnter: log.resumedWithEnter, mutePersisted: log.mutePersisted, victoryShown: log.victoryShown, fastestWinStored: log.fastestWinStored, retryReset: log.retryReset, defeatShown: log.defeatShown, secondRetryReset: log.secondRetryReset, arrowKeysMove: log.arrowKeysMove, heldDirectionSuppressedAfterPausedR: log.heldDirectionSuppressedAfterPausedR, movesAfterReleaseAndRepress: log.movesAfterReleaseAndRepress, heldJFreshKIsJumpNotBurst: log.heldJFreshKIsJumpNotBurst, consoleErrors: log.console.length, pageErrors: log.pageErrors.length }));
await browser.close();
