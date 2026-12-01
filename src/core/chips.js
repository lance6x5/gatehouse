/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Custom chips: part of a circuit saved as a reusable part. Its labelled
// switches become the chip's input pins and its labelled lights its outputs,
// top to bottom.

import { isSource } from "./parts.js";
import { flatten } from "./sim.js";

/** @typedef {import("./parts.js").Circuit} Circuit */
/** @typedef {import("./parts.js").ChipLib} ChipLib */
/** @typedef {import("./parts.js").ChipDef} ChipDef */
/** @typedef {import("./parts.js").Part} Part */

/** @param {Part} a @param {Part} b */
const byPosition = (a, b) => a.y - b.y || a.x - b.x;

/**
 * @param {Circuit} circuit @param {Set<string> | null} selected part ids, or null for all
 * @param {string} name @param {ChipLib} lib
 * @returns {ChipDef}
 */
export function makeChip(circuit, selected, name, lib) {
  name = name.trim().slice(0, 40);
  if (!name) throw new Error("Give the chip a name.");
  const parts = circuit.parts.filter((p) => !selected || selected.has(p.id));
  const ids = new Set(parts.map((p) => p.id));
  const wires = circuit.wires.filter((w) => ids.has(w.from.part) && ids.has(w.to.part));
  const ins = parts.filter(isSource).sort(byPosition);
  const outs = parts.filter((p) => p.type === "light").sort(byPosition);
  if (!ins.length || !outs.length) throw new Error("A chip needs at least one input (switch) and one output (light) inside it.");
  const labels = [...ins, ...outs].map((p) => p.label ?? "");
  if (labels.some((l) => !l)) throw new Error("Label every switch and light in the chip; the labels become its pin names.");
  if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) throw new Error("Each switch and light needs a different label.");
  const minX = Math.min(...parts.map((p) => p.x));
  const minY = Math.min(...parts.map((p) => p.y));
  /** @type {Circuit} */
  const inner = {
    parts: parts.map((p) => {
      const q = { ...p, x: p.x - minX, y: p.y - minY };
      delete q.on;
      return q;
    }),
    wires: wires.map((w) => ({ id: w.id, from: { ...w.from }, to: { ...w.to } })),
  };
  let id = "chip-" + (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x");
  for (let n = 2; lib[id]; n++) id = id.replace(/-\d+$/, "") + "-" + n;
  /** @type {ChipDef} */
  const def = { id, name, inputs: ins.map((p) => /** @type {string} */ (p.label)), outputs: outs.map((p) => /** @type {string} */ (p.label)), circuit: inner };
  flatten({ parts: [{ id: "t", type: "chip", x: 0, y: 0, chip: id }], wires: [] }, { ...lib, [id]: def }); // throws if broken
  return def;
}

/**
 * Chips that use the given chip (directly or not), and whether a circuit does.
 * @param {string} id @param {ChipLib} lib @param {Circuit} circuit
 */
export function chipInUse(id, lib, circuit) {
  /** @param {Circuit} c @param {Set<string>} seen @returns {boolean} */
  const uses = (c, seen) =>
    c.parts.some((p) => p.type === "chip" && p.chip && (p.chip === id || (!seen.has(p.chip) && lib[p.chip] && (seen.add(p.chip), uses(lib[p.chip].circuit, seen)))));
  return uses(circuit, new Set()) || Object.values(lib).some((c) => c.id !== id && uses(c.circuit, new Set()));
}
