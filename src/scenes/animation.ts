// Pure animation-frame selection, driven by sim ticks (never wall-clock),
// so a rendered pose always matches the simulation state that produced it.
import type { Fighter } from '../combat/sim';

export interface AnimDef {
  frames: string[];
  /** sim ticks each frame is held */
  ticksPerFrame: number;
  loop: boolean;
  /** index of the visually-extended contact frame, for damage-timing audits */
  contactFrame?: number;
  /** archive clip this action was built from (traceability, §5) */
  source?: string;
}

export type AnimData = Record<'guan' | 'lu', Record<string, AnimDef>>;

export function frameAt(def: AnimDef, tickInAction: number): string {
  const idx = Math.floor(Math.max(0, tickInAction) / def.ticksPerFrame);
  if (def.loop) return def.frames[idx % def.frames.length]!;
  return def.frames[Math.min(idx, def.frames.length - 1)]!;
}

/** Walk phase advances by travelled distance, not held-input time. */
export function walkFrameAt(def: AnimDef, walkPhase: number, pixelsPerFrame: number): string {
  const idx = Math.floor(walkPhase / pixelsPerFrame);
  return def.frames[((idx % def.frames.length) + def.frames.length) % def.frames.length]!;
}

export interface ChosenFrame {
  atlas: 'guan' | 'lu';
  action: string;
  frame: string;
  flip: boolean;
}

/**
 * Map a fighter's sim state to an action + frame. `moving` tells whether the
 * fighter actually displaced this render tick (walk vs idle). Actions whose
 * clips do not exist yet fall back to the closest built action — the build
 * script's anim data records exactly which clip each action came from.
 */
export function chooseFrame(anims: AnimData, f: Fighter, moving: boolean, clock = 0): ChosenFrame {
  const atlas = f.id;
  const table = anims[atlas];
  // Masters face: Guan right, Lü Bu left. Flip when facing the other way.
  const flip = atlas === 'guan' ? f.facing === -1 : f.facing === 1;
  const pick = (action: string, t: number): ChosenFrame => {
    const def = table[action] ?? table['idle']!;
    const name = table[action] ? action : 'idle';
    return { atlas, action: name, frame: frameAt(def, t), flip };
  };

  // Dead fighters hold the final lying frame; the down sequence ends there.
  if (f.state === 'dead') return pick('down', 9999);
  // A throw landing already showed the fall: open on the lying frames.
  if (f.state === 'down') return pick('down', f.landedFromThrow ? f.stateT + 24 : f.stateT);
  if (f.state === 'getup') return pick('getup', f.stateT);
  if (f.state === 'hurt') return pick('hurt', f.stateT);
  if (f.state === 'grabbed') return pick('grabbed', f.stateT);
  if (f.state === 'thrown') return pick('thrown', f.stateT);
  if (f.state === 'move' && f.moveId) {
    return pick(f.moveId, f.moveT);
  }
  if (f.y > 0) return pick('jump', 0);
  if (moving) {
    const def = table['walk'] ?? table['idle']!;
    return { atlas, action: table['walk'] ? 'walk' : 'idle', frame: walkFrameAt(def, f.walkPhase, atlas === 'guan' ? 9 : 11), flip };
  }
  // Idle breathing runs on the scene's render clock (sim stateT does not
  // advance in the free state, and the ready screen must breathe too).
  return pick('idle', clock);
}
