"""Create a wide-margin framing variant of the Lü Bu master for attempt-3
rush/spin regeneration. The video model preserves the reference image's
composition, so a master with the figure at ~58% of frame height on a
square magenta canvas makes the whole clip start (and stay) smaller,
leaving room for cape and halberd at full extension. The immutable master
is untouched; this is a derived production reference."""
from pathlib import Path

from PIL import Image

src = Image.open("production/masters/lu-bu-master.png").convert("RGB")
canvas = Image.new("RGB", (1024, 1024), (255, 0, 255))
target_h = 900
scaled = src.resize((round(src.width * target_h / src.height), target_h), Image.LANCZOS)
canvas.paste(scaled, ((1024 - scaled.width) // 2, 1024 - target_h - 40))
out = Path("production/masters/lu-bu-master-framed.png")
canvas.save(out)
print(f"saved {out} figure {scaled.size} on 1024x1024")
