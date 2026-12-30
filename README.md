# GLC Visual

**NO CI OR GITHUB ACTIONS. Run all builds and tests locally. Keep the website at the root of `main`.**

[Open GLC Visual](https://jeffrau.github.io/glc-visual/) · [Browser benchmark](https://jeffrau.github.io/glc-visual/benchmark.html)

Build a spin model, plan a linked-cluster calculation and explore the resulting series or dispersion. The browser runs the C++ [GLC](https://github.com/jeffrau/glc) solver directly as WebAssembly in a local Web Worker. The same worker evaluates Padé approximants and spectra. No account, remote computation or analytics are involved.

## Serving the site

The repository root on `main` is the website. Serve it over HTTPS or run `node tools/serve.mjs` and open [localhost](http://127.0.0.1:8000/). The site includes both WebAssembly modules, math renderers and fonts. The solver loads on the first calculation, input check or numerical analysis. **Save Python** downloads a standalone script for a native installation.

Keep `.nojekyll` with the site and serve `.mjs` as JavaScript and `.wasm` as `application/wasm`. GitHub Pages uses `main` at `/(root)`. The site also works under a path such as `/glc-visual/`.

## Model

The first draft is a honeycomb antiferromagnet. **New** starts a blank unit cell. **Examples** offers 12 starting lattices and 16 models with editable calculation plans. **Open** also reads a Swim Studio model, retaining crystal constraints, exchange tensors, fields and directions. Its spin-wave plan is replaced by a thermal GLC plan.

- **Lattice** edits vectors, basis positions, global or local fields, open edges and supercells. Choose unconstrained entry or fit a layer or space group. Use fractions and arithmetic in numeric fields. Preview changes before applying a supercell. The Cells control changes only the displayed repetitions.
- **Sites** edits positions, moment frames, local axes, single-ion tensors and spin spaces. Use a positive integer or half-integer quantum spin for all sites or override it by site or orbit. Classical Heisenberg, planar and Ising variables have unit length. A planar normal or Ising axis belongs to the spin space.
- **Exchanges** edits a single translated bond, a shell or an orbit. Enter scalar, component or full tensor values. In an unconstrained model, use **Shared parameters** to add an energy times a coefficient matrix to several exchanges. **Use current values** replaces a formula with its evaluated tensor.
- **Reference** selects the thermal trace, Ising axes or a high-field expansion. For high field, use the physical onsite terms or independent spin-space reference fields. Choosing **None** leaves stored directions available for later editing and omits them from thermal requests.

Select spheres and bonds to edit them. Drag to rotate any model, including chains and layers. Shift-drag or middle-drag to pan. Choose **c** for a face-on view of a standard layer, or the cube to restore the default angle. Use the wheel or pinch to zoom. The desktop divider resizes the editor. On narrow screens tap a tab or drag the handle to resize the sheet.

## Calculation

Choose **Plan calculation** to keep the lattice in view while editing **Expansion**, **Measurements** and **Solver**. **Inspect input** shows a summary and the native GLC request. **Save Python** exports a standalone calculation for a matching native installation. **Run** starts a worker. **Stop** terminates it. **Open saved** becomes available when the calculation input and solver build match a completed run.

For classical high-temperature calculations, **Automatic** uses vertex renormalization for supported uniform measurements. Adding equal-time covariances selects ordinary clusters. Choose **Interaction clusters** to use ordinary clusters for a uniform calculation as well. **Inspect input** shows the selected kernel.

Define spin or moment projections with site weights, bond energies, tensor correlations or Hermitian onsite operators. The matrix editor supports site dimensions up to 32. Thermal runs support expectations, all or selected susceptibility pairs and equal-time covariances. Reference expansions can request expectations, static response, excitations and dynamical structure factors subject to GLC’s restrictions. Enter momenta or choose symmetry points and reorder the path by dragging or keyboard.

## Results

**History** reopens a stored result without replacing the draft. **Edit calculation** restores the saved inputs. **Compare** shows two results and links compatible plots. **Run details** includes solver diagnostics. Open a native result from disk or drop it onto the page. Select a companion `.json.sites.json` alongside a grouped result. The editor currently constructs individual spins. Grouped dimers, trimers, general local systems and NLCE remain outside this builder.

Thermal plots open on $T$. Switch to $\beta$ beneath the series selector. Thermal ranges exclude negative $\beta$ and singular endpoints. The free energy is derived from the original log partition series, with its first Laurent power at −1. Studio inputs use meV and Å internally. Display preferences change the inputs’ presentation. Thermal plots for new Studio runs use energy units with $k_B=1$.

Drag a rectangle to zoom, middle-drag or Shift-drag to pan, or use one finger to pan and two to pinch. Reset restores the initial range. The marker links curves to numerical values and approximants. Select Padé cells to plot fits or inspect rejections. Dlog-Padé displays the logarithmic derivative. Spread among fits is not a statistical uncertainty.

**Figure** edits the palette, individual lines, labels, grid, legend and size. Use dollar signs around math. Add numeric CSV data with columns x,y and optional Δy or Δx,Δy. Export SVG, PDF, PNG, TIFF, plot code, the original GLC result or a compressed `.glcproj` archive. The plot script takes the saved GLC result path as its first argument.

The header’s **Save** acts on the draft. **Export** in Results acts on the selected run. The draft uses local storage. Completed results, input snapshots and figure settings use IndexedDB in this browser and origin. History can reopen results from previous builds. Automatic reuse requires a matching build and input. Opening an archive creates an independent copy. Export anything you need to keep before clearing site data.

## Local development

Use Node.js 22 or newer. Run `npm ci --ignore-scripts` and `npm run dev`. Ordinary changes need no build. Refresh local browser dependencies with `node tools/vendor.mjs`. See [Swim Studio imports](SWIM-SYNC.md) before updating editor files or fonts. The [shared crystal-symmetry library](SWIM-SYNC.md#shared-crystal-symmetry) is pinned separately. Run `tools/build-symmetry.sh` for an offline rebuild of its browser adapter. The optional `npm run build` creates a standalone copy in `dist/`.

### Updating the solver

Use an activated Emscripten SDK with C++20 support, Git, CMake, Ninja, Eigen, Boost and nlohmann/json. See the [build notes](docs/WASM.md) for the tested versions. Update `tools/glc-revision` to a reviewed public commit, then run the following commands.

```sh
tools/build-wasm.sh
node tools/samples.mjs
```

Set `GLC_REPO` to a local clone containing the pinned commit for an offline build. The script reads a clean Git archive, preserving the checkout. Review the generated module, loader, manifest and examples together.

## Checks

```sh
npm test
npm run benchmark
npx playwright install --with-deps chromium firefox webkit
npm run test:browsers
node tools/interactive.mjs
node tools/calculation-page.mjs chromium firefox webkit
node tools/series-page.mjs chromium firefox webkit
npm run build
```

The figure tests require `pdftoppm` from `poppler-utils`. To check Python exports, activate an environment containing the pinned native GLC and run `node tools/check-exports.mjs`. Set `PYTHON` to select the interpreter. For the Python reference suite install `tools/requirements.txt` in that environment and run `PYTHONPATH=py python -m pytest -q py/tests`.

[Build and timings](docs/WASM.md) · [Worker protocol](docs/PROTOCOL.md) · [Source differences](docs/DEVIATIONS.md) · [Vista credits](VISTA-SYNC.md) · [MIT license](LICENSE)
