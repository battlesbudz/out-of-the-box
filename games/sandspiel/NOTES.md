# Sandspiel kid-mode offline port (Out of the Box)

Upstream: MaxBittker/sandspiel, MIT (see LICENSE), cloned at commit
9936e06b ("Load admin allowlist from optional local module") in `src/`.
Battles approved processing/building the MIT upstream on Dec 11.
Nothing published; `dist/` is the deliverable, all paths relative.

## Route taken (honest)
- No prebuilt wasm/pkg in the repo (checked: no *.wasm, no crate/pkg).
- Installed a minimal Rust toolchain (rustup, minimal profile,
  wasm32-unknown-unknown target; rustc 1.100.1) inside this work dir.
- wasm-pack 0.13.1 (prebuilt binary) started compiling wasm-bindgen-cli
  from source, which was very slow on this box, so it was stopped and the
  equivalent steps were run directly: `cargo build --target
  wasm32-unknown-unknown --release` + prebuilt wasm-bindgen CLI 0.2.130
  (matching the resolved crate in Cargo.lock) with `--target web`.
  Same pkg/ output wasm-pack would produce. wasm-opt disabled in
  crate/Cargo.toml to skip the binaryen download (wasm is 66 KB anyway).
- JS side deliberately does NOT use upstream webpack/React/Firebase stack.
  A small vanilla shell (`kid/entry.js`) replaces upstream index/app/ui
  (router, gallery/browse, upload/share, sign-in, Sentry, ads, analytics,
  service worker all gone). Upstream modules reused with tiny adaptations
  in `kid/`: render.js, fluid.js (wind), fluidShaders.js, paint.js,
  layout.js, boot.js. Adaptations: wasm memory injected instead of
  bundler-style wasm import; dat.gui debug panel removed from fluid.js;
  paint.js reads universe from kid/state.js; sand.glsl precompiled with
  glslify at build time. Bundled with esbuild 0.24.2 (minified ESM);
  only runtime npm dep is regl 1.7.0 (upstream used regl ^1.3.13).
  npm install ran with --ignore-scripts.
- Rebuild: `./build.sh` (needs Node 24, Rust + wasm32 target,
  wasm-bindgen CLI on PATH or $WASM_BINDGEN). Toolchain/target/
  node_modules were deleted after the build to keep the shelf light;
  src/, kid/, dist/, build.sh, package.json remain.

## Kid mode
Kept elements (buttons): Sand, Water, Plant, Seed, Wood, Wall, Stone,
Ice, Erase (Empty), plus Wind (upstream fluid splat), brush sizes,
Pause/Play, Reset (with confirm), Undo. Big touch buttons: min 56px
tall, 20px text, wrapping flex (kid/styles.css, based on upstream CSS).
Removed/gated: Fire, Lava, Acid, Oil (required), and also Gas, Cloner,
Mite, Fungus, Dust, Rocket (not in the keep list). Virus/gunpowder/snow
do not exist in this upstream version, so there is no Snow button.
Gating is in the Rust core, not just the UI (src/ diff, 3 files):
- `Species::kid_allowed()` in crate/src/species.rs;
- `Universe::paint()` returns early for gated species (lib.rs);
- `Species::update()` turns any gated cell into Empty (defense in depth).
Kept species never spawn gated ones (plant makes seed; wood/ice only
burn/melt via fire/lava, which cannot exist).

## dist/ contents (234,668 bytes total before NOTES.md copy)
index.html (698 B), app.js (155,830 B, bundled shell+regl+shaders),
sandtable.js (9,356 B, wasm-bindgen glue), sandtable_bg.wasm (65,938 B),
styles.css (1,312 B), favicon-32x32.png (466 B), LICENSE, NOTES.md.
All references relative (./app.js, ./styles.css, ./sandtable.js; the glue
fetches sandtable_bg.wasm relative to its own URL), so it serves from any
subpath. No external requests: grep of dist/ for http(s):// finds only
three inert strings inside regl/glsl-noise (an error-message URL and
shader comments), no fetch/XHR except the relative wasm fetch.

## Verification done
- Node 24 headless sim test against dist/sandtable_bg.wasm: painting all
  10 gated species (size-39 brush) produced 0 cells of each; painting
  Sand/Water/Wood/Plant/Seed/Ice/Stone/Wall produced 293 cells each;
  after 300 ticks sand/water/plant/seed/ice counts changed as expected
  (water 293->129 spread, plant 293->394 grew, ice 293->457) and gated
  species still 0.
- Served dist/ under a subpath (games/sandspiel/) with python
  http.server: index/app.js/sandtable.js/styles.css 200, and
  sandtable_bg.wasm 200 with content-type application/wasm.
- node --check passes on dist/app.js and dist/sandtable.js; button
  labels in the bundle are exactly the kept set (no Fire/Lava/Acid/Oil).
- NOT verified: actual WebGL rendering/touch on a device or headless
  browser (none available to this worker). Needs a phone/tablet check
  before shipping to the box: canvas paints, wind splats, buttons fit
  360x740 without overlapping the canvas (by layout math they should:
  ~5 rows x 56px = 280px of UI above a 360px square canvas).
