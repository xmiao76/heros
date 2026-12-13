# Verification report — Duel on Huarong Road

Brief record of what was built, how it was checked, and what is still open.
Requirements source: `requirements.md` (weapons wording corrected by the owner
during the first round: Guan Yu carries the Green Dragon crescent blade, Lü Bu
the sky-piercer halberd). This report was refreshed for the review/refactor
round requested after the first delivery.

## What ships

- TypeScript + Vite + Phaser static game; all assets local
  (`public/assets/*.webp/.json`), no runtime dependency on AI services.
- One continuous duel in the Huarong Road clearing: title/ready screen with
  both health bars, a short control guide and **Press Enter to fight**;
  elapsed time, current combo (shown from the first hit), Phase I/II/III
  label and 60%/30% threshold marks on Lü Bu's bar; pause and result
  overlays; win / loss / draw; **Enter to retry** resets instantly to full
  health. Fastest victory, longest combo and mute are saved locally and the
  game works when storage throws.
- Combat runs on a fixed 60 Hz simulation independent of rendering
  (`src/combat/sim.ts`): J+K has priority, ground depth (z) and jump height
  (y) are checked separately, each attack window damages once, wake-up
  protection after knockdowns, focus loss pauses and clears held inputs
  (including Phaser key state) until an explicit resume.
- Lü Bu's three phases on one health bar, each retaining earlier moves:
  approach / Broad Swing / Guard / straight Rolling Rush (direction locked
  when the warning begins, and the velocity now travels through the locked
  point), + Grab and Throw vs a vulnerable grounded Guan Yu (damage once, on
  landing; a missed grab leaves him free), + Spinning Breakaway under
  pressure with shorter idle gaps. No move is used three times in a row on
  any path (scheduled, reactive guard, or emergency spin); thresholds fire
  once; attacks stop on knockout; a same-tick trade is a draw.
- Warning readability: each Lü Bu move has a distinct late-windup pose,
  a distinct warning sound and a move-specific body telegraph (lean/dust);
  chain hits 1 and 2 now use different preparation/contact poses, and the
  shoulder rush has an explicit contact pose.
- Original synthesized WebAudio: footsteps, whooshes, hits, blocks,
  landings, grab/throw, phase stings, KO, distinct per-move warnings, and a
  phase-reactive music loop that pauses with the game.

## Review fixes in this round

Three independent reviews (combat, presentation, acceptance) were run
against the merged-round implementation. Material fixes, each with a
regression test:

| Finding | Fix |
| --- | --- |
| A grab that traded with Guan Yu's hit still grabbed him the same tick | Grab is re-validated after simultaneous hit resolution; `startMove` only allows legal transitions (free, dash→shoulder, grab→grabHold) and fighter-owned moves |
| Lü Bu could be stranded facing away from the player forever | AI spends one approach tick turning (movement sets facing) before committing |
| "No three consecutive uses" was bypassed by reactive guard/spin, and guard dominated | Both reactive paths route through the same rule; reactive guard has a 90-tick cooldown |
| Phase-2 AI never deliberately entered grab range (stopped at 98 px, grab needs ≤68) | Approach closes to 54 px in phase 2+ vs a vulnerable grounded target; balance telemetry confirms organic grab attempts in every fight |
| Spinning Breakaway was interrupted during its 18-tick windup, so it never activated under pressure | Armor is now a window (ticks 6–36): damage is taken, the move is not interrupted, recovery stays interruptible |
| Rolling Rush's 0.55 depth factor made it miss its own locked lane; AI triggered it from unreachable ranges | Rush velocity travels through the locked point; AI eligibility is derived from move ranges/travel (165–340 units) |
| Chain window only ticked on idle/walk ticks, so a jump could preserve the chain | Chain timer ticks every simulation tick; non-chain moves and grabs reset the chain |
| Both-sides attacks pushed a victim behind the attacker *into* the attacker | Push direction is away from the attacker |
| Video walk pivots were computed in mixed coordinate spaces (inflated ×1.40) and re-pinned alternating feet | Extractor computes pivots in one space and locks the sequence to one median source ground anchor; walk phase advances by travelled distance, not held-input time |
| Debug/cheat hook shipped unconditionally | `window.__duel` is only exposed with `?seed=` or `?debug=1` (as used by tests) |

## Animation production

- Full-body master images for both fighters (with their long weapons) and an
  empty clearing were generated and checked together at 1280×720 game size
  (`production/sheets/game-size-check.png`).
- 21 master-consistent action poses (now including victory stances for both
  fighters and a real Lü Bu get-up pose) are cut out with
  `production/scripts/build_atlases.py` (backdrop removal, small-island
  cleanup, measured body height instead of weapon-inflated frame height,
  feet-aligned pivots) and packed as transparent WebP atlases with JSON
  pivots/body height/video metadata. Missing required poses now fail the
  build, and `tests/atlas.test.ts` contracts every simulation pose name
  against the shipped JSON.
- **Video-derived animation in normal play (both fighters):**
  - Guan Yu's walk is a genuine Muse Video gait cycle: 12 frames from one
    51-frame loop, shared ground anchor, colour-matched toward the pose set,
    advanced by travelled distance (also used for the dash).
  - Lü Bu's Spinning Breakaway is a genuine Muse Video clip shot from the
    portrait-padded master: 10 frames, cropped to the studio area, contact
    frame manually reviewed (index 4) and shown exactly at the active tick.
  - A third genuine clip (Guan Yu slash) is archived but **not shipped**:
    the blade disappears in its contact frames. The atlas builder's explicit
    approval list (`walk`, `spin`) keeps unreviewed footage out.
  - Full attempt log: `production/clips/README.md`. Provider retrieval
    remained intermittent (blob-not-video / browser errors on most tasks);
    remaining actions use master-consistent pose sequences. Not every action
    had three dedicated attempts — the report no longer claims otherwise.
- Remaining animation is pose sequences (preparation/contact/recovery poses
  per move) plus procedural lean, dust and shadows; the game controls all
  timing, movement, collision and damage.

## Checks actually run

| Check | Result |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`) | Pass |
| `npm run build` | Pass (one >500 kB chunk-size warning; JS gzip ≈ 351 kB) |
| `npm test` (Vitest) | **38/38 pass** — prior combat/storage coverage plus dash/shoulder, grab-trade, spin armor window, rush lock-on geometry, corner escapes (swing/grab/spin/rush), distinct warning poses, AI turning/grab-range/no-three-consecutive, chain expiry while airborne, atlas contracts, and video-frame timing (walk cycle + contact tick) |
| Balance simulation (frame-perfect bot, seeds 7/42/1234) | Wins in 51.9 s / 52.8 s / 50.8 s ending on 58/70/70 HP; grab attempts 5/3/4, spin hits in every fight |
| Balance simulation (opponent-perception delayed 10 ticks, 4% input drops, jump/dash escapes) | Wins in 51.1 s / 61.1 s / 53.1 s ending on 80/26/64 HP. Two scripted proxies are still not a human playtest: the 90–150 s "practiced player" aim remains **unverified with humans** |
| `npm run test:e2e` (Playwright, system Chrome + Edge, 1280×720 and 1920×1080) | **36/36 pass** — ready screen, movement + depth with rendered video-walk frames asserted, landed strike, rush sidestep, pause/focus-loss/resume/restart, mute persistence across reload, phase threshold, win → result → retry, loss → repeated retries, grab hold → landing damage, simultaneous-KO draw, rendered video-spin contact frame |
| Gameplay captures | `docs/screenshots/01…10` — ready, blade exchange, Rolling Rush sidestep, pause, Phase III at 1920×1080, victory, Cloudflare preview build, video walk, grab hold, video spin |
| Cloudflare Pages preview | See below |

## Cloudflare Pages (section 7)

The canonical project is now `heros-muse` (direct upload, production branch
`main`; see `wrangler.toml`). `npm run deploy:preview` builds and uploads
`dist/` to the non-production branch `preview-agent-initial-game` only;
`npm run deploy:live` exists for owner-authorized releases. There is no
Git-connected automatic production deployment or preview promotion to
disable: direct upload is the only path.

First-round deployment on the retired `duel-on-huarong-road` project,
retained by Pages for history:
https://ea56c6fa.duel-on-huarong-road.pages.dev/ (deployment id
`ea56c6fa-2898-41cc-a1a8-76f5c0341257`; its build content is the tree of the
current branch's first implementation commit, cited on PR #2).

Refactored-round preview deployment on that project, from commit `78ce14b`:
https://8b934263.duel-on-huarong-road.pages.dev/ (version-specific URL;
deployment id `8b934263-babe-4b34-94b0-a9597e681bad`). Its uploaded `dist/`
combined SHA-256 — SHA-256 of the sorted `"<sha256>  <relative path>"`
lines for all 7 files — is
`fa7d71227522c0dbe31b0ff1411b06c6550b365b9e8942657c0ef7b23d5672a6`.
`wrangler pages deployment list` confirmed **Environment: Preview** and
source `78ce14b`; that project's production root returned 404. The unique
URL was play-verified in Chrome: assets load, Enter starts the duel, Guan Yu
renders a video walk frame, a blade exchange reduces Lü Bu's HP
(360 → 355), a forced win shows the result overlay, and Enter retries at
full health.

### Authorized Live release

The owner then explicitly instructed that the project be named
`heros-muse` and deployed to Live. That exact prebuilt `dist/` (same
combined SHA-256 `fa7d7122…72a6`, recomputed from the working tree of
commit `c64d382`, whose only changes from `78ce14b` are
README/package/`wrangler.toml` deployment metadata) was published without a
rebuild:

- **Live URL: https://heros-muse.pages.dev/**
- Version-specific deployment:
  https://1d73605f.heros-muse.pages.dev/ (deployment id
  `1d73605f-2379-4874-87a3-e965807b451c`)
- `wrangler pages deployment list` confirms **Environment: Production**,
  branch `main`, source `c64d382`.
- Play-verified in Chrome on the Live root: ready state loads, Enter starts
  the duel, Guan Yu renders a video walk frame, a blade exchange reduces
  Lü Bu's HP (360 → 355), a forced win shows the result overlay, and Enter
  retries at full health.

An empty `heroes` project created moments earlier under the owner's first
naming instruction was deleted once `heros-muse` superseded it; the bare
`heroes.pages.dev` subdomain serves an unrelated site outside this account.
The previous `duel-on-huarong-road` project and its preview deployments are
retained unchanged for history.

## Known issues / limitations

1. **Video coverage is intentionally narrow.** Guan Yu's walk and Lü Bu's
   Spinning Breakaway are complete video-derived actions visible in normal
   play. The genuine Guan Yu slash clip remains archived but unshipped
   because the blade disappears in its fastest contact frames; all other
   actions use master-consistent pose sequences.
2. Pose-sequence animation still has no true in-between frames beyond each
   move's preparation/contact/recovery poses. Procedural lean, dust and
   shadows help sell weight, but close inspection can show foot sliding,
   generator framing differences, costume drift between the walk clip and
   pose set (partially colour-matched), and faint studio floor-shadow
   remnants in a few cutouts.
3. Balance evidence now includes a reaction-delayed, input-dropping bot
   that uses jump/dash escapes, but there has still been no human playtest.
   The 90–150 second practiced-player aim therefore remains unverified with
   humans; both scripted proxies finish in roughly 51–61 seconds.
4. Warning poses/sounds are now distinct, but logical weapon ranges are
   body-centred while the drawn polearms are longer, so blades can visually
   overlap an opponent at very close range before separation resolves.
5. Phaser ships as one ~1.5 MB JS bundle (351 kB gzip); acceptable for this
   scope, no code-splitting. The `window.__duel` test hook is gated behind
   `?seed=` / `?debug=1` and is not exposed in normal play.