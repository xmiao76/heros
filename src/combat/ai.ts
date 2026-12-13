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
  /** False when a damaging move would certainly whiff (down/protected/high). */
  targetHittable?: boolean;
  pressure: number; // hits Lü took in the recent window
  history: MoveId[]; // last chosen moves, most recent last
}

export function repeatedMove(history: MoveId[]): MoveId | null {
  return history.length >= 2 && history[history.length - 1] === history[history.length - 2]
    ? history[history.length - 1]
    : null;
}

/** Distance at which approach gives way to the selected move's own range. */
export function approachStopDistance(
  phase: 1 | 2 | 3,
  dz: number,
  guanVulnerableGrounded: boolean,
): number {
  // Phase 2+ must deliberately enter the grab's 64px reach; stopping at the
  // old 98px striking distance made an organic grab almost impossible.
  return phase >= 2 && dz <= 20 && guanVulnerableGrounded ? 54 : 98;
}

/** Weighted eligible-move list; exported for tests. */
export function eligibleMoves(ctx: MoveChoiceContext): { move: MoveId; weight: number }[] {
  const adx = Math.abs(ctx.dx);
  const distance = Math.hypot(ctx.dx, ctx.dz);
  const hittable = ctx.targetHittable !== false;
  const list: { move: MoveId; weight: number }[] = [];
  if (hittable && adx <= MOVES.swing.rangeX + 9 && ctx.dz <= MOVES.swing.rangeZ) {
    list.push({ move: "swing", weight: 5 });
  }
  if (adx <= 200) list.push({ move: "guard", weight: 2 });
  if (hittable && distance >= 165 && distance <= 340 && ctx.dz <= 65) {
    list.push({ move: "rush", weight: 4 });
  }
  if (ctx.phase >= 2 && adx <= 68 && ctx.dz <= 17 && ctx.guanVulnerableGrounded) {
    list.push({ move: "grab", weight: 4 });
  }
  if (
    ctx.phase >= 3 && hittable && ctx.pressure >= 2 &&
    adx <= MOVES.spin.rangeX && ctx.dz <= MOVES.spin.rangeZ
  ) {
    list.push({ move: "spin", weight: 5 });
  }
  const repeated = repeatedMove(ctx.history);
  return repeated ? list.filter((e) => e.move !== repeated) : list;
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
  private guardReadyTick = 0;
  private lastReactedStartTick = -1;

  reset(): void {
    this.history = [];
    this.nextDecisionTick = 0;
    this.spinReadyTick = 0;
    this.guardReadyTick = 0;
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
    const targetHittable = !sim.isProtected(guan) && guan.y <= 30;
    const guanVulnerableGrounded = sim.canBeGrabbed(guan);

    // Horizontal movement is the only way the simulation changes facing.
    // Spend one approach tick turning before committing a frontal move;
    // otherwise a player who jumps/dashes behind Lü Bu can strand him
    // attacking empty air indefinitely.
    if (dx !== 0) {
      const desiredFacing = Math.sign(dx) as -1 | 1;
      if (lu.facing !== desiredFacing) {
        return {
          ...EMPTY_INPUT,
          mx: desiredFacing,
          mz: dz > 10 ? (Math.sign(guan.z - lu.z) as -1 | 1) : 0,
        };
      }
    }

    const forbidden = repeatedMove(this.history);
    const canUse = (move: MoveId): boolean => move !== forbidden;
    const commit = (move: MoveId): InputFrame => {
      this.history = [...this.history.slice(-4), move];
      const [lo, hi] = IDLE_GAP[phase];
      const gap = lo + Math.floor(rng() * (hi - lo));
      this.nextDecisionTick = sim.tick + MOVES[move].duration + gap;
      if (move === "spin") this.spinReadyTick = sim.tick + 320;
      if (move === "guard") this.guardReadyTick = sim.tick + 90;
      return { ...EMPTY_INPUT, intent: move };
    };

    // Spinning Breakaway breaks pressure the moment he is free again.
    if (phase >= 3 && canUse("spin") && targetHittable && pressure >= 3 &&
        sim.tick >= this.spinReadyTick &&
        Math.abs(dx) <= MOVES.spin.rangeX && dz <= MOVES.spin.rangeZ && rng() < 0.75) {
      return commit("spin");
    }

    // Brief reactive Guard against an incoming frontal attack.
    const ga = guan.action;
    if (canUse("guard") && sim.tick >= this.guardReadyTick &&
        guan.mode === "action" && ga && ga.move.damage > 0 && !ga.move.airAttack &&
        ga.t < 4 && ga.startTick !== this.lastReactedStartTick &&
        Math.abs(dx) <= 165 && dz <= 30 && (dx * lu.facing) > 0) {
      this.lastReactedStartTick = ga.startTick;
      if (rng() < GUARD_REACT_CHANCE[phase]) return commit("guard");
    }

    if (sim.tick >= this.nextDecisionTick) {
      const move = chooseMove({
        phase, dx, dz,
        guanVulnerableGrounded,
        targetHittable,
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

    // Approach: close x to striking distance (or true grab range in phase
    // 2+), and align the depth lane.
    const stopDistance = approachStopDistance(phase, dz, guanVulnerableGrounded);
    const mx = Math.abs(dx) > stopDistance ? (Math.sign(dx) as -1 | 1) : 0;
    const mz = dz > 10 ? (Math.sign(guan.z - lu.z) as -1 | 1) : 0;
    return { ...EMPTY_INPUT, mx, mz };
  }
}
