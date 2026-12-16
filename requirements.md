# Duel on Huarong Road

A single-player desktop browser game. The player controls **Guan Yu** on foot against **Lü Bu**, the sole computer-controlled boss. The entire game is one continuous duel in a woodland clearing on Huarong Road.

## How to run a SuperAgent ticket

**Start with G0, not a rewrite.** Read the original ticket and this file in the ticket checkout. Sections 1–7 define the product and delivery requirements. Section 8 pairs each implementation milestone with an independent acceptance check. The ticket sets the scope; this file does not authorize unrelated changes or a Live release.

| Role | Responsibility |
| --- | --- |
| **SuperAgent Eval** (router) | Assess and route the request. Accepting a ticket is not approval of the implementation. Do not wait for Eval to review progress messages. |
| **Executor** (current SuperAgent Executor model) | Inspect the baseline, plan the work, implement it, create assets, write and run tests, capture evidence, fix defects and deliver the reviewed build. Request review at each gate; never award yourself a pass. |
| **Quality reviewer** (GPT-6.3-Astra with `xhigh` reasoning effort by default) | Independently check the current gate against the ticket and this specification. Inspect the actual change and evidence, challenge the result and return a verdict. Do not implement fixes, change files, generate assets, merge or deploy. |

**Model roles and review handoff.** The Executor uses the current SuperAgent Executor model configured in SuperAgent's Execution settings. This file deliberately does not pin an Executor model name, so changing the model in SuperAgent needs no edit here. The reviewer is a separate subagent, not the Executor or the Eval session. Both roles work from the same gate, candidate, requirements and evidence: the Executor implements, tests and supplies the evidence; the reviewer challenges that evidence and returns a verdict; the Executor fixes findings and resubmits. Independence comes from this role separation, not from model names. Neither role may change the other's model, instructions or acceptance criteria to obtain a particular verdict.

**Reviewer selection.** From the Executor session, use `list_subagent_models` to confirm the requested route, then call `subagent` with explicit `provider`, `model` and `reasoning_effort` at each gate. Use `provider="codex", model="gpt-6.3-astra", reasoning_effort="xhigh"` unless the owner names another reviewer. Whenever GPT-6.3-Astra is the reviewer, its reasoning effort must be `xhigh` (Extra High), not a lower setting. Do not assume the child inherits the Executor model. If the route is unavailable, report the missing review as **BLOCKED**, not a self-review or a fallback to another model.

Start each review request with this instruction, then attach the evidence listed in §8:

> Act only as the quality reviewer. Read `requirements.md` in this checkout, including the role rules, §8 and the sections for the requested gate. Check only this gate and its regression risks. Do not edit files or deploy. Return the §8 verdict with evidence.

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

## 8. Implementation and independent review

For a full game revision, run **G0 → G1 → G2 → G3 → G4 → G5 → G6** in order. For a focused change, the Executor proposes the affected gates and regression checks at G0; the reviewer checks the selection. Keep G5 and G6 for every completed game revision. An audit-only ticket ends at G0 with reviewed findings, without changing or publishing the game. A milestone is not a separate deployment.

### Review loop

1. **Executor:** Complete the current milestone and run focused checks. Send the reviewer the ticket objective and constraints, gate ID, relevant sections, baseline revision, commands and results, evidence paths and known gaps. Identify changes by commit or exact diff. For G0 or unchanged work, supply the baseline and plan or findings instead. Link large files rather than pasting logs or clips.
2. **Executor:** For visual changes, capture the same scene and viewport before and after. For a new scene, show the actual prior screen, explain what was absent and compare the new capture with the spec. Never fabricate a baseline or waive required PR evidence.
3. **Reviewer:** Read the relevant requirements yourself. Inspect the implementation, tests and artifacts, not just the summary. Reproduce at least one high-risk check or inspect primary evidence that could disprove the claim. For motion, use normal-speed gameplay and timestamped frames or tick traces. If you can inspect only frame sequences, say so; don't claim to have watched or heard a clip. A still or a passing unit test alone cannot establish animation quality.
4. **Executor:** Wait for the verdict before advancing. Record it in the ticket or verification report. Fix findings yourself, rerun affected checks and resubmit the same gate to the reviewer. If a later change invalidates a pass, reopen the affected check. Reuse valid evidence for unchanged work; do not repeat expensive generation or full test runs for every small edit.

Use this short review reply:

```text
Gate + candidate | reviewer model | PASS / REWORK / BLOCKED
Checked: requirement → observed result → evidence path, timestamp or test
Findings: expected vs actual, how to reproduce, and what must pass on retest
Limitations: unverified items and non-blocking risks
```

- **PASS:** Required checks for this gate are supported by evidence. Only this verdict allows advancement. Separate optional polish from defects.
- **REWORK:** A requirement fails or evidence the Executor can collect is missing. Return specific findings, not a replacement implementation.
- **BLOCKED:** A required check cannot be completed with available access, tools or inputs. Preserve the candidate and identify the missing prerequisite. Never count a skipped test, unavailable reviewer or stale capture as a pass.

### Milestones and acceptance checks

| Gate | Executor — produce and test | Reviewer — independently check before PASS |
| --- | --- | --- |
| **G0 · Baseline and scope** | Identify the starting revision. Inspect the existing game, `tests/`, `e2e/`, `production-archive/` and prior verification. Map in-scope requirements to working, missing or unverified behavior. Propose the smallest changes, gates and evidence needed. | Spot-check a baseline claim against the actual checkout. Confirm coverage of the ticket, regression risks, reusable assets and any skipped gates. Approve the plan, not the old build. |
| **G1 · Playable exchange** (§§2, 5) | Demonstrate the opening and the §5 exchange facing both ways at game size. Supply gameplay and link each fighter's sample action to its source clip and playable frames. Do this **before** producing a batch of new animations. | Watch for consistent identity, scale, lighting, foot placement, readable movement and response to input. Verify each fighter has a complete video-derived action in play, not just in the archive. Reject a montage that hides transitions. |
| **G2 · Controls and duel** (§§1, 3) | Exercise every input, overlays, records, storage failure, focus loss, all outcomes and retries. Supply deterministic 60 Hz traces under different render rates. Check contact and damage for implemented actions; list timings still pending G4. | Challenge J + K priority, chain interruption, Burst cost and HP floor on hit versus miss or block, independent depth/height checks, wake-up protection and single-hit timing. Reproduce a same-tick draw and verify no held input or combat state leaks into retry. |
| **G3 · Boss and pacing** (§§1, 4) | Show the boundaries just above and exactly at 60% and 30%, all moves, corner escapes, interrupted attacks and throw timing. Record victory times and method across several runs. Label scripted runs separately from human play. | Check transitions happen once, earlier moves remain, warnings permit escape, rush direction stays locked and no move occurs three times consecutively. Check missed grabs, throw damage only once on landing and no post-KO damage. Treat 90–150 s as a pacing target, not a timeout or a human result inferred from a bot. |
| **G4 · Full presentation** (§§2–5) | Review the full duel with audio. Supply gameplay, frame sequences and archive references, including failed attempts for any rig fallback. Complete contact traces for new or changed actions, reusing valid G2–G3 traces. | Verify every damaging window against final gameplay: damage once within one tick of visible contact. Trace samples from clip through atlas to game. Check throws, phase cues, readability, audio, mute and HUD clearance. Flag drift, sliding, clipping, cutout edges or abrupt transitions with timestamps. |
| **G5 · Local candidate** (§6) | Run `npm run typecheck`, `npm test` and `npm run build`. Serve `dist/` with `npm run preview` and run `npm run e2e` against it. Record results for both browsers at both sizes, known issues, build ID and a SHA-256 file manifest for the tested output. Update the README and verification report as needed. | Check the four browser/size combinations, actual gameplay captures and failures or skips. Spot-check a regression against the built game, not the dev server. Confirm the static build excludes the production archive and needs no AI service. Match evidence and manifest to this candidate. A pass completes local checks and triggers §7 preview. |
| **G6 · Preview delivery** (§7) | Automatically deploy the exact G5 output to the verified preview target. Record project, branch, environment, production identity before and after, immutable URL, build ID and remote smoke-test results. | Verify the URL identifies the tested build, the environment is `preview`, production is unchanged and the deployed assets, exchange and retry work. Reject a branch alias or local-only evidence. Include the verdict and remaining risks in the owner handoff. |

**Live is separate.** No review verdict authorizes production. Only on an explicit owner release request, have the reviewer compare the retained build with the G5 manifest and accepted G6 preview before the Executor publishes it under §7. Verify the Live URL and build identity afterward. A changed build must pass the affected gates and preview again.
