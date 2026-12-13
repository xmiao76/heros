# Motion-video attempts (no usable clip archived)

All video generation attempts failed to deliver usable footage, so no clip is
archived here. The game therefore uses the requirements.md sec.5 fallback:
"After three failed attempts per action, use a matching textured rig"
(master-consistent generated pose sequences, see `production/frames/`).

## Attempt log

Account xmiao76@gmail.com (Muse Video, tooling timeouts):

| Action | Task | Result |
| --- | --- | --- |
| Guan Yu punch | muse-mxlbxn1q-tg1hy7 | Timeout, result unknown, no file saved |
| Lü Bu swing | muse-mxlceo5c-bg5umu | Timeout waiting for conversation, no file saved |
| Guan Yu walk | muse-mxlcwdm4-ctaxe0 | Browser debug connection error, no file saved |

Grok Imagine Video (video_generate):

| Action | Result |
| --- | --- |
| Guan Yu punch | HTTP 403 `personal-team-blocked:spending-limit` (no credits) |

Account xmiao08@gmail.com (Muse Video, retried after owner note). Each task
reported success in ~45 s and saved a 480x480 MP4, but **all nine MP4s are the
identical file** (SHA-256 `22ed0291bef6375c…a59d65a255`, 168,263 bytes)
containing an unrelated plush-toy character, not the requested fighters.
Frame extraction verified the content; the file matches a pre-existing
download (`muse-mxk5f4gd-azetwn.mp4`) from earlier the same day, so the
plugin appears to download a stale/wrong gallery asset on this account
session. Tasks: muse-mxlddn7o-jaeghs (punch), muse-mxldeun0-9mleuf (rush),
muse-mxldfydx-lakxu3 (swing), muse-mxldgyzw-h53lw1 (Guan walk),
muse-mxldi32l-xsiohl (Lü walk), muse-mxldj255-dxz45c (Lü hurt),
muse-mxldk4rh-1pkmec (Guan hurt), muse-mxldl218-t3xoft (Guan spin),
muse-mxldmvbm-2yxo0l (punch, account-pinned retry). The mislabeled copies
were deleted from this archive; originals remain in the local Muse media
folder outside the repo.

Consequence: the "at least one complete video-derived action per fighter"
requirement is **not met** in this build. If the Muse plugin/account session
is repaired (correct asset downloaded), `production/scripts/build_atlases.py`
can be extended to ingest extracted frames without game-code changes beyond
frame timing tables.

## Regeneration after the plugin fix (owner note, GitHub issue #1)

The owner later reported the plugin issue fixed and confirmed the avatar
clip: everything "generated" since 2026-12-12 00:24 was that same asset.
All clips were therefore regenerated from the new weapon masters:

| Action | Task | Result |
| --- | --- | --- |
| Guan Yu guandao slash | muse-mxlf1yuw-jcrs7l | **Success**, real footage (832×896, 4 s), archived as `guan-slash.mp4` (SHA-256 `a51461aa…f461b3`). Feet slightly cropped and the blade drops out in the fastest mid-swing frames. |
| Guan Yu slash (wide retry) | muse-mxlf3ji8-ushtx3 | Failed: attachment opened as a non-video blob — nothing downloaded |
| Lü Bu halberd swing (wide) | muse-mxlf69v4-r872hk | Failed: browser debug connection error — nothing downloaded |
| Lü Bu walk | muse-mxlf7kev-mxftf7, muse-mxlfdnc3-6ntk35, muse-mxlg2fiv-s1uieg | Failed: blob-not-video download error (all three) |
| Guan Yu walk | muse-mxlfagkv-0x2bk0, muse-mxlfeqgx-yjud3y (xmiao76) | Failed: blob-not-video / browser closed while waiting |

So exactly one post-fix clip could be retrieved. Its extracted keyframes are
kept in `production/frames-video/guan-slash/` for review. They were **not**
shipped in the game: the blade disappears in the contact frames, which reads
worse in play than the master-consistent pose sequence. Every action has now
had at least three failed video attempts, so the fallback in
requirements.md sec.5 applies. `production/scripts/extract_video.py` is ready
to convert any future successful clip.
