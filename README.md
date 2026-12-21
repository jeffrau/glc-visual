# GLC Visual

A static browser interface for [General Linked Cluster](https://github.com/jeffrau/glc). The Series workspace opens saved GLC results directly. Run and Padé use the real Python package in a Web Worker with Pyodide. No account, server-side computation or analytics are involved.

## Workspaces

**Model** opens with a honeycomb example on first use and restores the last draft afterwards. Start from a blank cell, choose one of twelve lattices, or load a model from a file. Edit the three cell vectors, the number of periodic directions and the basis. Enter fractions or arithmetic expressions directly. Choose fractional or Cartesian positions in Sites. Set quantum or classical spins, moment tensors, fields and local product groups.

Drag a planar model to pan. Drag a three-dimensional model to orbit, hold Shift to pan and scroll to zoom. Select a sphere to edit a site or a cylinder to edit a bond. In Bonds, click a distance to inspect a complete neighbour shell around a site. Coordination counts neighbours of that site. Links count distinct undirected bonds per primitive cell. The checkbox applies the shell to the model.

Choose Add bond and click two sites, including translated copies, or type their cell shift. Edit a full real exchange matrix in the stored direction. Reverse transposes every matrix. In Parameters, assign a shared isotropic exchange to one bond or a whole shell. Bonds can also carry a constant matrix plus a sum of parameter-weighted matrices. Use Check to review the evaluated matrices and send the input to GLC. Save model downloads an editable `.model.json` file.

**Run** keeps the same lattice in view. Choose a high-temperature, high-field, Ising or local-product expansion. Set the order and reference, choose measurements, and set enumeration and memory limits. Inspect input shows the request GLC will receive. Save Python exports the calculation for native use. Run opens the result in a new local project. History lists completed calculations. Open saved result reuses a matching input at the same solver revision.

**Series** opens results from Run, a dropped GLC result file or a saved project. Inspect coefficients, compare partial sums, change site or cell normalization, or expand Diagnostics. Open model for editing restores the model and calculation options saved with an app run. For imported results, editable inputs depend on the native model data available. Open inside a project adds another result. For grouped calculations, select the companion `<result>.json.sites.json` together with the result.

Expand Padé table to start the analysis worker. Drag the marker or step with its arrow keys. Choose cells to plot fits. Dlog-Padé plots the logarithmic derivative. Save Table includes rejection reasons. Spread among fits is not a statistical uncertainty.

Drag a rectangle over the plot to zoom both axes, Shift-drag to pan and double-click to reset. Evaluate moves a marker across the curves. The Figure tab sets colours, size, legend, grid and labels. Use dollar signs around math. Compare with Data accepts numeric CSV files with columns x,y, optional Δy or both Δx and Δy. Data hide automatically when you change the horizontal variable. SVG and PDF embed STIX 2 glyphs as paths. PNG and TIFF support 300 and 600 dpi. Figure settings are stored separately per series. The exported Matplotlib script takes the saved result path as its first argument.

**Projects** lists recent projects and three examples. The draft model is kept in local storage. Original result files, run snapshots and figure settings stay in IndexedDB. Save project exports a compressed `.glcproj` archive. Reopening an archive creates an independent local copy. Clearing site data removes local copies.

Structure-file import, symmetry reduction, general onsite operators, parameter sweeps, NLCE and full offline operation remain future work.

**Browser benchmark.** Check the square Heisenberg antiferromagnet, classical planar ferromagnet and alternating chain, exercise a solver limit, and time orders 6, 8 and 9. Downloadable results are the original files written by `glc.Result.save`. Keep the chain's site map beside its result.

## Local development

Use Linux, Python 3.14 in a virtual environment, Node.js 22 or newer, a C++20 compiler, Git, Ninja, CMake, Eigen, Boost and nlohmann/json. On Ubuntu 24.04 the header packages are `libeigen3-dev libboost-dev nlohmann-json3-dev`. The figure tests use `pdftoppm` from `poppler-utils`.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/requirements.txt
npm ci --ignore-scripts
tools/build-wheel.sh
npm run dev
```

Open [localhost](http://127.0.0.1:8000/). The server uses the npm copy of Pyodide on loopback. Published builds load that same version from jsDelivr. The SDK and cross-build environment download on the first wheel build. Ordinary page edits need no rebuild. Run `node tools/samples.mjs` after updating the solver to refresh the example result files from the pinned wheel.

## Checks

```sh
npm test
npm run benchmark
npx playwright install --with-deps chromium firefox webkit
npm run test:browsers
node tools/series-page.mjs
npm run build
```

With a matching native GLC installed, run `PYTHONPATH=py python -m pytest -q py/tests` and `PYTHONPATH=py python tools/native-benchmark.py`. For additional upstream tests set `GLC_REPO` to a clone containing the pinned revision and run `node tools/upstream.mjs`. That check downloads pytest into the Pyodide package cache.

The workflow rebuilds the pinned wheel and tests it before uploading the site artifact. To publish, configure GitHub Pages to use GitHub Actions, then run **Build and test** manually on main. The optional repository variable `PUBLISH_PAGES=true` also enables deployment on pushes to main.

[Build and timings](docs/WHEEL.md) · [Worker protocol](docs/PROTOCOL.md) · [Source differences](docs/DEVIATIONS.md) · [Vista credits](VISTA-SYNC.md) · [MIT license](LICENSE)
