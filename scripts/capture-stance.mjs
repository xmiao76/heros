// Deferred phase-stance verification (G4 rework): with the debug manual
// stepper, cross each threshold with a real slash (AI decisions frozen),
// then step until Lü Bu's displayed frame is the stance action while his
// sim state is free with no move — proving the stance signal is a real
// pose change, not only a tint. Screenshots at those exact ticks.
// Usage: node scripts/capture-stance.mjs [baseUrl]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire('C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/package.json');
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://127.0.0.1:4173';
const outDir = path.resolve('docs/screenshots/g4/stance');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
await page.goto(`${base}/?seed=3`, { waitUntil: 'networkidle' });
await page.waitForSelector('canvas');
await page.waitForTimeout(1200);
await page.keyboard.press('Enter');
await page.waitForTimeout(250);

const findings = {};
for (const [label, hp, framePrefix] of [['phase2', 206, 'lu/guard'], ['phase3', 104, 'lu/spin']]) {
  await page.evaluate((h) => {
    const d = window.__duel;
    d.scene.restart();
    const s = d.scene.sim;
    d.setManual(true);
    s.ai.cooldown = 1e9; s.ai.guardCooldown = 1e9; s.ai.spinCooldown = 1e9;
    s.guan.x = 560; s.guan.z = 75; s.guan.facing = 1; s.guan.state = 'free'; s.guan.moveId = null;
    s.lu.x = 690; s.lu.z = 75; s.lu.facing = -1; s.lu.state = 'free'; s.lu.moveId = null; s.lu.wakeProtect = 0;
    d.setLuHp(h);
  }, hp);
  let crossedAt = null;
  let stanceAt = null;
  for (let i = 0; i < 160; i++) {
    const st = await page.evaluate((inp) => window.__duel.step(inp), i === 0 ? { j: true } : {});
    if (st.events.some((e) => e.type === 'phase' && e.move === label)) crossedAt = st.tick;
    if (crossedAt !== null && !st.lu.move && st.lu.frame.startsWith(framePrefix)) {
      stanceAt = { tick: st.tick, frame: st.lu.frame, state: st.lu.state };
      await page.waitForTimeout(50);
      await page.screenshot({ path: path.join(outDir, `${label}-stance-t${st.tick}.png`) });
      break;
    }
  }
  findings[label] = { hpBefore: hp, crossedAt, stanceAt };
  console.log(label, JSON.stringify(findings[label]));
}
fs.writeFileSync(path.join(outDir, 'stance-log.json'), JSON.stringify({ findings, pageErrors }, null, 1));
await browser.close();
