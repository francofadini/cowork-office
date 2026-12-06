/*
 * x2t (ONLYOFFICE's converter, compiled to WebAssembly) in a worker.
 * Request:  {id, from: "doc.docx", to: "Editor.bin", data: Uint8Array, media?: {name: Uint8Array}}
 * Response: {id, ok: true, data: Uint8Array, media: {name: Uint8Array}, ms} or {id, ok: false, error}
 * "media" are the document's images: x2t writes them next to Editor.bin when opening,
 * and needs them there again when writing the docx/xlsx back.
 */
var ready = new Promise(function (resolve, reject) {
  self.Module = {
    onRuntimeInitialized: resolve,
    onAbort: reject,
    print: function () {},
    printErr: function (s) { console.debug("[x2t]", s); },
  };
});
importScripts("x2t.js");

var X;
ready.then(function () {
  X = self.Module;
  X.FS.mkdir("/w");
  X.FS.mkdir("/w/fonts");
  X.FS.mkdir("/w/themes");
  self.postMessage({ type: "x2t-ready" });
});

function wipe(dir) {
  X.FS.readdir(dir).forEach(function (f) {
    if (f === "." || f === "..") return;
    var p = dir + "/" + f;
    if (X.FS.isDir(X.FS.stat(p).mode)) { wipe(p); X.FS.rmdir(p); } else X.FS.unlink(p);
  });
}

function convert(req) {
  var t0 = performance.now();
  var job = "/w/job";
  if (X.FS.analyzePath(job).exists) { wipe(job); X.FS.rmdir(job); }
  X.FS.mkdir(job);
  X.FS.mkdir(job + "/media");
  var from = job + "/" + req.from;
  var to = job + "/" + req.to;
  X.FS.writeFile(from, req.data);
  Object.keys(req.media || {}).forEach(function (name) {
    X.FS.writeFile(job + "/media/" + name, req.media[name]);
  });
  X.FS.writeFile(job + "/params.xml",
    '<?xml version="1.0" encoding="utf-8"?><TaskQueueDataConvert>' +
    "<m_sFileFrom>" + from + "</m_sFileFrom><m_sFileTo>" + to + "</m_sFileTo>" +
    "<m_bIsNoBase64>true</m_bIsNoBase64><m_sFontDir>/w/fonts/</m_sFontDir><m_sThemeDir>/w/themes</m_sThemeDir>" +
    "</TaskQueueDataConvert>");
  var rc = X.ccall("main1", "number", ["string"], [job + "/params.xml"]);
  if (rc !== 0 || !X.FS.analyzePath(to).exists) throw new Error("x2t failed with code " + rc);
  var media = {};
  X.FS.readdir(job + "/media").forEach(function (f) {
    if (f !== "." && f !== "..") media[f] = X.FS.readFile(job + "/media/" + f);
  });
  return { data: X.FS.readFile(to), media: media, ms: Math.round(performance.now() - t0) };
}

self.onmessage = function (e) {
  var req = e.data;
  ready.then(function () {
    try {
      var r = convert(req);
      var transfer = [r.data.buffer].concat(Object.keys(r.media).map(function (k) { return r.media[k].buffer; }));
      self.postMessage({ id: req.id, ok: true, data: r.data, media: r.media, ms: r.ms }, transfer);
    } catch (err) {
      self.postMessage({ id: req.id, ok: false, error: String(err && err.message || err) });
    }
  });
};
