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
SHEETS = ROOT / "production" / "sheets"
OUT = ROOT / "public" / "assets"

CANVAS_H = 768  # portrait source height normalized to this
POSE_ORDER = ["idle", "stride", "punch", "kick", "chop", "spin", "hurt", "down", "getup",
              "swing", "guard", "charge", "grab"]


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


def process(path: Path) -> tuple[Image.Image, dict]:
    """Cut out and trim one pose at native resolution. Scaling happens later,
    once the canonical standing height is known (see build)."""
    src = Image.open(path)
    cut = remove_backdrop(src)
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
            continue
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

    # Shelf-pack onto one atlas page.
    pad = 4
    page_w = 2048
    x = y = pad
    row_h = 0
    placed: dict[str, tuple[int, int]] = {}
    for name in [p for p in POSE_ORDER if p in sprites]:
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
    # Canonical BODY height (head-to-feet) in atlas px, measured on a standing
    # pose's central column band. The idle frame's bbox height cannot be used:
    # a raised polearm extends well above the head and would shrink the body.
    def core_h(img: Image.Image) -> int:
        a = np.asarray(img.split()[3]) > 128
        w = img.width
        band = a[:, int(w * 0.38):int(w * 0.62)]
        counts = band.sum(axis=1)
        rows = np.where(counts > max(3, band.shape[1] * 0.04))[0]
        return int(rows[-1] - rows[0]) if len(rows) else img.height

    body_h = core_h(sprites["stride"]) if "stride" in sprites else core_h(sprites["idle"])

    OUT.mkdir(parents=True, exist_ok=True)
    atlas.save(OUT / f"{prefix}.webp", "WEBP", lossless=False, quality=88, method=6)
    data = {"frames": frames_json,
            "meta": {"app": "production/scripts/build_atlases.py",
                     "image": f"{prefix}.webp", "format": "RGBA8888",
                     "size": {"w": page_w, "h": page_h}, "scale": "1",
                     "bodyHeightPx": body_h}}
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
    build("guan", ["idle", "stride", "punch", "kick", "chop", "spin", "hurt", "down", "getup"])
    build("lu", ["idle", "stride", "swing", "guard", "charge", "grab", "spin", "hurt", "down"])
    build_background()
