.7Z OPENER — WHERE IT CAME FROM, LICENSES
==========================================

Picking a .7z game file opens it here in the browser. The
engine in this folder is libarchive.js 2.0.2 (MIT License,
LICENSE-libarchivejs.txt), which wraps libarchive 3.7.2
(BSD-2-Clause) compiled to WebAssembly, with zlib, bzip2,
liblzma (0BSD) and OpenSSL code linked in. Files are the
published npm package's dist/ files, unmodified:
libarchive.js (8,085 bytes), worker-bundle.js (61,634) and
libarchive.wasm (1,002,547) — about 1.1 MB total, loaded
only when a .7z is actually picked, never on shelf load.

Source: https://github.com/nika-begiashvili/libarchivejs
(exact package: libarchive.js 2.0.2 on npm) and
https://github.com/libarchive/libarchive (v3.7.2).
Our glue is ../sevenzip.js.

Memory: the engine reads the whole archive into its worker
and hands back each extracted file whole, so opening a big
.7z needs room for the archive plus the game inside it
while it works. The extracted game is then saved on the
shelf, so it never has to be opened again.
