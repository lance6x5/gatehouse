# Changelog

## 0.2.0 — 2026-12-11
- A new look: the electronics bench. In the light theme you build on a white breadboard, with its hole grid and red and blue power rails along the top and bottom; in the dark theme the same bench sits on a grey-blue anti-static mat at night.
- Gates are now small black chips with silver pin legs, a pin-1 notch and their symbol and name printed in silkscreen. Switches are blue slide switches, buttons are tactile switches, clocks are crystal cans, and lights are LEDs that glow red when their input is on.
- Wires look like jumper wires in standard colours (copper at night). A wire that is on is still thick and solid, now with a lit core; a wire that is off is still thin and dashed.
- The truth table is printed like a component datasheet, with Inputs and Outputs headings and a small lit LED beside every 1. Lessons are numbered like lab experiments, and passing one flashes a status LED.
- Toolbar buttons have drawn icons, and the Step mode and Run clock toggles carry an indicator LED that lights while they are on.
- New bundled fonts (Chakra Petch, IBM Plex Sans and Martian Mono), stored with the app so it still works offline. Their licence is in THIRD-PARTY-NOTICES.md.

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
