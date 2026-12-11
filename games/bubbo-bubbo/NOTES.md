# Bubbo Bubbo — offline static build (Out of the Box, More Games shelf)

- Upstream: pixijs/open-games, `bubbo-bubbo/` subfolder, MIT (see LICENSE;
  Copyright 2025 PixiJS). Author credit in upstream README: AshsHub.
- Commit built: `cf9a69b4cdca926f1794cf582b5451eca6b93fc0` (shallow clone in `../src-open-games`).
- Built: 2026-12-11, Node v24.22.1 / npm 10.9.4, sequential, `NODE_OPTIONS=--max-old-space-size=2048`.
- Patched source kept in `../build/` (node_modules/public/assetpack cache removed after build).

## Build steps (exactly what was run)
1. Copied `src-open-games/bubbo-bubbo` to `bubbo-bubbo/build/`.
2. Applied strips below.
3. `npm ci --ignore-scripts --no-audit --no-fund` (537 packages; no install scripts needed).
4. `npm run build` — upstream prebuild (clean, prettier check, eslint, AssetPack assets, tsc)
   then documented `vite build --base "./"`. All checks passed.
5. Moved `build/dist` to `bubbo-bubbo/dist/`; copied LICENSE + this NOTES.md into both
   `bubbo-bubbo/` and `bubbo-bubbo/dist/` so the license travels with the static files.
6. Stripped the inert AssetPack `meta.app` URL from the 16 atlas JSONs in dist.

## Strips / changes vs upstream
- Removed the "Fork me on Github" title-screen button, its `window.open(...)` handler,
  `designConfig.forkMeURL`, and the `forkGithub` i18n string. No external links remain clickable.
- Favicon href fixed from upstream's broken `images/favicon.png` to relative
  `./assets/images/favicon.png` (file exists there after AssetPack).
- No analytics, accounts, social, or network calls in upstream to strip; scores/mute
  persist in localStorage only. "Made with PixiJS" logo kept as credit (not a link).
- GSAP credit/caveat: see LICENSE appendix + below.

## Result
- `dist/`: static only, `index.html` + `assets/` (JS chunks, AssetPack atlases
  png+webp @1x/@0.5x, fonts woff2, audio mp3+ogg). ~3.9 MB total.
- All paths relative (`./assets/...`, vite base `./`); asset basePath `assets` is relative.
- Verified: served locally from a subpath (`/bubbo-bubbo/dist/`) — index, JS bundle and
  favicon all 200; all 44 manifest asset srcs exist in dist; grep of dist text files shows
  no fetchable/clickable external URLs (only inert strings: w3.org XML namespaces,
  `https://gsap.com` in a GSAP warning string, `http://www.pixijs.com/` in the PixiJS
  console banner). Not play-tested in a browser — parent to verify on device/emulator.

## GSAP caveat
Bundles GSAP 3.13.0 (not MIT — GreenSock's own terms). Upstream README: free GSAP usable
for some commercial projects, check GreenSock licensing. GSAP 3.13.0 package README says
GSAP is now 100% free including commercial use (via Webflow). Fine for this offline kids'
box; re-check terms before any commercial redistribution.
