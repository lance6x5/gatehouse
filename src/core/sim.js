/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Flattening (custom chips expand into their gates) and an event-driven
// simulator with one unit of delay per gate.
//
// Every gate output is a "net". A tick evaluates the gates whose inputs
// changed last tick and applies all their new outputs at once, so a signal
// moves one gate per tick. That is deterministic: gates are always evaluated
// in the same order and their results land together.
//
// Some feedback circuits never settle under perfectly equal delays: an SR
// latch made from two NOR gates starts with both outputs off, both turn on,
// both turn off, and so on. Real gates are never exactly equal, so after a
// while the simulator breaks the tie: it updates gates one at a time, in a
// fixed order, which lets the latch fall into one of its stable states. A
// circuit that still never settles (a NOT gate feeding itself) is reported as
// oscillating, with the gates involved.

import { PARTS, gateFn, layoutOf } from "./parts.js";

/** @typedef {import("./parts.js").Circuit} Circuit */
/** @typedef {import("./parts.js").ChipLib} ChipLib */
/** @typedef {{ kind: string, ins: number[], out: number, path: string }} FlatGate */
/** @typedef {{ id: string, type: string, label: string, net: number, initial: number }} FlatSource */
/** @typedef {{ id: string, type: string, label: string, ins: number[] }} FlatSink */
/**
 * @typedef {{
 *   netCount: number,
 *   gates: FlatGate[],
 *   sources: FlatSource[],
 *   sinks: FlatSink[],
 *   pinNet: Map<string, number>,
 * }} Flat
 */
/** @typedef {{ stable: boolean, ticks: number, tieBroken: boolean, oscillating: string[] }} SettleResult */

export class CircuitError extends Error {}

const MAX_DEPTH = 32;

/** @param {string} part @param {string} pin */
export const pinKey = (part, pin) => `${part}:${pin}`;

/**
 * Expand a circuit and the chips it uses into primitive gates.
 * @param {Circuit} circuit @param {ChipLib} [lib]
 * @returns {Flat}
 */
export function flatten(circuit, lib = {}) {
  const parent = [0]; // net 0 is a constant off, for unconnected inputs
  const alloc = () => {
    parent.push(parent.length);
    return parent.length - 1;
  };
  /** @param {number} n */
  const find = (n) => {
    while (parent[n] !== n) {
      parent[n] = parent[parent[n]];
      n = parent[n];
    }
    return n;
  };
  /** @param {number} a @param {number} b */
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a === b) return;
    if (a === 0) parent[b] = 0;
    else parent[a] = b;
  };

  /** @type {FlatGate[]} */
  const gates = [];
  /** @type {FlatSource[]} */
  const sources = [];
  /** @type {FlatSink[]} */
  const sinks = [];
  /** @type {Map<string, number>} */
  const pinNet = new Map();

  /**
   * @param {Circuit} c @param {string} prefix @param {string[]} stack
   * @returns {{ inputs: Map<string, number>, outputs: Map<string, number> }}
   */
  function expand(c, prefix, stack) {
    const top = prefix === "";
    /** @type {Map<string, Record<string, number>>} */
    const outNets = new Map();
    for (const p of c.parts) {
      /** @type {Record<string, number>} */
      const m = {};
      for (const q of layoutOf(p, lib).outputs) m[q.name] = alloc();
      outNets.set(p.id, m);
    }
    /** @type {Map<string, number>} */
    const driver = new Map();
    for (const w of c.wires) {
      const n = outNets.get(w.from.part)?.[w.from.pin];
      if (n !== undefined) driver.set(pinKey(w.to.part, w.to.pin), n);
    }
    /** @param {string} part @param {string} pin */
    const drv = (part, pin) => driver.get(pinKey(part, pin)) ?? 0;
    /** @type {Map<string, number>} */
    const inputs = new Map();
    /** @type {Map<string, number>} */
    const outputs = new Map();

    for (const p of c.parts) {
      const path = prefix + p.id;
      const outs = /** @type {Record<string, number>} */ (outNets.get(p.id));
      const lay = layoutOf(p, lib);
      if (top) {
        for (const q of lay.inputs) pinNet.set(pinKey(p.id, q.name), drv(p.id, q.name));
        for (const q of lay.outputs) pinNet.set(pinKey(p.id, q.name), outs[q.name]);
      }
      if (p.type === "chip") {
        const def = p.chip ? lib[p.chip] : undefined;
        if (!def) throw new CircuitError(`A chip used here ("${p.chip}") isn't in your chip library.`);
        if (stack.includes(def.id)) throw new CircuitError(`The chip "${def.name}" contains itself.`);
        if (stack.length >= MAX_DEPTH) throw new CircuitError("Chips are nested too deeply.");
        const inner = expand(def.circuit, path + "/", [...stack, def.id]);
        for (const name of def.inputs) {
          const n = inner.inputs.get(name);
          if (n !== undefined) union(n, drv(p.id, name));
        }
        for (const name of def.outputs) union(outs[name], inner.outputs.get(name) ?? 0);
        continue;
      }
      const def = PARTS[p.type];
      if (!def) throw new CircuitError(`Unknown part type "${p.type}".`);
      const label = p.label ?? "";
      if (def.kind === "gate") {
        gates.push({ kind: p.type, ins: def.inputs.map((pin) => drv(p.id, pin)), out: outs.y, path });
      } else if (def.kind === "source") {
        // Inside a chip, labelled inputs become the chip's input pins.
        if (top) sources.push({ id: p.id, type: p.type, label, net: outs.y, initial: p.type === "switch" && p.on ? 1 : 0 });
        else if (label && !inputs.has(label)) inputs.set(label, outs.y);
      } else if (def.kind === "sink") {
        if (top) sinks.push({ id: p.id, type: p.type, label, ins: def.inputs.map((pin) => drv(p.id, pin)) });
        else if (p.type === "light" && label && !outputs.has(label)) outputs.set(label, drv(p.id, "a"));
      }
    }
    return { inputs, outputs };
  }

  expand(circuit, "", []);
  for (const g of gates) {
    g.ins = g.ins.map(find);
    g.out = find(g.out);
  }
  for (const s of sources) s.net = find(s.net);
  for (const s of sinks) s.ins = s.ins.map(find);
  for (const [k, v] of pinNet) pinNet.set(k, find(v));
  return { netCount: parent.length, gates, sources, sinks, pinNet };
}

export class Simulator {
  /** @param {Flat} flat */
  constructor(flat) {
    this.flat = flat;
    this.values = new Uint8Array(flat.netCount);
    /** @type {number[][]} */
    this.readers = Array.from({ length: flat.netCount }, () => []);
    flat.gates.forEach((g, i) => {
      for (const n of new Set(g.ins)) this.readers[n].push(i);
    });
    this.dirty = new Uint8Array(flat.gates.length);
    /** @type {number[]} */
    this.queue = [];
    /** @type {Map<string, FlatSource>} */
    this.sourceById = new Map(flat.sources.map((s) => [s.id, s]));
    this.time = 0;
    this.reset();
  }

  /** Power on: everything off, then every gate gets evaluated once. */
  reset() {
    this.values.fill(0);
    this.time = 0;
    this.queue = [];
    for (let i = 0; i < this.flat.gates.length; i++) {
      this.dirty[i] = 1;
      this.queue.push(i);
    }
    for (const s of this.flat.sources) this.setNet(s.net, s.initial);
  }

  /** @param {number} net @param {number} v */
  setNet(net, v) {
    if (net === 0 || this.values[net] === v) return;
    this.values[net] = v;
    this.markReaders(net);
  }

  /** @param {number} net */
  markReaders(net) {
    for (const r of this.readers[net]) {
      if (!this.dirty[r]) {
        this.dirty[r] = 1;
        this.queue.push(r);
      }
    }
  }

  /** Set a top-level input (switch, button or clock) by part id. @param {string} id @param {number | boolean} v */
  setSource(id, v) {
    const s = this.sourceById.get(id);
    if (s) this.setNet(s.net, v ? 1 : 0);
  }

  /** @param {string} id */
  sourceValue(id) {
    const s = this.sourceById.get(id);
    return s ? this.values[s.net] : 0;
  }

  /** Value at a top-level pin. @param {string} part @param {string} pin */
  pinValue(part, pin) {
    const n = this.flat.pinNet.get(pinKey(part, pin));
    return n === undefined ? 0 : this.values[n];
  }

  /** Gates waiting to be evaluated. */
  get pending() {
    return this.queue.length;
  }

  /** @param {number} i */
  evalGate(i) {
    const g = this.flat.gates[i];
    const v = this.values;
    return gateFn(g.kind, v[g.ins[0]], g.ins.length > 1 ? v[g.ins[1]] : 0);
  }

  /**
   * One gate delay: evaluate the gates whose inputs changed, then apply all
   * their outputs together.
   * @returns {number[]} nets that changed
   */
  tick() {
    const q = this.queue.sort((a, b) => a - b);
    this.queue = [];
    /** @type {[number, number][]} */
    const updates = [];
    for (const i of q) {
      this.dirty[i] = 0;
      const v = this.evalGate(i);
      const out = this.flat.gates[i].out;
      if (v !== this.values[out]) updates.push([out, v]);
    }
    /** @type {number[]} */
    const changed = [];
    for (const [net, v] of updates) {
      if (this.values[net] === v) continue;
      this.values[net] = v;
      changed.push(net);
      this.markReaders(net);
    }
    this.time++;
    return changed;
  }

  /**
   * Run until nothing changes, breaking ties for latches, or report an
   * oscillation. Never runs forever.
   * @returns {SettleResult}
   */
  settle() {
    const G = this.flat.gates.length;
    const limit = 2 * G + 20;
    let ticks = 0;
    while (this.queue.length && ticks < limit) {
      this.tick();
      ticks++;
    }
    if (!this.queue.length) return { stable: true, ticks, tieBroken: false, oscillating: [] };

    // Tie-break: update one gate at a time in a fixed order.
    const q = this.queue.sort((a, b) => a - b);
    this.queue = [];
    let head = 0;
    let evals = 0;
    const maxEvals = 50 * G + 200;
    /** @type {Map<number, number>} */
    const lastChange = new Map();
    while (head < q.length && evals < maxEvals) {
      const i = q[head++];
      this.dirty[i] = 0;
      evals++;
      const v = this.evalGate(i);
      const out = this.flat.gates[i].out;
      if (v !== this.values[out]) {
        this.values[out] = v;
        lastChange.set(i, evals);
        for (const r of this.readers[out]) {
          if (!this.dirty[r]) {
            this.dirty[r] = 1;
            q.push(r);
          }
        }
      }
    }
    this.queue = q.slice(head);
    if (!this.queue.length) return { stable: true, ticks, tieBroken: true, oscillating: [] };
    const window = 4 * G + 10;
    const oscillating = [...lastChange]
      .filter(([, e]) => e > evals - window)
      .map(([i]) => this.flat.gates[i].path)
      .sort();
    return { stable: false, ticks, tieBroken: true, oscillating };
  }

  /** Top-level part ids involved in an oscillation. @param {string[]} paths */
  static topParts(paths) {
    return [...new Set(paths.map((p) => p.split("/")[0]))];
  }
}

/**
 * Whether any gate's output can feed back into its own input (a latch, a
 * flip-flop, or an oscillator).
 * @param {Flat} flat
 */
export function hasFeedback(flat) {
  const G = flat.gates.length;
  /** @type {number[][]} */
  const byNet = Array.from({ length: flat.netCount }, () => []);
  flat.gates.forEach((g, i) => {
    for (const n of g.ins) byNet[n].push(i);
  });
  const color = new Uint8Array(G); // 0 new, 1 on stack, 2 done
  for (let s = 0; s < G; s++) {
    if (color[s]) continue;
    /** @type {[number, number][]} */
    const stack = [[s, 0]];
    color[s] = 1;
    while (stack.length) {
      const top = stack[stack.length - 1];
      const next = byNet[flat.gates[top[0]].out];
      if (top[1] < next.length) {
        const n = next[top[1]++];
        if (color[n] === 1) return true;
        if (!color[n]) {
          color[n] = 1;
          stack.push([n, 0]);
        }
      } else {
        color[top[0]] = 2;
        stack.pop();
      }
    }
  }
  return false;
}
