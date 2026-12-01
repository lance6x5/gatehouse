/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { expression, expressions, minimize, truthTable } from "../../src/core/analyze.js";
import { builder, halfAdderCircuit } from "./helpers.mjs";

test("truth table of a half adder", () => {
  const t = truthTable(halfAdderCircuit(), {});
  assert.deepEqual(t.inputs, ["A", "B"]);
  assert.deepEqual(t.outputs, ["C", "S"]);
  assert.deepEqual(
    t.rows.map((r) => r.inputs.join("") + ":" + r.outputs.join("")),
    ["00:00", "01:01", "10:01", "11:10"],
  );
  assert.equal(t.feedback, false);
  assert.deepEqual(expressions(t), [
    { output: "C", expr: "A·B" },
    { output: "S", expr: "A·¬B + ¬A·B" },
  ]);
});

test("inputs and outputs are sorted naturally by label", () => {
  const b = builder();
  for (const l of ["B10", "B2", "A1"]) b.input(l);
  b.output("Y2");
  b.output("Y10");
  const t = truthTable(b.circuit(), {});
  assert.deepEqual(t.inputs, ["A1", "B2", "B10"]);
  assert.deepEqual(t.outputs, ["Y2", "Y10"]);
  assert.equal(t.rows.length, 8);
});

test("too many inputs gives no rows rather than a huge table", () => {
  const b = builder();
  for (let i = 0; i < 9; i++) b.input(`I${i}`);
  const t = truthTable(b.circuit(), {});
  assert.equal(t.tooMany, true);
  assert.equal(t.rows.length, 0);
  assert.equal(truthTable(b.circuit(), {}, { maxInputs: 9 }).rows.length, 512);
});

test("an oscillating circuit marks its rows as unknown", () => {
  const b = builder();
  b.input("A");
  const n = b.part("not");
  b.wire(n, "y", n, "a");
  b.output("Y", n);
  const t = truthTable(b.circuit(), {});
  assert.equal(t.unstable, 2);
  assert.equal(t.rows[0].outputs[0], null);
  assert.equal(t.feedback, true);
});

test("expressions: constants, single variables and simplification", () => {
  assert.equal(expression(["A", "B"], [0, 0, 0, 0]), "0");
  assert.equal(expression(["A", "B"], [1, 1, 1, 1]), "1");
  assert.equal(expression(["A", "B"], [0, 0, 1, 1]), "A");
  assert.equal(expression(["A", "B"], [1, 1, 0, 0]), "¬A");
  assert.equal(expression(["A", "B"], [0, 1, 1, 1]), "A + B");
  assert.equal(expression(["A", "B"], [1, 1, 1, 0]), "¬A + ¬B");
  // Majority (full adder carry): AB + AC + BC.
  assert.equal(expression(["A", "B", "C"], [0, 0, 0, 1, 0, 1, 1, 1]), "A·B + A·C + B·C");
  // Mux: S ? B : A with inputs A, B, S.
  assert.equal(expression(["A", "B", "S"], [0, 0, 0, 1, 1, 0, 1, 1]), "A·¬S + B·S");
});

test("minimize covers exactly the minterms", () => {
  for (let f = 0; f < 256; f++) {
    const minterms = [];
    for (let m = 0; m < 8; m++) if ((f >> m) & 1) minterms.push(m);
    const terms = minimize(3, minterms);
    for (let m = 0; m < 8; m++) {
      const covered = terms.some((t) => (m & ~t.mask) === t.value);
      assert.equal(covered, minterms.includes(m), `f=${f} m=${m}`);
    }
  }
});
