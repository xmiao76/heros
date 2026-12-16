// Lü Bu AI: pure, deterministic (seeded RNG lives in the sim state).
// Returns a movement intent and optionally a move to start this tick.
// Rules enforced here (requirements §4):
//  - phase gates which moves are available; earlier moves are retained
//  - never three consecutive uses of one move (scheduled or reactive)
//  - rush is only offered from a reachable band; direction is locked by the sim
//    when the warning begins, not here
//  - grab is only offered at close range against a vulnerable grounded target;
//    in phase 2+ the approach deliberately closes into grab range first

export interface FighterView {
  x: number;
  z: number;
  y: number;
  hp: number;
  maxHp: number;
  facing: 1 | -1;
  state: string;
  moveId: string | null;
  wakeProtect: number;
}

export interface AiMemory {
  cooldown: number;
  lastMoves: string[];
  guardCooldown: number;
  spinCooldown: number;
  /** ticks since the boss last took a hit (pressure detection for the spin) */
  sinceHit: number;
  hitsTakenRecent: number;
  /** approach plan chosen when the decision cooldown expires at long range:
   *  'rush' fires the Rolling Rush as soon as its band is entered during the
   *  approach; 'close' walks into swing/grab range instead. Without a plan,
   *  the rush band (150–360) is never evaluated because approach returns
   *  first (G2 reviewer catch). */
  plan: 'rush' | 'close' | null;
}

export interface AiIntent {
  moveX: -1 | 0 | 1;
  moveZ: -1 | 0 | 1;
  act: 'swing' | 'guard' | 'rush' | 'grab' | 'spin' | null;
}

export function createAiMemory(): AiMemory {
  return { cooldown: 45, lastMoves: [], guardCooldown: 0, spinCooldown: 0, sinceHit: 9999, hitsTakenRecent: 0, plan: null };
}

export function phaseOf(hp: number, maxHp: number): 1 | 2 | 3 {
  const pct = hp / maxHp;
  if (pct > 0.6) return 1;
  if (pct > 0.3) return 2;
  return 3;
}

function wouldBeThird(mem: AiMemory, move: string): boolean {
  const n = mem.lastMoves.length;
  return n >= 2 && mem.lastMoves[n - 1] === move && mem.lastMoves[n - 2] === move;
}

export function recordMove(mem: AiMemory, move: string): void {
  mem.lastMoves.push(move);
  if (mem.lastMoves.length > 6) mem.lastMoves.shift();
}

export function decide(mem: AiMemory, self: FighterView, foe: FighterView, rng: () => number): AiIntent {
  const phase = phaseOf(self.hp, self.maxHp);
  const dx = foe.x - self.x;
  const dz = foe.z - self.z;
  const adx = Math.abs(dx);
  const adz = Math.abs(dz);
  const foeVulnerableGrounded =
    foe.y <= 0 && foe.wakeProtect <= 0 && foe.state !== 'down' && foe.state !== 'getup' && foe.state !== 'grabbed' && foe.state !== 'thrown';

  const idle: AiIntent = { moveX: 0, moveZ: 0, act: null };
  if (self.state !== 'free') return idle;

  // --- Reactive responses (checked before the scheduled decision) ---
  const foeAttacking = foe.moveId !== null && foe.state === 'move';
  // Phase 3 breakaway under real pressure: repeated recent hits, foe close.
  if (
    phase === 3 &&
    mem.spinCooldown <= 0 &&
    mem.hitsTakenRecent >= 2 &&
    adx <= 150 &&
    adz <= 30 &&
    !wouldBeThird(mem, 'spin')
  ) {
    mem.spinCooldown = 420;
    mem.cooldown = 30;
    return { moveX: 0, moveZ: 0, act: 'spin' };
  }
  // Reactive guard against an incoming frontal attack (with its own cooldown
  // so it cannot dominate, and routed through the no-three-in-a-row rule).
  if (
    foeAttacking &&
    mem.guardCooldown <= 0 &&
    adx <= 190 &&
    adz <= 28 &&
    Math.sign(dx) === self.facing &&
    rng() < 0.5 &&
    !wouldBeThird(mem, 'guard')
  ) {
    mem.guardCooldown = 150;
    mem.cooldown = Math.max(mem.cooldown, 20);
    return { moveX: 0, moveZ: 0, act: 'guard' };
  }

  // --- Approach / positioning ---
  // Preferred stop distance: phase 2+ sometimes closes to grab range against a
  // vulnerable grounded foe; otherwise halberd swing range.
  const wantGrab = phase >= 2 && foeVulnerableGrounded && !wouldBeThird(mem, 'grab');
  const stopAt = wantGrab ? 52 : 118;

  // Long-range plan: chosen once when the cooldown has expired outside swing
  // range, executed during the approach, cleared when any move starts.
  if (mem.cooldown <= 0 && adx > 190) {
    if (mem.plan === null) {
      mem.plan = !wouldBeThird(mem, 'rush') && rng() < 0.45 ? 'rush' : 'close';
    }
    if (mem.plan === 'rush' && adx <= 360 && adz <= 60) {
      mem.plan = null;
      mem.cooldown = phase === 3 ? 34 + Math.floor(rng() * 26) : 55 + Math.floor(rng() * 45);
      return { moveX: 0, moveZ: 0, act: 'rush' };
    }
  }

  if (mem.cooldown > 0 || adx > stopAt + 8 || adz > 14) {
    // Move: align depth first when far in depth, else close horizontally.
    // One approach tick turns (movement sets facing in the sim).
    let moveX: -1 | 0 | 1 = 0;
    let moveZ: -1 | 0 | 1 = 0;
    if (adz > 10) moveZ = dz > 0 ? 1 : -1;
    if (adx > stopAt) moveX = dx > 0 ? 1 : -1;
    else if (Math.sign(dx) !== self.facing && adx > 4) moveX = dx > 0 ? 1 : -1;
    return { moveX, moveZ, act: null };
  }

  // --- Scheduled attack choice (in range and off cooldown) ---
  const options: Array<{ move: AiIntent['act']; weight: number }> = [];
  if (adx <= 185 && adz <= 26) options.push({ move: 'swing', weight: 5 });
  if (adx >= 150 && adx <= 360 && adz <= 60) options.push({ move: 'rush', weight: 3 });
  if (mem.guardCooldown <= 0) options.push({ move: 'guard', weight: 1.2 });
  if (phase >= 2 && wantGrab && adx <= 72 && adz <= 18) options.push({ move: 'grab', weight: 4 });
  if (phase === 3 && mem.spinCooldown <= 0 && adx <= 145 && adz <= 30) options.push({ move: 'spin', weight: 2 });

  const legal = options.filter((o) => o.move !== null && !wouldBeThird(mem, o.move));
  if (legal.length === 0) {
    mem.cooldown = 25;
    return idle;
  }
  let total = 0;
  for (const o of legal) total += o.weight;
  let roll = rng() * total;
  let chosen: AiIntent['act'] = legal[0]!.move;
  for (const o of legal) {
    roll -= o.weight;
    if (roll <= 0) {
      chosen = o.move;
      break;
    }
  }
  mem.plan = null;
  if (chosen === 'guard') mem.guardCooldown = 150;
  if (chosen === 'spin') mem.spinCooldown = 420;
  // Phase 3 shortens idle gaps (§4).
  mem.cooldown = phase === 3 ? 34 + Math.floor(rng() * 26) : 55 + Math.floor(rng() * 45);
  return { moveX: 0, moveZ: 0, act: chosen };
}
