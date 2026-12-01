/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// First half of the offline test: wait until the service worker has cached
// the app and controls the page. scripts/test-browser.mjs then stops the
// server and reloads; offline-2.e2e.js checks the app still works.
(async () => {
  const { test, assert, run, waitFor } = await import(new URL("tests/browser/harness.js", location.href).href);

  test("the service worker installs and caches the app", async () => {
    const reg = await navigator.serviceWorker.ready;
    assert(reg.scope === new URL("./", location.href).href, `scope ${reg.scope}`);
    await waitFor(() => navigator.serviceWorker.controller, "the page to be controlled", 10000);
    const keys = await caches.keys();
    assert(keys.some((k) => k.startsWith("gatehouse-")), `caches: ${keys.join(", ")}`);
  });

  test("the manifest is installable-shaped", async () => {
    const href = document.querySelector('link[rel="manifest"]').getAttribute("href");
    const m = await (await fetch(href)).json();
    assert(m.start_url === "./" && m.scope === "./", "relative start_url and scope");
    assert(m.icons.length > 0 && m.display === "standalone", "icons and display");
  });

  test("leave a circuit to find after reloading", () => {
    const { app } = window.__gatehouse;
    document.querySelector('.palette .part-btn[data-type="xor"]').click();
    assert(app.circuit.parts.some((p) => p.type === "xor"), "XOR added");
  });

  return run();
})();
