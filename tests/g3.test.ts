import { createSim, stepSim, startMove, MOVES, NO_INPUT, type InputFrame, type SimState } from '../src/combat/sim';
import { phaseOf } from '../src/combat/ai';

const inp = (p: Partial<InputFrame>): InputFrame => ({ ...NO_INPUT, ...p });

function stage(s: SimState, guanX = 500, luX = 620, z = 75) {
  s.guan.x = guanX; s.guan.z = z; s.guan.facing = 1;
  s.lu.x = luX; s.lu.z = z; s.lu.facing = -1;
  s.ai.cooldown = 99999; s.ai.guardCooldown = 99999; s.ai.spinCooldown = 99999;
}
const run = (s: SimState, n: number, input: InputFrame = inp({})) => { for (let i = 0; i < n; i++) stepSim(s, input); };

describe('G3 phase boundaries (§4)', () => {
  it('just above and exactly at 60% and 30%', () => {
    expect(phaseOf(181, 300)).toBe(1); // 60.33% — above 60
    expect(phaseOf(180, 300)).toBe(2); // exactly 60% — "above 30 through 60"
    expect(phaseOf(91, 300)).toBe(2); // 30.33%
    expect(phaseOf(90, 300)).toBe(3); // exactly 30%
    expect(phaseOf(1, 300)).toBe(3);
  });

  it('threshold events fire exactly once, in order, without interrupting play', () => {
    const s = createSim(21); stage(s);
    const fired: string[] = [];
    const collect = () => { for (const e of s.events) if (e.type === 'phase') fired.push(e.move!); };
    s.lu.hp = 206; // 60.6% of 340: first slash (5) crosses the 60% line (204)
    // Three slash hits bring him down from there; only the first crossing counts
    for (let k = 0; k < 3; k++) {
      stepSim(s, inp({ j: true })); collect();
      for (let i = 0; i < 35; i++) { stepSim(s, inp({})); collect(); }
      s.lu.x = s.guan.x + 120; s.lu.z = s.guan.z; s.lu.state = 'free'; s.lu.wakeProtect = 0;
    }
    expect(s.phase).toBe(2);
    s.lu.hp = 104; // 30.6% of 340: next hit crosses the 30% line (102)
    stepSim(s, inp({ j: true })); collect();
    for (let i = 0; i < 35; i++) { stepSim(s, inp({})); collect(); }
    expect(s.phase).toBe(3);
    run(s, 120); collect();
    expect(fired).toEqual(['phase2', 'phase3']);
  });

  it('earlier moves remain legal in later phases', () => {
    const s = createSim(21); stage(s);
    s.lu.hp = 60; // phase 3
    expect(startMove(s, s.lu, 'swing')).toBe(true);
  });
});

describe('G3 boss moves', () => {
  it('Broad Swing: distinct long windup permits a depth sidestep escape', () => {
    const s = createSim(21); stage(s, 500, 660);
    startMove(s, s.lu, 'swing');
    // Player reacts to the warning by stepping down in depth for 20 ticks.
    run(s, 20, inp({ down: true }));
    run(s, 30);
    expect(s.guan.hp).toBe(s.guan.maxHp);
  });

  it('Guard blocks frontal attacks but not attacks from behind', () => {
    const s = createSim(21); stage(s, 500, 620);
    startMove(s, s.lu, 'guard');
    stepSim(s, inp({ j: true }));
    run(s, 30);
    expect(s.lu.hp).toBe(s.lu.maxHp);

    const s2 = createSim(21); stage(s2, 740, 620); // Guan behind Lü Bu (he faces -1)
    s2.guan.facing = -1;
    startMove(s2, s2.lu, 'guard');
    stepSim(s2, inp({ j: true }));
    run(s2, 30);
    expect(s2.lu.hp).toBeLessThan(s2.lu.maxHp);
  });

  it('Grab: connects vs vulnerable grounded target, damage once on landing only', () => {
    const s = createSim(21); stage(s, 560, 620);
    const hp0 = s.guan.hp;
    startMove(s, s.lu, 'grab');
    let sawGrabbed = false;
    let hpDuringHold = -1;
    for (let i = 0; i < 140; i++) {
      stepSim(s, inp({}));
      if (s.guan.state === 'grabbed') { sawGrabbed = true; hpDuringHold = s.guan.hp; }
      if (s.guan.state === 'down') break;
    }
    expect(sawGrabbed).toBe(true);
    expect(hpDuringHold).toBe(hp0); // no damage while held/thrown
    expect(s.guan.state).toBe('down');
    expect(s.guan.hp).toBe(hp0 - 13); // exactly one landing application
  });

  it('throw arc integrates gravity once (release-to-landing duration)', () => {
    const s = createSim(21); stage(s, 560, 620);
    startMove(s, s.lu, 'grab');
    let releaseTick = -1;
    let landTick = -1;
    for (let i = 0; i < 160; i++) {
      stepSim(s, inp({}));
      if (releaseTick < 0 && s.guan.state === 'thrown') releaseTick = s.tick;
      if (releaseTick >= 0 && s.guan.state === 'down') { landTick = s.tick; break; }
    }
    expect(releaseTick).toBeGreaterThan(0);
    // Single integration: vy 9.5, gravity 0.85, from y=26 -> ~24 ticks.
    // The old double integration landed in ~14.
    expect(landTick - releaseTick).toBeGreaterThanOrEqual(20);
  });

  it('missed grab leaves Guan Yu free and Lü Bu in recovery', () => {
    const s = createSim(21); stage(s, 400, 620); // out of grab reach
    startMove(s, s.lu, 'grab');
    run(s, 25);
    expect(s.lu.moveId).toBe('grabMiss');
    expect(s.guan.state).toBe('free');
    // Guan can move during the whiff recovery.
    const x0 = s.guan.x;
    run(s, 10, inp({ right: true }));
    expect(s.guan.x).toBeGreaterThan(x0);
  });

  it('grab whiffs vs a jumping or wake-up-protected target', () => {
    const s = createSim(21); stage(s, 560, 620);
    s.guan.y = 40; s.guan.vy = 4;
    startMove(s, s.lu, 'grab');
    run(s, 25);
    expect(s.guan.state).not.toBe('grabbed');

    const s2 = createSim(21); stage(s2, 560, 620);
    s2.guan.wakeProtect = 30;
    startMove(s2, s2.lu, 'grab');
    run(s2, 25);
    expect(s2.guan.state).not.toBe('grabbed');
  });

  it('a grab traded with a clean hit does not grab', () => {
    const s = createSim(21); stage(s, 560, 620);
    startMove(s, s.lu, 'grab');
    s.lu.moveT = 2; // grab active at 13; slash active at 11 -> align within trade window
    stepSim(s, inp({ j: true }));
    run(s, 30);
    expect(s.guan.state).not.toBe('grabbed');
    expect(s.lu.hp).toBeLessThan(s.lu.maxHp); // the slash landed
  });

  it('Spinning Breakaway: armored windup is not interrupted, hits both sides once', () => {
    const s = createSim(21); stage(s, 560, 620);
    startMove(s, s.lu, 'spin');
    s.lu.moveT = 8; // inside armor window 6..36
    stepSim(s, inp({ j: true })); // Guan slashes during windup: damage but no interrupt
    run(s, 14);
    expect(s.lu.moveId).toBe('spin');
    run(s, 30);
    expect(s.guan.hp).toBe(s.guan.maxHp - MOVES['spin']!.damage);
  });

  it('corner escape: rush locked into the corner is evaded in depth (reach recheck)', () => {
    const s = createSim(21); stage(s, 95, 420, 6); // Guan top-left corner area
    startMove(s, s.lu, 'rushWarn');
    run(s, 25, inp({ down: true })); // escape lane during 20-tick warning + start of charge
    run(s, 50);
    expect(s.guan.hp).toBe(s.guan.maxHp);
  });

  it('corner escape: jump over a corner rush (height check)', () => {
    const s = createSim(21); stage(s, 95, 420, 75);
    startMove(s, s.lu, 'rushWarn');
    run(s, 24);
    stepSim(s, inp({ k: true })); // jump as the charge closes; descent ends after the rush does
    run(s, 60);
    expect(s.guan.hp).toBe(s.guan.maxHp);
  });

  it('no post-KO damage from a move already in flight', () => {
    const s = createSim(21); stage(s, 560, 620);
    s.lu.hp = 4;
    startMove(s, s.lu, 'swing');
    s.lu.moveT = 17; // swing would open at 32 (15 ticks away); slash kills at its tick-11 window first
    stepSim(s, inp({ j: true }));
    run(s, 40);
    expect(s.outcome).toBe('guanWin');
    expect(s.guan.hp).toBe(s.guan.maxHp);
  });
});

describe('G3 no three consecutive uses (long AI runs)', () => {
  it('warn sequences never triple across full scripted duels', () => {
    for (const seed of [1, 7, 42, 99, 1234]) {
      const s = createSim(seed);
      const moves: string[] = [];
      let lastJ = -99;
      for (let t = 0; t < 60 * 240 && s.outcome === 'fighting'; t++) {
        // Simple scripted pressure: approach, align, slash in range.
        const g = s.guan; const l = s.lu;
        const input: InputFrame = { ...inp({}) };
        if (g.state === 'free') {
          if (Math.abs(l.z - g.z) > 12) { if (l.z > g.z) input.down = true; else input.up = true; }
          if (Math.abs(l.x - g.x) > 140) { if (l.x > g.x) input.right = true; else input.left = true; }
          else if (t - lastJ > 30) { input.j = true; lastJ = t; }
        }
        stepSim(s, input);
        for (const e of s.events) {
          if (e.type === 'warn' && e.move) moves.push(e.move === 'rushWarn' ? 'rush' : e.move);
        }
      }
      for (let i = 2; i < moves.length; i++) {
        expect(moves[i] === moves[i - 1] && moves[i] === moves[i - 2], `seed ${seed}: ${moves.slice(Math.max(0, i - 4), i + 1).join(',')}`).toBe(false);
      }
      expect(moves.length).toBeGreaterThan(3); // the boss actually acted
    }
  }, 60000);
});
