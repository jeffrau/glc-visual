# GLC Visual

A static browser interface for [General Linked Cluster](https://github.com/jeffrau/glc). The Series workspace opens saved GLC results directly. Run and Padé use the real Python package in a Web Worker with Pyodide. No account, server-side computation or analytics are involved.

**Build a model.** Model opens a high-temperature quantum spin calculation. Choose one of twelve lattices and the spin. GLC finds the first three neighbour shells. Set isotropic exchanges for whole shells, select individual bonds to enter any real 3 × 3 exchange matrix, or add a bond by its sites and cell shift. Blue lines mark translated copies of the selected bond. Black dots with numbers mark the original cell. Inspect Input checks the resulting native request. After a run, Model reopens the stored model for editing.

**Run an example.** Choose Run in the top bar. Pick a square Heisenberg model, classical planar model or alternating chain. Adjust the exchange, expansion order, measurements or cluster limit. Inspect Input shows GLC’s description and native request. Run opens the completed result in Series. From an existing project the new result is added to that project. Open Saved Result reuses a matching run from local history at the same solver revision. Save Python Script writes a standalone native calculation.

**Explore results.** Drop a GLC result or open a saved example. Switch between site and cell normalizations, compare partial sums, inspect coefficient ratios and review diagnostics. Use Open inside a project to add another result. Grouped calculations have an optional companion named `<result>.json.sites.json`. Select it together with the result.

Original files and recent projects stay in IndexedDB. Save exports a compressed `.glcproj` archive containing the project and every result. Reopening an archive creates an independent local copy. Clearing site data removes browser-local copies.

**Compare approximants.** Open Padé to start the analysis worker. Drag the marker, or step with its arrow keys. Pick values to plot the corresponding fits. Choose Partial Sums to return. Dlog-Padé plots the logarithmic derivative. Save Table preserves the full GLC response, including rejected fits. Spread among fits is not a statistical uncertainty.

**Make a figure.** Drag to zoom, Shift-drag to pan and double-click to reset. Enable Evaluate to move a marker across the curves. In the Figure tab, Compare with Data accepts numeric CSV files with columns x,y, optional Δy or both Δx and Δy. Data hide automatically when you change the horizontal variable. The Figure tab sets the page size, legend, grid and labels. Use dollar signs around math. SVG and PDF embed STIX 2 glyphs as paths. PNG and TIFF support 300 and 600 dpi. Changes are stored separately for each series in the project. Python exports a Matplotlib script for the plotted data. Pass the path of the saved result as its first argument.

The current interface covers lattice-based spin models, example calculations, partial sums, Padé and Dlog-Padé comparisons and single-panel figures. Free cell and site editing, structure-file import, symmetry tools, further expansion and analysis methods, sweeps, NLCE and full offline operation remain future work.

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
