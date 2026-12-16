// G1 evidence capture: drives the real game in Chromium with real keyboard
// input for Guan Yu and records the §5 exchange in both directions.
// Staging (disclosed): via the ?seed debug hook, Lü Bu's *decision* cooldowns
// are frozen so he only approaches on foot until his rush is forced — his
// movement, hurt reaction and the rush itself are the shipped sim/AI code,
// and all Guan Yu actions are physical keyboard input.
// Usage: node scripts/capture-g1.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');

const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g1');
fs.mkdirSync(outDir, { recursive: true });
const log = { base, staging: 'AI decision cooldowns frozen via debug hook; rush forced via debug hook; Guan Yu = real keyboard', steps: [], console: [], pageErrors: [] };
const state = (page) => page.evaluate(() => {
  const s = window.__duel.scene.sim;
  return {
    tick: s.tick,
    guan: { x: Math.round(s.guan.x), z: Math.round(s.guan.z), hp: s.guan.hp, state: s.guan.state, move: s.guan.moveId, facing: s.guan.facing },
    lu: { x: Math.round(s.lu.x), z: Math.round(s.lu.z), hp: s.lu.hp, state: s.lu.state, move: s.lu.moveId, facing: s.lu.facing },
    outcome: s.outcome,
  };
});
const snap = async (page, name) => {
  await page.screenshot({ path: path.join(outDir, name) });
  const st = await state(page);
  log.steps.push({ shot: name, ...st });
  console.log(name, JSON.stringify(st));
  return st;
};
const until = async (page, fn, what, timeout = 14000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(fn)) return;
    await page.waitForTimeout(80);
  }
  throw new Error(`until(${what}) timed out; state=${JSON.stringify(await state(page))}`);
};

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') log.console.push(m.text()); });
page.on('pageerror', (e) => log.pageErrors.push(String(e)));
await page.goto(`${base}/?seed=7`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1500);
await snap(page, '01-ready.png');

await page.keyboard.press('Enter');
await page.waitForTimeout(200);
// Dense action-state/frame trace inside the page: sampled every ~50 ms
// (every 3 sim ticks) with each sprite's *displayed* atlas frame, so
// transitions can be audited without relying on screenshot timing.
await page.evaluate(() => {
  window.__trace = [];
  window.__traceTimer = window.setInterval(() => {
    const scene = window.__duel.scene;
    const s = scene.sim;
    window.__trace.push({
      tick: s.tick,
      guan: { x: Math.round(s.guan.x), z: Math.round(s.guan.z), hp: s.guan.hp, state: s.guan.state, move: s.guan.moveId, moveT: s.guan.moveT, facing: s.guan.facing, frame: scene.guanSprite.frame.name, flip: scene.guanSprite.flipX },
      lu: { x: Math.round(s.lu.x), z: Math.round(s.lu.z), hp: s.lu.hp, state: s.lu.state, move: s.lu.moveId, moveT: s.lu.moveT, facing: s.lu.facing, frame: scene.luSprite.frame.name, flip: scene.luSprite.flipX },
    });
  }, 50);
});
await page.evaluate(() => {
  const ai = window.__duel.scene.sim.ai;
  ai.cooldown = 1e9; ai.guardCooldown = 1e9; ai.spinCooldown = 1e9;
});
// Approach on foot; capture a walk stride.
await page.keyboard.down('d');
await page.waitForTimeout(800);
await snap(page, '02-guan-walk-approach.png');
await until(page, () => Math.abs(window.__duel.scene.sim.lu.x - window.__duel.scene.sim.guan.x) <= 150, 'slash range');
await page.keyboard.up('d');
const luHpBefore = (await state(page)).lu.hp;
// Strike; capture the contact moment (active window ~200ms after J).
await page.keyboard.press('j');
await page.waitForTimeout(200);
await snap(page, 'strip-slash-contact.png');
const afterStrike = await snap(page, '03-after-strike.png');
log.slashLanded = afterStrike.lu.hp < luHpBefore;

// Lü Bu reacts, then rushes: force the rush and sidestep in depth.
await until(page, () => window.__duel.scene.sim.lu.state === 'free', 'lu free after reaction');
const guanHpBeforeRush = (await state(page)).guan.hp;
await page.evaluate(() => window.__duel.forceLu('rushWarn'));
await page.keyboard.down('s'); // sidestep starts the instant the warning begins
await page.waitForTimeout(180);
await snap(page, '04-lu-rush-warning.png'); // S held during the (slow) screenshot
await snap(page, '05-rush-sidestep.png');
await page.keyboard.up('s');
const afterRush = await snap(page, '06-rush-passed.png');
log.rushEvaded = afterRush.guan.hp === guanHpBeforeRush;

// Other direction: reposition via the debug hook (disclosed staging — the
// approach and strike below are again real keyboard input), then close in.
await page.evaluate(() => {
  const s = window.__duel.scene.sim;
  s.guan.x = 1000; s.guan.z = 75; s.guan.state = 'free'; s.guan.moveId = null;
  s.lu.x = 700; s.lu.z = 75; s.lu.state = 'free'; s.lu.moveId = null;
});
log.steps.push({ shot: '(repositioned via debug hook for left-facing exchange)', ...(await state(page)) });
await page.keyboard.down('a');
await until(page, () => Math.abs(window.__duel.scene.sim.lu.x - window.__duel.scene.sim.guan.x) <= 150, 'left slash range');
await page.keyboard.up('a');
const luHpBefore2 = (await state(page)).lu.hp;
await page.keyboard.press('a'); // ensure facing left
await page.keyboard.press('j');
await page.waitForTimeout(200);
const leftSlash = await snap(page, '07-slash-facing-left.png');
await page.waitForTimeout(450);
const endState = await snap(page, '08-exchange-end.png');
log.leftSlashFacing = leftSlash.guan.facing;
log.leftSlashLanded = endState.lu.hp < luHpBefore2;

// Mirrored exchange: Guan Yu is now on Lü Bu's right. Force the rush again —
// it must lock and travel RIGHTWARD — sidestep in depth, and follow Lü Bu
// through rush recovery back to free.
await until(page, () => window.__duel.scene.sim.lu.state === 'free' && window.__duel.scene.sim.guan.state === 'free', 'both free before mirrored rush');
const guanHpBeforeMirror = (await state(page)).guan.hp;
const mirror = await page.evaluate(() => {
  const s = window.__duel.scene.sim;
  const before = { guanX: Math.round(s.guan.x), luX: Math.round(s.lu.x) };
  window.__duel.forceLu('rushWarn');
  return { ...before, lockedVx: Number(s.lu.lockedVx.toFixed(3)), lockedFacing: s.lu.lockedFacing };
});
log.mirrorSetup = mirror;
await page.keyboard.down('s'); // sidestep the instant the warning begins
await page.waitForTimeout(180);
await snap(page, '09-mirror-rush-warning.png');
await snap(page, '10-mirror-rush-sidestep.png');
await page.keyboard.up('s');
await until(page, () => {
  const s = window.__duel.scene.sim;
  return s.lu.state === 'free' && s.tick > 0; // rush + recovery fully finished
}, 'mirrored rush through recovery');
await page.waitForTimeout(300);
const mirrorEnd = await snap(page, '11-mirror-rush-recovered.png');
log.mirrorRushEvaded = mirrorEnd.guan.hp === guanHpBeforeMirror;
log.mirrorRushTravelledRight = mirrorEnd.lu.x > mirror.luX;

const trace = await page.evaluate(() => {
  window.clearInterval(window.__traceTimer);
  return window.__trace;
});
fs.writeFileSync(path.join(outDir, 'g1-trace.json'), JSON.stringify(trace));
log.traceSamples = trace.length;
log.traceFile = 'g1-trace.json (50 ms samples: sim state + displayed atlas frame per fighter)';

await context.close(); // flushes the exchange video (.webm in outDir)
log.video = fs.readdirSync(outDir).filter((f) => f.endsWith('.webm'));
fs.writeFileSync(path.join(outDir, 'g1-capture-log.json'), JSON.stringify(log, null, 1));
console.log(JSON.stringify({ slashLanded: log.slashLanded, rushEvaded: log.rushEvaded, leftSlashFacing: log.leftSlashFacing, leftSlashLanded: log.leftSlashLanded, mirrorRushEvaded: log.mirrorRushEvaded, mirrorRushTravelledRight: log.mirrorRushTravelledRight, traceSamples: log.traceSamples, consoleErrors: log.console.length, pageErrors: log.pageErrors.length, video: log.video }));
await browser.close();
