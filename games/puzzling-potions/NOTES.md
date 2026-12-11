# Puzzling Potions — offline static build (Out of the Box, More Games shelf)

- Upstream: pixijs/open-games, `puzzling-potions/` subfolder, MIT (see LICENSE;
  Copyright 2025 PixiJS). Author credit in upstream README: Mauro.
- Commit built: `cf9a69b4cdca926f1794cf582b5451eca6b93fc0` (shallow clone in `../src-open-games`).
- Built: 2026-12-11, Node v24.22.1 / npm 10.9.4, sequential, `NODE_OPTIONS=--max-old-space-size=2048`.
- Patched source kept in `../build/` (node_modules/public/assetpack cache removed after build).

## Build steps (exactly what was run)
1. Copied `src-open-games/puzzling-potions` to `puzzling-potions/build/`.
2. Applied strips/softening below.
3. `npm ci --ignore-scripts --no-audit --no-fund` (497 packages; no install scripts needed).
4. `npm run build` — upstream prebuild (clean, prettier check, eslint, AssetPack assets, tsc)
   then documented `vite build` (upstream `vite.config.js` already sets `base: './'`).
   All checks passed.
5. Moved `build/dist` to `puzzling-potions/dist/`; copied LICENSE + this NOTES.md into both
   `puzzling-potions/` and `puzzling-potions/dist/` so the license travels with the static files.
6. Stripped the inert AssetPack `meta.app` URL from the 20 atlas JSONs in dist.

## Strips / changes vs upstream
- Removed home-screen "Fork me on Github!" button and PixiJS logo link button, both
  `window.open(...)` handlers, and `urlGithub`/`urlPixi`/`githubButton` i18n strings.
  No external links remain clickable. (PixiJS logo still shows on the load screen as credit.)
- No analytics, accounts, social, or network calls in upstream to strip; settings/scores
  persist in localStorage only. The one `fetch()` loads the local `assets/assets-manifest.json`.
- Kid softening (upstream has no levels — one timed match-3 round, default 60s on
  Normal/5 piece types, lowest grade "Not so good..."):
  - Round length 60s -> 180s (`GameScreen` default + `Match3Config.duration`).
  - Default mode Normal -> Easy (4 piece types) for first-time players
    (`userSettings.getGameMode` fallback + `Match3Config.mode`); Normal/Hard still
    selectable in Settings, and a previously saved mode is respected.
  - Lowest result grade text "Not so good..." -> "Good try!".
  - Timer/"Time's up!" flow otherwise unchanged — round still ends and shows results,
    just with 3 minutes instead of 1.
- GSAP credit/caveat: see LICENSE appendix + below.

## Result
- `dist/`: static only, `index.html` + `assets/` (JS chunks incl. Spine runtime,
  AssetPack atlases png+webp @1x/@0.5x, audio mp3+ogg, `assets-manifest.json`). ~4.0 MB total.
- All paths relative (`./assets/...`, vite base `./`); manifest fetch and asset basePath
  `assets` are relative.
- Verified: served locally from a subpath (`/puzzling-potions/dist/`) — index, JS bundle and
  assets-manifest all 200; all 52 manifest asset srcs exist in dist; grep of dist text files
  shows no fetchable/clickable external URLs (only inert strings: w3.org XML namespaces,
  `https://gsap.com` in a GSAP warning string, `http://www.pixijs.com/` in the PixiJS
  console banner). Not play-tested in a browser — parent to verify on device/emulator.

## GSAP caveat
Bundles GSAP 3.13.0 (not MIT — GreenSock's own terms). Upstream README: free GSAP usable
for some commercial projects, check GreenSock licensing. GSAP 3.13.0 package README says
GSAP is now 100% free including commercial use (via Webflow). Fine for this offline kids'
box; re-check terms before any commercial redistribution.
