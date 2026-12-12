/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// SVG drawings of each part, in its own coordinates (0,0 top-left).

import { typeName } from "../core/parts.js";

/** @typedef {import("../core/parts.js").Part} Part */
/** @typedef {import("../core/parts.js").ChipLib} ChipLib */

export const NS = "http://www.w3.org/2000/svg";

/**
 * @param {string} tag @param {Record<string, string | number>} [attrs] @param {(Element | string)[]} [children]
 * @returns {SVGElement}
 */
export function svg(tag, attrs = {}, children = []) {
  const el = /** @type {SVGElement} */ (document.createElementNS(NS, tag));
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  for (const c of children) el.append(c);
  return el;
}

const AND = "M12 10 H40 A30 30 0 0 1 40 70 H12 Z";
const NAND = "M12 10 H36 A30 30 0 0 1 36 70 H12 Z";
const OR = "M10 10 Q30 40 10 70 Q48 70 70 40 Q48 10 10 10 Z";
const NOR = "M10 10 Q30 40 10 70 Q46 70 66 40 Q46 10 10 10 Z";
const XOR = "M18 10 Q38 40 18 70 Q52 70 72 40 Q52 10 18 10 Z";
const XNOR = "M18 10 Q38 40 18 70 Q50 70 66 40 Q50 10 18 10 Z";
const XBACK = "M9 10 Q29 40 9 70";

/** Gate bodies: [path, input stub end x, output stub start x, bubble?, extra path]. */
const GATES = /** @type {Record<string, [string, number, number, boolean, string?]>} */ ({
  and: [AND, 12, 70, false],
  nand: [NAND, 12, 74, true],
  or: [OR, 20, 70, false],
  nor: [NOR, 20, 74, true],
  xor: [XOR, 24, 72, false, XBACK],
  xnor: [XNOR, 24, 74, true, XBACK],
});

/** Segments (a to g) lit for each hex digit. */
const DIGITS = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg", "abcefg", "cdefg", "adef", "bcdeg", "adefg", "aefg"];
const SEGMENTS = /** @type {Record<string, [number, number, number, number]>} */ ({
  a: [40, 26, 76, 26],
  b: [80, 32, 80, 74],
  c: [80, 86, 80, 128],
  d: [40, 134, 76, 134],
  e: [36, 86, 36, 128],
  f: [36, 32, 36, 74],
  g: [40, 80, 76, 80],
});

/**
 * The drawing of a part: a chip package with pin legs and a silkscreened
 * symbol, or a bench component (slide switch, tactile button, crystal can,
 * LED, 7-segment module). Values change later via classes (see canvas.js).
 * @param {Part} p @param {{ w: number, h: number, inputs: { name: string, x: number, y: number }[], outputs: { name: string, x: number, y: number }[] }} lay
 * @param {ChipLib} lib
 */
export function drawPart(p, lay, lib) {
  const g = svg("g", { class: `symbol symbol-${p.type}` });
  const { w, h } = lay;
  g.append(svg("rect", { class: "hitbox", x: 0, y: 0, width: w, height: h, rx: 6 }));
  g.append(svg("rect", { class: "select-ring", x: -6, y: -6, width: w + 12, height: h + 12, rx: 10 }));
  /** A pin leg from the pin to the package. */
  const stub = (/** @type {number} */ x1, /** @type {number} */ y, /** @type {number} */ x2, /** @type {string} */ pin, out = false) =>
    g.append(svg("line", { class: out ? "stub out-leg" : "stub", "data-pin": pin, x1, y1: y, x2, y2: y }));
  /** A DIP package body with its pin-1 notch. */
  const chipBody = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ bw, /** @type {number} */ bh) => {
    g.append(svg("rect", { class: "body", x, y, width: bw, height: bh, rx: 3 }));
    g.append(svg("path", { class: "notch", d: `M${x + bw / 2 - 5} ${y} a5 5 0 0 0 10 0 Z` }));
  };
  /** The gate's logic symbol, printed small on the package. */
  const silkSymbol = (/** @type {string[]} */ paths, /** @type {[number, number, number][]} */ bubbles, /** @type {string} */ transform) => {
    const s = svg("g", { transform });
    for (const d of paths) s.append(svg("path", { class: "silk-line", d }));
    for (const [cx, cy, r] of bubbles) s.append(svg("circle", { class: "silk-line", cx, cy, r }));
    g.append(s);
  };

  const gate = GATES[p.type];
  if (gate) {
    const [body, inEnd, outStart, bubble, extra] = gate;
    for (const q of lay.inputs) stub(0, q.y, 16, q.name);
    stub(64, 40, 80, "y", true);
    chipBody(16, 4, 48, 72);
    g.append(svg("circle", { class: "silk-dot", cx: 22, cy: 11, r: 1.8 }));
    // The symbol is printed at 0.44 scale; short silkscreen lines join it to the legs.
    const sx = (/** @type {number} */ x) => (22.5 + 0.44 * x).toFixed(1);
    silkSymbol(extra ? [body, extra] : [body], bubble ? [[outStart - 4, 40, 4]] : [], "translate(22.5 12) scale(.44)");
    g.append(svg("path", { class: "silk-line", d: `M20 20.8 H${sx(inEnd)} M20 38.4 H${sx(inEnd)} M${sx(outStart)} 29.6 H60` }));
    g.append(svg("text", { class: "type-text", x: 40, y: 63 }, [typeName(p, lib).toUpperCase()]));
    return g;
  }
  switch (p.type) {
    case "not":
    case "buf": {
      stub(0, 20, 16, "a");
      stub(64, 20, 80, "y", true);
      chipBody(16, 5, 48, 30);
      const tri = "M14 4 L62 20 L14 36 Z";
      silkSymbol([p.type === "not" ? tri : "M14 4 L68 20 L14 36 Z"], p.type === "not" ? [[66, 20, 4]] : [], "translate(17 14.4) scale(.28)");
      g.append(svg("text", { class: "type-text", x: 51.5, y: 23.5 }, [p.type === "not" ? "NOT" : "BUF"]));
      return g;
    }
    case "switch":
      stub(50, 20, 60, "y", true);
      g.append(svg("rect", { class: "body sw-body", x: 4, y: 6, width: 46, height: 28, rx: 3 }));
      g.append(svg("rect", { class: "sw-track", x: 8, y: 11, width: 38, height: 18, rx: 2 }));
      g.append(svg("rect", { class: "knob", x: 10, y: 13, width: 16, height: 14, rx: 2 }));
      g.append(svg("text", { class: "value-text", x: 38, y: 24 }, ["0"]));
      break;
    case "button":
      stub(50, 20, 60, "y", true);
      g.append(svg("rect", { class: "body", x: 6, y: 3, width: 42, height: 34, rx: 3 }));
      for (const [cx, cy] of [[11, 8], [43, 8], [11, 32], [43, 32]]) g.append(svg("circle", { class: "silk-dot", cx, cy, r: 1.6 }));
      g.append(svg("circle", { class: "cap", cx: 27, cy: 20, r: 11 }));
      g.append(svg("text", { class: "value-text", x: 27, y: 23.5 }, ["0"]));
      break;
    case "clock":
      stub(50, 20, 60, "y", true);
      g.append(svg("rect", { class: "can", x: 4, y: 4, width: 46, height: 32, rx: 6 }));
      g.append(svg("rect", { class: "can-inner", x: 7, y: 7, width: 40, height: 26, rx: 4 }));
      g.append(svg("path", { class: "wave", d: "M10 26 H18 V14 H27 V26 H36 V14 H44" }));
      break;
    case "light":
      stub(0, 20, 22, "a");
      g.append(svg("circle", { class: "halo", cx: 36, cy: 20, r: 19 }));
      g.append(svg("path", { class: "rays", d: "M36 -1 V2 M36 38 V41 M57 20 H60 M51 5 L53 3 M51 35 L53 37" }));
      g.append(svg("circle", { class: "lamp-rim", cx: 36, cy: 20, r: 15.5 }));
      g.append(svg("circle", { class: "lamp", cx: 36, cy: 20, r: 12.5 }));
      g.append(svg("text", { class: "value-text lamp-text", x: 36, y: 23.5 }, ["0"]));
      break;
    case "seg": {
      for (const q of lay.inputs) stub(0, q.y, 12, q.name);
      g.append(svg("rect", { class: "body", x: 12, y: 6, width: 84, height: 148, rx: 4 }));
      for (const [s, [x1, y1, x2, y2]] of Object.entries(SEGMENTS)) g.append(svg("line", { class: "seg", "data-seg": s, x1, y1, x2, y2 }));
      lay.inputs.forEach((q, i) => g.append(svg("text", { class: "pin-text", x: 17, y: q.y + 3 }, [String(1 << i)])));
      break;
    }
    case "chip": {
      for (const q of lay.inputs) stub(0, q.y, 10, q.name);
      for (const q of lay.outputs) stub(110, q.y, 120, q.name, true);
      chipBody(10, 2, 100, h - 4);
      g.append(svg("circle", { class: "silk-dot", cx: 17, cy: 9, r: 1.8 }));
      g.append(svg("text", { class: "chip-name", x: 60, y: h / 2 + 4 }, [typeName(p, lib)]));
      for (const q of lay.inputs) g.append(svg("text", { class: "pin-text", x: 15, y: q.y + 3 }, [q.name]));
      for (const q of lay.outputs) g.append(svg("text", { class: "pin-text end", x: 105, y: q.y + 3 }, [q.name]));
      break;
    }
  }
  return g;
}

/** Light the segments of a 7-segment drawing. @param {Element} g @param {number} digit */
export function showDigit(g, digit) {
  const lit = DIGITS[digit & 15];
  for (const seg of g.querySelectorAll("[data-seg]")) seg.classList.toggle("lit", lit.includes(/** @type {string} */ (seg.getAttribute("data-seg"))));
}

/**
 * An orthogonal path from an output pin to an input pin.
 * @param {number} x1 @param {number} y1 @param {number} x2 @param {number} y2
 */
export function wirePath(x1, y1, x2, y2) {
  if (x2 >= x1 + 20) {
    const mid = Math.round((x1 + x2) / 2 / 10) * 10;
    return `M${x1} ${y1} H${mid} V${y2} H${x2}`;
  }
  const ym = y1 === y2 ? y1 + 60 : Math.round((y1 + y2) / 2 / 10) * 10;
  return `M${x1} ${y1} H${x1 + 20} V${ym} H${x2 - 20} V${y2} H${x2}`;
}
