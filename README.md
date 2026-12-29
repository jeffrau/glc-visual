# GLC Visual

**NO CI OR GITHUB ACTIONS. Run all builds and tests locally. Keep the website at the root of `main`.**

[Open GLC Visual](https://jeffrau.github.io/glc-visual/) · [Browser benchmark](https://jeffrau.github.io/glc-visual/benchmark.html)

Build a spin model, plan a linked-cluster calculation and explore the resulting series or dispersion. Calculations and Padé analysis use [GLC](https://github.com/jeffrau/glc) in a local Web Worker through Pyodide. No account, remote computation or analytics are involved.

## Serving the site

The repository root on `main` is the website. Serve it over HTTPS or run `node tools/serve.mjs` and open [localhost](http://127.0.0.1:8000/). The site includes the GLC wheel, symmetry module, math renderers and fonts. A plain static host loads the pinned Pyodide runtime from jsDelivr on demand. The development server uses local Pyodide when installed.

Keep `.nojekyll` with the site so that Python files such as `__init__.py` survive static hosting. GitHub Pages uses `main` at `/(root)`. The site also works under a path such as `/glc-visual/`.

## Model

The first draft is a honeycomb antiferromagnet. **New** starts a blank unit cell. **Examples** offers 12 starting lattices and 16 models with editable calculation plans. **Open** also reads a Swim Studio model, retaining crystal constraints, exchange tensors, fields and directions. Its spin-wave plan is replaced by a thermal GLC plan.

- **Lattice** edits vectors, basis positions, global or local fields, open edges and supercells. Choose unconstrained entry or fit a layer or space group. Use fractions and arithmetic in numeric fields. Preview changes before applying a supercell. The Cells control changes only the displayed repetitions.
- **Sites** edits positions, moment frames, local axes, single-ion tensors and spin spaces. Use a positive integer or half-integer quantum spin for all sites or override it by site or orbit. Classical Heisenberg, planar and Ising variables have unit length. A planar normal or Ising axis belongs to the spin space.
- **Exchanges** edits a single translated bond, a shell or an orbit. Enter scalar, component or full tensor values. In an unconstrained model, use **Shared parameters** to add an energy times a coefficient matrix to several exchanges. **Use current values** replaces a formula with its evaluated tensor.
- **Reference** selects the thermal trace, Ising axes or a high-field expansion. For high field, use the physical onsite terms or independent spin-space reference fields. Choosing **None** leaves stored directions available for later editing and omits them from thermal requests.

Select spheres and bonds to edit them. Drag to rotate any model, including chains and layers. Shift-drag or middle-drag to pan. Choose **c** for a face-on view of a standard layer, or the cube to restore the default angle. Use the wheel or pinch to zoom. The desktop divider resizes the editor. On narrow screens tap a tab or drag the handle to resize the sheet.

## Calculation

Choose **Plan calculation** to keep the lattice in view while editing **Expansion**, **Measurements** and **Solver**. Inspect input shows GLC’s description and native request. **Save Python** exports a standalone calculation for a matching native installation. **Run** starts a worker. **Stop** terminates it. **Open saved** becomes available when the calculation input and solver build match a completed run.

Define spin or moment projections with site weights, bond energies, tensor correlations or Hermitian onsite operators. The matrix editor supports site dimensions up to 32. Thermal runs support expectations, all or selected susceptibility pairs and equal-time covariances. Reference expansions can request expectations, static response, excitations and dynamical structure factors subject to GLC’s restrictions. Enter momenta or choose symmetry points and reorder the path by dragging or keyboard.

## Results

**History** reopens a stored result without replacing the draft. **Edit calculation** restores the saved inputs. **Compare** shows two results and links compatible plots. **Run details** includes solver diagnostics. Open a native result from disk or drop it onto the page. Select a companion `.json.sites.json` alongside a grouped result. The editor currently constructs individual spins. Grouped dimers, trimers, general local systems and NLCE remain outside this builder.

Thermal plots open on $T$. Switch to $\beta$ beneath the series selector. Thermal ranges exclude negative $\beta$ and singular endpoints. The free energy is derived from the original log partition series, with its first Laurent power at −1. Studio inputs use meV and Å internally. Display preferences change the inputs’ presentation. Thermal plots for new Studio runs use energy units with $k_B=1$.

Drag a rectangle to zoom, middle-drag or Shift-drag to pan, or use one finger to pan and two to pinch. Reset restores the initial range. The marker links curves to numerical values and approximants. Select Padé cells to plot fits or inspect rejections. Dlog-Padé displays the logarithmic derivative. Spread among fits is not a statistical uncertainty.

**Figure** edits the palette, individual lines, labels, grid, legend and size. Use dollar signs around math. Add numeric CSV data with columns x,y and optional Δy or Δx,Δy. Export SVG, PDF, PNG, TIFF, plot code, the original GLC result or a compressed `.glcproj` archive. The plot script takes the saved GLC result path as its first argument.

The header’s **Save** acts on the draft. **Export** in Results acts on the selected run. The draft uses local storage. Completed results, input snapshots and figure settings use IndexedDB in this browser and origin. Opening an archive creates an independent copy. Export anything you need to keep before clearing site data.

## Local development

Use Node.js 22 or newer. Run `npm ci --ignore-scripts` and `npm run dev`. Ordinary changes need no build. Refresh local browser dependencies with `node tools/vendor.mjs`. See [Swim Studio imports](SWIM-SYNC.md) before updating editor files or fonts. The [shared crystal-symmetry library](SWIM-SYNC.md#shared-crystal-symmetry) is pinned separately. Run `tools/build-symmetry.sh` for an offline rebuild of its browser adapter. The optional `npm run build` creates a standalone copy in `dist/`.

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
node tools/interactive.mjs
node tools/calculation-page.mjs
node tools/series-page.mjs
npm run build
```

With a matching native GLC installed, run `PYTHONPATH=py python -m pytest -q py/tests` and `PYTHONPATH=py python tools/native-benchmark.py`. For additional upstream tests set `GLC_REPO` to a clone containing the pinned revision and run `node tools/upstream.mjs`. That check loads pytest and NumPy into the Pyodide package cache.

[Build and timings](docs/WHEEL.md) · [Worker protocol](docs/PROTOCOL.md) · [Source differences](docs/DEVIATIONS.md) · [Vista credits](VISTA-SYNC.md) · [MIT license](LICENSE)
