/**
 * Lü Bu boss AI. Produces one InputFrame per tick for the simulation.
 * Three phases (requirements.md sec.4): each phase keeps the earlier moves.
 *  >60% HP: approach, Broad Swing, brief Guard, straight Rolling Rush.
 *  30-60% : + Grab and Throw at close range vs a vulnerable grounded Guan Yu.
 *  <30%   : + Spinning Breakaway under pressure, shorter idle gaps.
 */
import {
  DuelSim, EMPTY_INPUT, InputFrame, MoveId, MOVES,
} from "./sim";

const IDLE_GAP: Record<number, [number, number]> = {
  1: [45, 85],
  2: [36, 66],
  3: [20, 42],
};

export interface MoveChoiceContext {
  phase: 1 | 2 | 3;
  dx: number; // signed, guan.x - lu.x
  dz: number; // absolute
  guanVulnerableGrounded: boolean;
  pressure: number; // hits Lü took in the recent window
  history: MoveId[]; // last chosen moves, most recent last
}

/** Weighted eligible-move list; exported for tests. */
export function eligibleMoves(ctx: MoveChoiceContext): { move: MoveId; weight: number }[] {
  const adx = Math.abs(ctx.dx);
  const list: { move: MoveId; weight: number }[] = [];
  if (adx <= 155 && ctx.dz <= 32) list.push({ move: "swing", weight: 5 });
  if (adx <= 200) list.push({ move: "guard", weight: 2 });
  if (adx >= 165 && ctx.dz <= 65) list.push({ move: "rush", weight: 4 });
  if (ctx.phase >= 2 && adx <= 68 && ctx.dz <= 17 && ctx.guanVulnerableGrounded) {
    list.push({ move: "grab", weight: 4 });
  }
  if (ctx.phase >= 3 && ctx.pressure >= 2 && adx <= 125 && ctx.dz <= 36) {
    list.push({ move: "spin", weight: 5 });
  }
  // Never three consecutive uses of one move.
  const h = ctx.history;
  if (h.length >= 2 && h[h.length - 1] === h[h.length - 2]) {
    return list.filter((e) => e.move !== h[h.length - 1]);
  }
  return list;
}

export function chooseMove(ctx: MoveChoiceContext, rng: () => number): MoveId | null {
  const list = eligibleMoves(ctx);
  if (list.length === 0) return null;
  const total = list.reduce((s, e) => s + e.weight, 0);
  let r = rng() * total;
  for (const e of list) {
    r -= e.weight;
    if (r <= 0) return e.move;
  }
  return list[list.length - 1].move;
}

const GUARD_REACT_CHANCE: Record<number, number> = { 1: 0.35, 2: 0.42, 3: 0.5 };

export class LuBuAI {
  history: MoveId[] = [];
  private nextDecisionTick = 0;
  private spinReadyTick = 0;
  private lastReactedStartTick = -1;

  reset(): void {
    this.history = [];
    this.nextDecisionTick = 0;
    this.spinReadyTick = 0;
    this.lastReactedStartTick = -1;
  }

  next(sim: DuelSim): InputFrame {
    const lu = sim.lu;
    const guan = sim.guan;
    if (sim.state !== "fighting" || lu.mode !== "free" || lu.y > 0) return EMPTY_INPUT;
    const rng = sim.rng;
    const phase = sim.phase;
    const dx = guan.x - lu.x;
    const dz = Math.abs(guan.z - lu.z);
    const pressure = lu.hitsTakenTicks.filter((t) => sim.tick - t < 100).length;

    const commit = (move: MoveId): InputFrame => {
      this.history = [...this.history.slice(-4), move];
      const [lo, hi] = IDLE_GAP[phase];
      const gap = lo + Math.floor(rng() * (hi - lo));
      this.nextDecisionTick = sim.tick + MOVES[move].duration + gap;
      if (move === "spin") this.spinReadyTick = sim.tick + 320;
      return { ...EMPTY_INPUT, intent: move };
    };

    // Spinning Breakaway breaks pressure the moment he is free again.
    if (phase >= 3 && pressure >= 3 && sim.tick >= this.spinReadyTick &&
        Math.abs(dx) <= 125 && dz <= 36 && rng() < 0.75) {
      return commit("spin");
    }

    // Brief reactive Guard against an incoming frontal attack.
    const ga = guan.action;
    if (guan.mode === "action" && ga && ga.move.damage > 0 && !ga.move.airAttack &&
        ga.t < 4 && ga.startTick !== this.lastReactedStartTick &&
        Math.abs(dx) <= 165 && dz <= 30 && (dx * lu.facing) > 0) {
      this.lastReactedStartTick = ga.startTick;
      if (rng() < GUARD_REACT_CHANCE[phase]) return commit("guard");
    }

    if (sim.tick >= this.nextDecisionTick) {
      const move = chooseMove({
        phase, dx, dz,
        guanVulnerableGrounded: sim.canBeGrabbed(guan),
        pressure, history: this.history,
      }, rng);
      if (move) {
        if (move === "spin" && sim.tick < this.spinReadyTick) {
          // spin on cooldown: fall through to approach
        } else {
          return commit(move);
        }
      }
      // Nothing eligible: re-check soon, keep closing distance.
      this.nextDecisionTick = sim.tick + 12;
    }

    // Approach: close x to striking distance, align depth lane.
    const mx = Math.abs(dx) > 98 ? (Math.sign(dx) as -1 | 1) : 0;
    const mz = dz > 10 ? (Math.sign(guan.z - lu.z) as -1 | 1) : 0;
    return { ...EMPTY_INPUT, mx, mz };
  }
}
