"""Extract playable sprite frames from a motion clip (requirements.md sec.5).

Decode the original video, remove the plain backdrop, select preparation /
contact / follow-through / recovery keyframes, align the feet and scale the
body to the atlas canonical core height, and write numbered RGBA frames plus
a meta.json (pivots, contact index) for build_atlases.py to pack.

Usage:
  python production/scripts/extract_video.py CLIP.mp4 OUT_DIR TARGET_CORE_H_PX [--frames 8]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from build_atlases import remove_backdrop  # noqa: E402


def core_height(alpha: np.ndarray) -> int:
    """Head-to-feet estimate: dense rows within the central column band."""
    h, w = alpha.shape
    band = alpha[:, int(w * 0.38):int(w * 0.62)] > 128
    counts = band.sum(axis=1)
    thr = max(3, band.shape[1] * 0.04)
    rows = np.where(counts > thr)[0]
    return int(rows[-1] - rows[0]) if len(rows) else h


def feet_center_ratio(alpha: np.ndarray, bbox_w: int) -> float:
    h = alpha.shape[0]
    bottom = alpha[int(h * 0.9):, :] > 128
    xs = np.where(bottom.any(axis=0))[0]
    if len(xs) == 0:
        return 0.5
    return float(xs.mean() / bbox_w)


def main() -> None:
    clip = Path(sys.argv[1])
    out = Path(sys.argv[2])
    target_core = float(sys.argv[3])
    n_frames = 8
    if "--frames" in sys.argv:
        n_frames = int(sys.argv[sys.argv.index("--frames") + 1])
    # Time window (seconds) to extract from; default the whole clip. Useful
    # to pick one clean repetition (e.g. a walk cycle).
    win = None
    if "--window" in sys.argv:
        s, e = sys.argv[sys.argv.index("--window") + 1].split("-")
        win = (float(s), float(e))

    cap = cv2.VideoCapture(str(clip))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 24.0
    frames: list[Image.Image] = []
    alphas: list[np.ndarray] = []
    src_indices: list[int] = []
    i0 = int(win[0] * fps) if win else 0
    i1 = int(win[1] * fps) if win else total
    for idx in range(i0, min(i1, total), 2):  # every 2nd frame -> ~12 fps pool
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, frame = cap.read()
        if not ok:
            continue
        rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        cut = remove_backdrop(Image.fromarray(rgb))
        frames.append(cut)
        alphas.append(np.asarray(cut.split()[3]))
        src_indices.append(idx)
    cap.release()
    assert frames, f"no frames decoded from {clip}"

    # Forward extent per frame (rightmost opaque pixel for right-facing,
    # mirrored by caller choice via filename containing 'lu-').
    left_facing = "lu-" in clip.stem
    extents = []
    for a in alphas:
        cols = np.where((a > 128).any(axis=0))[0]
        extents.append(int(cols[0]) if left_facing else int(cols[-1]) if len(cols) else 0)
    peak = int(np.argmin(extents) if left_facing else np.argmax(extents))

    # Scale from the starting stance's core height.
    ref_core = core_height(alphas[0])
    scale = target_core / max(1, ref_core)

    # Even selection across the pool, snapping the nearest pick to the peak.
    picks = sorted(set(round(i * (len(frames) - 1) / (n_frames - 1)) for i in range(n_frames)))
    contact_pick = min(range(len(picks)), key=lambda k: abs(picks[k] - peak))
    picks[contact_pick] = peak

    out.mkdir(parents=True, exist_ok=True)
    metas = []
    for n, p in enumerate(picks):
        img = frames[p]
        bbox = img.getbbox()
        trimmed = img.crop(bbox)
        nw = max(1, round(trimmed.width * scale))
        nh = max(1, round(trimmed.height * scale))
        trimmed = trimmed.resize((nw, nh), Image.LANCZOS)
        alpha_t = np.asarray(frames[p].split()[3])[bbox[1]:bbox[3], bbox[0]:bbox[2]]
        pivot_x = feet_center_ratio(alpha_t, trimmed.width)
        name = f"{n:02d}.png"
        trimmed.save(out / name)
        metas.append({"file": name, "src_frame": src_indices[p],
                      "pivot": {"x": round(min(0.95, max(0.05, pivot_x)), 4), "y": 1.0}})
    meta = {"clip": clip.name, "fps": fps, "contact_index": contact_pick,
            "frames": metas, "target_core_h": target_core}
    (out / "meta.json").write_text(json.dumps(meta, indent=1), encoding="utf-8")

    # Contact sheet for production review.
    sheet_w = sum(Image.open(out / m["file"]).width for m in metas) + 8 * len(metas)
    sheet_h = max(Image.open(out / m["file"]).height for m in metas)
    sheet = Image.new("RGBA", (sheet_w, sheet_h), (96, 96, 96, 255))
    x = 0
    for m in metas:
        im = Image.open(out / m["file"])
        sheet.alpha_composite(im, (x, sheet_h - im.height))
        x += im.width + 8
    sheet.convert("RGB").save(out / "contact-sheet.png")
    print(f"{clip.name}: {len(metas)} frames, contact #{contact_pick} "
          f"(src frame {src_indices[peak]}), scale {scale:.3f}")


if __name__ == "__main__":
    main()
