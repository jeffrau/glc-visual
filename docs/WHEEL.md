# The browser solver

GLC 0.31.0 at [3d34617](https://github.com/jeffrau/glc/commit/3d346172c7d8ac26f2346c3898f7ca2a0eb70c86) runs unmodified with Pyodide 314.0.8, CPython 3.14 and Emscripten 5.0.3. The application uses the ordinary GLC solver. Its C++ `long double` has a 113-bit significand under wasm32. The manifest calls this wheel `quad`. The optional native GLC solver called `quad` is a different build and `glc.has_quad` remains false. Python float views and the ordinary saved coefficient files retain binary64 precision.

## Measurements

Single-core Linux measurements for the spin-½ square Heisenberg antiferromagnet with nearest-neighbour exchange 1, uniform z susceptibility, symmetry off. One warm-up at order 4. Each order column is the median of three calls to `calc.run(threads=1)`, in seconds. The browser checks also run the planar and dimer examples before timing. Startup includes the interpreter, wheel and bridge, using a fresh worker over loopback or local disk in Node. Public network time will vary. Memory is allocated idle Wasm linear memory, excluding JS, compiled code and the browser itself.

| Runtime | Wheel | Startup | Idle Wasm | Order 6 | Order 8 | Order 9 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Native baseline from the original brief | — | — | — | — | 0.140 | 0.490 |
| Native 0.31.0, same machine | — | 0.068 s | — | 0.00295 | 0.0519 | 0.235 |
| Node 26.13.1 | 2.26 MiB | 1.315 s | 36 MiB | 0.0117 | 0.0953 | 0.419 |
| Chrome for Testing 161.0.8219.4 | 2.26 MiB | 1.147 s | 36 MiB | 0.0072 | 0.0792 | 0.368 |
| Firefox 162.0.1 | 2.26 MiB | 1.145 s | 36 MiB | 0.007 | 0.086 | 0.371 |
| Playwright WebKit 27.2 on Linux | 2.26 MiB | 0.965 s | 36 MiB | 0.008 | 0.106 | 0.488 |
| Safari on macOS | untested | — | — | — | — | — |

Browser order 9 was 1.56–2.08 times the local native time. All three engines caught the deliberate `max_clusters` error, completed subsequent runs in the same worker, and reproduced the reference coefficients and three zone-boundary energies (1.161165625). The first build keeps one worker. The idle figure alone cannot predict peak solver allocations.

## Arithmetic decision

Keep **A**, the unmodified build. The highest measured order took less than half a second on this test machine. Higher orders and other Hamiltonians may cost much more. Software binary128 keeps extra digits through subcluster subtraction. A binary64 alternative could reduce time and memory at the cost of more cancellation. Its accuracy and speed have not been measured.

| Alternative | Benefit | Cost |
| --- | --- | --- |
| B. Build option upstream | Explicit, testable option shared with native builds | Requires a change to GLC and cross-precision tests |
| C. Build-time patch | Local experiment with an unchanged upstream repository | Maintain a source diff across releases |
| D. Replacement header | Avoid maintaining a source diff | Fragile include order and risk of selecting the wrong type |

## Rebuilding and updating

Use the [Pyodide CMake toolchain](https://pyodide-build.readthedocs.io/en/latest/tutorials/cmake.html) through `tools/build-wheel.sh`. It fetches the exact commit in `tools/glc-revision` into a temporary directory. Set `GLC_REPO` to a local clone to read that commit from Git without fetching. Neither path reads uncommitted solver files. The SDK is managed by pyodide-build. Header-only dependencies come from the system prefix, or `HEADER_PREFIX`. The release build uses `-O3` at compile and link time, standard Wasm exception handling, and no fast-math flags.

To update GLC, review the new public commit, replace the full hash in `tools/glc-revision`, then rerun the native, wheel and browser checks in the README. The manifest records the version, exact revision, byte count, Pyodide pin and SHA-256 of the resulting wheel. Build the wheel locally and review its contents before publishing. If changing Pyodide, update the exact npm version and its lockfile together and check the pyodide-build version in `tools/requirements.txt`.

The script uses Boost.Multiprecision standalone mode for its standard-library floating conversion. This avoids Boost.Math's compile-time exclusion of Emscripten long double. Installation stripping is disabled to preserve the Wasm dynamic-linking section. Spglib, OpenMP, GMP, XDiag and the optional native quad module are disabled.
