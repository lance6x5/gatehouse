# Gatehouse

Learn digital logic by building it. Drag gates onto a canvas, wire them up and watch signals flow,
from a single gate to a 4-bit adder and a flip-flop. Part of the Learn collection from Silverlight DevTech.

Use it online: https://lance6x5.github.io/gatehouse/

## What it does

- **Editor.** Switches, buttons, clocks, lights, a 7-segment display and AND, OR, NOT, NAND, NOR, XOR,
  XNOR and buffer gates. Drag parts from the list (or press Enter on one to add it), drag from pin to pin to
  wire, drag to move, Delete to remove. Wheel or pinch to zoom; drag empty space with a finger, the middle
  mouse button or Space held down to pan; drag empty space with the mouse to select an area. Undo and redo,
  everything snaps to a grid. Wires that are on are thick and solid; wires that are off are thin and dashed.
- **Simulation.** Event-driven, with one unit of delay per gate, and deterministic: the same circuit always
  does the same thing. Feedback circuits such as latches settle into a stable state; a circuit that never
  settles (a NOT gate feeding itself) is reported and highlighted. Step mode moves signals one gate per
  step. Clocks run at 0.5 to 10 Hz.
- **Truth table.** Generated for the circuit's labelled switches and lights (up to 8 inputs), with a
  simplified sum-of-products expression for each output.
- **Custom chips.** Label a circuit's switches and lights, select it, and choose Make chip. The labels become
  the chip's pins. Chips can contain chips.
- **Lessons.** Eleven short challenges with hints, each checked against a target truth table (or, for
  latches and flip-flops, a sequence of steps).
- **Saving and sharing.** The current circuit is kept in the browser. Files lets you save named circuits,
  export and import JSON files, and make a share link; the link holds the whole circuit (compressed) in its
  `#` part, so nothing is uploaded anywhere.
- **Offline and installable.** A service worker keeps a copy of the app, and the manifest lets the browser
  install it.

### Keyboard

| Where | Key | Does |
| --- | --- | --- |
| Parts list | Enter | Add the part to the middle of the canvas |
| Canvas | Tab / Shift+Tab | Move between parts and their pins |
| A pin | Enter or Space | Start a wire; on a second pin, connect |
| A pin | Delete | Remove the wires on that pin |
| A part | Arrow keys (Shift: bigger steps) | Move the selection |
| A part | Enter or Space | Flip a switch or clock; hold for a button |
| A part | Delete | Delete the selection |
| A part | F2 | Rename (edit its label) |
| Canvas | + / − / 0 | Zoom in, zoom out, fit |
| Canvas | Arrow keys | Pan |
| Canvas | S | Step (in step mode) |
| Anywhere | Ctrl+Z, Ctrl+Y (or Ctrl+Shift+Z) | Undo, redo |
| Canvas | Ctrl+A, Escape | Select all, cancel / clear the selection |

The Circuit list tab describes every part, its value and its connections, for screen readers.

## Run it locally

You need [Node.js](https://nodejs.org/) 22 or later. There is nothing to install: no packages, no build step.

- **Windows:** double-click `start.cmd`. Without Node it falls back to a PowerShell server built into Windows.
- **Mac or Linux:** double-click `start.command` (or run `./start.command`).
- **Any system:** `node scripts/serve.mjs` and open http://localhost:5190/

`node scripts/serve.mjs --port=5191` picks another port, and `node scripts/serve.mjs --base=/gatehouse/`
serves the app under a sub-path the way GitHub Pages does (http://localhost:5190/gatehouse/).

Opening `index.html` straight from the folder doesn't work: browsers don't run module scripts from
`file://` pages.

## Test

```
node --test "tests/unit/*.test.mjs"   # or: npm test
node scripts/typecheck.mjs            # JSDoc type check, using the TypeScript inside VS Code
node scripts/test-browser.mjs         # headless Chrome or Edge, with the app under /gatehouse/
```

The unit tests cover every gate's truth table, propagation order and determinism, an SR latch, a D
flip-flop, oscillation detection, chips (half adder to full adder to a 4-bit adder, all 512 input
combinations), truth tables and expressions, every lesson's checker, and JSON and share-link round trips.
The browser test places and wires parts with the keyboard and a pointer, flips inputs, completes a lesson,
checks for 404s and console errors, and then reloads with the server stopped to check offline use.

## How it's built

Plain ES modules with `// @ts-check` and JSDoc types; no frameworks, packages or build step, and no
network requests at runtime (a Content Security Policy allows only the app's own files).

- `src/core/` has no DOM code: `parts.js` (parts and pins), `sim.js` (flattening chips into gates, and the
  simulator), `analyze.js` (truth tables, Quine-McCluskey minimisation), `lessons.js`, `chips.js` and
  `storage.js` (JSON files and share links).
- `src/ui/` draws the circuit in SVG (`symbols.js`, `canvas.js`) and runs the panels (`main.js`).
- `sw.js` is the offline copy. Its `VERSION` and the one in `src/ui/main.js` match `package.json`; a test
  checks they agree.

## Licence

© 2026 Silverlight DevTech. All rights reserved. See [LICENSE](LICENSE).
