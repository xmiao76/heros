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
# Frames are packed at 2/3 scale: the display size in game is ~400 px tall,
# so 448-tall sources are ample, and full-size atlases exceeded 4096 px in
# height (a real GPU texture limit on some hardware — G1 reviewer risk).
PACK_SCALE = 2 / 3
SCALED_CANVAS = (round(CANVAS[0] * PACK_SCALE), round(CANVAS[1] * PACK_SCALE))

# action -> (clip keyed dir, [1-based frame numbers], ticksPerFrame, loop, contactFrame index or None)
# Selections made from the numbered contact sheets in production/sheets/;
# contactFrame is the index of the visually-extended (contact) pose and is
# timed to land inside the sim's active window (audited at G4).
GUAN_ACTIONS = {
    "idle": ("guan-idle-keyed", [3, 6, 9, 12, 15], 12, True, None),
    "walk": ("guan-walk-keyed", list(range(12, 24)), 5, True, None),
    # slash1 (chop, guan-slash attempt 2): 7-11 raise, 14-16 chop, 22-37 recover
    "slash1": ("guan-slash2-keyed", [7, 8, 9, 10, 11, 14, 15, 16, 22, 24, 28, 32, 37], 2, False, 6),
    # slash2 (backhand return): 20-27 backswing/raise, 29-30 blade extended
    "slash2": ("guan-slash-return-keyed", [23, 25, 26, 27, 28, 29, 30, 33, 36], 2, False, 6),
    # slash3 (step-in thrust): 8-14 lunge, 15-17 full extension
    "slash3": ("guan-slash-thrust-keyed", [8, 10, 12, 13, 14, 15, 17, 31, 34, 37], 2, False, 6),
    # slash4 (overhead finisher, attempt 2): 8-19 raise overhead, 21-25 slam down
    "slash4": ("guan-finisher2-keyed", [10, 12, 16, 19, 21, 22, 23, 24, 25, 28, 33], 2, False, 7),
    "dash": ("guan-dash-keyed", [14, 16, 18, 20, 22, 24], 2, False, None),
    "shoulder": ("guan-dash-keyed", [23, 25, 26, 28, 30, 33, 36], 3, False, 1),
    "jump": ("guan-jumpkick2-keyed", [14, 16], 6, False, None),
    "jumpkick": ("guan-jumpkick2-keyed", [17, 18, 19, 20, 21, 23, 25], 4, False, 2),
    # Dragon Burst spin (attempt 2; attempt 1 morphed the blade mid-spin)
    "burst": ("guan-spin2-keyed", [8, 10, 12, 14, 16, 18, 20, 22, 24, 27, 31, 35], 2, False, 5),
    "hurt": ("guan-down-keyed", [5, 7, 9], 5, False, None),
    "down": ("guan-down-keyed", [8, 10, 12, 14, 18, 22], 8, False, None),
    "getup": ("guan-down-keyed", [30, 34, 38, 43], 5, False, None),
    "grabbed": ("guan-down-keyed", [7, 8], 8, False, None),
    "thrown": ("guan-down-keyed", [11, 13, 15], 8, False, None),
    "victory": ("guan-victory-keyed", [6, 12, 18, 24, 30, 36], 10, False, None),
}
LU_ACTIONS = {
    "idle": ("lu-idle-keyed", [4, 10, 16, 22], 12, True, None),
    # lu-walk attempt 1 marched with high knees; attempt 2 has low strides.
    "walk": ("lu-walk2-keyed", list(range(17, 29)), 6, True, None),
    # Broad Swing: 8-24 back-turn windup (distinct warning), 26 sweep contact
    "swing": ("lu-swing-keyed", [8, 10, 12, 14, 17, 20, 22, 24, 26, 28, 31, 34, 37], 4, False, 8),
    "guard": ("lu-guard-keyed", [9, 11, 13, 16, 24, 31, 34, 36], 4, False, None),
    # Rush attempt 3 (framed master): 6-12 crouch+lower (warning),
    # 18-33 charge cycle with cape/halberd inside the frame, 34-37 brake.
    # Attempts 1-2 kept in the archive (cape cropped at source edge /
    # halberd head degraded) — see production/README.md.
    "rushWarn": ("lu-rush3-keyed", [6, 8, 10, 12], 5, False, None),
    "rush": ("lu-rush3-keyed", [19, 20, 23, 25, 27, 29, 31, 33], 3, True, None),
    "rushRecover": ("lu-rush3-keyed", [34, 35, 36, 37], 6, False, None),
    # Grab: 7-13 reach with free hand; hold sequence reaches->lifts->hurls
    "grab": ("lu-grab-keyed", [7, 9, 11, 13], 5, False, 2),
    "grabHold": ("lu-grab-keyed", [16, 19, 22, 26, 33, 40, 44, 47, 49], 3, False, None),
    "grabMiss": ("lu-grab-keyed", [13, 16, 19, 16, 11, 8], 4, False, None),
    # Spinning Breakaway attempt 3 (framed master): 8-12 coil, 15-25 full
    # 360 spin with cape inside the frame, 28-37 exhausted crouch.
    "spin": ("lu-spin3-keyed", [8, 10, 12, 15, 17, 19, 21, 23, 25, 28, 31, 34, 37], 4, False, 5),
    "hurt": ("lu-down-keyed", [5, 7, 9], 5, False, None),
    "down": ("lu-down-keyed", [6, 8, 10, 12, 14, 18, 24], 7, False, None),
    "getup": ("lu-down-keyed", [31, 34, 37, 40], 5, False, None),
    "victory": ("lu-victory-keyed", [13, 16, 20, 24, 30, 36], 8, False, None),
}


def despill(img: Image.Image) -> Image.Image:
    a = np.asarray(img.convert("RGBA")).astype(np.float32)
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    # Magenta chroma = how much the weaker of R/B exceeds G. The video model
    # also bakes purple into dark weapon shafts (fully opaque pixels), so
    # compress magenta chroma everywhere it is significant, not just edges:
    # pull R and B 75% of the way toward G where chroma > 25. Reds (cape,
    # armor trim) have B <= G and are untouched.
    chroma = np.minimum(r, b) - g
    strong = np.clip((chroma - 25.0) / 60.0, 0.0, 1.0) * 0.75
    a[..., 0] = r - (r - g) * strong
    a[..., 2] = b - (b - g) * strong
    # Near-pure magenta (some weapon shafts are rendered almost #FF00FF-lit
    # by the video model) cannot be saved by chroma compression — remap it
    # to a warm dark neutral derived from luminance (dark wood/iron tone).
    hard = np.clip((chroma - 50.0) / 55.0, 0.0, 1.0) * 0.92
    lum = 0.35 * r + 0.5 * g + 0.15 * b
    a[..., 0] = a[..., 0] * (1 - hard) + lum * 1.08 * hard
    a[..., 1] = g * (1 - hard) + lum * 0.82 * hard
    a[..., 2] = a[..., 2] * (1 - hard) + lum * 0.60 * hard
    # Edge pass for partial-alpha fringe, as before.
    magentaish = np.clip(chroma / 90.0, 0.0, 1.0)
    edge = 1.0 - (al / 255.0) * 0.55
    k = magentaish * edge * 0.85
    a[..., 0] = a[..., 0] * (1 - k) + g * k
    a[..., 2] = a[..., 2] * (1 - k) + g * k
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA")


def load_frame(clip_dir: str, n: int) -> Image.Image:
    path = FRAMES / clip_dir / f"frame-{n:04d}.png"
    img = Image.open(path).convert("RGBA")
    if clip_dir not in REFIT_CLIPS and img.size != CANVAS:
        raise SystemExit(f"{path}: expected canvas {CANVAS}, got {img.size}")
    return despill(img)


# Clips regenerated smaller-in-frame (silhouette repair, G4 rework): one
# transform per CLIP (never per action or per pose). The figure is rescaled
# to the standard height and placed on a per-clip VIRTUAL canvas sized to
# the union of every used frame (+margin), so nothing is cropped even at
# full weapon/cape extension; the atlas JSON carries that virtual size and
# pivot per frame. Anchored on frame 2 (the master pose every clip starts
# from): its ground/centre becomes the pivot.
REFIT_CLIPS = {"lu-rush3-keyed", "lu-spin3-keyed"}
TARGET_HEIGHT = {"guan": 626, "lu": 614}  # frame-0001 alpha height in G1 clips
REFIT_MARGIN = 8


def compute_refit(clip: str, used_numbers: list[int], fighter: str) -> dict:
    anchor = Image.open(FRAMES / clip / "frame-0002.png").convert("RGBA")
    abox = anchor.getchannel("A").getbbox()
    assert abox is not None
    boxes = []
    for n in sorted(set(used_numbers) | {2}):
        img = Image.open(FRAMES / clip / f"frame-{n:04d}.png").convert("RGBA")
        b = img.getchannel("A").getbbox()
        assert b is not None
        boxes.append(b)
    ux0 = min(b[0] for b in boxes)
    uy0 = min(b[1] for b in boxes)
    union_w = max(b[2] for b in boxes) - ux0
    union_h = max(b[3] for b in boxes) - uy0
    fig_h = abox[3] - abox[1]
    s = TARGET_HEIGHT[fighter] / fig_h
    t = {
        "s": s,
        "ux0": ux0,
        "uy0": uy0,
        "cx": (abox[0] + abox[2]) / 2,
        "by": abox[3],
        "vw": round(union_w * s) + 2 * REFIT_MARGIN,
        "vh": round(union_h * s) + 2 * REFIT_MARGIN,
    }
    print(f"  refit {clip}: x{s:.3f}, union {union_w}x{union_h}, figure {fig_h} -> {round(fig_h * s)}, virtual {t['vw']}x{t['vh']}")
    return t


def apply_refit(frame: Image.Image, t: dict) -> tuple[Image.Image, tuple[int, int], tuple[float, float]]:
    s = t["s"]
    scaled = frame.resize((round(frame.width * s), round(frame.height * s)), Image.LANCZOS)
    virtual = Image.new("RGBA", (t["vw"], t["vh"]), (0, 0, 0, 0))
    virtual.alpha_composite(scaled, (round(REFIT_MARGIN - t["ux0"] * s), round(REFIT_MARGIN - t["uy0"] * s)))
    packed = virtual.resize(
        (round(t["vw"] * PACK_SCALE), round(t["vh"] * PACK_SCALE)), Image.LANCZOS
    )
    pivot = (
        ((t["cx"] - t["ux0"]) * s + REFIT_MARGIN) / t["vw"],
        ((t["by"] - t["uy0"]) * s + REFIT_MARGIN) / t["vh"],
    )
    return packed, packed.size, pivot


def pack(fighter: str, actions: dict) -> dict:
    # entries: name, trimmed, offset, sourceSize, pivot (fractions)
    entries: list[tuple[str, Image.Image, tuple[int, int], tuple[int, int], tuple[float, float]]] = []
    anim: dict[str, dict] = {}
    # One refit transform per regenerated clip, from every frame it uses.
    transforms: dict[str, dict] = {}
    for clip in {c for c, *_ in actions.values()} & REFIT_CLIPS:
        used = [n for c, nums, *_ in actions.values() if c == clip for n in nums]
        transforms[clip] = compute_refit(clip, used, fighter)
    std_pivot = (PIVOT_X / CANVAS[0], GROUND_Y / CANVAS[1])
    for action, (clip, numbers, tpf, loop, contact) in actions.items():
        names = []
        raw_frames = [load_frame(clip, n) for n in numbers]
        if clip in transforms:
            prepped = [apply_refit(f, transforms[clip]) for f in raw_frames]
        else:
            prepped = [
                (f.resize(SCALED_CANVAS, Image.LANCZOS), SCALED_CANVAS, std_pivot) for f in raw_frames
            ]
        for i, n in enumerate(numbers):
            frame, source_size, pivot = prepped[i]
            bbox = frame.getchannel("A").getbbox()
            if bbox is None:
                raise SystemExit(f"{clip} frame {n}: empty after keying")
            trimmed = frame.crop(bbox)
            name = f"{fighter}/{action}/{i}"
            entries.append((name, trimmed, (bbox[0], bbox[1]), source_size, pivot))
            names.append(name)
        anim[action] = {
            "frames": names,
            "ticksPerFrame": tpf,
            "loop": loop,
            "source": f"production/clips/{clip.replace('-keyed', '')}.mp4 frames {numbers}",
        }
        if contact is not None:
            anim[action]["contactFrame"] = contact

    # Shelf-pack into a 4096-wide atlas so the height also stays under the
    # 4096 px texture limit many GPUs enforce (2048-wide packing reached
    # ~7000 px tall with the full G4 action set).
    ATLAS_W = 4096
    x = y = 0
    shelf_h = 0
    placed: list[tuple[str, Image.Image, tuple[int, int], tuple[int, int], tuple[int, int], tuple[float, float]]] = []
    for name, img, offset, source_size, pivot in entries:
        if x + img.width > ATLAS_W:
            x = 0
            y += shelf_h + 2
            shelf_h = 0
        placed.append((name, img, offset, (x, y), source_size, pivot))
        x += img.width + 2
        shelf_h = max(shelf_h, img.height)
    atlas_h = y + shelf_h
    atlas = Image.new("RGBA", (ATLAS_W, atlas_h), (0, 0, 0, 0))
    frames_json: dict[str, dict] = {}
    for name, img, (ox, oy), (px, py), (sw, sh), (pvx, pvy) in placed:
        atlas.alpha_composite(img, (px, py))
        frames_json[name] = {
            "frame": {"x": px, "y": py, "w": img.width, "h": img.height},
            "rotated": False,
            "trimmed": True,
            "spriteSourceSize": {"x": ox, "y": oy, "w": img.width, "h": img.height},
            "sourceSize": {"w": sw, "h": sh},
            "pivot": {"x": pvx, "y": pvy},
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
