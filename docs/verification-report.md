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
reaches Guan Yu's weapon at tick 35 and his torso position at tick 36 —
the same tick the sim emits the rush hit (HP 120→110, knockdown rendered).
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
