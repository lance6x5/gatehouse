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
 * The drawing of a part. Values change later via classes (see canvas.js).
 * @param {Part} p @param {{ w: number, h: number, inputs: { name: string, x: number, y: number }[], outputs: { name: string, x: number, y: number }[] }} lay
 * @param {ChipLib} lib
 */
export function drawPart(p, lay, lib) {
  const g = svg("g", { class: `symbol symbol-${p.type}` });
  const { w, h } = lay;
  g.append(svg("rect", { class: "hitbox", x: 0, y: 0, width: w, height: h, rx: 6 }));
  g.append(svg("rect", { class: "select-ring", x: -6, y: -6, width: w + 12, height: h + 12, rx: 10 }));
  const stub = (/** @type {number} */ x1, /** @type {number} */ y, /** @type {number} */ x2, /** @type {string} */ pin) =>
    g.append(svg("line", { class: "stub", "data-pin": pin, x1, y1: y, x2, y2: y }));

  const gate = GATES[p.type];
  if (gate) {
    const [body, inEnd, outStart, bubble, extra] = gate;
    for (const q of lay.inputs) stub(0, q.y, inEnd + 6, q.name);
    stub(outStart, 40, 80, "y");
    if (extra) g.append(svg("path", { class: "body-line", d: extra }));
    g.append(svg("path", { class: "body", d: body }));
    if (bubble) g.append(svg("circle", { class: "body", cx: outStart - 4, cy: 40, r: 4 }));
    g.append(svg("text", { class: "type-text", x: p.type.startsWith("x") ? 42 : 36, y: 44 }, [typeName(p, lib)]));
    return g;
  }
  switch (p.type) {
    case "not":
    case "buf": {
      const tip = p.type === "not" ? 62 : 68;
      stub(0, 20, 16, "a");
      stub(p.type === "not" ? 70 : 68, 20, 80, "y");
      g.append(svg("path", { class: "body", d: `M14 4 L${tip} 20 L14 36 Z` }));
      if (p.type === "not") g.append(svg("circle", { class: "body", cx: 66, cy: 20, r: 4 }));
      g.append(svg("text", { class: "type-text small", x: 30, y: 23 }, [p.type === "not" ? "NOT" : "BUF"]));
      return g;
    }
    case "switch":
      stub(50, 20, 60, "y");
      g.append(svg("rect", { class: "body", x: 4, y: 6, width: 46, height: 28, rx: 14 }));
      g.append(svg("circle", { class: "knob", cx: 18, cy: 20, r: 9 }));
      g.append(svg("text", { class: "value-text", x: 38, y: 24 }, ["0"]));
      break;
    case "button":
      stub(50, 20, 60, "y");
      g.append(svg("rect", { class: "body", x: 4, y: 4, width: 46, height: 32, rx: 6 }));
      g.append(svg("circle", { class: "knob", cx: 27, cy: 20, r: 10 }));
      g.append(svg("text", { class: "value-text", x: 27, y: 24 }, ["0"]));
      break;
    case "clock":
      stub(50, 20, 60, "y");
      g.append(svg("rect", { class: "body", x: 4, y: 4, width: 46, height: 32, rx: 6 }));
      g.append(svg("path", { class: "body-line", d: "M10 26 H18 V14 H27 V26 H36 V14 H44" }));
      break;
    case "light":
      stub(0, 20, 22, "a");
      g.append(svg("circle", { class: "lamp", cx: 36, cy: 20, r: 14 }));
      g.append(svg("path", { class: "rays", d: "M36 0 V3 M36 37 V40 M54 20 H57 M49 7 L51 5 M49 33 L51 35" }));
      g.append(svg("text", { class: "value-text lamp-text", x: 36, y: 24 }, ["0"]));
      break;
    case "seg": {
      for (const q of lay.inputs) stub(0, q.y, 12, q.name);
      g.append(svg("rect", { class: "body", x: 12, y: 6, width: 84, height: 148, rx: 8 }));
      for (const [s, [x1, y1, x2, y2]] of Object.entries(SEGMENTS)) g.append(svg("line", { class: "seg", "data-seg": s, x1, y1, x2, y2 }));
      lay.inputs.forEach((q, i) => g.append(svg("text", { class: "pin-text", x: 20, y: q.y + 4 }, [String(1 << i)])));
      break;
    }
    case "chip": {
      for (const q of lay.inputs) stub(0, q.y, 10, q.name);
      for (const q of lay.outputs) stub(110, q.y, 120, q.name);
      g.append(svg("rect", { class: "body", x: 10, y: 2, width: 100, height: h - 4, rx: 6 }));
      g.append(svg("text", { class: "chip-name", x: 60, y: h / 2 + 4 }, [typeName(p, lib)]));
      for (const q of lay.inputs) g.append(svg("text", { class: "pin-text", x: 14, y: q.y + 4 }, [q.name]));
      for (const q of lay.outputs) g.append(svg("text", { class: "pin-text end", x: 106, y: q.y + 4 }, [q.name]));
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
