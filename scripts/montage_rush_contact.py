"""Labelled montage of the manual-step rush-contact screenshots."""
import json
from pathlib import Path

from PIL import Image, ImageDraw

DIR = Path("docs/screenshots/g2/rush-contact")
log = json.loads((DIR / "rush-contact-log.json").read_text(encoding="utf-8"))
shots = [s for s in log["shots"] if log["hitTick"] - 3 <= s["tick"] <= log["hitTick"] + 2]
panels = []
for s in shots:
    im = Image.open(DIR / s["file"]).convert("RGB")
    bar = Image.new("RGB", (im.width, 36), (16, 14, 10))
    d = ImageDraw.Draw(bar)
    hit = "  HIT dmg10" if s["events"] else ""
    label = f"tick {s['tick']}  gap {s['gap']}  GuanHP {s['guanHp']}  Lu {s['luMove']}/{s['luMoveT']}  {s['luFrame']}{hit}"
    d.text((8, 10), label, fill=(243, 233, 210))
    canvas = Image.new("RGB", (im.width, im.height + 36))
    canvas.paste(bar, (0, 0))
    canvas.paste(im, (0, 36))
    panels.append(canvas)
width = max(p.width for p in panels)
height = sum(p.height for p in panels)
out = Image.new("RGB", (width, height))
y = 0
for p in panels:
    out.paste(p, (0, y))
    y += p.height
out.save(DIR / "contact-montage.png")
print("saved", out.size, "hitTick", log["hitTick"])
