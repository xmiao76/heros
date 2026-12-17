// G4 full-presentation capture: a live-AI duel segment at normal speed.
// A keyboard bot (the §4 counter-strategy, same logic family as the pacing
// bot but driving real key events) fights for ~45 seconds or until a KO.
// Records: exchange video (.webm), a 50 ms sim/frame trace, screenshots at
// interesting moves, phase transitions, and WebAudio state (running/muted).
// Usage: node scripts/capture-g4.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g4/duel');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
});
const page = await context.newPage();
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

await page.goto(`${base}/?seed=42`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, '01-ready.png') });
await page.keyboard.press('Enter');
await page.waitForTimeout(250);

// Dense trace inside the page (sim state + displayed frame, every 50 ms).
await page.evaluate(() => {
  window.__trace = [];
  window.__traceTimer = window.setInterval(() => {
    const scene = window.__duel.scene;
    const s = scene.sim;
    window.__trace.push({
      tick: s.tick, phase: s.phase,
      guan: { x: Math.round(s.guan.x), z: Math.round(s.guan.z), y: Math.round(s.guan.y), hp: s.guan.hp, state: s.guan.state, move: s.guan.moveId, frame: scene.guanSprite.frame.name },
      lu: { x: Math.round(s.lu.x), z: Math.round(s.lu.z), hp: s.lu.hp, state: s.lu.state, move: s.lu.moveId, frame: scene.luSprite.frame.name },
      events: s.events.map((e) => `${e.type}${e.move ? '/' + e.move : ''}`),
    });
  }, 50);
});

// Keyboard bot: decides from live sim state every ~90 ms, presses real keys.
const held = new Set();
const setKeys = async (want) => {
  for (const k of ['a', 'd', 'w', 's']) {
    if (want.includes(k) && !held.has(k)) { await page.keyboard.down(k); held.add(k); }
    if (!want.includes(k) && held.has(k)) { await page.keyboard.up(k); held.delete(k); }
  }
};
let lastJ = -99;
let phaseShot = { 2: false, 3: false };
let moveShots = {};
const t0 = Date.now();
let outcome = 'fighting';
while (Date.now() - t0 < 50000) {
  const st = await page.evaluate(() => {
    const s = window.__duel.scene.sim;
    return {
      tick: s.tick, phase: s.phase, outcome: s.outcome,
      g: { x: s.guan.x, z: s.guan.z, y: s.guan.y, state: s.guan.state, move: s.guan.moveId, facing: s.guan.facing },
      l: { x: s.lu.x, z: s.lu.z, state: s.lu.state, move: s.lu.moveId, moveT: s.lu.moveT, hp: s.lu.hp },
    };
  });
  outcome = st.outcome;
  if (outcome !== 'fighting') break;
  // Phase / notable-move screenshots (best effort, labelled post-hoc by trace).
  if (st.phase === 2 && !phaseShot[2]) { phaseShot[2] = true; await page.screenshot({ path: path.join(outDir, '02-phase2.png') }); }
  if (st.phase === 3 && !phaseShot[3]) { phaseShot[3] = true; await page.screenshot({ path: path.join(outDir, '03-phase3.png') }); }
  for (const mv of ['swing', 'spin', 'grab', 'rush', 'guard']) {
    if (st.l.move === mv && !moveShots[mv] && st.l.moveT > 4) {
      moveShots[mv] = true;
      await page.screenshot({ path: path.join(outDir, `move-${mv}.png`) });
    }
  }
  if (st.g.move === 'burst' && !moveShots.burst) { moveShots.burst = true; await page.screenshot({ path: path.join(outDir, 'move-burst.png') }); }

  const want = [];
  let pressJ = false;
  let pressBurst = false;
  if (st.g.state === 'free' && st.g.y <= 0) {
    const dx = st.l.x - st.g.x; const dz = st.l.z - st.g.z; const adx = Math.abs(dx);
    const dodge = () => { want.push(st.g.z >= st.l.z ? 's' : 'w'); };
    const m = st.l.move;
    if (m === 'rushWarn' || m === 'rush') { if (Math.abs(dz) < 52) dodge(); }
    else if (m === 'swing' && st.l.moveT <= 38 && adx < 260) { if (Math.abs(dz) < 44) dodge(); }
    else if (m === 'spin' && st.l.moveT < 36 && adx < 190) { want.push(dx > 0 ? 'a' : 'd'); if (Math.abs(dz) < 34) dodge(); }
    else if (m === 'grab' && adx < 110) { want.push(dx > 0 ? 'a' : 'd'); dodge(); }
    else if (m === 'guard') { if (Math.abs(dz) > 10) want.push(dz > 0 ? 's' : 'w'); }
    else if (st.l.state === 'down' || st.l.state === 'getup') { if (adx > 130) want.push(dx > 0 ? 'd' : 'a'); }
    else if (Math.sign(dx) !== 0 && Math.sign(dx) !== st.g.facing && adx > 20) { want.push(dx > 0 ? 'd' : 'a'); }
    else {
      if (Math.abs(dz) > 10) want.push(dz > 0 ? 's' : 'w');
      if (adx > 135) want.push(dx > 0 ? 'd' : 'a');
      else if (adx < 55) want.push(dx > 0 ? 'a' : 'd');
      else if (st.tick - lastJ >= 14) {
        // Occasionally throw the Dragon Burst when very close (presentation).
        if (adx < 100 && !moveShots.burst) pressBurst = true; else pressJ = true;
        lastJ = st.tick;
      }
    }
  }
  await setKeys(want);
  if (pressBurst) { await page.keyboard.down('j'); await page.keyboard.down('k'); await page.waitForTimeout(60); await page.keyboard.up('j'); await page.keyboard.up('k'); }
  else if (pressJ) { await page.keyboard.press('j'); }
  await page.waitForTimeout(70);
}
await setKeys([]);
await page.waitForTimeout(600);
await page.screenshot({ path: path.join(outDir, '04-result-or-final.png') });

const audioState = await page.evaluate(() => {
  const scene = window.__duel.scene;
  const a = scene.audio;
  return { hasCtx: Boolean(a.ctx), ctxState: a.ctx ? a.ctx.state : null, muted: a.muted, musicTimerActive: a.musicTimer !== null };
});
const trace = await page.evaluate(() => { window.clearInterval(window.__traceTimer); return window.__trace; });
fs.writeFileSync(path.join(outDir, 'duel-trace.json'), JSON.stringify(trace));
await context.close();
const video = fs.readdirSync(outDir).filter((f) => f.endsWith('.webm'));
if (video.length) fs.renameSync(path.join(outDir, video[0]), path.join(outDir, 'duel.webm'));

const phasesSeen = [...new Set(trace.map((t) => t.phase))];
const movesSeen = {
  guan: [...new Set(trace.map((t) => t.guan.move).filter(Boolean))],
  lu: [...new Set(trace.map((t) => t.lu.move).filter(Boolean))],
};
const minLuHp = Math.min(...trace.map((t) => t.lu.hp));
const result = { outcome, seconds: (Date.now() - t0) / 1000, audioState, phasesSeen, movesSeen, minLuHp, traceSamples: trace.length, screenshots: { phaseShot, moveShots }, pageErrors, consoleErrors };
fs.writeFileSync(path.join(outDir, 'g4-duel-log.json'), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
