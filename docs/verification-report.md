# Verification report — Duel on Huarong Road

Brief record of what was built, how it was checked, and what is still open.
Requirements source: `requirements.md` (weapons wording corrected by the owner
during the ticket: Guan Yu carries the Green Dragon crescent blade, Lü Bu the
sky-piercer halberd).

## What ships

- TypeScript + Vite + Phaser static game; all assets local
  (`public/assets/*.webp/.json`), no runtime dependency on AI services.
- One continuous duel in the Huarong Road clearing: title/ready screen with
  both health bars, a short control guide and **Press Enter to fight**;
  elapsed time, current combo, phase label and 60%/30% threshold marks on
  Lü Bu's bar; pause and result overlays; win / loss / draw; **Enter to
  retry** resets instantly to full health. Fastest victory, longest combo and
  mute are saved locally and the game works when storage throws.
- Combat runs on a fixed 60 Hz simulation independent of rendering
  (`src/combat/sim.ts`): J+K has priority, ground depth (z) and jump height
  (y) are checked separately, each attack window damages once on the tick its
  contact pose appears, wake-up protection after knockdowns, focus loss
  pauses and clears held inputs until an explicit resume.
- Lü Bu's three phases on one health bar, each retaining earlier moves:
  approach / Broad Swing / Guard / straight Rolling Rush (direction locked
  when the warning begins), + Grab and Throw vs a vulnerable grounded Guan Yu
  (damage once, on landing; a missed grab leaves him free), + Spinning
  Breakaway under pressure with shorter idle gaps. No move is used three
  times in a row; thresholds fire once; attacks stop on knockout; a same-tick
  trade is a draw. Every boss move has a readable warning pose + sound and an
  escape (depth sidestep, range step-out, or jump over the spin, including in
  corners).
- Original synthesized WebAudio: footsteps, whooshes, hits, blocks,
  landings, grab/throw, phase stings, KO, and a phase-reactive music loop.

## Animation production

- Full-body master images for both fighters (with their long weapons) and an
  empty clearing were generated and checked together at 1280×720 game size
  (`production/sheets/game-size-check.png`).
- 18 master-consistent action poses were generated, cut out with
  `production/scripts/build_atlases.py` (backdrop removal, edge cleanup,
  constant body scale, feet pivots) and packed as transparent WebP atlases
  with JSON pivots; the game controls timing, movement and damage.
- Motion video: see `production/clips/README.md` for the full log. Summary —
  the first Muse account timed out, Grok returned 403 (no credits), and the
  second Muse account repeatedly saved one identical unrelated avatar clip
  for every task. After the owner's plugin fix, all clips were regenerated
  from the weapon masters: one genuine Guan Yu slash clip was retrieved and
  archived (`production/clips/guan-slash.mp4`, keyframes in
  `production/frames-video/guan-slash/`); every other regeneration failed at
  the plugin's attachment-download step (blob/browser errors, both accounts).
  The retrieved slash footage loses the blade in its fastest frames and crops
  the feet, so it is kept in the production archive for repair rather than
  shipped. **Known unmet requirement: no complete video-derived action is
  visible in normal play** — after ≥3 failed attempts per action the game
  uses the matching textured-rig pose sequences allowed by
  requirements.md sec.5. `production/scripts/extract_video.py` is ready to
  convert any future successful clip.

## Checks actually run

| Check | Result |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Pass |
| `npm run build` | Pass (one >500 kB chunk-size warning; JS gzip ≈ 351 kB) |
| `npm test` (Vitest) | **22/22 pass** — chain confirm/miss/block, Dragon Burst cost + 1 HP floor, jump-height vs depth separation, damage-once, wake-up protection, rush direction lock + corner sidestep, grab damage-once-on-landing + missed grab freedom, spin jumped over in the corner, phase gates/once-only events, AI no-three-repeats, simultaneous-KO draw + attacks stop, storage-unavailable fallback |
| Balance simulation (frame-perfect bot vs boss AI, seeds 7/42/1234) | Bot wins in 70.7 s / 72.8 s / 76.5 s ending on 72/55/43 HP, best combos 14/8/10. A human without frame-perfect reactions should land closer to the 90–150 s target; no human playtest yet |
| `npm run test:e2e` (Playwright, system Chrome + Edge, 1280×720 and 1920×1080) | **28/28 pass** — ready screen, movement + depth, landed strike, rush sidestep, pause/focus-loss/resume/restart, mute persistence across reload, phase threshold, win → result → retry, loss → repeated retries |
| Gameplay captures | `docs/screenshots/01…06` (ready, blade exchange, Rolling Rush sidestep, pause, Phase III at 1920×1080, victory) + `07` from the Cloudflare preview build |
| Cloudflare Pages preview | See below |

## Cloudflare Pages (section 7)

No Pages project was configured for this repo (the account's projects belong
to other games), so a dedicated project `duel-on-huarong-road` was created
with production branch `main` (`wrangler.toml`). The tested `dist/` build was
deployed to the non-production branch `preview-agent-initial-game`:

- Latest deployment (from the committed tree, source `2a6c4ed`):
  https://ea56c6fa.duel-on-huarong-road.pages.dev/ (version-specific URL;
  deployment id `ea56c6fa-2898-41cc-a1a8-76f5c0341257`). An earlier preview
  from the pre-commit build is also retained by Pages.
- `wrangler pages deployment list` confirms **Environment: Preview**; the
  production root `https://duel-on-huarong-road.pages.dev/` returns 404 —
  production is unchanged and has no deployment.
- The unique URLs were opened in Chrome: assets load, Enter starts the duel,
  a blade exchange reduces Lü Bu's HP (360 → 355), a forced win shows the
  result overlay, and Enter retries at full health.
- **Live release has not been published** — that requires the owner's
  explicit instruction.

## Known issues / limitations

1. **No shipped video-derived action** (see Animation production above).
   One genuine post-fix clip is archived but not clean enough to ship.
2. Pose-sequence animation has no in-between frames beyond
   preparation/contact/recovery poses; procedural lean, dust and shadows help
   sell weight, but close inspection shows occasional foot sliding, small
   pose-to-pose scale differences from the generator's framing, and faint
   studio floor-shadow remnants in a few cutouts.
3. Balance is tuned against a scripted bot, not human players; difficulty
   may need a pass after a real playtest.
4. Phaser ships as one ~1.5 MB JS bundle (351 kB gzip); acceptable for this
   scope, no code-splitting.
