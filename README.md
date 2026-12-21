# GLC Visual

A static browser interface for [General Linked Cluster](https://github.com/jeffrau/glc). The first page runs the real Python package in a Web Worker with Pyodide. No account, server-side computation or analytics are involved.

**Browser benchmark.** Check the square Heisenberg antiferromagnet, classical planar ferromagnet and alternating chain, exercise a solver limit, and time orders 6, 8 and 9. Downloadable results are the original files written by `glc.Result.save`. Keep the chain's site map beside its result.

## Local development

Use Linux, Python 3.14 in a virtual environment, Node.js 22 or newer, a C++20 compiler, Git, Ninja, CMake, Eigen, Boost and nlohmann/json. On Ubuntu 24.04 the header packages are `libeigen3-dev libboost-dev nlohmann-json3-dev`.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/requirements.txt
npm ci --ignore-scripts
tools/build-wheel.sh
npm run dev
```

Open [localhost](http://127.0.0.1:8000/). The server uses the npm copy of Pyodide on loopback. Published builds load that same version from jsDelivr. The SDK and cross-build environment download on the first wheel build. Ordinary page edits need no rebuild.

## Checks

```sh
npm test
npm run benchmark
npx playwright install --with-deps chromium firefox webkit
npm run test:browsers
npm run build
```

With a matching native GLC installed, run `PYTHONPATH=py python -m pytest -q py/tests` and `PYTHONPATH=py python tools/native-benchmark.py`. For additional upstream tests set `GLC_REPO` to a clone containing the pinned revision and run `node tools/upstream.mjs`. That check downloads pytest into the Pyodide package cache.

The workflow rebuilds the pinned wheel and tests it before uploading the site artifact. To publish, configure GitHub Pages to use GitHub Actions, then run **Build and test** manually on main. The optional repository variable `PUBLISH_PAGES=true` also enables deployment on pushes to main.

[Build and timings](docs/WHEEL.md) · [Worker protocol](docs/PROTOCOL.md) · [Source differences](docs/DEVIATIONS.md) · [Vista credits](VISTA-SYNC.md) · [MIT license](LICENSE)
