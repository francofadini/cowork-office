// Static server for the trial: node tools/serve.mjs [port] [dir] [prefix]
// With a prefix (e.g. /office-editor/x/) the site is only served below it, the way cowork serves it:
// a check that every URL the editor uses is relative.
// Serves precompressed .br/.gz siblings when the browser accepts them, and (test only)
// accepts POST /__save/<name> into ./out so saved files can be checked with Python.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const port = Number(process.argv[2] || 8461);
const root = path.resolve(process.argv[3] || "site");
const outDir = path.resolve("out");
const prefix = (process.argv[4] || "/").replace(/\/?$/, "/");
const types = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".gif": "image/gif", ".ico": "image/x-icon", ".woff": "font/woff", ".woff2": "font/woff2",
  ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8", ".xlsx": "application/octet-stream", ".docx": "application/octet-stream",
};
const stats = { requests: 0, bytes: 0 };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  if (!url.pathname.startsWith(prefix)) { res.statusCode = 404; res.end("not found"); console.log("404 outside prefix", url.pathname); return; }
  url.pathname = "/" + url.pathname.slice(prefix.length);
  if (req.method === "POST" && url.pathname.startsWith("/__save/")) {
    const name = path.basename(decodeURIComponent(url.pathname.slice(8)));
    fs.mkdirSync(outDir, { recursive: true });
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => { fs.writeFileSync(path.join(outDir, name), Buffer.concat(chunks)); res.end("ok"); });
    return;
  }
  if (url.pathname === "/__stats") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(stats)); return; }
  if (url.pathname === "/__stats/reset") { stats.requests = 0; stats.bytes = 0; res.end("ok"); return; }
  // /c<N>/... is the same site under a fresh URL: a way to measure a cold (uncached) open.
  const pathname = url.pathname.replace(/^\/c\d+(?=\/)/, "");
  let file = path.join(root, decodeURIComponent(pathname));
  if (!file.startsWith(root)) { res.statusCode = 403; res.end(); return; }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  if (!fs.existsSync(file)) { res.statusCode = 404; res.end("not found"); console.log("404", pathname); return; }
  const accept = String(req.headers["accept-encoding"] || "");
  let send = file;
  if (/\bbr\b/.test(accept) && fs.existsSync(file + ".br")) { send = file + ".br"; res.setHeader("content-encoding", "br"); }
  else if (/\bgzip\b/.test(accept) && fs.existsSync(file + ".gz")) { send = file + ".gz"; res.setHeader("content-encoding", "gzip"); }
  res.setHeader("content-type", types[path.extname(file).toLowerCase()] || "application/octet-stream");
  res.setHeader("vary", "accept-encoding");
  // The engine files never change for a given build: let the browser keep them.
  const immutable = file.startsWith(path.join(root, "eo") + path.sep) || /x2t\.(js|wasm)$/.test(file);
  res.setHeader("cache-control", immutable ? "public, max-age=86400" : "no-cache");
  const size = fs.statSync(send).size;
  res.setHeader("content-length", size);
  stats.requests++; stats.bytes += size;
  fs.createReadStream(send).pipe(res);
}).listen(port, "0.0.0.0", () => console.log(`serving ${root} on http://0.0.0.0:${port}${prefix}`));
