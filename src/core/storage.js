/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Circuit files: JSON with the chips they use, checked on the way in, and a
// compressed form for share links (everything lives in the URL's #hash, so
// nothing is sent anywhere).

import { PARTS, layoutOf } from "./parts.js";

/** @typedef {import("./parts.js").Circuit} Circuit */
/** @typedef {import("./parts.js").ChipLib} ChipLib */
/** @typedef {import("./parts.js").ChipDef} ChipDef */
/** @typedef {import("./parts.js").Part} Part */
/** @typedef {import("./parts.js").Wire} Wire */
/** @typedef {{ circuit: Circuit, chips: ChipLib }} Doc */

export const FORMAT = "gatehouse-circuit";
export const FORMAT_VERSION = 1;
const MAX_PARTS = 5000;
const MAX_CHIPS = 200;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * The chips a circuit uses, including chips used inside those chips.
 * @param {Circuit} circuit @param {ChipLib} lib
 * @returns {ChipLib}
 */
export function usedChips(circuit, lib) {
  /** @type {ChipLib} */
  const out = {};
  const todo = [circuit];
  while (todo.length) {
    const c = /** @type {Circuit} */ (todo.pop());
    for (const p of c.parts) {
      if (p.type !== "chip" || !p.chip || out[p.chip] || !lib[p.chip]) continue;
      out[p.chip] = lib[p.chip];
      todo.push(lib[p.chip].circuit);
    }
  }
  return out;
}

/** @param {Circuit} circuit @param {ChipLib} lib */
export function toDoc(circuit, lib) {
  return { format: FORMAT, version: FORMAT_VERSION, circuit: cleanCircuit(circuit), chips: usedChips(circuit, lib) };
}

/** @param {Circuit} circuit @param {ChipLib} lib */
export function toJSON(circuit, lib) {
  return JSON.stringify(toDoc(circuit, lib), null, 1);
}

/** @param {Circuit} c @returns {Circuit} */
function cleanCircuit(c) {
  return {
    parts: c.parts.map((p) => {
      /** @type {Part} */
      const q = { id: p.id, type: p.type, x: p.x, y: p.y };
      if (p.label) q.label = p.label;
      if (p.on) q.on = true;
      if (p.chip) q.chip = p.chip;
      return q;
    }),
    wires: c.wires.map((w) => ({ id: w.id, from: { ...w.from }, to: { ...w.to } })),
  };
}

/** @param {unknown} x @returns {x is Record<string, any>} */
const isObj = (x) => typeof x === "object" && x !== null && !Array.isArray(x);

/**
 * Check and clean a circuit from outside. Bad wires are dropped; anything
 * else wrong throws an Error with a message for people.
 * @param {unknown} raw @param {ChipLib} lib chips the circuit may use
 * @returns {Circuit}
 */
export function parseCircuit(raw, lib) {
  if (!isObj(raw) || !Array.isArray(raw.parts) || !Array.isArray(raw.wires)) throw new Error("This isn't a circuit.");
  if (raw.parts.length > MAX_PARTS) throw new Error("This circuit is too big.");
  /** @type {Part[]} */
  const parts = [];
  const ids = new Set();
  for (const p of raw.parts) {
    if (!isObj(p) || typeof p.id !== "string" || !ID.test(p.id) || ids.has(p.id)) throw new Error("A part has a missing or repeated id.");
    if (typeof p.type !== "string" || !(p.type === "chip" || PARTS[p.type])) throw new Error(`Unknown part type "${String(p.type)}".`);
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || Math.abs(p.x) > 1e6 || Math.abs(p.y) > 1e6) throw new Error("A part has a bad position.");
    /** @type {Part} */
    const q = { id: p.id, type: p.type, x: Math.round(p.x), y: Math.round(p.y) };
    if (typeof p.label === "string" && p.label.trim()) q.label = p.label.trim().slice(0, 24);
    if (p.on === true && p.type === "switch") q.on = true;
    if (p.type === "chip") {
      if (typeof p.chip !== "string" || !lib[p.chip]) throw new Error("The circuit uses a chip that isn't included.");
      q.chip = p.chip;
    }
    ids.add(p.id);
    parts.push(q);
  }
  const byId = new Map(parts.map((p) => [p.id, p]));
  /** @type {Wire[]} */
  const wires = [];
  const wireIds = new Set();
  const taken = new Set();
  for (const w of raw.wires) {
    if (!isObj(w) || !isObj(w.from) || !isObj(w.to) || typeof w.id !== "string" || !ID.test(w.id) || wireIds.has(w.id)) continue;
    const from = byId.get(w.from.part);
    const to = byId.get(w.to.part);
    if (!from || !to) continue;
    if (!layoutOf(from, lib).outputs.some((q) => q.name === w.from.pin)) continue;
    if (!layoutOf(to, lib).inputs.some((q) => q.name === w.to.pin)) continue;
    const key = `${to.id}:${w.to.pin}`;
    if (taken.has(key)) continue; // one wire per input
    taken.add(key);
    wireIds.add(w.id);
    wires.push({ id: w.id, from: { part: from.id, pin: w.from.pin }, to: { part: to.id, pin: w.to.pin } });
  }
  return { parts, wires };
}

/**
 * Chips in dependency order are not required: all are checked together.
 * @param {unknown} raw
 * @returns {ChipLib}
 */
export function parseChips(raw) {
  if (raw === undefined) return {};
  if (!isObj(raw)) throw new Error("The chip list is damaged.");
  const entries = Object.entries(raw);
  if (entries.length > MAX_CHIPS) throw new Error("Too many chips.");
  /** @type {ChipLib} */
  const lib = {};
  // Interfaces first, so chips can refer to each other in any order.
  for (const [id, c] of entries) {
    if (!ID.test(id) || !isObj(c) || c.id !== id || typeof c.name !== "string") throw new Error("A chip is damaged.");
    const names = (/** @type {unknown} */ a) =>
      Array.isArray(a) && a.every((s) => typeof s === "string" && s.length <= 24) && new Set(a).size === a.length;
    if (!names(c.inputs) || !names(c.outputs)) throw new Error(`The chip "${c.name}" has bad pins.`);
    lib[id] = { id, name: c.name.slice(0, 40), inputs: [...c.inputs], outputs: [...c.outputs], circuit: { parts: [], wires: [] } };
  }
  for (const [id, c] of entries) lib[id].circuit = parseCircuit(/** @type {any} */ (c).circuit, lib);
  return lib;
}

/**
 * @param {unknown} raw parsed JSON
 * @returns {Doc}
 */
export function parseDoc(raw) {
  if (!isObj(raw) || raw.format !== FORMAT) throw new Error("This isn't a Gatehouse circuit file.");
  if (typeof raw.version !== "number" || raw.version > FORMAT_VERSION) throw new Error("This file is from a newer version of Gatehouse.");
  const chips = parseChips(raw.chips);
  return { circuit: parseCircuit(raw.circuit, chips), chips };
}

/** @param {string} text */
export function fromJSON(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  return parseDoc(raw);
}

/** @param {Uint8Array} bytes */
function toBase64Url(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** @param {string} s */
function fromBase64Url(s) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

/** @param {Uint8Array} bytes @param {CompressionStream | DecompressionStream} stream */
async function pipe(bytes, stream) {
  const body = new Blob([/** @type {BlobPart} */ (/** @type {unknown} */ (bytes))]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

/**
 * The hash part of a share link (without "#").
 * @param {Circuit} circuit @param {ChipLib} lib
 */
export async function encodeHash(circuit, lib) {
  const json = new TextEncoder().encode(JSON.stringify(toDoc(circuit, lib)));
  return "c=" + toBase64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

/**
 * @param {string} hash with or without "#"
 * @returns {Promise<Doc | null>} null when the hash holds no circuit
 */
export async function decodeHash(hash) {
  const m = hash.replace(/^#/, "").match(/(?:^|&)c=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  let text;
  try {
    text = new TextDecoder().decode(await pipe(fromBase64Url(m[1]), new DecompressionStream("deflate-raw")));
  } catch {
    throw new Error("This share link is damaged or incomplete.");
  }
  return fromJSON(text);
}
