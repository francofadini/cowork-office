#!/bin/bash
# Assembles site/ (the static editor) from the downloaded pieces:
#   $DS   Euro-Office Document Server files extracted from the .deb, with AllFonts.js and fonts/ generated
#   $X2T  x2t.js + x2t.wasm (CryptPad's WebAssembly build of x2t)
#   src/  our own glue (editor.html, editor.js, x2t-worker.js, socket stub, test page)
# Usage: tools/build-site.sh   (from ~/code/exp-office)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DS="${DS:-$ROOT/dl/eo-deb/root/var/www/euro-office/documentserver}"
X2T="${X2T:-$ROOT/dl/x2t-cryptpad/x}"
OUT="$ROOT/site"

[ -f "$DS/sdkjs/common/AllFonts.js" ] || { echo "AllFonts.js missing: run the font step first (README)"; exit 1; }

rm -rf "$OUT"
mkdir -p "$OUT/eo/web-apps/apps" "$OUT/eo/sdkjs" "$OUT/x2t"

# Editor front end: only the desktop ("main") document and spreadsheet editors, plus the shared parts.
cp -R "$DS/web-apps/apps/api" "$DS/web-apps/apps/common" "$OUT/eo/web-apps/apps/"
for app in documenteditor spreadsheeteditor; do
  mkdir -p "$OUT/eo/web-apps/apps/$app"
  cp -R "$DS/web-apps/apps/$app/main" "$OUT/eo/web-apps/apps/$app/"
done
rm -rf "$OUT/eo/web-apps/apps/common/mobile" "$OUT/eo/web-apps/apps/common/embed"
mkdir -p "$OUT/eo/web-apps/vendor"
for v in jquery requirejs socketio underscore xregexp; do cp -R "$DS/web-apps/vendor/$v" "$OUT/eo/web-apps/vendor/"; done
# api.js is a template the Document Server fills on first start; the placeholder only affects a cache tag.
cp "$DS/web-apps/apps/api/documents/api.js.tpl" "$OUT/eo/web-apps/apps/api/documents/api.js"

# Interface languages: keep English and Spanish only.
for app in documenteditor spreadsheeteditor; do
  find "$OUT/eo/web-apps/apps/$app/main/locale" -type f ! -name 'en.json' ! -name 'es.json' -delete
done

# Engine: shared code + word + cell (no slide, pdf, visio).
cp -R "$DS/sdkjs/common" "$DS/sdkjs/word" "$DS/sdkjs/cell" "$OUT/eo/sdkjs/"
[ -d "$DS/sdkjs/vendor" ] && cp -R "$DS/sdkjs/vendor" "$OUT/eo/sdkjs/"
rm -rf "$OUT/eo/sdkjs/common/serviceworker"

# Fonts generated from Euro-Office core-fonts (open licences), and two spelling dictionaries.
cp -R "$DS/fonts" "$OUT/eo/fonts"
# The fonts' own licence files, next to them (the generated font files lose their names).
(cd "$DS/core-fonts" && find . -type f \( -iname '*licen*' -o -iname '*ofl*' -o -iname 'copying*' -o -iname 'readme*' -o -iname 'authors*' \) ! -iname '*.ttf' ! -iname '*.otf' -print0 |
  while IFS= read -r -d '' f; do mkdir -p "$OUT/eo/fonts-licenses/$(dirname "$f")"; cp "$f" "$OUT/eo/fonts-licenses/$f"; done)
mkdir -p "$OUT/eo/dictionaries"
cp -R "$DS/dictionaries/en_US" "$DS/dictionaries/es_ES" "$OUT/eo/dictionaries/"

# Licences and notices (AGPL-3.0 + section 7 terms require keeping them).
cp -R "$DS/LICENSE.txt" "$DS/LICENSE-CC.txt" "$DS/NOTICE" "$DS/3rd-Party.txt" "$DS/license" "$OUT/eo/"

# What a Document Server would answer: no custom themes, no plugins.
echo '{"themes":[]}' > "$OUT/eo/themes.json"
echo '{"pluginsData":[]}' > "$OUT/eo/plugins.json"

# The socket.io client is replaced by our in-page stand-in.
cp "$ROOT/src/socket-stub.js" "$OUT/eo/web-apps/vendor/socketio/socket.io.min.js"

cp "$X2T/x2t.js" "$X2T/x2t.wasm" "$OUT/x2t/"
cp "$ROOT/src/"*.html "$ROOT/src/"*.css "$ROOT/src/editor.js" "$OUT/"
cp "$ROOT/src/x2t-worker.js" "$OUT/x2t/"
mkdir -p "$OUT/samples" && cp "$ROOT/samples/"*.xlsx "$ROOT/samples/"*.docx "$OUT/samples/"

# Pre-compressed copies for servers that can serve them (brotli and gzip).
if [ "${COMPRESS:-1}" = 1 ]; then
  find "$OUT" -type f \( -path '*/eo/fonts/*' -o -name '*.js' -o -name '*.css' -o -name '*.json' -o -name '*.html' -o -name '*.wasm' -o -name '*.svg' -o -name '*.dic' -o -name '*.aff' \) -size +1k -print0 |
    xargs -0 -P 8 -I{} sh -c 'gzip -9 -k -f "$1"; brotli -q 11 -k -f "$1" 2>/dev/null || true' _ {}
fi
echo "site built: $(du -sh "$OUT" | cut -f1)"
