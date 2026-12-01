/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Simulator, flatten, hasFeedback } from "../../src/core/sim.js";
import { builder } from "./helpers.mjs";

const TABLES = {
  and: [0, 0, 0, 1],
  or: [0, 1, 1, 1],
  nand: [1, 1, 1, 0],
  nor: [1, 0, 0, 0],
  xor: [0, 1, 1, 0],
  xnor: [1, 0, 0, 1],
};

for (const [kind, table] of Object.entries(TABLES)) {
  test(`${kind.toUpperCase()} truth table`, () => {
    const b = builder();
    const a = b.input("A");
    const c = b.input("B");
    const y = b.output("Y", b.gate(kind, a, c));
    const sim = new Simulator(flatten(b.circuit()));
    for (let r = 0; r < 4; r++) {
      sim.setSource(a, r >> 1);
      sim.setSource(c, r & 1);
      assert.ok(sim.settle().stable);
      assert.equal(sim.pinValue(y, "a"), table[r], `${kind}(${r >> 1}, ${r & 1})`);
    }
  });
}

for (const [kind, table] of Object.entries({ not: [1, 0], buf: [0, 1] })) {
  test(`${kind.toUpperCase()} truth table`, () => {
    const b = builder();
    const a = b.input("A");
    const y = b.output("Y", b.gate(kind, a));
    const sim = new Simulator(flatten(b.circuit()));
    for (const v of [0, 1]) {
      sim.setSource(a, v);
      sim.settle();
      assert.equal(sim.pinValue(y, "a"), table[v]);
    }
  });
}

test("unconnected inputs read as off", () => {
  const b = builder();
  const y = b.output("Y", b.gate("nand"));
  const sim = new Simulator(flatten(b.circuit()));
  sim.settle();
  assert.equal(sim.pinValue(y, "a"), 1);
});

test("a signal moves one gate per tick", () => {
  const b = builder();
  const a = b.input("A");
  const n1 = b.gate("buf", a);
  const n2 = b.gate("not", n1);
  const n3 = b.gate("buf", n2);
  const y = b.output("Y", n3);
  const sim = new Simulator(flatten(b.circuit()));
  sim.settle();
  assert.equal(sim.pinValue(y, "a"), 1);
  sim.setSource(a, 1);
  const seen = [];
  while (sim.pending) {
    sim.tick();
    seen.push([sim.pinValue(n1, "y"), sim.pinValue(n2, "y"), sim.pinValue(n3, "y")].join(""));
  }
  assert.deepEqual(seen, ["111", "101", "100"]);
  assert.equal(sim.pinValue(y, "a"), 0);
});

test("settling is deterministic", () => {
  const run = () => {
    const b = builder();
    const s = b.input("S");
    const r = b.input("R");
    const q = b.part("nor");
    const qn = b.part("nor");
    b.wire(r, "y", q, "a");
    b.wire(qn, "y", q, "b");
    b.wire(s, "y", qn, "a");
    b.wire(q, "y", qn, "b");
    const sim = new Simulator(flatten(b.circuit()));
    const trace = [];
    trace.push(JSON.stringify(sim.settle()), sim.pinValue(q, "y"));
    for (const [sv, rv] of [[1, 0], [0, 0], [0, 1], [1, 1], [0, 0]]) {
      sim.setSource(s, sv);
      sim.setSource(r, rv);
      trace.push(JSON.stringify(sim.settle()), sim.pinValue(q, "y"), sim.pinValue(qn, "y"));
    }
    return trace.join("|");
  };
  assert.equal(run(), run());
});

test("SR latch from NOR gates holds its state", () => {
  const b = builder();
  const s = b.input("S");
  const r = b.input("R");
  const q = b.part("nor");
  const qn = b.part("nor");
  b.wire(r, "y", q, "a");
  b.wire(qn, "y", q, "b");
  b.wire(s, "y", qn, "a");
  b.wire(q, "y", qn, "b");
  const flat = flatten(b.circuit());
  assert.ok(hasFeedback(flat));
  const sim = new Simulator(flat);
  const start = sim.settle();
  assert.ok(start.stable, "power-on settles (tie broken)");
  const qv = () => sim.pinValue(q, "y");
  const step = (sv, rv) => {
    sim.setSource(s, sv);
    sim.setSource(r, rv);
    assert.ok(sim.settle().stable);
    return qv();
  };
  assert.equal(step(1, 0), 1, "set");
  assert.equal(step(0, 0), 1, "holds 1");
  assert.equal(sim.pinValue(qn, "y"), 0);
  assert.equal(step(0, 1), 0, "reset");
  assert.equal(step(0, 0), 0, "holds 0");
  assert.equal(sim.pinValue(qn, "y"), 1);
});

/** Gated D latch from NAND gates; returns its Q gate. */
function dLatch(b, d, en) {
  const n1 = b.gate("nand", d, en);
  const n2 = b.gate("nand", n1, en);
  const q = b.part("nand");
  const qn = b.part("nand");
  b.wire(n1, "y", q, "a");
  b.wire(qn, "y", q, "b");
  b.wire(n2, "y", qn, "a");
  b.wire(q, "y", qn, "b");
  return q;
}

test("D flip-flop stores D only on the rising clock edge", () => {
  const b = builder();
  const d = b.input("D");
  const clk = b.part("clock", { label: "CLK" });
  const master = dLatch(b, d, b.gate("not", clk));
  const slave = dLatch(b, master, clk);
  const y = b.output("Q", slave);
  const sim = new Simulator(flatten(b.circuit()));
  assert.ok(sim.settle().stable);
  const set = (dv, cv) => {
    sim.setSource(d, dv);
    sim.setSource(clk, cv);
    assert.ok(sim.settle().stable);
    return sim.pinValue(y, "a");
  };
  set(0, 0);
  assert.equal(set(0, 1), 0);
  assert.equal(set(0, 0), 0);
  assert.equal(set(1, 0), 0, "D changes while clock low: no change");
  assert.equal(set(1, 1), 1, "rising edge stores 1");
  assert.equal(set(0, 1), 1, "D changes while clock high: no change");
  assert.equal(set(0, 0), 1, "falling edge: no change");
  assert.equal(set(0, 1), 0, "rising edge stores 0");
});

test("a NOT gate feeding itself is reported as oscillating, without hanging", () => {
  const b = builder();
  const n = b.part("not");
  b.wire(n, "y", n, "a");
  const sim = new Simulator(flatten(b.circuit()));
  const t0 = Date.now();
  const res = sim.settle();
  assert.equal(res.stable, false);
  assert.deepEqual(Simulator.topParts(res.oscillating), [n]);
  assert.ok(Date.now() - t0 < 1000);
  // Each tick still flips it: step mode shows it ticking.
  const before = sim.pinValue(n, "y");
  sim.tick();
  assert.notEqual(sim.pinValue(n, "y"), before);
});

test("a ring of three inverters oscillates; other gates are not blamed", () => {
  const b = builder();
  const a = b.input("A");
  const ok = b.output("Y", b.gate("not", a));
  const n1 = b.part("not");
  const n2 = b.gate("not", n1);
  const n3 = b.gate("not", n2);
  b.wire(n3, "y", n1, "a");
  const sim = new Simulator(flatten(b.circuit()));
  const res = sim.settle();
  assert.equal(res.stable, false);
  assert.deepEqual(Simulator.topParts(res.oscillating).sort(), [n1, n2, n3].sort());
  assert.equal(sim.pinValue(ok, "a"), 1);
});

test("combinational circuits have no feedback", () => {
  const b = builder();
  const a = b.input("A");
  b.output("Y", b.gate("and", a, b.gate("not", a)));
  assert.equal(hasFeedback(flatten(b.circuit())), false);
});
