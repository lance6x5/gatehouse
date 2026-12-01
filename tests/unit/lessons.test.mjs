/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { LESSONS, checkLesson, lessonById, lessonRows, lessonStarter } from "../../src/core/lessons.js";
import { makeChip } from "../../src/core/chips.js";
import { builder, halfAdderCircuit } from "./helpers.mjs";

/** A worked solution for every lesson, built from its starter. */
const SOLUTIONS = {
  "first-wire": (b, io) => b.wire(io.A, "y", io.Y, "a"),
  invert: (b, io) => b.wire(b.gate("not", io.A), "y", io.Y, "a"),
  "not-from-nand": (b, io) => b.wire(b.gate("nand", io.A, io.A), "y", io.Y, "a"),
  "and-from-nand": (b, io) => {
    const n = b.gate("nand", io.A, io.B);
    b.wire(b.gate("nand", n, n), "y", io.Y, "a");
  },
  xor: (b, io) => {
    const x = b.gate("and", io.A, b.gate("not", io.B));
    const y = b.gate("and", b.gate("not", io.A), io.B);
    b.wire(b.gate("or", x, y), "y", io.Y, "a");
  },
  mux: (b, io) => {
    const x = b.gate("and", io.A, b.gate("not", io.S));
    const y = b.gate("and", io.B, io.S);
    b.wire(b.gate("or", x, y), "y", io.Y, "a");
  },
  "half-adder": (b, io) => {
    b.wire(b.gate("xor", io.A, io.B), "y", io.S, "a");
    b.wire(b.gate("and", io.A, io.B), "y", io.C, "a");
  },
  "full-adder": (b, io) => {
    const s1 = b.gate("xor", io.A, io.B);
    b.wire(b.gate("xor", s1, io.Cin), "y", io.S, "a");
    const c = b.gate("or", b.gate("and", io.A, io.B), b.gate("and", s1, io.Cin));
    b.wire(c, "y", io.Cout, "a");
  },
  "four-bit-adder": (b, io, lib) => {
    const half = makeChip(halfAdderCircuit(), null, "Half adder", lib);
    lib[half.id] = half;
    let carry = null;
    for (let i = 0; i < 4; i++) {
      const h1 = b.part("chip", { chip: half.id });
      b.wire(io[`A${i}`], "y", h1, "A");
      b.wire(io[`B${i}`], "y", h1, "B");
      if (!carry) {
        b.wire(h1, "S", io[`S${i}`], "a");
        carry = [h1, "C"];
        continue;
      }
      const h2 = b.part("chip", { chip: half.id });
      b.wire(h1, "S", h2, "A");
      b.wire(carry[0], carry[1], h2, "B");
      b.wire(h2, "S", io[`S${i}`], "a");
      carry = [b.gate("or", [h1, "C"], [h2, "C"]), "y"];
    }
    b.wire(carry[0], carry[1], io.C, "a");
  },
  "sr-latch": (b, io) => {
    const q = b.part("nor");
    const qn = b.part("nor");
    b.wire(io.R, "y", q, "a");
    b.wire(qn, "y", q, "b");
    b.wire(io.S, "y", qn, "a");
    b.wire(q, "y", qn, "b");
    b.wire(q, "y", io.Q, "a");
  },
  "d-flip-flop": (b, io) => {
    const latch = (d, en) => {
      const n1 = b.gate("nand", d, en);
      const n2 = b.gate("nand", n1, en);
      const q = b.part("nand");
      const qn = b.part("nand");
      b.wire(n1, "y", q, "a");
      b.wire(qn, "y", q, "b");
      b.wire(n2, "y", qn, "a");
      b.wire(q, "y", qn, "b");
      return q;
    };
    const m = latch(io.D, b.gate("not", io.CLK));
    b.wire(latch(m, io.CLK), "y", io.Q, "a");
  },
};

/** Builder pre-loaded with a lesson's starter parts. */
function fromStarter(lesson) {
  const b = builder();
  const io = {};
  for (const p of lessonStarter(lesson).parts) io[p.label] = b.part(p.type, { label: p.label, x: p.x, y: p.y });
  return { b, io };
}

test("there are 8 to 12 lessons, each with hints and a target", () => {
  assert.ok(LESSONS.length >= 8 && LESSONS.length <= 12);
  assert.equal(new Set(LESSONS.map((l) => l.id)).size, LESSONS.length);
  for (const l of LESSONS) {
    assert.ok(l.hints.length >= 1, l.id);
    assert.ok(l.expect || l.sequence, l.id);
    assert.ok(l.inputs.length <= 8, l.id);
    assert.equal(lessonById(l.id), l);
  }
});

for (const lesson of LESSONS) {
  test(`lesson "${lesson.title}": the worked solution passes`, () => {
    const { b, io } = fromStarter(lesson);
    const lib = {};
    SOLUTIONS[lesson.id](b, io, lib);
    const res = checkLesson(lesson, b.circuit(), lib);
    assert.equal(res.ok, true, `${res.summary} ${res.problems.join(" ")} ${JSON.stringify(res.failures[0])}`);
    assert.ok(res.total > 0);
  });

  test(`lesson "${lesson.title}": the empty starter fails`, () => {
    const res = checkLesson(lesson, lessonStarter(lesson), {});
    assert.equal(res.ok, false);
  });
}

test("the checker reports missing pins, wrong rows and disallowed gates", () => {
  const notFromNand = /** @type {any} */ (lessonById("not-from-nand"));
  const missing = checkLesson(notFromNand, { parts: [], wires: [] }, {});
  assert.equal(missing.ok, false);
  assert.match(missing.problems.join(" "), /labelled A/);
  assert.match(missing.problems.join(" "), /light labelled Y/);

  const { b, io } = fromStarter(notFromNand);
  b.wire(b.gate("not", io.A), "y", io.Y, "a");
  const cheat = checkLesson(notFromNand, b.circuit(), {});
  assert.equal(cheat.ok, false);
  assert.match(cheat.problems[0], /only NAND.*uses NOT/);

  const xor = /** @type {any} */ (lessonById("xor"));
  const w = fromStarter(xor);
  w.b.wire(w.b.gate("or", w.io.A, w.io.B), "y", w.io.Y, "a");
  const wrong = checkLesson(xor, w.b.circuit(), {});
  assert.equal(wrong.ok, false);
  assert.equal(wrong.passed, 3);
  assert.equal(wrong.total, 4);
  assert.deepEqual(wrong.failures[0], { inputs: { A: 1, B: 1 }, expected: { Y: 0 }, got: { Y: 1 } });
});

test("labels match without regard to case", () => {
  const l = /** @type {any} */ (lessonById("invert"));
  const b = builder();
  const a = b.input("a");
  b.output("y", b.gate("not", a));
  assert.equal(checkLesson(l, b.circuit(), {}).ok, true);
});

test("lesson targets list every input combination", () => {
  const rows = lessonRows(/** @type {any} */ (lessonById("four-bit-adder")));
  assert.equal(rows.length, 256);
  assert.deepEqual(rows[255].expected, { S0: 0, S1: 1, S2: 1, S3: 1, C: 1 });
});
