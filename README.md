# Duel on Huarong Road

A single-player desktop browser game: **Guan Yu** on foot against **Lü Bu**,
a three-phase boss, in one continuous duel in a Huarong Road woodland
clearing. Built with TypeScript, Vite and Phaser. Ships as a fully static
site with local assets only — no backend, no accounts, no runtime AI calls.

**▶ Live: https://heros-muse.pages.dev**

This is an experimental project developed by DeepSeek superAgent: the whole
game — design, code, generated art and motion, synthesized audio, tests and
delivery — was produced by an autonomous agent workflow working to the
gated specification in `requirements.md`, with an independent evaluator
model reviewing every milestone before it could advance. See the production
credits below and `docs/verification-report.md` for the full record.

![The duel](docs/screenshots/final/exchange-chrome-1280x720.png)

## Play

```bash
npm install
npm run build
npm run preview   # http://127.0.0.1:4173
```

Or develop with hot reload: `npm run dev` (http://127.0.0.1:5173).

| Input | Action |
| --- | --- |
| WASD / arrows | Move horizontally and in depth (horizontal sets facing) |
| Double-tap ←/→, then J | Dash, then shoulder rush |
| J | Blade chain — up to four confirmed hits, the fourth knocks down |
| K, then J | Jump, then jump kick |
| J + K | Dragon Burst spin (a hit costs 5 HP, never below 1; miss/block is free) |
| Enter | Start / resume / retry |
| P or Esc | Pause (R restarts from the pause screen) |
| M | Mute |

Lü Bu changes at 60% and 30% HP: Broad Swing / Guard / Rolling Rush, then
Grab and Throw, then Spinning Breakaway with shorter idle gaps. Every move
has a distinct warning pose and sound. The design target is a 90–150
second victory for a practised player; a frame-perfect scripted bot wins
in 66–83 s (human timing has not been measured yet). Fastest victory,
longest combo and the mute preference are saved locally (the game still
works if storage is unavailable).

## Verify

```bash
npm run typecheck   # tsc --noEmit
npm test            # vitest: combat sim, AI, pacing bot, atlas integrity
npm run build       # production build into dist/
npm run e2e         # Playwright: Chrome + Edge at 1280×720 and 1920×1080
                    # against the built game (starts `npm run preview`)
```

See `docs/verification-report.md` for the full gated verification record
(G0–G6: independent review verdicts, contact-timing audits, balance runs,
build manifest) and `docs/build-manifest.json` for the SHA-256 manifest of
the tested build.

## How it is made

- `src/combat/sim.ts` — deterministic 60 Hz duel simulation (renderer-free,
  seeded RNG, identical traces at any render rate).
- `src/combat/ai.ts` — Lü Bu's phase AI.
- `src/combat/driver.ts` — fixed-step accumulator decoupling sim from FPS.
- `src/scenes/` — Phaser rendering, input, HUD, overlays; animation frames
  are selected from sim state only.
- `src/audio.ts` — all sound is synthesized WebAudio; no audio files.
- `production/` — the asset archive: master images, generated motion
  clips, numbered contact sheets, attempt log and the reproducible
  pipeline (`production/README.md`). Shipped sprites are transparent WebP
  atlases under `public/assets/`, derived from captured live-action-style
  video clips frame by frame.
- `scripts/` — browser capture/audit harnesses used for verification
  (seeded debug hook is only exposed with `?seed=` or `?debug=1`).

All art, animation and audio are original to this project. Historical
figures and their famous weapons are depicted in original designs.

## Production credits

- **Execution model** (implementation, asset production, testing and
  delivery): **Muse-Wonder-Full-1.0-Contributor**.
- **Evaluator model** (independent quality reviewer at every gate, G0–G6,
  plus this release check): **GPT 6.3 Astra**.
- Motion source media were generated with the image/video models listed
  in `production/README.md`; the shipped game contains no AI services and
  every asset is local.

## Deployment

Cloudflare Pages project `heros-muse` (see `wrangler.toml`). Preview
deployments go to a non-production branch only; Live is published manually
by the owner. See `requirements.md` §7 and the verification report's G6
section.
