// Out of the Box .7z opener. Loaded only when a .7z file is
// actually picked in Add-your-own-game: this file, then the
// libarchive engine beside it (libarchive/, about 1.1 MB), are
// pull-on-demand and cost zero bytes on shelf load and for
// every other game. libarchive.js 2.0.2 (MIT) wraps libarchive
// 3.7.2 (BSD-2-Clause) compiled to WebAssembly; see
// libarchive/README.txt for provenance and licenses.
//
// Memory, honestly: libarchive.js reads the whole archive into
// its worker and hands back each extracted file whole, so a
// 215 MB .7z expanding to a several-hundred-MB game needs that
// much room in memory while it opens. On a modern phone that
// works; if the device runs out, the failure is caught and
// said plainly, never a silent hang. A long extraction is
// also given up on after ten minutes with a plain message.
(function () {
  var loading = null;
  function loadEngine(base) {
    if (base.charAt(0) !== "." && base.charAt(0) !== "/") base = "./" + base;
    if (!loading) {
      loading = import(base + "libarchive.js").then(function (mod) {
        mod.Archive.init({ workerUrl: base + "worker-bundle.js" });
        return mod.Archive;
      });
    }
    return loading;
  }
  // extract(file, base, onProgress) ->
  //   { files: [{path, file}] }        opened fine
  //   { encrypted: true }              password-locked
  //   throws                           damaged / not a .7z / out of memory
  function extract(file, base, onProgress) {
    return loadEngine(base).catch(function (err) {
      window.OotbSevenZip.lastError = "load: " + String(err && err.stack || err);
      throw err;
    }).then(function (Archive) {
      return Archive.open(file).then(function (archive) {
        var timedOut = false;
        var timer = setTimeout(function () {
          timedOut = true;
          archive.close().catch(function () {});
        }, 10 * 60 * 1000);
        return archive.hasEncryptedData().then(function (encrypted) {
          if (encrypted) {
            clearTimeout(timer);
            return archive.close().catch(function () {})
              .then(function () { return { encrypted: true }; });
          }
          // List first, then pull each file out one at a time:
          // progress per file, and no all-at-once extraction
          // step to hang on a small archive.
          return archive.getFilesArray().then(function (entries) {
            var files = [];
            var step = function (i) {
              if (timedOut) throw new Error("timed out");
              if (i >= entries.length) return files;
              var entry = entries[i];
              var path = (entry.path ? entry.path : "") +
                entry.file.name;
              if (onProgress) onProgress(path);
              return entry.file.extract().then(function (extracted) {
                files.push({ path: path, file: extracted });
                return step(i + 1);
              });
            };
            return step(0);
          }).then(function (files) {
            clearTimeout(timer);
            archive.close().catch(function () {});
            if (timedOut) throw new Error("timed out");
            return { files: files };
          });
        }).catch(function (err) {
          clearTimeout(timer);
          archive.close().catch(function () {});
          window.OotbSevenZip.lastError = String(err && err.stack || err);
          throw err;
        });
      });
    });
  }
  window.OotbSevenZip = { extract: extract };
})();
