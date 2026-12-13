import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";

const SHOTS = "docs/screenshots";
fs.mkdirSync(SHOTS, { recursive: true });

type FighterState = {
  x: number; z: number; hp: number; maxHp: number; mode: string; facing: number;
};
type DuelHook = {
  sim: {
    state: string; result: string | null; phase: number;
    guan: FighterState; lu: FighterState;
    poseOf: (f: FighterState) => string;
    startMove: (f: FighterState, m: string) => void;
  };
  scene: { paused: boolean };
  records: { get: () => { muted: boolean } };
  start: () => void;
  setAiEnabled: (v: boolean) => void;
};

const hookExpr = `window.__duel`;

async function openGame(page: Page): Promise<void> {
  await page.goto("/?seed=7");
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => (window as unknown as { __duel?: unknown }).__duel !== undefined);
  await page.bringToFront();
  await page.locator("canvas").click({ position: { x: 640, y: 360 } });
  await page.waitForTimeout(600);
}

const state = (page: Page) =>
  page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    return {
      simState: d.sim.state, result: d.sim.result, phase: d.sim.phase,
      guan: { ...d.sim.guan }, lu: { ...d.sim.lu }, paused: d.scene.paused,
    };
  });

/** Deterministic staging: freeze the AI and reset both fighters to a clean
 *  free state at chosen positions (the live AI otherwise interrupts setups). */
async function stage(page: Page, guanX: number, guanZ: number, luX: number, luZ: number): Promise<void> {
  await page.evaluate(([gx, gz, lx, lz]) => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    d.setAiEnabled(false);
    for (const [f, x, z] of [[d.sim.guan, gx, gz], [d.sim.lu, lx, lz]] as const) {
      const ff = f as unknown as Record<string, unknown>;
      ff.mode = "free"; ff.action = null; ff.stunT = 0; ff.downT = 0;
      ff.invulnT = 0; ff.y = 0; ff.vy = 0; ff.pushVx = 0; ff.landT = 0;
      ff.x = x; ff.z = z;
    }
    (d.sim.guan as unknown as { facing: number }).facing = 1;
    (d.sim.lu as unknown as { facing: number }).facing = -1;
  }, [guanX, guanZ, luX, luZ]);
}

/** Wait (in-page, per animation frame) until a fighter shows a pose. */
async function waitPose(page: Page, who: "guan" | "lu", pose: string): Promise<void> {
  await page.waitForFunction(([w, p]) => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    return d.sim.poseOf(d.sim[w as "guan" | "lu"]) === p;
  }, [who, pose], { polling: "raf", timeout: 15000 });
}
void hookExpr;

test("opens on both fighters with controls and Press Enter, then fights", async ({ page }, info) => {
  await openGame(page);
  const s = await state(page);
  expect(s.simState).toBe("ready");
  expect(s.guan.hp).toBe(s.guan.maxHp);
  expect(s.lu.hp).toBe(s.lu.maxHp);
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/01-ready-1280x720.png` });
  }
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).simState).toBe("fighting");
});

test("movement, depth, and a landed strike reduce Lü Bu's HP", async ({ page }, info) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  const x0 = (await state(page)).guan.x;
  await page.keyboard.down("a"); // away from Lü Bu: no AI interference
  await page.waitForTimeout(450);
  const renderedFrame = await page.evaluate(() => {
    const d = (window as unknown as { __duel: { scene: unknown } }).__duel;
    const view = (d.scene as {
      views: { guan: { lastPose: string; sprite: { frame: { name: string | number } } } };
    }).views.guan;
    return { lastPose: view.lastPose, textureFrame: String(view.sprite.frame.name) };
  });
  expect(renderedFrame.lastPose).toMatch(/^vwalk\d\d$/);
  expect(renderedFrame.textureFrame).toMatch(/^vwalk\d\d$/);
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/08-video-walk-1280x720.png` });
  }
  await page.keyboard.up("a");
  expect((await state(page)).guan.x).toBeLessThan(x0 - 30);
  const z0 = (await state(page)).guan.z;
  await page.keyboard.down("s");
  await page.waitForTimeout(350);
  await page.keyboard.up("s");
  expect((await state(page)).guan.z).toBeGreaterThan(z0 + 15);

  await stage(page, 0, 70, 66, 70);
  await page.keyboard.press("j");
  await waitPose(page, "guan", "punch");
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/02-exchange-punch-1280x720.png` });
  }
  await expect.poll(async () => (await state(page)).lu.hp, { timeout: 10000 })
    .toBeLessThan((await state(page)).lu.maxHp);
});

test("Lü Bu rushes and can be sidestepped in depth", async ({ page }, info) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  await stage(page, -300, 20, 100, 20);
  await page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    d.sim.startMove(d.sim.lu, "rush");
  });
  await page.keyboard.down("s");
  await waitPose(page, "lu", "charge");
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/03-rolling-rush-sidestep-1280x720.png` });
  }
  await page.waitForTimeout(900);
  await page.keyboard.up("s");
  const s = await state(page);
  expect(s.guan.hp).toBe(s.guan.maxHp); // sidestep avoided the rush
});

test("pause shows controls, focus loss pauses, Enter resumes, R restarts, M mutes persistently", async ({ page }, info) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).simState).toBe("fighting");
  // A headless-browser focus/blur event at startup may legitimately auto-pause
  // (pause on focus loss); resume first so P starts from a known state.
  await page.waitForTimeout(300);
  if ((await state(page)).paused) await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).paused, { timeout: 10000 }).toBe(false);
  await page.keyboard.press("p");
  await expect.poll(async () => (await state(page)).paused, { timeout: 10000 }).toBe(true);
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/04-pause-1280x720.png` });
  }
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).paused).toBe(false);

  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  // Regaining visibility must not auto-resume: an explicit key is required.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.waitForTimeout(350);
  expect((await state(page)).paused).toBe(true);
  await page.keyboard.press("r"); // restart option while paused
  await expect.poll(async () => (await state(page)).paused).toBe(false);
  expect((await state(page)).simState).toBe("fighting");
});

test("M toggles sound and the preference persists across reload", async ({ page }) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).simState).toBe("fighting");
  const mutedBefore = await page.evaluate(() =>
    (window as unknown as { __duel: DuelHook }).__duel.records.get().muted);
  await page.waitForTimeout(400);
  await page.keyboard.press("m");
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __duel: DuelHook }).__duel.records.get().muted), { timeout: 10000 })
    .toBe(!mutedBefore);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __duel?: unknown }).__duel !== undefined);
  expect(await page.evaluate(() =>
    (window as unknown as { __duel: DuelHook }).__duel.records.get().muted)).toBe(!mutedBefore);
});

test("win, result screen, Enter retry resets; phase banner at threshold", async ({ page }, info) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  await page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    (d.sim.lu as unknown as { hp: number }).hp = 100; // below 30% of 360 -> phase 3
  });
  await expect.poll(async () => (await state(page)).phase).toBe(3);
  if (info.project.name === "chrome-1920") {
    await page.screenshot({ path: `${SHOTS}/05-phase3-1920x1080.png` });
  }
  await stage(page, 0, 70, 66, 70);
  await page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    (d.sim.lu as unknown as { hp: number }).hp = 5;
  });
  await page.keyboard.press("j");
  await expect.poll(async () => (await state(page)).result, { timeout: 10000 }).toBe("win");
  await page.waitForFunction(() => {
    const d = (window as unknown as { __duel: { scene: { resultOverlay: { visible: boolean } } } }).__duel;
    return d.scene.resultOverlay.visible;
  }, null, { timeout: 15000 });
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/06-victory-1280x720.png` });
  }
  await page.keyboard.press("Enter");
  const s = await state(page);
  expect(s.simState).toBe("fighting");
  expect(s.guan.hp).toBe(s.guan.maxHp);
  expect(s.lu.hp).toBe(s.lu.maxHp);
});

test("loss shows defeat and retry works repeatedly", async ({ page }) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  await stage(page, 0, 70, 80, 70);
  await page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    (d.sim.guan as unknown as { hp: number }).hp = 10;
    d.sim.startMove(d.sim.lu, "swing");
  });
  await expect.poll(async () => (await state(page)).result, { timeout: 15000 }).toBe("lose");
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press("Enter");
    const s = await state(page);
    expect(s.simState).toBe("fighting");
    expect(s.guan.hp).toBe(s.guan.maxHp);
    await stage(page, 0, 70, 66, 70);
    await page.evaluate(() => {
      const d = (window as unknown as { __duel: DuelHook }).__duel;
      (d.sim.lu as unknown as { hp: number }).hp = 1;
    });
    await page.keyboard.press("j");
    await expect.poll(async () => (await state(page)).result, { timeout: 15000 }).toBe("win");
  }
});

test("grab holds before landing damage, and simultaneous hits draw", async ({ page }, info) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).simState).toBe("fighting");
  await stage(page, 0, 70, 52, 70);
  await page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    (d.sim.lu as unknown as { hp: number }).hp = 150; // phase 2 enables grab
    d.sim.startMove(d.sim.lu, "grab");
  });
  await page.waitForFunction(
    () => (window as unknown as { __duel: DuelHook }).__duel.sim.guan.mode === "grabbed",
    null,
    { timeout: 10000 },
  );
  expect((await state(page)).guan.hp).toBe(100); // held: no damage yet
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/09-grab-hold-1280x720.png` });
  }
  await expect.poll(async () => (await state(page)).guan.hp, { timeout: 10000 }).toBe(84);
  await expect.poll(async () => (await state(page)).guan.mode, { timeout: 10000 })
    .toMatch(/down|getup|free/);

  await stage(page, 0, 70, 68, 70);
  await page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    (d.sim.guan as unknown as { hp: number }).hp = 12;
    (d.sim.lu as unknown as { hp: number }).hp = 5;
    d.sim.startMove(d.sim.lu, "swing");
    (d.sim.lu as unknown as { action: { t: number } }).action.t = 14;
    d.sim.startMove(d.sim.guan, "chain1");
  });
  await expect.poll(async () => (await state(page)).result, { timeout: 10000 }).toBe("draw");
});

test("Lü Bu Spinning Breakaway renders video-derived frames", async ({ page }, info) => {
  await openGame(page);
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await state(page)).simState).toBe("fighting");
  await stage(page, -250, 70, 100, 70);
  await page.evaluate(() => {
    const d = (window as unknown as { __duel: DuelHook }).__duel;
    (d.sim.lu as unknown as { hp: number }).hp = 50; // phase 3
    d.sim.startMove(d.sim.lu, "spin");
  });
  const renderedFrame = await page.waitForFunction(() => {
    const d = (window as unknown as { __duel: { scene: unknown } }).__duel;
    const view = (d.scene as {
      views: { lu: { lastPose: string; sprite: { frame: { name: string | number } } } };
    }).views.lu;
    const frame = { lastPose: view.lastPose, textureFrame: String(view.sprite.frame.name) };
    return frame.lastPose === "vspin04" && frame.textureFrame === "vspin04"
      ? frame
      : false;
  }, null, { polling: "raf", timeout: 10000 });
  expect(
    (await renderedFrame.jsonValue() as unknown as { textureFrame: string }).textureFrame,
  ).toBe("vspin04");
  if (info.project.name === "chrome-1280") {
    await page.screenshot({ path: `${SHOTS}/10-video-spin-1280x720.png` });
  }
});
