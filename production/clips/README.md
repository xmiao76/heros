# Motion-video archive and attempt log

This folder is the production record for motion footage. It distinguishes
three different outcomes that were previously conflated: a task reported
success by the plugin, an actual usable clip downloaded, and footage that
was reviewed and shipped in the game.

## Shipped clips

| Fighter / action in play | Clip | Task | How it is used |
| --- | --- | --- | --- |
| Guan Yu — walk | `guan-walk.mp4` (832×896, 4 s, SHA-256 `ae32bd91…5367f`) | `muse-mxlh2opm-wditjy` | One 51-frame gait cycle extracted as 12 frames (`production/frames-video/guan-walk/`), shared ground anchor, colour-matched at 0.78 saturation, packed as `vwalk00`–`vwalk11`; phase advances by travelled distance in normal movement and dash |
| Lü Bu — Spinning Breakaway | `lu-spin.mp4` (768×1152, 5 s, SHA-256 `f1fb4310…476fc`) | `muse-mxlmyc2z-f1qc4k` | Generated from the portrait-padded master with a broad-swing prompt; the performed action is a full spinning swing, so after frame review it was used honestly for Spinning Breakaway. Cropped to the studio area (`0,328,768,527`), 10 frames, manually reviewed contact frame 4, packed as `vspin00`–`vspin09` |

## Archived but not shipped

| Clip | Reason |
| --- | --- |
| `guan-slash.mp4` (SHA-256 `a51461aa…f461b3`) | Genuine post-fix Guan Yu footage, but the blade drops out in the fastest contact frames and the feet are cropped. Extracted review frames are in `production/frames-video/guan-slash/`; the builder approval gate intentionally excludes `slash` |

## Pre-fix attempt log

Account xmiao76@gmail.com (Muse Video, tooling timeouts):

| Action | Task | Result |
| --- | --- | --- |
| Guan Yu punch | muse-mxlbxn1q-tg1hy7 | Timeout, result unknown, no file saved |
| Lü Bu swing | muse-mxlceo5c-bg5umu | Timeout waiting for conversation, no file saved |
| Guan Yu walk | muse-mxlcwdm4-ctaxe0 | Browser debug connection error, no file saved |

Grok Imagine Video (`video_generate`):

| Action | Result |
| --- | --- |
| Guan Yu punch | HTTP 403 `personal-team-blocked:spending-limit` (no credits) |

Account xmiao08@gmail.com before the owner's plugin fix: nine tasks reported
success but **all nine downloaded MP4s were the identical file** (SHA-256
`22ed0291bef6375c…a59d65a255`, 168,263 bytes), an unrelated plush/avatar
character. Frame extraction verified this. Tasks: muse-mxlddn7o-jaeghs
(punch), muse-mxldeun0-9mleuf (rush), muse-mxldfydx-lakxu3 (swing),
muse-mxldgyzw-h53lw1 (Guan walk), muse-mxldi32l-xsiohl (Lü walk),
muse-mxldj255-dxz45c (Lü hurt), muse-mxldk4rh-1pkmec (Guan hurt),
muse-mxldl218-t3xoft (Guan spin), muse-mxldmvbm-2yxo0l (account-pinned
punch retry). Those mislabeled copies were deleted; none was ever used.

## Post-fix regeneration (first delivery round)

| Action | Task | Result |
| --- | --- | --- |
| Guan Yu guandao slash | muse-mxlf1yuw-jcrs7l | **Retrieved**, archived as `guan-slash.mp4`; not shipped for the reason above |
| Guan Yu slash (wide retry) | muse-mxlf3ji8-ushtx3 | Attachment opened as a non-video blob — nothing downloaded |
| Lü Bu halberd swing (wide) | muse-mxlf69v4-r872hk | Browser debug connection error — nothing downloaded |
| Lü Bu walk | muse-mxlf7kev-mxftf7, muse-mxlfdnc3-6ntk35, muse-mxlg2fiv-s1uieg | Blob-not-video download errors |
| Guan Yu walk | muse-mxlfagkv-0x2bk0, muse-mxlfeqgx-yjud3y (xmiao76) | Blob-not-video / browser closed while waiting |

## Review/refactor round

| Action | Task | Result |
| --- | --- | --- |
| Guan Yu walk | muse-mxlh2opm-wditjy | **Retrieved and shipped** as the walk cycle above |
| Lü Bu walk | muse-mxlh4epj-3dv7nf, muse-mxlh7pmc-4mlakm (xmiao76), muse-mxln4w9x-9fi85i | Blob-not-video / timeout |
| Guan Yu slash (wide) | muse-mxlh5ik4-k664cw | Blob-not-video |
| Lü Bu swing (wide) | muse-mxlh6m3m-zh2nia | Blob-not-video |
| Guan Yu spin | muse-mxli1ux0-3e8w9c | Blob-not-video |
| Lü Bu walk (portrait-padded master) | muse-mxlmbnub-qvby74 | Generation timeout; task may exist upstream, nothing downloaded |
| Lü Bu spinning swing (portrait-padded master) | muse-mxlmyc2z-f1qc4k | **Retrieved and shipped** as Spinning Breakaway above |

## Fallback status, stated precisely

Not every individual action has had three dedicated attempts. The repeated
attempts concentrated on walk, slash/swing and spin because those prove the
pipeline and are visible constantly. Kick, chop, shoulder rush, jump kick,
Dragon Burst, grab/throw, rush, down and getup remain master-consistent pose
sequences. That is a production decision after repeated provider-level
retrieval failures, not a claim that every action exhausted three attempts.
The builder now has an explicit approval list (`walk`, `spin`) so archived
but flawed footage cannot enter the game by accident.
