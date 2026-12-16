# G0 — Baseline and scope (Duel on Huarong Road, redo from scratch)

Ticket: GitHub issue xmiao76/heros#5 — "Please redo from scratch and develop
the game according to the enhanced requirements in requirements.md."
Spec: `requirements.md` in this checkout (read in full, §§1–8).

## Baseline (verified in this checkout, 2026-12-16)

- Starting revision: `0a48c1e` "Reset and enhance requirements" on branch
  `agent/redo-game-from-scratch-7fb6c9c02fa3`.
- Working tree contains **only** `requirements.md`, `.gitignore`,
  `.gitattributes`. There is **no runnable game**, no `src/`, no `tests/`,
  no `e2e/`, no `production-archive/`, no prior verification report in the
  tree. "Before" state for PR evidence: *no runnable game existed*.
- Git history before the reset (`356247b` and earlier) contains a previous
  complete incarnation (code, assets, tests, screenshots, verification
  report, `wrangler.toml` for Pages project `heros-muse`). The owner
  deliberately reset it and asked for a redo from scratch under the enhanced
  gated workflow. **Decision: do not restore that code or those assets.**
  History is used only as evidence of (a) the baseline claim above and
  (b) the configured preview target name for G6. All code and assets in
  this ticket are newly written/generated; every gate must re-prove itself
  on this candidate, not on the old build.

## Requirement coverage map (all currently MISSING — nothing exists yet)

| Spec | Requirement | Gate that proves it |
| --- | --- | --- |
| §1 | Fixed-arena duel, ready/pause/result overlays, timer, combo, phase thresholds, win/lose/draw, instant retry, local records + storage-failure tolerance | G2, G5 |
| §2 | Huarong clearing, live-action realism, consistent Guan Yu (green robes, long beard, Green Dragon crescent blade) vs Lü Bu (taller, red cape, sky-piercer halberd), readable attacks, distinct sounds | G1, G4 |
| §3 | Full input table (move/dash+shoulder, 4-hit J chain, K jump + J jump-kick, J+K Dragon Burst 5 HP on hit only, floor 1 HP), 60 Hz sim decoupled from render, J+K priority, separate depth/height checks, one damage per window within 1 tick of contact, wake-up protection, focus-loss pause | G2 (traces), G4 (final contact traces) |
| §4 | Lü Bu 3 phases at 60%/30% on one bar, moves retained, distinct warnings + escapes incl. corners, locked rush direction, no 3× same move, grab/throw damage once on landing, thresholds once, no post-KO attacks, 90–150 s practiced-victory pacing target | G3 |
| §5 | Per-fighter master + empty clearing master, game-size check together, image-to-video clips (one action/clip, fixed camera, plain backdrop, full body), frame extraction → reference sheets → transparent WebP atlases with JSON timing/pivots/events; ≥1 complete video-derived action per fighter visible in play. **Repair usable footage first** (re-key, re-align, re-select frames) before declaring it failed; a matching textured rig is allowed **only after three failed attempts at that action**, and the failed clips + notes are kept in the production archive as G4 evidence. Master-derived still poses are **not** a substitute for either path. | G1 (exchange proof first), G4 (full set + failed-attempt evidence for any rig fallback) |
| §6 | TypeScript + Vite + Phaser static build, local assets only, no runtime AI; typecheck/unit/browser tests; Chrome + Edge at 1280×720 and 1920×1080; README + verification report; production archive kept separate from shipped build | G5 |
| §7 | Automatic **preview** deploy of the exact G5 build to the verified non-production branch, immutable deployment URL + remote smoke test; **verify automatic production deployment and preview promotion are disabled** on the Pages project before uploading; Live only on explicit owner instruction (not in this ticket) | G6 |
| §8 | Gates G0→G6 in order, independent reviewer PASS before advancing | all |

## Plan (smallest complete implementation, fresh code)

1. **G1 proof before batch animation.** Generate 3 masters (Guan Yu, Lü Bu,
   empty clearing) with the native image tool; check both fighters together
   at game size. Generate ONE video-derived action per fighter first
   (Guan Yu: blade slash and/or walk; Lü Bu: Rolling Rush) via the local
   Grok video helper on a plain magenta backdrop; extract frames, chroma-key,
   pack a WebP atlas + JSON with the local asset pipeline; build a minimal
   Phaser scene + fixed-step sim skeleton proving the §5 exchange facing
   both ways (approach → strike → reaction; rush → sidestep). Review gate G1.
2. **G2.** Complete the deterministic 60 Hz simulation as a pure, unit-tested
   module (movement, dash/shoulder, chain, jump-kick, Burst, hit/hurt/
   knockdown/wake-up, draw, retry state reset), overlays, records storage,
   focus-loss pause. Deterministic 60 Hz tick traces in unit tests, **with
   the same input script replayed under different render rates and the
   resulting sim traces compared for identity** (§8 G2), proving rendering
   cannot change combat outcomes.
3. **G3.** Lü Bu AI + phases per §4 with boundary tests (just above / exactly
   at 60% and 30%), warnings, corner escapes, throw sync, pacing runs
   (scripted runs labelled as such, never presented as human results).
4. **G4.** Remaining animation, video-first for every action: repair usable
   footage (re-keying, re-alignment, frame re-selection) before counting an
   attempt as failed, and only after **three documented failed attempts at
   that specific action** fall back to a matching textured rig for that
   action — with the failed clips and notes preserved in the production
   archive for the G4 reviewer. No master-derived still-pose shortcut.
   Then synthesized WebAudio SFX +
   phase music, HUD polish, full-duel visual review at normal speed,
   contact/damage traces for every damaging window.
5. **G5.** `npm run typecheck`, `npm test`, `npm run build`, serve `dist/`
   via `npm run preview`, `npm run e2e` (script name `e2e`, matching §8)
   in Chrome and Edge at both sizes; SHA-256 manifest + build ID; README
   and verification report; screenshots with Before = "no runnable game
   existed" (baseline `0a48c1e`).
6. **G6.** **Before any upload**, inspect the Pages project configuration
   and verify (a) the target project/branch is non-production, (b)
   **automatic production deployment is disabled**, and (c) **preview
   promotion to production is disabled** (§7). If any of these cannot be
   verified as disabled/safe, **block the upload** and report G6 BLOCKED —
   do not deploy on an assumption. Only then deploy the exact G5 `dist/`
   with wrangler to project `heros-muse` on the preview branch; record
   production identity before/after, immutable
   `https://<hash>.heros-muse.pages.dev/` URL, remote smoke test (load,
   exchange, retry). If wrangler auth/target cannot be verified, report G6
   BLOCKED with the concrete missing prerequisite — never fake it, never
   touch Live.

Architecture: fresh `src/combat/sim.ts` (pure deterministic sim, seeded RNG),
`src/combat/ai.ts`, `src/scenes/DuelScene.ts` (rendering/input/HUD only),
`src/audio.ts` (synthesized, no audio files), `src/storage.ts` (fail-safe).
Production archive under `production/` (masters, clips, sheets, scripts,
credits) — excluded from `dist/` (only `public/assets/*` ships).

## Tools/capabilities verified for this ticket

- Node v26.13.1 / npm 11.18.0; gh signed in as xmiao08.
- Local game-tools present: `asset-pipeline.py` (extract / chroma remove-bg /
  atlas pack) with its pinned venv (Python 3.12.9), `video-from-file.mjs`
  (local-image → Grok video without exposing credentials). No system ffmpeg
  on PATH; the pipeline/playwright bundles are the decode path — will verify
  on the first real clip at G1 and record the outcome.
- Chrome and Edge executables present; Playwright browsers installed.
- Reviewer route confirmed via `list_subagent_models`: provider `codex`,
  model `gpt-6.3-astra` exists. Reviews use explicit provider+model per §8.
- Media: native `image_generate` (gpt-image-2) and Grok video helper are the
  §5 providers. Existing subscriptions only; no purchases. Per §5 exactly:
  at most three generation attempts per action, **repair usable footage
  first**, and a matching textured rig only after three *failed* attempts
  at that action — never as a first resort or via generated still poses.

## Risks and honest limitations

- Video identity drift / magenta spill / thin-weapon keying loss are known
  failure modes (local preflight); G1 exists to catch them before batch work.
- A still or unit test cannot prove animation quality; gates G1/G4 require
  normal-speed gameplay captures + frame sequences, and the reviewer must
  state inspection limits.
- 90–150 s pacing is a target verified with labelled scripted runs plus
  manual play where possible; no bot time will be claimed as a human result.
- Cloudflare preview depends on local wrangler authentication surviving from
  the previous incarnation; unverified until G6.

## Gate evidence index (filled as gates pass)

- G0: this file + reviewer verdict (recorded in docs/verification-report.md).
- Later gates append their evidence paths here / in the verification report.
