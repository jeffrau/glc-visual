# crystal-symmetry

Build a periodic spin Hamiltonian from crystal symmetry. Identify site and bond
orbits, constrain exchange and moment tensors, map spins between local frames,
find magnetic supercells and compare domains. The library has no solver or UI
dependency. The core needs C++17 and Eigen 3. The Python extension, JSON
protocol and browser module are optional.

## Build and test

```sh
cmake -S . -B build/core -DCMAKE_BUILD_TYPE=Release
cmake --build build/core
ctest --test-dir build/core --output-on-failure
```

Link the CMake target `crystal_symmetry::core`. For the optional version 1
request protocol, set `CRYSTAL_SYMMETRY_JSON=ON`, supply nlohmann/json,
link `crystal_symmetry::json` and include `<crystal_symmetry/request.hpp>`.
The function `crystal_symmetry::request_json` accepts and returns an owned
string. The response contains `ok` and either `result` or `error`.

```cpp
#include <crystal_symmetry/symmetry.hpp>

int main() {
    crystal_symmetry::crystal cell(3,227);
    cell.set_orbits({{"d"}});
    auto exchange = cell.exchange({0,1,{0,0,0}});
    return exchange.members.size() == 12 ? 0 : 1;
}
```

Direct basis vectors are rows. The position and wavevector components are
fractional in the specified basis. The ordering wavevector for `supercell`
is in primitive reciprocal units. With direct rows transformed by an integer
matrix M, the wave becomes Mq. Preserve the returned offsets for physical
phases. A reversed bond carries the transposed tensor. Expanded orbit
members describe each physical bond once. The doublet, local spin axes and
magnetic moment map have separate roles. Preserve all three when saving
coefficients. A candidate symmetry of a crystal still needs validation against
the complete Hamiltonian, fields, reference state and probes in each solver.

## Python and browser

With pybind11, Python development headers, NumPy and nlohmann/json installed,
build the extension in its own directory.

```sh
cmake -S . -B build/python -DCRYSTAL_SYMMETRY_PYTHON=ON -DCRYSTAL_SYMMETRY_JSON=ON \
  -Dpybind11_DIR="$(python3 -m pybind11 --cmakedir)"
cmake --build build/python
ctest --test-dir build/python --output-on-failure
PYTHONPATH=build/python python3 -c 'import crystal_symmetry as cs; print(cs.catalogue(3, 227).position("d").multiplicity)'
```

The Python module is a low-level binding. Its classes are module-local.
Exchange values through arrays or versioned requests when also using the
existing Swim binding. The JSON function requires the JSON option.

```python
import json
import crystal_symmetry as cs

request = dict(version=1, op="expand_orbits", dimension=3, group_number=227,
               orbits=[dict(letter="d", doublet="Eg")])
reply = json.loads(cs.request_json(json.dumps(request)))
assert reply["ok"], reply.get("error")
assert len(reply["result"]["operations"]) == 48
```

With Emscripten, GNU Make and Node installed, build the browser adapter in a
disposable source copy. Override EIGEN and JSON with the appropriate include
directories if needed. Load one of the two identical bundles once per page.
The classic-script global is `crystal_symmetry`. Call
`crystal_symmetry.request({version:1, op:"group_index"})`.

```sh
make -C web -f symmetry.mk
node tests/symmetry_wasm.cjs
node tools/symmetry_catalogue.cjs --check
```

The previous CMake target `swim::symmetry`, header `<swim/symmetry.hpp>`,
C++ namespace `swim::symmetry`, browser global `swim_symmetry` and file
`build/web/swim-symmetry.js` remain source-compatible. Rebuild C++ clients.
Swim-specific model conversion, ordered-state checks, public Python shorthands
and the editor remain downstream.

## Consumers

Keep one source of truth. Pin an immutable revision and commit a complete
snapshot with the consumer for offline builds. From the upstream repository
export into a new, absent directory. Run checks from outside that snapshot.

```sh
rev=$(git rev-parse HEAD)
python3 tools/snapshot.py export "$rev" ../candidate
python3 ../candidate/tools/snapshot.py check "$rev" ../candidate
```

The manifest checks for missing, changed and extra files. Keep the reviewed
manifest and revision under version control. Its hashes detect drift and do
not authenticate an untrusted download. Test a candidate before replacing a
consumer's old pin. Never edit imported sources in place.

In a consumer with a snapshot at `vendor/crystal-symmetry`, include
`vendor/crystal-symmetry/cmake/use.cmake` and link `crystal_symmetry::core`.
For local development only, set `CRYSTAL_SYMMETRY_SOURCE_DIR` to the absolute
path of a different checkout. No online source fetch occurs.

## Origin and licences

The initial C++, bindings and version 1 protocol come from Swim
at `6a9667d404e5675fca04c501b0511f2c7134eb88` under the [MIT licence](LICENSE).
The catalogue generator, offline input and regression fixtures accompany the
same sources in Swim development at `2287efd628aa34bca4dc80d2243f9cafafb12afd`.
The shared tests exercise the protocol independently of the Swim editor.

Standard space and layer groups come from @spglib/moyo-wasm 0.21.0
([Moyo MIT licence](licenses/moyo.txt)). Numeric site frames and doublet
actions come from Vista at `e06193ce9f3e552ed27cdbe4186aee0b67ad96df`
([Vista MIT licence](licenses/vista.txt)). The tables are generated offline
from `tools/symmetry_data.json`. Neither upstream package is required at runtime.
