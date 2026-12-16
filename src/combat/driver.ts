// Fixed-step accumulator: converts variable render deltas into a count of
// 60 Hz simulation ticks. Extracted from the scene so render-rate
// independence is testable with real millisecond deltas, not regrouped
// step calls (G2 reviewer requirement).
export const STEP_MS = 1000 / 60;
/** A single frame may contribute at most this much simulated time. */
export const MAX_FRAME_MS = 100;

export class FixedStepAccumulator {
  private acc = 0;

  reset(): void {
    this.acc = 0;
  }

  /** Feed one render delta; returns how many sim ticks to run now. */
  ticksDue(deltaMs: number): number {
    this.acc += Math.min(Math.max(deltaMs, 0), MAX_FRAME_MS);
    let ticks = 0;
    // Epsilon absorbs float error when deltas sum exactly to whole steps
    // (e.g. 90 frames of 16.666…ms) so every chunking of the same total
    // duration yields the same tick count.
    while (this.acc >= STEP_MS - 1e-9) {
      this.acc -= STEP_MS;
      ticks += 1;
    }
    if (this.acc < 0) this.acc = 0;
    return ticks;
  }
}
