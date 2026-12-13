# Asset credits and production notes

All art is original and was generated for this project; nothing is copied from
*Warriors of Fate*, *Red Cliff* or any other production. Those works informed
only the setting, fight rhythm and live-action look, per requirements.md.

## Images

| Asset | Source | Notes |
| --- | --- | --- |
| `production/masters/guan-yu-master.png` | Image generation (ChatGPT subscription image model) from an original text prompt | Full-body live-action master, plain grey backdrop, side profile facing right, holding the Green Dragon crescent blade (*guandao*) |
| `production/masters/lu-bu-master.png` | Same | Full-body master facing left, red cape, holding the sky-piercer halberd (*fangtian huaji*) |
| `production/masters/*-superseded.png` | Same | First-round masters (Guan Yu unarmed, Lü Bu with sword) kept for history; replaced after the owner corrected requirements.md to give both fighters their well-known long weapons |
| `production/masters/clearing-master.png` | Same | Empty Huarong Road clearing, worn brown earth, rear tree line |
| `production/frames/*.png` (18 poses) | Image generation with the weapon masters as reference images | slash, kick, chop, stride, spin, hurt, down, getup (Guan Yu, all with guandao); swing, guard, charge, grab, stride, spin, hurt, down (Lü Bu, all with halberd). The unarmed first set is preserved in `production/frames-unarmed-superseded/` |
| `production/sheets/game-size-check.png` | Composition check | Both masters cut out and composited onto the clearing at 1280×720 game size |
| `public/assets/*.webp/.json` | `production/scripts/build_atlases.py` (Pillow + OpenCV) | Backdrop removal (border-connected components + edge cleanup), constant body scale vs the master, feet-aligned pivots stored per frame, shelf-packed 2048-px WebP atlases |

## Motion video

After the owner's plugin fix, one genuine clip was retrieved
(`production/clips/guan-slash.mp4`, Muse Video, with extracted keyframes in
`production/frames-video/guan-slash/`); all other regeneration attempts
failed at the plugin's download step. See `production/clips/README.md` for
the complete attempt log (Muse Video on two accounts, Grok Imagine Video).
The playable animation therefore uses the documented fallback:
master-consistent pose sequences (a "matching textured rig") driven by the
game's own timing, movement, collision and damage code. Attack readability
comes from distinct preparation/contact/recovery poses per move.

## Audio

All sound is synthesized at runtime with WebAudio (`src/audio.ts`) — no audio
files, no samples. Distinct voices for steps, swings, hits, blocks, landings,
grabs, the Dragon Burst, phase stings and KO, plus a phase-reactive
drum-and-pluck loop.

## Code

TypeScript + Phaser 3 + Vite. Phaser is MIT-licensed. Everything else was
written for this project.
