# Browser solver

GLC Visual uses [GLC 0.32.8](https://github.com/jeffrau/glc/commit/5b3f845c94bcc5038c5118b5af0ccbd868e13e03). The [manifest](../wasm/manifest.json) records the full public revision, Emscripten version, module size and SHA-256 digest. The worker checks the binary against the manifest and checks the version and revision returned by the module.

## Runtime

The model editor uses its own [crystallographic symmetry module](../SWIM-SYNC.md#shared-crystal-symmetry). Calculations and numerical analysis run in a module worker on one CPU core. The browser needs only same-origin static assets. Closing a worker cancels outstanding requests and frees the Wasm heap.

- [Request translation](../workers/request.js) converts physical spins, tensors, groups and probes to the GLC JSON format. Each exchange occurs once in its stored orientation.
- [The adapter](../wasm/bridge.cpp) calls `glc::run_json` and reports progress. [Numerical analysis](../wasm/analysis.hpp) uses GLC’s Padé, Dlog-Padé and spectrum routines.
- [The reader](../workers/results.js) retains loaded results by handle and validates grouped-site companions. It converts rational coefficients for numerical analysis without rewriting the imported file.
- [Python export](../py/glcapp/builder.py) constructs the equivalent calculation using GLC’s public Python API. The browser downloads this source only when making a script.

The standard solver uses `long double` with a 113-bit significand on wasm32. The build checks that precision at compile time. GLC writes floating results to JSON at binary64 precision. The optional native quad module, exact solver, XDiag, OpenMP and spglib are disabled. See [platform differences](DEVIATIONS.md).

**Automatic** normally leaves the algorithm unspecified. A nonzero Ising auxiliary field requires induced sites. GLC chooses the primary and static algorithms independently when needed. The fourth-order square Néel test checks that both use induced sites for a staggered onsite response with dispersion and that the hopping records and all series agree with the abstract graph calculation.

GLC 0.32.8 considers graph enumeration for eligible quantum thermal networks and high-field hopping. It can reuse integer traces for the thermal examples and compact excitation calculations for the high-field chain. The [selection criteria](https://github.com/jeffrau/glc/blob/5b3f845c94bcc5038c5118b5af0ccbd868e13e03/docs/python/abstract-graphs.md#choosing-the-enumeration) include order, connectivity, probes and resource limits.

GLC can also choose induced abstract graphs for eligible branching Ising models. The worker tests compare the full hopping coefficients and series against explicit sites for a two-site cell at order six. A separate spin-9/2 chain checks 64-bit product labels in compact hopping at order 17 and verifies rejection beyond the label range at order 18.

On startup, the page and worker revalidate the manifest. The worker also revalidates the binary. Before submitting a calculation the editor compares the worker's embedded revision and verified digest with the identifiers used for local history. If a deployment changed either one, reload the page to continue.

## Building

The [build script](../tools/build-wasm.sh) uses an archive of the commit in `tools/glc-revision`. The archive compiles without source patches.

The tested build uses Emscripten 5.0.3, CMake, Ninja, Eigen, Boost 1.93 and nlohmann/json 3.12 on Linux. Set `HEADER_PREFIX` for dependencies outside the default system prefix and `JOBS` for the compiler job count. The build uses `-O3`, Wasm exceptions and Boost.Multiprecision standalone mode. The latter uses standard floating conversion functions and keeps the GLC real type unchanged.

## Verification and timings

Use [the local checks](../README.md#checks) after rebuilding. The benchmark exercises exception recovery and round trips for a square quantum antiferromagnet, a classical planar ferromagnet and a grouped dimer chain. The optional native check compares the first three neighbor shells of each lattice and example with the Crystal Geometry implementation in GLC 0.32.8. It runs all 14 calculation examples, the 16 original Studio exports, the three benchmark scripts, a spatial planar calculation, a triangular thermal response with 130,252 translated clusters and automatic memory budgeting, unpolarized neutrons and a Néel Ising dispersion with staggered magnetization and susceptibility, compares algorithms, classical kernels, series names, orders, variables, normalizations and coefficients, and loads the grouped result in native GLC.

For GLC 0.32.1, in five fresh local Chromium sessions per build, the median time from worker creation to readiness was 144 ms for the direct module and 1,978 ms for the previous Pyodide build of the same GLC revision. The order-nine square-lattice calculation took 473 ms and 598 ms respectively, measured across 15 warm requests per build. Both versions used the same local host and one worker. The measurements exclude public network latency and depend on machine load. Run the [browser benchmark](../benchmark.html) to measure the current build on your device.
