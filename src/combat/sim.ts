// Deterministic 60 Hz duel simulation. Pure and renderer-free:
// the scene feeds held-key frames, the sim derives presses, double-taps,
// timing windows, damage, AI and outcomes. Same seed + same input frames
// => same trace, at any render rate (tested).
import { createAiMemory, decide, phaseOf, recordMove, type AiMemory } from './ai';

export const TICK = 1 / 60;
export const ARENA = { minX: 80, maxX: 1200, minZ: 0, maxZ: 150 };
export const GUAN_MAX_HP = 120;
export const LU_MAX_HP = 340; // tuned at G3 against the scripted pacing bot

export interface InputFrame {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  j: boolean;
  k: boolean;
}
export const NO_INPUT: InputFrame = { left: false, right: false, up: false, down: false, j: false, k: false };

export type FighterId = 'guan' | 'lu';
export type FighterState = 'free' | 'move' | 'hurt' | 'down' | 'getup' | 'grabbed' | 'thrown' | 'dead';

export interface MoveDef {
  duration: number;
  /** inclusive tick window (move-local) during which the attack can connect */
  activeStart: number;
  activeEnd: number;
  damage: number;
  /** forward reach: target centre must be within [reachMin, reachMax] in front (or both sides) */
  reachMin: number;
  reachMax: number;
  bothSides?: boolean;
  dzTolerance: number;
  /** target jump height must be <= this to be hit (ground attacks whiff over jumps) */
  maxTargetY: number;
  knockdown?: boolean;
  push: number;
  /** ticks of forward travel speed applied while in [travelStart, travelEnd] */
  travelSpeed?: number;
  travelStart?: number;
  travelEnd?: number;
  /** armor window: damage is taken but the move is not interrupted */
  armorStart?: number;
  armorEnd?: number;
  warn?: boolean;
}

export const MOVES: Record<string, MoveDef> = {
  // Guan Yu
  slash1: { duration: 26, activeStart: 11, activeEnd: 14, damage: 5, reachMin: 20, reachMax: 160, dzTolerance: 24, maxTargetY: 60, push: 6, travelSpeed: 1.2, travelStart: 9, travelEnd: 14 },
  slash2: { duration: 26, activeStart: 11, activeEnd: 14, damage: 5, reachMin: 20, reachMax: 160, dzTolerance: 24, maxTargetY: 60, push: 6, travelSpeed: 1.2, travelStart: 9, travelEnd: 14 },
  slash3: { duration: 28, activeStart: 12, activeEnd: 15, damage: 6, reachMin: 20, reachMax: 165, dzTolerance: 24, maxTargetY: 60, push: 8, travelSpeed: 1.4, travelStart: 10, travelEnd: 15 },
  slash4: { duration: 34, activeStart: 13, activeEnd: 17, damage: 8, reachMin: 20, reachMax: 170, dzTolerance: 26, maxTargetY: 60, push: 14, knockdown: true, travelSpeed: 1.6, travelStart: 11, travelEnd: 17 },
  dash: { duration: 16, activeStart: 99, activeEnd: 98, damage: 0, reachMin: 0, reachMax: 0, dzTolerance: 0, maxTargetY: 0, push: 0, travelSpeed: 7.5, travelStart: 0, travelEnd: 13 },
  shoulder: { duration: 26, activeStart: 3, activeEnd: 11, damage: 7, reachMin: 0, reachMax: 95, dzTolerance: 24, maxTargetY: 55, push: 18, travelSpeed: 6.5, travelStart: 0, travelEnd: 11 },
  jumpkick: { duration: 60, activeStart: 3, activeEnd: 40, damage: 8, reachMin: 0, reachMax: 105, dzTolerance: 24, maxTargetY: 130, push: 12 },
  burst: { duration: 38, activeStart: 10, activeEnd: 25, damage: 12, reachMin: 0, reachMax: 125, bothSides: true, dzTolerance: 30, maxTargetY: 70, push: 16, knockdown: true, armorStart: 3, armorEnd: 26 },
  // Lü Bu
  swing: { duration: 54, activeStart: 32, activeEnd: 37, damage: 11, reachMin: 25, reachMax: 185, dzTolerance: 26, maxTargetY: 65, push: 12, warn: true, travelSpeed: 0.8, travelStart: 29, travelEnd: 37 },
  guard: { duration: 32, activeStart: 99, activeEnd: 98, damage: 0, reachMin: 0, reachMax: 0, dzTolerance: 0, maxTargetY: 0, push: 0, warn: true },
  rushWarn: { duration: 20, activeStart: 99, activeEnd: 98, damage: 0, reachMin: 0, reachMax: 0, dzTolerance: 0, maxTargetY: 0, push: 0, warn: true },
  // reachMax reflects the halberd held forward in the rush frames. Measured
  // from tick-stepped screenshots (docs/screenshots/g2/rush-contact/):
  // the crescent blade reaches the target's torso when the centre gap
  // closes to ~172 (one tick of travel before the previous 165 threshold),
  // so 175 makes damage land on the body-contact tick itself.
  rush: { duration: 30, activeStart: 0, activeEnd: 29, damage: 10, reachMin: 0, reachMax: 175, dzTolerance: 26, maxTargetY: 50, push: 16, knockdown: true },
  rushRecover: { duration: 24, activeStart: 99, activeEnd: 98, damage: 0, reachMin: 0, reachMax: 0, dzTolerance: 0, maxTargetY: 0, push: 0 },
  grab: { duration: 20, activeStart: 13, activeEnd: 17, damage: 0, reachMin: 0, reachMax: 72, dzTolerance: 18, maxTargetY: 0, push: 0, warn: true },
  grabHold: { duration: 30, activeStart: 99, activeEnd: 98, damage: 0, reachMin: 0, reachMax: 0, dzTolerance: 0, maxTargetY: 0, push: 0 },
  grabMiss: { duration: 28, activeStart: 99, activeEnd: 98, damage: 0, reachMin: 0, reachMax: 0, dzTolerance: 0, maxTargetY: 0, push: 0 },
  // activeStart aligned to the final spin clip: the halberd reaches its
  // full horizontal sweep at atlas frame lu/spin/5 (ticks 20-23).
  spin: { duration: 62, activeStart: 21, activeEnd: 34, damage: 9, reachMin: 0, reachMax: 135, bothSides: true, dzTolerance: 30, maxTargetY: 65, push: 14, warn: true, armorStart: 6, armorEnd: 36 },
};

const GUAN_MOVES = new Set(['slash1', 'slash2', 'slash3', 'slash4', 'dash', 'shoulder', 'jumpkick', 'burst']);
const LU_MOVES = new Set(['swing', 'guard', 'rushWarn', 'rush', 'rushRecover', 'grab', 'grabHold', 'grabMiss', 'spin']);

export interface Fighter {
  id: FighterId;
  x: number;
  z: number;
  y: number;
  vy: number;
  vxAir: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  state: FighterState;
  moveId: string | null;
  moveT: number;
  hasHit: boolean;
  hitConnected: boolean;
  burstCostPaid: boolean;
  stateT: number;
  wakeProtect: number;
  /** Guan chain: next slash index (1..4) and remaining window ticks */
  chainStage: number;
  chainWindow: number;
  prevInput: InputFrame;
  lastTapLeft: number;
  lastTapRight: number;
  walkPhase: number;
  /** rush locking: target point, velocity vector and facing, all frozen
   *  when the warning begins (§4) */
  lockedX: number;
  lockedZ: number;
  lockedVx: number;
  lockedVz: number;
  lockedFacing: 1 | -1;
  /** thrown arc */
  throwVx: number;
  throwVz: number;
  pendingLandingDamage: number;
  /** render hint: this knockdown came from a throw landing, so the down
   *  animation should open on its lying frames, not the fall (the fall was
   *  already shown by the thrown arc) */
  landedFromThrow: boolean;
}

export type SimEventType =
  | 'hit' | 'block' | 'whiff' | 'warn' | 'phase' | 'ko' | 'land' | 'jump'
  | 'grab' | 'throwLand' | 'step' | 'dash' | 'burstCost' | 'chainBreak' | 'getup';

export interface SimEvent {
  tick: number;
  type: SimEventType;
  fighter: FighterId;
  move?: string;
  damage?: number;
  x?: number;
  z?: number;
}

export type Outcome = 'fighting' | 'guanWin' | 'luWin' | 'draw';

export interface SimState {
  tick: number;
  guan: Fighter;
  lu: Fighter;
  outcome: Outcome;
  combo: number;
  comboTimer: number;
  bestCombo: number;
  phase: 1 | 2 | 3;
  phase2Fired: boolean;
  phase3Fired: boolean;
  ai: AiMemory;
  rngState: number;
  events: SimEvent[];
}

function mulberry32(seed: number): { state: number; next: () => number } {
  const box = { state: seed >>> 0, next: () => 0 };
  box.next = () => {
    box.state = (box.state + 0x6d2b79f5) >>> 0;
    let t = box.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return box;
}

function makeFighter(id: FighterId, x: number, facing: 1 | -1): Fighter {
  return {
    id, x, z: 75, y: 0, vy: 0, vxAir: 0, facing,
    hp: id === 'guan' ? GUAN_MAX_HP : LU_MAX_HP,
    maxHp: id === 'guan' ? GUAN_MAX_HP : LU_MAX_HP,
    state: 'free', moveId: null, moveT: 0, hasHit: false, hitConnected: false, burstCostPaid: false,
    stateT: 0, wakeProtect: 0, chainStage: 1, chainWindow: 0,
    prevInput: { ...NO_INPUT }, lastTapLeft: -999, lastTapRight: -999, walkPhase: 0,
    lockedX: 0, lockedZ: 0, lockedVx: 0, lockedVz: 0, lockedFacing: facing, throwVx: 0, throwVz: 0, pendingLandingDamage: 0, landedFromThrow: false,
  };
}

/** Opening positions (§1: "just outside attack range" — the longest reach
 *  in the game is Lü Bu's 185-unit swing, so a 270-unit gap needs roughly
 *  two steps to close). */
export const START_X = { guan: 505, lu: 775 } as const;

export function createSim(seed = 1234567): SimState {
  return {
    tick: 0,
    guan: makeFighter('guan', START_X.guan, 1),
    lu: makeFighter('lu', START_X.lu, -1),
    outcome: 'fighting',
    combo: 0, comboTimer: 0, bestCombo: 0,
    phase: 1, phase2Fired: false, phase3Fired: false,
    ai: createAiMemory(),
    rngState: seed >>> 0,
    events: [],
  };
}

function rngNext(s: SimState): number {
  const r = mulberry32(s.rngState);
  const v = r.next();
  s.rngState = r.state;
  return v;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function emit(s: SimState, e: SimEvent): void {
  s.events.push(e);
}

export function startMove(s: SimState, f: Fighter, moveId: string): boolean {
  const legal = f.id === 'guan' ? GUAN_MOVES.has(moveId) : LU_MOVES.has(moveId);
  if (!legal) return false;
  const fromDash = f.state === 'move' && f.moveId === 'dash' && (moveId === 'shoulder' || moveId === 'burst');
  const chainOk = f.state === 'move' && f.moveId === 'grab' && moveId === 'grabHold';
  const rushChain = f.state === 'move' && ((f.moveId === 'rushWarn' && moveId === 'rush') || (f.moveId === 'rush' && moveId === 'rushRecover'));
  const grabChain = f.state === 'move' && f.moveId === 'grab' && moveId === 'grabMiss';
  if (f.state !== 'free' && !fromDash && !chainOk && !rushChain && !grabChain) return false;
  f.state = 'move';
  f.moveId = moveId;
  f.moveT = 0;
  f.hasHit = false;
  f.hitConnected = false;
  f.burstCostPaid = false;
  const def = MOVES[moveId]!;
  if (def.warn && f.id === 'lu') {
    emit(s, { tick: s.tick, type: 'warn', fighter: f.id, move: moveId, x: f.x, z: f.z });
    recordMove(s.ai, moveId === 'rushWarn' ? 'rush' : moveId);
  }
  if (moveId === 'rushWarn') {
    const foe = f.id === 'lu' ? s.guan : s.lu;
    f.lockedX = foe.x;
    f.lockedZ = foe.z;
    const dx = foe.x - f.x;
    const dz = foe.z - f.z;
    const len = Math.hypot(dx, dz) || 1;
    f.lockedVx = dx / len;
    f.lockedVz = dz / len;
    f.lockedFacing = dx >= 0 ? 1 : -1;
    f.facing = f.lockedFacing;
  }
  if (moveId === 'dash') emit(s, { tick: s.tick, type: 'dash', fighter: f.id, x: f.x, z: f.z });
  return true;
}

/**
 * Settle Guan Yu's slash chain for a slash that is ending for ANY reason —
 * natural finish, miss, block, or being interrupted by a hit. A chain stage
 * is carried forward only by a confirmed hit (§3); everything else resets
 * to slash1. (Interruption used to clear moveId directly, bypassing this —
 * G2 reviewer catch.)
 */
function settleChain(s: SimState, f: Fighter): void {
  const id = f.moveId;
  if (f.id !== 'guan' || id === null || !id.startsWith('slash')) return;
  if (f.hitConnected) {
    f.chainStage = Math.min(4, f.chainStage + 1);
    if (id === 'slash4') f.chainStage = 1;
    f.chainWindow = 55;
  } else {
    if (f.chainStage > 1) emit(s, { tick: s.tick, type: 'chainBreak', fighter: f.id });
    f.chainStage = 1;
    f.chainWindow = 0;
  }
}

function endMove(s: SimState, f: Fighter): void {
  settleChain(s, f);
  f.moveId = null;
  f.moveT = 0;
  if (f.state === 'move') f.state = 'free';
}

interface PendingHit {
  attacker: Fighter;
  defender: Fighter;
  def: MoveDef;
  moveId: string;
  blocked: boolean;
}

function isBlocking(f: Fighter, attacker: Fighter): boolean {
  // The guard pose takes ~3 ticks to raise in the final animation; blocking
  // starts when the halberd is visually up, not on the decision tick.
  if (f.state !== 'move' || f.moveId !== 'guard' || f.moveT < 3) return false;
  const dir = Math.sign(attacker.x - f.x);
  return dir === f.facing || dir === 0;
}

function inRange(attacker: Fighter, defender: Fighter, def: MoveDef): boolean {
  if (Math.abs(defender.z - attacker.z) > def.dzTolerance) return false;
  if (defender.y > def.maxTargetY) return false;
  const dx = (defender.x - attacker.x) * attacker.facing;
  if (def.bothSides) return Math.abs(defender.x - attacker.x) <= def.reachMax;
  return dx >= -def.reachMin - 10 && dx <= def.reachMax && (dx >= def.reachMin || Math.abs(defender.x - attacker.x) <= def.reachMax);
}

function applyHit(s: SimState, hit: PendingHit): void {
  const { attacker, defender, def, moveId } = hit;
  attacker.hasHit = true;
  if (hit.blocked) {
    emit(s, { tick: s.tick, type: 'block', fighter: attacker.id, move: moveId, x: defender.x, z: defender.z });
    defender.x = clamp(defender.x + attacker.facing * 4, ARENA.minX, ARENA.maxX);
    // A block breaks Guan's chain (handled at endMove via hitConnected=false).
    return;
  }
  attacker.hitConnected = true;
  defender.hp = Math.max(0, defender.hp - def.damage);
  emit(s, { tick: s.tick, type: 'hit', fighter: attacker.id, move: moveId, damage: def.damage, x: defender.x, z: defender.z });

  // Dragon Burst self-cost: 5 HP once on a hit, never below 1 (§3).
  if (moveId === 'burst' && !attacker.burstCostPaid) {
    attacker.burstCostPaid = true;
    attacker.hp = Math.max(1, attacker.hp - 5);
    emit(s, { tick: s.tick, type: 'burstCost', fighter: attacker.id, damage: 5 });
  }

  // Track boss pressure + player combo.
  if (defender.id === 'lu') {
    s.ai.sinceHit = 0;
    s.ai.hitsTakenRecent += 1;
    s.combo += 1;
    s.comboTimer = 95;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
  } else {
    s.combo = 0;
    s.comboTimer = 0;
  }

  // Push away from the attacker.
  const away = defender.x >= attacker.x ? 1 : -1;
  defender.x = clamp(defender.x + away * def.push, ARENA.minX, ARENA.maxX);

  // Interrupt unless the defender is in an armor window or wake-up protected.
  const dDef = defender.moveId ? MOVES[defender.moveId] : undefined;
  const armored =
    defender.state === 'move' && dDef && dDef.armorStart !== undefined &&
    defender.moveT >= dDef.armorStart && defender.moveT <= (dDef.armorEnd ?? 0);
  if (defender.wakeProtect > 0 || defender.state === 'down' || defender.state === 'getup') {
    // Damage still landed above only if not protected — protection blocks here:
    // (wake-protected defenders are filtered before applyHit; see collect.)
  }
  if (defender.hp <= 0) {
    defender.state = 'dead';
    defender.moveId = null;
    return;
  }
  if (!armored && defender.state !== 'grabbed' && defender.state !== 'thrown') {
    settleChain(s, defender); // an interrupted unconfirmed slash breaks the chain
    defender.moveId = null;
    if (def.knockdown || defender.y > 0) {
      defender.state = 'down';
      defender.landedFromThrow = false;
      defender.stateT = 0;
      defender.y = Math.max(defender.y, 0);
      defender.vy = 0;
    } else {
      defender.state = 'hurt';
      defender.stateT = 0;
    }
  }
}

function fighterTimers(s: SimState, f: Fighter): void {
  if (f.wakeProtect > 0) f.wakeProtect -= 1;
  if (f.chainWindow > 0) {
    f.chainWindow -= 1;
    if (f.chainWindow <= 0 && f.state !== 'move') f.chainStage = 1;
  }
  switch (f.state) {
    case 'hurt':
      f.stateT += 1;
      if (f.stateT >= 14) { f.state = 'free'; f.stateT = 0; }
      break;
    case 'down':
      f.stateT += 1;
      f.y = 0;
      if (f.stateT >= 48) { f.state = 'getup'; f.stateT = 0; f.landedFromThrow = false; f.wakeProtect = 44; emit(s, { tick: s.tick, type: 'getup', fighter: f.id }); }
      break;
    case 'getup':
      f.stateT += 1;
      if (f.stateT >= 20) { f.state = 'free'; f.stateT = 0; }
      break;
    case 'thrown': {
      f.stateT += 1;
      f.x = clamp(f.x + f.throwVx, ARENA.minX, ARENA.maxX);
      f.z = clamp(f.z + f.throwVz, ARENA.minZ, ARENA.maxZ);
      f.y += f.vy;
      f.vy -= 0.85;
      if (f.y <= 0) {
        f.y = 0;
        f.vy = 0;
        const dmg = f.pendingLandingDamage;
        f.pendingLandingDamage = 0;
        f.hp = Math.max(0, f.hp - dmg);
        emit(s, { tick: s.tick, type: 'throwLand', fighter: f.id, damage: dmg, x: f.x, z: f.z });
        if (f.hp <= 0) { f.state = 'dead'; }
        else { f.state = 'down'; f.stateT = 0; f.landedFromThrow = true; }
      }
      break;
    }
    default:
      break;
  }
}

function guanControl(s: SimState, input: InputFrame): void {
  const f = s.guan;
  const foe = s.lu;
  const prev = f.prevInput;
  const jPressed = input.j && !prev.j;
  const kPressed = input.k && !prev.k;
  const leftTap = input.left && !prev.left;
  const rightTap = input.right && !prev.right;

  // Jump physics (independent of moves). Thrown/grabbed/down states own
  // their vertical motion in fighterTimers — integrating here too applied
  // gravity twice per tick during a throw (G3 reviewer catch).
  if ((f.y > 0 || f.vy !== 0) && f.state !== 'thrown' && f.state !== 'grabbed' && f.state !== 'down' && f.state !== 'dead') {
    f.y += f.vy;
    f.vy -= 0.78;
    f.x = clamp(f.x + f.vxAir, ARENA.minX, ARENA.maxX);
    if (f.y <= 0) {
      f.y = 0; f.vy = 0; f.vxAir = 0;
      emit(s, { tick: s.tick, type: 'land', fighter: f.id, x: f.x, z: f.z });
      if (f.moveId === 'jumpkick') endMove(s, f);
    }
  }

  // J+K has priority over EVERY individual input (§3) — including a
  // double-tap that lands on the same tick and J-during-dash (shoulder).
  // It must therefore be evaluated before tap/dash handling, and it may
  // cancel an in-progress dash.
  const burstPressed = (input.j && input.k) && (jPressed || kPressed);
  if (burstPressed && f.y <= 0 && (f.state === 'free' || (f.state === 'move' && f.moveId === 'dash'))) {
    startMove(s, f, 'burst');
    f.prevInput = { ...input };
    return;
  }

  if (leftTap) {
    if (s.tick - f.lastTapLeft <= 16 && f.state === 'free' && f.y <= 0) { f.facing = -1; startMove(s, f, 'dash'); }
    f.lastTapLeft = s.tick;
  }
  if (rightTap) {
    if (s.tick - f.lastTapRight <= 16 && f.state === 'free' && f.y <= 0) { f.facing = 1; startMove(s, f, 'dash'); }
    f.lastTapRight = s.tick;
  }

  if (f.state === 'move' && f.moveId === 'dash' && jPressed) {
    startMove(s, f, 'shoulder');
    f.prevInput = { ...input };
    return;
  }

  if (kPressed && f.state === 'free' && f.y <= 0) {
    f.vy = 13.2;
    f.y = 0.01;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    f.vxAir = dir * 3.2;
    if (dir !== 0) f.facing = dir as 1 | -1;
    emit(s, { tick: s.tick, type: 'jump', fighter: f.id, x: f.x, z: f.z });
    f.prevInput = { ...input };
    return;
  }

  if (jPressed && f.y > 0 && f.moveId !== 'jumpkick' && (f.state === 'free' || f.state === 'move')) {
    if (f.state === 'free') startMove(s, f, 'jumpkick');
    f.prevInput = { ...input };
    return;
  }

  if (jPressed && f.state === 'free' && f.y <= 0) {
    const stage = f.chainWindow > 0 ? f.chainStage : 1;
    f.chainStage = stage;
    startMove(s, f, `slash${stage}`);
    // Face the foe if roughly aligned? No: facing only changes via movement (§3).
    void foe;
    f.prevInput = { ...input };
    return;
  }

  // Free movement (grounded only; air keeps its velocity).
  if (f.state === 'free' && f.y <= 0) {
    const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const dz = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    if (dx !== 0) f.facing = dx as 1 | -1;
    const speed = 3.1;
    const nx = clamp(f.x + dx * speed, ARENA.minX, ARENA.maxX);
    const nz = clamp(f.z + dz * 2.1, ARENA.minZ, ARENA.maxZ);
    const dist = Math.abs(nx - f.x) + Math.abs(nz - f.z);
    if (dist > 0) {
      const before = Math.floor(f.walkPhase / 26);
      f.walkPhase += dist;
      if (Math.floor(f.walkPhase / 26) !== before) emit(s, { tick: s.tick, type: 'step', fighter: f.id, x: f.x, z: f.z });
    }
    f.x = nx; f.z = nz;
  }
  f.prevInput = { ...input };
}

function luControl(s: SimState): void {
  const f = s.lu;
  const mem = s.ai;
  if (mem.cooldown > 0) mem.cooldown -= 1;
  if (mem.guardCooldown > 0) mem.guardCooldown -= 1;
  if (mem.spinCooldown > 0) mem.spinCooldown -= 1;
  mem.sinceHit += 1;
  if (mem.sinceHit > 150) mem.hitsTakenRecent = 0;

  if (f.y > 0 || f.vy !== 0) {
    f.y += f.vy;
    f.vy -= 0.78;
    if (f.y <= 0) { f.y = 0; f.vy = 0; emit(s, { tick: s.tick, type: 'land', fighter: f.id, x: f.x, z: f.z }); }
  }

  const intent = decide(mem, f, s.guan, () => rngNext(s));
  if (f.state !== 'free') return;
  if (intent.act) {
    startMove(s, f, intent.act === 'rush' ? 'rushWarn' : intent.act);
    return;
  }
  // Backstepping to create rush distance is a deliberate burst of speed —
  // otherwise a pursuing player (3.1/tick) can pin him below the band
  // forever and the rush could never happen in a real duel.
  const speedX = mem.plan === 'rush' ? 3.5 : 2.15;
  const speedZ = 1.6;
  if (intent.moveX !== 0) f.facing = intent.moveX;
  const nx = clamp(f.x + intent.moveX * speedX, ARENA.minX, ARENA.maxX);
  const nz = clamp(f.z + intent.moveZ * speedZ, ARENA.minZ, ARENA.maxZ);
  const dist = Math.abs(nx - f.x) + Math.abs(nz - f.z);
  if (dist > 0) {
    const before = Math.floor(f.walkPhase / 30);
    f.walkPhase += dist;
    if (Math.floor(f.walkPhase / 30) !== before) emit(s, { tick: s.tick, type: 'step', fighter: f.id, x: f.x, z: f.z });
  }
  f.x = nx; f.z = nz;
}

function moveProgress(s: SimState, f: Fighter): void {
  if (f.state !== 'move' || !f.moveId) return;
  const def = MOVES[f.moveId]!;
  // Travel.
  if (def.travelSpeed && f.moveT >= (def.travelStart ?? 0) && f.moveT <= (def.travelEnd ?? 0)) {
    f.x = clamp(f.x + f.facing * def.travelSpeed, ARENA.minX, ARENA.maxX);
  }
  if (f.moveId === 'rush') {
    // Straight-line travel along the vector locked at the warning (§4):
    // it passes through the locked point and never turns after it.
    const sp = 10.5;
    f.x = clamp(f.x + f.lockedVx * sp, ARENA.minX, ARENA.maxX);
    f.z = clamp(f.z + f.lockedVz * sp, ARENA.minZ, ARENA.maxZ);
    f.facing = f.lockedFacing;
  }
  if (f.moveId === 'grabHold') {
    const foe = s.guan;
    foe.x = clamp(f.x + f.facing * 46, ARENA.minX, ARENA.maxX);
    foe.z = f.z;
    // Lifted progressively by the collar, matching the grab clip's haul-up.
    foe.y = 10 + Math.min(f.moveT, 22) * 2;
  }
  f.moveT += 1;
  if (f.moveT < def.duration) return;

  // Move finished.
  const finished = f.moveId;
  if (finished === 'rushWarn') { startMove(s, f, 'rush'); return; }
  if (finished === 'rush') { startMove(s, f, 'rushRecover'); return; }
  if (finished === 'grab' && !f.hasHit) { startMove(s, f, 'grabMiss'); return; }
  if (finished === 'grabHold') {
    const foe = s.guan;
    foe.state = 'thrown';
    foe.stateT = 0;
    foe.vy = 9.5;
    foe.throwVx = f.facing * 5.2;
    foe.throwVz = 0;
    foe.pendingLandingDamage = 13;
    foe.chainStage = 1;
    foe.chainWindow = 0;
    emit(s, { tick: s.tick, type: 'grab', fighter: f.id, move: 'throw', x: foe.x, z: foe.z });
  }
  if (finished === 'jumpkick' && f.y > 0) return; // ends on landing
  endMove(s, f);
}

function collectHits(s: SimState): PendingHit[] {
  const hits: PendingHit[] = [];
  const pairs: Array<[Fighter, Fighter]> = [[s.guan, s.lu], [s.lu, s.guan]];
  for (const [attacker, defender] of pairs) {
    if (attacker.state !== 'move' || !attacker.moveId || attacker.hasHit) continue;
    const def = MOVES[attacker.moveId]!;
    if (attacker.moveT < def.activeStart || attacker.moveT > def.activeEnd) continue;
    if (defender.state === 'dead' || defender.state === 'down' || defender.state === 'getup') continue;
    if (defender.wakeProtect > 0) continue;
    if (defender.state === 'grabbed' || defender.state === 'thrown') continue;

    if (attacker.moveId === 'grab') {
      const vulnerable =
        defender.y <= 0 && defender.state === 'free' &&
        !(defender.moveId === 'burst'); // burst state is 'move', so covered, kept explicit
      if (vulnerable && inRange(attacker, defender, def)) {
        hits.push({ attacker, defender, def, moveId: 'grab', blocked: false });
      }
      continue;
    }
    if (!inRange(attacker, defender, def)) continue;
    hits.push({ attacker, defender, def, moveId: attacker.moveId, blocked: isBlocking(defender, attacker) });
  }
  return hits;
}

export function stepSim(s: SimState, input: InputFrame): SimState {
  s.events = [];
  if (s.outcome !== 'fighting') return s;
  s.tick += 1;

  // Phase thresholds fire once (§4).
  const ph = phaseOf(s.lu.hp, s.lu.maxHp);
  if (ph !== s.phase) {
    s.phase = ph;
    if (ph === 2 && !s.phase2Fired) { s.phase2Fired = true; emit(s, { tick: s.tick, type: 'phase', fighter: 'lu', move: 'phase2' }); }
    if (ph === 3 && !s.phase3Fired) { s.phase3Fired = true; emit(s, { tick: s.tick, type: 'phase', fighter: 'lu', move: 'phase3' }); }
  }
  if (s.comboTimer > 0) { s.comboTimer -= 1; if (s.comboTimer <= 0) s.combo = 0; }

  fighterTimers(s, s.guan);
  fighterTimers(s, s.lu);
  guanControl(s, input);
  luControl(s);
  moveProgress(s, s.guan);
  moveProgress(s, s.lu);

  // Simultaneous resolution: collect both directions, validate grabs after
  // seeing trades, then apply. A grab traded with a clean hit does not grab.
  const hits = collectHits(s);
  const guanLandedClean = hits.some((h) => h.attacker.id === 'guan' && !h.blocked);
  for (const h of hits) {
    if (h.moveId === 'grab') {
      if (guanLandedClean) continue; // traded: grab fails, Guan stays free
      h.attacker.hasHit = true;
      h.defender.state = 'grabbed';
      h.defender.stateT = 0;
      h.defender.moveId = null;
      h.defender.chainStage = 1;
      h.defender.chainWindow = 0;
      emit(s, { tick: s.tick, type: 'grab', fighter: 'lu', move: 'grab', x: h.defender.x, z: h.defender.z });
      startMove(s, h.attacker, 'grabHold');
      continue;
    }
    applyHit(s, h);
  }

  // Body separation so fighters cannot occupy the same ground point.
  if (s.guan.state !== 'grabbed' && s.lu.state !== 'dead' && s.guan.state !== 'dead') {
    const dx = s.lu.x - s.guan.x;
    const dz = Math.abs(s.lu.z - s.guan.z);
    if (Math.abs(dx) < 42 && dz < 18 && s.guan.y <= 0 && s.lu.y <= 0) {
      const push = ((42 - Math.abs(dx)) / 2) * (dx >= 0 ? 1 : -1);
      s.guan.x = clamp(s.guan.x - push, ARENA.minX, ARENA.maxX);
      s.lu.x = clamp(s.lu.x + push, ARENA.minX, ARENA.maxX);
    }
  }

  if (s.guan.hp <= 0 && s.lu.hp <= 0) s.outcome = 'draw';
  else if (s.lu.hp <= 0) s.outcome = 'guanWin';
  else if (s.guan.hp <= 0) s.outcome = 'luWin';
  if (s.outcome !== 'fighting') {
    emit(s, { tick: s.tick, type: 'ko', fighter: s.outcome === 'guanWin' ? 'lu' : 'guan', move: s.outcome });
  }
  return s;
}

/** Trace helper for tests: run a scripted input list, return a compact trace. */
export function runScript(seed: number, inputs: InputFrame[]): { state: SimState; trace: string[] } {
  const s = createSim(seed);
  const trace: string[] = [];
  for (const inp of inputs) {
    stepSim(s, inp);
    trace.push(
      `${s.tick}|${Math.round(s.guan.x)},${Math.round(s.guan.z)},${Math.round(s.guan.y)},${s.guan.hp},${s.guan.state}/${s.guan.moveId ?? '-'}|` +
      `${Math.round(s.lu.x)},${Math.round(s.lu.z)},${Math.round(s.lu.y)},${s.lu.hp},${s.lu.state}/${s.lu.moveId ?? '-'}|${s.outcome}|${s.events.map((e) => e.type).join(',')}`,
    );
  }
  return { state: s, trace };
}
