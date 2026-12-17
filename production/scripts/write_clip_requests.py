"""Emit production/clips/request-<name>.json for the G4 animation batch.

Every prompt follows the §5 rules: one action per clip, the master as the
image reference, locked static camera, side profile, flat magenta backdrop
unchanged, full body + whole weapon in frame with margin, fighter stays
centred (game code supplies travel). Guan Yu faces frame right, Lü Bu
frame left, matching the shipped G1 clips.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLIPS = ROOT / "production" / "clips"
W = "C:/Users/qiyu0/.dsh/state/superagent/work/redo-game-from-scratch-7fb6c9c02fa3"
GUAN = f"{W}/production/masters/guan-yu-master.png"
LU = f"{W}/production/masters/lu-bu-master.png"
OUT = f"{W}/production/clips"

GY = "The same warrior from the reference image, identical face, long black beard, green robes and guandao polearm with its broad crescent blade. Locked-off static camera, side profile view facing frame right, flat solid magenta background stays completely unchanged, even lighting. Full body and the entire polearm always fully visible with margin, he stays in the centre of frame and does not travel, no camera motion, no zoom."
LB = "The same warlord from the reference image, identical face, pheasant-plume crown, red cape, heavy armor and fangtian halberd with crescent side blades. Locked-off static camera, side profile view facing frame left, flat solid magenta background stays completely unchanged, even lighting. Full body, both plumes and the entire halberd always fully visible with margin, he stays in the centre of frame and does not travel, no camera motion, no zoom."

REQUESTS = {
    "lu-swing": (LU, 3, f"{LB} In place, he performs ONE enormous broad horizontal sweep with the halberd: he hauls the halberd far back over his shoulder in a slow heavy windup that twists his whole torso away, then uncoils in a sweeping arc through frame left at chest height, following through until his weight settles, then slowly recovers his guard. The windup is long and unmistakable."),
    "guan-slash-return": (GUAN, 3, f"{GY} In place, feet planted, he performs ONE fast backhand return slash: starting with the guandao held low at his left side blade-down, he whips it back across his body in a rising diagonal arc toward frame right, finishing with the blade high at frame right, then settles into a guard stance."),
    "lu-spin": (LU, 3, f"{LB} In place, he performs ONE desperate spinning breakaway: he crouches and coils with the halberd pulled in tight, then explodes into a full 360-degree spin with the halberd extended horizontally at full reach, cape flaring out, and finishes in a low exhausted crouch, head down, catching his breath."),
    "guan-finisher": (GUAN, 3, f"{GY} In place, he performs ONE devastating overhead finishing chop: he steps in, raises the guandao high above his head with both hands until his body stretches tall, then brings it down in a single crushing vertical chop toward the ground at frame right, blade ending low, and remains bent over the blow for a moment before recovering."),
    "lu-down": (LU, 4, f"{LB} He is struck down: he staggers backward clutching at the air, crashes onto his back on the ground with limbs sprawled and the halberd falling beside him, lies still breathing hard for a moment, then rolls onto his side, pushes himself up to one knee using the halberd as a crutch, and finally stands, shaking his head. His whole body stays in frame including while lying down."),
    "guan-down": (GUAN, 4, f"{GY} He is struck down: he reels backward with the impact, stumbles and crashes onto his back on the ground, guandao clattering beside him, lies still for a moment, then rolls to his side, drags himself up to one knee leaning on the guandao shaft, and rises back to his feet into a guard stance. His whole body stays in frame including while lying down."),
    "lu-grab": (LU, 4, f"{LB} In place, he performs a grab and throw on an imaginary opponent at frame left: he lunges in and seizes with his free left hand at chest height, hauls the invisible opponent up off the ground holding them aloft one-handed for a moment, then hurls them away toward frame left with a full-body throwing motion, finishing overextended and off-balance."),
    "guan-spin": (GUAN, 3, f"{GY} In place, he performs ONE whirling 360-degree spinning strike: he pivots on one foot and spins his whole body around once with the guandao extended horizontally at full reach, robes and beard flying outward, blade sweeping a complete circle around him, ending back facing frame right in a guard stance."),
    "lu-guard": (LU, 3, f"{LB} In place, he snaps into a defensive guard: he brings the halberd up crosswise in front of his body with both hands, shaft diagonal across his chest, braces his legs wide and leans slightly into the block, holds the braced guard stance firmly, then lowers it back to a ready position."),
    "guan-dash": (GUAN, 3, f"{GY} In place like on a treadmill, he bursts into a sudden explosive dash toward frame right: two driving strides with the guandao tucked back, then he slams forward with a powerful shoulder rush, leading shoulder and guandao butt driving through frame right at chest height, skidding to a stop bent forward with the effort."),
    "lu-idle": (LU, 3, f"{LB} He stands in a watchful guard stance, halberd held diagonally across his body, breathing steadily: chest rising and falling, slight shifts of weight between his feet, cape stirring faintly, plumes swaying almost imperceptibly. Calm, heavy, menacing stillness — a seamless idle loop."),
    "guan-jumpkick": (GUAN, 3, f"{GY} In place, he performs ONE flying jump kick toward frame right: he crouches, leaps into the air tucking the guandao back behind him, extends one leg in a powerful straight kick at the peak of the jump with his body stretched horizontal, then lands back on the ground in a crouch and recovers to a guard stance."),
    "guan-idle": (GUAN, 3, f"{GY} He stands in a calm guard stance, guandao held diagonally across his body, breathing slow and deep: chest rising and falling, his long beard and robe hems stirring slightly, small steady shifts of balance. Dignified stillness — a seamless idle loop."),
    "guan-slash-thrust": (GUAN, 3, f"{GY} In place, he performs ONE driving step-in thrust slash: he lunges forward one long step and drives the guandao ahead of him in a level thrust toward frame right, body stretched out long behind the shaft with the crescent blade leading, then pulls it back and settles into a guard stance."),
    "lu-victory": (LU, 3, f"{LB} In triumph after victory, he plants his feet wide, throws his head back and raises the halberd high above his head with one hand, cape billowing, holding the dominant victorious pose with a cold proud stare toward frame left."),
    "guan-victory": (GUAN, 3, f"{GY} In quiet triumph after victory, he lowers the guandao, plants its butt on the ground beside him and stands tall with one hand resting on the shaft, stroking his long beard once with the other hand, calm and dignified, facing frame right."),
}


def main() -> int:
    for name, (master, duration, prompt) in REQUESTS.items():
        payload = {
            "prompt": prompt,
            "imagePath": master,
            "outputDir": OUT,
            "duration": duration,
            "aspect_ratio": "1:1",
            "resolution": "480p",
        }
        path = CLIPS / f"request-{name}.json"
        path.write_text(json.dumps(payload, indent=1), encoding="utf-8")
        print(path.name)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
