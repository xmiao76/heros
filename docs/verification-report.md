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
