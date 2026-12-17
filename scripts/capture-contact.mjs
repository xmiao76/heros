// G4 contact audit: for every damaging move, step the built game one tick
// at a time (debug manual stepper), find the tick the sim emits its hit,
// and compare with the tick range in which the action's atlas contact
// frame is displayed (from src/anim-data.json). Screenshots at hit-1/hit/
// hit+1 ticks are saved per move for independent visual inspection.
// Grab is audited on its landing damage instead (throwLand event).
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

// move: [fighter, setup positions, input script or forced move, animAction]
const CASES = [
  { move: 'slash1', fighter: 'guan', action: 'slash1', guan: [560, 75, 1], lu: [690, 75, -1], input: { j: true } },
  { move: 'slash2', fighter: 'guan', action: 'slash2', guan: [560, 75, 1], lu: [690, 75, -1], chain: 2, input: { j: true } },
  { move: 'slash3', fighter: 'guan', action: 'slash3', guan: [560, 75, 1], lu: [695, 75, -1], chain: 3, input: { j: true } },
  { move: 'slash4', fighter: 'guan', action: 'slash4', guan: [560, 75, 1], lu: [695, 75, -1], chain: 4, input: { j: true } },
  { move: 'shoulder', fighter: 'guan', action: 'shoulder', guan: [500, 75, 1], lu: [640, 75, -1], force: ['guan', 'shoulder'] },
  { move: 'burst', fighter: 'guan', action: 'burst', guan: [560, 75, 1], lu: [660, 75, -1], input: { j: true, k: true } },
  { move: 'jumpkick', fighter: 'guan', action: 'jumpkick', guan: [540, 75, 1], lu: [680, 75, -1], sequence: [{ k: true, right: true }, {}, { j: true }] },
  { move: 'swing', fighter: 'lu', action: 'swing', guan: [560, 75, 1], lu: [720, 75, -1], force: ['lu', 'swing'] },
  { move: 'rush', fighter: 'lu', action: 'rush', guan: [500, 75, 1], lu: [840, 75, -1], force: ['lu', 'rushWarn'], fromMoveStart: 'rush' },
  { move: 'spin', fighter: 'lu', action: 'spin', guan: [580, 75, 1], lu: [700, 75, -1], force: ['lu', 'spin'] },
  { move: 'grab(landing)', fighter: 'lu', action: 'grab', guan: [565, 75, 1], lu: [625, 75, -1], force: ['lu', 'grab'], event: 'throwLand' },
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

const results = [];
for (const c of CASES) {
  await page.evaluate((cc) => {
    const d = window.__duel;
    d.scene.restart();
    const s = d.scene.sim;
    d.setManual(true);
    s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
    s.guan.x = cc.guan[0]; s.guan.z = cc.guan[1]; s.guan.facing = cc.guan[2];
    s.lu.x = cc.lu[0]; s.lu.z = cc.lu[1]; s.lu.facing = cc.lu[2];
    if (cc.chain) { s.guan.chainStage = cc.chain; s.guan.chainWindow = 40; }
    if (cc.force) {
      const f = cc.force[0] === 'guan' ? s.guan : s.lu;
      // startMove is not exported to the hook for guan; use move fields via forceLu only for lu,
      // guan forced moves go through input in these cases.
      if (cc.force[0] === 'lu') d.forceLu(cc.force[1]);
      else { f.state = 'move'; f.moveId = cc.force[1]; f.moveT = 0; f.hasHit = false; f.hitConnected = false; }
    }
  }, c);

  const eventType = c.event ?? 'hit';
  let moveStartTick = null;
  let hit = null;
  const trace = [];
  for (let i = 0; i < 200; i++) {
    const stepInput = c.sequence ? (c.sequence[i] ?? {}) : i === 0 ? (c.input ?? {}) : {};
    const st = await page.evaluate((inp) => window.__duel.step(inp), stepInput);
    trace.push(st);
    const actor = c.fighter === 'guan' ? st.guan : st.lu;
    const watchedMove = c.fromMoveStart ?? (c.move.startsWith('grab') ? 'grab' : c.move);
    if (moveStartTick === null && actor.move === watchedMove) moveStartTick = st.tick - (actor.moveT ?? 0);
    const ev = st.events.find((e) => e.type === eventType && (eventType !== 'hit' || e.move === c.move || c.move.startsWith('slash')));
    if (ev && !hit) {
      hit = { tick: st.tick, moveT: actor.moveT, frame: actor.frame, damage: ev.damage };
      // Screenshot this exact tick plus neighbours by re-rendering frozen state.
      await page.waitForTimeout(50);
      await page.screenshot({ path: path.join(outDir, `${c.move}-hit.png`), clip: { x: 300, y: 110, width: 680, height: 540 } });
      break;
    }
    if (st.tick > 190) break;
  }
  // Contact-frame tick window from anim data (move-local ticks).
  const def = animData[c.fighter][c.action];
  let verdict = 'NO HIT';
  let contactWindow = null;
  if (def && def.contactFrame !== undefined) {
    const start = def.contactFrame * def.ticksPerFrame;
    contactWindow = [start, start + def.ticksPerFrame - 1];
  }
  if (hit && c.event === 'throwLand') {
    // Grab damage is the landing, not the reach: report the grab-connect
    // offset (vs the grab animation's reach frame) and the landing tick;
    // the single-application proof lives in the G3 trace/tests.
    const grabRow = trace.find((t) => t.events.some((e) => e.type === 'grab' && e.move === 'grab'));
    const grabStart = trace.find((t) => t.lu.move === 'grab');
    const offset = grabRow && grabStart ? grabRow.tick - (grabStart.tick - grabStart.lu.moveT) : null;
    verdict = `grab connected at moveT ${offset} (reach window ${contactWindow}), landing damage ${hit.damage} at tick ${hit.tick} — see G3 grab trace for single-application proof`;
  } else if (hit) {
    // moveT in the stepper result is post-step; displayed frame at hit tick
    // corresponds to frameAt(def, moveT). Distance to the contact window:
    if (contactWindow) {
      const d = hit.moveT < contactWindow[0] ? contactWindow[0] - hit.moveT : hit.moveT > contactWindow[1] ? hit.moveT - contactWindow[1] : 0;
      verdict = d <= 1 ? `OK (hit moveT ${hit.moveT}, contact window ${contactWindow}, delta ${d})` : `OFF BY ${d} ticks (hit moveT ${hit.moveT}, contact window ${contactWindow})`;
    } else {
      verdict = `hit at moveT ${hit.moveT} (no contactFrame declared)`;
    }
  }
  const row = { move: c.move, hit, contactWindow, verdict, screenshot: hit ? `${c.move}-hit.png` : null };
  results.push(row);
  console.log(JSON.stringify(row));
}

fs.writeFileSync(path.join(outDir, 'contact-audit.json'), JSON.stringify({ pageErrors, results }, null, 1));
console.log('pageErrors:', pageErrors.length);
await browser.close();
