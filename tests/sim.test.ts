import { describe, expect, it } from "vitest";
import { DuelSim, EMPTY_INPUT, InputFrame, mulberry32 } from "../src/combat/sim";
import { approachStopDistance, eligibleMoves, LuBuAI } from "../src/combat/ai";
import { RecordStore } from "../src/storage";

const inp = (p: Partial<InputFrame>): InputFrame => ({ ...EMPTY_INPUT, ...p });
const J = inp({ j: true, jPressed: true });
const NONE = EMPTY_INPUT;

function makeSim(): DuelSim {
  const sim = new DuelSim(mulberry32(42));
  sim.start();
  sim.guan.x = 0; sim.guan.z = 70; sim.guan.facing = 1;
  sim.lu.x = 68; sim.lu.z = 70; sim.lu.facing = -1;
  return sim;
}

function step(sim: DuelSim, n: number, g: InputFrame = NONE, l: InputFrame = NONE): void {
  for (let i = 0; i < n; i++) sim.step(i === 0 ? g : NONE, i === 0 ? l : NONE);
}

/** Press J whenever Guan Yu is free, until `ticks` elapsed. */
function mashJ(sim: DuelSim, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    sim.step(sim.guan.mode === "free" && sim.guan.y === 0 ? J : NONE, NONE);
  }
}

describe("chain attacks", () => {
  it("a confirmed hit advances the chain and deals damage once per window", () => {
    const sim = makeSim();
    step(sim, 24, J);
    expect(sim.lu.hp).toBe(355); // exactly one 5-damage hit
    expect(sim.guan.chainStage).toBe(1);
    step(sim, 24, J);
    expect(sim.lu.hp).toBe(350);
    expect(sim.guan.chainStage).toBe(2);
  });

  it("a miss breaks the chain", () => {
    const sim = makeSim();
    step(sim, 24, J);
    expect(sim.guan.chainStage).toBe(1);
    sim.lu.x = 420; // out of reach
    step(sim, 24, J);
    expect(sim.guan.chainStage).toBe(0);
  });

  it("a block breaks the chain and deals no damage", () => {
    const sim = makeSim();
    sim.step(NONE, inp({ intent: "guard" }));
    step(sim, 24, J);
    expect(sim.lu.hp).toBe(360);
    expect(sim.guan.chainStage).toBe(0);
  });

  it("four confirmed hits end in a knockdown", () => {
    const sim = makeSim();
    mashJ(sim, 140);
    expect(sim.lu.hp).toBe(360 - 5 - 5 - 6 - 8);
    expect(sim.lu.mode === "down" || sim.lu.mode === "getup").toBe(true);
  });
});

describe("Dragon Burst (J+K)", () => {
  const burst = inp({ j: true, k: true, jPressed: true, kPressed: true });

  it("is prioritized over jump and attack, costs 5 HP once on a hit", () => {
    const sim = makeSim();
    sim.step(burst, NONE);
    expect(sim.guan.action?.move.id).toBe("burst");
    expect(sim.guan.y).toBe(0);
    step(sim, 40);
    expect(sim.lu.hp).toBe(360 - 9);
    expect(sim.guan.hp).toBe(95);
  });

  it("never drops Guan Yu below 1 HP", () => {
    const sim = makeSim();
    sim.guan.hp = 4;
    step(sim, 40, burst);
    expect(sim.lu.hp).toBe(360 - 9);
    expect(sim.guan.hp).toBe(1);
  });

  it("costs nothing on a miss or a block", () => {
    const miss = makeSim();
    miss.lu.x = 420;
    step(miss, 40, burst);
    expect(miss.guan.hp).toBe(100);

    const blocked = makeSim();
    blocked.step(NONE, inp({ intent: "guard" }));
    step(blocked, 40, burst);
    expect(blocked.guan.hp).toBe(100);
    expect(blocked.lu.hp).toBe(360);
  });
});

describe("jump and height rules", () => {
  it("ground attacks whiff against a high airborne fighter (depth/height checked separately)", () => {
    const sim = makeSim();
    sim.guan.y = 200;
    sim.guan.vy = 8;
    step(sim, 40, NONE, inp({ intent: "swing" }));
    expect(sim.guan.hp).toBe(100);
  });

  it("jump kick (K then J) hits a grounded opponent and knocks down", () => {
    const sim = makeSim();
    sim.lu.x = 58;
    sim.step(inp({ k: true, kPressed: true, mx: 1 }), NONE);
    sim.step(J, NONE);
    step(sim, 30);
    expect(sim.lu.hp).toBe(360 - 7);
    expect(sim.lu.mode === "down" || sim.lu.mode === "getup").toBe(true);
  });
});

describe("wake-up protection", () => {
  it("a rising fighter cannot be hit", () => {
    const sim = makeSim();
    sim.lu.mode = "down";
    sim.lu.downT = 54;
    sim.step(NONE, NONE); // transitions to getup with protection
    expect(sim.lu.mode).toBe("getup");
    expect(sim.lu.invulnT).toBeGreaterThan(0);
    step(sim, 24, J);
    expect(sim.lu.hp).toBe(360);
  });
});

describe("Lu Bu moves", () => {
  it("Rolling Rush locks its direction when the warning begins", () => {
    const sim = makeSim();
    sim.lu.x = 300; sim.lu.z = 20;
    sim.guan.x = 0; sim.guan.z = 70;
    sim.step(NONE, inp({ intent: "rush" }));
    const vzLocked = sim.lu.action!.vz;
    expect(vzLocked).toBeGreaterThan(0); // toward z=70
    sim.guan.z = 0; // sidestep after the lock
    step(sim, 70);
    expect(sim.lu.z).toBeGreaterThan(45); // still travelled to the locked lane
    expect(sim.guan.hp).toBe(100);
  });

  it("rush can be sidestepped in depth even from the corner", () => {
    const sim = makeSim();
    sim.guan.x = -535; sim.guan.z = 2;
    sim.lu.x = -160; sim.lu.z = 2; sim.lu.facing = -1;
    sim.step(NONE, inp({ intent: "rush" }));
    for (let i = 0; i < 80; i++) sim.step(inp({ mz: 1 }), NONE);
    expect(sim.guan.z).toBeGreaterThan(50);
    expect(sim.guan.hp).toBe(100);
  });

  it("grab holds, throws, and applies damage exactly once on landing", () => {
    const sim = makeSim();
    sim.lu.hp = 150; // phase 2
    sim.lu.x = 52;
    sim.step(NONE, inp({ intent: "grab" }));
    let sawGrabbed = false;
    for (let i = 0; i < 130; i++) {
      sim.step(NONE, NONE);
      if (sim.guan.mode === "grabbed") {
        sawGrabbed = true;
        expect(sim.guan.hp).toBe(100); // no damage while held
      }
    }
    expect(sawGrabbed).toBe(true);
    expect(sim.guan.hp).toBe(100 - 16);
  });

  it("a missed grab leaves Guan Yu free to move", () => {
    const sim = makeSim();
    sim.lu.hp = 150;
    sim.lu.x = 52;
    sim.guan.z = 125; // different depth lane
    sim.step(NONE, inp({ intent: "grab" }));
    const x0 = sim.guan.x;
    for (let i = 0; i < 30; i++) sim.step(inp({ mx: 1 }), NONE);
    expect(sim.guan.x).toBeGreaterThan(x0 + 40);
    expect(sim.guan.hp).toBe(100);
  });

  it("Spinning Breakaway can be jumped over at the corner", () => {
    const sim = makeSim();
    sim.lu.hp = 60; // phase 3
    sim.guan.x = -530; sim.guan.z = 0;
    sim.lu.x = -470; sim.lu.z = 0; sim.lu.facing = -1;
    sim.step(NONE, inp({ intent: "spin" }));
    step(sim, 8);
    sim.step(inp({ k: true, kPressed: true }), NONE);
    step(sim, 50);
    expect(sim.guan.hp).toBe(100);
  });
});

describe("phases", () => {
  it("phase thresholds fire exactly once", () => {
    const sim = makeSim();
    sim.lu.x = 420;
    sim.lu.hp = 150; // ~42% -> phase 2
    let phaseEvents = 0;
    for (let i = 0; i < 30; i++) {
      sim.step(NONE, NONE);
      phaseEvents += sim.events.filter((e) => e.type === "phase").length;
    }
    expect(sim.phase).toBe(2);
    expect(phaseEvents).toBe(1);
    sim.lu.hp = 50; // <30% -> phase 3
    for (let i = 0; i < 30; i++) {
      sim.step(NONE, NONE);
      phaseEvents += sim.events.filter((e) => e.type === "phase").length;
    }
    expect(sim.phase).toBe(3);
    expect(phaseEvents).toBe(2);
  });

  it("grab is phase-2+, spin is phase-3+, earlier moves retained", () => {
    const base = { dx: 50, dz: 5, guanVulnerableGrounded: true, pressure: 4, history: [] as never[] };
    const moves1 = eligibleMoves({ ...base, phase: 1 }).map((e) => e.move);
    const moves2 = eligibleMoves({ ...base, phase: 2 }).map((e) => e.move);
    const moves3 = eligibleMoves({ ...base, phase: 3, dx: 90 }).map((e) => e.move);
    expect(moves1).not.toContain("grab");
    expect(moves1).not.toContain("spin");
    expect(moves1).toContain("swing");
    expect(moves2).toContain("grab");
    expect(moves2).not.toContain("spin");
    expect(moves3).toContain("spin");
    expect(moves3).toContain("swing"); // earlier moves retained
  });

  it("AI never offers a third consecutive use of one move", () => {
    const list = eligibleMoves({
      phase: 1, dx: 120, dz: 5, guanVulnerableGrounded: false, pressure: 0,
      history: ["swing", "swing"] as never[],
    }).map((e) => e.move);
    expect(list).not.toContain("swing");
  });
});

describe("knockout", () => {
  it("simultaneous knockout is a draw and stops all attacks", () => {
    const sim = makeSim();
    sim.guan.hp = 12;
    sim.lu.hp = 5;
    // Lu swing active at t>=21; Guan punch started 14 ticks later is active
    // on the same tick (t=7 of the punch).
    sim.step(NONE, inp({ intent: "swing" }));
    step(sim, 13);
    sim.step(J, NONE);
    step(sim, 12);
    expect(sim.state).toBe("finished");
    expect(sim.result).toBe("draw");
    const gh = sim.guan.hp, lh = sim.lu.hp;
    step(sim, 30, J);
    expect(sim.guan.hp).toBe(gh);
    expect(sim.lu.hp).toBe(lh);
  });

  it("single knockout yields win/lose", () => {
    const sim = makeSim();
    sim.lu.hp = 5;
    step(sim, 24, J);
    expect(sim.result).toBe("win");
  });
});

describe("records storage", () => {
  it("works when storage throws on every access", () => {
    const throwing = {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("denied"); },
    };
    const store = new RecordStore(throwing as never);
    store.recordVictory(5400);
    store.recordCombo(7);
    store.setMuted(true);
    expect(store.get()).toEqual({ fastestVictoryTicks: 5400, longestCombo: 7, muted: true });
  });
});

describe("review regressions", () => {
  it("dash travels, J during the dash becomes a shoulder rush, J after it chains", () => {
    const sim = makeSim();
    sim.lu.x = 120;
    sim.step(inp({ dash: 1 }), NONE);
    expect(sim.guan.action?.move.id).toBe("dash");
    expect(sim.guan.x).toBeGreaterThan(6);
    sim.step(J, NONE);
    expect(sim.guan.action?.move.id).toBe("shoulder");
    step(sim, 24);
    expect(sim.lu.hp).toBe(354);

    const after = makeSim();
    after.lu.x = 420;
    step(after, 13, inp({ dash: 1 }));
    after.step(J, NONE);
    expect(after.guan.action?.move.id).toBe("chain1");
  });

  it("the chain window keeps ticking while airborne", () => {
    const sim = makeSim();
    step(sim, 24, J);
    expect(sim.guan.chainStage).toBe(1);
    sim.step(inp({ k: true, kPressed: true }), NONE);
    step(sim, 55);
    expect(sim.guan.chainStage).toBe(0);
    sim.step(J, NONE);
    expect(sim.guan.action?.move.id).toBe("chain1");
  });

  it("a grab that trades with a confirmed hit does not grab", () => {
    const sim = makeSim();
    sim.lu.x = 52;
    expect(sim.startMove(sim.lu, "grab")).toBe(true);
    sim.lu.action!.t = 13;
    expect(sim.startMove(sim.guan, "chain1")).toBe(true);
    sim.guan.action!.t = 6;
    sim.step(NONE, NONE);
    expect(sim.lu.hp).toBe(355);
    expect(sim.lu.mode).toBe("stun");
    expect(sim.guan.mode).not.toBe("grabbed");
  });

  it("spin armor covers late windup/active but not recovery", () => {
    const armored = makeSim();
    armored.startMove(armored.lu, "spin");
    armored.lu.action!.t = 9;
    armored.startMove(armored.guan, "chain1");
    armored.guan.action!.t = 6;
    armored.step(NONE, NONE);
    expect(armored.lu.hp).toBe(355);
    expect(armored.lu.mode).toBe("action");
    expect(armored.lu.action?.move.id).toBe("spin");

    const recovery = makeSim();
    recovery.startMove(recovery.lu, "spin");
    recovery.lu.action!.t = 50;
    recovery.startMove(recovery.guan, "chain1");
    recovery.guan.action!.t = 6;
    recovery.step(NONE, NONE);
    expect(recovery.lu.hp).toBe(355);
    expect(recovery.lu.mode).toBe("stun");
  });

  it("both-sides pushback pushes away from the attacker, not by facing", () => {
    const sim = makeSim();
    sim.guan.x = -60;
    sim.lu.x = 0;
    sim.lu.facing = 1;
    sim.startMove(sim.lu, "spin");
    sim.lu.action!.t = 17;
    sim.step(NONE, NONE);
    expect(sim.guan.hp).toBe(90);
    expect(sim.guan.pushVx).toBeLessThan(0);
  });

  it("a diagonal rush travels through its locked point", () => {
    const sim = makeSim();
    sim.lu.x = 200; sim.lu.z = 5;
    sim.guan.x = 0; sim.guan.z = 70;
    sim.step(NONE, inp({ intent: "rush" }));
    step(sim, 70);
    expect(sim.guan.hp).toBeLessThan(100);
  });

  it("swing and grab can be escaped in depth from the corner", () => {
    const swing = makeSim();
    swing.guan.x = -535; swing.guan.z = 2;
    swing.lu.x = -450; swing.lu.z = 2; swing.lu.facing = -1;
    swing.step(NONE, inp({ intent: "swing" }));
    for (let i = 0; i < 35; i++) swing.step(inp({ mz: 1 }), NONE);
    expect(swing.guan.hp).toBe(100);

    const grab = makeSim();
    grab.lu.hp = 150;
    grab.guan.x = -535; grab.guan.z = 2;
    grab.lu.x = -475; grab.lu.z = 2; grab.lu.facing = -1;
    grab.step(NONE, inp({ intent: "grab" }));
    for (let i = 0; i < 24; i++) grab.step(inp({ mz: 1 }), NONE);
    expect(grab.guan.mode).not.toBe("grabbed");
    expect(grab.guan.hp).toBe(100);
  });

  it("each Lü Bu move has a distinct late-windup pose", () => {
    const poses = new Map<string, string>();
    for (const move of ["swing", "rush", "grab", "spin", "guard"] as const) {
      const sim = makeSim();
      sim.step(NONE, inp({ intent: move }));
      const targetTick = move === "guard" ? 1 : sim.lu.action!.move.activeStart - 1;
      if (targetTick > 1) step(sim, targetTick - 1);
      poses.set(move, sim.poseOf(sim.lu));
    }
    expect(new Set(poses.values()).size).toBe(5);
  });

  it("AI turns toward Guan Yu before committing and closes for phase-2 grabs", () => {
    const turning = makeSim();
    const ai = new LuBuAI();
    turning.lu.x = 0; turning.lu.facing = 1;
    turning.guan.x = -70; turning.guan.facing = 1;
    const turnInput = ai.next(turning);
    expect(turnInput.intent).toBeUndefined();
    expect(turnInput.mx).toBe(-1);

    expect(approachStopDistance(1, 0, true)).toBe(98);
    expect(approachStopDistance(2, 0, true)).toBe(54);
    expect(approachStopDistance(2, 30, true)).toBe(98);
    expect(approachStopDistance(2, 0, false)).toBe(98);
  });

  it("AI reactive guard cannot become a third consecutive guard", () => {
    const sim = makeSim();
    sim.rng = () => 0;
    sim.lu.x = 0; sim.lu.facing = -1;
    sim.guan.x = -100; sim.guan.facing = 1;
    sim.startMove(sim.guan, "chain1");
    const ai = new LuBuAI();
    ai.history = ["guard", "guard"] as never[];
    expect(ai.next(sim).intent).not.toBe("guard");
  });
});

