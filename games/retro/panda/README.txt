PANDA3DS ENGINE — WHERE IT CAME FROM, LICENSE, SOURCE
======================================================

The 3DS player has two engines. Azahar (through EmulatorJS) is the
default: it plays the most games, but its browser core has no CPU
just-in-time compiler, so heavy games run very slowly. Panda3DS is
the opt-in fast engine: its browser port recompiles the 3DS CPU code
to WebAssembly while the game runs, which can be many times faster,
but it plays far fewer games and some draw wrong. Pick per game with
the Engine button in the player; switching restarts the game.

Files in this folder:
- panda3ds.js / panda3ds.wasm — the engine. It loads only when a 3DS
  game is opened on the Panda engine, never on the shelf or for
  other systems.
- panda-worker.js — our own small worker that runs it (input, sound,
  saves, speed readout).
- LICENSES.txt — the license notices for everything in the engine.
- source/ — the complete corresponding source for the engine binary:
  the build script, the browser shim, and every patch, with pinned
  upstream commits and SHA256SUMS. Running source/build.sh rebuilds
  panda3ds.js and panda3ds.wasm from those pinned sources.

Provenance: Panda3DS by wheremyfoodat and contributors
(https://github.com/wheremyfoodat/Panda3DS, commit
92e53d26b898eb89d865f8407460900a88e7c0fa), browser port by
gagarinyury (https://github.com/gagarinyury/panda3ds-webxr, the
Dynarmic WebAssembly code generator), packaged for the browser by
PlayAgain (https://playagain.app/licenses), whose published source,
patches and build script are what source/ carries. The binary here
matches PlayAgain's published SHA256SUMS for panda3ds.js and
panda3ds.wasm exactly.

License: Panda3DS is GPL-3.0; the browser port and shim are
GPL-3.0-or-later; Dynarmic is 0BSD; FAAD2 is GPL-2.0-or-later. Full
texts and notices are in LICENSES.txt. The corresponding source is
in source/ in this same folder, offered with the binary wherever
this box is shared, as the GPL requires.

No commercial games or BIOS files are bundled. 3DS games you add
yourself must be decrypted dumps from your own 3DS.
