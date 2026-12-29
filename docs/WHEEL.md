# The browser solver

GLC Visual ships **GLC 0.32.1** from [78ab0380](https://github.com/jeffrau/glc/commit/78ab0380c50e06576630acacf2ba67dd8e444a85), compiled for Pyodide 314.0.8, CPython 3.14 and Emscripten 5.0.3. The [manifest](../wheels/manifest.json) records the full revision, byte count and SHA-256 of the wheel.

The browser runs the ordinary serial GLC solver. Its C++ `long double` has a 113-bit significand under wasm32, so the manifest calls the arithmetic `quad`. The optional native GLC quad module is disabled and `glc.has_quad` remains false. Python floats and ordinary saved coefficients retain binary64 precision.

## Build notes

The build reads a clean Git archive. For this revision Clang rejects `Job job{};` in `src/high_temperature.cpp` because a nested `Series` constructor is explicit. The build script uses `auto job = Job();` in that temporary source copy to value-initialize the job. The change is guarded by commit and source line. The upstream checkout, algorithms and arithmetic stay unchanged.

The build uses `-O3`, standard Wasm exceptions and Boost.Multiprecision standalone mode. This allows standard-library floating conversion on Emscripten without Boost.Math's restriction on `long double`. Installation stripping is disabled to preserve the Wasm dynamic-linking section. The wheel omits OpenMP, spglib, GMP and XDiag. The model editor loads the separate [crystal-symmetry module](../SWIM-SYNC.md#shared-crystal-symmetry).

## Verification

A comparison with a native GCC build of the same unmodified commit covered nine calculations. Series names and known orders matched. Across 481 coefficients the largest absolute difference was 5.56 × 10⁻¹⁶ or less.

- The square Heisenberg antiferromagnet at order 9, classical planar ferromagnet at order 6 and alternating dimer chain at order 4.
- A spin-1 square lattice with off-diagonal and diagonal single-ion anisotropy at order 4, using both the `general` and `products` thermal graph kernels.
- An alternating spin-½ and spin-5/2 chain at order 3, an Ising expansion at order 4 and a high-field expansion at order 3.
- A square-lattice thermal covariance calculation at order 6, evaluated at four momenta.

The pinned Pyodide tests exercise explicit spin rotations, translated bond anchors, operator bases that do not close under a symmetry, and repeated graphs within a batch. They compare spatial responses with and without reuse. The visual editor still sends expanded model inputs with solver symmetry disabled. The tests for automatic space-group discovery require spglib.

All three browser engines reproduced the three benchmark examples, including the three zone-boundary energies of 1.161165625 for the dimer chain. Each caught a deliberate `max_clusters` error and completed subsequent calculations in the same worker. The Linux WebKit check leaves Safari on macOS untested.

## Timings

These local Linux measurements use the spin-½ square Heisenberg antiferromagnet with nearest-neighbour exchange 1, uniform z susceptibility and solver symmetry disabled. After a warm-up at order 4, each order column gives the median of three calls to `calc.run(threads=1)`. All values are seconds. Native startup measures the Python import. Wasm startup includes loading the interpreter, wheel and bridge from local disk or a loopback server. Browser checks run the three examples before timing.

| Runtime | Startup | Order 6 | Order 8 | Order 9 |
| --- | ---: | ---: | ---: | ---: |
| Native GCC 16.2 | 0.072 | 0.00229 | 0.0375 | 0.173 |
| Node 26.15.1 | 1.27 | 0.0076 | 0.0798 | 0.368 |
| Chrome for Testing 161.0.8219.4 | 1.29 | 0.0069 | 0.0846 | 0.388 |
| Firefox 162.0.1 | 1.34 | 0.006 | 0.087 | 0.397 |
| Playwright WebKit 27.2 | 1.16 | 0.011 | 0.111 | 0.497 |

The wheel is 3.03 MiB. Each Wasm runtime allocated 36 MiB of idle linear memory, excluding JavaScript, compiled code and the browser itself. Peak memory depends on the model and order. Startup and run times vary with network and machine load.

## Updating GLC

Review the new public commit, replace the full hash in `tools/glc-revision` and revisit the compiler workaround. Follow the [local build and test instructions](../README.md). Set `GLC_REPO` to a local clone to use an existing commit without fetching. Otherwise `tools/build-wheel.sh` fetches the specified commit into a temporary repository. The script uses pyodide-build to manage the SDK and reads header dependencies from the system prefix or `HEADER_PREFIX`.

Refresh the examples with `node tools/samples.mjs`. Check the wheel contents, manifest and results together, and keep only the current wheel. If changing Pyodide, update the exact npm version and its lockfile together and check the pyodide-build pin in `tools/requirements.txt`.
