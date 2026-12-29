#!/usr/bin/env bash
# Build offline from the verified snapshot. Never write compiler products into it.
set -euo pipefail
cd "$(dirname "$0")/.."
source_dir=vendor/crystal-symmetry
revision=$(cat tools/crystal-symmetry-revision)
python3 -B "$source_dir/tools/snapshot.py" check "$revision" "$source_dir"
build_dir=$(mktemp -d)
trap 'rm -rf -- "$build_dir"' EXIT
cp -R "$source_dir/." "$build_dir/"
(
    cd "$build_dir"
    node tools/symmetry_catalogue.cjs --check
    make -C web -f symmetry.mk -j"${JOBS:-4}"
    node tests/symmetry_wasm.cjs
)
cp "$build_dir/build/web/crystal-symmetry.js" studio/crystal-symmetry.js
