// Landed-rush visible-contact audit (G2 rework): uses the debug manual
// stepper to advance the built game ONE sim tick at a time through a rush
// that connects, recording per tick: positions, Lü Bu move/moveT, displayed
// atlas frame, Guan Yu HP and sim events. Screenshots are taken at every
// tick from 4 before the hit to 3 after (game is frozen between manual
// steps, so each shot is exactly that tick's rendered frame).
// First *visible* contact is then identified from the frames themselves —
// where the halberd tip first touches Guan Yu's body — independently of the
// sim's collision numbers.
// Usage: node scripts/capture-rush-contact.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g2/rush-contact');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${base}/?seed=5`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1200);
await page.keyboard.press('Enter');
await page.waitForTimeout(300);

// Freeze autonomous stepping, stage a clean lane, force the rush.
// restart() first so both runs share identical tick numbering (tick 0).
await page.evaluate(() => {
  const d = window.__duel;
  d.scene.restart();
  const s = d.scene.sim;
  d.setManual(true);
  s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
  s.guan.x = 500; s.guan.z = 75; s.guan.facing = 1; s.guan.state = 'free'; s.guan.moveId = null; s.guan.hp = 120;
  s.lu.x = 840; s.lu.z = 75; s.lu.facing = -1; s.lu.state = 'free'; s.lu.moveId = null;
  d.forceLu('rushWarn');
});

const trace = [];
let hitTick = null;
for (let i = 0; i < 110; i++) {
  const st = await page.evaluate(() => window.__duel.step({}));
  trace.push(st);
  if (hitTick === null && st.events.some((e) => e.type === 'hit' && e.move === 'rush')) hitTick = st.tick;
  if (hitTick !== null && st.tick >= hitTick + 4) break;
}
if (hitTick === null) throw new Error(`rush never hit; trace tail=${JSON.stringify(trace.slice(-3))}`);

// Re-run the identical deterministic sequence, this time screenshotting the
// frozen ticks around the hit. Seeded sim + manual steps => same ticks.
await page.evaluate(() => {
  const d = window.__duel;
  const scene = d.scene;
  scene.restart();
  const s = d.scene.sim;
  d.setManual(true);
  s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
  s.guan.x = 500; s.guan.z = 75; s.guan.facing = 1; s.guan.state = 'free'; s.guan.moveId = null; s.guan.hp = 120;
  s.lu.x = 840; s.lu.z = 75; s.lu.facing = -1; s.lu.state = 'free'; s.lu.moveId = null;
  d.forceLu('rushWarn');
});
const window0 = hitTick - 5;
const shots = [];
for (let i = 0; i < 110; i++) {
  const st = await page.evaluate(() => window.__duel.step({}));
  if (st.tick >= window0 && st.tick <= hitTick + 3) {
    await page.waitForTimeout(60); // let one render of the frozen tick land
    const name = `tick-${String(st.tick).padStart(4, '0')}.png`;
    await page.screenshot({ path: path.join(outDir, name), clip: { x: 330, y: 150, width: 620, height: 480 } });
    shots.push({ file: name, ...st });
  }
  if (st.tick >= hitTick + 3) break;
}

const hitRow = trace.find((t) => t.tick === hitTick);
const result = {
  staging: 'debug manual stepper; AI frozen; Guan 500/75, Lü Bu 840/75, forced rushWarn; Guan idle (no input)',
  seed: 5,
  hitTick,
  hitRow,
  gapAtHit: hitRow ? Math.abs(hitRow.lu.x - hitRow.guan.x) : null,
  shots: shots.map((s) => ({ file: s.file, tick: s.tick, gap: Math.abs(s.lu.x - s.guan.x), guanHp: s.guan.hp, luMove: s.lu.move, luMoveT: s.lu.moveT, luFrame: s.lu.frame, events: s.events })),
  traceFile: 'rush-contact-trace.json',
  pageErrors: errors,
};
fs.writeFileSync(path.join(outDir, 'rush-contact-trace.json'), JSON.stringify(trace, null, 1));
fs.writeFileSync(path.join(outDir, 'rush-contact-log.json'), JSON.stringify(result, null, 1));
console.log(JSON.stringify(result, null, 1));
await browser.close();
