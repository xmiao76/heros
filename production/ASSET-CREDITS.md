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
| `production/frames/*.png` (21 poses) | Image generation with the weapon masters as reference images | slash, kick, chop, stride, spin, hurt, down, getup, victory (Guan Yu, all with guandao); swing, guard, charge, grab, stride, spin, hurt, down, getup, victory (Lü Bu, all with halberd). The unarmed first set is preserved in `production/frames-unarmed-superseded/` |
| `production/sheets/game-size-check.png` | Composition check | Both masters cut out and composited onto the clearing at 1280×720 game size |
| `public/assets/*.webp/.json` | `production/scripts/build_atlases.py` (Pillow + OpenCV) | Backdrop removal (border-connected components + edge cleanup), small-island cleanup, measured body height, feet-aligned pivots stored per frame, approved video sequences, shelf-packed WebP atlases (up to 4096 px wide) |

## Motion video

Two genuine Muse Video clips ship in normal play:

- Guan Yu's walk (`production/clips/guan-walk.mp4`): one gait cycle extracted
  to 12 distance-driven frames.
- Lü Bu's Spinning Breakaway (`production/clips/lu-spin.mp4`): generated from
  the portrait-padded master, cropped to the studio area and extracted to
  10 frames with a manually reviewed contact frame.

A third genuine Guan Yu slash clip is archived but not shipped because the
blade drops out in its contact frames. The complete attempt log, including
the pre-fix identical avatar downloads and later blob/browser retrieval
failures, is in `production/clips/README.md`. Remaining actions use
master-consistent pose sequences driven by the game's own timing, movement,
collision and damage code; the atlas builder's explicit approval gate keeps
unreviewed footage out.

## Audio

All sound is synthesized at runtime with WebAudio (`src/audio.ts`) — no audio
files, no samples. Distinct voices for steps, swings, hits, blocks, landings,
grabs, the Dragon Burst, phase stings and KO, plus a phase-reactive
drum-and-pluck loop.

## Code

TypeScript + Phaser 3 + Vite. Phaser is MIT-licensed. Everything else was
written for this project.
