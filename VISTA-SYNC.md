# Vista imports

All imports below are from [Vista at 03b1f18](https://github.com/jeffrau/vista/tree/03b1f188fe51ba1ffaf7713d5162e7d5aa131116), the public revision used for this interface. Vista's MIT notice is identical to the one in [LICENSE](LICENSE).

| Source and destination | Changes |
| --- | --- |
| `style.css` | Kept the design tokens, base rules and top bar. Added styles for the benchmark. |
| `katex-stix.css` | Serve STIX Two from the local npm package. |
| `src/ui/arithmetic.js` | Added provenance. The editor uses its fraction and arithmetic parser. |
| `src/ui/panes.js`, `src/ui/sheet.js` | Added provenance. The workspaces use resizable panes on desktop and stacked content on small screens. The original sheet is unused. |
| `sw.js` | Scope the network-first cache to this project and its CDN dependencies. |
| `src/viewer/pdf.js` | Keep extra precision in small glyph transforms. Add creator and creation date. |
| `src/viewer/tiff.js` | Provenance comment only. |
| `tests/pdf.test.js` → `tests/pdf.test.mjs` | Kept the PDF and TIFF tests. Removed the independent lattice renderer test and import. |
