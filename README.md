# GLC Visual

**NO CI OR GITHUB ACTIONS. Run all builds and tests locally. Keep the website at the root of `main`.**

[Open GLC Visual](https://jeffrau.ca/glc-visual/) · [Browser benchmark](https://jeffrau.ca/glc-visual/benchmark.html) · [Example timings](https://jeffrau.ca/glc-visual/benchmark.html#examples)

Build a spin model, plan a linked-cluster calculation and explore the resulting series or dispersion. The browser runs the C++ [GLC](https://github.com/jeffrau/glc) solver directly as WebAssembly in a local Web Worker. The same worker evaluates Padé approximants and spectra. Calculations run locally and require no account.

The [public site](https://jeffrau.ca/glc-visual/) uses the same Google Analytics tag as GLC to measure visits to the app and benchmark pages. Visual sends no model inputs or calculation results to Analytics. The tag loads only on `https://jeffrau.ca`.

## Serving the site

The repository root on `main` is the website. Serve it over HTTPS or run `node tools/serve.mjs` and open [localhost](http://127.0.0.1:8000/). The site includes both WebAssembly modules, math renderers and fonts. The solver loads on the first calculation, input check or numerical analysis. **Save Python** downloads a standalone script for a native installation.

Keep `.nojekyll` with the site and serve `.mjs` as JavaScript and `.wasm` as `application/wasm`. GitHub Pages uses `main` at `/(root)`. The site also works under a path such as `/glc-visual/`.

## Model

The first draft is a honeycomb antiferromagnet. **New** starts a blank unit cell. **Examples → Calculations** offers [14 editable examples](docs/EXAMPLES.md). Filter by Ising, high field or thermal expansion. Start with **Square Néel state** for a dispersion and staggered response, **Kitaev in a [111] field** for neutron intensities or **Kagome correlations** for equal-time correlations. Select **Plan calculation → Run** to calculate the result.

**Originals** keeps all 16 earlier models and plans. **Lattices** offers 12 starting cells. The calculation thumbnails come from the pinned WebAssembly solver. Opening the library only displays static previews.

**Open** also reads compatible Swim Studio models, retaining crystal constraints, exchange tensors, fields and directions. GLC starts these with a thermal plan. Files with a rotating-frame spiral or enabled Ewald dipoles require changing the source model before import.

- **Lattice** edits vectors, basis positions, global or local fields, open edges and supercells. Choose **No symmetry** for direct entry. Under **Symmetry**, search for a layer or space group by number or symbol, or filter by crystal system and point group. Numeric fields accept fractions and arithmetic. **Supercell** includes **Open edges**. Leave the repeats at one to open an edge without enlarging the cell. The Cells control changes only the displayed repetitions.
- **Sites** edits positions, moment frames, local axes, single-ion tensors and spin spaces. Use a positive integer or half-integer quantum spin for all sites or override it by site or orbit. Classical Heisenberg, planar and Ising variables have unit length. A planar normal or Ising axis belongs to the spin space.
- **Exchanges** edits a single translated bond, a shell or an orbit. Enter scalar, component or full tensor values. For a symmetry orbit, select a bond and edit or paste its full matrix in global or local coordinates. **Project onto symmetry** previews the allowed tensor. **Apply** updates all equivalent bonds in one undoable step. In an unconstrained model, use **Shared parameters** to add an energy times a coefficient matrix to several exchanges. **Use current values** replaces a formula with its evaluated tensor.
- **Reference** selects the thermal trace, Ising axes or a high-field expansion. For high field, use the physical onsite terms or independent spin-space reference fields. Choosing **None** leaves stored directions available for later editing and omits them from thermal requests.

**Add site** and **Add exchange** open below their lists. Toggle **Preview** to inspect the change. Press **Add site** or **Add exchange** to keep it, or close the form to discard it.

Under **Supercell → Ordering vector**, a single period-two vector reverses the translated spins. For longer periods, choose a Cartesian spin plane or supply a signed normal. Select a site in the preview or step through the spin directions with the arrows. **Apply supercell** makes the copies individually editable. Thermal traces omit the reference directions.

Select spheres and bonds to edit them. Drag to rotate any model, including chains and layers. Shift-drag or middle-drag to pan. Choose **c** for a face-on view of a standard layer, or the cube to restore the default angle. Use the wheel or pinch to zoom. The desktop divider resizes the editor. On narrow screens tap a tab or drag the handle to resize the sheet.

## Calculation

Choose **Plan calculation** to keep the lattice in view while editing **Expansion**, **Measurements** and **Solver**. **Inspect input** shows a summary and the native GLC request. **Save Python** exports a standalone calculation for a matching native installation. **Run** starts a worker. **Stop** terminates it. **Open saved** becomes available when the calculation input and solver build match a completed run.

All 14 calculation examples start on **Automatic**. GLC chooses the algorithm for the current model, order and measurements. Open **Run details** to see the choice. For example, the transverse-field Ising chain uses ordinary clusters at order 6 and abstract graphs at order 17. You can still select a specific algorithm in **Solver**.

For Ising expansions, **Automatic** lets GLC choose an algorithm for the main calculation and a separate one for the static response. Eligible branching models can use induced abstract graphs. The fourth-order square Néel dispersion with staggered magnetization and susceptibility uses induced sites for both calculations. **Run details** shows those choices and the number of finite static solves.

For classical high-temperature calculations, **Automatic** uses vertex renormalization for supported uniform measurements. Adding equal-time covariances selects ordinary clusters. Choose **Interaction clusters** to use ordinary clusters for a uniform calculation as well. **Inspect input** shows the selected kernel.

Define spin or moment projections with site weights, bond energies, tensor correlations or Hermitian onsite operators. The matrix editor supports site dimensions up to 32. Thermal runs support expectations, all or selected susceptibility pairs and equal-time covariances.

For an Ising or high-field expansion, choose the quantity in **Measurements**. **Add expectation**, **Add static response** and **Add dynamical structure factor** each let you define an operator in place or reuse an existing one. A static response measures the negative curvature of the ground-state energy under a perturbation. An Ising auxiliary field $h_{\mathrm{aux}}$ vanishes at $\lambda=1$. Set it to zero to request a static response or a dynamical structure factor.

For the one-particle magnetic signal, choose **Add unpolarized neutron scattering**. This includes dispersion and uses all sites with their own $g$ tensors. No direction input is needed. For a single spin or moment component, choose **Add dynamical structure factor** (or **Add spectral probe**) and select $x$, $y$ or $z$. **Custom** measures $\mathbf u\cdot\mathbf S_i$ or $\mathbf u\cdot\boldsymbol\mu_i$. The vector is used as entered. Doubling its length multiplies the spectral weight by four.

**Solver** shows the execution mode, arithmetic and limits. The WebAssembly build uses one thread and a 113-bit significand.

**Maximum clusters** defaults to **Automatic**. GLC estimates the memory required as the cluster inventory grows. Enter a positive count for an additional limit. Clear the field to restore automatic growth. Saved explicit counts are preserved. **Run details** shows the estimated peak inventory size when GLC reports it. A limit error links back to the corresponding setting.

**Support workspace** and **Local workspace** each default to 1,024 MiB. Increase either in **Solver → Memory** up to 4,095 MiB, the largest whole MiB count that fits in a 32-bit byte count. These are independent limits on estimated workspace use. The solver allocates memory as needed and shares up to 4 GiB across both workspaces, other solver data and results. A browser can run out of memory earlier.

The order is fixed when you press **Run**. Reported cluster sizes can exceed the requested expansion order, for example when evaluating a second derivative for a static response. The timer shows elapsed time.

## Results

**History** shows the result size and a delete button on each row. Reopen any result without replacing the draft. Use **Undo** to restore the last deletion while History is open. **Clear all** asks for confirmation and removes every saved calculation in this browser for this origin, including any hidden by a search. It preserves the model draft. **Edit calculation** restores the saved inputs. **Compare** shows two results and links compatible plots. **Run details** includes solver diagnostics. Open a native result from disk or drop it onto the page. Select a companion `.json.sites.json` alongside a grouped result. The editor currently constructs individual spins. Grouped dimers, trimers, general local systems and NLCE remain outside this builder.

Thermal plots open on $T$. The initial interval uses the bond tensors, coordination and spin variances, including $S(S+1)/3$ for quantum spins. The heat capacity and susceptibility coefficients can raise the lower temperature bound when corrections are large. This starting interval cannot establish convergence. **Reset** restores it. The free energy follows from the original log partition series, with first Laurent power −1.

Edit either horizontal limit below the graph or the vertical limits beside it. The fields accept fractions and arithmetic. **Auto** fits the vertical range. Switch to $\beta$ beside the series selector. Thermal ranges exclude negative $\beta$ and singular endpoints.

Use **Units** to display Studio temperatures in kelvin or as $k_BT$ in your energy unit. The $\beta$ axis uses the reciprocal energy unit. Switching units also rescales energy and susceptibility plots, dispersion and their readouts, preserving the physical interval. Studio stores inputs and series in the meV and Å convention. Coefficient tables, downloaded approximant data and GLC results retain that convention. Standalone GLC results keep their original units.

**Add dispersion** requests the one-particle hopping series. A dynamical structure factor includes this series and the probe transitions. In **Results**, **Edit path** reevaluates the stored series without running another cluster expansion. Enter momenta or choose symmetry points, then drag rows or use the arrow keys on a handle to reorder them. Each saved result remembers its own path.

**Unpolarized neutrons** shows the one-particle intensity per site. With the default unit magnetic form factor, the intensity is

$$I_\perp(\mathbf Q,\omega)=\sum_{\alpha,\beta}(\delta_{\alpha\beta}-\hat Q_\alpha\hat Q_\beta)\operatorname{Re}S_{\mu}^{\alpha\beta}(\mathbf Q,\omega).$$

To include a magnetic form factor, choose **Sites** → **Magnetic ion** in the model, then check the ion’s form factor in **Results** under **Unpolarized neutrons**. The same ion applies to every site. The plot and the two weight exports include $|f(\mathbf Q)|^2$ when checked. Changing this setting leaves the energies, individual probes and stored series unchanged. Use physical lattice lengths in Å for the momentum dependence.

The projection uses the full Cartesian scattering vector in the chosen zone. The intensity at $\mathbf Q=0$ is undefined, so the table shows a dash and the CSV leaves the weight blank. Other reciprocal lattice points have a defined direction. **CSV** exports one row per spectral line, combining degenerate branches. **Weight coefficients (.csv)** exports the projected series for the integrated one-particle weight. Saved results with all three unit magnetic moment probes on all sites and their cross terms can also show this view.

For individual probes, **One-particle spectrum** opens on **Dynamical structure factor**. Select a probe to plot $S(\mathbf q,\omega)$. Each disk represents one energy, with area proportional to its weight for that probe. Degenerate branches share one disk with their summed weight. Switch to **Dispersion** to see individual branches. Move the marker or use the arrow keys to inspect a momentum. **CSV** exports branch energies and weights. **Export** → **Weight coefficients (.csv)** saves the series for the integrated one-particle weight of each probe along the current path.

Drag a rectangle to zoom, middle-drag or Shift-drag to pan, or use one finger to pan and two to pinch. Right-click a plot for **Back**, **Zoom out** and **Reset view**. The marker links curves to numerical values and approximants. Select Padé cells to plot fits or inspect rejections. Dlog-Padé displays the logarithmic derivative. Spread among fits is not a statistical uncertainty.

Partial sums run from light red to black, with black marking the highest order. **Figure** edits normalization, the palette, individual lines, labels, grid, legend and size. Use dollar signs around math. Add numeric CSV data in the displayed units with columns x,y and optional Δy or Δx,Δy.

Choose **Export** and a figure format to preview the plot. Choose an APS column width, screen or slide preset, or enter your own dimensions. Adjust the grid and legend before saving PDF, SVG, PNG or TIFF. Raster exports support 300 and 600 dpi. Preview changes apply only to that download. You can also export plot code, the original GLC result or a compressed `.glcproj` archive. The plot script takes the saved GLC result path as its first argument.

The header’s **Save** acts on the draft. **Export** in Results acts on the selected run. The draft uses local storage. Completed results, input snapshots and figure settings use IndexedDB in this browser and origin. History can reopen results from previous builds. Automatic reuse requires a matching build and input. Opening an archive creates an independent copy. Export anything you need to keep before clearing site data.

## Local development

Use Node.js 22 or newer. Run `npm ci --ignore-scripts` and `npm run dev`. Ordinary changes need no build. Refresh local browser dependencies with `node tools/vendor.mjs`. See [Swim Studio imports](SWIM-SYNC.md) before updating editor files or fonts. The [shared crystal-symmetry library](SWIM-SYNC.md#shared-crystal-symmetry) is pinned separately. Run `tools/build-symmetry.sh` for an offline rebuild of its browser adapter. The optional `npm run build` creates a standalone copy in `dist/`.

### Updating the solver

**Keep the live solver current with public GLC.** A confirmed solver release starts this manual update. Before every site push, run `npm run check:release`. It checks the public GLC main commit against the pin, verifies the compiled solver against its manifest and checks the downloadable sample versions. Resolve any mismatch before publishing. Ordinary tests and builds work offline.

Use an activated Emscripten SDK with C++20 support, Git, CMake, Ninja, Eigen, Boost and nlohmann/json. See the [build notes](docs/WASM.md) for the tested versions. Update `tools/glc-revision` to the confirmed public main commit. Rebuild from the unmodified archive.

```sh
tools/build-wasm.sh
node tools/samples.mjs
node tools/example-previews.mjs
```

Set `GLC_REPO` to a local clone containing the pinned commit for an offline build. The script reads a clean Git archive, preserving the checkout. Review the generated module, loader, manifest and examples together. Run the checks below and compare the Python exports with the matching native release. Check the release again immediately before pushing main.

After publication, run `npm run check:release -- --live` to compare the public manifest, loader and WebAssembly binary byte for byte with the tested files. Open the live site in a clean browser, confirm the displayed version and run the square Néel dispersion and a thermal example. Confirm the solver revision in the worker before reporting the update complete.

## Timing examples

Choose a calculation and an order in [Example timings](https://jeffrau.ca/glc-visual/benchmark.html#examples). Each press of **Measure** starts a fresh worker. Startup includes module loading and initialization and depends on the browser cache. The first solve and each of three repeats use the time reported inside the worker around the GLC call. They exclude model preparation, history and plotting. The same worker can reuse intermediate results, so use the first solve to choose a gallery order. Keep the tab visible and repeat the whole test for another independent first solve.

Run `node tools/browsers.mjs chromium --gallery-orders` to time every calculation at its starting order. Without the flag the browser test checks the controls at order 2. The gallery check below also reports the elapsed time from **Run** through the first plot, including startup and saving. It inspects the input afterwards. Check higher orders for new nonzero terms, memory use and time before updating the example and regenerating its preview. When updating the solver, compare Automatic with explicit graph calculations at the same order for Kagome correlations, square thermodynamics and the transverse-field Ising chain. Check the algorithm, coefficients, hopping where applicable and first-solve time in fresh workers.

## Checks

```sh
npm test
npm run benchmark
npx playwright install --with-deps chromium firefox webkit
npm run test:browsers
node tools/example-previews.mjs --check
node tools/gallery.mjs chromium firefox webkit
node tools/interactive.mjs chromium firefox webkit
node tools/model-editor.mjs chromium firefox webkit
node tools/calculation-page.mjs chromium firefox webkit
node tools/series-page.mjs chromium firefox webkit
npm run build
```

After changing a calculation or solver, regenerate the thumbnails with `node tools/example-previews.mjs` and inspect the differences. The figure tests require `pdftoppm` from `poppler-utils`. To check Python exports, activate an environment containing the pinned native GLC and run `node tools/check-exports.mjs`. Set `PYTHON` to select the interpreter. For the Python reference suite install `tools/requirements.txt` in that environment and run `PYTHONPATH=py python -m pytest -q py/tests`.

[Build and timings](docs/WASM.md) · [Worker protocol](docs/PROTOCOL.md) · [Source differences](docs/DEVIATIONS.md) · [Vista credits](VISTA-SYNC.md) · [MIT license](LICENSE)
