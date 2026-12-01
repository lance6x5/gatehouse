/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// Second half of the offline test: the server is stopped and the page has
// been reloaded from the service worker's copy. Self-contained, because the
// test harness itself isn't part of the app's offline copy.
(async () => {
  const results = [];
  const check = (name, fn) => {
    try {
      fn();
      results.push({ name, ok: true });
    } catch (err) {
      results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  };
  const assert = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };

  check("the app runs with the server stopped", () => {
    assert(document.documentElement.classList.contains("booted"), "booted");
    assert(navigator.serviceWorker.controller, "served by the service worker");
  });

  check("the circuit was kept in this browser", () => {
    const { app } = window.__gatehouse;
    assert(app.circuit.parts.some((p) => p.type === "xor"), "XOR still there");
    assert(document.querySelector(".part .symbol-xor"), "and drawn");
  });

  return results;
})();
