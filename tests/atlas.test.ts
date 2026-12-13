import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MOVES, type MoveId } from "../src/combat/sim";

interface AtlasFrame {
  frame: { x: number; y: number; w: number; h: number };
  pivot: { x: number; y: number };
}

interface Atlas {
  frames: Record<string, AtlasFrame>;
  meta: {
    size: { w: number; h: number };
    bodyHeightPx?: number;
    videoActions?: Record<string, { frames: string[]; contactIndex: number }>;
  };
}

function readAtlas(name: "guan" | "lu"): Atlas {
  return JSON.parse(
    readFileSync(join(process.cwd(), "public", "assets", `${name}.json`), "utf8"),
  ) as Atlas;
}

const GUAN_MOVES = [
  "chain1", "chain2", "chain3", "chain4", "dash", "shoulder", "jumpKick", "burst",
] as const satisfies readonly MoveId[];
const LU_MOVES = [
  "swing", "guard", "rush", "grab", "grabHold", "spin",
] as const satisfies readonly MoveId[];
const COMMON_POSES = ["idle", "stride", "hurt", "down", "getup", "victory"];

function expectAtlasContract(atlas: Atlas, moves: readonly MoveId[]): void {
  for (const pose of COMMON_POSES) {
    expect(atlas.frames, `missing common pose ${pose}`).toHaveProperty(pose);
  }
  for (const id of moves) {
    for (const segment of MOVES[id].poses) {
      expect(atlas.frames, `missing pose ${segment.pose} for ${id}`).toHaveProperty(segment.pose);
    }
  }

  expect(atlas.meta.bodyHeightPx).toBeGreaterThan(0);
  expect(atlas.meta.size.w).toBeLessThanOrEqual(4096);
  expect(atlas.meta.size.h).toBeLessThanOrEqual(4096);

  const entries = Object.entries(atlas.frames);
  const overlaps: string[] = [];
  for (const [name, entry] of entries) {
    const { frame, pivot } = entry;
    expect(frame.x, name).toBeGreaterThanOrEqual(0);
    expect(frame.y, name).toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.w, name).toBeLessThanOrEqual(atlas.meta.size.w);
    expect(frame.y + frame.h, name).toBeLessThanOrEqual(atlas.meta.size.h);
    expect(pivot.x, name).toBeGreaterThanOrEqual(0.05);
    expect(pivot.x, name).toBeLessThanOrEqual(0.95);
    expect(pivot.y, name).toBe(1);
  }
  for (let i = 0; i < entries.length; i++) {
    for (let j = i + 1; j < entries.length; j++) {
      const [aName, a] = entries[i];
      const [bName, b] = entries[j];
      const intersects =
        a.frame.x < b.frame.x + b.frame.w &&
        a.frame.x + a.frame.w > b.frame.x &&
        a.frame.y < b.frame.y + b.frame.h &&
        a.frame.y + a.frame.h > b.frame.y;
      if (intersects) overlaps.push(`${aName}/${bName}`);
    }
  }
  expect(overlaps).toEqual([]);

  for (const [action, video] of Object.entries(atlas.meta.videoActions ?? {})) {
    expect(video.frames.length, action).toBeGreaterThan(0);
    expect(video.contactIndex, action).toBeGreaterThanOrEqual(0);
    expect(video.contactIndex, action).toBeLessThan(video.frames.length);
    for (const frame of video.frames) {
      expect(atlas.frames, `missing video frame ${frame}`).toHaveProperty(frame);
    }
  }
}

describe("atlas contracts", () => {
  it("Guan Yu atlas covers every simulation pose and the approved walk cycle", () => {
    const atlas = readAtlas("guan");
    expectAtlasContract(atlas, GUAN_MOVES);
    expect(atlas.meta.videoActions?.walk.frames.length).toBeGreaterThanOrEqual(8);
  });

  it("Lü Bu atlas covers every simulation pose", () => {
    expectAtlasContract(readAtlas("lu"), LU_MOVES);
  });
});
