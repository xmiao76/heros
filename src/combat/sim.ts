/**
 * Deterministic 60 Hz combat simulation for Duel on Huarong Road.
 * Pure TypeScript: no Phaser, no DOM. Rendering reads state; the game
 * (this module) controls movement, collisions and damage.
 */

export const TICK_HZ = 60;
export const ARENA = { minX: -540, maxX: 540, minZ: 0, maxZ: 140 } as const;
const GRAVITY = 0.55;
const JUMP_VY = 10.5;
const BODY_W = 36; // body separation on the ground plane
const GROUND_HIT_MAX_Y = 30; // ground attacks whiff above this jump height

export type FighterId = "guan" | "lu";
export type MoveId =
  | "chain1" | "chain2" | "chain3" | "chain4"
  | "dash" | "shoulder" | "jumpKick" | "burst"
  | "swing" | "guard" | "rush" | "grab" | "grabHold" | "spin";

export interface InputFrame {
  mx: -1 | 0 | 1;
  mz: -1 | 0 | 1;
  j: boolean; k: boolean;
  jPressed: boolean; kPressed: boolean;
  dash: -1 | 0 | 1; // edge event from double-tap detection
  intent?: MoveId; // boss AI move choice (player input never sets this)
}
export const EMPTY_INPUT: InputFrame = {
  mx: 0, mz: 0, j: false, k: false, jPressed: false, kPressed: false, dash: 0,
};

export interface PoseSegment { until: number; pose: string }
export interface MoveDef {
  id: MoveId;
  duration: number;
  activeStart: number; activeEnd: number; // ticks, [start, end)
  damage: number;
  rangeX: number; rangeZ: number;
  bothSides?: boolean;
  airAttack?: boolean;
  knockdown?: boolean;
  hitstun: number;
  pushback: number;
  /** facing-relative forward velocity windows */
  vel?: { from: number; to: number; vx: number }[];
  invulnActive?: boolean; // Dragon Burst: fully protected while active
  armorWindow?: { from: number; to: number }; // takes damage but is not interrupted
  poses: PoseSegment[];
}

const P = (pose: string, until: number): PoseSegment => ({ pose, until });

export const MOVES: Record<MoveId, MoveDef> = {
  // Guan Yu's guandao chain: horizontal slash, spinning reverse slash, kick,
  // overhead chop. Preparation poses differ so each hit reads from motion.
  chain1: {
    id: "chain1", duration: 22, activeStart: 7, activeEnd: 11, damage: 5,
    rangeX: 112, rangeZ: 22, hitstun: 16, pushback: 1.6,
    vel: [{ from: 4, to: 10, vx: 1.7 }],
    poses: [P("stride", 7), P("punch", 15), P("idle", 22)],
  },
  chain2: {
    id: "chain2", duration: 22, activeStart: 7, activeEnd: 11, damage: 5,
    rangeX: 112, rangeZ: 22, hitstun: 16, pushback: 1.6,
    vel: [{ from: 4, to: 10, vx: 1.7 }],
    poses: [P("chop", 7), P("spin", 15), P("idle", 22)],
  },
  chain3: {
    id: "chain3", duration: 26, activeStart: 9, activeEnd: 14, damage: 6,
    rangeX: 96, rangeZ: 22, hitstun: 18, pushback: 2.0,
    vel: [{ from: 5, to: 12, vx: 1.5 }],
    poses: [P("idle", 9), P("kick", 18), P("idle", 26)],
  },
  chain4: {
    id: "chain4", duration: 32, activeStart: 11, activeEnd: 16, damage: 8,
    rangeX: 114, rangeZ: 24, hitstun: 18, pushback: 3.4, knockdown: true,
    vel: [{ from: 6, to: 13, vx: 1.6 }],
    poses: [P("stride", 11), P("chop", 21), P("idle", 32)],
  },
  dash: {
    id: "dash", duration: 13, activeStart: 99, activeEnd: 99, damage: 0,
    rangeX: 0, rangeZ: 0, hitstun: 0, pushback: 0,
    poses: [P("stride", 13)],
  },
  shoulder: {
    id: "shoulder", duration: 24, activeStart: 4, activeEnd: 12, damage: 6,
    rangeX: 62, rangeZ: 22, hitstun: 18, pushback: 4.2,
    vel: [{ from: 0, to: 12, vx: 6.4 }],
    poses: [P("stride", 4), P("punch", 16), P("idle", 24)],
  },
  jumpKick: {
    id: "jumpKick", duration: 22, activeStart: 4, activeEnd: 18, damage: 7,
    rangeX: 92, rangeZ: 24, hitstun: 16, pushback: 3.0, knockdown: true,
    airAttack: true,
    poses: [P("kick", 22)],
  },
  burst: {
    id: "burst", duration: 36, activeStart: 8, activeEnd: 26, damage: 9,
    rangeX: 106, rangeZ: 30, hitstun: 16, pushback: 4.0, knockdown: true,
    bothSides: true, invulnActive: true,
    poses: [P("chop", 8), P("spin", 28), P("idle", 36)],
  },
  swing: {
    id: "swing", duration: 58, activeStart: 21, activeEnd: 27, damage: 12,
    rangeX: 140, rangeZ: 24, hitstun: 20, pushback: 3.2,
    vel: [{ from: 17, to: 27, vx: 0.9 }],
    poses: [P("guard", 17), P("swing", 35), P("idle", 58)],
  },
  guard: {
    id: "guard", duration: 42, activeStart: 99, activeEnd: 99, damage: 0,
    rangeX: 0, rangeZ: 0, hitstun: 0, pushback: 0,
    poses: [P("guard", 42)],
  },
  rush: {
    id: "rush", duration: 96, activeStart: 30, activeEnd: 58, damage: 14,
    rangeX: 64, rangeZ: 24, hitstun: 18, pushback: 3.6, knockdown: true,
    poses: [P("guard", 18), P("charge", 58), P("stride", 96)],
  },
  grab: {
    id: "grab", duration: 56, activeStart: 14, activeEnd: 18, damage: 0,
    rangeX: 64, rangeZ: 18, hitstun: 0, pushback: 0,
    vel: [{ from: 8, to: 16, vx: 1.4 }],
    poses: [P("guard", 10), P("grab", 26), P("idle", 56)],
  },
  grabHold: {
    id: "grabHold", duration: 38, activeStart: 99, activeEnd: 99, damage: 0,
    rangeX: 0, rangeZ: 0, hitstun: 0, pushback: 0,
    poses: [P("grab", 22), P("swing", 38)],
  },
  spin: {
    id: "spin", duration: 84, activeStart: 18, activeEnd: 36, damage: 10,
    rangeX: 112, rangeZ: 28, hitstun: 16, pushback: 4.4, knockdown: true,
    bothSides: true, armorWindow: { from: 6, to: 36 },
    poses: [P("guard", 14), P("spin", 40), P("hurt", 58), P("idle", 84)],
  },
};

export const CHAIN: MoveId[] = ["chain1", "chain2", "chain3", "chain4"];

const FIGHTER_MOVES: Record<FighterId, ReadonlySet<MoveId>> = {
  guan: new Set([...CHAIN, "dash", "shoulder", "jumpKick", "burst"]),
  lu: new Set(["swing", "guard", "rush", "grab", "grabHold", "spin"]),
};

export type FighterMode =
  | "free" | "action" | "stun" | "down" | "getup" | "grabbed" | "thrown" | "ko";

export interface ActionState {
  move: MoveDef;
  t: number;
  startTick: number;
  hitDone: boolean;
  hitConfirmed: boolean;
  wasBlocked: boolean;
  dirX: number; // facing locked at move start
  vx: number; vz: number; // locked absolute velocity (rush)
}

export interface Fighter {
  id: FighterId;
  x: number; z: number;
  y: number; vy: number; vxAir: number; vzAir: number;
  facing: 1 | -1;
  hp: number; maxHp: number;
  mode: FighterMode;
  action: ActionState | null;
  stunT: number;
  downT: number;
  invulnT: number;
  landT: number;
  pushVx: number;
  chainStage: number;
  chainT: number;
  jBufferT: number;
  airAttackUsed: boolean;
  thrownDamage: number;
  vxThrow: number;
  walkT: number;
  walkDistance: number;
  moving: boolean;
  hitsTakenTicks: number[]; // recent-hit history (AI pressure reading)
}

export type SimEventType =
  | "step" | "jump" | "land" | "dash" | "whoosh" | "hit" | "block"
  | "grab" | "throwLand" | "down" | "phase" | "ko" | "burst" | "warning";
export interface SimEvent {
  type: SimEventType;
  who: FighterId;
  move?: MoveId;
  phase?: number;
  x?: number; z?: number;
}

export type DuelState = "ready" | "fighting" | "finished";
export type DuelResult = "win" | "lose" | "draw" | null;

function makeFighter(id: FighterId): Fighter {
  const base: Fighter = {
    id, x: 0, z: 70, y: 0, vy: 0, vxAir: 0, vzAir: 0,
    facing: id === "guan" ? 1 : -1,
    hp: 100, maxHp: 100, mode: "free", action: null,
    stunT: 0, downT: 0, invulnT: 0, landT: 0, pushVx: 0,
    chainStage: 0, chainT: 0, jBufferT: 0,
    airAttackUsed: false, thrownDamage: 0, vxThrow: 0,
    walkT: 0, walkDistance: 0, moving: false, hitsTakenTicks: [],
  };
  if (id === "guan") { base.x = -230; base.hp = base.maxHp = 100; }
  else { base.x = 230; base.hp = base.maxHp = 360; }
  return base;
}

export function phaseForHp(hp: number, maxHp: number): 1 | 2 | 3 {
  const r = hp / maxHp;
  return r > 0.6 ? 1 : r > 0.3 ? 2 : 3;
}

export class DuelSim {
  guan: Fighter = makeFighter("guan");
  lu: Fighter = makeFighter("lu");
  state: DuelState = "ready";
  result: DuelResult = null;
  tick = 0;
  elapsedTicks = 0;
  combo = 0;
  comboTimer = 0;
  bestCombo = 0;
  events: SimEvent[] = [];
  private phasesFired = new Set<number>();

  constructor(public rng: () => number = Math.random) {}

  get phase(): 1 | 2 | 3 { return phaseForHp(Math.max(0, this.lu.hp), this.lu.maxHp); }

  start(): void {
    this.guan = makeFighter("guan");
    this.lu = makeFighter("lu");
    this.state = "fighting";
    this.result = null;
    this.tick = 0;
    this.elapsedTicks = 0;
    this.combo = 0; this.comboTimer = 0; this.bestCombo = 0;
    this.phasesFired.clear();
    this.events = [];
  }

  resetToReady(): void {
    this.start();
    this.state = "ready";
    this.elapsedTicks = 0;
  }

  fighter(id: FighterId): Fighter { return id === "guan" ? this.guan : this.lu; }
  opponentOf(f: Fighter): Fighter { return f.id === "guan" ? this.lu : this.guan; }

  /** Current sprite pose name for rendering. */
  poseOf(f: Fighter): string {
    if (this.state === "finished" && this.result !== "draw" && f.hp > 0) {
      return "victory";
    }
    switch (f.mode) {
      case "ko": case "down": return "down";
      case "getup": return "getup";
      case "grabbed": case "thrown": case "stun": return "hurt";
      case "action": {
        const a = f.action!;
        for (const seg of a.move.poses) if (a.t < seg.until) return seg.pose;
        return a.move.poses[a.move.poses.length - 1].pose;
      }
      default: {
        if (f.y > 0) return "stride";
        if (f.landT > 0) return f.id === "guan" ? "getup" : "idle";
        if (f.moving) return Math.floor(f.walkT / 9) % 2 === 0 ? "stride" : "idle";
        return "idle";
      }
    }
  }

  actionPhase(f: Fighter): "windup" | "active" | "recover" | "none" {
    if (f.mode !== "action" || !f.action) return "none";
    const { move, t } = f.action;
    if (t < move.activeStart) return "windup";
    if (t < move.activeEnd) return "active";
    return "recover";
  }

  /** Is the fighter guarded against a frontal attack right now? */
  isGuarding(f: Fighter): boolean {
    return f.mode === "action" && f.action?.move.id === "guard";
  }

  isProtected(f: Fighter): boolean {
    if (f.invulnT > 0) return true;
    if (f.mode === "down" || f.mode === "getup" || f.mode === "grabbed" || f.mode === "ko") return true;
    if (f.mode === "action" && f.action?.move.invulnActive && this.actionPhase(f) === "active") return true;
    return false;
  }

  canBeGrabbed(f: Fighter): boolean {
    return f.y === 0 && !this.isProtected(f) &&
      (f.mode === "free" || f.mode === "stun" || f.mode === "action");
  }

  startMove(f: Fighter, moveId: MoveId): boolean {
    if (!FIGHTER_MOVES[f.id].has(moveId)) return false;
    const current = f.action?.move.id;
    const legalTransition =
      f.mode === "free" ||
      (f.mode === "action" && current === "dash" && moveId === "shoulder") ||
      (f.mode === "action" && current === "grab" && moveId === "grabHold");
    if (!legalTransition) return false;
    if (f.id === "guan" && !CHAIN.includes(moveId)) {
      f.chainStage = 0;
      f.chainT = 0;
    }
    const move = MOVES[moveId];
    f.mode = "action";
    const a: ActionState = {
      move, t: 0, startTick: this.tick,
      hitDone: false, hitConfirmed: false, wasBlocked: false,
      dirX: f.facing, vx: 0, vz: 0,
    };
    if (moveId === "rush") {
      // Direction locks when the warning begins: straight line to where
      // Guan Yu stands at this tick.
      const opp = this.opponentOf(f);
      const dx = opp.x - f.x, dz = opp.z - f.z;
      const len = Math.max(1, Math.hypot(dx, dz));
      const speed = 10.5;
      a.vx = (dx / len) * speed;
      a.vz = (dz / len) * speed;
      a.dirX = dx >= 0 ? 1 : -1;
      f.facing = a.dirX as 1 | -1;
      this.events.push({ type: "warning", who: f.id, move: moveId });
    }
    if (moveId === "spin" || moveId === "swing" || moveId === "grab") {
      this.events.push({ type: "warning", who: f.id, move: moveId });
    }
    if (moveId === "burst") this.events.push({ type: "burst", who: f.id });
    if (moveId === "dash") this.events.push({ type: "dash", who: f.id, x: f.x, z: f.z });
    f.action = a;
    return true;
  }

  step(gIn: InputFrame, lIn: InputFrame): void {
    this.events = [];
    if (this.state !== "fighting") return;
    this.tick++;
    this.elapsedTicks++;

    this.applyInput(this.guan, gIn);
    this.applyInput(this.lu, lIn);
    this.advance(this.guan);
    this.advance(this.lu);
    this.separateBodies();
    this.resolveGrabSync();
    this.resolveHits();
    this.checkPhases();
    this.checkKO();

    if (this.comboTimer > 0 && --this.comboTimer === 0) this.combo = 0;
    for (const f of [this.guan, this.lu]) {
      if (f.jBufferT > 0) f.jBufferT--;
      if (f.chainT > 0 && --f.chainT === 0) f.chainStage = 0;
      f.hitsTakenTicks = f.hitsTakenTicks.filter((t) => this.tick - t < 120);
    }
  }

  private applyInput(f: Fighter, input: InputFrame): void {
    if (input.jPressed) f.jBufferT = 8;
    // J+K chord takes priority over both individual buttons.
    const burstPressed =
      (input.jPressed && input.k) || (input.kPressed && input.j);

    if (f.mode === "action" && f.action?.move.id === "dash") {
      if (input.jPressed && f.id === "guan") { this.startMove(f, "shoulder"); }
      return;
    }
    if (f.mode !== "free") return;

    const grounded = f.y === 0;
    if (burstPressed && f.id === "guan" && grounded && f.landT === 0) {
      f.jBufferT = 0;
      this.startMove(f, "burst");
      return;
    }
    if (input.intent && grounded && f.landT === 0) {
      this.startMove(f, input.intent);
      return;
    }
    if (!grounded) {
      if (input.jPressed && f.id === "guan" && !f.airAttackUsed) {
        f.airAttackUsed = true;
        f.jBufferT = 0;
        this.startMove(f, "jumpKick");
      }
      return;
    }
    if (f.landT > 0) return;
    if (input.dash !== 0 && f.id === "guan") {
      f.facing = input.dash;
      this.startMove(f, "dash");
      return;
    }
    if (input.kPressed && !input.j) {
      f.vy = JUMP_VY;
      const sp = f.id === "guan" ? 3.0 : 1.8;
      f.vxAir = input.mx * sp;
      f.vzAir = input.mz * 1.2;
      if (input.mx !== 0) f.facing = input.mx;
      this.events.push({ type: "jump", who: f.id });
      return;
    }
    if (f.jBufferT > 0 && f.id === "guan") {
      f.jBufferT = 0;
      this.startMove(f, CHAIN[f.chainStage]);
      return;
    }
    // Walking: horizontal movement sets facing.
    const sx = f.id === "guan" ? 3.1 : 2.1;
    const sz = f.id === "guan" ? 2.0 : 1.45;
    f.moving = input.mx !== 0 || input.mz !== 0;
    if (f.moving) {
      const beforeX = f.x;
      const beforeZ = f.z;
      const beforeDistance = f.walkDistance;
      f.x = Math.min(ARENA.maxX, Math.max(ARENA.minX, f.x + input.mx * sx));
      f.z = Math.min(ARENA.maxZ, Math.max(ARENA.minZ, f.z + input.mz * sz));
      f.walkDistance += Math.hypot(f.x - beforeX, f.z - beforeZ);
      if (input.mx !== 0) f.facing = input.mx;
      f.walkT++;
      if (Math.floor(f.walkDistance / 54) > Math.floor(beforeDistance / 54)) {
        this.events.push({ type: "step", who: f.id, x: f.x, z: f.z });
      }
    }
  }

  private advance(f: Fighter): void {
    if (f.invulnT > 0) f.invulnT--;
    if (f.landT > 0) f.landT--;
    // Residual pushback slide.
    if (f.pushVx !== 0) {
      f.x += f.pushVx;
      f.pushVx *= 0.78;
      if (Math.abs(f.pushVx) < 0.05) f.pushVx = 0;
    }

    switch (f.mode) {
      case "stun":
        if (--f.stunT <= 0) f.mode = "free";
        break;
      case "down":
        if (++f.downT >= 55) {
          f.mode = "getup";
          f.downT = 0;
          f.stunT = 22; // getup duration, counted here
          f.invulnT = 36; // wake-up protection through getup + brief margin
        }
        break;
      case "getup":
        if (--f.stunT <= 0) f.mode = "free";
        break;
      case "grabbed":
        break; // positioned by resolveGrabSync; throw launched there
      case "thrown": {
        f.x += f.vxThrow;
        f.y += f.vy;
        f.vy -= GRAVITY;
        if (f.y <= 0) {
          f.y = 0; f.vy = 0;
          f.hp -= f.thrownDamage; // damage lands exactly once, on landing
          f.thrownDamage = 0;
          f.hitsTakenTicks.push(this.tick);
          this.events.push({ type: "throwLand", who: f.id, x: f.x, z: f.z });
          f.mode = "down"; f.downT = 0;
          if (f.id === "guan") { this.combo = 0; this.comboTimer = 0; }
        }
        break;
      }
      case "action": {
        const a = f.action!;
        a.t++;
        const m = a.move;
        if (m.id === "dash") {
          f.x += a.dirX * 7.2;
          f.walkDistance += 7.2;
        } else if (m.id === "rush") {
          if (a.t >= 30 && a.t < 58) { f.x += a.vx; f.z += a.vz; }
          if (a.t === 30) this.events.push({ type: "whoosh", who: f.id, move: m.id });
        } else if (m.vel) {
          for (const v of m.vel) if (a.t >= v.from && a.t < v.to) f.x += a.dirX * v.vx;
        }
        if (a.t === m.activeStart && m.damage > 0) {
          this.events.push({ type: "whoosh", who: f.id, move: m.id });
        }
        if (a.t >= m.duration) {
          this.endAction(f);
        }
        break;
      }
      default:
        break;
    }

    // Jump physics: ground depth (z) and jump height (y) are independent.
    if ((f.mode === "free" || f.mode === "action") && (f.y > 0 || f.vy > 0)) {
      f.y += f.vy;
      f.vy -= GRAVITY;
      f.x += f.vxAir;
      f.z += f.vzAir;
      if (f.y <= 0) {
        f.y = 0; f.vy = 0; f.vxAir = 0; f.vzAir = 0;
        f.airAttackUsed = false;
        f.landT = 3;
        this.events.push({ type: "land", who: f.id, x: f.x, z: f.z });
        if (f.mode === "action" && f.action?.move.airAttack) this.endAction(f);
      }
    }

    f.x = Math.min(ARENA.maxX, Math.max(ARENA.minX, f.x));
    f.z = Math.min(ARENA.maxZ, Math.max(ARENA.minZ, f.z));
    if (f.mode !== "free") f.moving = f.mode === "action" && f.action?.move.id === "dash";
  }

  private endAction(f: Fighter): void {
    const a = f.action;
    f.action = null;
    if (f.mode === "action") f.mode = "free";
    if (!a) return;
    if (f.id === "guan" && CHAIN.includes(a.move.id)) {
      if (a.hitConfirmed) {
        const idx = CHAIN.indexOf(a.move.id);
        if (idx >= 3) { f.chainStage = 0; f.chainT = 0; }
        else { f.chainStage = idx + 1; f.chainT = 28; }
      } else {
        f.chainStage = 0; // a miss or a block breaks the chain
        f.chainT = 0;
      }
    }
  }

  private separateBodies(): void {
    const a = this.guan, b = this.lu;
    if (a.mode === "grabbed" || b.mode === "grabbed") return;
    if (a.mode === "down" || b.mode === "down" || a.mode === "ko" || b.mode === "ko") return;
    if (a.y > 40 || b.y > 40) return;
    const dz = Math.abs(a.z - b.z);
    const dx = b.x - a.x;
    if (dz < 20 && Math.abs(dx) < BODY_W) {
      const push = (BODY_W - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
      a.x -= push; b.x += push;
      a.x = Math.min(ARENA.maxX, Math.max(ARENA.minX, a.x));
      b.x = Math.min(ARENA.maxX, Math.max(ARENA.minX, b.x));
    }
  }

  /** Grab hold / throw launch, keeps both fighters in sync. */
  private resolveGrabSync(): void {
    const lu = this.lu, g = this.guan;
    if (g.mode !== "grabbed") return;
    g.x = lu.x + lu.facing * 44;
    g.z = lu.z;
    g.facing = (lu.facing * -1) as 1 | -1;
    if (lu.mode === "action" && lu.action?.move.id === "grabHold" && lu.action.t >= 22) {
      g.mode = "thrown";
      g.vxThrow = lu.facing * 5.6;
      g.vy = 8.0;
      g.y = 1;
      g.thrownDamage = 16;
    }
  }

  private inHitRange(atk: Fighter, def: Fighter, move: MoveDef): boolean {
    if (Math.abs(atk.z - def.z) > move.rangeZ) return false;
    const fwd = (def.x - atk.x) * (atk.action?.dirX ?? atk.facing);
    if (move.bothSides) {
      if (Math.abs(def.x - atk.x) > move.rangeX) return false;
    } else if (fwd <= 0 || fwd > move.rangeX) return false;
    // Height is checked separately from ground depth.
    if (move.airAttack) return def.y < 95 || Math.abs(atk.y - def.y) < 70;
    return def.y <= GROUND_HIT_MAX_Y;
  }

  private resolveHits(): void {
    interface Pending { atk: Fighter; def: Fighter; move: MoveDef; act: ActionState }
    const pending: Pending[] = [];
    let grabConnects = false;

    for (const atk of [this.guan, this.lu]) {
      const def = this.opponentOf(atk);
      if (atk.mode !== "action" || !atk.action) continue;
      const a = atk.action;
      if (a.hitDone) continue;
      if (a.t < a.move.activeStart || a.t >= a.move.activeEnd) continue;
      if (a.move.id === "grab") {
        if (this.canBeGrabbed(def) && this.inHitRange(atk, def, a.move)) grabConnects = true;
        continue;
      }
      if (a.move.damage <= 0) continue;
      if (!this.inHitRange(atk, def, a.move)) continue;
      if (this.isProtected(def) && !this.isGuarding(def)) continue; // whiffs through
      pending.push({ atk, def, move: a.move, act: a });
    }

    // All collected hits apply simultaneously (so a same-tick trade can draw),
    // even when an earlier hit in this loop cancels the other fighter's action.
    let burstPaidHit = false;
    for (const { atk, def, move, act: a } of pending) {
      a.hitDone = true; // each attack window deals damage once
      const frontal = (atk.x - def.x) * def.facing > 0;
      if (this.isGuarding(def) && frontal) {
        a.wasBlocked = true;
        def.pushVx += atk.facing * 1.4;
        this.events.push({ type: "block", who: def.id, move: move.id, x: def.x, z: def.z });
        continue;
      }
      a.hitConfirmed = true;
      def.hp -= move.damage;
      def.hitsTakenTicks.push(this.tick);
      this.events.push({ type: "hit", who: def.id, move: move.id, x: def.x, z: def.z });

      if (atk.id === "guan") {
        this.combo++;
        this.comboTimer = 100;
        this.bestCombo = Math.max(this.bestCombo, this.combo);
        if (move.id === "burst") burstPaidHit = true;
      } else {
        this.combo = 0; this.comboTimer = 0;
        def.chainStage = 0; def.chainT = 0;
      }

      const armorWindow = def.action?.move.armorWindow;
      const armored = def.mode === "action" && !!armorWindow &&
        def.action!.t >= armorWindow.from && def.action!.t < armorWindow.to;
      const pushDir = move.bothSides
        ? (def.x >= atk.x ? 1 : -1)
        : a.dirX;
      def.pushVx += pushDir * move.pushback;
      if (!armored) {
        def.action = null;
        if (move.knockdown || def.y > 0) {
          def.mode = "down"; def.downT = 0; def.y = 0; def.vy = 0; def.vxAir = 0;
          this.events.push({ type: "down", who: def.id, x: def.x, z: def.z });
        } else {
          def.mode = "stun"; def.stunT = move.hitstun;
        }
      }
    }

    // Dragon Burst life cost: only on a confirmed hit, once, never below 1 HP.
    if (burstPaidHit && this.guan.hp > 0) {
      const cost = Math.min(5, Math.max(0, this.guan.hp - 1));
      this.guan.hp -= cost;
    }

    const g = this.guan, lu = this.lu;
    const grabStillValid =
      grabConnects &&
      lu.hp > 0 &&
      lu.mode === "action" &&
      lu.action?.move.id === "grab" &&
      this.canBeGrabbed(g) &&
      this.inHitRange(lu, g, lu.action.move);
    if (grabStillValid) {
      g.mode = "grabbed";
      g.action = null; g.vy = 0; g.y = 0;
      g.chainStage = 0; g.chainT = 0;
      lu.action!.hitDone = true;
      this.startMove(lu, "grabHold");
      this.events.push({ type: "grab", who: "lu", x: g.x, z: g.z });
    }
  }

  private checkPhases(): void {
    const p = this.phase;
    if (p >= 2 && !this.phasesFired.has(2)) {
      this.phasesFired.add(2);
      this.events.push({ type: "phase", who: "lu", phase: 2 });
    }
    if (p >= 3 && !this.phasesFired.has(3)) {
      this.phasesFired.add(3);
      this.events.push({ type: "phase", who: "lu", phase: 3 });
    }
  }

  private checkKO(): void {
    const gDown = this.guan.hp <= 0;
    const lDown = this.lu.hp <= 0;
    if (!gDown && !lDown) return;
    this.state = "finished";
    this.result = gDown && lDown ? "draw" : lDown ? "win" : "lose";
    for (const f of [this.guan, this.lu]) {
      f.action = null;
      f.mode = f.hp <= 0 ? "ko" : "free";
      f.y = Math.max(0, f.y); f.vy = 0;
      if (f.mode === "ko") f.y = 0;
    }
    this.events.push({ type: "ko", who: gDown ? "guan" : "lu" });
  }
}

/** Small deterministic RNG for tests / reproducible AI. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
