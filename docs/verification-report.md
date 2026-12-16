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

Damage timings still pending G4 (no final animation yet, so no contact-frame
claim is made for them): slash stages 2–4 (distinct clips), shoulder,
jump-kick, Burst spin, Broad Swing, Rolling Rush body contact, Grab/Throw,
Spinning Breakaway. Their sim windows/damage exist and are unit-tested;
G4 must trace each against its final frames.
