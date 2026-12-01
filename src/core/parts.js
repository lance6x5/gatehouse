/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The parts you can place, their pins and their sizes on the grid.

/** @typedef {{ id: string, type: string, x: number, y: number, label?: string, on?: boolean, chip?: string }} Part */
/** @typedef {{ part: string, pin: string }} PinRef */
/** @typedef {{ id: string, from: PinRef, to: PinRef }} Wire */
/** @typedef {{ parts: Part[], wires: Wire[] }} Circuit */
/** @typedef {{ id: string, name: string, inputs: string[], outputs: string[], circuit: Circuit }} ChipDef */
/** @typedef {Record<string, ChipDef>} ChipLib */
/** @typedef {"source" | "sink" | "gate" | "chip"} PartKind */
/** @typedef {{ name: string, kind: PartKind, inputs: string[], outputs: string[], w: number, h: number, help: string }} PartDef */

export const GRID = 20;

/** @type {Record<string, PartDef>} */
export const PARTS = {
  switch: { name: "Switch", kind: "source", inputs: [], outputs: ["y"], w: 60, h: 40, help: "An input you flip on and off." },
  button: { name: "Button", kind: "source", inputs: [], outputs: ["y"], w: 60, h: 40, help: "On only while you hold it down." },
  clock: { name: "Clock", kind: "source", inputs: [], outputs: ["y"], w: 60, h: 40, help: "Turns itself on and off at a steady pace." },
  light: { name: "Light", kind: "sink", inputs: ["a"], outputs: [], w: 60, h: 40, help: "Shows whether its input is on." },
  seg: { name: "7-segment display", kind: "sink", inputs: ["d0", "d1", "d2", "d3"], outputs: [], w: 100, h: 160, help: "Shows a 4-bit number (inputs 1, 2, 4, 8) as a hex digit." },
  and: { name: "AND", kind: "gate", inputs: ["a", "b"], outputs: ["y"], w: 80, h: 80, help: "On when both inputs are on." },
  or: { name: "OR", kind: "gate", inputs: ["a", "b"], outputs: ["y"], w: 80, h: 80, help: "On when either input is on." },
  not: { name: "NOT", kind: "gate", inputs: ["a"], outputs: ["y"], w: 80, h: 40, help: "Flips its input." },
  nand: { name: "NAND", kind: "gate", inputs: ["a", "b"], outputs: ["y"], w: 80, h: 80, help: "Off only when both inputs are on." },
  nor: { name: "NOR", kind: "gate", inputs: ["a", "b"], outputs: ["y"], w: 80, h: 80, help: "On only when both inputs are off." },
  xor: { name: "XOR", kind: "gate", inputs: ["a", "b"], outputs: ["y"], w: 80, h: 80, help: "On when exactly one input is on." },
  xnor: { name: "XNOR", kind: "gate", inputs: ["a", "b"], outputs: ["y"], w: 80, h: 80, help: "On when both inputs match." },
  buf: { name: "Buffer", kind: "gate", inputs: ["a"], outputs: ["y"], w: 80, h: 40, help: "Passes its input through, one gate delay later." },
};

export const GATE_TYPES = ["and", "or", "not", "nand", "nor", "xor", "xnor", "buf"];
export const SOURCE_TYPES = ["switch", "button", "clock"];

/**
 * Evaluate a primitive gate.
 * @param {string} kind @param {number} a @param {number} b
 * @returns {number}
 */
export function gateFn(kind, a, b) {
  switch (kind) {
    case "and": return a & b;
    case "or": return a | b;
    case "not": return a ^ 1;
    case "nand": return (a & b) ^ 1;
    case "nor": return (a | b) ^ 1;
    case "xor": return a ^ b;
    case "xnor": return (a ^ b) ^ 1;
    case "buf": return a;
    default: throw new Error(`Unknown gate ${kind}`);
  }
}

/** @param {Part} p */
export function isSource(p) {
  return SOURCE_TYPES.includes(p.type);
}

/**
 * Pins and size of a placed part. Chip pins are named by the chip's labels.
 * @param {Part} p @param {ChipLib} lib
 * @returns {{ w: number, h: number, inputs: { name: string, x: number, y: number }[], outputs: { name: string, x: number, y: number }[] }}
 */
export function layoutOf(p, lib) {
  if (p.type === "chip") {
    const def = p.chip ? lib[p.chip] : undefined;
    const ins = def ? def.inputs : [];
    const outs = def ? def.outputs : [];
    const rows = Math.max(1, ins.length, outs.length);
    const h = rows * 40;
    return {
      w: 120,
      h,
      inputs: ins.map((name, i) => ({ name, x: 0, y: 20 + i * 40 })),
      outputs: outs.map((name, i) => ({ name, x: 120, y: 20 + i * 40 })),
    };
  }
  const def = PARTS[p.type];
  if (!def) throw new Error(`Unknown part type ${p.type}`);
  const step = def.inputs.length > 1 ? (def.h - 40) / (def.inputs.length - 1) : 0;
  return {
    w: def.w,
    h: def.h,
    inputs: def.inputs.map((name, i) => ({ name, x: 0, y: def.inputs.length === 1 ? def.h / 2 : 20 + i * step })),
    outputs: def.outputs.map((name) => ({ name, x: def.w, y: def.h / 2 })),
  };
}

/** @param {Part} p @param {ChipLib} lib */
export function inputPins(p, lib) {
  return layoutOf(p, lib).inputs.map((q) => q.name);
}

/** @param {Part} p @param {ChipLib} lib */
export function outputPins(p, lib) {
  return layoutOf(p, lib).outputs.map((q) => q.name);
}

/** Natural sort, so A2 comes before A10. @param {string} a @param {string} b */
export function naturalCompare(a, b) {
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

/** Display name of a part type. @param {Part} p @param {ChipLib} lib */
export function typeName(p, lib) {
  if (p.type === "chip") return (p.chip && lib[p.chip]?.name) || "Chip";
  return PARTS[p.type]?.name ?? p.type;
}

/** An unused id with the given prefix. @param {{ id: string }[]} items @param {string} prefix */
export function nextId(items, prefix) {
  let max = 0;
  for (const it of items) {
    const m = it.id.match(/^[a-z]+(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}
