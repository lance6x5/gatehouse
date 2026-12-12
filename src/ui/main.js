/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The app: state, history, panels and dialogs around the canvas.

import { GATE_TYPES, PARTS, isSource, layoutOf, nextId, typeName } from "../core/parts.js";
import { CircuitError, Simulator, flatten } from "../core/sim.js";
import { MAX_TABLE_INPUTS, expressions, truthTable } from "../core/analyze.js";
import { LESSONS, checkLesson, lessonById, lessonRows, lessonStarter } from "../core/lessons.js";
import { decodeHash, encodeHash, fromJSON, parseChips, parseCircuit, toJSON } from "../core/storage.js";
import { chipInUse, makeChip } from "../core/chips.js";
import { createCanvas } from "./canvas.js";
import { drawPart, svg } from "./symbols.js";

/** @typedef {import("../core/parts.js").Part} Part */
/** @typedef {import("../core/parts.js").Circuit} Circuit */
/** @typedef {import("../core/parts.js").ChipLib} ChipLib */
/** @typedef {import("./canvas.js").PinInfo} PinInfo */
/** @typedef {import("./canvas.js").App} App */

export const VERSION = "0.2.0";

const KEY = {
  current: "gatehouse.current",
  chips: "gatehouse.chips",
  saves: "gatehouse.saves",
  done: "gatehouse.done",
  lesson: "gatehouse.lesson",
};

document.documentElement.classList.add("booted");

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));
/** @template {keyof HTMLElementTagNameMap} K @param {K} tag @param {Record<string, string>} [attrs] @param {(Node | string)[]} [children] */
function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

/** @param {string} key @param {any} fallback */
function load(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
/** @param {string} key @param {any} value */
function store(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    status("Couldn't save to this browser's storage (it may be full or turned off).");
  }
}

// ------------------------------------------------------------------- state

/** @type {ChipLib} */
let initialLib = {};
try {
  initialLib = parseChips(load(KEY.chips, {}));
} catch {
  initialLib = {};
}
/** @type {Circuit} */
let initialCircuit = { parts: [], wires: [] };
try {
  initialCircuit = parseCircuit(load(KEY.current, initialCircuit), initialLib);
} catch {
  /* start empty */
}

/** @type {string[]} */
let undoStack = [];
/** @type {string[]} */
let redoStack = [];
let stepMode = false;
/** @type {ReturnType<typeof setInterval> | null} */
let clockTimer = null;
/** @type {string | null} */
let lessonId = load(KEY.lesson, null);
let hintsShown = 0;
/** @type {Set<string>} */
const done = new Set(load(KEY.done, []));

/** @type {App} */
const app = {
  circuit: initialCircuit,
  lib: initialLib,
  selection: new Set(),
  view: { x: 40, y: 40, k: 1 },
  sim: null,
  pending: null,
  hot: new Set(),
  busy: new Set(),
  snapshot: () => JSON.stringify(app.circuit),
  pushHistory(snap) {
    if (snap === app.snapshot()) return;
    undoStack.push(snap);
    if (undoStack.length > 200) undoStack.shift();
    redoStack = [];
  },
  edited,
  connect,
  deleteSelection,
  removePinWires,
  toggleSource,
  pressButton,
  selectionChanged: () => {
    renderInspector();
  },
  status,
  focusLabel: () => {
    const input = /** @type {HTMLInputElement} */ ($("part-label"));
    if (!$("inspector-body").hidden) input.focus();
  },
  partName,
  viewChanged: () => {},
};

const canvas = createCanvas(app);
/** @type {any} */ (window).__gatehouse = { app, canvas };

/** @param {string} msg */
function status(msg) {
  // An oscillation warning stays visible until the circuit settles again.
  $("status").textContent = oscillationMsg && msg !== oscillationMsg ? `${msg} ${oscillationMsg}` : msg;
}
let oscillationMsg = "";

/** Name of a part for people: its label, or its type and number. @param {Part} p */
function partName(p) {
  const name = typeName(p, app.lib);
  if (p.label) return isSource(p) || p.type === "light" ? `${PARTS[p.type].name} ${p.label}` : `${name} ${p.label}`;
  const same = app.circuit.parts.filter((q) => q.type === p.type && (q.type !== "chip" || q.chip === p.chip));
  return `${name} ${same.indexOf(p) + 1}`;
}

// -------------------------------------------------------------- simulation

let simError = "";

function rebuild() {
  simError = "";
  try {
    app.sim = new Simulator(flatten(app.circuit, app.lib));
  } catch (err) {
    app.sim = null;
    simError = err instanceof CircuitError ? err.message : String(err);
    status(simError);
  }
  settle(true);
}

/** Run the simulation to rest (or show what's pending in step mode). @param {boolean} [fresh] */
function settle(fresh = false) {
  const sim = app.sim;
  app.hot = new Set();
  oscillationMsg = "";
  if (sim && !stepMode) {
    const res = sim.settle();
    if (!res.stable) {
      app.hot = new Set(Simulator.topParts(res.oscillating));
      const names = [...app.hot].map((id) => app.circuit.parts.find((p) => p.id === id)).filter(Boolean).map((p) => partName(/** @type {Part} */ (p)));
      oscillationMsg = `Oscillating: ${names.slice(0, 4).join(", ")}${names.length > 4 ? " and more" : ""} keep switching and never settle. A loop with an odd number of inverters can't rest.`;
      status(oscillationMsg);
    } else if (res.tieBroken && fresh) {
      status("A feedback loop raced at power-on and settled into one of its stable states.");
    }
  }
  updateBusy();
  canvas.updateValues();
  updateSimInfo();
}

function updateBusy() {
  app.busy = new Set();
  const sim = app.sim;
  if (sim && stepMode) {
    for (const i of sim.queue) app.busy.add(sim.flat.gates[i].path.split("/")[0]);
  }
}

function updateSimInfo() {
  const sim = app.sim;
  let text = "";
  if (simError) text = "Simulation stopped.";
  else if (sim && stepMode) text = `Step mode · time ${sim.time} · ${sim.pending ? `${sim.pending} gate${sim.pending === 1 ? "" : "s"} about to update` : "settled"}`;
  else if (sim) text = `${sim.flat.gates.length} gate${sim.flat.gates.length === 1 ? "" : "s"}`;
  $("sim-info").textContent = text;
  scheduleList();
}

/** @param {string} id */
function toggleSource(id) {
  const p = app.circuit.parts.find((q) => q.id === id);
  if (!p || !app.sim) return;
  if (p.type === "switch") {
    p.on = !p.on;
    if (!p.on) delete p.on;
    app.sim.setSource(id, !!p.on);
    save();
  } else {
    app.sim.setSource(id, app.sim.sourceValue(id) ? 0 : 1);
  }
  settle();
  renderInspector();
  status(`${partName(p)} is ${app.sim.sourceValue(id) ? "on" : "off"}.`);
}

/** @param {string} id @param {boolean} down */
function pressButton(id, down) {
  if (!app.sim) return;
  app.sim.setSource(id, down);
  settle();
}

function tickClocks() {
  const sim = app.sim;
  if (!sim) return;
  const clocks = app.circuit.parts.filter((p) => p.type === "clock");
  if (!clocks.length) return;
  for (const c of clocks) sim.setSource(c.id, sim.sourceValue(c.id) ? 0 : 1);
  settle();
}

function setClock(/** @type {boolean} */ run) {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null;
  const btn = $("btn-clock");
  btn.setAttribute("aria-pressed", String(run));
  /** @type {HTMLElement} */ (btn.querySelector(".label") ?? btn).textContent = run ? "Stop clock" : "Run clock";
  if (run) {
    const hz = Number(/** @type {HTMLSelectElement} */ ($("clock-speed")).value) || 1;
    clockTimer = setInterval(tickClocks, 500 / hz);
    if (!app.circuit.parts.some((p) => p.type === "clock")) status("The clock is running. Add a Clock part to use it.");
  }
}

function setStepMode(/** @type {boolean} */ on) {
  stepMode = on;
  $("btn-step-mode").setAttribute("aria-pressed", String(on));
  /** @type {HTMLButtonElement} */ ($("btn-step")).disabled = !on;
  if (on) {
    setClock(false);
    status("Step mode: changes now move one gate per step. Press Step (or S on the canvas) to advance.");
  } else {
    status("Running: changes settle at once.");
  }
  settle();
}

function step() {
  const sim = app.sim;
  if (!sim || !stepMode) return;
  if (!sim.pending) {
    status("Nothing to update: the circuit is at rest. Flip an input, then step.");
    return;
  }
  const changed = sim.tick();
  updateBusy();
  canvas.updateValues();
  updateSimInfo();
  status(`Time ${sim.time}: ${changed.length} signal${changed.length === 1 ? "" : "s"} changed.`);
}

// ----------------------------------------------------------------- editing

/** After an edit: save, redraw, and rebuild the simulation if wiring changed. @param {boolean} structural */
function edited(structural) {
  const ids = new Set([...app.circuit.parts.map((p) => p.id), ...app.circuit.wires.map((w) => w.id)]);
  app.selection = new Set([...app.selection].filter((s) => ids.has(s)));
  if (structural) rebuild();
  canvas.render();
  save();
  renderInspector();
  renderUndo();
  $("empty-note").hidden = app.circuit.parts.length > 0;
  if (structural) scheduleTable();
}

/** Make an undoable change. @param {() => void} fn @param {boolean} [structural] */
function change(fn, structural = true) {
  const before = app.snapshot();
  fn();
  app.pushHistory(before);
  edited(structural);
}

function save() {
  store(KEY.current, app.circuit);
}

function saveLib() {
  store(KEY.chips, app.lib);
}

function renderUndo() {
  /** @type {HTMLButtonElement} */ ($("btn-undo")).disabled = !undoStack.length;
  /** @type {HTMLButtonElement} */ ($("btn-redo")).disabled = !redoStack.length;
  /** @type {HTMLButtonElement} */ ($("btn-delete")).disabled = !app.selection.size;
}

function undo() {
  const snap = undoStack.pop();
  if (!snap) return;
  redoStack.push(app.snapshot());
  app.circuit = JSON.parse(snap);
  edited(true);
  status("Undone.");
}

function redo() {
  const snap = redoStack.pop();
  if (!snap) return;
  undoStack.push(app.snapshot());
  app.circuit = JSON.parse(snap);
  edited(true);
  status("Redone.");
}

/** A default label for a new input or output. @param {string} type */
function defaultLabel(type) {
  const used = new Set(app.circuit.parts.map((p) => (p.label ?? "").toLowerCase()));
  /** @param {string[]} list */
  const first = (list) => list.find((l) => !used.has(l.toLowerCase()));
  if (type === "clock") return first(["CLK", "CLK2", "CLK3"]);
  if (SOURCE_LABELS.has(type)) return first("ABCDEFGHIJKLMNOPRSTUVWX".split("")) ?? first(Array.from({ length: 99 }, (_, i) => `IN${i + 1}`));
  if (type === "light") return first(["Y", "Z", "Q", ...Array.from({ length: 99 }, (_, i) => `Y${i + 2}`)]);
  return undefined;
}
const SOURCE_LABELS = new Set(["switch", "button"]);

/**
 * Add a part. Without a position it goes in a free spot near the middle.
 * @param {string} type @param {string} [chip] @param {{ x: number, y: number }} [at]
 */
function addPart(type, chip, at) {
  /** @type {Part} */
  const p = { id: nextId(app.circuit.parts, "p"), type, x: 0, y: 0 };
  if (chip) p.chip = chip;
  const label = defaultLabel(type);
  if (label) p.label = label;
  const lay = layoutOf(p, app.lib);
  const c = at ?? canvas.centre();
  const spot = at ? { x: Math.round((c.x - lay.w / 2) / 20) * 20, y: Math.round((c.y - lay.h / 2) / 20) * 20 } : canvas.freeSpot(p, c.x - lay.w / 2, c.y - lay.h / 2);
  p.x = spot.x;
  p.y = spot.y;
  change(() => app.circuit.parts.push(p));
  app.selection = new Set([p.id]);
  canvas.updateSelection();
  renderInspector();
  canvas.focusPart(p.id);
  status(`Added ${partName(p)}.`);
  return p;
}

/** @param {PinInfo} a @param {PinInfo} b */
function connect(a, b) {
  if (a.dir === b.dir) {
    status(a.dir === "out" ? "Both of those are outputs. Connect an output to an input." : "Both of those are inputs. Connect an output to an input.");
    canvas.updateValues();
    return;
  }
  const from = a.dir === "out" ? a : b;
  const to = a.dir === "out" ? b : a;
  const exists = app.circuit.wires.find((w) => w.to.part === to.part && w.to.pin === to.pin);
  if (exists && exists.from.part === from.part && exists.from.pin === from.pin) {
    status("Those pins are already connected.");
    canvas.updateValues();
    return;
  }
  change(() => {
    app.circuit.wires = app.circuit.wires.filter((w) => w !== exists);
    app.circuit.wires.push({ id: nextId(app.circuit.wires, "w"), from: { part: from.part, pin: from.pin }, to: { part: to.part, pin: to.pin } });
  });
  const fp = app.circuit.parts.find((p) => p.id === from.part);
  const tp = app.circuit.parts.find((p) => p.id === to.part);
  status(`Connected ${fp ? partName(fp) : ""} to ${tp ? partName(tp) : ""}${exists ? " (replacing the old wire)" : ""}.`);
}

/** @param {PinInfo} pin */
function removePinWires(pin) {
  const hit = (/** @type {import("../core/parts.js").Wire} */ w) =>
    pin.dir === "in" ? w.to.part === pin.part && w.to.pin === pin.pin : w.from.part === pin.part && w.from.pin === pin.pin;
  const n = app.circuit.wires.filter(hit).length;
  if (!n) return status("No wires on that pin.");
  change(() => (app.circuit.wires = app.circuit.wires.filter((w) => !hit(w))));
  status(`Removed ${n} wire${n === 1 ? "" : "s"}.`);
}

function deleteSelection() {
  if (!app.selection.size) return;
  const sel = app.selection;
  const nParts = app.circuit.parts.filter((p) => sel.has(p.id)).length;
  const nWires = app.circuit.wires.filter((w) => sel.has(w.id)).length;
  change(() => {
    app.circuit.parts = app.circuit.parts.filter((p) => !sel.has(p.id));
    app.circuit.wires = app.circuit.wires.filter((w) => !sel.has(w.id) && !sel.has(w.from.part) && !sel.has(w.to.part));
  });
  app.selection = new Set();
  canvas.updateSelection();
  renderInspector();
  const words = [nParts && `${nParts} part${nParts === 1 ? "" : "s"}`, nWires && `${nWires} wire${nWires === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
  status(`Deleted ${words}. Undo brings ${nParts + nWires === 1 ? "it" : "them"} back.`);
  canvas.svg.focus({ preventScroll: true });
}

/** Replace the whole circuit (undoable). @param {Circuit} c @param {string} msg */
function replaceCircuit(c, msg) {
  change(() => (app.circuit = c));
  app.selection = new Set();
  app.pending = null;
  requestAnimationFrame(() => canvas.fit());
  status(msg);
}

// ----------------------------------------------------------------- palette

const PALETTE_IO = ["switch", "button", "clock", "light", "seg"];

/** @param {Part} p */
function partIcon(p) {
  const lay = layoutOf(p, app.lib);
  const s = svg("svg", { viewBox: `-4 -4 ${lay.w + 8} ${lay.h + 8}`, class: "part-icon", "aria-hidden": "true", focusable: "false" });
  s.append(drawPart(p, lay, app.lib));
  return s;
}

/** A small "remove" cross, drawn like the toolbar icons. */
function crossIcon() {
  const s = svg("svg", { class: "icon", viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false" });
  s.append(svg("path", { d: "M6 6l12 12M18 6L6 18" }));
  return s;
}

/** The datasheet's grouped header row over a function table. @param {number} ins @param {number} outs */
function groupRow(ins, outs) {
  return h("tr", { class: "group" }, [
    h("th", { scope: "colgroup", colspan: String(ins) }, ["Inputs"]),
    h("th", { scope: "colgroup", colspan: String(outs), class: "out first" }, ["Outputs"]),
  ]);
}

function renderPalette() {
  /** @param {HTMLElement} list @param {string[]} types */
  const fill = (list, types) => {
    list.replaceChildren(
      ...types.map((type) => {
        const btn = h("button", { type: "button", class: "part-btn", "data-type": type, "aria-describedby": "palette-help" }, [
          partIcon({ id: "icon", type, x: 0, y: 0 }),
          h("span", { class: "part-btn-text" }, [h("span", { class: "part-btn-name" }, [PARTS[type].name]), h("span", { class: "part-btn-help" }, [PARTS[type].help])]),
        ]);
        btn.setAttribute("aria-label", `Add ${PARTS[type].name}: ${PARTS[type].help}`);
        return h("li", {}, [btn]);
      }),
    );
  };
  fill($("palette-io"), PALETTE_IO);
  fill($("palette-gates"), GATE_TYPES);
  renderChips();
}

function renderChips() {
  const list = $("palette-chips");
  const chips = Object.values(app.lib).sort((a, b) => a.name.localeCompare(b.name));
  $("no-chips").hidden = chips.length > 0;
  list.replaceChildren(
    ...chips.map((c) => {
      const btn = h("button", { type: "button", class: "part-btn", "data-type": "chip", "data-chip": c.id }, [
        partIcon({ id: "icon", type: "chip", chip: c.id, x: 0, y: 0 }),
        h("span", { class: "part-btn-text" }, [
          h("span", { class: "part-btn-name" }, [c.name]),
          h("span", { class: "part-btn-help" }, [`In: ${c.inputs.join(", ")}. Out: ${c.outputs.join(", ")}.`]),
        ]),
      ]);
      btn.setAttribute("aria-label", `Add chip ${c.name}. Inputs ${c.inputs.join(", ")}; outputs ${c.outputs.join(", ")}.`);
      const del = h("button", { type: "button", class: "chip-del", "data-del-chip": c.id, "aria-label": `Remove chip ${c.name}`, title: "Remove chip" }, [crossIcon()]);
      return h("li", { class: "chip-item" }, [btn, del]);
    }),
  );
}

/** Drag from the palette, or click / Enter to add in the middle. */
function setupPalette() {
  const ghost = $("drag-ghost");
  /** @type {{ btn: HTMLElement, id: number, x: number, y: number, dragging: boolean } | null} */
  let pd = null;
  const palette = /** @type {HTMLElement} */ (document.querySelector(".palette"));
  palette.addEventListener("click", (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    const del = target.closest("[data-del-chip]");
    if (del) return removeChip(/** @type {string} */ (del.getAttribute("data-del-chip")));
    const btn = target.closest(".part-btn");
    if (!btn) return;
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    addPart(/** @type {string} */ (btn.getAttribute("data-type")), btn.getAttribute("data-chip") ?? undefined);
  });
  let suppressClick = false;
  palette.addEventListener("pointerdown", (e) => {
    const btn = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest(".part-btn"));
    if (!btn || e.button !== 0) return;
    pd = { btn, id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
  });
  window.addEventListener("pointermove", (e) => {
    if (!pd || e.pointerId !== pd.id) return;
    if (!pd.dragging && Math.hypot(e.clientX - pd.x, e.clientY - pd.y) > 8) {
      pd.dragging = true;
      ghost.replaceChildren(/** @type {Node} */ (pd.btn.querySelector(".part-icon")?.cloneNode(true)));
      ghost.classList.add("show");
      pd.btn.releasePointerCapture?.(e.pointerId);
    }
    if (pd.dragging) {
      ghost.style.transform = `translate(${e.clientX - 30}px, ${e.clientY - 20}px)`;
      e.preventDefault();
    }
  });
  const end = (/** @type {PointerEvent} */ e) => {
    if (!pd || e.pointerId !== pd.id) return;
    const d = pd;
    pd = null;
    ghost.classList.remove("show");
    if (!d.dragging) return;
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    if (e.type === "pointercancel") return;
    const r = canvas.svg.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      status("Drop parts on the canvas to place them.");
      return;
    }
    addPart(/** @type {string} */ (d.btn.getAttribute("data-type")), d.btn.getAttribute("data-chip") ?? undefined, canvas.toWorld(e.clientX, e.clientY));
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}

/** @param {string} id */
function removeChip(id) {
  const c = app.lib[id];
  if (!c) return;
  if (chipInUse(id, app.lib, app.circuit)) {
    status(`"${c.name}" is in use on the canvas or inside another chip, so it can't be removed.`);
    return;
  }
  const saves = load(KEY.saves, {});
  if (Object.values(saves).some((s) => JSON.stringify(/** @type {any} */ (s).circuit).includes(`"chip":"${id}"`))) {
    status(`"${c.name}" is used by a saved circuit, so it can't be removed.`);
    return;
  }
  delete app.lib[id];
  saveLib();
  renderChips();
  status(`Removed the chip "${c.name}".`);
}

// --------------------------------------------------------------- inspector

function renderInspector() {
  renderUndo();
  const ids = [...app.selection];
  const parts = app.circuit.parts.filter((p) => app.selection.has(p.id));
  const body = $("inspector-body");
  const empty = $("inspector-empty");
  if (!ids.length) {
    body.hidden = true;
    empty.hidden = false;
    empty.textContent = "Nothing selected.";
    return;
  }
  empty.hidden = true;
  body.hidden = false;
  const label = /** @type {HTMLInputElement} */ ($("part-label"));
  const toggle = /** @type {HTMLButtonElement} */ ($("btn-toggle"));
  if (parts.length === 1 && ids.length === 1) {
    const p = parts[0];
    $("inspector-type").textContent = `${typeName(p, app.lib)}${p.type === "chip" ? " (chip)" : ""}`;
    $("label-field").hidden = false;
    if (document.activeElement !== label) label.value = p.label ?? "";
    const canToggle = p.type === "switch" || p.type === "clock";
    toggle.hidden = !canToggle;
    if (canToggle) toggle.textContent = app.sim?.sourceValue(p.id) ? "Turn off" : "Turn on";
  } else {
    const wires = ids.length - parts.length;
    $("inspector-type").textContent = [parts.length && `${parts.length} part${parts.length === 1 ? "" : "s"}`, wires && `${wires} wire${wires === 1 ? "" : "s"}`].filter(Boolean).join(", ");
    $("label-field").hidden = true;
    toggle.hidden = true;
  }
}

function setupInspector() {
  const label = /** @type {HTMLInputElement} */ ($("part-label"));
  label.addEventListener("change", () => {
    const p = app.circuit.parts.find((q) => app.selection.has(q.id));
    if (!p || app.selection.size !== 1) return;
    const v = label.value.trim().slice(0, 24);
    if ((p.label ?? "") === v) return;
    change(() => {
      if (v) p.label = v;
      else delete p.label;
    });
    status(`Renamed to ${partName(p)}.`);
  });
  label.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      label.dispatchEvent(new Event("change"));
      const p = [...app.selection][0];
      if (p) canvas.focusPart(p);
    }
  });
  $("btn-toggle").addEventListener("click", () => {
    const p = [...app.selection][0];
    if (p) toggleSource(p);
  });
  $("btn-delete-2").addEventListener("click", deleteSelection);
}

// -------------------------------------------------------------------- tabs

function setupTabs() {
  const tabs = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[role="tab"]')]);
  /** @param {HTMLElement} tab */
  const select = (tab) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      $(/** @type {string} */ (t.getAttribute("aria-controls"))).hidden = !on;
    }
    if (tab.id === "tab-table") renderTable();
    if (tab.id === "tab-list") renderList();
  };
  for (const t of tabs) {
    t.addEventListener("click", () => select(t));
    t.addEventListener("keydown", (e) => {
      const i = tabs.indexOf(t);
      const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : null;
      if (n === null) return;
      e.preventDefault();
      const next = tabs[(n + tabs.length) % tabs.length];
      next.focus();
      select(next);
    });
  }
}

// ------------------------------------------------------------- truth table

let tableTimer = 0;
function scheduleTable() {
  clearTimeout(tableTimer);
  tableTimer = window.setTimeout(() => {
    if (!$("panel-table").hidden) renderTable();
  }, 150);
}

function renderTable() {
  const out = $("table-body");
  let table;
  try {
    table = truthTable(app.circuit, app.lib);
  } catch (err) {
    out.replaceChildren(h("p", { class: "hint" }, [err instanceof Error ? err.message : String(err)]));
    return;
  }
  /** @type {(Node | string)[]} */
  const nodes = [];
  if (!table.inputs.length || !table.outputs.length) {
    out.replaceChildren(h("p", { class: "hint" }, ["Add at least one switch and one light. Their labels become the column names."]));
    return;
  }
  if (table.tooMany) {
    out.replaceChildren(h("p", { class: "hint" }, [`This circuit has ${table.inputs.length} inputs. Truth tables are shown for up to ${MAX_TABLE_INPUTS}.`]));
    return;
  }
  const exprs = expressions(table);
  nodes.push(h("h2", {}, ["Expressions"]));
  nodes.push(
    h(
      "ul",
      { class: "exprs" },
      exprs.map((e) => h("li", {}, [h("strong", {}, [e.output]), " = ", h("code", {}, [e.expr])])),
    ),
  );
  nodes.push(h("p", { class: "hint" }, ["· means AND, + means OR, ¬ means NOT."]));
  if (table.feedback) nodes.push(h("p", { class: "note" }, ["This circuit has feedback, so it can remember. The table shows what it does straight after power-on; afterwards its outputs may also depend on earlier inputs."]));
  if (table.unstable) nodes.push(h("p", { class: "note" }, [`${table.unstable} row${table.unstable === 1 ? "" : "s"} never settle (shown as ?).`]));
  const thead = h("thead", {}, [
    groupRow(table.inputs.length, table.outputs.length),
    h("tr", {}, [
      ...table.inputs.map((n) => h("th", { scope: "col" }, [n])),
      ...table.outputs.map((n, i) => h("th", { scope: "col", class: i === 0 ? "out first" : "out" }, [n])),
    ]),
  ]);
  const tbody = h(
    "tbody",
    {},
    table.rows.map((r) =>
      h("tr", {}, [
        ...r.inputs.map((v) => h("td", {}, [String(v)])),
        ...r.outputs.map((v, i) => h("td", { class: `${i === 0 ? "out first" : "out"}${v === 1 ? " one" : ""}` }, [v === null ? "?" : String(v)])),
      ]),
    ),
  );
  nodes.push(h("h2", {}, ["Truth table"]));
  const t = h("table", { class: "tt" }, [h("caption", { class: "visually-hidden" }, ["Truth table: inputs, then outputs"]), thead, tbody]);
  nodes.push(h("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": "Truth table" }, [t]));
  out.replaceChildren(...nodes);
}

// ------------------------------------------------------------ circuit list

let listQueued = false;
function scheduleList() {
  if (listQueued || $("panel-list").hidden) return;
  listQueued = true;
  requestAnimationFrame(() => {
    listQueued = false;
    renderList();
  });
}

function renderList() {
  const list = $("circuit-list");
  const sim = app.sim;
  const byId = new Map(app.circuit.parts.map((p) => [p.id, p]));
  /** @param {string} part @param {string} pin */
  const val = (part, pin) => (sim?.pinValue(part, pin) ? "on" : "off");
  if (!app.circuit.parts.length) {
    list.replaceChildren(h("li", {}, ["The canvas is empty."]));
    return;
  }
  list.replaceChildren(
    ...app.circuit.parts.map((p) => {
      const lay = layoutOf(p, app.lib);
      const lines = [];
      for (const q of lay.inputs) {
        const w = app.circuit.wires.find((x) => x.to.part === p.id && x.to.pin === q.name);
        const src = w && byId.get(w.from.part);
        const pinName = lay.inputs.length > 1 ? `input ${p.type === "seg" ? 1 << Number(q.name.slice(1)) : q.name}` : "input";
        lines.push(`${pinName} ${val(p.id, q.name)}, ${src ? `from ${partName(src)}${src.type === "chip" ? ` ${w.from.pin}` : ""}` : "not connected"}`);
      }
      for (const q of lay.outputs) {
        const dests = app.circuit.wires.filter((x) => x.from.part === p.id && x.from.pin === q.name).map((x) => byId.get(x.to.part)).filter(Boolean);
        const pinName = lay.outputs.length > 1 ? `output ${q.name}` : "output";
        lines.push(`${pinName} ${val(p.id, q.name)}${dests.length ? `, to ${dests.map((d) => partName(/** @type {Part} */ (d))).join(", ")}` : ", not connected"}`);
      }
      const btn = h("button", { type: "button", class: "link", "data-focus": p.id }, [partName(p)]);
      return h("li", {}, [btn, h("span", {}, [": " + lines.join("; ") + "."])]);
    }),
  );
}

// ----------------------------------------------------------------- lessons

function renderLessonList() {
  const list = $("lesson-list");
  list.replaceChildren(
    ...LESSONS.map((l) => {
      const isDone = done.has(l.id);
      // "5. Exactly one": the number goes in a small boxed tag, like an experiment number.
      const m = l.title.match(/^(\d+)\.\s+(.*)$/);
      const btn = h("button", { type: "button", class: "lesson-btn", "data-lesson": l.id }, [
        ...(m ? [h("span", { class: "exp-no" }, [m[1].padStart(2, "0")])] : []),
        h("span", { class: "lesson-name" }, [m ? m[2] : l.title]),
        h("span", { class: `badge${isDone ? " done" : ""}` }, [isDone ? "✓ Done" : ""]),
      ]);
      if (l.id === lessonId) btn.setAttribute("aria-current", "true");
      return h("li", {}, [btn]);
    }),
  );
}

/** @param {string | null} id */
function showLesson(id) {
  lessonId = id;
  store(KEY.lesson, id);
  hintsShown = 0;
  renderLessonList();
  const lesson = id ? lessonById(id) : undefined;
  const art = $("lesson");
  art.hidden = !lesson;
  if (!lesson) return;
  $("lesson-title").textContent = lesson.title;
  $("lesson-text").replaceChildren(...lesson.text.map((t) => h("p", {}, [t])));
  $("lesson-allowed").textContent = `Inputs: ${lesson.inputs.join(", ")}. Outputs: ${lesson.outputs.join(", ")}.${lesson.allowed ? ` Gates allowed: ${lesson.allowed.map((k) => PARTS[k].name).join(", ")}.` : ""}`;
  $("lesson-hints").replaceChildren();
  $("lesson-result").replaceChildren();
  /** @type {HTMLButtonElement} */ ($("btn-lesson-hint")).disabled = false;
  const body = $("lesson-target-body");
  if (lesson.sequence) {
    body.replaceChildren(
      h("p", { class: "hint" }, ["Set the inputs in this order; after each step the outputs should match."]),
      h(
        "ol",
        { class: "steps" },
        lesson.sequence.map((s) =>
          h("li", {}, [
            Object.entries(s.set).map(([k, v]) => `${k}=${v}`).join(", "),
            s.expect ? ` → ${Object.entries(s.expect).map(([k, v]) => `${k}=${v}`).join(", ")}` : " (start)",
            s.note ? ` (${s.note})` : "",
          ]),
        ),
      ),
    );
  } else {
    const rows = lessonRows(lesson);
    const t = h("table", { class: "tt" }, [
      h("thead", {}, [groupRow(lesson.inputs.length, lesson.outputs.length), h("tr", {}, [...lesson.inputs.map((n) => h("th", { scope: "col" }, [n])), ...lesson.outputs.map((n, i) => h("th", { scope: "col", class: i === 0 ? "out first" : "out" }, [n]))])]),
      h(
        "tbody",
        {},
        rows.map((r) =>
          h("tr", {}, [
            ...lesson.inputs.map((n) => h("td", {}, [String(r.inputs[n])])),
            ...lesson.outputs.map((n, i) => h("td", { class: `${i === 0 ? "out first" : "out"}${r.expected[n] ? " one" : ""}` }, [String(r.expected[n])])),
          ]),
        ),
      ),
    ]);
    body.replaceChildren(h("div", { class: "table-wrap", tabindex: "0", role: "region", "aria-label": "Target truth table" }, [t]));
  }
  /** @type {HTMLDetailsElement} */ ($("lesson-target")).open = !lesson.sequence && lesson.inputs.length <= 3;
}

function setupLessons() {
  $("lesson-list").addEventListener("click", (e) => {
    const btn = /** @type {HTMLElement} */ (e.target).closest("[data-lesson]");
    if (!btn) return;
    showLesson(btn.getAttribute("data-lesson"));
    $("lesson-title").setAttribute("tabindex", "-1");
    $("lesson-title").focus();
  });
  $("btn-lesson-start").addEventListener("click", () => {
    const lesson = lessonId ? lessonById(lessonId) : undefined;
    if (!lesson) return;
    replaceCircuit(lessonStarter(lesson), `Ready for "${lesson.title}". Your previous canvas is one Undo away.`);
  });
  $("btn-lesson-hint").addEventListener("click", () => {
    const lesson = lessonId ? lessonById(lessonId) : undefined;
    if (!lesson) return;
    if (hintsShown < lesson.hints.length) $("lesson-hints").append(h("li", {}, [lesson.hints[hintsShown++]]));
    /** @type {HTMLButtonElement} */ ($("btn-lesson-hint")).disabled = hintsShown >= lesson.hints.length;
  });
  $("btn-lesson-check").addEventListener("click", () => {
    const lesson = lessonId ? lessonById(lessonId) : undefined;
    if (!lesson) return;
    const res = checkLesson(lesson, app.circuit, app.lib);
    const out = $("lesson-result");
    /** @type {(Node | string)[]} */
    const nodes = [h("p", { class: res.ok ? "ok" : "bad" }, [res.ok ? "✓ " : "✗ ", res.summary])];
    if (res.problems.length) nodes.push(h("ul", {}, res.problems.map((p) => h("li", {}, [p]))));
    if (res.failures.length) {
      const fmt = (/** @type {Record<string, number>} */ v) => Object.entries(v).map(([k, x]) => `${k}=${x}`).join(" ");
      nodes.push(h("p", {}, ["Rows that don't match yet:"]));
      nodes.push(
        h(
          "ul",
          { class: "failures" },
          res.failures.slice(0, 6).map((f) => h("li", {}, [`${fmt(f.inputs)}${f.note ? ` (${f.note})` : ""}: expected ${fmt(f.expected)}, got ${fmt(f.got)}`])),
        ),
      );
      if (res.failures.length > 6) nodes.push(h("p", {}, [`…and ${res.failures.length - 6} more.`]));
    }
    out.replaceChildren(...nodes);
    if (res.ok) {
      done.add(lesson.id);
      store(KEY.done, [...done]);
      renderLessonList();
      status(`Challenge complete: ${lesson.title}.`);
    }
  });
}

// ------------------------------------------------------------------- chips

function setupChipDialog() {
  const dlg = /** @type {HTMLDialogElement} */ ($("chip-dialog"));
  const name = /** @type {HTMLInputElement} */ ($("chip-name"));
  $("btn-chip").addEventListener("click", () => {
    const n = app.circuit.parts.filter((p) => app.selection.has(p.id)).length;
    $("chip-scope").textContent = n ? `Making a chip from the ${n} selected part${n === 1 ? "" : "s"}.` : "Nothing is selected, so the chip will contain the whole circuit.";
    $("chip-error").textContent = "";
    name.value = "";
    dlg.showModal();
    name.focus();
  });
  $("btn-chip-cancel").addEventListener("click", () => dlg.close());
  $("chip-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const sel = app.circuit.parts.some((p) => app.selection.has(p.id)) ? app.selection : null;
    try {
      const def = makeChip(app.circuit, sel, name.value, app.lib);
      app.lib[def.id] = def;
      saveLib();
      renderChips();
      dlg.close();
      status(`Saved the chip "${def.name}" with inputs ${def.inputs.join(", ")} and outputs ${def.outputs.join(", ")}. Find it under My chips.`);
    } catch (err) {
      $("chip-error").textContent = err instanceof Error ? err.message : String(err);
    }
  });
}

/**
 * Bring in chips from a file or link. A chip whose id is taken by a different
 * chip gets a new id.
 * @param {ChipLib} chips @param {Circuit} circuit
 */
function mergeChips(chips, circuit) {
  /** @type {Record<string, string>} */
  const rename = {};
  for (const [id, def] of Object.entries(chips)) {
    if (app.lib[id] && JSON.stringify(app.lib[id]) !== JSON.stringify(def)) {
      let n = 2;
      while (app.lib[`${id}-${n}`] || chips[`${id}-${n}`]) n++;
      rename[id] = `${id}-${n}`;
    }
  }
  /** @param {Circuit} c */
  const remap = (c) => {
    for (const p of c.parts) if (p.chip && rename[p.chip]) p.chip = rename[p.chip];
  };
  for (const [id, def] of Object.entries(chips)) {
    const newId = rename[id] ?? id;
    if (app.lib[newId]) continue;
    remap(def.circuit);
    app.lib[newId] = { ...def, id: newId };
  }
  remap(circuit);
  saveLib();
  renderChips();
}

// ------------------------------------------------------------------- files

function setupFiles() {
  const dlg = /** @type {HTMLDialogElement} */ ($("files-dialog"));
  const saveName = /** @type {HTMLInputElement} */ ($("save-name"));
  const fstatus = (/** @type {string} */ m) => ($("files-status").textContent = m);
  const renderSaves = () => {
    const saves = load(KEY.saves, {});
    const names = Object.keys(saves).sort((a, b) => a.localeCompare(b));
    $("saves").replaceChildren(
      ...(names.length
        ? names.map((n) =>
            h("li", {}, [
              h("span", { class: "grow" }, [n]),
              h("button", { type: "button", "data-open": n, "aria-label": `Open ${n}` }, ["Open"]),
              h("button", { type: "button", "data-remove": n, "aria-label": `Delete ${n}` }, ["Delete"]),
            ]),
          )
        : [h("li", { class: "hint" }, ["No saved circuits yet."])]),
    );
  };
  $("btn-files").addEventListener("click", () => {
    renderSaves();
    fstatus("");
    /** @type {HTMLInputElement} */ ($("share-url")).value = "";
    /** @type {HTMLButtonElement} */ ($("btn-copy")).disabled = true;
    dlg.showModal();
  });
  $("btn-save").addEventListener("click", () => {
    const n = saveName.value.trim().slice(0, 40);
    if (!n) {
      fstatus("Type a name first.");
      saveName.focus();
      return;
    }
    const saves = load(KEY.saves, {});
    saves[n] = { circuit: app.circuit, savedAt: new Date().toISOString() };
    store(KEY.saves, saves);
    renderSaves();
    fstatus(`Saved "${n}".`);
  });
  $("saves").addEventListener("click", (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const saves = load(KEY.saves, {});
    const open = t.getAttribute("data-open");
    const remove = t.getAttribute("data-remove");
    if (open && saves[open]) {
      try {
        replaceCircuit(parseCircuit(saves[open].circuit, app.lib), `Opened "${open}".`);
        saveName.value = open;
        dlg.close();
      } catch (err) {
        fstatus(err instanceof Error ? err.message : String(err));
      }
    } else if (remove) {
      delete saves[remove];
      store(KEY.saves, saves);
      renderSaves();
      fstatus(`Deleted "${remove}".`);
    }
  });
  $("btn-export").addEventListener("click", () => {
    const blob = new Blob([toJSON(app.circuit, app.lib)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = h("a", { href: url, download: `${(saveName.value.trim() || "circuit").replace(/[^\w.-]+/g, "-")}.gatehouse.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    fstatus("Exported. Check your downloads.");
  });
  const file = /** @type {HTMLInputElement} */ ($("import-file"));
  file.addEventListener("change", async () => {
    const f = file.files?.[0];
    file.value = "";
    if (!f) return;
    try {
      if (f.size > 5_000_000) throw new Error("That file is too big to be a circuit.");
      const doc = fromJSON(await f.text());
      mergeChips(doc.chips, doc.circuit);
      replaceCircuit(doc.circuit, `Imported ${f.name}.`);
      dlg.close();
    } catch (err) {
      fstatus(err instanceof Error ? err.message : String(err));
    }
  });
  $("btn-share").addEventListener("click", async () => {
    try {
      const hash = await encodeHash(app.circuit, app.lib);
      const url = location.href.split("#")[0] + "#" + hash;
      /** @type {HTMLInputElement} */ ($("share-url")).value = url;
      /** @type {HTMLButtonElement} */ ($("btn-copy")).disabled = false;
      fstatus(`Link ready (${url.length} characters). Anyone who opens it gets a copy of this circuit.`);
    } catch (err) {
      fstatus(err instanceof Error ? err.message : String(err));
    }
  });
  $("btn-copy").addEventListener("click", async () => {
    const input = /** @type {HTMLInputElement} */ ($("share-url"));
    try {
      await navigator.clipboard.writeText(input.value);
      fstatus("Copied.");
    } catch {
      input.select();
      fstatus("Select the link and copy it (Ctrl+C).");
    }
  });
}

async function openFromHash() {
  if (!/(^#|&)c=/.test(location.hash)) return;
  try {
    const doc = await decodeHash(location.hash);
    if (doc) {
      mergeChips(doc.chips, doc.circuit);
      replaceCircuit(doc.circuit, "Opened a shared circuit. Your previous canvas is one Undo away.");
    }
  } catch (err) {
    status(err instanceof Error ? err.message : String(err));
  }
  history.replaceState(null, "", location.pathname + location.search);
}

// -------------------------------------------------------------------- boot

function setupToolbar() {
  $("btn-undo").addEventListener("click", undo);
  $("btn-redo").addEventListener("click", redo);
  $("btn-delete").addEventListener("click", deleteSelection);
  $("btn-zoom-in").addEventListener("click", () => canvas.zoomBy(1.25));
  $("btn-zoom-out").addEventListener("click", () => canvas.zoomBy(0.8));
  $("btn-fit").addEventListener("click", () => canvas.fit());
  $("btn-step-mode").addEventListener("click", () => setStepMode(!stepMode));
  $("btn-step").addEventListener("click", step);
  $("btn-clock").addEventListener("click", () => {
    if (stepMode) setStepMode(false);
    setClock(!clockTimer);
  });
  $("clock-speed").addEventListener("change", () => {
    if (clockTimer) setClock(true);
  });
  $("btn-new").addEventListener("click", () => replaceCircuit({ parts: [], wires: [] }, "New canvas. Undo brings the old one back."));
  $("circuit-list").addEventListener("click", (e) => {
    const id = /** @type {HTMLElement} */ (e.target).getAttribute("data-focus");
    if (id) canvas.focusPart(id);
  });
  document.addEventListener("keydown", (e) => {
    const inField = /** @type {HTMLElement} */ (e.target).closest("input, textarea, select, dialog");
    if (inField) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === "z") {
      e.preventDefault();
      e.shiftKey ? redo() : undo();
    } else if (mod && e.key.toLowerCase() === "y") {
      e.preventDefault();
      redo();
    } else if (mod && e.key.toLowerCase() === "a" && canvas.svg.contains(/** @type {Node} */ (e.target))) {
      e.preventDefault();
      app.selection = new Set(app.circuit.parts.map((p) => p.id));
      canvas.updateSelection();
      renderInspector();
      status(`Selected all ${app.selection.size} parts.`);
    } else if (!mod && e.key.toLowerCase() === "s" && stepMode && canvas.svg.contains(/** @type {Node} */ (e.target))) {
      step();
    }
  });
}

renderPalette();
setupPalette();
setupInspector();
setupTabs();
setupLessons();
setupChipDialog();
setupFiles();
setupToolbar();
renderLessonList();
showLesson(lessonId);
$("version").textContent = `Version ${VERSION}.`;
edited(true);
requestAnimationFrame(() => canvas.fit());
openFromHash();
window.addEventListener("hashchange", openFromHash);

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {
    /* offline support is optional */
  });
}
