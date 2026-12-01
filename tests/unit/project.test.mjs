/* Gatehouse · © 2026 Silverlight DevTech. All rights reserved. */
// Checks on the project itself: versions agree, files carry the header,
// the offline copy is complete and every URL is relative.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const pkg = JSON.parse(read("package.json"));

/** First-party files, skipping git and anything gitignored that may exist locally. */
function files(dir = "") {
  const out = [];
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    if ([".git", ".claude", ".cert", "dist", "node_modules"].includes(e.name)) continue;
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(rel));
    else out.push(rel);
  }
  return out;
}

test("package.json, sw.js, the app and the changelog agree on the version", () => {
  const sw = read("sw.js").match(/const VERSION = "([^"]+)"/)?.[1];
  const app = read("src/ui/main.js").match(/export const VERSION = "([^"]+)"/)?.[1];
  const changelog = read("CHANGELOG.md").match(/^## (\S+) — \d{4}-\d{2}-\d{2}$/m)?.[1];
  assert.equal(sw, pkg.version);
  assert.equal(app, pkg.version);
  assert.equal(changelog, pkg.version);
  assert.ok(read("CHANGELOG.md").startsWith("# Changelog\n\n## "));
});

test("package.json: private, no dependencies", () => {
  assert.equal(pkg.name, "gatehouse");
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, "module");
  assert.equal(pkg.license, "UNLICENSED");
  assert.equal(pkg.author, "Silverlight DevTech");
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  for (const s of ["serve", "test", "typecheck"]) assert.ok(pkg.scripts[s], s);
});

test("every source file starts with the copyright header", () => {
  const header = "Gatehouse · © 2026 Silverlight DevTech. All rights reserved.";
  const checked = files().filter((f) => /\.(m?js|css|html|ps1|cmd|command|svg)$/.test(f) || [".gitignore", ".gitattributes"].includes(f));
  assert.ok(checked.length > 20);
  for (const f of checked) {
    const head = read(f).split("\n").slice(0, 3).join("\n");
    assert.ok(head.includes(header), f);
  }
});

test("the offline copy lists every app file, and they all exist", () => {
  const list = [...read("sw.js").matchAll(/^\s+"([^"]+)",$/gm)].map((m) => m[1]);
  for (const f of list) if (f !== "./") assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  for (const f of files("src")) assert.ok(list.includes(f), `${f} missing from sw.js`);
  for (const f of ["index.html", "manifest.webmanifest", "icons/icon.svg"]) assert.ok(list.includes(f), f);
});

test("URLs are relative, so the app works under /gatehouse/", () => {
  const html = read("index.html");
  for (const m of html.matchAll(/(?:src|href)="([^"]*)"/g)) assert.ok(!m[1].startsWith("/") && !/^https?:/.test(m[1]), m[1]);
  assert.match(html, /http-equiv="Content-Security-Policy" content="default-src 'self';/);
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  for (const icon of manifest.icons) assert.ok(!icon.src.startsWith("/"), icon.src);
  assert.match(read("src/ui/main.js"), /serviceWorker\.register\("sw\.js"\)/);
  assert.ok(fs.existsSync(path.join(ROOT, ".nojekyll")));
  // No fetches or imports from elsewhere in the app code.
  for (const f of files("src")) assert.doesNotMatch(read(f), /https?:\/\/(?!www\.w3\.org\/2000\/svg)/, f);
});
