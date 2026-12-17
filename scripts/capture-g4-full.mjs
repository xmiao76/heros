// G4 retest: ONE continuous normal-speed duel from Enter to a result,
// through both phase thresholds, with actual WebAudio output recorded
// (master gain tapped into a MediaStreamDestination + MediaRecorder) and a
// mute/unmute window in the middle. The section 4 counter-strategy bot
// (same logic as tests/balance.test.ts) runs IN the page at tick rate and
// drives the scene's Phaser key state — the exact state the sim samples
// each tick. Runs 1-3 used Node-driven physical keyboard events and lost
// most inputs to poll/screenshot latency at headless frame rates (bot died
// in phase 2 three times); physical keyboard paths themselves were already
// proven at G1/G2. Enter/M/retry here still use real key events. Only
// state reads use the debug hook; no sim state is forced.
// Usage: node scripts/capture-g4-full.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g4/full-duel');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ['--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: outDir, size: { width: 1280, height: 720 } },
  acceptDownloads: true,
});
const page = await context.newPage();
const pageErrors = [];
const consoleErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

await page.goto(`${base}/?seed=2026`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, '01-ready.png') });

const recordStart = Date.now();
await page.keyboard.press('Enter');
await page.waitForTimeout(300);
// Tap the actual master output and record it.
const audioSetup = await page.evaluate(() => {
  const a = window.__duel.scene.audio;
  a.ensure();
  if (!a.ctx || !a.master) return { ok: false };
  const dest = a.ctx.createMediaStreamDestination();
  a.master.connect(dest);
  window.__chunks = [];
  const rec = new MediaRecorder(dest.stream);
  rec.ondataavailable = (e) => { if (e.data.size) window.__chunks.push(e.data); };
  rec.start(2000);
  window.__rec = rec;
  return { ok: true, ctxState: a.ctx.state, sampleRate: a.ctx.sampleRate };
});
console.log('audio setup', JSON.stringify(audioSetup));

// Dense trace (state + displayed frames + events, 50 ms).
await page.evaluate(() => {
  window.__trace = [];
  window.__traceTimer = window.setInterval(() => {
    const scene = window.__duel.scene;
    const s = scene.sim;
    window.__trace.push({
      tick: s.tick, phase: s.phase,
      guan: { x: Math.round(s.guan.x), z: Math.round(s.guan.z), hp: s.guan.hp, state: s.guan.state, move: s.guan.moveId, frame: scene.guanSprite.frame.name },
      lu: { x: Math.round(s.lu.x), z: Math.round(s.lu.z), hp: s.lu.hp, state: s.lu.state, move: s.lu.moveId, frame: scene.luSprite.frame.name },
      events: s.events.map((e) => `${e.type}${e.move ? '/' + e.move : ''}${e.damage ? ':' + e.damage : ''}`),
    });
  }, 50);
});

// Install the in-page bot: balance-bot logic, evaluated every 8 ms against
// live sim state, writing the six sampled Phaser keys.
await page.evaluate(() => {
  const scene = window.__duel.scene;
  const mem = { lastJ: -99, jUntil: -1, burstUntil: -1, burstUsed: false, tookThrow: false };
  const botInput = (s) => {
    const g = s.guan; const l = s.lu;
    const input = { left: false, right: false, up: false, down: false, j: false, k: false };
    if (g.state === 'grabbed' || g.state === 'thrown') mem.tookThrow = true;
    if (g.state !== 'free' || g.y > 0) return input;
    const dx = l.x - g.x; const dz = l.z - g.z; const adx = Math.abs(dx);
    const dodgeDepth = () => {
      const targets = [l.z - 44, l.z + 44].filter((z) => z >= 0 && z <= 150);
      const target = targets.sort((a, b) => Math.abs(a - g.z) - Math.abs(b - g.z))[0] ?? (g.z <= 75 ? 150 : 0);
      if (target > g.z + 2) input.down = true; else if (target < g.z - 2) input.up = true;
    };
    const retreat = () => { if (dx > 0) input.left = true; else input.right = true; };
    if (l.state === 'move' && l.moveId) {
      const m = l.moveId;
      if ((m === 'rushWarn' || m === 'rush') && Math.abs(dz) < 52) { dodgeDepth(); return input; }
      if (m === 'swing' && l.moveT <= 38 && adx < 260) { if (Math.abs(dz) < 44) dodgeDepth(); return input; }
      if (m === 'spin' && l.moveT < 36 && adx < 190) { retreat(); if (Math.abs(dz) < 34) dodgeDepth(); return input; }
      if (m === 'grab' && adx < 110) {
        // Presentation: let the FIRST phase-2 grab connect so the final
        // grab/throw animation occurs inside the continuous duel (the AI
        // still chooses and executes the throw itself); escape the rest.
        if (!mem.tookThrow) return input;
        retreat(); dodgeDepth(); return input;
      }
      if (m === 'guard') {
        if (adx > 150) { if (dx > 0) input.right = true; else input.left = true; }
        if (Math.abs(dz) > 10) { if (dz > 0) input.down = true; else input.up = true; }
        return input;
      }
    }
    if (l.state === 'down' || l.state === 'getup' || l.wakeProtect > 0) {
      if (adx > 130) { if (dx > 0) input.right = true; else input.left = true; }
      if (Math.abs(dz) > 10) { if (dz > 0) input.down = true; else input.up = true; }
      return input;
    }
    if (Math.sign(dx) !== 0 && Math.sign(dx) !== g.facing && adx > 20) {
      if (dx > 0) input.right = true; else input.left = true;
      return input;
    }
    if (Math.abs(dz) > 10) { if (dz > 0) input.down = true; else input.up = true; }
    if (adx > 135) {
      if (dx > 0) input.right = true; else input.left = true;
    } else if (adx < 55) {
      retreat();
    } else if (s.tick - mem.lastJ >= 9) {
      if (adx < 105 && !mem.burstUsed) { mem.burstUsed = true; mem.burstUntil = s.tick + 2; }
      else mem.jUntil = s.tick + 2;
      mem.lastJ = s.tick;
    }
    if (s.tick <= mem.jUntil) input.j = true;
    if (s.tick <= mem.burstUntil) { input.j = true; input.k = true; }
    return input;
  };
  window.__botTimer = window.setInterval(() => {
    const s = scene.sim;
    if (s.outcome !== 'fighting') {
      for (const key of Object.values(scene.keys)) { key.isDown = false; key.isUp = true; }
      return;
    }
    const inp = botInput(s);
    const k = scene.keys;
    const set = (key, down) => { key.isDown = down; key.isUp = !down; };
    set(k.left, inp.left); set(k.right, inp.right); set(k.up, inp.up); set(k.down, inp.down);
    set(k.j, inp.j); set(k.k, inp.k);
  }, 8);
});
const shots = {};
const marks = {};
const shot = async (key, file) => {
  if (shots[key]) return;
  shots[key] = true;
  await page.screenshot({ path: path.join(outDir, file) });
  console.log('shot', file);
};

let outcome = 'fighting';
let mutedAt = null;
let unmutedAt = null;
const t0 = Date.now();
while (Date.now() - t0 < 270000) {
  const st = await page.evaluate(() => {
    const s = window.__duel.scene.sim;
    return { tick: s.tick, phase: s.phase, outcome: s.outcome };
  });
  outcome = st.outcome;
  if (outcome !== 'fighting') { marks.outcomeTick = st.tick; break; }

  // Mute window: mute at ~35 s in, unmute 6 s later (audio analysis marks).
  const elapsed = (Date.now() - recordStart) / 1000;
  if (mutedAt === null && elapsed > 35) {
    await page.keyboard.press('m');
    mutedAt = { atSec: elapsed, tick: st.tick };
    console.log('MUTED at', JSON.stringify(mutedAt));
  } else if (mutedAt && unmutedAt === null && elapsed > mutedAt.atSec + 6) {
    await page.keyboard.press('m');
    unmutedAt = { atSec: elapsed, tick: st.tick };
    console.log('UNMUTED at', JSON.stringify(unmutedAt));
  }

  // Screenshots are collected now but taken AFTER this cycle's bot action,
  // so a ~1 s capture never eats the bot's reaction window.
  const pendingShots = [];
  if (st.phase === 2) pendingShots.push(['phase2', '02-phase2.png']);
  if (st.phase === 3) pendingShots.push(['phase3', '03-phase3.png']);
  // Per-move stills are extracted from the recorded video afterwards;
  // in-loop screenshots cost the bot ~1 s of control each (run 1 diagnosis).

  await page.waitForTimeout(200);
  for (const [key, file] of pendingShots) await shot(key, file);
}
await page.evaluate(() => {
  window.clearInterval(window.__botTimer);
  for (const key of Object.values(window.__duel.scene.keys)) { key.isDown = false; key.isUp = true; }
});
await page.waitForTimeout(700);
await page.screenshot({ path: path.join(outDir, '04-result.png') });

// Stop audio + download the recording out of the page.
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 20000 }),
  page.evaluate(async () => {
    const rec = window.__rec;
    await new Promise((res) => { rec.onstop = res; rec.stop(); });
    const blob = new Blob(window.__chunks, { type: 'audio/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'duel-audio.webm';
    a.click();
  }),
]);
await download.saveAs(path.join(outDir, 'duel-audio.webm'));

const trace = await page.evaluate(() => { window.clearInterval(window.__traceTimer); return window.__trace; });
fs.writeFileSync(path.join(outDir, 'full-duel-trace.json'), JSON.stringify(trace));

// Retry after a finished duel: no stale phase cue may leak (G4 rework).
let retryCheck = null;
if (outcome !== 'fighting') {
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  retryCheck = await page.evaluate(() => {
    const scene = window.__duel.scene;
    return {
      mode: scene.mode,
      tick: scene.sim.tick,
      phase: scene.sim.phase,
      phaseFlashTick: scene.phaseFlashTick,
      luTintTopLeft: scene.luSprite.tintTopLeft,
      luFrame: scene.luSprite.frame.name,
      guanHp: scene.sim.guan.hp,
      luHp: scene.sim.lu.hp,
    };
  });
  await page.screenshot({ path: path.join(outDir, '05-retry-clean.png') });
  console.log('retryCheck', JSON.stringify(retryCheck));
}
const audioStateEnd = await page.evaluate(() => {
  const a = window.__duel.scene.audio;
  return { ctxState: a.ctx ? a.ctx.state : null, muted: a.muted, musicTimerActive: a.musicTimer !== null };
});
await context.close();
const videos = fs.readdirSync(outDir).filter((f) => f.endsWith('.webm') && f !== 'duel-audio.webm');
if (videos.length) fs.renameSync(path.join(outDir, videos[0]), path.join(outDir, 'full-duel.webm'));

const result = {
  outcome,
  seconds: (Date.now() - t0) / 1000,
  outcomeTick: marks.outcomeTick ?? null,
  mutedAt, unmutedAt, audioSetup, audioStateEnd,
  phasesSeen: [...new Set(trace.map((t) => t.phase))],
  movesSeen: {
    guan: [...new Set(trace.map((t) => t.guan.move).filter(Boolean))],
    lu: [...new Set(trace.map((t) => t.lu.move).filter(Boolean))],
  },
  grabSeen: trace.some((t) => t.events.some((e) => e.startsWith('grab'))),
  throwLandSeen: trace.some((t) => t.events.some((e) => e.startsWith('throwLand'))),
  spinSeen: trace.some((t) => t.lu.move === 'spin'),
  finalHp: trace.length ? { guan: trace[trace.length - 1].guan.hp, lu: trace[trace.length - 1].lu.hp } : null,
  retryCheck,
  traceSamples: trace.length,
  shots: Object.keys(shots),
  pageErrors, consoleErrors,
};
fs.writeFileSync(path.join(outDir, 'full-duel-log.json'), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
