# Worker messages

Each module worker owns one interpreter and processes one JSON request at a time. The client sends an integer `id`, an `op` and the fields below. Each response echoes the id. No operation accepts Python source. The browser uses a fixed Python module and a fixed result accessor table.

| Operation | Fields | Response value |
| --- | --- | --- |
| init, capabilities | None | Versions, solver revision, arithmetic, feature flags, wheel size and idle Wasm bytes |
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

 `init` returns `type: "ready"`. Other successes return `type: "done"` and a `value`. Exceptions return `type: "error"` and an `error` object containing type, message and traceback. Intermediate events are `progress` with size, count and elapsed seconds, or `log` with a line. Terminating the worker cancels the active request and invalidates all handles.
