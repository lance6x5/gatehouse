/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// Injected into index.html by scripts/test-browser.mjs; resolves to results.
// Drives the real UI: palette buttons, keyboard wiring, pointer wiring,
// switches, a lesson, the truth table and the share link.
(async () => {
  const { test, assert, run, waitFor, press, sleep } = await import(new URL("tests/browser/harness.js", location.href).href);
  const { app } = window.__gatehouse;
  const $ = (sel) => document.querySelector(sel);
  const parts = () => app.circuit.parts;
  const byLabel = (label) => parts().find((p) => p.label === label);
  const lastOf = (type) => parts().filter((p) => p.type === type).at(-1);
  const pinEl = (id, dir, pin) => $(`.pin[data-id="${id}"][data-dir="${dir}"][data-pin="${pin}"]`);
  const partEl = (id) => $(`.part[data-id="${id}"]`);
  const add = (type) => $(`.palette .part-btn[data-type="${type}"]`).click();
  /** Wire with the keyboard: focus a pin, Enter, focus another, Enter. */
  const keyWire = (a, b) => {
    a.focus();
    press(a, "Enter");
    b.focus();
    press(b, "Enter");
  };
  /** Wire by dragging with a pointer from one pin to another. */
  const dragWire = async (a, b) => {
    const ra = a.getBoundingClientRect();
    const rb = b.getBoundingClientRect();
    const at = (r) => ({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    const opts = { bubbles: true, cancelable: true, pointerId: 7, pointerType: "mouse", button: 0, buttons: 1, isPrimary: true };
    a.querySelector(".pin-hit").dispatchEvent(new PointerEvent("pointerdown", { ...opts, ...at(ra) }));
    const svg = $("#canvas");
    for (let i = 1; i <= 5; i++) {
      const x = at(ra).clientX + ((at(rb).clientX - at(ra).clientX) * i) / 5;
      const y = at(ra).clientY + ((at(rb).clientY - at(ra).clientY) * i) / 5;
      svg.dispatchEvent(new PointerEvent("pointermove", { ...opts, clientX: x, clientY: y }));
      await sleep(10);
    }
    svg.dispatchEvent(new PointerEvent("pointerup", { ...opts, buttons: 0, ...at(rb) }));
  };

  test("the app loads under /gatehouse/ with relative URLs", () => {
    assert(location.pathname.startsWith("/gatehouse/"), location.pathname);
    assert(document.documentElement.classList.contains("booted"), "app booted");
    assert(getComputedStyle($("#boot-error")).display === "none", "boot error hidden");
    assert($("#lesson-list").children.length >= 8, "lessons listed");
    for (const el of document.querySelectorAll("[src], [href]")) {
      const v = el.getAttribute("src") ?? el.getAttribute("href");
      assert(!v.startsWith("/") || v.startsWith("#"), `absolute URL ${v}`);
    }
  });

  test("place parts from the palette and wire them with the keyboard", async () => {
    $("#btn-new").click();
    await waitFor(() => parts().length === 0, "empty canvas");
    add("switch");
    add("switch");
    add("and");
    add("light");
    assert(parts().length === 4, `4 parts, got ${parts().length}`);
    const a = byLabel("A");
    const b = byLabel("B");
    const g = lastOf("and");
    const y = byLabel("Y");
    assert(a && b && g && y, "labels A, B and Y given automatically");
    keyWire(pinEl(a.id, "out", "y"), pinEl(g.id, "in", "a"));
    keyWire(pinEl(g.id, "in", "b"), pinEl(b.id, "out", "y")); // either direction works
    keyWire(pinEl(g.id, "out", "y"), pinEl(y.id, "in", "a"));
    assert(app.circuit.wires.length === 3, `3 wires, got ${app.circuit.wires.length}`);
    assert(pinEl(y.id, "in", "a").getAttribute("aria-label").includes("wired from AND 1"), pinEl(y.id, "in", "a").getAttribute("aria-label"));
  });

  test("flipping inputs changes the output, shown by class and text", async () => {
    const a = byLabel("A");
    const b = byLabel("B");
    const y = byLabel("Y");
    const light = () => partEl(y.id);
    assert(!light().classList.contains("on"), "light starts off");
    partEl(a.id).focus();
    press(partEl(a.id), "Enter");
    assert(!light().classList.contains("on"), "A alone: still off");
    partEl(b.id).focus();
    press(partEl(b.id), " ");
    await waitFor(() => light().classList.contains("on"), "light on");
    assert(light().getAttribute("aria-label").includes("on"), "accessible name says on");
    assert(light().querySelector(".value-text").textContent === "1", "shows 1");
    const wire = $(`.wire[data-wire="${app.circuit.wires[2].id}"]`);
    assert(wire.classList.contains("on"), "wire to the light is on");
    assert(getComputedStyle(wire.querySelector(".wire-line")).strokeDasharray === "none", "on wire is solid");
    press(partEl(a.id), "Enter");
    assert(!light().classList.contains("on"), "off again");
    const offDash = getComputedStyle(wire.querySelector(".wire-line")).strokeDasharray;
    assert(offDash !== "none", "off wire is dashed");
  });

  test("undo and redo", async () => {
    const n = app.circuit.wires.length;
    $("#btn-undo").click();
    assert(app.circuit.wires.length === n - 1, "undo removed the last wire");
    $("#btn-redo").click();
    assert(app.circuit.wires.length === n, "redo put it back");
  });

  test("the truth table and expression match an AND gate", async () => {
    $("#tab-table").click();
    await waitFor(() => $("#table-body .exprs"), "expressions");
    const expr = $("#table-body .exprs").textContent;
    assert(expr.includes("Y = A·B"), expr);
    assert($("#table-body tbody").children.length === 4, "4 rows");
  });

  test("the circuit list describes parts and values", () => {
    $("#tab-list").click();
    const text = $("#circuit-list").textContent;
    assert(text.includes("Light Y") && text.includes("from AND 1"), text);
  });

  test("lesson: invert, with a pointer-dragged wire, checks out", async () => {
    $("#tab-lessons").click();
    $('[data-lesson="invert"]').click();
    $("#btn-lesson-check").click();
    assert($("#lesson-result").textContent.includes("✗"), "the old circuit doesn't pass");
    $("#btn-lesson-start").click();
    await waitFor(() => byLabel("A") && byLabel("Y") && parts().length === 2, "starter parts");
    await sleep(100); // let the canvas fit the new circuit
    add("not");
    const n = lastOf("not");
    await waitFor(() => pinEl(n.id, "in", "a"), "NOT drawn");
    await dragWire(pinEl(byLabel("A").id, "out", "y"), pinEl(n.id, "in", "a"));
    { const t = pinEl(n.id, "in", "a").getBoundingClientRect(); const hit = document.elementFromPoint(t.left + t.width / 2, t.top + t.height / 2); assert(app.circuit.wires.length === 1, `dragged wire, got ${app.circuit.wires.length}; target ${JSON.stringify(t)} hit ${hit?.outerHTML.slice(0, 120)} vw ${innerWidth}x${innerHeight} status ${document.getElementById("status").textContent}`); }
    keyWire(pinEl(n.id, "out", "y"), pinEl(byLabel("Y").id, "in", "a"));
    assert(partEl(byLabel("Y").id).classList.contains("on"), "NOT of off is on");
    $("#btn-lesson-hint").click();
    assert($("#lesson-hints").children.length === 1, "a hint shows");
    $("#btn-lesson-check").click();
    const result = $("#lesson-result").textContent;
    assert(result.includes("All 2 rows match"), result);
    assert($('[data-lesson="invert"] .badge').textContent.includes("Done"), "marked done");
  });

  test("an oscillator is reported, and the page keeps working", async () => {
    add("not");
    const n = lastOf("not");
    keyWire(pinEl(n.id, "out", "y"), pinEl(n.id, "in", "a"));
    await waitFor(() => $("#status").textContent.includes("Oscillating"), "oscillation message");
    assert(partEl(n.id).classList.contains("hot"), "the gate is highlighted");
    $("#btn-undo").click();
    $("#btn-undo").click();
  });

  test("step mode moves a signal one gate per step", async () => {
    $("#btn-step-mode").click();
    const a = byLabel("A");
    press(partEl(a.id), "Enter");
    const y = byLabel("Y");
    assert(partEl(y.id).classList.contains("on"), "not yet: the light is still on");
    $("#btn-step").click();
    assert(!partEl(y.id).classList.contains("on"), "one step later it's off");
    $("#btn-step-mode").click();
    press(partEl(a.id), "Enter");
  });

  test("a share link holds the circuit", async () => {
    $("#btn-files").click();
    $("#btn-share").click();
    await waitFor(() => $("#share-url").value.includes("#c="), "share link");
    const url = $("#share-url").value;
    assert(url.startsWith(location.origin + "/gatehouse/"), url);
    $("#files-dialog").close();
  });

  test("controls have names and 44 px targets", () => {
    const small = [];
    for (const el of document.querySelectorAll("button, select, input[type=text], .button-like")) {
      if (el.closest("[hidden]") || el.closest("dialog:not([open])")) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      const name = el.getAttribute("aria-label") || el.textContent.trim() || el.labels?.[0]?.textContent.trim();
      assert(name, `unnamed control ${el.outerHTML.slice(0, 80)}`);
      if (r.width < 44 || r.height < 44) small.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    assert(!small.length, small.join("; "));
  });

  return run();
})();
