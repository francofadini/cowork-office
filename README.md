# cowork-office: Euro-Office editors as static files, for cowork

The Euro-Office (ONLYOFFICE fork) spreadsheet and document editors running as **static files** in the
browser. No Document Server, database, RabbitMQ, docservice or converter process. The page opens a real
`.xlsx`/`.docx`, lets the person edit it, and gives the edited file back as `.xlsx`/`.docx` bytes in
JavaScript. cowork downloads a release of this repository on first use and shows it in its side panel.

How it works:

- **Editor front end**: Euro-Office's own built `web-apps` + `sdkjs` (Document Server 9.3.8, from the
  release `.deb`), unchanged except for one file: the socket.io client is replaced by `src/socket-stub.js`.
- **The "server"**: `src/editor.js` answers the editor's socket messages the way the Document Server does
  (license, auth, documentOpen with blob: URLs, locks, save locks, pasted images).
- **Conversion**: x2t, ONLYOFFICE's converter, compiled to WebAssembly by CryptPad (`v9.3.2+4`, built
  from Euro-Office's copy of ONLYOFFICE core), in a worker (`src/x2t-worker.js`).
  Open: xlsx/docx → x2t → `Editor.bin` → editor. Save: the editor's model → `Editor.bin` (the same writer
  "download as" uses) → x2t → xlsx/docx.
- **cowork's look**: `src/editor-inner.css` is injected into the editor frame (one slim row of icon
  buttons, every control in the embedder's theme colours, only the cells and the page white) and
  `editor.js` hands its canvas colours (grid headers, scroll bars, area around the page) to the engine.

## Build and try

```bash
tools/fetch.sh                       # downloads into dl/: Euro-Office .deb, x2t wasm; generates fonts in a container
tools/build-site.sh                  # assembles site/ (+ .br/.gz copies); COMPRESS=0 to skip compression
node tools/serve.mjs 8461 site       # static server on 0.0.0.0:8461 (optional 3rd arg: a path prefix)
```

`dl/` is downloaded, untrusted data (about 750 MB); it may be a link to another checkout's `dl/`.
`samples/` holds the two test files; `tools/make_samples.py` rebuilds them
(`python3 -m venv .venv && .venv/bin/pip install openpyxl python-docx && .venv/bin/python -I tools/make_samples.py samples`).

Open `http://macmini-de-franco:8461/test-parent.html?file=cell` (or `file=word`).
Test page options: `lang=es`, `ui=full` (the editor's normal interface), `w=840&h=880&bare=1` (side-panel
size, no test controls), `upload=1` (each save is also POSTed to the test server, written to `out/`),
`appearance=cream|dark` (sends that palette; the "colours" picker changes it live, as does
`setAppearance("dark")` from the console).
Under a prefix, the way cowork serves it: `node tools/serve.mjs 8462 site /office-editor/x/`, then open
`/office-editor/x/test-parent.html?file=cell`. Every URL the editor uses is relative.

Check a round trip: `.venv/bin/python -I tools/check_roundtrip.py out/saved-ventas.xlsx 9999`.
Measure opens: `tools/measure.sh macmini-de-franco:8461 3` (needs the `exp-office` ardia session open).

## Release

```bash
tools/release.sh                     # builds site/ with COMPRESS=0 and writes cowork-office.tar.gz
gh release create cowork-$(git rev-parse --short HEAD) cowork-office.tar.gz -R francofadini/cowork-office \
  --title "cowork-$(git rev-parse --short HEAD)" --notes "<what changed>, sha256 <printed by release.sh>"
```

The tarball has one top-level folder, `editor/` (`editor/editor.html`, `editor/editor.js`,
`editor/eo/…`, `editor/x2t/…`, `editor/LICENSE.txt`, `editor/NOTICE.txt`), without the test page and samples.
cowork pins a release tag and its SHA-256.

### Serving it

- Any static server works, at any path (cowork: `/office-editor/<version>/`). Same origin as the page that
  embeds it is not required for postMessage, but `editor.html` and its inner editor frame must share one origin.
- Content types: `.wasm` should be `application/wasm` (otherwise x2t falls back from streaming to a slower
  load, with a console warning), `.js` `text/javascript`, `.css`
  `text/css`, `.json` `application/json`, `.html` `text/html`. Files under `eo/fonts/` have no extension:
  `application/octet-stream` is fine.
- No cross-origin isolation is needed (no SharedArrayBuffer, no COOP/COEP headers).
- Large files (uncompressed): `x2t/x2t.wasm` 38 MB, `eo/sdkjs/cell/sdk-all.js` 21 MB, `eo/sdkjs/word/sdk-all.js`
  19 MB, `eo/fonts/` 153 MB in ~190 files (loaded only as a document needs them), `eo/dictionaries/` 16 MB.
  Compressing on the fly (gzip/brotli) helps a lot; everything under `eo/` and `x2t/` can be cached for good.

## Embedding contract (`editor.html`)

```
URL      editor.html?kind=cell|word&name=<file name>[&lang=en|es][&ui=full][&autosave=<ms>][&user=<name>]
parent → {type:"open", bytes:ArrayBuffer, name}   open, or reopen when the file changed on disk
parent → {type:"flush"}                           save now if there are unsaved edits
parent → {type:"appearance", vars:{...}}          theme colours for the controls; any time, again on change
editor → {type:"loaded"}                          listening; send "open"
editor → {type:"ready", timings}                  open and editable (again after each "open")
editor → {type:"dirty"}                           there are edits not saved yet
editor → {type:"save", bytes:ArrayBuffer, name}   a real .xlsx/.docx
editor → {type:"error", message}
```

Saving: automatic ~1 s after the last edit (the editor reports each change through its co-editing
channel), and immediately on Ctrl/Cmd+S. `test-parent.html` is a minimal parent.

Order: a parent can tell whether edits are unsaved from the last message alone. `dirty` comes when edits
start; `save` means they are on disk. If the person edits while a save is converting, the editor sends
`dirty` again right after that `save`, and saves those edits ~1 s later.

Appearance: `vars` holds the embedder's theme variables by cowork's names, with or without the leading
`--`: `background`, `foreground`, `muted-foreground`, `border`, `input`, `accent`, `primary`,
`primary-foreground`, `popover`, `popover-foreground`, `font-sans`. Values are CSS (`#hex`, `oklch()`,
`color-mix()`, a font stack); unknown names are ignored and a missing one falls back to the neutral
look. They paint the toolbar, formula bar, row and column headers, sheet tabs, scroll bars, menus and
the area around the page; the cells and the page stay white. Send it after `loaded` and whenever the
theme changes: it survives every `open`.

## Files

- `src/` our code: `editor.html|js|css`, `editor-inner.css` (cowork's look, injected into the editor
  frame), `socket-stub.js`, `x2t-worker.js`, `test-parent.html`.
- `tools/` fetch, build, release, serve, measure, sample and check scripts; `x2t-node.mjs` runs x2t in Node.
- `site/` the static output. `dl/` downloads (untrusted). `shots/` screenshots. All three are not committed.

## Licence

AGPL-3.0 (`LICENSE`); what the package contains and where each part comes from is in `NOTICE`.
Euro-Office and x2t are AGPL-3.0 (with ONLYOFFICE's section 7 terms). `site/eo/` keeps `NOTICE`,
`LICENSE.txt`, `LICENSE-CC.txt`, `3rd-Party.txt` and `license/`; every editor page shows a footer
"Editor based on Euro-Office / ONLYOFFICE · AGPL-3.0 · source".
