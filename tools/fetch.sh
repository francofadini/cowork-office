#!/bin/bash
# Downloads and unpacks everything site/ is built from, into dl/ (untrusted code: nothing here is executed
# on the Mac; the only binaries run are Euro-Office's font generators, inside a throwaway Linux container).
#   1. Euro-Office Document Server .deb (arm64) from github.com/Euro-Office/DocumentServer releases
#   2. x2t compiled to WebAssembly by CryptPad (github.com/cryptpad/onlyoffice-x2t-wasm), checked by SHA-512
#   3. The font list and web fonts, generated from Euro-Office's core-fonts with its own allfontsgen
# Needs: gh, docker (OrbStack), xz-capable tar, ~2.5 GB free while it runs (~0.7 GB after).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
EO_TAG="${EO_TAG:-v9.3.8}"
EO_DEB="euro-office-documentserver_${EO_TAG#v}-0_arm64.deb"
X2T_TAG="${X2T_TAG:-v9.3.2+4}"
DOCKER="${DOCKER:-/usr/local/bin/docker}"

mkdir -p "$ROOT/dl/eo-deb/x" "$ROOT/dl/x2t-cryptpad"

# 1. Euro-Office
cd "$ROOT/dl/eo-deb"
[ -f "$EO_DEB" ] || gh release download "$EO_TAG" -R Euro-Office/DocumentServer -p "$EO_DEB"
(cd x && ar x "../$EO_DEB")
mkdir -p root
D=./var/www/euro-office/documentserver
tar -xJf x/data.tar.xz -C root --exclude='*/help/*' --exclude='*.gz' \
  $D/web-apps $D/sdkjs $D/core-fonts $D/server/tools $D/server/FileConverter/bin \
  $D/LICENSE.txt $D/LICENSE-CC.txt $D/NOTICE $D/3rd-Party.txt $D/license \
  $D/document-templates/new/default $D/dictionaries/en_US $D/dictionaries/es_ES

# 2. x2t (WebAssembly)
cd "$ROOT/dl/x2t-cryptpad"
gh release download "$X2T_TAG" -R cryptpad/onlyoffice-x2t-wasm --clobber
shasum -a 512 -c <(awk '{print $1"  x2t.zip"}' x2t.zip.sha512)
unzip -o -q x2t.zip -d x

# 3. Fonts: what the Document Server does on its first start, from core-fonts only (open licences).
DS="$ROOT/dl/eo-deb/root/var/www/euro-office/documentserver"
"$DOCKER" run --rm --network none -v "$DS":/ds ubuntu:24.04 bash -c '
  set -e; DS=/ds; export LD_LIBRARY_PATH=$DS/server/FileConverter/bin; mkdir -p $DS/fonts
  $DS/server/tools/allfontsgen --input=$DS/core-fonts --allfonts-web=$DS/sdkjs/common/AllFonts.js \
    --allfonts=$DS/server/FileConverter/bin/AllFonts.js --images=$DS/sdkjs/common/Images \
    --selection=$DS/server/FileConverter/bin/font_selection.bin --output-web=$DS/fonts \
    --use-system=false --use-system-user-fonts=false
  chown -R '"$(id -u):$(id -g)"' $DS/fonts $DS/sdkjs/common'
"$DOCKER" rmi ubuntu:24.04 >/dev/null || true

# Leftovers not needed by tools/build-site.sh
rm -f "$ROOT/dl/eo-deb/$EO_DEB" "$ROOT/dl/eo-deb/x/data.tar.xz" "$ROOT/dl/eo-deb/x/control.tar.xz"
rm -rf "$DS/server"
echo "fetched: $(du -sh "$ROOT/dl" | cut -f1)"
