// Run selected upstream Python regressions against the actual Wasm extension.
// Copy only test sources and fixtures into MEMFS, never the host native extension.
import { execFileSync } from 'node:child_process';
import { loadRuntime, read } from './node-runtime.mjs';

const revision = (await read('tools/glc-revision')).trim();
const { py } = await loadRuntime();
await py.loadPackage(['pytest','numpy']);
py.FS.mkdirTree('/app/tests/fixtures');
for (const path of ['test_python.py', 'test_pade_analysis.py', 'test_sequence.py', 'test_thermal_covariance.py',
                    'fixtures/entropy_synthetic.json']) {
  const content = execFileSync('git', ['-C', process.env.GLC_REPO, 'show', revision + ':tests/' + path]);
  py.FS.writeFile('/app/tests/' + path, content);
}
py.FS.writeFile('/app/tests/conftest.py', await read('py/tests/upstream_limits.py'));
py.setStdout({ batched: line => console.log(line) });
process.exitCode = py.runPython(`
import pytest
pytest.main([
    "-q", "--tb=short", "-p", "no:cacheprovider",
    "/app/tests/test_pade_analysis.py",
    "/app/tests/test_sequence.py",
    "/app/tests/test_thermal_covariance.py::test_thermal_probe_rotation_and_anchor",
    "/app/tests/test_thermal_covariance.py::test_thermal_probe_guards",
    "/app/tests/test_thermal_covariance.py::test_thermal_batch_graph_hits",
    "/app/tests/test_thermal_covariance.py::test_thermal_probe_discovery",
    "/app/tests/test_python.py::test_entropy_exact_thermodynamics",
    "/app/tests/test_python.py::test_entropy_invalid_inputs_and_domains",
    "/app/tests/test_python.py::test_series_reversion_and_real_power",
    "/app/tests/test_python.py::test_native_precision_survives_python_wrappers",
])
`);
