#!/bin/bash
# Builds the release asset cowork downloads on first use: cowork-office.tar.gz, with one top-level folder
# editor/ (editor/editor.html, editor/eo/..., editor/x2t/...). No precompressed copies and no test files.
# Prints its size and SHA-256. Publishing it is a separate step (see README).
# Usage: tools/release.sh   (needs dl/, see tools/fetch.sh)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/cowork-office.tar.gz"

COMPRESS=0 "$ROOT/tools/build-site.sh"

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
cp -R "$ROOT/site" "$STAGE/editor"
rm -rf "$STAGE/editor/test-parent.html" "$STAGE/editor/samples"
cp "$ROOT/LICENSE" "$STAGE/editor/LICENSE.txt"
cp "$ROOT/NOTICE" "$STAGE/editor/NOTICE.txt"

# Plain ustar-compatible archive: no macOS metadata, files in a stable order.
(cd "$STAGE" && find editor -type f | LC_ALL=C sort > files.txt &&
  COPYFILE_DISABLE=1 tar --no-mac-metadata --uid 0 --gid 0 -czf "$OUT" -T files.txt)

echo "asset:    $OUT"
echo "files:    $(wc -l < "$STAGE/files.txt" | tr -d ' ')"
echo "unpacked: $(du -sh "$STAGE/editor" | cut -f1)"
echo "packed:   $(du -h "$OUT" | cut -f1) ($(stat -f %z "$OUT") bytes)"
echo "sha256:   $(shasum -a 256 "$OUT" | cut -d' ' -f1)"
