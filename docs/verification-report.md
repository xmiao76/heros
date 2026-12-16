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

### G3 · Boss and pacing — submitted for review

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
