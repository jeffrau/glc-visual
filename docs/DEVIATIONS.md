# Source and platform differences

- The [browser solver](WASM.md) uses GLC 0.32.7, pinned by full public commit. A revision-specific initialization change in the temporary build tree allows Clang to compile this version.
- The editor applies crystallographic constraints through the shared [crystal-symmetry](../vendor/crystal-symmetry/README.md) version 1 Wasm adapter. GLC receives the expanded sites and interactions. The serial solver has automatic symmetry reduction disabled.
- The editor handles individual quantum and classical spins. The bridge and regression fixtures also exercise grouped sites in a dimer chain. The model editor does not yet construct custom groups.
- Floating classical results from GLC use `classical.schema = "v1"` and omit the top-level schema version. The reader accepts that case without rewriting the original. Rational results use version 2.
- The viewer retains the original result text. Numeric plots and approximants use binary64 coefficients. Recomputing spectra from native quad imports requires the optional native quad solver.
- GLC limits its native 8 GiB workspace default to the largest representable size on wasm32. The bridge defaults each workspace to 1 GiB. Custom budgets and the Python export accept positive byte counts that fit wasm32 size_t. The largest whole-MiB input is 4,095 MiB. All allocations share a single WebAssembly memory of at most 4 GiB. With **Automatic**, both omit the count so the support budget governs inventory growth. A positive cluster count adds a separate limit. Neither budget is a hard cap on total browser memory.
- Certified compact spin calculations can use 64-bit product labels. Leaving `max_states` unset permits large product spaces when the active states fit. An explicit limit remains a wasm32 size and cannot exceed 4,294,967,295.
- The editor renders mathematics with KaTeX. The figure engine asks MathJax for display-mode SVGs to keep labels such as `n = 9` together as a single outline group.
- Each completed calculation keeps a model snapshot. Later edits to the draft leave earlier results intact.
- Playwright on Linux covers Chromium, Firefox and WebKit. Safari on macOS still needs a separate check.
