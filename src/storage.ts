/** Local records: fastest victory, longest combo, mute preference.
 *  Every access is guarded: the game must work when storage is unavailable
 *  (private mode, quota, disabled cookies, non-browser test env). */

export interface Records {
  fastestVictoryTicks: number | null;
  longestCombo: number;
  muted: boolean;
}

const KEY = "duel-on-huarong-road.records.v1";
const DEFAULTS: Records = { fastestVictoryTicks: null, longestCombo: 0, muted: false };

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function defaultStore(): StorageLike | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export class RecordStore {
  private memory: Records = { ...DEFAULTS };

  constructor(private store: StorageLike | null = defaultStore()) {
    this.memory = this.load();
  }

  private load(): Records {
    try {
      const raw = this.store?.getItem(KEY);
      if (!raw) return { ...DEFAULTS };
      const parsed = JSON.parse(raw) as Partial<Records>;
      return {
        fastestVictoryTicks:
          typeof parsed.fastestVictoryTicks === "number" ? parsed.fastestVictoryTicks : null,
        longestCombo: typeof parsed.longestCombo === "number" ? parsed.longestCombo : 0,
        muted: parsed.muted === true,
      };
    } catch {
      return { ...DEFAULTS };
    }
  }

  private save(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.memory));
    } catch {
      /* storage unavailable: session-only records */
    }
  }

  get(): Records { return { ...this.memory }; }

  recordVictory(ticks: number): void {
    if (this.memory.fastestVictoryTicks === null || ticks < this.memory.fastestVictoryTicks) {
      this.memory.fastestVictoryTicks = ticks;
      this.save();
    }
  }

  recordCombo(combo: number): void {
    if (combo > this.memory.longestCombo) {
      this.memory.longestCombo = combo;
      this.save();
    }
  }

  setMuted(muted: boolean): void {
    this.memory.muted = muted;
    this.save();
  }
}
