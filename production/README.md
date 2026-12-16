# Production archive — Duel on Huarong Road

How the shipped art was made (requirements §5). Everything here is original
work generated for this project with the owner's existing subscriptions;
no runtime AI is used by the game.

## Masters (`masters/`, immutable references)

| File | Tool | Notes |
| --- | --- | --- |
| `guan-yu-master.png` | `image_generate` (gpt-image-2), 1024×1536 | Full body, green robes, long beard, Green Dragon crescent blade, flat magenta backdrop |
| `lu-bu-master.png` | same | Full body, red cape, pheasant plumes, sky-piercer halberd, magenta backdrop |
| `clearing-master.png` | same, 1672×941 | Empty Huarong Road clearing |

`sheets/game-size-check.png` — both keyed masters composited on the clearing
at 1280×720 game size (script: `scripts/game_size_check.py`). Observed:
consistent scale/lighting; slight magenta spill on Guan Yu's beard, repaired
in the atlas build by the despill pass.

## Video clips (`clips/`)

Generated one action per clip with the local Grok helper
(`node <game-tools>/video-from-file.mjs <request>.json`,
model `grok-imagine-video-1.5`, 3 s, 480p, master as image reference,
magenta backdrop, locked camera). Request JSONs with exact prompts are kept
beside the clips. Attempt log (≤3 per action, repair before retry):

| Action | Attempts | Outcome |
| --- | --- | --- |
| Guan walk | 1 (`guan-walk.mp4`) | Good cycle; loop frames 12–23 |
| Guan slash | 1 (`guan-slash.mp4`) — blade thinned to a sword-like edge at extension and left the frame; 2 (`guan-slash2.mp4`) — diagonal chop, broad blade visible throughout | Attempt 2 selected; attempt 1 kept here as failed-attempt evidence |
| Lü Bu rush | 1 (`lu-rush.mp4`) | Warning crouch 6–12, charge 13–32, brake 33–37 |
| Lü Bu walk | 1 (`lu-walk.mp4`) — high-knee marching, rejected; 2 (`lu-walk2.mp4`) — low strides | Attempt 2 selected (frames 17–28); attempt 1 kept as evidence |

## From clip to shipped sprite (reproducible)

```powershell
$py = 'C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/.venv/Scripts/python.exe'
$s  = 'C:/Users/qiyu0/AppData/Local/DeepSeekSuperagent/game-tools/asset-pipeline.py'
& $py $s extract   production/clips/<clip>.mp4 production/frames-video/<clip> --fps 12
& $py $s remove-bg production/frames-video/<clip> production/frames-video/<clip>-keyed --method chroma --color ff00ff
# inspect numbered contact sheet, record frame selection in build script:
& $py production/scripts/build_atlases.py   # despill + pack WebP atlases + src/anim-data.json
```

`frames-video/` is git-ignored (regenerable); the numbered contact sheets
used for every frame selection are archived in `sheets/`. All clips decoded
to 448×672 frames despite the 1:1 request — the pipeline never rescales
poses independently, and the atlas builder uses the shared canvas/ground
anchor (ground y=650) for every action of both fighters.

## Credits

- Character/background masters and motion: AI-generated for this project
  (gpt-image-2 stills, grok-imagine-video-1.5 clips), original designs.
- Sound: synthesized in code (`src/audio.ts`), no samples.
- No third-party art, music or ripped game assets. *Warriors of Fate* is a
  setting/rhythm reference only, per `requirements.md` §2.
