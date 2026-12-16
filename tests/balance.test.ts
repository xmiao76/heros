import { createSim, stepSim, NO_INPUT, type InputFrame, type SimState } from '../src/combat/sim';

// Scripted "practiced player" bot for pacing measurement ONLY (per the G3
// rules: scripted runs are labelled separately and never presented as human
// results). The bot plays the intended counter-strategy from the phase
// table: sidestep the rush/swing in depth and stay out for the whole move,
// clear the spin, wait out the guard, step out of grab range, turn to face
// before attacking (facing only changes via movement), and punish
// recoveries with the J chain.
function botInput(s: SimState, mem: { lastJ: number }): InputFrame {
  const g = s.guan;
  const l = s.lu;
  const input: InputFrame = { ...NO_INPUT };
  if (g.state !== 'free' || g.y > 0) return input;
  const dx = l.x - g.x;
  const dz = l.z - g.z;
  const adx = Math.abs(dx);
  // Dodge to a chosen safe lane (44 units from the boss's lane, clamped to
  // the arena) — never oscillate around his lane or pin against an edge.
  const dodgeDepth = () => {
    const targets = [l.z - 44, l.z + 44].filter((z) => z >= 0 && z <= 150);
    const target = targets.sort((a, b) => Math.abs(a - g.z) - Math.abs(b - g.z))[0] ?? (g.z <= 75 ? 150 : 0);
    if (target > g.z + 2) input.down = true;
    else if (target < g.z - 2) input.up = true;
  };
  const retreat = () => { if (dx > 0) input.left = true; else input.right = true; };

  if (l.state === 'move' && l.moveId) {
    const m = l.moveId;
    if ((m === 'rushWarn' || m === 'rush') && Math.abs(dz) < 52) { dodgeDepth(); return input; }
    // Stay out for the WHOLE swing: re-aligning early walks into the window.
    if (m === 'swing' && l.moveT <= 38 && adx < 260) {
      if (Math.abs(dz) < 44) dodgeDepth();
      return input;
    }
    if (m === 'spin' && l.moveT < 36 && adx < 190) { retreat(); if (Math.abs(dz) < 34) dodgeDepth(); return input; }
    if (m === 'grab' && adx < 110) { retreat(); dodgeDepth(); return input; }
    if (m === 'guard') {
      // Read the guard: hold at punishing distance, do not break the chain on it.
      if (adx > 150) { if (dx > 0) input.right = true; else input.left = true; }
      if (Math.abs(dz) > 10) { if (dz > 0) input.down = true; else input.up = true; }
      return input;
    }
  }

  // Never waste a chain into a knockdown's wake-up protection.
  if (l.state === 'down' || l.state === 'getup' || l.wakeProtect > 0) {
    if (adx > 130) { if (dx > 0) input.right = true; else input.left = true; }
    if (Math.abs(dz) > 10) { if (dz > 0) input.down = true; else input.up = true; }
    return input;
  }
  // Facing only changes via movement: turn toward the boss first.
  if (Math.sign(dx) !== 0 && Math.sign(dx) !== g.facing && adx > 20) {
    if (dx > 0) input.right = true; else input.left = true;
    return input;
  }
  if (Math.abs(dz) > 10) { if (dz > 0) input.down = true; else input.up = true; }
  if (adx > 135) {
    if (dx > 0) input.right = true; else input.left = true;
  } else if (adx < 55) {
    retreat();
  } else if (s.tick - mem.lastJ >= 9) {
    input.j = true;
    mem.lastJ = s.tick;
  }
  return input;
}

interface RunResult {
  seed: number;
  outcome: string;
  seconds: number;
  guanHp: number;
  luHp: number;
  bestCombo: number;
  bossMoves: Record<string, number>;
}

function runBot(seed: number): RunResult {
  const s = createSim(seed);
  const mem = { lastJ: -99 };
  const bossMoves: Record<string, number> = {};
  for (let t = 0; t < 60 * 360 && s.outcome === 'fighting'; t++) {
    stepSim(s, botInput(s, mem));
    for (const e of s.events) {
      if (e.type === 'warn' && e.move) {
        const key = e.move === 'rushWarn' ? 'rush' : e.move;
        bossMoves[key] = (bossMoves[key] ?? 0) + 1;
      }
    }
  }
  return { seed, outcome: s.outcome, seconds: s.tick / 60, guanHp: s.guan.hp, luHp: s.lu.hp, bestCombo: s.bestCombo, bossMoves };
}

describe('G3 pacing (scripted bot, not a human result)', () => {
  it('the intended counter-strategy wins in a practiced-player timescale', () => {
    const results = [1, 7, 42, 99, 1234, 2026].map(runBot);
    for (const r of results) {
      console.log(`seed ${r.seed}: ${r.outcome} in ${r.seconds.toFixed(1)}s, Guan HP ${r.guanHp}, Lu HP ${r.luHp}, best combo ${r.bestCombo}, boss moves ${JSON.stringify(r.bossMoves)}`);
    }
    const wins = results.filter((r) => r.outcome === 'guanWin');
    // The bot has frame-perfect reactions, so it should be FASTER than the
    // 90-150 s practiced-human target; it must still be a real fight, and
    // the intended strategy must reliably be able to win at all.
    expect(wins.length).toBeGreaterThanOrEqual(4);
    for (const w of wins) {
      expect(w.seconds).toBeGreaterThan(35);
      expect(w.seconds).toBeLessThan(240);
    }
    // Every boss move the phases unlock should actually appear across runs.
    const seen = new Set(results.flatMap((r) => Object.keys(r.bossMoves)));
    for (const m of ['swing', 'rush', 'grab', 'spin']) expect(seen.has(m), `move ${m} never used`).toBe(true);
  }, 120000);
});
