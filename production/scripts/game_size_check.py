"""Composite both keyed masters on the clearing at game size (1280x720).

G1 evidence only: identity/scale/readability check before any video work.
Chroma: distance to #FF00FF with a soft edge ramp; magenta despill on edges.
Body scale: Guan Yu figure scaled to 400 px tall (incl. weapon), Lu Bu to
425 px — his body reads ~6% taller, per requirements (taller figure).
Ground anchor: bottom of boots at a shared ground line y=575.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
MASTERS = ROOT / "production" / "masters"
OUT = ROOT / "production" / "sheets" / "game-size-check.png"


def key_magenta(img: Image.Image) -> Image.Image:
    a = np.asarray(img.convert("RGB")).astype(np.float32)
    magenta = np.array([255.0, 0.0, 255.0], dtype=np.float32)
    dist = np.sqrt(((a - magenta) ** 2).sum(axis=2))
    alpha = np.clip((dist - 40.0) / 80.0, 0.0, 1.0)
    # Despill: where magenta-ish, pull R/B toward G.
    spill = np.clip((120.0 - dist) / 120.0, 0.0, 1.0) * (alpha > 0)
    a[..., 0] = a[..., 0] * (1 - 0.6 * spill) + a[..., 1] * (0.6 * spill)
    a[..., 2] = a[..., 2] * (1 - 0.6 * spill) + a[..., 1] * (0.6 * spill)
    out = np.dstack([a.astype(np.uint8), (alpha * 255).astype(np.uint8)])
    rgba = Image.fromarray(out, "RGBA")
    bbox = rgba.getchannel("A").getbbox()
    return rgba.crop(bbox) if bbox else rgba


def place(canvas: Image.Image, fig: Image.Image, height: int, center_x: int, ground_y: int) -> None:
    w = round(fig.width * height / fig.height)
    scaled = fig.resize((w, height), Image.LANCZOS)
    canvas.alpha_composite(scaled, (center_x - w // 2, ground_y - height))


def main() -> int:
    bg = Image.open(MASTERS / "clearing-master.png").convert("RGB").resize((1280, 720), Image.LANCZOS)
    canvas = bg.convert("RGBA")
    guan = key_magenta(Image.open(MASTERS / "guan-yu-master.png"))
    lu = key_magenta(Image.open(MASTERS / "lu-bu-master.png"))
    shadow = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    from PIL import ImageDraw
    d = ImageDraw.Draw(shadow)
    d.ellipse([300, 560, 470, 592], fill=(0, 0, 0, 90))
    d.ellipse([790, 560, 980, 594], fill=(0, 0, 0, 90))
    canvas.alpha_composite(shadow)
    place(canvas, guan, 400, 385, 578)
    place(canvas, lu, 425, 885, 578)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    canvas.convert("RGB").save(OUT)
    print(f"wrote {OUT} guan_bbox={guan.size} lu_bbox={lu.size}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
