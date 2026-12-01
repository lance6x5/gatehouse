/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Guided challenges, from one wire to a 4-bit adder and a flip-flop, and the
// checker that tests a circuit against each one.

import { PARTS, isSource } from "./parts.js";
import { CircuitError, Simulator, flatten } from "./sim.js";

/** @typedef {import("./parts.js").Circuit} Circuit */
/** @typedef {import("./parts.js").ChipLib} ChipLib */
/** @typedef {import("./parts.js").Part} Part */
/** @typedef {Record<string, number>} Values */
/**
 * @typedef {{
 *   id: string, title: string, text: string[], inputs: string[], outputs: string[],
 *   allowed?: string[], expect?: (v: Values) => Values,
 *   sequence?: { set: Values, expect?: Values, note?: string }[],
 *   hints: string[],
 * }} Lesson
 */
/**
 * @typedef {{
 *   ok: boolean, summary: string, problems: string[],
 *   failures: { inputs: Values, expected: Values, got: Values, note?: string }[],
 *   passed: number, total: number,
 * }} CheckResult
 */

/** @param {number} n */
const bit = (n) => n & 1;

/** @type {Lesson[]} */
export const LESSONS = [
  {
    id: "first-wire",
    title: "1. Light it up",
    text: [
      "A wire carries one bit: on or off. A switch puts a bit onto a wire and a light shows it.",
      "Connect switch A to light Y, then flip the switch to watch the signal travel.",
    ],
    inputs: ["A"],
    outputs: ["Y"],
    expect: ({ A }) => ({ Y: A }),
    hints: [
      "Drag from the small circle on the right of the switch to the circle on the left of the light.",
      "With a keyboard: Tab to the switch's output pin, press Enter, Tab to the light's input pin, press Enter.",
    ],
  },
  {
    id: "invert",
    title: "2. Say the opposite",
    text: [
      "A NOT gate (an inverter) turns on into off and off into on. It is the smallest piece of logic there is.",
      "Make light Y show the opposite of switch A.",
    ],
    inputs: ["A"],
    outputs: ["Y"],
    expect: ({ A }) => ({ Y: bit(~A) }),
    hints: ["Place a NOT gate between the switch and the light.", "Wire A into the NOT gate's input and its output into Y."],
  },
  {
    id: "not-from-nand",
    title: "3. NOT from NAND",
    text: [
      "NAND is on unless both of its inputs are on. Surprisingly, every other gate can be built from NAND alone.",
      "Start small: make an inverter using only NAND gates.",
    ],
    inputs: ["A"],
    outputs: ["Y"],
    allowed: ["nand"],
    expect: ({ A }) => ({ Y: bit(~A) }),
    hints: [
      "What does NAND do when both of its inputs carry the same signal?",
      "Wire A into both inputs of one NAND gate.",
    ],
  },
  {
    id: "and-from-nand",
    title: "4. AND from NAND",
    text: [
      "NAND means \"not AND\". If you can undo the \"not\", you get AND back.",
      "Make Y = A AND B using only NAND gates.",
    ],
    inputs: ["A", "B"],
    outputs: ["Y"],
    allowed: ["nand"],
    expect: ({ A, B }) => ({ Y: A & B }),
    hints: [
      "One NAND gate gives you NOT (A AND B).",
      "Feed that into a second NAND wired as an inverter (both inputs together).",
    ],
  },
  {
    id: "xor",
    title: "5. Exactly one",
    text: [
      "XOR (exclusive or) is on when exactly one input is on. Written out, it is (A AND NOT B) OR (NOT A AND B).",
      "Build XOR using only AND, OR and NOT gates.",
    ],
    inputs: ["A", "B"],
    outputs: ["Y"],
    allowed: ["and", "or", "not"],
    expect: ({ A, B }) => ({ Y: A ^ B }),
    hints: [
      "You need two NOT gates, two AND gates and one OR gate.",
      "One AND gate gets A and NOT B, the other gets NOT A and B. OR their outputs together.",
    ],
  },
  {
    id: "mux",
    title: "6. Choose a signal",
    text: [
      "A multiplexer is a switch made of logic: a select input S picks which of two signals reaches the output.",
      "When S is off, Y should follow A. When S is on, Y should follow B.",
    ],
    inputs: ["A", "B", "S"],
    outputs: ["Y"],
    expect: ({ A, B, S }) => ({ Y: S ? B : A }),
    hints: [
      "Let A through only when S is off: A AND (NOT S).",
      "Let B through only when S is on: B AND S. Then OR the two together.",
    ],
  },
  {
    id: "half-adder",
    title: "7. Half adder",
    text: [
      "Adding two bits gives a two-bit answer: 0+0 = 00, 0+1 = 01, 1+1 = 10. The right digit is the sum S, the left one is the carry C.",
      "Build it. Then select everything and choose Make chip, naming it \"Half adder\". You will reuse it next.",
    ],
    inputs: ["A", "B"],
    outputs: ["S", "C"],
    expect: ({ A, B }) => ({ S: A ^ B, C: A & B }),
    hints: [
      "Compare S with the XOR truth table, and C with AND.",
      "One XOR gate and one AND gate, both fed by A and B.",
    ],
  },
  {
    id: "full-adder",
    title: "8. Full adder",
    text: [
      "To add longer numbers, each column also has to add the carry coming in from the column to its right.",
      "Add A, B and the carry in Cin. Output the sum S and the carry out Cout. Save it as a chip called \"Full adder\".",
    ],
    inputs: ["A", "B", "Cin"],
    outputs: ["S", "Cout"],
    expect: ({ A, B, Cin }) => {
      const t = A + B + Cin;
      return { S: t & 1, Cout: t >> 1 };
    },
    hints: [
      "Two half adders do it: the first adds A and B, the second adds that sum to Cin.",
      "Cout is on if either half adder produced a carry, so OR the two carries.",
    ],
  },
  {
    id: "four-bit-adder",
    title: "9. 4-bit adder",
    text: [
      "Chain four full adders and you can add numbers from 0 to 15. The carry out of each column feeds the carry in of the next one.",
      "Add A3 A2 A1 A0 to B3 B2 B1 B0 (A0 and B0 are the ones column). Output S3 S2 S1 S0 and the final carry C. Try a 7-segment display on the sum too.",
    ],
    inputs: ["A0", "A1", "A2", "A3", "B0", "B1", "B2", "B3"],
    outputs: ["S0", "S1", "S2", "S3", "C"],
    expect: (v) => {
      const a = v.A0 + 2 * v.A1 + 4 * v.A2 + 8 * v.A3;
      const b = v.B0 + 2 * v.B1 + 4 * v.B2 + 8 * v.B3;
      const t = a + b;
      return { S0: t & 1, S1: (t >> 1) & 1, S2: (t >> 2) & 1, S3: (t >> 3) & 1, C: (t >> 4) & 1 };
    },
    hints: [
      "Place four Full adder chips from the My chips list. The ones column can use a half adder, or a full adder with Cin left unconnected (off).",
      "Wire each Cout to the Cin of the next column. The last Cout goes to C.",
    ],
  },
  {
    id: "sr-latch",
    title: "10. Remember a bit",
    text: [
      "Feed two gates' outputs back into each other and the circuit can remember. This is an SR (set/reset) latch.",
      "Pulse S on and off: Q should turn on and stay on. Pulse R: Q should turn off and stay off. Use NOR gates.",
    ],
    inputs: ["S", "R"],
    outputs: ["Q"],
    allowed: ["nor"],
    sequence: [
      { set: { S: 1, R: 0 }, expect: { Q: 1 }, note: "set" },
      { set: { S: 0, R: 0 }, expect: { Q: 1 }, note: "hold after set" },
      { set: { S: 0, R: 1 }, expect: { Q: 0 }, note: "reset" },
      { set: { S: 0, R: 0 }, expect: { Q: 0 }, note: "hold after reset" },
      { set: { S: 1, R: 0 }, expect: { Q: 1 }, note: "set again" },
      { set: { S: 0, R: 0 }, expect: { Q: 1 }, note: "hold again" },
    ],
    hints: [
      "Two NOR gates. Q comes from one, and the other makes \"not Q\".",
      "Q's gate gets R and the other gate's output. The other gate gets S and Q.",
    ],
  },
  {
    id: "d-flip-flop",
    title: "11. D flip-flop",
    text: [
      "Computers store bits on the tick of a clock. A D flip-flop copies its data input D to Q at the moment the clock CLK turns on, and ignores D at all other times.",
      "Build one that changes only on the clock's rising edge. A switch or a clock part labelled CLK both work.",
    ],
    inputs: ["D", "CLK"],
    outputs: ["Q"],
    sequence: [
      { set: { D: 0, CLK: 0 } },
      { set: { D: 0, CLK: 1 }, expect: { Q: 0 }, note: "store 0 on a rising edge" },
      { set: { D: 0, CLK: 0 }, expect: { Q: 0 } },
      { set: { D: 1, CLK: 0 }, expect: { Q: 0 }, note: "D changes while CLK is off" },
      { set: { D: 1, CLK: 1 }, expect: { Q: 1 }, note: "store 1 on a rising edge" },
      { set: { D: 0, CLK: 1 }, expect: { Q: 1 }, note: "D changes while CLK is on" },
      { set: { D: 0, CLK: 0 }, expect: { Q: 1 }, note: "falling edge" },
      { set: { D: 0, CLK: 1 }, expect: { Q: 0 }, note: "store 0 again" },
      { set: { D: 1, CLK: 1 }, expect: { Q: 0 }, note: "D changes while CLK is on" },
    ],
    hints: [
      "Start with a D latch: it follows D while its enable input is on, and holds when it is off. Four NAND gates and a NOT make one.",
      "Use two latches in a row. The first is enabled while CLK is off (through a NOT), the second while CLK is on. Q comes from the second.",
    ],
  },
];

/** @param {string} id */
export function lessonById(id) {
  return LESSONS.find((l) => l.id === id);
}

/** Every input combination for a combinational lesson. @param {Lesson} lesson */
export function lessonRows(lesson) {
  const n = lesson.inputs.length;
  const rows = [];
  for (let r = 0; r < 1 << n; r++) {
    /** @type {Values} */
    const inputs = {};
    lesson.inputs.forEach((name, i) => (inputs[name] = (r >> (n - 1 - i)) & 1));
    rows.push({ inputs, expected: /** @type {(v: Values) => Values} */ (lesson.expect)(inputs) });
  }
  return rows;
}

/** @param {string} s */
const norm = (s) => s.trim().toLowerCase();

/**
 * Test a circuit against a lesson.
 * @param {Lesson} lesson @param {Circuit} circuit @param {ChipLib} lib
 * @returns {CheckResult}
 */
export function checkLesson(lesson, circuit, lib) {
  /** @type {string[]} */
  const problems = [];
  /** @type {Map<string, Part>} */
  const ins = new Map();
  /** @type {Map<string, Part>} */
  const outs = new Map();
  for (const p of circuit.parts) {
    if (!p.label) continue;
    if (isSource(p) && !ins.has(norm(p.label))) ins.set(norm(p.label), p);
    if (p.type === "light" && !outs.has(norm(p.label))) outs.set(norm(p.label), p);
  }
  for (const name of lesson.inputs) if (!ins.has(norm(name))) problems.push(`Add an input (switch) labelled ${name}.`);
  for (const name of lesson.outputs) if (!outs.has(norm(name))) problems.push(`Add a light labelled ${name}.`);
  const fail = (/** @type {string} */ summary) => ({ ok: false, summary, problems, failures: [], passed: 0, total: 0 });
  if (problems.length) return fail("Some inputs or outputs are missing.");

  let flat;
  try {
    flat = flatten(circuit, lib);
  } catch (err) {
    if (err instanceof CircuitError) return fail(err.message);
    throw err;
  }
  if (lesson.allowed) {
    const used = [...new Set(flat.gates.map((g) => g.kind))].filter((k) => !lesson.allowed?.includes(k));
    if (used.length) {
      const names = (/** @type {string[]} */ ks) => ks.map((k) => PARTS[k].name).join(", ");
      problems.push(`This challenge allows only ${names(lesson.allowed)} gates, but your circuit uses ${names(used)}.`);
      return fail("It uses gates this challenge doesn't allow.");
    }
  }
  if (flat.gates.length === 0 && lesson.allowed) {
    return fail("Build it with gates.");
  }

  const sim = new Simulator(flat);
  /** @param {Values} set */
  const apply = (set) => {
    for (const [name, v] of Object.entries(set)) sim.setSource(/** @type {Part} */ (ins.get(norm(name))).id, v);
    return sim.settle();
  };
  /** @param {Values} expected */
  const read = (expected) => {
    /** @type {Values} */
    const got = {};
    for (const name of Object.keys(expected)) got[name] = sim.pinValue(/** @type {Part} */ (outs.get(norm(name))).id, "a");
    return got;
  };
  /** @type {CheckResult["failures"]} */
  const failures = [];
  let passed = 0;
  let total = 0;
  let unstable = false;
  /** @param {Values} inputs @param {Values} expected @param {string} [note] */
  const compare = (inputs, expected, note) => {
    const res = apply(inputs);
    if (!res.stable) unstable = true;
    const got = read(expected);
    total++;
    if (res.stable && Object.keys(expected).every((k) => got[k] === expected[k])) passed++;
    else failures.push({ inputs, expected, got, ...(note ? { note } : {}) });
  };

  if (lesson.sequence) {
    sim.reset();
    for (const step of lesson.sequence) {
      if (step.expect) compare(step.set, step.expect, step.note);
      else apply(step.set);
    }
  } else {
    for (const row of lessonRows(lesson)) {
      sim.reset();
      compare(row.inputs, row.expected);
    }
  }
  if (unstable) problems.push("Part of the circuit keeps switching on and off and never settles.");
  const ok = failures.length === 0;
  const kind = lesson.sequence ? "steps" : "rows";
  return {
    ok,
    summary: ok ? `All ${total} ${kind} match. Well done!` : `${passed} of ${total} ${kind} match.`,
    problems,
    failures,
    passed,
    total,
  };
}

/**
 * A fresh canvas for a lesson: its inputs on the left, outputs on the right.
 * @param {Lesson} lesson
 * @returns {Circuit}
 */
export function lessonStarter(lesson) {
  /** @type {Part[]} */
  const parts = [];
  let n = 0;
  lesson.inputs.forEach((label, i) => parts.push({ id: `p${++n}`, type: "switch", x: 60, y: 60 + i * 80, label }));
  lesson.outputs.forEach((label, i) => parts.push({ id: `p${++n}`, type: "light", x: 640, y: 60 + i * 80, label }));
  return { parts, wires: [] };
}
