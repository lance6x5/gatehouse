# Changelog

## 0.1.2 — 2026-12-01
- Every version is now tagged on GitHub (v0.1.2 and on) and has a release, so the version history is easy to browse.

## 0.1.1 — 2026-11-30
- Published online at https://lance6x5.github.io/gatehouse/ (GitHub Pages), as well as running from this folder.
- The source is kept on GitHub and synced automatically after every change.

## 0.1.0 — 2026-11-30
- First version: a canvas for building logic circuits from switches, buttons, clocks, lights, a 7-segment display and AND, OR, NOT, NAND, NOR, XOR, XNOR and buffer gates, with live wire values you can see without relying on colour.
- Signals move one gate delay at a time. Latches such as an SR latch made from NOR gates settle into a stable state; circuits that never settle, like a NOT gate feeding itself, are reported instead of freezing the page. Step mode shows a signal travel gate by gate, and clocks run at an adjustable speed.
- Truth tables and simplified Boolean expressions for the current circuit, for up to 8 inputs.
- Custom chips: save part of a circuit as a reusable part with named pins, then build bigger chips from it (half adder, full adder, 4-bit adder).
- Eleven guided challenges, from lighting a lamp to a 4-bit adder, an SR latch and a D flip-flop, each checked against its target with hints.
- Circuits are saved in the browser, can be exported and imported as JSON files, and can be shared as a link that carries the whole circuit in the address itself.
- Works offline and can be installed as an app. Mouse, touch and keyboard all work, including placing parts and wiring pins from the keyboard, and a text list of the circuit for screen readers.
