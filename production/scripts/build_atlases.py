"""Build shipped sprite atlases + animation data from keyed video frames.

Inputs : production/frames-video/<clip>-keyed/frame-NNNN.png (448x672,
         chroma-keyed by the game-tools asset pipeline; ground line ~650)
Outputs: public/assets/guan.webp + guan.json, lu.webp + lu.json
         (Phaser TEXTURE_ATLAS JSON-hash format, trimmed frames, pivot at
         the ground anchor), public/assets/clearing.webp and
         src/anim-data.json (action -> frames/timing/contact/source clip).

Repair step (§5 "repair usable footage first"): magenta despill on every
frame — pixels whose red/blue dominate green (chroma spill) are pulled
toward the green channel, strongest where alpha is partial (edges).

Frame selection below was made by inspecting the numbered contact sheets:
preparation -> contact -> follow-through -> recovery, stride phases matched
for loops. The `source` field keeps every shipped action traceable to its
archive clip.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FRAMES = ROOT / "production" / "frames-video"
PUBLIC = ROOT / "public" / "assets"
CANVAS = (448, 672)
GROUND_Y = 650
PIVOT_X = 215  # figure centre in the source canvas (frame-0001 bounds)

# action -> (clip keyed dir, [1-based frame numbers], ticksPerFrame, loop, contactFrame index or None)
GUAN_ACTIONS = {
    "idle": ("guan-slash2-keyed", [36, 37], 30, True, None),
    "walk": ("guan-walk-keyed", list(range(12, 24)), 5, True, None),
    # slash2: 7-11 raise/chamber, 14-16 chop (contact idx 6 ~ sim tick 12),
    # 22-24 blade low extended, 28/32/37 recover to diagonal guard.
    "slash": ("guan-slash2-keyed", [7, 8, 9, 10, 11, 14, 15, 16, 22, 24, 28, 32, 37], 2, False, 6),
}
LU_ACTIONS = {
    "idle": ("lu-rush-keyed", [2, 3], 30, True, None),
    # lu-walk attempt 1 marched with high knees; attempt 2 has low strides.
    "walk": ("lu-walk2-keyed", list(range(17, 29)), 6, True, None),
    # rushWarn: 6-12 lowers halberd + crouches (distinct warning pose)
    "rushWarn": ("lu-rush-keyed", [6, 8, 10, 12], 5, False, None),
    # rush charge cycle in place; game code supplies the travel
    "rush": ("lu-rush-keyed", list(range(17, 29)), 3, True, None),
    "rushRecover": ("lu-rush-keyed", [33, 34, 35, 36, 37], 5, False, None),
    # G1 placeholder reaction from the same clip (leaning crouch); replaced
    # by a dedicated hurt clip at G4 if the batch produces a usable one.
    "hurt": ("lu-rush-keyed", [8, 9], 7, False, None),
}
GUAN_ACTIONS["hurt"] = ("guan-walk-keyed", [4, 5], 7, False, None)


def despill(img: Image.Image) -> Image.Image:
    a = np.asarray(img.convert("RGBA")).astype(np.float32)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    magentaish = np.clip((np.minimum(r, b) - g) / 90.0, 0.0, 1.0)
    edge = 1.0 - (al / 255.0) * 0.55  # stronger on partial-alpha edges
    k = magentaish * edge * 0.85
    a[..., 0] = r * (1 - k) + g * k
    a[..., 2] = b * (1 - k) + g * k
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def load_frame(clip_dir: str, n: int) -> Image.Image:
    path = FRAMES / clip_dir / f"frame-{n:04d}.png"
    img = Image.open(path).convert("RGBA")
    if img.size != CANVAS:
        raise SystemExit(f"{path}: expected canvas {CANVAS}, got {img.size}")
    return despill(img)


def pack(fighter: str, actions: dict) -> dict:
    entries: list[tuple[str, Image.Image, tuple[int, int]]] = []  # name, trimmed, offset
    anim: dict[str, dict] = {}
    for action, (clip, numbers, tpf, loop, contact) in actions.items():
        names = []
        for i, n in enumerate(numbers):
            frame = load_frame(clip, n)
            bbox = frame.getchannel("A").getbbox()
            if bbox is None:
                raise SystemExit(f"{clip} frame {n}: empty after keying")
            trimmed = frame.crop(bbox)
            name = f"{fighter}/{action}/{i}"
            entries.append((name, trimmed, (bbox[0], bbox[1])))
            names.append(name)
        anim[action] = {
            "frames": names,
            "ticksPerFrame": tpf,
            "loop": loop,
            "source": f"production/clips/{clip.replace('-keyed', '')}.mp4 frames {numbers}",
        }
        if contact is not None:
            anim[action]["contactFrame"] = contact

    # Shelf-pack into <=2048-wide atlas.
    ATLAS_W = 2048
    x = y = 0
    shelf_h = 0
    placed: list[tuple[str, Image.Image, tuple[int, int], tuple[int, int]]] = []
    for name, img, offset in entries:
        if x + img.width > ATLAS_W:
            x = 0
            y += shelf_h + 2
            shelf_h = 0
        placed.append((name, img, offset, (x, y)))
        x += img.width + 2
        shelf_h = max(shelf_h, img.height)
    atlas_h = y + shelf_h
    atlas = Image.new("RGBA", (ATLAS_W, atlas_h), (0, 0, 0, 0))
    frames_json: dict[str, dict] = {}
    for name, img, (ox, oy), (px, py) in placed:
        atlas.alpha_composite(img, (px, py))
        frames_json[name] = {
            "frame": {"x": px, "y": py, "w": img.width, "h": img.height},
            "rotated": False,
            "trimmed": True,
            "spriteSourceSize": {"x": ox, "y": oy, "w": img.width, "h": img.height},
            "sourceSize": {"w": CANVAS[0], "h": CANVAS[1]},
            "pivot": {"x": PIVOT_X / CANVAS[0], "y": GROUND_Y / CANVAS[1]},
        }
    PUBLIC.mkdir(parents=True, exist_ok=True)
    atlas.save(PUBLIC / f"{fighter}.webp", "WEBP", quality=88, method=6)
    meta = {
        "frames": frames_json,
        "meta": {
            "app": "production/scripts/build_atlases.py",
            "image": f"{fighter}.webp",
            "format": "RGBA8888",
            "size": {"w": ATLAS_W, "h": atlas_h},
            "scale": "1",
        },
    }
    (PUBLIC / f"{fighter}.json").write_text(json.dumps(meta), encoding="utf-8")
    print(f"{fighter}: {len(entries)} frames, atlas {ATLAS_W}x{atlas_h}")
    return anim


def main() -> int:
    anim_data = {"guan": pack("guan", GUAN_ACTIONS), "lu": pack("lu", LU_ACTIONS)}
    (ROOT / "src" / "anim-data.json").write_text(json.dumps(anim_data, indent=1), encoding="utf-8")
    bg = Image.open(ROOT / "production" / "masters" / "clearing-master.png").convert("RGB")
    bg = bg.resize((1920, 1080), Image.LANCZOS)
    bg.save(PUBLIC / "clearing.webp", "WEBP", quality=84, method=6)
    print("wrote src/anim-data.json and public/assets/clearing.webp")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
