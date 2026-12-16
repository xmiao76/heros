import { createSim, stepSim, runScript, startMove, MOVES, NO_INPUT, type InputFrame, type SimState } from '../src/combat/sim';
import { FixedStepAccumulator, STEP_MS } from '../src/combat/driver';

const inp = (p: Partial<InputFrame>): InputFrame => ({ ...NO_INPUT, ...p });
const hold = (frames: InputFrame[], input: InputFrame, n: number) => { for (let i = 0; i < n; i++) frames.push(input); };

function placeClose(sim: ReturnType<typeof createSim>, dx = 130, dz = 0) {
  sim.guan.x = 500; sim.guan.z = 75; sim.guan.facing = 1;
  sim.lu.x = 500 + dx; sim.lu.z = 75 + dz; sim.lu.facing = -1;
  sim.ai.cooldown = 99999; // keep Lü Bu passive unless a test drives him
  sim.ai.guardCooldown = 99999; // no reactive guard stealing these checks
  sim.ai.spinCooldown = 99999;
}

describe('determinism / render-rate independence', () => {
  it('real render deltas at 30/60/144 Hz and irregular chunking produce identical traces', () => {
    // Input as a function of sim tick (what the scene samples per tick).
    const inputAt = (tick: number): InputFrame => {
      if (tick <= 90) return inp({ right: true });
      if (tick === 91) return inp({ j: true });
      if (tick === 152) return inp({ k: true });
      if (tick >= 153 && tick <= 182) return inp({ right: true });
      if (tick === 183) return inp({ j: true });
      return inp({});
    };
    const TOTAL_MS = 304 * STEP_MS; // exactly 304 ticks of game time
    const traceOf = (s: SimState) =>
      `${s.tick}|${Math.round(s.guan.x)},${Math.round(s.guan.z)},${Math.round(s.guan.y)},${s.guan.hp},${s.guan.state}/${s.guan.moveId ?? '-'}|` +
      `${Math.round(s.lu.x)},${Math.round(s.lu.z)},${Math.round(s.lu.y)},${s.lu.hp},${s.lu.state}/${s.lu.moveId ?? '-'}|${s.outcome}|${s.events.map((e) => e.type).join(',')}`;

    // Drive the sim exactly as DuelScene does: render deltas -> accumulator
    // -> N fixed steps. Partitions of the same total duration at different
    // frame rates (the final partial frame makes each sum exactly TOTAL_MS).
    const drive = (frameMs: (i: number) => number): string[] => {
      const s = createSim(42);
      const acc = new FixedStepAccumulator();
      const trace: string[] = [];
      let elapsed = 0;
      let i = 0;
      while (elapsed < TOTAL_MS - 1e-9) {
        const delta = Math.min(frameMs(i++), TOTAL_MS - elapsed);
        elapsed += delta;
        let due = acc.ticksDue(delta);
        while (due-- > 0) {
          stepSim(s, inputAt(s.tick + 1));
          trace.push(traceOf(s));
        }
      }
      return trace;
    };

    const at60 = drive(() => 1000 / 60);
    const at30 = drive(() => 1000 / 30);
    const at144 = drive(() => 1000 / 144);
    const irregular = drive((i) => [41.7, 8.3, 16.7, 25, 4.2][i % 5]!);
    expect(at60).toHaveLength(304);
    expect(at30).toEqual(at60);
    expect(at144).toEqual(at60);
    expect(irregular).toEqual(at60);
  });

  it('different seeds can diverge (AI uses the seeded RNG)', () => {
    const frames: InputFrame[] = [];
    hold(frames, inp({}), 600);
    const a = runScript(1, frames);
    const b = runScript(2, frames);
    expect(a.trace.join('\n')).not.toEqual(b.trace.join('\n'));
  });
});

describe('player combat rules (§3)', () => {
  it('J+K starts Dragon Burst with priority over jump and slash', () => {
    const s = createSim(7); placeClose(s);
    stepSim(s, inp({ j: true, k: true }));
    expect(s.guan.moveId).toBe('burst');
    expect(s.guan.y).toBe(0);
  });

  it('Dragon Burst costs 5 HP once on a hit and never drops Guan below 1', () => {
    const s = createSim(7); placeClose(s, 90);
    s.guan.hp = 3;
    startMove(s, s.guan, 'burst');
    const hpBefore = s.lu.hp;
    for (let i = 0; i < 40; i++) stepSim(s, inp({}));
    expect(s.lu.hp).toBeLessThan(hpBefore);
    expect(s.guan.hp).toBe(1); // floored, not 3-5
  });

  it('Dragon Burst costs nothing on a miss', () => {
    const s = createSim(7); placeClose(s, 600);
    startMove(s, s.guan, 'burst');
    for (let i = 0; i < 45; i++) stepSim(s, inp({}));
    expect(s.guan.hp).toBe(s.guan.maxHp);
  });

  it('slash chain advances only on confirmed hits; a miss breaks it', () => {
    const s = createSim(7); placeClose(s, 120);
    // Hit with slash1
    stepSim(s, inp({ j: true }));
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.guan.chainStage).toBe(2);
    // Move Lü Bu far away and whiff slash2
    s.lu.x = 1150;
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('slash2');
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.guan.chainStage).toBe(1);
  });

  it('a block breaks the chain and deals no damage', () => {
    const s = createSim(7); placeClose(s, 130);
    s.guan.chainStage = 2; s.guan.chainWindow = 40;
    startMove(s, s.lu, 'guard');
    stepSim(s, inp({ j: true }));
    const hp = s.lu.hp;
    for (let i = 0; i < 32; i++) stepSim(s, inp({}));
    expect(s.lu.hp).toBe(hp);
    expect(s.guan.chainStage).toBe(1);
  });

  it('fourth chain hit knocks down and resets the chain', () => {
    const s = createSim(7); placeClose(s, 120);
    s.guan.chainStage = 4; s.guan.chainWindow = 40;
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('slash4');
    for (let i = 0; i < 40; i++) stepSim(s, inp({}));
    expect(['down', 'getup']).toContain(s.lu.state);
    expect(s.guan.chainStage).toBe(1);
  });

  it('depth and height are checked separately: slash whiffs in depth, jump evades ground attacks', () => {
    const s = createSim(7); placeClose(s, 120, 80); // far in depth
    const hp = s.lu.hp;
    stepSim(s, inp({ j: true }));
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.lu.hp).toBe(hp);

    const s2 = createSim(7); placeClose(s2, 150);
    s2.guan.y = 110; s2.guan.vy = 3; // still high when the swing window opens
    startMove(s2, s2.lu, 'swing');
    s2.lu.moveT = 20; // active window (25-30) opens in 5 ticks, Guan still airborne
    const hp2 = s2.guan.hp;
    for (let i = 0; i < 14; i++) stepSim(s2, inp({}));
    expect(s2.guan.hp).toBe(hp2);
  });

  it('each attack window damages once only', () => {
    const s = createSim(7); placeClose(s, 100);
    stepSim(s, inp({ j: true }));
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.lu.hp).toBe(s.lu.maxHp - MOVES['slash1']!.damage);
  });

  it('double-tap dashes and J during dash shoulder-rushes', () => {
    const s = createSim(7); placeClose(s, 400);
    stepSim(s, inp({ right: true }));
    stepSim(s, inp({}));
    stepSim(s, inp({ right: true }));
    expect(s.guan.moveId).toBe('dash');
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('shoulder');
  });

  it('K jumps and J in the air starts a jump kick that ends on landing', () => {
    const s = createSim(7); placeClose(s, 400);
    stepSim(s, inp({ k: true }));
    stepSim(s, inp({}));
    expect(s.guan.y).toBeGreaterThan(0);
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('jumpkick');
    for (let i = 0; i < 80 && s.guan.y > 0; i++) stepSim(s, inp({}));
    expect(s.guan.y).toBe(0);
    expect(s.guan.moveId).toBeNull();
  });

  it('wake-up protection prevents hits right after a knockdown', () => {
    const s = createSim(7); placeClose(s, 120);
    s.guan.chainStage = 4; s.guan.chainWindow = 40;
    stepSim(s, inp({ j: true }));
    for (let i = 0; i < 24; i++) stepSim(s, inp({}));
    expect(s.lu.state).toBe('down');
    const hp = s.lu.hp;
    for (let i = 0; i < 90; i++) {
      stepSim(s, inp({ j: i % 30 === 0 }));
      if (s.lu.state === 'getup' || s.lu.wakeProtect > 0) expect(s.lu.hp).toBe(hp);
    }
  });

  it('simultaneous knockout is a draw', () => {
    const s = createSim(7); placeClose(s, 130);
    s.guan.hp = 4; s.lu.hp = 4;
    startMove(s, s.guan, 'slash1');
    startMove(s, s.lu, 'swing');
    s.lu.moveT = 14; // align swing active window with slash (25-11=14 offset)
    for (let i = 0; i < 30 && s.outcome === 'fighting'; i++) stepSim(s, inp({}));
    expect(s.outcome).toBe('draw');
  });

  it('rush direction is locked at the warning and never turns after overshoot (§4)', () => {
    const s = createSim(7); placeClose(s, 320);
    startMove(s, s.lu, 'rushWarn');
    expect(s.lu.lockedFacing).toBe(-1);
    const vx = s.lu.lockedVx;
    // Guan sidesteps far in depth after the lock.
    s.guan.z = 150;
    for (let i = 0; i < 55; i++) stepSim(s, inp({}));
    expect(s.lu.facing).toBe(-1);
    expect(s.lu.lockedVx).toBe(vx);
    expect(s.lu.x).toBeLessThanOrEqual(510); // travelled the full locked lane (820 - 30 ticks x 10.5)
    expect(s.guan.hp).toBe(s.guan.maxHp); // sidestep evaded it
  });

  it('attacks stop on knockout', () => {
    const s = createSim(7); placeClose(s, 120);
    s.lu.hp = 3;
    stepSim(s, inp({ j: true }));
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.outcome).toBe('guanWin');
    const hp = s.guan.hp;
    for (let i = 0; i < 60; i++) stepSim(s, inp({ j: true }));
    expect(s.guan.hp).toBe(hp);
  });
});
