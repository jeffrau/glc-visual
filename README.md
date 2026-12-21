# GLC Visual

**NO CI OR GITHUB ACTIONS. Run all builds and tests locally. Keep the website at the root of `main`.**

[Open GLC Visual](https://jeffrau.github.io/glc-visual/)

A static browser interface for [General Linked Cluster](https://github.com/jeffrau/glc). The Series workspace opens saved GLC results directly. Run and Padé use the real Python package in a Web Worker with Pyodide. No account, server-side computation or analytics are involved.

## Serving the site

The repository root on `main` is the website. Serve it over HTTPS or run `node tools/serve.mjs` and open [localhost](http://127.0.0.1:8000/). No package installation or build is needed to use the site. The prebuilt GLC wheel, browser modules and fonts are included. Pyodide and MathJax load from jsDelivr on demand.

`index.html` works at the domain root or under a path such as `/glc-visual/`. Keep `.nojekyll` with the site so static hosts that support it preserve Python files such as `__init__.py`. GitHub Pages serves these files directly from `main` at `/(root)`. Publishing needs no custom workflow or separate branch.

## Workspaces

**Model** opens with a honeycomb example on first use and restores the last draft afterwards. Start from a blank cell, choose one of twelve lattices, or load a model from a file. Edit the three cell vectors, the number of periodic directions and the basis. Enter fractions or arithmetic expressions directly. Choose fractional or Cartesian positions in Sites. Set quantum or classical spins, moment tensors, fields and local product groups.

Drag a planar model to pan. Drag a three-dimensional model to orbit, hold Shift to pan and scroll to zoom. Select a sphere to edit a site or a cylinder to edit a bond. In Bonds, click a distance to inspect a complete neighbour shell around a site. Coordination counts neighbours of that site. Links count distinct undirected bonds per primitive cell. The checkbox applies the shell to the model.

Choose Add bond and click two sites, including translated copies, or type their cell shift. Edit a full real exchange matrix in the stored direction. Reverse transposes every matrix. In Parameters, assign a shared isotropic exchange to one bond or a whole shell. Bonds can also carry a constant matrix plus a sum of parameter-weighted matrices. Use Check to review the evaluated matrices and send the input to GLC. Save model downloads an editable `.model.json` file.

**Run** keeps the same lattice in view. Choose a high-temperature, high-field, Ising or local-product expansion. Set the order and reference, choose measurements, and set enumeration and memory limits. Inspect input shows the request GLC will receive. Save Python exports the calculation for native use. Run opens the result in a new local project. History lists completed calculations. Open saved result reuses a matching input at the same solver revision.

In **Measure**, each operator has an editable name and a live formula. For spin projections and magnetic moments, choose a direction and select sites or enter weights. For bond correlations, choose a tensor and the bonds it acts on. Bond energy uses the exchange already in the model. For a general on-site observable, edit the upper triangle of a Hermitian matrix at each quantum site. This editor supports local dimensions up to 32.

For thermal runs, choose means alone or add all, diagonal or selected susceptibility pairs. Equal-time covariances take a list of momenta. The other expansions offer an expectation, a static response, excitations and a dynamical structure factor, subject to GLC's restrictions for each expansion.

**Series** opens results from Run, a dropped GLC result file or a saved project. Inspect coefficients, compare partial sums, change site or cell normalization, or expand Diagnostics. Open model for editing restores the model and calculation options saved with an app run. For imported results, editable inputs depend on the native model data available. Open inside a project adds another result. For grouped calculations, select the companion `<result>.json.sites.json` together with the result.

Thermal plots open on $T$. Use the $T$ and $\beta$ buttons beneath the plot to switch axes. The plot keeps $\beta$ nonnegative and excludes zero where the function is singular. Free Energy is derived from the log partition function, with the leading Laurent coefficient at order −1. Curve labels show the truncation order of the original series. Free-energy Padé curves and tables transform fits of the log partition function. The original result file is unchanged.

Expand Padé table to start the analysis worker. Drag the marker or step with its arrow keys. Choose cells to plot fits. Dlog-Padé plots the logarithmic derivative. Save Table includes rejection reasons. Spread among fits is not a statistical uncertainty.

Drag a rectangle over the plot to zoom both axes. Hold the middle mouse button or Shift while dragging to pan. On a touch screen, pan with one finger and pinch with two. Double-click or use Reset to restore the initial range. Evaluate moves a marker across the curves. Use the Figure tab to choose a palette, override individual curve colours and set size, legend, grid and labels. Use dollar signs around math. Compare with Data accepts numeric CSV files with columns x,y, optional Δy or both Δx and Δy. Data hide automatically when you change the horizontal variable. SVG and PDF embed STIX 2 glyphs as paths. PNG and TIFF support 300 and 600 dpi. Figure settings are stored separately per series. The exported Matplotlib script takes the saved result path as its first argument.

**Projects** lists recent projects and three examples. The draft model is kept in local storage. Original result files, run snapshots and figure settings stay in IndexedDB. Save project exports a compressed `.glcproj` archive. Reopening an archive creates an independent local copy. Clearing site data removes local copies.

Structure-file import, symmetry reduction, parameter sweeps, NLCE and full offline operation remain future work.

**Browser benchmark.** Check the square Heisenberg antiferromagnet, classical planar ferromagnet and alternating chain, exercise a solver limit, and time orders 6, 8 and 9. Downloadable results are the original files written by `glc.Result.save`. Keep the chain's site map beside its result.

## Local development

Use Node.js 22 or newer. Run `npm ci --ignore-scripts` and `npm run dev` to use local Pyodide and MathJax packages. Edit the site directly. Ordinary changes need no build. After updating KaTeX, STIX Two Text or Three.js, run `node tools/vendor.mjs` and review the changes in `vendor/`. The optional `npm run build` creates a standalone copy in `dist/`.

### Updating the solver

Use Linux, Python 3.14 in a virtual environment, a C++20 compiler, Git, Ninja, CMake, Eigen, Boost and nlohmann/json. On Ubuntu 24.04 the header packages are `libeigen3-dev libboost-dev nlohmann-json3-dev`. The figure tests use `pdftoppm` from `poppler-utils`.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/requirements.txt
tools/build-wheel.sh
node tools/samples.mjs
```

The SDK and cross-build environment download on the first wheel build. Review the new wheel, its manifest and the refreshed examples together. Keep only the wheel identified by `wheels/manifest.json`.

## Checks

```sh
npm test
npm run benchmark
npx playwright install --with-deps chromium firefox webkit
npm run test:browsers
node tools/series-page.mjs
node tools/interactive.mjs
npm run build
```

With a matching native GLC installed, run `PYTHONPATH=py python -m pytest -q py/tests` and `PYTHONPATH=py python tools/native-benchmark.py`. For additional upstream tests set `GLC_REPO` to a clone containing the pinned revision and run `node tools/upstream.mjs`. That check downloads pytest into the Pyodide package cache.

[Build and timings](docs/WHEEL.md) · [Worker protocol](docs/PROTOCOL.md) · [Source differences](docs/DEVIATIONS.md) · [Vista credits](VISTA-SYNC.md) · [MIT license](LICENSE)
