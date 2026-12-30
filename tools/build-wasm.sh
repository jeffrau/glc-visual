#!/usr/bin/env bash
# Build the site from an immutable public GLC snapshot. No Python package is needed.
set -euo pipefail
cd "$(dirname "$0")/.."
revision=$(cat tools/glc-revision)
[[ "$revision" =~ ^[a-f0-9]{40}$ ]]
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
mkdir -p "$work"/{src,deps/include,deps/share/cmake}
if [[ -z "${GLC_REPO:-}" ]]; then
    GLC_REPO="$work/upstream"
    git init --quiet "$GLC_REPO"
    git -C "$GLC_REPO" fetch --depth=1 https://github.com/jeffrau/glc.git "$revision"
fi
git -C "$GLC_REPO" archive "$revision" | tar -xf - -C "$work/src"

# Version-specific workaround for Clang and the explicit Series constructor.
# Only change the temporary archive.
if [[ "$revision" == 8c4509b8d556260b5cd828c3603c167a83363a7a ]]; then
    file="$work/src/src/high_temperature.cpp"
    grep -Fqx '            Job job{};' "$file"
    sed -i 's/^            Job job{};$/            auto job = Job();/' "$file"
fi

# Never put host system headers on the cross-compiler search path.
prefix=${HEADER_PREFIX:-/usr}
ln -s "$prefix/include/boost" "$prefix/include/nlohmann" "$work/deps/include/"
cp -R "$prefix/share/cmake/nlohmann_json" "$work/deps/share/cmake/"
flags=(-DBOOST_MP_STANDALONE -fwasm-exceptions "-ffile-prefix-map=$work=." "-ffile-prefix-map=$PWD=.")
emcmake cmake -S "$work/src" -B "$work/build" -G Ninja \
    -DCMAKE_BUILD_TYPE=Release -DGLC_BUILD_PYTHON=OFF \
    -DGLC_WITH_SPGLIB=OFF -DCMAKE_DISABLE_FIND_PACKAGE_OpenMP=TRUE \
    "-DEigen3_DIR=$prefix/share/eigen3/cmake" \
    -DBoost_NO_BOOST_CMAKE=ON "-DBoost_INCLUDE_DIR=$work/deps/include" \
    "-Dnlohmann_json_DIR=$work/deps/share/cmake/nlohmann_json" \
    "-DCMAKE_CXX_FLAGS=${flags[*]}"
cmake --build "$work/build" --target glc_json --parallel "${JOBS:-4}"

version=$(sed -n 's/^CMAKE_PROJECT_VERSION:STATIC=//p' "$work/build/CMakeCache.txt")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
em++ -O3 -std=c++20 "${flags[@]}" -DEIGEN_DONT_PARALLELIZE=1 \
    -DGLC_VERSION="\"$version\"" -DGLC_COMMIT="\"$revision\"" \
    -I"$work/src/include" -I"$work/src/src" -I"$work/deps/include" -I"$prefix/include/eigen3" \
    wasm/bridge.cpp "$work/build/libglc_json.a" "$work/build/libglc_core.a" \
    --no-entry -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node \
    -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=5MB -sMAXIMUM_MEMORY=4GB -sFILESYSTEM=0 \
    -sEXPORTED_FUNCTIONS=_free -sEXPORTED_RUNTIME_METHODS=stringToNewUTF8,UTF8ToString \
    -o "$work/glc.mjs"
chmod 644 "$work/glc.wasm"
compiler=$(emcc -dumpversion)
node tools/manifest.mjs "$version" "$revision" "$compiler" "$work"
