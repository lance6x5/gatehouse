/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Truth tables and Boolean expressions for a circuit's inputs and outputs.

import { isSource, naturalCompare } from "./parts.js";
import { Simulator, flatten, hasFeedback } from "./sim.js";

/** @typedef {import("./parts.js").Circuit} Circuit */
/** @typedef {import("./parts.js").ChipLib} ChipLib */
/** @typedef {import("./parts.js").Part} Part */
/** @typedef {{ inputs: number[], outputs: (number | null)[] }} Row */
/**
 * @typedef {{
 *   inputs: string[], outputs: string[], rows: Row[],
 *   feedback: boolean, unstable: number, tooMany: boolean
 * }} TruthTable
 */

export const MAX_TABLE_INPUTS = 8;

/**
 * The circuit's labelled inputs (switches, buttons, clocks) and outputs
 * (lights), in natural label order.
 * @param {Circuit} circuit
 */
export function circuitIO(circuit) {
  /** @param {Part} p */
  const name = (p) => p.label || p.id;
  const sort = (/** @type {Part[]} */ list) => list.sort((a, b) => naturalCompare(name(a), name(b)) || a.y - b.y || a.x - b.x);
  return {
    inputs: sort(circuit.parts.filter(isSource)),
    outputs: sort(circuit.parts.filter((p) => p.type === "light")),
    name,
  };
}

/**
 * Every combination of inputs, each from power-on. A circuit with feedback
 * (a latch) may also depend on what happened before; the table then shows
 * what it does from power-on, and `feedback` is true.
 * @param {Circuit} circuit @param {ChipLib} lib @param {{ maxInputs?: number }} [opts]
 * @returns {TruthTable}
 */
export function truthTable(circuit, lib, { maxInputs = MAX_TABLE_INPUTS } = {}) {
  const io = circuitIO(circuit);
  const inputs = io.inputs.map(io.name);
  const outputs = io.outputs.map(io.name);
  const flat = flatten(circuit, lib);
  const base = { inputs, outputs, rows: [], feedback: hasFeedback(flat), unstable: 0, tooMany: false };
  if (io.inputs.length > maxInputs) return { ...base, tooMany: true };
  const sim = new Simulator(flat);
  const n = io.inputs.length;
  /** @type {Row[]} */
  const rows = [];
  let unstable = 0;
  for (let r = 0; r < 1 << n; r++) {
    sim.reset();
    const bits = io.inputs.map((_, i) => (r >> (n - 1 - i)) & 1);
    io.inputs.forEach((p, i) => sim.setSource(p.id, bits[i]));
    const res = sim.settle();
    if (!res.stable) unstable++;
    rows.push({ inputs: bits, outputs: io.outputs.map((p) => (res.stable ? sim.pinValue(p.id, "a") : null)) });
  }
  return { ...base, rows, unstable };
}

/**
 * Minimal sum of products (Quine-McCluskey, then essential prime implicants
 * and a deterministic greedy cover).
 * @param {number} nVars @param {number[]} minterms
 * @returns {{ value: number, mask: number }[]} mask bits are "don't care"
 */
export function minimize(nVars, minterms) {
  const full = (1 << nVars) - 1;
  if (!minterms.length) return [];
  if (minterms.length === 1 << nVars) return [{ value: 0, mask: full }];
  /** @type {Map<string, { value: number, mask: number }>} */
  let current = new Map(minterms.map((m) => [`${m}/0`, { value: m, mask: 0 }]));
  /** @type {{ value: number, mask: number }[]} */
  const primes = [];
  while (current.size) {
    /** @type {Map<string, { value: number, mask: number }>} */
    const next = new Map();
    const used = new Set();
    const list = [...current.values()];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (a.mask !== b.mask) continue;
        const diff = a.value ^ b.value;
        if (diff && (diff & (diff - 1)) === 0) {
          const t = { value: a.value & ~diff, mask: a.mask | diff };
          next.set(`${t.value}/${t.mask}`, t);
          used.add(a);
          used.add(b);
        }
      }
    }
    for (const t of list) if (!used.has(t)) primes.push(t);
    current = next;
  }
  /** @param {{ value: number, mask: number }} p @param {number} m */
  const covers = (p, m) => (m & ~p.mask) === p.value;
  const literals = (/** @type {{ mask: number }} */ p) => nVars - popcount(p.mask);
  primes.sort((a, b) => literals(a) - literals(b) || a.value - b.value || a.mask - b.mask);
  const uncovered = new Set(minterms);
  /** @type {{ value: number, mask: number }[]} */
  const chosen = [];
  // Essential prime implicants: the only cover of some minterm.
  for (const m of minterms) {
    const c = primes.filter((p) => covers(p, m));
    if (c.length === 1 && !chosen.includes(c[0])) chosen.push(c[0]);
  }
  for (const p of chosen) for (const m of [...uncovered]) if (covers(p, m)) uncovered.delete(m);
  while (uncovered.size) {
    let best = primes[0];
    let bestCount = -1;
    for (const p of primes) {
      if (chosen.includes(p)) continue;
      let count = 0;
      for (const m of uncovered) if (covers(p, m)) count++;
      if (count > bestCount) {
        best = p;
        bestCount = count;
      }
    }
    chosen.push(best);
    for (const m of [...uncovered]) if (covers(best, m)) uncovered.delete(m);
  }
  // Present in a stable order: by the first variable's value, then the rest.
  return chosen.sort((a, b) => termOrder(a, nVars) - termOrder(b, nVars));
}

/** @param {number} x */
function popcount(x) {
  let c = 0;
  for (; x; x &= x - 1) c++;
  return c;
}

/** Sort key: variables in order, "plain" before "negated" before "absent". @param {{ value: number, mask: number }} t @param {number} n */
function termOrder(t, n) {
  let key = 0;
  for (let i = 0; i < n; i++) {
    const bit = 1 << (n - 1 - i);
    key = key * 3 + (t.mask & bit ? 2 : t.value & bit ? 0 : 1);
  }
  return key;
}

/**
 * A Boolean expression (sum of products) for one output column.
 * Uses · for AND, + for OR and ¬ for NOT.
 * @param {string[]} names input names, most significant first
 * @param {(number | null)[]} column output value for each row
 */
export function expression(names, column) {
  const n = names.length;
  const minterms = [];
  for (let r = 0; r < column.length; r++) if (column[r] === 1) minterms.push(r);
  const terms = minimize(n, minterms);
  if (!terms.length) return "0";
  const full = (1 << n) - 1;
  if (terms.length === 1 && terms[0].mask === full) return "1";
  return terms
    .map((t) => {
      const lits = [];
      for (let i = 0; i < n; i++) {
        const bit = 1 << (n - 1 - i);
        if (t.mask & bit) continue;
        lits.push(t.value & bit ? names[i] : `¬${names[i]}`);
      }
      return lits.join("·");
    })
    .join(" + ");
}

/**
 * Expressions for every output of a truth table.
 * @param {TruthTable} table
 * @returns {{ output: string, expr: string }[]}
 */
export function expressions(table) {
  if (table.tooMany) return [];
  return table.outputs.map((output, j) => ({
    output,
    expr: expression(table.inputs, table.rows.map((r) => r.outputs[j])),
  }));
}
