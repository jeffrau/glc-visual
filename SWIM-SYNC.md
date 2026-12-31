# Swim Studio imports

The model workspace follows Swim Studio 0.7.0 at `a0efde13cebe9329e36e84e1d610a74b938dba03`. The subsequent review through [Swim Studio](https://jeffrau.ca/swim/) at `846184962f09ec645e68d2b80969149a1793c0e3` covers the example grid, spin-plane controls, mobile preview and spiral inspector. The repositories have independent source trees. Updates and reviews are manual in both directions. Retain the [MIT notice](studio/LICENSE) and the notices under `studio/fonts` and `studio/js`.

| Swim source | GLC Visual | Local changes |
| --- | --- | --- |
| `web/studio/index.html`, `style.css`, `fonts/` | Root HTML, `studio/style.css`, `studio/fonts/` | GLC header and workspaces, local fonts and additional rules in `studio/glc.css`, `calculation.css` and `results.css` |
| `web/studio/js` | `studio/js` | Preserve filenames and classic script order. The model editing, symmetry, geometry, placement, constraints, notation and rendering modules remain recognizable. |
| `app.js`, `sheet.js`, `context.js`, `viewer.js`, `units-ui.js` | Same names | GLC workspace routing, selections, initial cell repeats, reference and spin controls. Camera orientation and drag controls follow Swim in every dimension. `glc.js` and `couplings.js` contain GLC-specific behavior. |
| `symmetry.js`, `symmetry-ui.js`, `supercell.js`, `examples.js` | Same names | Preserve site spin metadata, remap momenta and supply GLC plans and examples. |
| `group-picker.js`, `inline-add.js`, `bond-editor.js`, `coordinates.js` | Same names | Group search, site and bond previews and symmetry-constrained tensor editing. GLC shows spin directions only for references that use them. |
| `ion-picker.js`, `ions.js` | Same names | One ion for all sites. The optional weight correction lives in `src/studio/spectral-lines.js`. |
| `web/studio/tests/symmetry-editor.cjs`, `magnetic.cjs` | `tools/model-editor.mjs`, `tools/calculation-page.mjs` | Browser checks for editing, previews and neutron spectra |
| `web/studio/tests/symmetry.test.cjs` | `tests/symmetry.cjs` | Local bundle and GLC supercell and metadata tests |

GLC owns the calculation and results modules in `src/studio`, the direct WebAssembly worker, file formats, series analysis and figure tools. Importing a compatible Swim JSON file uses the model only. A saved GLC Visual draft retains all editor constraints. An expanded GLC model is a list of physical sites and bonds.

The controls from Swim’s spiral editor seed an explicit commensurate supercell here. GLC keeps the right-handed laboratory normal, translation, phase and spin preview. Only the finite supercell and its editable spins enter the calculation. The inspector selection stays in the draft. Swim’s rotating-frame solver, spin-wave settings and Ewald interaction are outside this interface. Import rejects active spiral and dipolar terms to prevent a silent change to the model.

## Conventions to check when updating

- Use `Model.exchanges()`. Each undirected bond occurs once, with the tensor for that image. A reversal transposes the tensor. The single-ion tensor enters once. Swim’s directed spin-wave export has different counting conventions.
- Studio stores the laboratory field times the Bohr magneton in meV. The site frame supplies the moment matrix once. Preserve an imported GLC magnetic-moment scale. An independent high-field reference is a spin-space energy.
- Reorder periodic axes first for GLC. Open edges cut crossing bonds. Use the reduced reciprocal cell and preserve Cartesian positions for oblique strips and slabs.
- The editor’s symmetry expansion is independent of GLC’s optional spglib reduction. The serial browser solver receives explicit interactions and uses no solver-side symmetry reduction.

## Magnetic form factors

Swim Studio’s `tools/ions.py` builds the offline table from `spinwaves/ions.json`, the free-ion Landé factors in `spinwaves/neutrons.py` and the four-Gaussian Ir⁴⁺ fit from notebook 07. The 80 standard entries use the [periodictable 2.1.0 coefficients](https://sources.debian.org/src/python-periodictable/2.1.0-1/periodictable/magnetic_ff.py) from [Brown, International Tables C §4.4.5](https://onlinelibrary.wiley.com/iucr/itc/Cb/ch4o4v0001/). The Pr³⁺ $j_2$ row comes from [Sunny 0.7.8](https://github.com/SunnySuite/Sunny.jl/blob/v0.7.8/src/FormFactor.jl). The Yb³⁺ coefficients are rounded and Ce³⁺ uses a combined fit.

Use the full scattering vector in Å$^{-1}$, including the reciprocal factor $2\pi$. The radial fits use $s=|\mathbf Q|/(4\pi)$. For entries with a Landé factor the amplitude is $j_0+(2/g-1)j_2$, where $j_2$ includes $s^2$. This $g$ is independent of the site moment tensor. Apply the squared amplitude once to the projected neutron weights and their coefficients.

## Shared crystal symmetry

The authoritative C++ implementation is [crystal-symmetry](vendor/crystal-symmetry/README.md) at `bd9f600898d3bafc3fcfe608259e5943a632e416`. Its snapshot in `vendor/crystal-symmetry/` includes the catalogue, tests, licenses and [file hashes](vendor/crystal-symmetry/source.json). The editor loads only `studio/crystal-symmetry.js`. Its version 1 request interface supplies geometry, Wyckoff positions, site and bond orbits, constraints and magnetic supercells.

With Python 3, Node, Emscripten, GNU Make, Eigen and nlohmann/json available, run from the website root.

```sh
rev=$(cat tools/crystal-symmetry-revision)
python3 -B vendor/crystal-symmetry/tools/snapshot.py check "$rev" vendor/crystal-symmetry
tools/build-symmetry.sh
node tests/symmetry.cjs
node tests/studio-model.test.mjs
```

The script verifies the snapshot and builds in a temporary copy. It checks the catalogue and upstream Wasm fixtures before installing the browser bundle. No separate Swim checkout, remote fetch or solver rebuild is needed. Use the same Emscripten toolchain when comparing bundles byte for byte.

For an update, use the [upstream export procedure](vendor/crystal-symmetry/README.md#consumers) with a full commit ID and a fresh directory. Test the candidate in a disposable copy of this project with the new revision in `tools/crystal-symmetry-revision`. Review source changes upstream. Replace the complete snapshot, pin and browser bundle together after testing. Keep the snapshot unmodified.

## Manual update

1. Compare the pinned Swim tree with the proposed source revision. Port model changes by feature, preserving the GLC differences above. Keep solver and material-specific settings out of shared editor logic.
2. Keep the shared crystal-symmetry pin independent of the editor revision. Review the JavaScript protocol and saved coefficient conventions when either side changes.
3. `node tools/three.mjs` regenerates the classic Three.js subset. `node tools/plot-tex.cjs` regenerates the canvas glyph outlines. Review license notices alongside the browser assets.
4. Run the local [checks](README.md#checks). Trace the same edits in both model builders on desktop and phone. Compare sites, translated bonds, distinct tensors, fields, axes and shell counts. Exercise explicit, constrained and detached models, a magnetic supercell and an open edge.
5. Port generally useful improvements back separately when authorized. Record the source commit and intentional differences here. Keep publication manual on the website’s existing branch.
