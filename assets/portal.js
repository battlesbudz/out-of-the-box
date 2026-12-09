// Out of the Box — The Portal engine (Stage 7).
// Include on every Portal page (after assets/mystuff.js):
//   <script src="../assets/mystuff.js"></script>
//   <script src="../assets/portal.js"></script>
// A site page marks itself with <body data-site="robots">; portal.js
// records the discovery in the shared box store, wires the hidden
// pet (any element with class "portal-pet" and data-pet="<pet id>"),
// and offers the registry to the Portal home and the constellation
// map. Discovery + pet state: IndexedDB "state" store, keys
// "portal:visited" (array of site ids) and "portal:pets" (array of
// pet ids) — one record for the whole box, no profiles.
(function () {
  "use strict";

  var SITES = [
    { id: "robots", name: "All About Robots", emoji: "🤖", file: "robots.html",
      blurb: "A field guide to robots, from Elektro in 1939 to Spot the robot dog.",
      star: { x: 16, y: 24 },
      pet: { id: "bolt", name: "Bolt the Robot Dog", emoji: "🐕",
             line: "Bolt was recharging behind the spare parts. Now Bolt trots along with you!" } },
    { id: "eye", name: "The Eye", emoji: "🌀", file: "eye.html",
      blurb: "Hurricanes! Storm cards, the calm eye, and where the great storms struck.",
      star: { x: 37, y: 11 },
      pet: { id: "petal", name: "Petal the Storm Petrel", emoji: "🐦",
             line: "Storm petrels dance on the waves in wild weather. Petal rides the winds with you now!" } },
    { id: "birds", name: "What's That Bird?", emoji: "🐦", file: "birds.html",
      blurb: "32 birds with real recorded calls — and a game of Name That Call.",
      star: { x: 57, y: 22 },
      pet: { id: "hoot", name: "Hoot the Owl", emoji: "🦉",
             line: "Hoot was listening from the night branch. Hoot hears everything — and now follows you!" } },
    { id: "big-ideas", name: "The Big Ideas", emoji: "💡", file: "big-ideas.html",
      blurb: "57 inventions that changed the world, on one long carousel of cards.",
      star: { x: 80, y: 12 },
      pet: { id: "sparky", name: "Sparky the Glow Worm", emoji: "🐛",
             line: "Sparky glows a little brighter around bright ideas. Sparky is following you!" } },
    { id: "below-ground", name: "Below Ground", emoji: "🔦", file: "below-ground.html",
      blurb: "A caves atlas in the dark. Your pointer is a torch — mind the drips.",
      star: { x: 22, y: 52 },
      pet: { id: "cave-bat", name: "the Cave Bat", emoji: "🦇",
             line: "The Cave Bat was hanging at the very bottom of the caves. It is following you now — upside down, of course." } },
    { id: "wonders", name: "The Wonders", emoji: "🏛️", file: "wonders.html",
      blurb: "The great wonders of the world, one card each — pyramids to waterfalls.",
      star: { x: 47, y: 40 },
      pet: { id: "rocky", name: "Rocky the Mountain Goat", emoji: "🐐",
             line: "Rocky climbs anything. Rocky climbed down to follow you!" } },
    { id: "out-to-play", name: "Out to Play", emoji: "🏃", file: "out-to-play.html",
      blurb: "18 real outdoor games, with a picker that decides for you.",
      star: { x: 68, y: 54 },
      pet: { id: "skipper", name: "Skipper the Grasshopper", emoji: "🦗",
             line: "Skipper can jump twenty times his own length. Skipper is hopping along with you!" } },
    { id: "splatter", name: "Splatter Paint", emoji: "🎨", file: "splatter.html",
      blurb: "Fling paint like Jackson Pollock. It saves to My Stuff.",
      star: { x: 88, y: 36 },
      pet: { id: "dot", name: "Dot the Ladybird", emoji: "🐞",
             line: "Dot was hiding among the paint spots. Dot is following you!" } },
    { id: "sand-music", name: "Falling Sand Music Box", emoji: "🎵", file: "sand-music.html",
      blurb: "Pour falling sand and it plays notes as the grains land.",
      star: { x: 36, y: 73 },
      pet: { id: "sandy", name: "Sandy the Crab", emoji: "🦀",
             line: "Sandy was buried in the sand pile, listening. Sandy scuttles along with you now!" } },
    { id: "how-it-works", name: "How It Works", emoji: "🔧", file: "how-it-works.html",
      blurb: "Everyday machines, cut open: light bulbs, toilets, zippers and more.",
      star: { x: 60, y: 79 },
      pet: { id: "fixit", name: "Fixit the Monkey", emoji: "🐒",
             line: "Fixit was in the toolbox, tightening things. Fixit is following you!" } },
    { id: "whale-songs", name: "Whale Songs", emoji: "🐋", file: "whale-songs.html",
      blurb: "The Stations listening post: real whales, singing under the sea.",
      star: { x: 84, y: 69 },
      pet: { id: "echo", name: "Echo the Dolphin", emoji: "🐬",
             line: "Echo heard you listening. Echo is following you, clicking hello!" } },
    { id: "sea-plates", name: "Sea Plates", emoji: "🎨", file: "sea-plates.html",
      blurb: "Haeckel's jewel-like drawings of sea creatures, over 120 years old.",
      star: { x: 13, y: 81 },
      pet: { id: "pearly", name: "Pearly the Oyster", emoji: "🦪",
             line: "Pearly was tucked inside the gallery, growing a pearl. Pearly is following you!" } },
    { id: "computer", name: "The Computer Room", emoji: "💻", file: "computer.html",
      blurb: "Old computers, floppy disks — and one very mysterious file called gift.exe.",
      star: { x: 50, y: 64 },
      pet: { id: "pixel", name: "Pixel the Mouse", emoji: "🐭",
             line: "Pixel was living inside the computer mouse, of course. Pixel is following you!" } }
  ];

  var VISITED_KEY = "portal:visited";
  var PETS_KEY = "portal:pets";

  /* --- store: prefer the shared MyStuff API; fall back to the same
     IndexedDB schema (identical upgrade) so portal.js never breaks
     on a page that forgot mystuff.js. ------------------------------- */
  function storeGet(key) {
    if (window.MyStuff && MyStuff.stateGet) { return MyStuff.stateGet(key); }
    return idb().then(function (db) {
      return new Promise(function (resolve) {
        var req = db.transaction("state", "readonly").objectStore("state").get(key);
        req.onsuccess = function () { resolve(req.result ? req.result.value : undefined); };
        req.onerror = function () { resolve(undefined); };
      });
    }).catch(function () { return undefined; });
  }
  function storeSet(key, value) {
    if (window.MyStuff && MyStuff.stateSet) { return MyStuff.stateSet(key, value); }
    return idb().then(function (db) {
      return new Promise(function (resolve) {
        var t = db.transaction("state", "readwrite");
        t.objectStore("state").put({ key: key, value: value });
        t.oncomplete = resolve; t.onerror = resolve;
      });
    }).catch(function () {});
  }
  var dbP = null;
  function idb() {
    if (dbP) { return dbP; }
    dbP = new Promise(function (resolve, reject) {
      var req = indexedDB.open("out-of-the-box", 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains("items")) {
          var items = db.createObjectStore("items", { keyPath: "id" });
          items.createIndex("by-created", "created");
        }
        if (!db.objectStoreNames.contains("state")) {
          db.createObjectStore("state", { keyPath: "key" });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return dbP;
  }

  function siteById(id) {
    for (var i = 0; i < SITES.length; i++) { if (SITES[i].id === id) { return SITES[i]; } }
    return null;
  }
  function siteByPet(petId) {
    for (var i = 0; i < SITES.length; i++) { if (SITES[i].pet.id === petId) { return SITES[i]; } }
    return null;
  }

  function markVisited(siteId) {
    return storeGet(VISITED_KEY).then(function (v) {
      var list = Array.isArray(v) ? v.slice() : [];
      if (list.indexOf(siteId) === -1) {
        list.push(siteId);
        return storeSet(VISITED_KEY, list).then(function () { return list; });
      }
      return list;
    });
  }
  function getVisited() {
    return storeGet(VISITED_KEY).then(function (v) { return Array.isArray(v) ? v : []; });
  }
  function getPets() {
    return storeGet(PETS_KEY).then(function (v) { return Array.isArray(v) ? v : []; });
  }

  /* --- the pet celebration + toast --------------------------------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) { n.className = cls; }
    if (text != null) { n.textContent = text; }
    return n;
  }
  function toast(msg) {
    var t = document.getElementById("pet-toast");
    if (!t) { t = el("div", null, ""); t.id = "pet-toast"; document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 3200);
  }
  function celebrate(site) {
    var party = document.getElementById("pet-party");
    if (!party) {
      party = el("div"); party.id = "pet-party";
      party.setAttribute("role", "dialog");
      party.innerHTML = '<div class="party-card">' +
        '<span class="party-emoji"></span><h2></h2><p class="party-line"></p>' +
        '<button class="bigbtn green" type="button">Keep exploring →</button></div>';
      party.querySelector("button").addEventListener("click", function () {
        party.classList.remove("open");
      });
      party.addEventListener("click", function (e) { if (e.target === party) { party.classList.remove("open"); } });
      document.body.appendChild(party);
    }
    party.querySelector(".party-emoji").textContent = site.pet.emoji;
    party.querySelector("h2").textContent =
      "YOU FOUND " + site.pet.name.replace(/^the /, "THE ").toUpperCase() + "!";
    party.querySelector(".party-line").textContent = site.pet.line;
    party.classList.add("open");
  }

  function wirePet(node) {
    var petId = node.getAttribute("data-pet");
    var site = siteByPet(petId);
    if (!site) { return; }
    if (!node.textContent.trim()) { node.textContent = site.pet.emoji; }
    if (!node.querySelector(".pet-badge")) {
      node.appendChild(el("span", "pet-badge", "✓"));
    }
    node.setAttribute("aria-label", "A hidden pet! Tap to say hello");
    getPets().then(function (found) {
      if (found.indexOf(petId) !== -1) { node.classList.add("found"); }
    });
    node.addEventListener("click", function () {
      getPets().then(function (found) {
        if (found.indexOf(petId) !== -1) {
          toast(site.pet.emoji + " " + site.pet.name + " is already following you!");
          return;
        }
        found = found.concat([petId]);
        storeSet(PETS_KEY, found).then(function () {
          node.classList.add("found");
          celebrate(site);
          if (window.OOBPetsRefresh) { window.OOBPetsRefresh(); }
        });
      });
    });
  }

  function init() {
    var siteId = document.body.getAttribute("data-site");
    if (siteId && siteById(siteId)) { markVisited(siteId); }
    var pets = document.querySelectorAll(".portal-pet[data-pet]");
    for (var i = 0; i < pets.length; i++) { wirePet(pets[i]); }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else { init(); }

  window.Portal = {
    SITES: SITES,
    siteById: siteById,
    siteByPet: siteByPet,
    getVisited: getVisited,
    getPets: getPets,
    markVisited: markVisited,
    toast: toast
  };
})();
