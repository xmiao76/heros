// Local records with a fail-safe in-memory fallback (§1: the game must
// still work when storage is unavailable or throws).
export interface Records {
  fastestWinMs: number | null;
  longestCombo: number;
  muted: boolean;
}

const KEY = 'huarong-duel-records-v1';
const fallback: Records = { fastestWinMs: null, longestCombo: 0, muted: false };
let memory: Records = { ...fallback };

export function loadRecords(): Records {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...memory };
    const parsed = JSON.parse(raw) as Partial<Records>;
    memory = {
      fastestWinMs: typeof parsed.fastestWinMs === 'number' ? parsed.fastestWinMs : null,
      longestCombo: typeof parsed.longestCombo === 'number' ? parsed.longestCombo : 0,
      muted: parsed.muted === true,
    };
    return { ...memory };
  } catch {
    return { ...memory };
  }
}

export function saveRecords(records: Records): void {
  memory = { ...records };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    // Storage unavailable: in-memory copy above still serves this session.
  }
}
