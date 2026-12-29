# Source and platform differences

- The [browser solver](WHEEL.md) uses GLC 0.32.1, pinned by full public commit. A revision-specific initialization change in the temporary build tree allows Clang to compile this version.
- The editor applies crystallographic constraints through the shared [crystal-symmetry](../vendor/crystal-symmetry/README.md) version 1 Wasm adapter. GLC receives the expanded sites and interactions. The GLC wheel runs with solver symmetry reduction disabled.
- The editor handles individual quantum and classical spins. The bridge and regression fixtures also exercise grouped sites in a dimer chain. The model editor does not yet construct custom groups.
- Floating classical results from GLC use `classical.schema = "v1"` and omit the top-level schema version. The reader accepts that case without rewriting the original. Rational results use version 2.
- Standard `Series.coefficients_decimal` raises when original quad tokens are unavailable. The bridge then sends round-trip Python float representations. The app preserves original result text separately.
- The native 8 GiB workspace default in `include/glc/clusters.hpp` wraps to zero on wasm32. The bridge passes 1 GiB each for the local and support workspace limits. The upstream NLCE sequence and thermal covariance tests use the same public limit arguments.
- The editor renders mathematics with KaTeX. The figure engine asks MathJax for display-mode SVGs to keep labels such as `n = 9` together as a single outline group.
- Each completed calculation keeps a model snapshot. Later edits to the draft leave earlier results intact.
- Playwright on Linux covers Chromium, Firefox and WebKit. Safari on macOS still needs a separate check.
