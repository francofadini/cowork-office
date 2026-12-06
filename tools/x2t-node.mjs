// Runs the x2t WebAssembly converter in Node: node x2t-node.mjs <x2t dir> <input> <output>
// Used only to check that x2t works and to test round trips outside the browser.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const [dir, input, output] = process.argv.slice(2);
const require = createRequire(import.meta.url);
globalThis.require = require;
globalThis.__dirname = dir;
globalThis.__filename = path.join(dir, "x2t.js");
const ready = new Promise((resolve) => {
  globalThis.Module = {
    wasmBinary: fs.readFileSync(path.join(dir, "x2t.wasm")),
    onRuntimeInitialized: resolve,
    print: (s) => console.log("[x2t]", s),
    printErr: (s) => console.log("[x2t err]", s),
  };
});
vm.runInThisContext(fs.readFileSync(path.join(dir, "x2t.js"), "utf8"), { filename: "x2t.js" });
await ready;
const X = globalThis.Module;
const FS = X.FS;
FS.mkdir("/w");
FS.mkdir("/w/media");
FS.mkdir("/w/fonts");
const from = "/w/" + path.basename(input);
const to = "/w/" + path.basename(output);
FS.writeFile(from, fs.readFileSync(input));
FS.writeFile(
  "/w/params.xml",
  `<?xml version="1.0" encoding="utf-8"?><TaskQueueDataConvert><m_sFileFrom>${from}</m_sFileFrom><m_sFileTo>${to}</m_sFileTo><m_bIsNoBase64>true</m_bIsNoBase64><m_sFontDir>/w/fonts/</m_sFontDir><m_sThemeDir>/w/themes</m_sThemeDir></TaskQueueDataConvert>`,
);
const t = performance.now();
const rc = X.ccall("main1", "number", ["string"], ["/w/params.xml"]);
console.log("rc", rc, "ms", Math.round(performance.now() - t));
fs.writeFileSync(output, FS.readFile(to));
console.log("media:", FS.readdir("/w/media"));
console.log("wrote", output, fs.statSync(output).size);
