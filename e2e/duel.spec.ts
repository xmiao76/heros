import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// E2E against the built dist. The ?seed= debug hook is used only to read
// sim state and to stage the KO path (same disclosure as the capture
// scripts); all player actions are physical keyboard events.
const FINAL_DIR = path.resolve('docs/screenshots/final');
fs.mkdirSync(FINAL_DIR, { recursive: true });

interface DuelProbe {
  mode: string;
  tick: number;
  outcome: string;
  guanHp: number;
  luHp: number;
  guanX: number;
  luX: number;
  center: string;
}

function probe(page: Page): Promise<DuelProbe> {
  return page.evaluate(() => {
    // Defensive: expect.poll does not retry a throwing callback in this
    // Playwright version, so report a loading state until the hook exists.
    const loading: DuelProbe = { mode: 'loading', tick: -1, outcome: '', guanHp: -1, luHp: -1, guanX: 0, luX: 0, center: '' };
    const w = window as unknown as { __duel?: { scene: { sim: never; mode: string; centerText: { text: string } } } };
    if (!w.__duel) return loading;
    const scene = w.__duel.scene as unknown as {
      mode: string;
      centerText: { text: string };
      sim: {
        tick: number; outcome: string;
        guan: { hp: number; x: number };
        lu: { hp: number; x: number };
      };
    };
    const s = scene.sim;
    return {
      mode: scene.mode,
      tick: s.tick,
      outcome: s.outcome,
      guanHp: s.guan.hp,
      luHp: s.lu.hp,
      guanX: Math.round(s.guan.x),
      luX: Math.round(s.lu.x),
      center: scene.centerText.text,
    };
  });
}

async function openDuel(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?seed=7', { waitUntil: 'networkidle' });
  await expect(page.locator('canvas')).toBeVisible();
  await expect.poll(async () => (await probe(page)).mode, { timeout: 20_000 }).toBe('ready');
  return errors;
}

async function freezeAi(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __duel: { scene: { sim: { ai: { cooldown: number; guardCooldown: number; spinCooldown: number } } }; setLuHp: (n: number) => void } };
    const ai = w.__duel.scene.sim.ai;
    ai.cooldown = 1e9; ai.guardCooldown = 1e9; ai.spinCooldown = 1e9;
  });
}

async function walkIntoSlashRangeAndHit(page: Page): Promise<void> {
  await page.keyboard.down('d');
  await expect.poll(async () => {
    const p = await probe(page);
    return Math.abs(p.luX - p.guanX);
  }, { timeout: 25_000 }).toBeLessThanOrEqual(150);
  await page.keyboard.up('d');
  // Hold J across sim samples (instant presses can fall between ticks).
  await page.keyboard.down('j');
  await page.waitForTimeout(70);
  await page.keyboard.up('j');
}

test('loads to the ready screen without errors', async ({ page }, testInfo) => {
  const errors = await openDuel(page);
  const p = await probe(page);
  expect(p.center).toContain('Duel on Huarong Road');
  expect(p.guanHp).toBe(120);
  expect(p.luHp).toBe(340);
  await page.screenshot({ path: path.join(FINAL_DIR, `ready-${testInfo.project.name}.png`) });
  expect(errors).toEqual([]);
});

test('playable exchange: approach on foot and land a slash', async ({ page }, testInfo) => {
  const errors = await openDuel(page);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await probe(page)).mode).toBe('fighting');
  await freezeAi(page);
  await walkIntoSlashRangeAndHit(page);
  await expect.poll(async () => (await probe(page)).luHp, { timeout: 15_000 }).toBeLessThan(340);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(FINAL_DIR, `exchange-${testInfo.project.name}.png`) });
  expect(errors).toEqual([]);
});

test('pause, mute persistence, victory and instant retry', async ({ page }) => {
  const errors = await openDuel(page);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await probe(page)).mode).toBe('fighting');

  await page.keyboard.press('p');
  await expect.poll(async () => (await probe(page)).mode).toBe('paused');
  const tickAtPause = (await probe(page)).tick;
  await page.waitForTimeout(600);
  expect((await probe(page)).tick).toBe(tickAtPause);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await probe(page)).mode).toBe('fighting');

  await page.keyboard.press('m');
  await expect.poll(async () =>
    page.evaluate(() => window.localStorage.getItem('huarong-duel-records-v1')),
  ).toContain('"muted":true');
  await page.keyboard.press('m');

  await freezeAi(page);
  await page.evaluate(() => {
    const w = window as unknown as { __duel: { setLuHp: (n: number) => void } };
    w.__duel.setLuHp(3);
  });
  await walkIntoSlashRangeAndHit(page);
  await expect.poll(async () => (await probe(page)).outcome, { timeout: 20_000 }).toBe('guanWin');
  await expect.poll(async () => (await probe(page)).center).toBe('Victory');

  await page.keyboard.press('Enter');
  await expect.poll(async () => (await probe(page)).mode).toBe('fighting');
  const after = await probe(page);
  expect(after.guanHp).toBe(120);
  expect(after.luHp).toBe(340);
  expect(after.tick).toBeLessThan(120);
  expect(errors).toEqual([]);
});
