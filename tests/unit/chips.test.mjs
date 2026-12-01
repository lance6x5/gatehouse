/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeChip, chipInUse } from "../../src/core/chips.js";
import { Simulator, flatten, CircuitError } from "../../src/core/sim.js";
import { builder, halfAdderCircuit } from "./helpers.mjs";

/** Half adder -> full adder -> 4-bit adder, each saved as a chip. */
function buildLibrary() {
  const lib = {};
  const half = makeChip(halfAdderCircuit(), null, "Half adder", lib);
  lib[half.id] = half;
  assert.deepEqual(half.inputs, ["A", "B"]);
  assert.deepEqual(half.outputs, ["S", "C"]);

  const f = builder();
  const a = f.input("A");
  const b = f.input("B");
  const cin = f.input("Cin");
  const h1 = f.part("chip", { chip: half.id });
  f.wire(a, "y", h1, "A");
  f.wire(b, "y", h1, "B");
  const h2 = f.part("chip", { chip: half.id });
  f.wire(h1, "S", h2, "A");
  f.wire(cin, "y", h2, "B");
  f.output("S", h2, "S");
  f.output("Cout", f.gate("or", [h1, "C"], [h2, "C"]));
  const full = makeChip(f.circuit(), null, "Full adder", lib);
  lib[full.id] = full;
  assert.deepEqual(full.inputs, ["A", "B", "Cin"]);
  assert.deepEqual(full.outputs, ["S", "Cout"]);

  const q = builder();
  const as = [0, 1, 2, 3].map((i) => q.input(`A${i}`));
  const bs = [0, 1, 2, 3].map((i) => q.input(`B${i}`));
  let carry = [q.input("Cin"), "y"];
  const sums = [];
  for (let i = 0; i < 4; i++) {
    const fa = q.part("chip", { chip: full.id });
    q.wire(as[i], "y", fa, "A");
    q.wire(bs[i], "y", fa, "B");
    q.wire(carry[0], carry[1], fa, "Cin");
    sums.push(fa);
    carry = [fa, "Cout"];
  }
  sums.forEach((fa, i) => q.output(`S${i}`, fa, "S"));
  q.output("C", carry[0], carry[1]);
  const adder = makeChip(q.circuit(), null, "4-bit adder", lib);
  lib[adder.id] = adder;
  return { lib, half, full, adder };
}

test("half adder -> full adder -> 4-bit adder chip adds all 512 combinations", () => {
  const { lib, adder } = buildLibrary();
  const t = builder();
  const chip = t.part("chip", { chip: adder.id });
  const ins = adder.inputs.map((name) => {
    const s = t.input(name);
    t.wire(s, "y", chip, name);
    return s;
  });
  const outs = adder.outputs.map((name) => t.output(name, chip, name));
  const flat = flatten(t.circuit(), lib);
  assert.equal(flat.gates.length, 4 * (2 * 2 + 1));
  const sim = new Simulator(flat);
  let checked = 0;
  for (let a = 0; a < 16; a++) {
    for (let b = 0; b < 16; b++) {
      for (let c = 0; c < 2; c++) {
        const bits = [0, 1, 2, 3].map((i) => (a >> i) & 1).concat([0, 1, 2, 3].map((i) => (b >> i) & 1), [c]);
        bits.forEach((v, i) => sim.setSource(ins[i], v));
        assert.ok(sim.settle().stable);
        const got = outs.reduce((sum, id, i) => sum + (sim.pinValue(id, "a") << i), 0);
        assert.equal(got, a + b + c, `${a} + ${b} + ${c}`);
        checked++;
      }
    }
  }
  assert.equal(checked, 512);
});

test("chip pins are read on the chip part itself", () => {
  const { lib, half } = buildLibrary();
  const t = builder();
  const x = t.input("X");
  const chip = t.part("chip", { chip: half.id });
  t.wire(x, "y", chip, "A");
  t.wire(x, "y", chip, "B");
  const sim = new Simulator(flatten(t.circuit(), lib));
  sim.setSource(x, 1);
  sim.settle();
  assert.equal(sim.pinValue(chip, "S"), 0);
  assert.equal(sim.pinValue(chip, "C"), 1);
  assert.equal(sim.pinValue(chip, "A"), 1);
});

test("making a chip needs labelled inputs and outputs", () => {
  const b = builder();
  b.part("switch");
  b.output("Y");
  assert.throws(() => makeChip(b.circuit(), null, "X", {}), /Label every/);
  const c = builder();
  c.gate("and");
  assert.throws(() => makeChip(c.circuit(), null, "X", {}), /at least one input/);
  assert.throws(() => makeChip(halfAdderCircuit(), null, "  ", {}), /name/);
});

test("a chip made from a selection keeps only the selected parts and the wires between them", () => {
  const b = builder();
  const a = b.input("A");
  const n = b.gate("not", a);
  const y = b.output("Y", n);
  const extra = b.gate("and", a, n);
  const def = makeChip(b.circuit(), new Set([a, n, y]), "Inverter", {});
  assert.equal(def.circuit.parts.length, 3);
  assert.equal(def.circuit.wires.length, 2);
  assert.ok(!def.circuit.parts.some((p) => p.id === extra));
});

test("chip ids don't collide, and use is tracked", () => {
  const { lib, half, full } = buildLibrary();
  const again = makeChip(halfAdderCircuit(), null, "Half adder", lib);
  assert.notEqual(again.id, half.id);
  const empty = { parts: [], wires: [] };
  assert.equal(chipInUse(half.id, lib, empty), true, "used by the full adder");
  assert.equal(chipInUse(full.id, lib, empty), true, "used by the 4-bit adder");
  const { adder } = buildLibrary();
  assert.equal(chipInUse(adder.id, lib, empty), false);
});

test("a chip that contains itself is an error, not a hang", () => {
  const lib = { loop: { id: "loop", name: "Loop", inputs: ["A"], outputs: ["Y"], circuit: { parts: [{ id: "p1", type: "chip", chip: "loop", x: 0, y: 0 }], wires: [] } } };
  assert.throws(() => flatten({ parts: [{ id: "p1", type: "chip", chip: "loop", x: 0, y: 0 }], wires: [] }, lib), CircuitError);
});
