import { describe, expect, it } from "vitest";
import { DuelSim, MOVES, mulberry32 } from "../src/combat/sim";
import { resolveFrame, type VideoActions } from "../src/scenes/animation";

const walk: VideoActions = {
  walk: {
    frames: ["vwalk00", "vwalk01", "vwalk02", "vwalk03"],
    contactIndex: 0,
  },
};

describe("video animation resolution", () => {
  it("cycles approved walk frames only while grounded and moving", () => {
    const sim = new DuelSim(mulberry32(1));
    sim.start();
    sim.guan.mode = "free";
    sim.guan.moving = true;
    sim.guan.y = 0;

    sim.guan.walkDistance = 0;
    expect(resolveFrame(sim, sim.guan, walk)).toBe("vwalk00");
    sim.guan.walkDistance = 9;
    expect(resolveFrame(sim, sim.guan, walk)).toBe("vwalk01");
    sim.guan.walkDistance = 36;
    expect(resolveFrame(sim, sim.guan, walk)).toBe("vwalk00");

    sim.guan.y = 40;
    expect(resolveFrame(sim, sim.guan, walk)).toBe(sim.poseOf(sim.guan));
  });

  it("shows the marked contact frame at the first active tick", () => {
    const sim = new DuelSim(mulberry32(2));
    sim.start();
    const actions: VideoActions = {
      slash: {
        frames: ["s0", "s1", "s2", "contact", "follow", "recover"],
        contactIndex: 3,
      },
    };
    sim.startMove(sim.guan, "chain1");
    const state = sim.guan.action!;
    const move = MOVES.chain1;

    state.t = 0;
    expect(resolveFrame(sim, sim.guan, actions)).toBe("s0");
    state.t = move.activeStart;
    expect(resolveFrame(sim, sim.guan, actions)).toBe("contact");
    state.t = move.activeEnd - 1;
    expect(resolveFrame(sim, sim.guan, actions)).toBe("contact");
    state.t = move.duration - 1;
    expect(resolveFrame(sim, sim.guan, actions)).toBe("recover");
  });

  it("falls back to the pose rig when no approved clip is available", () => {
    const sim = new DuelSim(mulberry32(3));
    sim.start();
    sim.guan.mode = "free";
    sim.guan.moving = true;
    expect(resolveFrame(sim, sim.guan, {})).toBe(sim.poseOf(sim.guan));
  });
});
