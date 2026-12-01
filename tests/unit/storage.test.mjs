/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeHash, encodeHash, fromJSON, toJSON, usedChips } from "../../src/core/storage.js";
import { makeChip } from "../../src/core/chips.js";
import { truthTable } from "../../src/core/analyze.js";
import { builder, halfAdderCircuit } from "./helpers.mjs";

function sample() {
  const lib = {};
  const half = makeChip(halfAdderCircuit(), null, "Half adder", lib);
  lib[half.id] = half;
  const unused = makeChip(halfAdderCircuit(), null, "Spare", lib);
  lib[unused.id] = unused;
  const b = builder();
  const a = b.input("A");
  const c = b.part("switch", { label: "B", on: true });
  const chip = b.part("chip", { chip: half.id });
  b.wire(a, "y", chip, "A");
  b.wire(c, "y", chip, "B");
  b.output("S", chip, "S");
  b.output("C", chip, "C");
  return { circuit: b.circuit(), lib, half, unused };
}

test("JSON round trip keeps the circuit and only the chips it uses", () => {
  const { circuit, lib, half, unused } = sample();
  const doc = fromJSON(toJSON(circuit, lib));
  assert.deepEqual(doc.circuit, circuit);
  assert.deepEqual(Object.keys(doc.chips), [half.id]);
  assert.ok(!(unused.id in doc.chips));
  assert.deepEqual(truthTable(doc.circuit, doc.chips), truthTable(circuit, lib));
});

test("URL hash round trip", async () => {
  const { circuit, lib } = sample();
  const hash = await encodeHash(circuit, lib);
  assert.match(hash, /^c=[A-Za-z0-9_-]+$/);
  const doc = await decodeHash("#" + hash);
  assert.ok(doc);
  assert.deepEqual(doc.circuit, circuit);
  assert.deepEqual(doc.chips, usedChips(circuit, lib));
  assert.equal(await decodeHash("#nothing-here"), null);
  await assert.rejects(decodeHash("#c=AAAA"), /damaged/);
});

test("a big circuit compresses well in a share link", async () => {
  const b = builder();
  let prev = b.input("A");
  for (let i = 0; i < 200; i++) prev = b.gate("not", prev);
  const json = toJSON(b.circuit(), {});
  const hash = await encodeHash(b.circuit(), {});
  assert.ok(hash.length < json.length / 3, `${hash.length} vs ${json.length}`);
});

test("imports are checked", () => {
  assert.throws(() => fromJSON("not json"), /valid JSON/);
  assert.throws(() => fromJSON('{"format":"other"}'), /isn't a Gatehouse/);
  const base = { format: "gatehouse-circuit", version: 1, chips: {} };
  assert.throws(() => fromJSON(JSON.stringify({ ...base, version: 99, circuit: { parts: [], wires: [] } })), /newer/);
  assert.throws(() => fromJSON(JSON.stringify({ ...base, circuit: { parts: [{ id: "p1", type: "rocket", x: 0, y: 0 }], wires: [] } })), /Unknown part/);
  assert.throws(() => fromJSON(JSON.stringify({ ...base, circuit: { parts: [{ id: "p1", type: "chip", chip: "nope", x: 0, y: 0 }], wires: [] } })), /chip/);
  // Wires to missing parts or pins are dropped, not fatal; so is a second wire into one input.
  const doc = fromJSON(
    JSON.stringify({
      ...base,
      circuit: {
        parts: [
          { id: "p1", type: "switch", x: 0, y: 0, label: "  A  " },
          { id: "p2", type: "light", x: 100, y: 0 },
        ],
        wires: [
          { id: "w1", from: { part: "p1", pin: "y" }, to: { part: "p2", pin: "a" } },
          { id: "w2", from: { part: "p1", pin: "y" }, to: { part: "p2", pin: "a" } },
          { id: "w3", from: { part: "p1", pin: "y" }, to: { part: "p9", pin: "a" } },
          { id: "w4", from: { part: "p2", pin: "a" }, to: { part: "p1", pin: "y" } },
        ],
      },
    }),
  );
  assert.equal(doc.circuit.wires.length, 1);
  assert.equal(doc.circuit.parts[0].label, "A");
});
