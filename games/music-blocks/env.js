// File for static Musicblocks hosting e.g. https://sugarlabs.github.io/musicblocks/
window.MB_ENV = "production";
window.MB_IS_DEV = false;

// Offline build ("Out of the Box"): Planet — the cloud project-sharing
// subsystem — is disabled. Startup must never wait on the Planet iframe,
// its IndexedDB-backed storage, or the Planet server, and this build has
// no network to share through anyway. With this flag set, js/activity.js
// skips Planet entirely and the app runs in its supported no-Planet mode
// (local storage only; the Planet toolbar icon shows as disabled), and
// index.html leaves the Planet iframe blank so it never loads.
window.MB_DISABLE_PLANET = true;

// API keys — centralised here so they are easy to rotate and audit.
// Long-term these should be moved to a server-side proxy so that
// secrets are never shipped to the client.
window.MB_PLANET_API_KEY = "3f2d3a4c-c7a4-4c3c-892e-ac43784f7381";
window.MB_PROJECT_API_KEY = "3tgTzMXbbw6xEKX7";
