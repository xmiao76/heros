"""Build transparent WebP sprite atlases + Phaser atlas JSON from pose images.

Pipeline (requirements.md sec.5 step 3): remove the plain backdrop, clean the
edge, align feet/scale against the master (idle) frame, pack the frames and
emit per-frame pivots. The game (not the art) controls movement and damage.

Usage: python production/scripts/build_atlases.py
Outputs: public/assets/{guan,lu}.webp + {guan,lu}.json (Phaser atlas hash),
         public/assets/clearing.webp,
         production/sheets/{guan,lu}-contact-sheet.png
"""
from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
FRAMES = ROOT / "production" / "frames"
VIDEO_FRAMES = ROOT / "production" / "frames-video"
SHEETS = ROOT / "production" / "sheets"
OUT = ROOT / "public" / "assets"

# Video footage is reviewed before it can ship. Keeping this allowlist
# explicit prevents an extracted but flawed clip (for example a blade
# dropping out mid-swing) from silently replacing a readable pose sequence.
APPROVED_VIDEO_ACTIONS = {"walk", "spin"}

CANVAS_H = 768  # portrait source height normalized to this
POSE_ORDER = ["idle", "stride", "punch", "kick", "chop", "spin", "hurt", "down", "getup",
              "victory", "swing", "guard", "charge", "grab"]


def remove_backdrop(img: Image.Image, tol: float = 46.0) -> Image.Image:
    """Matte out a solid backdrop: border-connected near-backdrop components."""
    rgb = np.asarray(img.convert("RGB")).astype(np.int32)
    h, w, _ = rgb.shape
    corners = np.array([rgb[2, 2], rgb[2, w - 3], rgb[h - 3, 2], rgb[h - 3, w - 3]])
    bg = corners.mean(axis=0)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    near = (dist < tol).astype(np.uint8)
    n, labels = cv2.connectedComponents(near, connectivity=4)
    border = set(labels[0, :].tolist()) | set(labels[-1, :].tolist()) \
        | set(labels[:, 0].tolist()) | set(labels[:, -1].tolist())
    is_bg = np.isin(labels, list(border - {0}))
    alpha = np.where(is_bg, 0, 255).astype(np.uint8)
    soft = np.clip((dist - tol * 0.5) / max(tol * 0.5, 1.0), 0.0, 1.0)
    alpha = np.minimum(alpha, (soft * 255).astype(np.uint8))
    # Erode the matte by ~1px to eat the grey fringe, then feather.
    alpha = cv2.erode(alpha, np.ones((3, 3), np.uint8))
    out = img.convert("RGBA")
    out.putalpha(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.7)))
    return out


def remove_small_alpha_islands(img: Image.Image, min_fraction: float = 0.008) -> Image.Image:
    """Remove disconnected matte debris while preserving separate weapons.

    Studio-floor fragments and generator speckles are usually far below one
    percent of the body. A weapon lying beside a knocked-down fighter is a
    much larger component, so this threshold preserves it.
    """
    arr = np.asarray(img)
    alpha = arr[:, :, 3]
    mask = (alpha > 24).astype(np.uint8)
    count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    if count <= 2:
        return img
    areas = stats[1:, cv2.CC_STAT_AREA]
    largest = int(areas.max())
    keep = [0]
    keep += [i for i, area in enumerate(areas, start=1) if area >= largest * min_fraction]
    cleaned = np.where(np.isin(labels, keep), alpha, 0).astype(np.uint8)
    out = img.convert("RGBA")
    out.putalpha(Image.fromarray(cleaned))
    return out


def core_h(img: Image.Image) -> int:
    """Head-to-feet estimate from dense rows in a central column band."""
    a = np.asarray(img.split()[3]) > 128
    w = img.width
    band = a[:, int(w * 0.38):int(w * 0.62)]
    counts = band.sum(axis=1)
    rows = np.where(counts > max(3, band.shape[1] * 0.04))[0]
    return int(rows[-1] - rows[0]) if len(rows) else img.height


def process(path: Path) -> tuple[Image.Image, dict]:
    """Cut out and trim one pose at native resolution. Scaling happens later,
    once the canonical standing height is known (see build)."""
    src = Image.open(path)
    cut = remove_small_alpha_islands(remove_backdrop(src))
    bbox = cut.getbbox()
    assert bbox, f"empty cutout: {path}"
    x0, y0, x1, y1 = bbox
    bw, bh = x1 - x0, y1 - y0
    pivot_x = (src.width / 2 - x0) / bw
    pivot_x = min(0.95, max(0.05, pivot_x))
    meta = {
        "pivot": {"x": round(pivot_x, 4), "y": 1.0},
        "src_w": src.width, "src_h": src.height, "bw": bw, "bh": bh,
        "wide": src.width > src.height,
    }
    return cut.crop(bbox), meta


def build(prefix: str, poses: list[str]) -> None:
    raw: dict[str, Image.Image] = {}
    metas: dict[str, dict] = {}
    for pose in poses:
        p = FRAMES / f"{prefix}-{pose}.png"
        if not p.exists():
            raise FileNotFoundError(f"required pose frame missing: {p}")
        raw[pose], metas[pose] = process(p)

    # Canonical standing height (atlas px at the portrait canvas scale),
    # measured on a standing portrait pose. Generated poses share one crop
    # per orientation, but a master can come back in the other orientation;
    # falls back to the tallest portrait frame.
    def portrait_h(pose: str) -> float | None:
        m = metas.get(pose)
        return m["bh"] * (CANVAS_H / m["src_h"]) if m and not m["wide"] else None

    canonical_h = portrait_h("stride") or portrait_h("idle") or max(
        (portrait_h(p) or 0) for p in raw)

    sprites: dict[str, Image.Image] = {}
    for pose, img in raw.items():
        m = metas[pose]
        if pose == "down":
            # Lying: body length runs along the frame width.
            scale = canonical_h / m["bw"]
        elif m["wide"]:
            # Standing figure in a landscape frame: match canonical height.
            scale = canonical_h / m["bh"]
        else:
            # Portrait poses share one constant canvas scale (pose heights
            # like crouches stay truthful instead of normalizing per pose).
            scale = CANVAS_H / m["src_h"]
        nw = max(1, round(img.width * scale))
        nh = max(1, round(img.height * scale))
        sprites[pose] = img.resize((nw, nh), Image.LANCZOS)

    # Approved video-derived sequences arrive pre-cut and pre-scaled by
    # extract_video.py. Preserve their source order and contact marker; the
    # scene resolves simulation state to a frame without letting video
    # timing affect movement, collisions or damage.
    video_actions: dict[str, dict] = {}
    if VIDEO_FRAMES.exists():
        for clip_dir in sorted(VIDEO_FRAMES.glob(f"{prefix}-*")):
            if not clip_dir.is_dir():
                continue
            action = clip_dir.name[len(prefix) + 1:]
            if action not in APPROVED_VIDEO_ACTIONS:
                continue
            meta_path = clip_dir / "meta.json"
            if not meta_path.exists():
                raise FileNotFoundError(f"approved video metadata missing: {meta_path}")
            clip_meta = json.loads(meta_path.read_text(encoding="utf-8"))
            names: list[str] = []
            for index, entry in enumerate(clip_meta.get("frames", [])):
                frame_path = clip_dir / entry["file"]
                if not frame_path.exists():
                    raise FileNotFoundError(f"approved video frame missing: {frame_path}")
                name = f"v{action}{index:02d}"
                sprites[name] = remove_small_alpha_islands(
                    Image.open(frame_path).convert("RGBA")
                )
                metas[name] = {"pivot": entry.get("pivot", {"x": 0.5, "y": 1.0})}
                names.append(name)
            if names:
                video_actions[action] = {
                    "frames": names,
                    "contactIndex": int(clip_meta.get("contact_index", 0)),
                    "clip": clip_meta.get("clip"),
                    "fps": clip_meta.get("fps"),
                }

    # Shelf-pack onto one atlas page. A wider page keeps added video rows
    # below the 4096px texture limit still supported by older WebGL devices.
    pad = 4
    page_w = 4096 if video_actions else 2048
    x = y = pad
    row_h = 0
    placed: dict[str, tuple[int, int]] = {}
    order = [p for p in POSE_ORDER if p in sprites]
    order += [name for name in sprites if name not in order]
    for name in order:
        im = sprites[name]
        if x + im.width + pad > page_w:
            x = pad
            y += row_h + pad
            row_h = 0
        placed[name] = (x, y)
        x += im.width + pad
        row_h = max(row_h, im.height)
    page_h = y + row_h + pad
    # round up to a multiple of 4 for WebP friendliness
    page_h = (page_h + 3) // 4 * 4
    atlas = Image.new("RGBA", (page_w, page_h), (0, 0, 0, 0))
    frames_json: dict[str, dict] = {}
    for name, (px, py) in placed.items():
        im = sprites[name]
        atlas.alpha_composite(im, (px, py))
        frames_json[name] = {
            "frame": {"x": px, "y": py, "w": im.width, "h": im.height},
            "rotated": False, "trimmed": True,
            "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height},
            "sourceSize": {"w": im.width, "h": im.height},
            "pivot": metas[name]["pivot"],
        }
    # Canonical BODY height (head-to-feet) in atlas px. The idle frame's bbox
    # height cannot be used: a raised polearm extends well above the head.
    body_h = core_h(sprites["stride"]) if "stride" in sprites else core_h(sprites["idle"])
    core_table = {name: core_h(img) for name, img in sprites.items()}
    print(f"{prefix} core heights: {core_table}")
    for action, data in video_actions.items():
        cores = sorted(core_table[name] for name in data["frames"])
        median_core = cores[len(cores) // 2]
        if abs(median_core - body_h) / body_h > 0.15:
            raise ValueError(
                f"{prefix} video action {action!r} median core {median_core} "
                f"differs from body height {body_h} by more than 15%"
            )
    if page_h > 4096:
        raise ValueError(f"{prefix} atlas page height {page_h} exceeds 4096px")

    OUT.mkdir(parents=True, exist_ok=True)
    atlas.save(OUT / f"{prefix}.webp", "WEBP", lossless=False, quality=88, method=6)
    data = {"frames": frames_json,
            "meta": {"app": "production/scripts/build_atlases.py",
                     "image": f"{prefix}.webp", "format": "RGBA8888",
                     "size": {"w": page_w, "h": page_h}, "scale": "1",
                     "bodyHeightPx": body_h,
                     "videoActions": video_actions}}
    (OUT / f"{prefix}.json").write_text(json.dumps(data, indent=1), encoding="utf-8")

    # Contact sheet for production review (checkerboard-free mid-grey bg).
    sheet = Image.new("RGBA", atlas.size, (96, 96, 96, 255))
    sheet.alpha_composite(atlas)
    SHEETS.mkdir(parents=True, exist_ok=True)
    sheet.convert("RGB").save(SHEETS / f"{prefix}-contact-sheet.png")
    print(f"{prefix}: {len(sprites)} frames -> {page_w}x{page_h} atlas")


def build_background() -> None:
    bg = Image.open(ROOT / "production" / "masters" / "clearing-master.png").convert("RGB")
    bg = bg.resize((1920, 1080), Image.LANCZOS)
    bg.save(OUT / "clearing.webp", "WEBP", quality=86, method=6)
    print("clearing: 1920x1080")


if __name__ == "__main__":
    build("guan", ["idle", "stride", "punch", "kick", "chop", "spin", "hurt", "down", "getup", "victory"])
    build("lu", ["idle", "stride", "swing", "guard", "charge", "grab", "spin", "hurt", "down", "getup", "victory"])
    build_background()
