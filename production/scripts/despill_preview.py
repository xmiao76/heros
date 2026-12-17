"""Before/after despill check on one keyed frame, on a clearing crop."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from build_atlases import despill  # noqa: E402
from PIL import Image  # noqa: E402

src = Path("production/frames-video/lu-idle-keyed/frame-0010.png")
frame = Image.open(src).convert("RGBA")
bg = Image.open("production/masters/clearing-master.png").convert("RGB").resize((1280, 720))
before = bg.convert("RGBA")
before.alpha_composite(frame.resize((299, 448)), (180, 180))
after = bg.convert("RGBA")
after.alpha_composite(despill(frame).resize((299, 448)), (700, 180))
out = Image.new("RGBA", (1280, 720))
out.alpha_composite(before.crop((0, 0, 640, 720)), (0, 0))
out.alpha_composite(after.crop((520, 0, 1160, 720)), (640, 0))
out.convert("RGB").save("production/sheets/despill-preview.png")
print("saved production/sheets/despill-preview.png (left=before, right=after)")
