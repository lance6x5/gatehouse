/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// Small builders for test circuits.

/** A circuit builder: b.part("and"), b.wire(from, "y", to, "a"). */
export function builder() {
  const parts = [];
  const wires = [];
  let n = 0;
  return {
    parts,
    wires,
    /** @param {string} type @param {object} [extra] */
    part(type, extra = {}) {
      const p = { id: `p${++n}`, type, x: n * 20, y: n * 20, ...extra };
      parts.push(p);
      return p.id;
    },
    /** @param {string} from @param {string} fromPin @param {string} to @param {string} toPin */
    wire(from, fromPin, to, toPin) {
      wires.push({ id: `w${wires.length + 1}`, from: { part: from, pin: fromPin }, to: { part: to, pin: toPin } });
    },
    /** A labelled switch. @param {string} label */
    input(label) {
      return this.part("switch", { label });
    },
    /** A labelled light wired from (part, pin). @param {string} label @param {string} [from] @param {string} [pin] */
    output(label, from, pin = "y") {
      const id = this.part("light", { label });
      if (from) this.wire(from, pin, id, "a");
      return id;
    },
    /** A gate with inputs wired from [part, pin] pairs (or part ids, pin "y"). */
    gate(type, ...ins) {
      const id = this.part(type);
      const names = ["a", "b"];
      ins.forEach((src, i) => {
        const [p, pin] = Array.isArray(src) ? src : [src, "y"];
        this.wire(p, pin, id, names[i]);
      });
      return id;
    },
    circuit() {
      return { parts, wires };
    },
  };
}

/** Half adder chip definition built with gates. */
export function halfAdderCircuit() {
  const b = builder();
  const a = b.input("A");
  const bb = b.input("B");
  b.output("S", b.gate("xor", a, bb));
  b.output("C", b.gate("and", a, bb));
  return b.circuit();
}
