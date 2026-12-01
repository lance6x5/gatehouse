/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Tiny in-page test harness. Results go to window.__testResults for
// scripts/test-browser.mjs, and to the page for manual runs.

/** @type {{ name: string, fn: () => unknown }[]} */
const queue = [];

/** @param {string} name @param {() => unknown} fn */
export function test(name, fn) {
  queue.push({ name, fn });
}

/** @param {unknown} cond @param {string} [msg] */
export function assert(cond, msg = "assertion failed") {
  if (!cond) throw new Error(msg);
}

export async function run() {
  /** @type {{ name: string, ok: boolean, detail?: string }[]} */
  const results = [];
  for (const t of queue) {
    try {
      // A test may return a string: shown as a note on a passing result.
      const note = await t.fn();
      results.push({ name: t.name, ok: true, ...(typeof note === "string" ? { detail: note } : {}) });
    } catch (err) {
      results.push({ name: t.name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }
  queue.length = 0;
  const out = document.getElementById("out");
  if (out) out.textContent = results.map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`).join("\n");
  /** @type {any} */ (window).__testResults = results;
  return results;
}

/** @param {number} ms */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Wait until a condition holds (or time out).
 * @template T @param {() => T} cond @param {string} what @param {number} [ms]
 * @returns {Promise<NonNullable<T>>}
 */
export async function waitFor(cond, what, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = cond();
    if (v) return /** @type {NonNullable<T>} */ (v);
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await sleep(25);
  }
}

/** Press a key on an element, as a keyboard user would. @param {Element} el @param {string} key */
export function press(el, key) {
  const opts = { key, bubbles: true, cancelable: true };
  el.dispatchEvent(new KeyboardEvent("keydown", opts));
  el.dispatchEvent(new KeyboardEvent("keyup", opts));
}
