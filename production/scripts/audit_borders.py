"""Audit every atlas-selected frame for silhouette truncation: count opaque
pixels touching each edge of the 448x672 source canvas in the keyed frames.
A frame whose figure/weapon was cropped by the source video frame will have
significant border contact on that edge."""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from build_atlases import GUAN_ACTIONS, LU_ACTIONS, FRAMES  # noqa: E402


def border_counts(clip: str, n: int) -> dict[str, int]:
    img = Image.open(FRAMES / clip / f"frame-{n:04d}.png").convert("RGBA")
    a = np.asarray(img)[..., 3] > 20
    return {
        "left": int(a[:, :2].sum()),
        "right": int(a[:, -2:].sum()),
        "top": int(a[:2, :].sum()),
        "bottom": int(a[-2:, :].sum()),
    }


def main() -> int:
    if len(sys.argv) > 1:
        # Per-clip mode: every frame's edge counts, for reselection work.
        for clip in sys.argv[1:]:
            print(f"--- {clip} ---")
            for path in sorted((FRAMES / clip).glob("frame-*.png")):
                n = int(path.stem.split("-")[1])
                c = border_counts(clip, n)
                flagged = {k: v for k, v in c.items() if v > 6 and k != "bottom"}
                print(f"  {n:04d}: {flagged if flagged else 'clean'}")
        return 0
    bad = 0
    for fighter, actions in (("guan", GUAN_ACTIONS), ("lu", LU_ACTIONS)):
        for action, (clip, numbers, *_rest) in actions.items():
            for n in numbers:
                c = border_counts(clip, n)
                # Bottom contact is expected (feet on the ground line area is
                # above 650; actual bottom-row contact still flags lying frames
                # extending full width — report everything, judge by eye).
                flagged = {k: v for k, v in c.items() if v > 6 and k != "bottom"}
                if flagged:
                    bad += 1
                    print(f"{fighter}/{action} frame {n:04d} ({clip}): {flagged}")
    print(f"flagged frames (>{6} opaque px on left/right/top edge): {bad}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
