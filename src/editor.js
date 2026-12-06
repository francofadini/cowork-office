/*
 * Euro-Office (ONLYOFFICE) editors with no Document Server.
 *
 * Embedding contract (postMessage, this page inside an <iframe>):
 *   URL      editor.html?kind=cell|word&name=<file name>[&lang=en|es][&ui=full][&autosave=<ms>][&user=<name>]
 *   parent → {type:"open", bytes:ArrayBuffer, name}   open (or reopen) a file
 *   parent → {type:"flush"}                           save now if there are unsaved edits
 *   parent → {type:"appearance", vars:{...}}          the embedder's theme colours for the controls
 *                                                     (cowork's theme variables, see README); any time
 *   editor → {type:"loaded"}                          the page listens (send "open" now)
 *   editor → {type:"ready", timings}                  the document is open and editable
 *   editor → {type:"save", bytes:ArrayBuffer, name}   a real .xlsx/.docx with the current content
 *   editor → {type:"dirty"}                           there are edits not saved yet (sent again right
 *                                                     after a "save" if edits arrived during it)
 *   editor → {type:"error", message}
 * Saves happen on their own ~1 s after the last edit, and at once on Ctrl/Cmd+S.
 */
(function () {
  "use strict";
  var qs = new URLSearchParams(location.search);
  var kind = qs.get("kind") === "word" ? "word" : "cell";
  var lang = qs.get("lang") || "en";
  var name = qs.get("name") || (kind === "word" ? "Document.docx" : "Workbook.xlsx");
  var CSS_VERSION = 13;
  var AUTOSAVE_MS = Number(qs.get("autosave") || 1000);

  var parentWin = window.parent !== window ? window.parent : null;
  function post(msg, transfer) {
    if (parentWin) parentWin.postMessage(msg, "*", transfer || []);
    window.dispatchEvent(new CustomEvent("eo-host", { detail: msg }));
  }

  // ---- x2t in a worker -------------------------------------------------------------
  var worker = new Worker("x2t/x2t-worker.js");
  var nextId = 1;
  var pending = {};
  worker.onmessage = function (e) {
    var m = e.data;
    if (m.type === "x2t-ready") { timings.x2tReady = Math.round(performance.now()); return; }
    var p = pending[m.id];
    if (!p) return;
    delete pending[m.id];
    m.ok ? p.resolve(m) : p.reject(new Error(m.error));
  };
  function convert(from, to, data, media) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending[id] = { resolve: resolve, reject: reject };
      worker.postMessage({ id: id, from: from, to: to, data: data, media: media || {} });
    });
  }

  // ---- the document being edited ---------------------------------------------------
  var timings = {};
  var docEditor = null;
  var socket = null;
  var urls = {};        // "Editor.bin" / "media/x.png" → blob: URL handed to the editor
  var media = {};       // "x.png" → bytes, needed again by x2t when saving
  var openSeq = 0;
  var dirty = false;
  var saveTimer = null;
  var saving = null;

  function ext() { var m = /\.([a-z0-9]+)$/i.exec(name); return m ? m[1].toLowerCase() : (kind === "word" ? "docx" : "xlsx"); }
  function setUrl(key, bytes, type) {
    if (urls[key]) URL.revokeObjectURL(urls[key]);
    urls[key] = URL.createObjectURL(new Blob([bytes], { type: type || "application/octet-stream" }));
    return urls[key];
  }

  function open(bytes, newName) {
    var seq = ++openSeq;
    if (newName) name = newName;
    timings = { x2tReady: timings.x2tReady, openStart: Math.round(performance.now()) };
    clearTimeout(saveTimer);
    dirty = false;
    return convert("doc." + ext(), "Editor.bin", new Uint8Array(bytes)).then(function (r) {
      if (seq !== openSeq) return;
      timings.converted = Math.round(performance.now());
      timings.x2tOpenMs = r.ms;
      Object.keys(urls).forEach(function (k) { URL.revokeObjectURL(urls[k]); });
      urls = {};
      media = r.media;
      setUrl("Editor.bin", r.data);
      Object.keys(media).forEach(function (f) { setUrl("media/" + f, media[f]); });
      createEditor();
    }).catch(function (err) {
      console.error(err);
      post({ type: "error", message: "Could not open the file: " + err.message });
    });
  }

  function createEditor() {
    if (docEditor) { try { docEditor.destroyEditor(); } catch (e) { /* already gone */ } docEditor = null; socket = null; }
    var holder = document.getElementById("editor");
    holder.innerHTML = '<div id="placeholder"></div>';
    var small = qs.get("ui") !== "full";
    var customization = small ? {
      compactHeader: true,
      compactToolbar: qs.get("compact") === "1",
      toolbarHideFileName: true,
      hideRulers: true,
      hideRightMenu: true,
      integrationMode: "embed",
      uiTheme: "theme-light",
      zoom: kind === "word" ? -2 : 100, // -2 = fit to width
      unit: "cm",
      autosave: true,
      forcesave: false,
      chat: false,
      comments: false,
      plugins: false,
      macros: false,
      help: false,
      feedback: { visible: false },
      goback: false,
      close: { visible: false },
      about: true,
      mentionShare: false,
      suggestFeature: false,
      features: {
        spellcheck: { mode: false, change: false },
        tabStyle: { mode: "line", change: false },
        tabBackground: { mode: "toolbar", change: false },
        featuresTips: false,
        roles: false,
      },
      review: { hideReviewDisplay: true, showReviewChanges: false, trackChanges: false },
      layout: {
        toolbar: {
          file: qs.get("filetab") === "1" ? { close: false, settings: false, info: false, save: false } : false,
          home: { mailmerge: false },
          insert: false,
          layout: false,
          references: false,
          collaboration: false,
          draw: false,
          protect: false,
          plugins: false,
          view: false,
          save: false,
        },
        header: { users: false, save: false, editMode: false, user: false },
        leftMenu: { mode: false, navigation: false, spellcheck: false },
        rightMenu: { mode: false },
        statusBar: kind === "word" ? false : { actionStatus: false },
      },
      showVerticalScroll: true,
      showHorizontalScroll: true,
      font: { name: "Inter, -apple-system, Segoe UI, sans-serif", size: "12px" },
    } : { uiTheme: "theme-light", autosave: true };

    docEditor = new DocsAPI.DocEditor("placeholder", {
      type: "desktop",
      width: "100%",
      height: "100%",
      documentType: kind,
      document: {
        fileType: ext(),
        key: "local-" + Date.now() + "-" + openSeq,
        title: name,
        url: new URL("not-used/" + encodeURIComponent(name), location.href).href,
        permissions: { edit: true, download: false, print: false, review: false, comment: false, chat: false, protect: false, copy: true, fillForms: false, modifyFilter: true },
      },
      editorConfig: {
        mode: "edit",
        lang: lang,
        user: { id: "local-user", name: qs.get("user") || "Me" },
        coEditing: { mode: "fast", change: false },
        customization: customization,
      },
      events: {
        onAppReady: function () {
          timings.appReady = Math.round(performance.now());
          if (small) injectInnerCss();
        },
        onDocumentReady: function () {
          timings.documentReady = Math.round(performance.now());
          timings.openMs = timings.documentReady - timings.openStart;
          hookEditorFrame();
          var w = innerWindow();
          if (small && w && w.document.getElementById("eo-inner-css")) refitToolbar(w);
          post({ type: "ready", timings: timings, name: name });
        },
        onError: function (e) { post({ type: "error", message: "The editor reported an error", detail: e && e.data }); },
      },
    });
  }

  // Trims the editor's own interface further than its settings allow (see editor-inner.css).
  function injectInnerCss() {
    var w = innerWindow();
    if (!w || w.document.getElementById("eo-inner-css")) return;
    w.document.documentElement.setAttribute("data-eo-kind", kind);
    applyAppearance(w.document);
    var link = w.document.createElement("link");
    link.id = "eo-inner-css";
    link.rel = "stylesheet";
    link.href = new URL("editor-inner.css?v=" + CSS_VERSION, location.href).href;
    link.onload = function () {
      var status = w.document.getElementById("statusbar");
      // The document editor keeps an empty status strip even with statusBar off.
      if (kind === "word" && status) status.style.display = "none";
      var h = status && status.offsetParent ? status.offsetHeight : 0;
      w.document.documentElement.style.setProperty("--eo-status", h + "px");
      applySkin(w);
      w.dispatchEvent(new w.Event("resize"));
      refitToolbar(w);
    };
    w.document.head.appendChild(link);
  }

  // The toolbar moves the buttons that do not fit into a "more" menu, measured before editor-inner.css
  // applies (when it is several times wider). It only brings them back when the frame grows, so without
  // this a reopen could leave align, sum and filter hidden in a menu nobody sees.
  function refitToolbar(w) {
    var app = w.SSE || w.DE;
    var ctrl = app && app.getController && app.getController("Toolbar");
    var view = ctrl && ctrl.toolbar;
    if (!view || !view.$panels || !view.moveAllFromMoreButton) return;
    var tab = view.$panels.filter(".active").attr("data-tab");
    if (!tab) return;
    view.moveAllFromMoreButton(tab);
    view.processPanelVisible(null, true);
  }

  // The grid and scroll bars are drawn by the engine, which read the theme colours before
  // editor-inner.css existed: hand it the canvas colours that file sets.
  var SKIN_TOKENS = ["canvas-background", "canvas-page-border", "canvas-cell-title-background",
    "canvas-cell-title-background-hover", "canvas-cell-title-background-selected", "canvas-cell-title-border",
    "canvas-cell-title-border-hover", "canvas-cell-title-border-selected", "canvas-cell-title-text",
    "canvas-select-all-icon", "canvas-scroll-thumb", "canvas-scroll-thumb-hover", "canvas-scroll-thumb-pressed",
    "canvas-scroll-thumb-border", "canvas-scroll-thumb-border-hover", "canvas-scroll-thumb-border-pressed",
    "canvas-scroll-arrow", "canvas-scroll-arrow-hover", "canvas-scroll-arrow-pressed", "canvas-scroll-thumb-target",
    "canvas-scroll-thumb-target-hover", "canvas-scroll-thumb-target-pressed", "background-normal", "background-toolbar"];
  function applySkin(w) {
    var api = w.editor || (w.Asc && w.Asc.editor);
    if (!api || !api.asc_setSkin) return;
    var style = w.getComputedStyle(w.document.body);
    // Always the light skin: a dark one would paint the cells and the page dark too.
    var skin = { name: "theme-light", type: "light" };
    SKIN_TOKENS.forEach(function (t) { var v = toEngineColor(style.getPropertyValue("--" + t).trim()); if (v) skin[t] = v; });
    try { api.asc_setSkin(skin); } catch (e) { console.warn("skin", e); }
  }

  // The engine reads only #rrggbb and rgb()/rgba(); cowork's colours may be oklch() or color-mix().
  var probe = null;
  function toEngineColor(color) {
    if (!color || !CSS.supports("color", color)) return color;
    probe = probe || document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = color;
    probe.fillRect(0, 0, 1, 1);
    var d = probe.getImageData(0, 0, 1, 1).data;
    if (d[3] < 255) return "rgba(" + d[0] + "," + d[1] + "," + d[2] + "," + (d[3] / 255).toFixed(3) + ")";
    return "#" + [d[0], d[1], d[2]].map(function (n) { return (n < 16 ? "0" : "") + n.toString(16); }).join("");
  }

  // ---- cowork's colours ("appearance") -------------------------------------------------
  // The names of cowork's theme variables the editor paints its controls with; each lands on the
  // editor's pages as --cw-<name>, read by editor.css and editor-inner.css.
  var APPEARANCE_VARS = ["background", "foreground", "muted-foreground", "border", "input", "accent",
    "primary", "primary-foreground", "popover", "popover-foreground", "font-sans"];
  var appearance = {};
  // The same colours again change nothing (no restyle, no redraw). A reopen still gets them:
  // injectInnerCss applies the current ones to the new editor frame.
  function setAppearance(vars) {
    var next = {};
    if (vars && typeof vars === "object") {
      APPEARANCE_VARS.forEach(function (n) {
        var v = vars["--" + n] != null ? vars["--" + n] : vars[n];
        if (typeof v === "string" && v.trim()) next[n] = v.trim();
      });
    }
    if (APPEARANCE_VARS.every(function (n) { return next[n] === appearance[n]; })) return;
    appearance = next;
    applyAppearance(document);
    var w = innerWindow();
    if (w && w.document.getElementById("eo-inner-css")) {
      applyAppearance(w.document);
      applySkin(w);
      w.dispatchEvent(new w.Event("resize"));
    }
  }
  function applyAppearance(doc) {
    var root = doc.documentElement.style;
    APPEARANCE_VARS.forEach(function (n) {
      if (appearance[n]) root.setProperty("--cw-" + n, appearance[n]);
      else root.removeProperty("--cw-" + n);
    });
  }

  // ---- the "server" the editor talks to through the socket stub ----------------
  var sessionId = "s" + Math.random().toString(36).slice(2, 9);
  var syncIndex = 0;
  function reply(sock, msg) { setTimeout(function () { sock.deliver(msg); }, 0); }

  window.__eoHost = {
    connected: function (sock, auth) {
      socket = sock;
      var user = (auth && auth.user) || { id: "local-user", username: "Me" };
      reply(sock, { type: "license", license: { type: 3, light: false, mode: 0, rights: 1, buildVersion: "9.3.8", buildNumber: 0, branding: false, customization: true, advancedApi: true, protectionSupport: true, isAnonymousSupport: true, liveViewerSupport: true } });
      reply(sock, { type: "authChanges", changes: [] });
      reply(sock, {
        type: "auth", result: 1, sessionId: sessionId, sessionTimeConnect: Date.now(), indexUser: 1,
        participants: [{ connectionId: sessionId, encrypted: false, id: user.id + "1", idOriginal: user.id, indexUser: 1, isCloseCoAuthoring: false, isLiveViewer: false, username: user.username, view: false }],
        locks: [], messages: [], buildVersion: "9.3.8", buildNumber: 0, licenseType: 3, editorType: 2, mode: "edit",
      });
      reply(sock, { type: "documentOpen", data: { type: "open", status: "ok", data: Object.assign({}, urls) } });
    },
    fromEditor: function (sock, msg) {
      if (!msg || typeof msg !== "object") return;
      switch (msg.type) {
        case "isSaveLock":
          reply(sock, { type: "saveLock", saveLock: false });
          break;
        case "saveChanges":
          reply(sock, { type: "unSaveLock", index: typeof msg.startSaveChanges === "number" ? msg.startSaveChanges : -1, syncChangesIndex: ++syncIndex, time: Date.now() });
          markDirty();
          break;
        case "getLock":
          if (msg.block != null) {
            var locks = {};
            [].concat(msg.block).forEach(function (b) {
              var key = typeof b === "object" && b && b.guid != null ? String(b.guid) : String(b);
              locks[key] = { time: Date.now(), user: sock.auth && sock.auth.data && sock.auth.data.user ? sock.auth.data.user.id + "1" : "local-user1", block: b };
            });
            reply(sock, { type: "getLock", locks: locks });
          }
          break;
        case "openDocument":
          if (msg.message && msg.message.c === "imgurls") addImages(sock, msg.message.data || []);
          break;
      }
    },
  };

  // Images pasted or inserted by URL: the editor asks the server to store them.
  function addImages(sock, list) {
    Promise.all(list.map(function (src, i) {
      return fetch(src).then(function (r) { return r.blob(); }).then(function (blob) {
        return blob.arrayBuffer().then(function (buf) {
          var type = blob.type || "image/png";
          var extn = (type.split("/")[1] || "png").replace("jpeg", "jpg").replace(/\+.*/, "");
          var file = "img" + Date.now() + "_" + i + "." + extn;
          media[file] = new Uint8Array(buf);
          return { path: "media/" + file, url: setUrl("media/" + file, media[file], type) };
        });
      }).catch(function () { return null; });
    })).then(function (res) {
      reply(sock, { type: "documentOpen", data: { type: "imgurls", status: "ok", data: { urls: res.filter(Boolean), error: 0 } } });
    });
  }

  // ---- saving ----------------------------------------------------------------------
  function innerWindow() {
    var f = document.querySelector("#editor iframe");
    return f && f.contentWindow;
  }
  function sdkApi() {
    var w = innerWindow();
    if (!w) return null;
    return w.editor || (w.Asc && w.Asc.editor) || null;
  }

  // The editor's own format ("Editor.bin"), written the way the editor's "download as" does.
  function serialize(api) {
    var w = innerWindow();
    if (kind === "cell") {
      var r;
      api.wb.executeWithCurrentTopLeftCell(function () { r = new w.AscCommonExcel.BinaryFileWriter(api.wbModel).Write(true); });
      return r;
    }
    return new w.AscCommonWord.BinaryFileWriter(api.WordControl.m_oLogicDocument).Write(true);
  }

  function markDirty() {
    if (!dirty) post({ type: "dirty" });
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, AUTOSAVE_MS);
  }

  function save() {
    clearTimeout(saveTimer);
    if (saving) { saving.then(function () { if (dirty) save(); }); return saving; }
    var api = sdkApi();
    if (!api) return Promise.resolve();
    dirty = false;
    var seq = openSeq;
    var t0 = performance.now();
    var out;
    try {
      out = serialize(api);
    } catch (err) {
      post({ type: "error", message: "Could not read the document from the editor: " + err.message });
      return Promise.resolve();
    }
    var serializeMs = Math.round(performance.now() - t0);
    var mediaCopy = {};
    Object.keys(media).forEach(function (k) { mediaCopy[k] = media[k].slice(); });
    saving = convert("Editor.bin", "doc." + ext(), out, mediaCopy).then(function (r) {
      if (seq !== openSeq) return;
      var bytes = r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength);
      post({ type: "save", bytes: bytes, name: name, timings: { serializeMs: serializeMs, x2tSaveMs: r.ms, totalMs: Math.round(performance.now() - t0) } }, [bytes]);
      // Edits made while converting sent "dirty" before this "save": say it again so the parent knows
      // edits remain. markDirty's timer already scheduled the save for them.
      if (dirty) post({ type: "dirty" });
    }).catch(function (err) {
      dirty = true;
      post({ type: "error", message: "Could not save the file: " + err.message });
    }).then(function () { saving = null; });
    return saving;
  }

  function hookEditorFrame() {
    var w = innerWindow();
    if (!w) return;
    w.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === "s" || e.key === "S")) {
        e.preventDefault();
        e.stopPropagation();
        // Let the editor push its pending change first, then write the file.
        setTimeout(function () { dirty = true; save(); }, 50);
      }
    }, true);
  }

  // ---- the parent page ----------------------------------------------------------------
  window.addEventListener("message", function (e) {
    var m = e.data;
    if (!m || typeof m !== "object" || (parentWin && e.source !== parentWin)) return;
    if (m.type === "open" && m.bytes) open(m.bytes, m.name);
    else if (m.type === "flush") { if (dirty) save(); }
    else if (m.type === "appearance") setAppearance(m.vars);
  });
  window.__eoOpen = open;   // for tests without a parent
  window.__eoSave = function () { dirty = true; return save(); };
  post({ type: "loaded" });
})();
