# Verification report — Duel on Huarong Road (redo from scratch)

Ticket: xmiao76/heros#5. Spec: `requirements.md` (baseline `0a48c1e`).
Gates per §8; reviewer = independent subagent, provider `codex`,
model `gpt-6.3-astra`, explicit route at each gate. The Executor never
awards itself a pass.

## Gate log

### G0 · Baseline and scope — PASS (2026-12-16)

Evidence: `docs/g0-baseline-and-plan.md`. Baseline tree at `0a48c1e` contains
only `requirements.md`, `.gitignore`, `.gitattributes` — no runnable game,
tests, e2e or production archive. Prior incarnation exists only in git
history (`356247b` and earlier) and is not restored.

Review history: first verdict REWORK (plan allowed master-derived poses
before exhausting the §5 repair/three-failure rule; §7 production-deploy /
preview-promotion disablement unchecked; G2 render-rate trace comparison
missing). Plan corrected in all three places; resubmitted to the same
reviewer.

Final verdict: `G0 · 0a48c1e + untracked plan 73676d0 | codex/gpt-6.3-astra |
PASS` — all three findings resolved, no further G0 retest needed.
Limitations recorded by reviewer: plan only; video decoding, implementation
and browser behavior remain for later gates; Pages target/authorization/Live
identity unverified until G6; no deployment made.

### G1 · Playable exchange — PASS (2026-12-16)

Candidate `beb5a1f`, rework `ecd209b`. Masters + game-size check
(`production/sheets/game-size-check.png`); video-derived actions in play for
both fighters (Guan walk + slash attempt 2, Lü Bu rush + walk attempt 2;
rejected attempts retained with reasons in `production/README.md`). First
verdict REWORK: capture lacked the mirrored rush+sidestep. Added it plus a
171-sample 50 ms sim-state/displayed-frame trace
(`docs/screenshots/g1/g1-trace.json`): rush sequences at ticks 248–318
(unflipped) and 692–762 (flipped), strikes at 87/504, Guan Yu HP unchanged
by either rush. Final verdict: `G1 · Playable exchange + ecd209b |
gpt-6.3-astra | PASS`. Reviewer limitations: sampled frames/traces, not
normal-speed playback or audio; disclosed AI staging.

### G2 · Controls and duel — submitted for review

Implemented and exercised: every §3 input at sim level (walk in depth,
double-tap dash → J shoulder, 4-stage J chain, K jump → J jump-kick, J+K
Dragon Burst priority), §1 overlays (ready/pause/result), local records +
storage-unavailable fallback, focus-loss pause with cleared keys, explicit
resume, win/lose/draw, instant retry with full state reset and no held-input
leak (`DuelScene.restart` seeds `prevInput` from physically held keys).

Evidence:
- Unit tests `tests/sim.test.ts` + `tests/g2.test.ts` (23 passing):
  deterministic 60 Hz traces identical under different render chunking;
  J+K priority; Burst 5 HP on hit only with 1 HP floor, free on miss/block;
  chain advance/break on miss/block/expiry; slash4 knockdown; separate
  depth/height checks; single damage per window; dash→shoulder; jump-kick
  landing; wake-up protection; locked rush vector (regression for the
  overshoot-turn bug found during G1 capture); same-tick draw; post-KO
  stop; storage failure; retry reset + held-input guard.
- Contact timing for the implemented slash: damage tick within 1 tick of
  the atlas contact frame (test reads `contactFrame` from
  `src/anim-data.json`).
- Browser run `scripts/capture-g2.mjs` against the built game:
  `docs/screenshots/g2/g2-capture-log.json` — focus-loss pause + frozen sim,
  P/Esc/Enter resume paths, mute persisted to localStorage, victory +
  fastest-time stored, retry probes (full HP, start X, ≤12 ticks), defeat,
  second retry; zero console/page errors. KO paths staged via the `?seed`
  debug HP setters (disclosed); draw is covered at unit level.

G2 first verdict: REWORK (`0bf32ab`). Fixes, each with regression evidence:
- Held controls leaked into retry (movement is level-triggered, so the
  `prevInput` seed alone was insufficient; held J + fresh K also read as
  Burst). Scene now suppresses every input held across a restart until it
  is released once, and the fixed-step accumulator is reset on
  restart/pause. Browser retest: paused-R restart with D held → Guan Yu
  stays at x=505 for 30+ ticks, moves after release+re-press; held J +
  fresh K after retry → plain jump (y>0, no Burst).
- J+K vs double-tap dash: Right, neutral, Right+J+K produced shoulder.
  Burst is now evaluated before tap/dash handling and may cancel a dash;
  two new unit tests pin both orders.
- An interrupted unconfirmed slash kept its chain stage (interruption
  bypassed `endMove`). Chain settlement now runs on every slash ending,
  including hit interruption; unit test reproduces the reviewer's probe.
- Boss-bar threshold markers indicated 70%/40% remaining instead of
  60%/30% on the right-anchored bar. Fixed to `x + w*(1-t)`; screenshots
  at exactly 180 and 90 HP show the fill edge on the marker
  (`docs/screenshots/g2/10-bar-at-180hp.png`, `11-bar-at-90hp.png`).
- Opening gap was 500 units; §1 says "just outside attack range" (longest
  reach 185). Starts are now 505/775 (270 gap, `START_X`).
- Landed-rush contact trace supplied now that rush animation ships:
  damage exactly once on the first tick the gap closes to the rush reach,
  measured on pre-step positions (post-step includes hit pushback).
- Render-rate test replaced: the accumulator is now a pure
  `FixedStepAccumulator` (`src/combat/driver.ts`, used by the scene) and
  the test drives real millisecond deltas at 30/60/144 Hz plus an
  irregular partition of the same total duration — identical 304-tick
  traces.
- Rush band unreachable (flagged as G3 risk, fixed early): the AI now
  picks an approach plan (`rush`/`close`) when its cooldown expires at
  long range and fires the rush when the band is entered; unit-tested.
- Browser capture additionally exercises arrow-key movement in depth and
  the paused-R path. 28 unit tests pass; all capture checks true.

Second retest item (same reviewer, later message): the landed-rush unit
test repeated the collision condition it tested, so independent *visual*
contact evidence was supplied with a new debug manual stepper
(`DuelScene` `setManual`/`step`, debug builds only): the built game is
advanced one tick at a time through a landing rush, screenshotting exact
ticks. In `docs/screenshots/g2/rush-contact/contact-montage.png`
(ticks 33–38 labelled with gap/HP/moveT/atlas frame), the halberd crescent
first touches Guan Yu's shoulder armor at tick 35, and at tick 36 the sim
emits the rush hit (HP 120→110) with Guan Yu already rendered knocked
down — damage within one tick of first visible contact (reviewer's precise
reading). **G2 final verdict: `G2 · b7a0e21 | gpt-6.3-astra | PASS`** —
limitations: staged seed-5 idle target, tick frames not normal-speed
playback; changed rush reach to be rechecked for corner escapes at G3 and
final reactions/contact at G4.
Reading the montage measurements back into the sim also corrected the rush
reach (80 → 175, halberd-forward geometry) so damage coincides with the
body-contact tick rather than body-overlap distance. Machine record:
`rush-contact-log.json` + full per-tick `rush-contact-trace.json`;
capture: `scripts/capture-rush-contact.mjs`.

Damage timings still pending G4 (their final animations do not exist yet,
so no contact-frame claim is made for them): slash stages 2–4 (distinct
clips), shoulder, jump-kick, Burst spin, Broad Swing, Guard, Grab/Throw,
Spinning Breakaway, hurt/knockdown/getup sets. Traced already: slash1
(atlas contact frame) and the Rolling Rush (above). The pending sim
windows/damage exist and are unit-tested; G4 must trace each against its
final frames, reusing the manual-stepper method.

### G3 · Boss and pacing — PASS (2026-12-16)

Final verdict: `G3 · 6410ebf | gpt-6.3-astra | PASS`. The reviewer
independently reproduced depth escapes from the exact arena corner against
swing, grab, spin and rush at the 175 reach, and the throw timing from the
browser trace (hold tick 13, release 43, single 13 damage on landing).
Two non-blocking notes carried into G4: the organic-rush screenshot/probe
pair was asynchronous (G4 contact work uses the synchronized manual
stepper), and throw physics integrated gravity twice — fixed at G4 start
with a release-to-landing duration regression test. Limitations recorded:
scripted pacing does not prove practiced-human timing; sampled
frames/traces, not normal-speed motion or audio.

Boss behaviour per §4, all in `src/combat/ai.ts` + `sim.ts`:

- **Phase boundaries** (`tests/g3.test.ts`): 181/180 and 91/90 of 300 in
  `phaseOf` unit terms; in-game at 340 HP the crossings at 204 (60%) and
  102 (30%) were exercised by real slash hits in the browser
  (`docs/screenshots/g3/01–03`), threshold events fire exactly once each
  in order, earlier moves remain legal in phase 3, phase 3 shortens AI
  idle gaps (85–140 → 55–90 ticks).
- **Moves**: Broad Swing windup lengthened to 32 ticks (depth sidestep
  escape tested); Guard blocks frontal only (from-behind hit tested);
  Grab connects only vs a vulnerable grounded target, holds, throws and
  applies 13 damage **once on landing** (no damage during hold/flight
  asserted per tick), missed grab → 28-tick recovery with Guan Yu free,
  grab whiffs vs jump/wake-protection, a traded grab does not grab;
  Spinning Breakaway armor window (ticks 6–36) takes damage without
  interruption and hits both sides once; Rolling Rush corner escapes
  by depth **and** by jump re-verified at the corrected 175 reach
  (G2 reviewer carry-over); no post-KO damage from in-flight moves.
- **No three consecutive uses**: asserted over full scripted duels on five
  seeds (scheduled + reactive + plan paths all record through one rule).
- **Rush reachability defect found and fixed during pacing work**: the rush
  band could never be entered organically. The AI now forms a rush plan
  (long-range selection or scheduled choice) and *backsteps* at burst
  speed to create charge distance when the player crowds him, with a
  wall-expiry. Organic rush also observed unforced in the browser run
  (`docs/screenshots/g3/10-organic-rush.png`, idle target knocked down).
- **Pacing (scripted bot, explicitly not a human result)** —
  `tests/balance.test.ts`, bot plays the §4 counter-strategy with
  frame-perfect reactions. Final tuning (Lü Bu 340 HP):

  | Seed | Result | Time | Guan HP left | Boss moves (guard/swing/rush/grab/spin) |
  | --- | --- | --- | --- | --- |
  | 1 | win | 68.0 s | 111 | 17/18/2/1/4 |
  | 7 | win | 68.8 s | 111 | 16/22/1/6/3 |
  | 42 | win | 66.9 s | 102 | 15/17/3/2/3 |
  | 99 | win | 66.3 s | 110 | 15/12/3/4/3 |
  | 1234 | win | 73.8 s | 81 | 15/15/7/2/4 |
  | 2026 | win | 83.0 s | 81 | 19/22/8/4/4 |

  Interpretation, stated honestly: a frame-perfect bot wins in 66–83 s
  while taking almost no damage, i.e. it is *faster and safer* than any
  human. The 90–150 s practiced-human target is therefore plausible but
  **not proven** by these runs; no human playthrough timing exists yet.
  Tuning history this gate: boss idle gaps lengthened, swing warning
  25→32 ticks, reactive guard 0.5→0.35 with longer cooldown, Lü Bu
  300→340 HP.
- Grab/spin browser sequences at exact ticks in
  `docs/screenshots/g3/04–09` with `grab-trace.json` (grab simulation
  sync is what G3 claims; grab/spin *animation* remains G4 — the current
  shots show idle-frame fallbacks, e.g. the two fighters face-to-face
  during the hold).

### G4 · Full presentation — PASS (2026-12-16, after one REWORK round)

- **Complete animation set**, every action video-derived and traced to its
  clip via `src/anim-data.json` `source` fields: idle (both), four distinct
  chain stages (chop / backhand return / step thrust / overhead finisher),
  dash, shoulder, jump, jump-kick, Dragon Burst spin, hurt, knockdown,
  get-up, grabbed, thrown, victory; Broad Swing, Guard, Rolling Rush
  (+warning/recovery), Grab, GrabHold (reach→lift→hurl), GrabMiss,
  Spinning Breakaway. Attempt discipline kept: three G4 clips were
  rejected and retried once each (spin blade morph, jump-kick weapon
  duplication, weak finisher); no action exceeded two attempts; no rig
  fallback was needed. Full log in `production/README.md`.
- **Atlas integrity** (`tests/atlas.test.ts`): every anim frame exists in
  its WebP atlas, both textures ≤4096×3445 (2/3-scale packing), every sim
  move/state resolves to its exact action (no silent idle fallbacks).
  Two-stage magenta despill repairs purple-baked weapon shafts
  (`production/sheets/despill-preview.png`).
Final G4 verdict after rework (below): `G4 · a48db0d | gpt-6.3-astra |
PASS` — reviewer independently measured the mute silence window and the
deferred-stance trace samples; non-blocking note that the duel log's
sampled `grabSeen` flag disagrees with the trace's grabbed samples (the
trace is authoritative). Limitations recorded: frame sequences/tick data
and recorded audio signal reviewed, not WebM playback or subjective sound
quality; minor tip grazes and brief stance sliding remain polish risks.

- **Contact timing vs final animation** (`scripts/capture-contact.mjs`,
  `docs/screenshots/g4/contact/contact-audit.json` + per-move hit
  screenshots): every damaging window lands within 1 tick of its atlas
  contact frame — slash1–4, shoulder, Burst, jump-kick, swing, spin,
  rush (G2 montage), grab (connect at reach frame; landing damage per
  the G3 trace). Four initial offsets (slash2, slash4, Burst, spin) were
  found by this audit and corrected by frame selection / sim window.
- **Full duel at normal speed**: `docs/screenshots/g4/duel/duel.webm`
  (~56 s, live AI vs a keyboard bot, seed 42) with
  `duel-contact-sheet.png`, 430-sample trace and move screenshots; all
  four chain stages and guard/swing/rush observed organically in this
  segment (phases 2–3 were not reached in 50 s at this pace — phase cues
  themselves are covered by the G3 captures plus the new non-interrupting
  phase flash tint and phase-reactive music tempo in `src/audio.ts`).
  WebAudio context verified `running` with the music scheduler active;
  mute state read back from the same run. **Audible sound quality was not
  human-verified** (headless capture proves synthesis runs, not how it
  sounds).
- Carry-overs fixed: throw gravity double-integration (G3 note) with a
  duration regression test; guard blocking now starts when the halberd is
  visually raised (moveT ≥ 3); dead fighters hold the lying frame;
  winners play their victory clip on the result screen; idle breathing
  runs on a render clock so the ready screen is alive.

G4 first verdict: REWORK (`fb84fdf`). Retest fixes:

- **Continuous full duel through both thresholds to a result**
  (`scripts/capture-g4-full.mjs`, `docs/screenshots/g4/full-duel/`):
  one unbroken run, seed 2026 — Guan Yu wins at tick 6978 (116.3 s sim
  time) with 52 HP left; phases I→II→III; all four chain stages, Burst,
  dash, guard, swing, rush, grab (connected: 15 grabbed + 14 thrown
  trace samples, throwLand event) and Spinning Breakaway all occur with
  final animation. The counter-strategy bot runs in-page at tick rate
  driving the scene's sampled key state (three disclosed Node-keyboard
  runs died in phase 2 from poll/screenshot latency at headless frame
  rates; physical-key paths remain proven at G1/G2, and Enter/M/retry
  here are still physical keys). For presentation the bot lets the first
  phase-2 grab connect instead of escaping it — the AI chooses and
  executes the throw itself.
- **Actual audio output recorded and measured**: the master gain is
  tapped to a MediaRecorder during the same run
  (`duel-audio.webm`, analysis in `audio-analysis.txt`): audible
  synthesized output before/after (mean −37.0/−36.4 dB, peaks −13.7/−8.7
  dB), digital silence while muted (−91 dB; silencedetect finds exactly
  the 34.3–41.0 s window between the M presses at 35.0 s and 41.4 s wall
  time). This proves output and mute/unmute behaviour; how the mix
  *sounds* to a human remains unverified.
- **Phase stance is real, and visible**: the transition signal was only a
  tint and its 26-tick window never coincided with a free frame in live
  play (measured in the first duel trace). The stance display is now
  deferred to Lü Bu's first free moment within 240 ticks (guard pose for
  phase II, spin-coil pose for phase III, ~26 ticks). It appears in the
  continuous trace (guard frames at ticks 2306–2311 with no move active;
  spin/0 at 4050) and in the staged exact-tick capture
  (`docs/screenshots/g4/stance/`, crossings at tick 12, stances at 25).
  Stale-cue leak fixed: `restart()` resets the cue state, verified by the
  run's retry check (phaseFlashTick −999, tint 0xffffff, full HP).
- **Silhouette truncation repaired**: `production/scripts/audit_borders.py`
  quantified edge contact for every selected frame; the original
  rush/spin clips crop the cape at the source edge (200–300 px). After a
  rejected prompt-only attempt, both were regenerated from a framed
  master (figure at ~58% height; `lu-rush3`/`lu-spin3`) and packer-refit
  onto a per-clip virtual canvas (one transform per clip, standard
  614 px figure height, 8 px margin). Post-repair rush/spin hit frames
  are full-frame in the new contact audit.
- **Contact audit v2**: two passes per move — full-window damage counts
  (exactly one application for every damaging move) and full-frame
  screenshots at hit−1/hit/hit+1 ticks (grab: connect/release/land/
  land+3). Throw landings now open the down animation on its lying
  frames (`landedFromThrow`), so the landing tick no longer shows an
  upright recoil. 47 unit tests pass.

### G5 · Local candidate — PASS (2026-12-16, after one docs-only REWORK)

Final verdict: `G5 · build 7efbc6c / documentation d0a2657 |
gpt-6.3-astra | PASS`. The reviewer independently rebuilt the candidate
and matched all seven manifest hashes, and reran the
pause/mute/victory/retry e2e test on all four browser/size combinations
against the preview server (4/4). The single finding was documentation
accuracy (pacing claims), fixed in `d0a2657` with the build/manifest
unchanged. Limitations recorded: human pacing and audible quality remain
unverified; tip grazes, stance sliding and edge overhang remain disclosed.

Candidate: commit `7efbc6c`, build ID `7efbc6c` (SHA-256 manifest of the
exact tested `dist/`: `docs/build-manifest.json`, 7 files, 7,082,541
bytes; regenerate with `node scripts/build-manifest.mjs`).

- `npm run typecheck` — pass. `npm test` — 47/47 pass. `npm run build` —
  pass (only the standard Rollup chunk-size warning for the Phaser
  bundle).
- `npm run e2e` against the built game served by `npm run preview` —
  **12/12 pass**: Chrome and Edge, each at 1280×720 and 1920×1080
  (`playwright.config.ts`, `e2e/duel.spec.ts`). Per combination: loads to
  the ready screen with zero console/page errors; a playable exchange
  (approach on foot with physical keys, landed slash reduces Lü Bu's
  HP); pause freezes the sim tick, Enter resumes, mute persists to
  localStorage, victory, and instant retry to full HP/start state.
  Screenshots per combination in `docs/screenshots/final/`.
- Static shipping check: `dist/` contains only `index.html`, one JS
  bundle and the five local asset files (two WebP atlases + JSON,
  clearing) — no production archive, no credentials, no external
  requests (all loads same-origin during e2e; gameplay has no network
  or AI-service dependency).
- README is in place (play/build/verify/how-it-is-made/deployment).

Known issues carried honestly (no change since their gate evidence):
audible sound quality has not been human-judged (levels and mute are
measured); the 90–150 s practiced-human pacing target remains unverified
by any human play — on this 340 HP candidate the tick-accurate scripted
bot wins in 66–83 s (`tests/balance.test.ts`, reproduced by the G5
reviewer at 65.8–83.0 s) and the recorded browser-duel victories took
110–116 s of sim time, both faster than any human is expected to be;
minor spear-tip grazes on a
few source frames and brief stance sliding may be visible; a fighter
knocked down at the extreme arena edge can extend partly off-screen.

### G6 · Preview delivery — PASS (2026-12-16)

Final verdict: `G6 · Preview delivery 7efbc6c / 479b879 | gpt-6.3-astra |
PASS`. The reviewer independently reran the Pages API inspection, matched
all seven remote file bodies against the G5 SHA-256 manifest, and
re-fetched the unchanged Live index hash. Limitations recorded: recorded
gameplay inspected rather than recaptured; smoke-test victory was staged;
no Live authorization exists or is implied.

Deployed the exact G5 output to a verified preview target; **Live was
not touched** (owner instruction required, §7).

- **Safeguards verified before any upload** (read-only API inspection,
  `scripts/pages-project-info.mjs`; credentials never printed or stored):
  project `heros-muse`, `production_branch: main`, `source_type: null`
  (direct-upload project, Git Provider: No) — so automatic production
  deployment cannot occur (deployments happen only on explicit upload),
  and Pages has no preview→production promotion path (production changes
  only via deployments to `main`).
- **Production identity before**: canonical deployment
  `1d73605f-2379-4874-87a3-e965807b451c` (branch `main`, created
  2026-12-13), Live index SHA-256
  `35ebfa9f…640`.
- **Build identity**: all 7 `dist/` hashes re-verified against
  `docs/build-manifest.json` (build `7efbc6c`) immediately before upload;
  wrangler uploaded exactly those 7 files.
- **Deployment**: `wrangler pages deploy dist --project-name=heros-muse
  --branch=preview-agent-redo` → deployment
  `d9b5d44c-32c8-4e53-8baf-cf2993186c8a`, environment **preview**,
  created 2026-12-17T02:17:00Z. Immutable URL:
  **https://d9b5d44c.heros-muse.pages.dev** (branch alias
  `preview-agent-redo.heros-muse.pages.dev` exists but is not used as
  evidence).
- **Production identity after**: canonical deployment still
  `1d73605f…` on `main`; Live index SHA-256 re-fetched and **identical**
  (`35ebfa9f…640`). Production is unchanged.
- **Remote smoke test on the immutable URL**
  (`scripts/smoke-preview.mjs`, `docs/screenshots/g6/`): ready screen at
  120/340 HP; playable exchange lands (340→335); staged victory; retry
  resets to full HP at tick 7; zero console/page errors; 10 network
  requests, all same-origin (no external or AI-service calls).

### Live release — owner-instructed; pre-release comparison PASS; awaiting owner merge + publish

On 2026-12-17 the owner (xmiao76) explicitly instructed on issue #5:
merge to main, deploy to the Live page, and credit the execution model
(Muse-wonder-1.0-Contributor) and evaluator model (GPT 6.3 Astra) in the
README. The README credits are in commit `22f7d1e` on the PR branch.

Per §8, the reviewer first compared the retained build against the G5
manifest and the accepted G6 preview — verdict: `Live pre-release
comparison 7efbc6c | gpt-6.3-astra | PASS`. All seven retained files and
all seven HTTP responses from the immutable preview
(https://d9b5d44c.heros-muse.pages.dev) match `docs/build-manifest.json`
exactly, and `git diff 7efbc6c..22f7d1e` touches no build inputs.
Instruction from the reviewer: publish only the unchanged retained
output; no rebuild needed.

Merging the PR and publishing to Live are manual owner steps (the agent
does not merge PRs or publish Live). Exact steps for the owner:

1. Merge PR #6 (`gh pr merge 6 --merge` as xmiao76, or the GitHub UI).
2. Publish the verified artifact (this checkout's `dist/`, or a rebuild
   from merged `main` whose file hashes are re-checked against
   `docs/build-manifest.json`):
   `npx wrangler@4.173.1 pages deploy dist --project-name=heros-muse --branch=main`
3. Verify https://heros-muse.pages.dev loads this build (its index
   references `assets/index-DYTxrAW3.js`).

Status at this recording: merge and Live publication are **pending the
owner**; production still serves the 2026-12-13 deployment
`1d73605f`, unchanged.
