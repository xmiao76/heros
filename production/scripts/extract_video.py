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
from PIL import Image, ImageEnhance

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


def feet_center_x(alpha: np.ndarray) -> float | None:
    """Mean x of opaque pixels in the lowest band, in alpha coordinates."""
    h = alpha.shape[0]
    bottom = alpha[int(h * 0.9):, :] > 128
    xs = np.where(bottom.any(axis=0))[0]
    return float(xs.mean()) if len(xs) else None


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
    loop = "--loop" in sys.argv
    saturation = 1.0
    if "--saturation" in sys.argv:
        saturation = float(sys.argv[sys.argv.index("--saturation") + 1])
    crop = None
    if "--crop" in sys.argv:
        crop = tuple(int(v) for v in sys.argv[sys.argv.index("--crop") + 1].split(","))
        if len(crop) != 4:
            raise ValueError("--crop must be x,y,w,h")
    contact_override = None
    if "--contact-index" in sys.argv:
        contact_override = int(sys.argv[sys.argv.index("--contact-index") + 1])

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
        source = Image.fromarray(rgb)
        if crop is not None:
            x, y, w, h = crop
            source = source.crop((x, y, x + w, y + h))
        cut = remove_backdrop(source)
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

    if loop:
        # Sample one gait cycle without duplicating its endpoint phase. No
        # contact snap: a weapon-extent peak is meaningless for locomotion.
        picks = sorted({round(i * len(frames) / n_frames) for i in range(n_frames)})
        contact_pick = 0
    else:
        # Even selection across the pool, snapping the nearest pick to the peak
        # unless review of the contact sheet supplied an explicit contact.
        picks = sorted(set(round(i * (len(frames) - 1) / (n_frames - 1)) for i in range(n_frames)))
        if contact_override is None:
            contact_pick = min(range(len(picks)), key=lambda k: abs(picks[k] - peak))
            picks[contact_pick] = peak
        else:
            contact_pick = min(max(contact_override, 0), len(picks) - 1)

    # Use one source-space ground anchor for the whole sequence. A per-frame
    # feet centroid would pin alternating feet to the same game x and yank
    # the torso; a median anchor lets the feet stride around a stable root.
    prepared = []
    anchor_candidates: list[float] = []
    for p in picks:
        img = frames[p]
        bbox = img.getbbox()
        assert bbox, f"empty extracted frame at source frame {src_indices[p]}"
        alpha_t = alphas[p][bbox[1]:bbox[3], bbox[0]:bbox[2]]
        center_x = feet_center_x(alpha_t)
        source_anchor = bbox[0] + (center_x if center_x is not None else alpha_t.shape[1] / 2)
        anchor_candidates.append(source_anchor)
        prepared.append((p, img, bbox, source_anchor))
    ground_anchor = float(np.median(anchor_candidates)) if anchor_candidates else 0.0

    out.mkdir(parents=True, exist_ok=True)
    metas = []
    for n, (p, img, bbox, _source_anchor) in enumerate(prepared):
        trimmed = img.crop(bbox)
        nw = max(1, round(trimmed.width * scale))
        nh = max(1, round(trimmed.height * scale))
        trimmed = trimmed.resize((nw, nh), Image.LANCZOS)
        if saturation != 1.0:
            red, green, blue, alpha = trimmed.split()
            rgb = ImageEnhance.Color(Image.merge("RGB", (red, green, blue))).enhance(saturation)
            trimmed = rgb.convert("RGBA")
            trimmed.putalpha(alpha)
        pivot_x = (ground_anchor - bbox[0]) / max(1, bbox[2] - bbox[0])
        name = f"{n:02d}.png"
        trimmed.save(out / name)
        metas.append({"file": name, "src_frame": src_indices[p],
                      "pivot": {"x": round(min(0.95, max(0.05, pivot_x)), 4), "y": 1.0}})
    meta = {"clip": clip.name, "fps": fps, "contact_index": contact_pick,
            "frames": metas, "target_core_h": target_core,
            "loop": loop, "saturation": saturation, "crop": crop,
            "ground_anchor_src_x": round(ground_anchor, 2)}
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
