import { describe, expect, it } from "vitest";
import { DuelSim, EMPTY_INPUT, InputFrame, mulberry32 } from "../src/combat/sim";
import { LuBuAI } from "../src/combat/ai";

/** A deliberately simple "practiced player" policy: approach, align lanes,
 *  strike in range, sidestep the rush lane, evade grabs/spins, punish. */
function botInput(sim: DuelSim): InputFrame {
  const g = sim.guan, l = sim.lu;
  const frame: InputFrame = { ...EMPTY_INPUT };
  if (g.mode !== "free") return frame;
  const dx = l.x - g.x;
  const dz = l.z - g.z;
  const luMove = l.mode === "action" ? l.action?.move.id : null;
  const luPhase = sim.actionPhase(l);

  // Evade committed attacks by leaving the depth lane / range.
  if (luMove === "rush" && luPhase !== "recover") {
    frame.mz = dz >= 0 ? -1 : 1;
    if (g.z <= 4) frame.mz = 1;
    if (g.z >= 136) frame.mz = -1;
    return frame;
  }
  if ((luMove === "grab" || luMove === "spin") && luPhase !== "recover") {
    frame.mx = dx > 0 ? -1 : 1;
    frame.mz = dz >= 0 ? -1 : 1;
    return frame;
  }
  if (luMove === "swing" && luPhase === "windup" && Math.abs(dx) < 150) {
    frame.mz = g.z < 70 ? 1 : -1; // step off the swing lane
    return frame;
  }

  const inRange = Math.abs(dx) <= 72 && Math.abs(dz) <= 18;
  if (inRange) {
    // Dragon Burst occasionally when healthy and Lü Bu is mid-recovery.
    if (g.hp > 45 && luPhase === "recover" && sim.rng() < 0.3) {
      return { ...frame, j: true, k: true, jPressed: true, kPressed: true };
    }
    frame.j = true; frame.jPressed = true;
    return frame;
  }
  frame.mx = (Math.abs(dx) > 62 ? Math.sign(dx) : 0) as -1 | 0 | 1;
  frame.mz = (Math.abs(dz) > 8 ? Math.sign(dz) : 0) as -1 | 0 | 1;
  return frame;
}

describe("duel balance", () => {
  it("a competent bot wins in a reasonable time without a time limit", () => {
    const results: string[] = [];
    for (const seed of [7, 42, 1234]) {
      const sim = new DuelSim(mulberry32(seed));
      const ai = new LuBuAI();
      sim.start();
      const maxTicks = 60 * 300;
      let t = 0;
      while (sim.state === "fighting" && t < maxTicks) {
        sim.step(botInput(sim), ai.next(sim));
        t++;
      }
      results.push(`seed ${seed}: ${sim.result} in ${(sim.elapsedTicks / 60).toFixed(1)}s, Guan HP ${sim.guan.hp}, best combo ${sim.bestCombo}`);
      expect(sim.result).toBe("win");
      const secs = sim.elapsedTicks / 60;
      expect(secs).toBeGreaterThan(45);
      expect(secs).toBeLessThan(260);
    }
    console.log(results.join("\n"));
  }, 60000);
});
