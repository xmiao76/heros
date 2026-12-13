# Duel on Huarong Road

A single-player desktop browser game. The player controls **Guan Yu** on foot against **Lü Bu**, the sole computer-controlled boss. The entire game is one continuous duel in a woodland clearing on Huarong Road.

## 1. The duel

Open directly on the two fighters, Guan Yu on the left and Lü Bu on the right, just outside attack range. Show both health bars, a short control guide and **Press Enter to fight**. Keep the entire arena in view. Use overlays for pause and results. Exclude other characters, mounts, waves, hazards, pickups, cutscenes and additional stages.

Show elapsed time, current combo and Lü Bu's phase thresholds. Aim for a 90–150 second victory for a practiced player, with no time limit. End the duel when either fighter reaches zero HP. A simultaneous knockout is a draw.

Show the result, elapsed time, best combo and **Enter to retry**. Restart immediately in the same clearing with full health and all combat state reset. Save the fastest victory, longest combo and mute preference locally. The game must still work when storage is unavailable.

## 2. Arena and visual style

Use [Stage 9 of *Warriors of Fate*](https://www.youtube.com/watch?v=ekUZaTDWDYo&t=126s) for the setting, movement in depth and fight rhythm. Follow the **live-action realism** of the *Red Cliffs Ablaze* production work for the visuals. Use original designs, animation and audio. Avoid pixel art, cartoon proportions and oversized arcade effects.

- **Huarong Road.** Use a fixed, slightly elevated side view. Worn brown earth fills most of the frame. Thick trunks, exposed roots and dense grass line the rear edge. Filtered daylight, grounded shadows and subtle dust connect the fighters to the terrain.
- **Guan Yu.** A broad, mature man with a long black beard, layered green robes and dark armor. He carries his well-known Green Dragon crescent blade (the *guandao* polearm) and fights on foot with compact, powerful swings.
- **Lü Bu.** A taller, heavily armored figure with a red cape. He carries his well-known sky-piercer halberd (the *fangtian huaji*, with its distinctive spear tip and crescent side blades). Show his weight through deliberate steps, momentum and recovery.

Keep faces, costumes, scale and lighting consistent throughout. Make every attack readable from body motion alone. Use distinct sounds for movement, hits, blocks and landings. Keep the English interface clear of the action.

## 3. Controls and combat

| Input | Action |
| --- | --- |
| WASD or arrows | Move horizontally and in depth. Horizontal movement sets facing. |
| Double-tap left or right | Dash. Press J during the dash for a shoulder rush. |
| J | Chain up to four confirmed hits, ending in a knockdown. A miss or block breaks the chain. |
| K, then J | Jump, then perform a stationary or moving jump kick. |
| J + K | Dragon Burst, a briefly protected spinning strike. A hit costs 5 HP once and leaves at least 1 HP. A miss or block costs nothing. |
| Enter | Start, resume or retry. |
| P or Esc | Pause or resume. Show controls and a restart option while paused. |
| M | Toggle sound. |

Both fighters carry their long weapons throughout: Guan Yu's strike chain, shoulder rush, jump-kick follow-up and Dragon Burst are performed with the Green Dragon crescent blade, and Lü Bu's Broad Swing, Rolling Rush and Spinning Breakaway use the sky-piercer halberd (his grab uses his free hand). Attack ranges reflect the weapons' reach.

Run combat at 60 Hz independently of rendering. Prioritize J + K over individual inputs. Check ground depth and jump height separately. Each attack window deals damage once, within one tick of visible contact. Give both fighters brief wake-up protection. Pause on focus loss, clear held inputs and require an explicit resume.

## 4. Lü Bu's three phases

Use one continuous health bar. Each phase retains the earlier moves. Signal transitions through stance and music without interrupting play.

| Remaining HP | Behavior | Player response |
| --- | --- | --- |
| Above 60% | Approach, use Broad Swing, briefly Guard or commit to a straight Rolling Rush. | Read the guard, sidestep the rush and counter during recovery. |
| Above 30% through 60% | Add Grab and Throw at close range against a vulnerable, grounded Guan Yu. | Step out of reach and counter a missed grab. |
| Above 0% through 30% | Add Spinning Breakaway under pressure and shorten idle gaps. | Clear the spin and use its long recovery for a combo. |

Give each move a distinct warning and a reachable escape, including at the corners. Lock the rush direction when its warning begins. Avoid three consecutive uses of one move. Synchronize grab, release and landing, applying damage only once on landing. A missed grab leaves Guan Yu free to move. Trigger each threshold once and stop all attacks on knockout.

## 5. Character animation

Create a full-body master image for each fighter and an empty background for the clearing. Check both characters together at game size, then use the masters to keep their appearance consistent across clips.

1. **Generate motion videos.** Use Grok Imagine Video, Muse Video or another available image-to-video provider. Supply the character reference and request one action per clip with a fixed camera, stable lighting, plain backdrop and the full body in frame. Save and decode the original video.
2. **Create action reference sheets.** Extract numbered frames. Select preparation, contact, follow-through and recovery poses. Match stride phases for seamless loops and align both actors' poses for throws.
3. **Build playable animation.** Remove the background, clean the edges and align the feet and scale. Pack transparent WebP sprite atlases with JSON timing, pivots and event markers. Let the game control movement, collisions and damage.

First verify a playable exchange in both directions. Guan Yu approaches, strikes and recovers. Lü Bu reacts and rushes, allowing Guan Yu to sidestep. Then complete all moves, hit reactions, knockdowns, recoveries and victory and defeat poses.

Each fighter must have at least one complete video-derived action visible in normal play. Repair usable footage first. After three failed attempts per action, use a matching textured rig. Review the full duel at normal speed for identity drift, sliding feet, clipping, visible cutout edges and abrupt transitions.

## 6. Acceptance and delivery

Build with TypeScript, Vite and Phaser. Ship a static game with local assets and no runtime dependency on AI services. Deliver the source, tested build, README and brief verification report. Keep master images, clips, reference sheets, processing scripts and asset credits in a separate production archive.

- Run type checks, unit tests and browser tests. Play the built game in Chrome and Edge at 1280 × 720 and 1920 × 1080.
- Verify all phases, damage timing, corner escapes, throws, pause, mute, win, loss, draw and repeated retries. Include gameplay captures showing both fighters' animation and any known issues.

## 7. Cloudflare Pages

**Automatic preview.** After each completed revision passes local checks, automatically upload the tested build to a verified non-production branch of the configured Pages project. Confirm the deployment environment is `preview` and production is unchanged. Open the unique URL, verify the build, load the assets, play an exchange and retry. Give the owner the clickable version-specific URL (`https://<deployment-hash>.<project>.pages.dev/`), build ID and test results. A moving branch alias is insufficient.

**Live release.** Publish to Live only when the owner explicitly instructs it. Disable automatic production deployment and preview promotion. If preview verification fails, report the blocker and keep the build for retry. On an authorized release, verify the reviewed build's checksum, publish that exact build and confirm the Live URL.
