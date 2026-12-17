import { createSim, stepSim, startMove, MOVES, NO_INPUT, type InputFrame } from '../src/combat/sim';
import { createAiMemory, decide } from '../src/combat/ai';
import { loadRecords, saveRecords } from '../src/storage';
import animData from '../src/anim-data.json';

const inp = (p: Partial<InputFrame>): InputFrame => ({ ...NO_INPUT, ...p });

function stage(sim: ReturnType<typeof createSim>, dx = 120) {
  sim.guan.x = 500; sim.guan.z = 75; sim.guan.facing = 1;
  sim.lu.x = 500 + dx; sim.lu.z = 75; sim.lu.facing = -1;
  sim.ai.cooldown = 99999; sim.ai.guardCooldown = 99999; sim.ai.spinCooldown = 99999;
}

describe('G2 contact & damage timing (implemented actions)', () => {
  it('slash damage lands within one tick of the atlas contact frame', () => {
    const s = createSim(11); stage(s, 120);
    const def = (animData as { guan: { slash1: { contactFrame: number; ticksPerFrame: number } } }).guan.slash1;
    const contactTick = def.contactFrame * def.ticksPerFrame; // first tick the contact frame is displayed
    startMove(s, s.guan, 'slash1');
    let hitTickOffset: number | null = null;
    for (let i = 0; i < 26 && hitTickOffset === null; i++) {
      stepSim(s, inp({}));
      const hit = s.events.find((e) => e.type === 'hit');
      if (hit) hitTickOffset = s.guan.moveT;
    }
    expect(hitTickOffset).not.toBeNull();
    expect(Math.abs(hitTickOffset! - contactTick)).toBeLessThanOrEqual(1);
    expect(s.lu.hp).toBe(s.lu.maxHp - MOVES['slash1']!.damage);
  });

  it('shoulder rush and jump kick each deal their damage once', () => {
    const s = createSim(11); stage(s, 200);
    // dash then shoulder into range
    stepSim(s, inp({ right: true })); stepSim(s, inp({})); stepSim(s, inp({ right: true }));
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('shoulder');
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.lu.hp).toBe(s.lu.maxHp - MOVES['shoulder']!.damage);

    const s2 = createSim(11); stage(s2, 175);
    stepSim(s2, inp({ k: true, right: true })); stepSim(s2, inp({})); // moving jump
    stepSim(s2, inp({ j: true }));
    for (let i = 0; i < 60; i++) stepSim(s2, inp({}));
    expect(s2.lu.hp).toBe(s2.lu.maxHp - MOVES['jumpkick']!.damage);
  });

  it('Dragon Burst against a guard: no damage, no HP cost', () => {
    const s = createSim(11); stage(s, 100);
    startMove(s, s.lu, 'guard');
    startMove(s, s.guan, 'burst');
    for (let i = 0; i < 42; i++) stepSim(s, inp({}));
    expect(s.lu.hp).toBe(s.lu.maxHp);
    expect(s.guan.hp).toBe(s.guan.maxHp);
  });

  it('chain window expires: a late J restarts at slash1', () => {
    const s = createSim(11); stage(s, 120);
    stepSim(s, inp({ j: true }));
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.guan.chainStage).toBe(2);
    for (let i = 0; i < 70; i++) stepSim(s, inp({}));
    expect(s.guan.chainWindow).toBe(0);
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('slash1');
  });
});

describe('G2 records & storage failure (§1)', () => {
  it('works when storage is unavailable (no window.localStorage)', () => {
    // vitest node env: `window` is undefined — both calls must be safe and
    // the in-memory fallback must round-trip within the session.
    expect(() => saveRecords({ fastestWinMs: 95000, longestCombo: 7, muted: true })).not.toThrow();
    const back = loadRecords();
    expect(back).toEqual({ fastestWinMs: 95000, longestCombo: 7, muted: true });
  });
});

describe('G2 retry reset (sim level)', () => {
  it('a fresh sim carries no combat state from a finished duel', () => {
    const s = createSim(99); stage(s, 120);
    s.lu.hp = 2;
    stepSim(s, inp({ j: true }));
    for (let i = 0; i < 30; i++) stepSim(s, inp({}));
    expect(s.outcome).toBe('guanWin');
    const fresh = createSim(99);
    expect(fresh.tick).toBe(0);
    expect(fresh.guan.hp).toBe(fresh.guan.maxHp);
    expect(fresh.lu.hp).toBe(fresh.lu.maxHp);
    expect(fresh.guan.x).toBe(505);
    expect(fresh.lu.x).toBe(775);
    expect(fresh.combo).toBe(0);
    expect(fresh.phase).toBe(1);
    expect(fresh.outcome).toBe('fighting');
  });

  it('J+K on the same tick as a double-tap starts Burst, not dash/shoulder', () => {
    const s = createSim(11); stage(s, 400);
    stepSim(s, inp({ right: true })); // first tap
    stepSim(s, inp({}));
    stepSim(s, inp({ right: true, j: true, k: true })); // second tap + J+K together
    expect(s.guan.moveId).toBe('burst');
  });

  it('J+K during an in-progress dash cancels into Burst, not shoulder', () => {
    const s = createSim(11); stage(s, 400);
    stepSim(s, inp({ right: true }));
    stepSim(s, inp({}));
    stepSim(s, inp({ right: true }));
    expect(s.guan.moveId).toBe('dash');
    stepSim(s, inp({ j: true, k: true }));
    expect(s.guan.moveId).toBe('burst');
  });

  it('an interrupted unconfirmed slash breaks the chain', () => {
    const s = createSim(11); stage(s, 150);
    s.guan.chainStage = 2; s.guan.chainWindow = 40;
    startMove(s, s.lu, 'swing');
    s.lu.moveT = 27; // swing connects 5 ticks later, inside slash2 startup
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('slash2');
    for (let i = 0; i < 10; i++) stepSim(s, inp({}));
    expect(s.guan.state).toBe('hurt'); // interrupted before its active window
    expect(s.guan.chainStage).toBe(1);
    for (let i = 0; i < 20; i++) stepSim(s, inp({}));
    stepSim(s, inp({ j: true }));
    expect(s.guan.moveId).toBe('slash1'); // does not resume at slash2
  });

  it('landed Rolling Rush: damage once, on the first contact tick (±1)', () => {
    const s = createSim(11); stage(s, 320);
    startMove(s, s.lu, 'rushWarn');
    let firstContactTick: number | null = null;
    let hitTick: number | null = null;
    for (let i = 0; i < 90; i++) {
      // Contact is judged on pre-step positions: the rush travels 10.5/tick,
      // so visible contact begins the tick the gap closes to reachMax.
      // (Post-step positions already include hit pushback, which would
      // falsely delay the observed contact by the push distance.)
      const preGap = Math.abs(s.guan.x - s.lu.x);
      const wasRushing = s.lu.moveId === 'rush';
      stepSim(s, inp({}));
      if (firstContactTick === null && wasRushing && preGap - 10.5 <= MOVES['rush']!.reachMax) {
        firstContactTick = s.tick;
      }
      if (hitTick === null && s.events.some((e) => e.type === 'hit' && e.move === 'rush')) hitTick = s.tick;
    }
    expect(firstContactTick).not.toBeNull();
    expect(hitTick).not.toBeNull();
    expect(Math.abs(hitTick! - firstContactTick!)).toBeLessThanOrEqual(1);
    expect(s.guan.hp).toBe(s.guan.maxHp - MOVES['rush']!.damage); // exactly once
  });

  it('AI can actually reach the scheduled rush band during an approach', () => {
    const mem = createAiMemory();
    mem.cooldown = 0;
    const self = { x: 820, z: 75, y: 0, hp: 300, maxHp: 300, facing: -1 as const, state: 'free', moveId: null, wakeProtect: 0 };
    const foe = { x: 520, z: 75, y: 0, hp: 120, maxHp: 120, facing: 1 as const, state: 'free', moveId: null, wakeProtect: 0 };
    const intent = decide(mem, self, foe, () => 0.1); // plan roll < 0.45 -> rush plan, band already entered
    expect(intent.act).toBe('rush');
  });

  it('held J seeded into prevInput does not register as a press (retry leak guard)', () => {
    const fresh = createSim(99);
    fresh.guan.prevInput = inp({ j: true }); // what DuelScene.restart does
    stepSim(fresh, inp({ j: true }));
    expect(fresh.guan.moveId).toBeNull();
    stepSim(fresh, inp({})); // release
    stepSim(fresh, inp({ j: true })); // genuine new press
    expect(fresh.guan.moveId).toBe('slash1');
  });
});
