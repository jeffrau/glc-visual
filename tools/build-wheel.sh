#!/usr/bin/env bash
# Build a clean, serial wasm32 extension. Never build out of a developer's working tree.
set -eo pipefail
cd "$(dirname "$0")/.."
revision=$(cat tools/glc-revision)
pyodide_version=$(node -p 'require("./package.json").devDependencies.pyodide')
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/src" "$work/deps/include" "$work/deps/share/cmake" wheels
if [[ -z "${GLC_REPO:-}" ]]; then
    GLC_REPO="$work/upstream"
    git init --quiet "$GLC_REPO"
    git -C "$GLC_REPO" fetch --depth=1 https://github.com/jeffrau/glc.git "$revision"
fi
git -C "$GLC_REPO" archive "$revision" | tar -xf - -C "$work/src"

# Clang rejects aggregate-initializing the nested explicit Series constructor.
# Value-initialize the job instead. The change lives only in this archived tree.
if [[ "$revision" == 78ab0380c50e06576630acacf2ba67dd8e444a85 ]]; then
    file="$work/src/src/high_temperature.cpp"
    grep -Fqx '            Job job{};' "$file"
    sed -i 's/^            Job job{};$/            auto job = Job();/' "$file"
fi

# The install command contacts the package index even for an active SDK.
if [[ "$(pyodide xbuildenv version)" != "$pyodide_version" ]]; then
    pyodide xbuildenv install "$pyodide_version"
fi
sdk=$(pyodide config get emsdk_dir)
if [[ ! -f "$sdk/emsdk_env.sh" ]]; then
    pyodide xbuildenv install-emscripten
fi
source "$sdk/emsdk_env.sh"

# Keep /usr/include itself off the cross compiler's search path. Its system
# headers have host types. The three C++ dependencies need only their headers.
prefix=${HEADER_PREFIX:-/usr}
ln -s "$prefix/include/boost" "$prefix/include/nlohmann" "$work/deps/include/"
cp -R "$prefix/share/cmake/nlohmann_json" "$work/deps/share/cmake/"
cmake_args=(
    -DGLC_WITH_SPGLIB=OFF -DCMAKE_DISABLE_FIND_PACKAGE_OpenMP=TRUE
    "-DEigen3_DIR=$prefix/share/eigen3/cmake"
    -DBoost_NO_BOOST_CMAKE=ON "-DBoost_INCLUDE_DIR=$work/deps/include"
    "-Dnlohmann_json_DIR=$work/deps/share/cmake/nlohmann_json"
    "-DPython3_EXECUTABLE=$(command -v python)"
    "-DPython3_INCLUDE_DIR=$(pyodide config get python_include_dir)"
    "-Dpybind11_DIR=$(python -m pybind11 --cmakedir)"
)
export CMAKE_ARGS="${cmake_args[*]}"
# Use std::nextafter in Multiprecision. Boost.Math forbids long double on
# Emscripten. This does not change glc::Real or enable GLC_WITH_QUAD.
export CXXFLAGS="-O3 -DBOOST_MP_STANDALONE -ffile-prefix-map=$work=. -ffile-prefix-map=$HOME=. -ffile-prefix-map=$PWD=."
export LDFLAGS="-O3"
# llvm-strip would remove the dylink.0 section needed by Pyodide.
pyodide build "$work/src" --no-isolation -Cinstall.strip=false \
    -Cbuild.targets=_native "-Cbuild.tool-args=-j${JOBS:-4}" -o "$work/out"
python tools/manifest.py "$revision" "$pyodide_version" "$work"/out/*.whl
