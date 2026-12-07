// Out of the Box — home bar for sub-pages.
// Include on any page inside the box:
//   <link rel="stylesheet" href=".../assets/shell.css">
//   <script src=".../assets/homebar.js" defer></script>
// It adds a fixed bar at the top with one big button back to the home page,
// so every page in the box can always get home. No external requests.
// (Preview-copy change: the home link is derived from this script's own
// address, so it works at any folder depth and under the GitHub Pages
// project path. The master copy on the box uses "/index.html".)
(function () {
  var bar = document.createElement("div");
  bar.id = "homebar";
  var link = document.createElement("a");
  var scriptUrl = document.currentScript ? document.currentScript.src : "";
  var base = scriptUrl.replace(/assets\/homebar\.js.*$/, "");
  link.href = base + "index.html";
  link.textContent = "\u2302 Out of the Box";
  link.setAttribute("aria-label", "Back to Out of the Box home");
  bar.appendChild(link);
  document.body.appendChild(bar);
  document.body.classList.add("has-homebar");
})();
