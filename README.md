# Duel on Huarong Road

A single-player desktop browser game: **Guan Yu**, on foot with his Green
Dragon crescent blade (*guandao*), duels **Lü Bu** and his sky-piercer
halberd (*fangtian huaji*) in one continuous boss fight in a woodland
clearing on Huarong Road.

**Live demo:** https://heros-muse.pages.dev/

This game is a demo project developed by DeepSeek Harness SuperAgent and the
Muse-Wonder-full-1.0-Contributor model.

Built with TypeScript, Vite and Phaser. Ships as a static site with local
assets only — no runtime dependency on any AI service.

## Play

```sh
npm install
npm run dev        # development server
npm run build      # type-check + production build into dist/
npm run preview    # serve the built game at http://127.0.0.1:4173
npm run deploy:preview  # build + upload to the Cloudflare Pages PREVIEW branch (never production)
npm run deploy:live     # build + publish production — owner-authorized releases only
```

Open the page, press **Enter** to fight. The whole arena stays in view.

| Input | Action |
| --- | --- |
| WASD or arrows | Move horizontally and in depth. Horizontal movement sets facing. |
| Double-tap ◀ / ▶ | Dash. Press J during the dash for a shoulder rush. |
| J | Strike — chain up to four confirmed hits, ending in a knockdown. A miss or block breaks the chain. |
| K, then J | Jump, then a stationary or moving jump kick. |
| J + K | Dragon Burst, a briefly protected spinning strike. A hit costs 5 HP once and leaves at least 1 HP; a miss or block costs nothing. |
| Enter | Start, resume or retry. |
| P or Esc | Pause or resume (controls and restart shown while paused; R restarts). |
| M | Toggle sound. |

Lü Bu fights in three phases on one health bar (thresholds marked at 60% and
30%): Broad Swing / Guard / Rolling Rush, then Grab and Throw, then Spinning
Breakaway with shorter idle gaps. Fastest victory, longest combo and the mute
preference are saved locally; the game still works if storage is unavailable.

## Architecture

- `src/combat/sim.ts` — deterministic **60 Hz combat simulation** (pure
  TypeScript, no Phaser): movement in depth + independent jump height,
  hit windows that damage once at visible contact, wake-up protection,
  simultaneous-KO draw, phase thresholds fired once.
- `src/combat/ai.ts` — Lü Bu's phase AI (turn-to-face, approach into true
  grab range, reactive guard with cooldown, locked rush direction, no three
  consecutive uses of one move on any path, breakaway under pressure).
- `src/scenes/animation.ts` — Phaser-free frame resolution and pose
  transforms: pose-sequence fallback plus approved video sequences (Guan
  Yu's distance-driven walk cycle, Lü Bu's Spinning Breakaway), with video
  contact frames aligned to simulation active ticks.
- `src/scenes/DuelScene.ts` — Phaser rendering driven from the simulation at
  a fixed timestep independent of frame rate; HUD, overlays, focus-loss pause.
- `src/audio.ts` — original synthesized WebAudio SFX and phase-reactive music.
- `src/storage.ts` — guarded localStorage records.
- `production/` — the separate production archive: master images, pose
  frames, reference/contact sheets, processing scripts, video-attempt log and
  asset credits. Rebuild atlases with `python production/scripts/build_atlases.py`.

## Tests

```sh
npm test           # unit tests (combat rules, AI gates, atlas/animation contracts, duel balance)
npm run test:e2e   # Playwright in Chrome + Edge at 1280×720 and 1920×1080
```

See `docs/verification-report.md` for the verification record and known
issues, and `docs/screenshots/` for gameplay captures.
