# Source and platform differences

- The solver is the latest public GLC at initial implementation, 0.31.0, pinned by full commit instead of the brief's 0.28.0. In this release NLCE is exposed as `glc.nlce`.
- Floating classical results from GLC use `classical.schema = "v1"` and omit the top-level schema version. The reader accepts that case without rewriting the original. Rational results use version 2.
- Standard `Series.coefficients_decimal` raises when original quad tokens are unavailable. The bridge then sends round-trip Python float representations. The app preserves original result text separately.
- The native 8 GiB default workspace size in `include/glc/clusters.hpp` wraps to zero on wasm32. The bridge passes 1 GiB each for the local and support workspace limits. This is a per-workspace bound. The upstream NLCE sequence tests need the same public limit arguments. Without these limits five tests stop at the order budget check.
- Playwright on Linux covers WebKit. Verification in Apple's Safari is still needed.
- MathJax 4 can split inline math into several SVGs at relation signs. The figure engine requests display mode so every label, including `n = 9`, produces a single complete outline group.
- Interactive shell search uses reciprocal-vector bounds in JavaScript so cell edits work before Python starts. The wheel tests compare every link of the first three shells with `glc.neighbours` on all twelve library lattices. The Shastry–Sutherland preset selects two orthogonal dimers from the second shell. Previewing that shell shows all its links.
- The editor uses KaTeX with locally served STIX Two fonts. The figure engine swaps in a complete MathJax SVG once all labels have been converted to paths.
- A draft model is independent of completed runs. Each new calculation creates a project with a snapshot. Model edits leave earlier results intact.
