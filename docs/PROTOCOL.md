# Worker messages

Each module worker owns one GLC WebAssembly instance and processes one JSON request at a time. Results can take over the calculation worker after a successful run. The client sends an integer `id`, an `op` and the fields below. Each response echoes the id. The JavaScript adapter prepares the native request and dispatches it to the compiled C++ solver. All messages contain data only.

| Operation | Fields | Response value |
| --- | --- | --- |
| init, capabilities | None | Versions, solver revision, arithmetic, feature flags, module size and idle Wasm bytes |
| shells | model | GLC neighbour links in the first three shells of the model cell, before selecting any subset |
| check | run | Description and JSON-ready native request |
| run | run | Original GLC result text, optional sitesText, solver seconds |
| load | text, optional sitesText | Worker-local handle, backend, series names, observable names |
| series | handle, accessor, optional args object | Coefficients, decimal strings, order, variable, normalization |
| table | handle, name, at, degree, dlog | Full GLC Padé table, including rejection reasons and eligible range |
| approximant | handle, name, m, n, dlog, x | GLC fit evaluated at each series argument. A null sample breaks the plot at a pole. |
| spectrum | handle, momenta, optional at and order | GLC spectrum |
| release | handle | null |

The run format is illustrated by the three JSON files in `examples/`. The bridge accepts `high_temperature`, `ising` with per-site `axes`, `high_field` with optional `reference_fields`, and `local_product` using the model's blocks. Each bond has a scalar exchange or a constant matrix plus named matrix terms. The bridge resolves parameter values before calling GLC. Only floating arithmetic and explicit symmetry-off calculations are available.

Each entry in `measurements` selects a GLC operation. Named `observable` and `expectation` entries take an `operator`. Use `spin` or `moment` with a direction and optional site weights, `bond` with a correlation tensor, `bond_energy` with the model exchange, or `onsite` with one Hermitian matrix per basis site. Bond selections contain model bond IDs in their stored orientation. Omitting the selection includes all bonds. A complex entry is a real and imaginary pair. Select a susceptibility by its `first` and `second` operator names. The bridge also accepts `static_response`, `covariances`, `excitations` and `dynamical_structure_factor`.

The browser derives free energy per site or cell from the corresponding log partition series. Worker requests for fits use the original series name and expansion variable. For imported rational results, the reader converts reduced fractions for numerical analysis and includes the logarithmic offset. Conversion to the displayed quantity happens in the browser.

`init` returns `type: "ready"`. Other successes return `type: "done"` and a `value`. Exceptions return `type: "error"` and an `error` object containing type, message and traceback. Intermediate events are `progress` with size, count and elapsed seconds. Terminating the worker cancels the active request and invalidates all handles.
