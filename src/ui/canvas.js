/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The circuit canvas: drawing, and editing by mouse, touch and keyboard.

import { GRID, PARTS, layoutOf, typeName } from "../core/parts.js";
import { drawPart, showDigit, svg, wirePath } from "./symbols.js";

/** @typedef {import("../core/parts.js").Part} Part */
/** @typedef {import("../core/parts.js").Wire} Wire */
/** @typedef {import("../core/parts.js").Circuit} Circuit */
/** @typedef {import("../core/parts.js").ChipLib} ChipLib */
/** @typedef {import("../core/sim.js").Simulator} Simulator */
/** @typedef {{ part: string, pin: string, dir: "in" | "out" }} PinInfo */
/**
 * @typedef {{
 *   circuit: Circuit, lib: ChipLib, selection: Set<string>, view: { x: number, y: number, k: number },
 *   sim: Simulator | null, pending: PinInfo | null, hot: Set<string>, busy: Set<string>,
 *   snapshot(): string, pushHistory(snap: string): void, edited(structural: boolean): void,
 *   connect(a: PinInfo, b: PinInfo): void, deleteSelection(): void, removePinWires(p: PinInfo): void,
 *   toggleSource(id: string): void, pressButton(id: string, down: boolean): void,
 *   selectionChanged(): void, status(msg: string): void, focusLabel(): void, partName(p: Part): string,
 *   viewChanged(): void,
 * }} App
 */

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const DRAG_SLOP = 5;

/** @param {number} v */
const snap = (v) => Math.round(v / GRID) * GRID;

/** Jumper colour (0 to 4) for a wire: fixed by its id, so it never changes. @param {string} id */
function jumperOf(id) {
  let n = 0;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return n % 5;
}

/** @param {App} app */
export function createCanvas(app) {
  const svgEl = /** @type {SVGSVGElement} */ (/** @type {unknown} */ (document.getElementById("canvas")));
  const world = /** @type {SVGGElement} */ (/** @type {unknown} */ (document.getElementById("world")));
  const wiresLayer = /** @type {SVGGElement} */ (/** @type {unknown} */ (document.getElementById("wires")));
  const partsLayer = /** @type {SVGGElement} */ (/** @type {unknown} */ (document.getElementById("parts")));
  const draft = /** @type {SVGPathElement} */ (/** @type {unknown} */ (document.getElementById("draft-wire")));
  const marquee = /** @type {SVGRectElement} */ (/** @type {unknown} */ (document.getElementById("marquee")));
  const gridPatterns = /** @type {SVGPatternElement[]} */ ([...document.querySelectorAll("#canvas pattern")]);

  /** @param {Part} p @param {string} pin @param {"in" | "out"} dir */
  function pinPos(p, pin, dir) {
    const lay = layoutOf(p, app.lib);
    const q = (dir === "in" ? lay.inputs : lay.outputs).find((x) => x.name === pin);
    return q ? { x: p.x + q.x, y: p.y + q.y } : { x: p.x, y: p.y };
  }

  /** @param {string} id */
  const partById = (id) => app.circuit.parts.find((p) => p.id === id);

  /** Words for a pin, for screen readers and the circuit list. @param {Part} p @param {string} pin @param {"in" | "out"} dir */
  function pinWords(p, pin, dir) {
    const pinName = p.type === "chip" ? pin : dir === "out" ? "output" : PARTS[p.type]?.inputs.length > 1 ? `input ${p.type === "seg" ? 1 << Number(pin.slice(1)) : pin}` : "input";
    return `${app.partName(p)} ${pinName}`;
  }

  // ------------------------------------------------------------------ drawing

  function render() {
    const active = /** @type {Element | null} */ (document.activeElement);
    const focusKey = active && svgEl.contains(active) ? active.getAttribute("data-key") : null;
    wiresLayer.replaceChildren();
    partsLayer.replaceChildren();
    for (const w of app.circuit.wires) {
      const from = partById(w.from.part);
      const to = partById(w.to.part);
      if (!from || !to) continue;
      const a = pinPos(from, w.from.pin, "out");
      const b = pinPos(to, w.to.pin, "in");
      const d = wirePath(a.x, a.y, b.x, b.y);
      const g = svg("g", { class: `wire j${jumperOf(w.id)}`, "data-wire": w.id }, [
        svg("path", { class: "wire-hit", d }),
        svg("path", { class: "wire-line", d }),
        svg("path", { class: "wire-core", d }),
      ]);
      wiresLayer.append(g);
    }
    for (const p of app.circuit.parts) {
      const lay = layoutOf(p, app.lib);
      const wrap = svg("g", { class: "part-wrap", transform: `translate(${p.x} ${p.y})`, "data-part": p.id });
      const body = svg("g", { class: `part part-${p.type}`, tabindex: 0, role: "button", "data-key": `part:${p.id}`, "data-id": p.id, "aria-roledescription": "part" });
      body.append(drawPart(p, lay, app.lib));
      if (p.label && p.type !== "chip") body.append(svg("text", { class: "part-label", x: lay.w / 2, y: -8 }, [p.label]));
      if (p.label && p.type === "chip") body.append(svg("text", { class: "part-label", x: lay.w / 2, y: -8 }, [p.label]));
      wrap.append(body);
      for (const [dir, list] of /** @type {const} */ ([["in", lay.inputs], ["out", lay.outputs]])) {
        for (const q of list) {
          const pin = svg("g", {
            class: `pin pin-${dir}`,
            tabindex: 0,
            role: "button",
            "data-key": `pin:${p.id}:${dir}:${q.name}`,
            "data-id": p.id,
            "data-pin": q.name,
            "data-dir": dir,
            transform: `translate(${q.x} ${q.y})`,
          });
          pin.append(svg("circle", { class: "pin-hit", r: 14 }), svg("circle", { class: "pin-ring", r: 9 }), svg("circle", { class: "pin-dot", r: 4.5 }));
          wrap.append(pin);
        }
      }
      partsLayer.append(wrap);
    }
    updateValues();
    updateSelection();
    if (focusKey) {
      const el = /** @type {SVGElement | null} */ (svgEl.querySelector(`[data-key="${CSS.escape(focusKey)}"]`));
      el?.focus({ preventScroll: true });
    }
  }

  /** Live values: classes and accessible names. Cheap enough to run on every tick. */
  function updateValues() {
    const sim = app.sim;
    /** @param {string} part @param {string} pin */
    const val = (part, pin) => (sim ? sim.pinValue(part, pin) : 0);
    for (const g of wiresLayer.children) {
      const w = app.circuit.wires.find((x) => x.id === g.getAttribute("data-wire"));
      if (w) g.classList.toggle("on", val(w.from.part, w.from.pin) === 1);
    }
    for (const wrap of partsLayer.children) {
      const id = /** @type {string} */ (wrap.getAttribute("data-part"));
      const p = partById(id);
      if (!p) continue;
      const body = /** @type {Element} */ (wrap.querySelector(".part"));
      let on = false;
      let state = "";
      if (p.type === "switch" || p.type === "button" || p.type === "clock") {
        on = val(p.id, "y") === 1;
        state = on ? "on" : "off";
      } else if (p.type === "light") {
        on = val(p.id, "a") === 1;
        state = on ? "on" : "off";
      } else if (p.type === "seg") {
        const digit = [0, 1, 2, 3].reduce((s, i) => s + (val(p.id, `d${i}`) << i), 0);
        showDigit(body, digit);
        state = `showing ${digit.toString(16).toUpperCase()} (${digit})`;
      } else if (p.type === "chip") {
        const lay = layoutOf(p, app.lib);
        state = lay.outputs.map((q) => `${q.name} ${val(p.id, q.name) ? "on" : "off"}`).join(", ");
      } else {
        on = val(p.id, "y") === 1;
        state = `output ${on ? "on" : "off"}`;
      }
      body.classList.toggle("on", on);
      body.classList.toggle("hot", app.hot.has(p.id));
      body.classList.toggle("busy", app.busy.has(p.id));
      for (const t of body.querySelectorAll(".value-text")) t.textContent = on ? "1" : "0";
      const extra = p.type === "switch" ? ", Enter flips it" : p.type === "button" ? ", hold Enter or Space to press" : p.type === "clock" ? ", Enter flips it" : "";
      body.setAttribute("aria-label", `${app.partName(p)}, ${state}${app.hot.has(p.id) ? ", oscillating" : ""}${extra}`);
      for (const pinEl of wrap.querySelectorAll(".pin")) {
        const pin = /** @type {string} */ (pinEl.getAttribute("data-pin"));
        const dir = /** @type {"in" | "out"} */ (pinEl.getAttribute("data-dir"));
        const v = val(p.id, pin);
        pinEl.classList.toggle("on", v === 1);
        const links = dir === "in"
          ? app.circuit.wires.filter((w) => w.to.part === p.id && w.to.pin === pin).map((w) => partById(w.from.part)).filter(Boolean).map((q) => `from ${app.partName(/** @type {Part} */ (q))}`)
          : app.circuit.wires.filter((w) => w.from.part === p.id && w.from.pin === pin).map((w) => partById(w.to.part)).filter(Boolean).map((q) => `to ${app.partName(/** @type {Part} */ (q))}`);
        const pending = app.pending && app.pending.part === p.id && app.pending.pin === pin && app.pending.dir === dir;
        pinEl.classList.toggle("pending", !!pending);
        pinEl.setAttribute(
          "aria-label",
          `${pinWords(p, pin, dir)} pin, ${v ? "on" : "off"}, ${links.length ? "wired " + links.join(", ") : "not connected"}${pending ? ", wire starts here" : ""}`,
        );
      }
    }
  }

  function updateSelection() {
    for (const el of partsLayer.querySelectorAll(".part")) {
      const sel = app.selection.has(/** @type {string} */ (el.getAttribute("data-id")));
      el.classList.toggle("selected", sel);
      el.setAttribute("aria-pressed", String(sel));
    }
    for (const el of wiresLayer.children) el.classList.toggle("selected", app.selection.has(/** @type {string} */ (el.getAttribute("data-wire"))));
  }

  function applyView() {
    const { x, y, k } = app.view;
    world.setAttribute("transform", `translate(${x} ${y}) scale(${k})`);
    for (const pat of gridPatterns) pat.setAttribute("patternTransform", `translate(${x} ${y}) scale(${k})`);
  }

  /** @param {number} cx @param {number} cy */
  function toWorld(cx, cy) {
    const r = svgEl.getBoundingClientRect();
    return { x: (cx - r.left - app.view.x) / app.view.k, y: (cy - r.top - app.view.y) / app.view.k };
  }

  /** Zoom keeping a screen point fixed. @param {number} factor @param {number} [cx] @param {number} [cy] */
  function zoomBy(factor, cx, cy) {
    const r = svgEl.getBoundingClientRect();
    const px = cx === undefined ? r.width / 2 : cx - r.left;
    const py = cy === undefined ? r.height / 2 : cy - r.top;
    const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, app.view.k * factor));
    const f = k / app.view.k;
    app.view = { k, x: px - (px - app.view.x) * f, y: py - (py - app.view.y) * f };
    applyView();
    app.viewChanged();
  }

  function fit() {
    const r = svgEl.getBoundingClientRect();
    if (!app.circuit.parts.length || !r.width) {
      app.view = { x: 40, y: 40, k: 1 };
    } else {
      const box = bounds(app.circuit.parts);
      const pad = 60;
      const k = Math.min(1.5, Math.max(MIN_ZOOM, Math.min((r.width - pad * 2) / box.w, (r.height - pad * 2) / box.h)));
      app.view = { k, x: r.width / 2 - (box.x + box.w / 2) * k, y: r.height / 2 - (box.y + box.h / 2) * k };
    }
    applyView();
    app.viewChanged();
  }

  /** @param {Part[]} parts */
  function bounds(parts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of parts) {
      const lay = layoutOf(p, app.lib);
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y - 20);
      x1 = Math.max(x1, p.x + lay.w);
      y1 = Math.max(y1, p.y + lay.h);
    }
    return { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) };
  }

  /** A free grid spot near a point, for parts added without dragging. @param {Part} p @param {number} x @param {number} y */
  function freeSpot(p, x, y) {
    const lay = layoutOf(p, app.lib);
    const overlaps = (/** @type {number} */ px, /** @type {number} */ py) =>
      app.circuit.parts.some((q) => {
        const l = layoutOf(q, app.lib);
        return px < q.x + l.w + 20 && px + lay.w + 20 > q.x && py < q.y + l.h + 20 && py + lay.h + 20 > q.y;
      });
    for (let ring = 0; ring < 30; ring++) {
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const px = snap(x + dx * 40);
          const py = snap(y + dy * 40);
          if (!overlaps(px, py)) return { x: px, y: py };
        }
      }
    }
    return { x: snap(x), y: snap(y) };
  }

  /** The middle of the visible canvas, in world coordinates. */
  function centre() {
    const r = svgEl.getBoundingClientRect();
    return { x: (r.width / 2 - app.view.x) / app.view.k, y: (r.height / 2 - app.view.y) / app.view.k };
  }

  /** @param {string} id */
  function focusPart(id) {
    const el = /** @type {SVGElement | null} */ (svgEl.querySelector(`.part[data-id="${CSS.escape(id)}"]`));
    if (!el) return;
    const p = partById(id);
    if (p) {
      // Scroll it into view if it's off screen.
      const r = svgEl.getBoundingClientRect();
      const sx = p.x * app.view.k + app.view.x;
      const sy = p.y * app.view.k + app.view.y;
      if (sx < 0 || sy < 0 || sx > r.width - 60 || sy > r.height - 60) {
        app.view = { ...app.view, x: r.width / 2 - p.x * app.view.k, y: r.height / 2 - p.y * app.view.k };
        applyView();
      }
    }
    el.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- pointers

  /** @type {Map<number, { x: number, y: number }>} */
  const pointers = new Map();
  /**
   * @type {null
   *  | { kind: "move", id: string, start: { x: number, y: number }, orig: Map<string, { x: number, y: number }>, moved: boolean, snap: string, toggle: boolean }
   *  | { kind: "wire", from: PinInfo, start: { x: number, y: number }, moved: boolean }
   *  | { kind: "pan", cx: number, cy: number, vx: number, vy: number, moved: boolean }
   *  | { kind: "marquee", start: { x: number, y: number }, add: boolean, moved: boolean }
   *  | { kind: "pinch", dist: number, k: number, mx: number, my: number, vx: number, vy: number }
   *  | { kind: "press", id: string }}
   */
  let drag = null;
  let spaceDown = false;

  /** @param {Element} el @returns {PinInfo} */
  const pinInfo = (el) => ({
    part: /** @type {string} */ (el.getAttribute("data-id")),
    pin: /** @type {string} */ (el.getAttribute("data-pin")),
    dir: /** @type {"in" | "out"} */ (el.getAttribute("data-dir")),
  });

  /** Tap or Enter on a pin: start a wire there, or finish one. @param {PinInfo} pin */
  function pinAction(pin) {
    const pend = app.pending;
    if (pend && !(pend.part === pin.part && pend.pin === pin.pin && pend.dir === pin.dir)) {
      app.pending = null;
      app.connect(pend, pin);
      return;
    }
    if (pend) {
      app.pending = null;
      app.status("Wiring cancelled.");
    } else {
      app.pending = pin;
      const p = partById(pin.part);
      app.status(`Wiring from ${p ? pinWords(p, pin.pin, pin.dir) : "pin"}. Now choose ${pin.dir === "out" ? "an input" : "an output"} pin, or press Escape.`);
    }
    updateValues();
  }

  svgEl.addEventListener("pointerdown", (e) => {
    if (e.button === 2) return;
    try {
      svgEl.setPointerCapture(e.pointerId);
    } catch {
      /* not an active pointer (synthetic events) */
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      if (drag?.kind === "press") app.pressButton(drag.id, false);
      if (drag?.kind === "move" && drag.moved) finishMove();
      drag = { kind: "pinch", dist: Math.hypot(a.x - b.x, a.y - b.y), k: app.view.k, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, vx: app.view.x, vy: app.view.y };
      draft.setAttribute("d", "");
      return;
    }
    if (pointers.size > 2) return;
    const target = /** @type {Element} */ (e.target);
    const pinEl = target.closest(".pin");
    const partEl = target.closest(".part");
    const wireEl = target.closest(".wire");
    const w = toWorld(e.clientX, e.clientY);
    if (pinEl && e.button === 0) {
      drag = { kind: "wire", from: pinInfo(pinEl), start: w, moved: false };
      e.preventDefault();
      return;
    }
    if (partEl && e.button === 0) {
      const id = /** @type {string} */ (partEl.getAttribute("data-id"));
      const p = partById(id);
      if (e.shiftKey || e.ctrlKey || e.metaKey) {
        if (app.selection.has(id)) app.selection.delete(id);
        else app.selection.add(id);
      } else if (!app.selection.has(id)) {
        app.selection = new Set([id]);
      }
      updateSelection();
      app.selectionChanged();
      if (p?.type === "button") {
        app.pressButton(id, true);
        drag = { kind: "press", id };
        return;
      }
      const ids = [...app.selection].filter((s) => partById(s));
      drag = {
        kind: "move",
        id,
        start: w,
        orig: new Map(ids.map((s) => { const q = /** @type {Part} */ (partById(s)); return [s, { x: q.x, y: q.y }]; })),
        moved: false,
        snap: app.snapshot(),
        toggle: p?.type === "switch" || p?.type === "clock",
      };
      (/** @type {SVGElement} */ (partEl)).focus({ preventScroll: true });
      e.preventDefault();
      return;
    }
    if (wireEl && e.button === 0) {
      const id = /** @type {string} */ (wireEl.getAttribute("data-wire"));
      if (e.shiftKey || e.ctrlKey) app.selection.add(id);
      else app.selection = new Set([id]);
      updateSelection();
      app.selectionChanged();
      return;
    }
    // Empty canvas.
    if (app.pending) {
      app.pending = null;
      app.status("Wiring cancelled.");
      updateValues();
    }
    if (e.pointerType === "touch" || e.button === 1 || spaceDown) {
      drag = { kind: "pan", cx: e.clientX, cy: e.clientY, vx: app.view.x, vy: app.view.y, moved: false };
    } else {
      drag = { kind: "marquee", start: w, add: e.shiftKey || e.ctrlKey, moved: false };
    }
    e.preventDefault();
  });

  svgEl.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!drag) return;
    const w = toWorld(e.clientX, e.clientY);
    if (drag.kind === "pinch") {
      const [a, b] = [...pointers.values()];
      if (!b) return;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const k = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, drag.k * (dist / Math.max(1, drag.dist))));
      const r = svgEl.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - r.left;
      const my = (a.y + b.y) / 2 - r.top;
      const ox = drag.mx - r.left;
      const oy = drag.my - r.top;
      const f = k / drag.k;
      app.view = { k, x: mx - (ox - drag.vx) * f, y: my - (oy - drag.vy) * f };
      applyView();
      return;
    }
    if (drag.kind === "move") {
      const dx = snap(w.x - drag.start.x);
      const dy = snap(w.y - drag.start.y);
      if (!drag.moved && Math.hypot((w.x - drag.start.x) * app.view.k, (w.y - drag.start.y) * app.view.k) < DRAG_SLOP) return;
      drag.moved = true;
      for (const [id, o] of drag.orig) {
        const p = partById(id);
        if (p) {
          p.x = o.x + dx;
          p.y = o.y + dy;
        }
      }
      render();
    } else if (drag.kind === "wire") {
      if (!drag.moved && Math.hypot((w.x - drag.start.x) * app.view.k, (w.y - drag.start.y) * app.view.k) < DRAG_SLOP) return;
      drag.moved = true;
      const p = partById(drag.from.part);
      if (!p) return;
      const a = pinPos(p, drag.from.pin, drag.from.dir);
      draft.setAttribute("d", drag.from.dir === "out" ? wirePath(a.x, a.y, w.x, w.y) : wirePath(w.x, w.y, a.x, a.y));
    } else if (drag.kind === "pan") {
      drag.moved = true;
      app.view = { ...app.view, x: drag.vx + e.clientX - drag.cx, y: drag.vy + e.clientY - drag.cy };
      applyView();
    } else if (drag.kind === "marquee") {
      drag.moved = true;
      const x = Math.min(w.x, drag.start.x);
      const y = Math.min(w.y, drag.start.y);
      marquee.setAttribute("x", String(x));
      marquee.setAttribute("y", String(y));
      marquee.setAttribute("width", String(Math.abs(w.x - drag.start.x)));
      marquee.setAttribute("height", String(Math.abs(w.y - drag.start.y)));
    }
  });

  function finishMove() {
    if (drag?.kind !== "move") return;
    app.pushHistory(drag.snap);
    app.edited(false);
  }

  /** @param {PointerEvent} e */
  function endPointer(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!drag) return;
    const d = drag;
    if (d.kind === "pinch") {
      if (pointers.size === 0) {
        drag = null;
        app.viewChanged();
      }
      return;
    }
    drag = null;
    const cancelled = e.type === "pointercancel";
    if (d.kind === "press") {
      app.pressButton(d.id, false);
    } else if (d.kind === "move") {
      if (d.moved) finishMove();
      else if (d.toggle && !cancelled && !(e.shiftKey || e.ctrlKey || e.metaKey)) app.toggleSource(d.id);
    } else if (d.kind === "wire") {
      draft.setAttribute("d", "");
      if (cancelled) return;
      if (!d.moved) return pinAction(d.from);
      const under = document.elementFromPoint(e.clientX, e.clientY)?.closest(".pin");
      if (under) {
        app.pending = null;
        app.connect(d.from, pinInfo(under));
      } else {
        app.status("Drop the wire on a pin to connect it.");
      }
    } else if (d.kind === "pan") {
      if (d.moved) app.viewChanged();
      else if (!app.selection.size) return;
      else {
        app.selection = new Set();
        updateSelection();
        app.selectionChanged();
      }
    } else if (d.kind === "marquee") {
      marquee.setAttribute("width", "0");
      marquee.setAttribute("height", "0");
      const w = toWorld(e.clientX, e.clientY);
      const x0 = Math.min(w.x, d.start.x), x1 = Math.max(w.x, d.start.x);
      const y0 = Math.min(w.y, d.start.y), y1 = Math.max(w.y, d.start.y);
      const sel = d.add ? new Set(app.selection) : new Set();
      if (d.moved) {
        for (const p of app.circuit.parts) {
          const lay = layoutOf(p, app.lib);
          if (p.x < x1 && p.x + lay.w > x0 && p.y < y1 && p.y + lay.h > y0) sel.add(p.id);
        }
      }
      app.selection = sel;
      updateSelection();
      app.selectionChanged();
      if (d.moved && sel.size) app.status(`${sel.size} part${sel.size === 1 ? "" : "s"} selected.`);
    }
  }
  svgEl.addEventListener("pointerup", endPointer);
  svgEl.addEventListener("pointercancel", endPointer);
  svgEl.addEventListener("lostpointercapture", (e) => {
    if (pointers.has(e.pointerId)) endPointer(e);
  });
  svgEl.addEventListener("contextmenu", (e) => e.preventDefault());

  svgEl.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        zoomBy(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX, e.clientY);
      } else {
        app.view = { ...app.view, x: app.view.x - e.deltaX };
        applyView();
      }
    },
    { passive: false },
  );

  // ---------------------------------------------------------------- keyboard

  svgEl.addEventListener("focusin", (e) => {
    const partEl = /** @type {Element} */ (e.target).closest(".part");
    if (!partEl || drag) return;
    const id = /** @type {string} */ (partEl.getAttribute("data-id"));
    if (!app.selection.has(id)) {
      app.selection = new Set([id]);
      updateSelection();
      app.selectionChanged();
    }
  });

  svgEl.addEventListener("keydown", (e) => {
    const target = /** @type {Element} */ (e.target);
    const pinEl = target.closest(".pin");
    const partEl = target.closest(".part");
    if (e.key === " " && !pinEl && !partEl) spaceDown = true;
    if (pinEl) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pinAction(pinInfo(pinEl));
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        app.removePinWires(pinInfo(pinEl));
      } else if (e.key === "Escape" && app.pending) {
        app.pending = null;
        app.status("Wiring cancelled.");
        updateValues();
      }
      return;
    }
    if (partEl) {
      const id = /** @type {string} */ (partEl.getAttribute("data-id"));
      const p = partById(id);
      if (!p) return;
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      if (e.key in arrows) {
        e.preventDefault();
        const [dx, dy] = arrows[/** @type {keyof typeof arrows} */ (e.key)];
        const step = GRID * (e.shiftKey ? 5 : 1);
        const before = app.snapshot();
        for (const s of app.selection) {
          const q = partById(s);
          if (q) {
            q.x += dx * step;
            q.y += dy * step;
          }
        }
        app.pushHistory(before);
        app.edited(false);
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
        e.preventDefault();
        if (p.type === "switch" || p.type === "clock") app.toggleSource(id);
        else if (p.type === "button") app.pressButton(id, true);
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        app.deleteSelection();
        return;
      }
      if (e.key === "F2") {
        e.preventDefault();
        app.focusLabel();
        return;
      }
    }
    if (e.key === "Escape") {
      if (app.pending) {
        app.pending = null;
        app.status("Wiring cancelled.");
        updateValues();
      } else if (app.selection.size) {
        app.selection = new Set();
        updateSelection();
        app.selectionChanged();
      }
    } else if ((e.key === "Delete" || e.key === "Backspace") && app.selection.size) {
      e.preventDefault();
      app.deleteSelection();
    } else if ((e.key === "+" || e.key === "=") && !e.ctrlKey) {
      zoomBy(1.2);
    } else if (e.key === "-" && !e.ctrlKey) {
      zoomBy(1 / 1.2);
    } else if (e.key === "0" && !e.ctrlKey) {
      fit();
    } else if (!partEl && !pinEl && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const d = 40;
      const m = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] }[e.key];
      if (m) {
        app.view = { ...app.view, x: app.view.x + m[0], y: app.view.y + m[1] };
        applyView();
        app.viewChanged();
      }
    }
  });

  svgEl.addEventListener("keyup", (e) => {
    if (e.key === " ") spaceDown = false;
    const partEl = /** @type {Element} */ (e.target).closest(".part");
    if (!partEl || (e.key !== "Enter" && e.key !== " ")) return;
    const p = partById(/** @type {string} */ (partEl.getAttribute("data-id")));
    if (p?.type === "button") app.pressButton(p.id, false);
  });

  return { svg: svgEl, render, updateValues, updateSelection, applyView, zoomBy, fit, toWorld, freeSpot, centre, focusPart, typeName: (/** @type {Part} */ p) => typeName(p, app.lib) };
}
