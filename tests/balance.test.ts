import { describe, expect, it } from "vitest";
import {
  DuelSim, EMPTY_INPUT, InputFrame, mulberry32,
  type FighterMode, type MoveId,
} from "../src/combat/sim";
import { LuBuAI } from "../src/combat/ai";

interface BotObservation {
  mode: FighterMode;
  y: number;
  hp: number;
  z: number;
  dx: number;
  dz: number;
  luMove: MoveId | null;
  luPhase: ReturnType<DuelSim["actionPhase"]>;
}

function observe(sim: DuelSim): BotObservation {
  const g = sim.guan, l = sim.lu;
  return {
    mode: g.mode,
    y: g.y,
    hp: g.hp,
    z: g.z,
    dx: l.x - g.x,
    dz: l.z - g.z,
    luMove: l.mode === "action" ? (l.action?.move.id ?? null) : null,
    luPhase: sim.actionPhase(l),
  };
}

/** A deliberately simple "practiced player" policy: approach, align lanes,
 *  strike in range, sidestep the rush lane, evade grabs/spins, punish. */
function botPolicy(obs: BotObservation, rng: () => number): InputFrame {
  const frame: InputFrame = { ...EMPTY_INPUT };
  if (obs.mode !== "free") return frame;
  const { dx, dz, luMove, luPhase } = obs;

  // Evade committed attacks by leaving the depth lane / range.
  if (luMove === "rush" && luPhase !== "recover") {
    frame.mz = dz >= 0 ? -1 : 1;
    if (obs.z <= 4) frame.mz = 1;
    if (obs.z >= 136) frame.mz = -1;
    return frame;
  }
  if ((luMove === "grab" || luMove === "spin") && luPhase !== "recover") {
    // A practiced player uses the vertical/dash escapes, not just walking:
    // jump the grab (airborne cannot be grabbed) and dash clear of the spin.
    frame.mx = dx > 0 ? -1 : 1;
    frame.mz = dz >= 0 ? -1 : 1;
    if (luMove === "grab") {
      frame.k = true;
      frame.kPressed = true;
    } else {
      frame.dash = frame.mx;
    }
    return frame;
  }
  if (luMove === "swing" && luPhase === "windup" && Math.abs(dx) < 150) {
    frame.mz = obs.z < 70 ? 1 : -1; // step off the swing lane
    return frame;
  }

  const inRange = Math.abs(dx) <= 72 && Math.abs(dz) <= 18;
  if (inRange) {
    // Dragon Burst occasionally when healthy and Lü Bu is mid-recovery.
    if (obs.hp > 45 && luPhase === "recover" && rng() < 0.3) {
      return { ...frame, j: true, k: true, jPressed: true, kPressed: true };
    }
    frame.j = true; frame.jPressed = true;
    return frame;
  }
  frame.mx = (Math.abs(dx) > 62 ? Math.sign(dx) : 0) as -1 | 0 | 1;
  frame.mz = (Math.abs(dz) > 8 ? Math.sign(dz) : 0) as -1 | 0 | 1;
  return frame;
}

function botInput(sim: DuelSim): InputFrame {
  return botPolicy(observe(sim), sim.rng);
}

/**
 * Same policy, but opponent perception is delayed and inputs occasionally
 * drop. Self-knowledge (mode, height, HP) stays current, as it does for a
 * human player; only reading Lü Bu's telegraphs lags (~167 ms default).
 */
class DelayedBot {
  private queue: Pick<BotObservation, "dx" | "dz" | "luMove" | "luPhase">[] = [];

  constructor(
    private readonly delayTicks = 10,
    private readonly dropRate = 0.04,
  ) {}

  next(sim: DuelSim): InputFrame {
    const now = observe(sim);
    this.queue.push({ dx: now.dx, dz: now.dz, luMove: now.luMove, luPhase: now.luPhase });
    const delayed = this.queue.length > this.delayTicks ? this.queue.shift()! : this.queue[0];
    if (sim.rng() < this.dropRate) return EMPTY_INPUT;
    return botPolicy({ ...now, ...delayed }, sim.rng);
  }
}

function runFight(seed: number, makeBot: () => (sim: DuelSim) => InputFrame) {
  const sim = new DuelSim(mulberry32(seed));
  const ai = new LuBuAI();
  const bot = makeBot();
  sim.start();
  const telemetry = { grabAttempts: 0, grabLands: 0, spinAttempts: 0, spinHits: 0 };
  const maxTicks = 60 * 300;
  let t = 0;
  while (sim.state === "fighting" && t < maxTicks) {
    sim.step(bot(sim), ai.next(sim));
    for (const e of sim.events) {
      if (e.type === "warning" && e.move === "grab") telemetry.grabAttempts++;
      if (e.type === "grab") telemetry.grabLands++;
      if (e.type === "warning" && e.move === "spin") telemetry.spinAttempts++;
      if (e.type === "hit" && e.move === "spin" && e.who === "guan") telemetry.spinHits++;
    }
    t++;
  }
  return { sim, telemetry };
}

describe("duel balance", () => {
  it("a frame-perfect bot wins and the boss organically attempts grabs", () => {
    const results: string[] = [];
    let totalGrabAttempts = 0;
    for (const seed of [7, 42, 1234]) {
      const { sim, telemetry } = runFight(seed, () => botInput);
      totalGrabAttempts += telemetry.grabAttempts;
      results.push(
        `seed ${seed}: ${sim.result} in ${(sim.elapsedTicks / 60).toFixed(1)}s, ` +
        `Guan HP ${sim.guan.hp}, best combo ${sim.bestCombo}, telemetry ${JSON.stringify(telemetry)}`,
      );
      expect(sim.result).toBe("win");
      const secs = sim.elapsedTicks / 60;
      expect(secs).toBeGreaterThan(45);
      expect(secs).toBeLessThan(260);
    }
    expect(totalGrabAttempts).toBeGreaterThan(0);
    console.log(results.join("\n"));
  }, 60000);

  it("a reaction-delayed imperfect bot still resolves the duel by winning", () => {
    const results: string[] = [];
    for (const seed of [7, 42, 1234]) {
      const { sim, telemetry } = runFight(seed, () => {
        const bot = new DelayedBot();
        return (s) => bot.next(s);
      });
      results.push(
        `delayed seed ${seed}: ${sim.result} in ${(sim.elapsedTicks / 60).toFixed(1)}s, ` +
        `Guan HP ${sim.guan.hp}, best combo ${sim.bestCombo}, telemetry ${JSON.stringify(telemetry)}`,
      );
      console.log(results[results.length - 1]);
      expect(sim.result).toBe("win");
      const secs = sim.elapsedTicks / 60;
      expect(secs).toBeGreaterThan(45);
      expect(secs).toBeLessThan(280);
    }
    console.log(results.join("\n"));
  }, 60000);
});
