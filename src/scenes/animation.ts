import type { ActionState, DuelSim, Fighter, MoveId } from "../combat/sim";

export interface VideoAction {
  frames: string[];
  contactIndex: number;
  clip?: string;
  fps?: number;
}

export type VideoActions = Record<string, VideoAction>;

export interface PoseTransform {
  angle: number;
  spinScaleX: number;
  breathScaleY: number;
}

/**
 * Combat moves that can be represented by an approved video sequence.
 *
 * The atlas builder has a separate approval gate. A mapping here therefore
 * does not ship a clip by itself: it only becomes visible once reviewed
 * frames have been packed into the atlas.
 */
const ACTION_CLIPS: Partial<Record<MoveId, string>> = {
  chain1: "slash",
  chain2: "slash",
  burst: "spin",
  swing: "swing",
  rush: "rush",
  spin: "spin",
};

/**
 * Approximate ground travel represented by one extracted gait frame. The
 * cycle advances by actual displacement, not held-input time, so it stops
 * at walls/body contact and slows naturally for depth-only movement.
 */
const WALK_PX_PER_FRAME = 9;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sequenceAt(action: VideoAction, index: number): string {
  return action.frames[clamp(Math.floor(index), 0, action.frames.length - 1)];
}

/**
 * Map a simulation action onto a video sequence using the move's own
 * windup/active/recovery boundaries. The marked contact frame is shown
 * exactly when the simulation enters its active window, preserving the
 * requirement that damage and visible contact land on the same tick.
 */
export function actionVideoFrame(state: ActionState, action: VideoAction): string {
  const { move, t } = state;
  const last = action.frames.length - 1;
  const contact = clamp(action.contactIndex, 0, last);

  if (t < move.activeStart) {
    if (move.activeStart <= 0) return sequenceAt(action, contact);
    return sequenceAt(action, Math.floor((t / move.activeStart) * contact));
  }

  if (t < move.activeEnd) {
    // Keep the contact pose readable throughout the damage window. If the
    // sequence has a follow-through frame immediately after contact, the
    // recovery segment below takes over from that frame.
    return sequenceAt(action, contact);
  }

  const recoveryStart = Math.min(last, contact + 1);
  const recoveryTicks = Math.max(1, move.duration - move.activeEnd);
  const progress = clamp((t - move.activeEnd) / recoveryTicks, 0, 1);
  return sequenceAt(
    action,
    recoveryStart + Math.floor(progress * (last - recoveryStart + 1)),
  );
}

/**
 * Resolve the atlas frame for a fighter. Approved video sequences replace
 * matching pose-rig frames; all other states retain the simulation's pose.
 * This function is deliberately independent of Phaser so timing decisions
 * can be unit-tested alongside the combat simulation.
 */
export function resolveFrame(
  sim: DuelSim,
  fighter: Fighter,
  videoActions: VideoActions,
): string {
  if (
    ((fighter.mode === "free" && fighter.moving) ||
      (fighter.mode === "action" && fighter.action?.move.id === "dash")) &&
    fighter.y === 0 &&
    videoActions.walk?.frames.length
  ) {
    const frames = videoActions.walk.frames;
    return frames[Math.floor(fighter.walkDistance / WALK_PX_PER_FRAME) % frames.length];
  }

  if (fighter.mode === "action" && fighter.action) {
    const clipName = ACTION_CLIPS[fighter.action.move.id];
    const action = clipName ? videoActions[clipName] : undefined;
    if (action?.frames.length) return actionVideoFrame(fighter.action, action);
  }

  if (fighter.mode === "stun" && videoActions.hurt?.frames.length) {
    const lastHit = fighter.hitsTakenTicks[fighter.hitsTakenTicks.length - 1];
    const elapsed = lastHit === undefined ? 0 : Math.max(0, sim.tick - lastHit);
    return sequenceAt(videoActions.hurt, Math.floor(elapsed / 3));
  }

  return sim.poseOf(fighter);
}

/**
 * Small procedural transforms retained from the pose-rig presentation.
 * They provide anticipation, spin compression and idle breathing without
 * changing logical position, collision or damage.
 */
export function poseTransform(
  sim: DuelSim,
  fighter: Fighter,
  nativeFacing: 1 | -1,
  now: number,
): PoseTransform {
  let lean = 0;
  const phase = sim.actionPhase(fighter);
  if (phase === "windup") {
    // A distinct body telegraph per move on top of each move's late-windup
    // pose and warning sound: blade raised back, charge crouched forward,
    // hand reaching, rotation winding up.
    switch (fighter.action?.move.id) {
      case "swing": lean = -fighter.facing * 8; break;
      case "rush": lean = fighter.facing * 9; break;
      case "grab": lean = fighter.facing * 5; break;
      case "spin": lean = -fighter.facing * 5; break;
      default: lean = -fighter.facing * 3.5;
    }
  } else if (phase === "active") lean = fighter.facing * 2.2;

  if (fighter.mode === "action" && fighter.action?.move.id === "dash") {
    lean = fighter.facing * 7;
  }
  if (fighter.mode === "action" && fighter.action?.move.id === "shoulder") {
    lean = fighter.facing * 9;
  }
  if (fighter.mode === "thrown") lean = -fighter.facing * 26;
  if (fighter.mode === "free" && fighter.y > 0) lean = fighter.facing * 5;

  let spinScaleX = 1;
  if (
    fighter.mode === "action" &&
    fighter.action &&
    (fighter.action.move.id === "burst" || fighter.action.move.id === "spin") &&
    phase === "active"
  ) {
    spinScaleX =
      Math.abs(Math.cos((fighter.action.t / 9) * Math.PI)) * 0.55 + 0.45;
  }

  const breathScaleY =
    fighter.mode === "free" && fighter.y === 0 && !fighter.moving
      ? 1 + Math.sin(now / 620 + (fighter.id === "lu" ? 2 : 0)) * 0.006
      : 1;

  return {
    angle:
      lean *
      (fighter.facing === nativeFacing ? 1 : -1) *
      (nativeFacing === 1 ? 1 : -1),
    spinScaleX,
    breathScaleY,
  };
}
