// G4 contact audit v2 (reviewer retest): TWO passes per move.
//   Pass A: step the built game one tick at a time until the move ends,
//     recording every hit event (proves exactly one damage application per
//     window) and the first-hit tick.
//   Pass B: replay the identical seeded staging and screenshot the FULL
//     frame at hit-1, hit, hit+1 ticks so visible contact can be judged
//     independently of sim numbers (game is frozen between manual steps).
// Grab is audited across its whole sequence (connect / release / landing).
// Usage: node scripts/capture-contact.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g4/contact');
fs.mkdirSync(outDir, { recursive: true });
const animData = JSON.parse(fs.readFileSync(path.resolve('src/anim-data.json'), 'utf8'));

const CASES = [
  { move: 'slash1', fighter: 'guan', action: 'slash1', guan: [560, 75, 1], lu: [690, 75, -1], input: { j: true } },
  { move: 'slash2', fighter: 'guan', action: 'slash2', guan: [560, 75, 1], lu: [690, 75, -1], chain: 2, input: { j: true } },
  { move: 'slash3', fighter: 'guan', action: 'slash3', guan: [560, 75, 1], lu: [695, 75, -1], chain: 3, input: { j: true } },
  { move: 'slash4', fighter: 'guan', action: 'slash4', guan: [560, 75, 1], lu: [695, 75, -1], chain: 4, input: { j: true } },
  { move: 'shoulder', fighter: 'guan', action: 'shoulder', guan: [500, 75, 1], lu: [640, 75, -1], forceGuan: 'shoulder' },
  { move: 'burst', fighter: 'guan', action: 'burst', guan: [560, 75, 1], lu: [660, 75, -1], input: { j: true, k: true } },
  { move: 'jumpkick', fighter: 'guan', action: 'jumpkick', guan: [540, 75, 1], lu: [680, 75, -1], sequence: [{ k: true, right: true }, {}, { j: true }] },
  { move: 'swing', fighter: 'lu', action: 'swing', guan: [560, 75, 1], lu: [720, 75, -1], forceLu: 'swing' },
  { move: 'rush', fighter: 'lu', action: 'rush', guan: [500, 75, 1], lu: [840, 75, -1], forceLu: 'rushWarn', moveIdForHit: 'rush' },
  { move: 'spin', fighter: 'lu', action: 'spin', guan: [580, 75, 1], lu: [700, 75, -1], forceLu: 'spin' },
  { move: 'grab', fighter: 'lu', action: 'grab', guan: [565, 75, 1], lu: [625, 75, -1], forceLu: 'grab', grabSequence: true },
];

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
await page.goto(`${base}/?seed=9`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1200);
await page.keyboard.press('Enter');
await page.waitForTimeout(250);

async function stage(c) {
  await page.evaluate((cc) => {
    const d = window.__duel;
    d.scene.restart();
    const s = d.scene.sim;
    d.setManual(true);
    s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
    s.guan.x = cc.guan[0]; s.guan.z = cc.guan[1]; s.guan.facing = cc.guan[2];
    s.lu.x = cc.lu[0]; s.lu.z = cc.lu[1]; s.lu.facing = cc.lu[2];
    if (cc.chain) { s.guan.chainStage = cc.chain; s.guan.chainWindow = 40; }
    if (cc.forceLu) d.forceLu(cc.forceLu);
    if (cc.forceGuan) {
      const f = s.guan;
      f.state = 'move'; f.moveId = cc.forceGuan; f.moveT = 0; f.hasHit = false; f.hitConnected = false;
    }
  }, c);
}
const inputFor = (c, i) => (c.sequence ? (c.sequence[i] ?? {}) : i === 0 ? (c.input ?? {}) : {});

const results = [];
for (const c of CASES) {
  // ---- Pass A: full window, count damage applications ----
  await stage(c);
  const trace = [];
  let hits = [];
  let grabTicks = {};
  for (let i = 0; i < 220; i++) {
    const st = await page.evaluate((inp) => window.__duel.step(inp), inputFor(c, i));
    trace.push(st);
    for (const e of st.events) {
      if (e.type === 'hit') hits.push({ tick: st.tick, move: e.move, damage: e.damage, moveT: (c.fighter === 'guan' ? st.guan : st.lu).moveT, frame: (c.fighter === 'guan' ? st.guan : st.lu).frame });
      if (e.type === 'grab' && e.move === 'grab') grabTicks.connect = st.tick;
      if (e.type === 'grab' && e.move === 'throw') grabTicks.release = st.tick;
      if (e.type === 'throwLand') grabTicks.land = { tick: st.tick, damage: e.damage };
    }
    const actor = c.fighter === 'guan' ? st.guan : st.lu;
    if (i > 12 && actor.state === 'free' && !actor.move && (hits.length > 0 || c.grabSequence)) {
      if (!c.grabSequence) break;
      if (grabTicks.land && st.guan.state !== 'thrown') break;
    }
  }
  const firstHit = hits[0] ?? null;

  const def = animData[c.fighter][c.action];
  let contactWindow = null;
  if (def && def.contactFrame !== undefined) {
    const start = def.contactFrame * def.ticksPerFrame;
    contactWindow = [start, start + def.ticksPerFrame - 1];
  }
  let verdict;
  if (c.grabSequence) {
    verdict = `grab connect tick ${grabTicks.connect}, release tick ${grabTicks.release}, single landing damage ${grabTicks.land?.damage} at tick ${grabTicks.land?.tick}; other hit events: ${hits.length}`;
  } else if (!firstHit) verdict = 'NO HIT';
  else if (contactWindow) {
    const d = firstHit.moveT < contactWindow[0] ? contactWindow[0] - firstHit.moveT : firstHit.moveT > contactWindow[1] ? firstHit.moveT - contactWindow[1] : 0;
    verdict = `${hits.length} damage application(s) in full window; first hit moveT ${firstHit.moveT} vs contact window ${contactWindow} (delta ${d})`;
  } else {
    verdict = `${hits.length} damage application(s); first hit moveT ${firstHit.moveT} (travel-dependent contact, see adjacent frames + gap)`;
  }

  // ---- Pass B: adjacent-tick full-frame screenshots ----
  const shots = [];
  const moments = c.grabSequence
    ? [['connect', grabTicks.connect], ['release', grabTicks.release], ['land', grabTicks.land?.tick], ['land+3', (grabTicks.land?.tick ?? 0) + 3]]
    : firstHit ? [['hit-1', firstHit.tick - 1], ['hit', firstHit.tick], ['hit+1', firstHit.tick + 1]] : [];
  if (moments.length) {
    await stage(c);
    const wanted = new Map(moments.map(([label, tick]) => [tick, label]));
    for (let i = 0; i < 220; i++) {
      const st = await page.evaluate((inp) => window.__duel.step(inp), inputFor(c, i));
      if (wanted.has(st.tick)) {
        await page.waitForTimeout(50);
        const file = `${c.move}-${wanted.get(st.tick)}-t${st.tick}.png`;
        await page.screenshot({ path: path.join(outDir, file) });
        shots.push({ file, tick: st.tick, gap: Math.abs(st.lu.x - st.guan.x), guanHp: st.guan.hp, luHp: st.lu.hp, actorFrame: (c.fighter === 'guan' ? st.guan : st.lu).frame });
        wanted.delete(st.tick);
        if (wanted.size === 0) break;
      }
    }
  }
  const row = { move: c.move, hits, hitCount: hits.length, grabTicks, contactWindow, verdict, shots };
  results.push(row);
  console.log(c.move, '|', verdict, '| shots:', shots.map((s) => s.file).join(','));
}

fs.writeFileSync(path.join(outDir, 'contact-audit.json'), JSON.stringify({ pageErrors, results }, null, 1));
console.log('pageErrors:', pageErrors.length);
await browser.close();
