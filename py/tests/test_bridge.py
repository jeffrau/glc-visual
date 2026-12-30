"""Check the native Python interface used by exported calculations."""
from copy import deepcopy
from pathlib import Path
import json
import math
import unittest

import glc
from glcapp import bridge


def example(name):
    return json.loads(Path(f"examples/{name}.json").read_text())


class BridgeTests(unittest.TestCase):
    def solve(self, spec):
        saved = bridge.run(spec)
        self.assertTrue(saved["text"].endswith("\n"))
        result = bridge.load(saved["text"], saved["sitesText"])
        self.assertEqual(result.to_dict(), json.loads(saved["text"]))
        return result

    def test_square(self):
        spec = example("square")
        original = deepcopy(spec)
        cell = glc.unit_cell([1, 0], [0, 1])
        cell.add_site([0, 0])
        m = glc.model(cell, spin=0.5, name=spec["modelSnapshot"]["name"])
        m.add_exchange(glc.neighbours(cell), 1)
        calc = glc.high_temperature(m, order=4, symmetry=False, limits=dict(
            max_local_workspace_bytes=2**30, max_support_workspace_bytes=2**30))
        calc.add_observable("mz", glc.spin([0, 0, 1]))
        self.assertEqual(bridge.calculation(spec).request(), calc.request())
        result = self.solve(spec)
        self.assertEqual(result.heat_capacity().coefficients, (0, 0, .375, .1875, -.1640625))
        self.assertEqual(result.susceptibility("mz").coefficients, (0, .25, -.25, .125))
        self.assertEqual(spec, original)

    def test_inventory_limits(self):
        spec = example("square")
        for cap in (None, 125000):
            spec["expansion"]["limits"] = {"max_clusters": cap}
            limits = bridge.calculation(spec).request()["limits"]
            self.assertEqual(limits["max_support_workspace_bytes"], 2**30)
            if cap is None:
                self.assertNotIn("max_clusters", limits)
            else:
                self.assertEqual(limits["max_clusters"], cap)

        sizes = {"max_support_workspace_bytes": 4095 << 20, "max_local_workspace_bytes": 2 << 30}
        spec["expansion"]["limits"] = sizes
        limits = bridge.calculation(spec).request()["limits"]
        for key, value in sizes.items():
            self.assertEqual(limits[key], value)

    def test_ground_state_expansions(self):
        for kind, options in [
            ("high_field", {"reference_fields": [[0, 0, 2]]}),
            ("ising", {"axes": [[0, 0, 1]]}),
        ]:
            with self.subTest(kind=kind):
                spec = example("square")
                spec["measurements"] = []
                spec["expansion"] = dict(kind=kind, order=3, **options)
                result = self.solve(spec).to_dict()
                self.assertEqual(result["backend"], kind)
                self.assertEqual(result["computed_order"], 3)
                self.assertIn("energy_per_site", result["series"])

    def test_order_nine(self):
        spec = example("square")
        spec["expansion"]["order"] = 9
        r = self.solve(spec)
        # Independent native reference for the highest measured order.
        cv = [0, 0, .375, .1875, -.1640625, -.1953125, .03173828125,
              .126806640625, .019517008463541662, -.06530006045386905]
        chi = [0, .25, -.25, .125, -1/24, .016927083333333332,
               -.009244791666666667, .0019911024305555554, .0006285652281746032]
        for s, expected in [(r.heat_capacity(), cv), (r.susceptibility("mz"), chi)]:
            for actual, target in zip(s.coefficients, expected, strict=True):
                self.assertTrue(math.isclose(actual, target, rel_tol=1e-12))

    def test_analysis(self):
        spec = example("square")
        spec["expansion"]["order"] = 9
        saved = bridge.run(spec)
        session = bridge.Session()
        loaded = session.dispatch(dict(op="load", text=saved["text"]))
        name = "heat_capacity_over_kB_per_site"
        series = bridge.load(saved["text"]).series(name)
        params = dict(handle=loaded["handle"], name=name)
        for dlog in (False, True):
            for at in (0.5, 3.0):
                t = session.dispatch(dict(op="table", at=at, degree=6, dlog=dlog, **params))
                self.assertEqual(t, glc.pade_table(series, at=at, max_degree=6, dlog=dlog))
                if not dlog:
                    self.assertIn("rejected", {row["status"] for row in t["approximants"]})
        x = [.1, .3, .5]
        fit = series.pade(4, 4)
        y = session.dispatch(dict(op="approximant", m=4, n=4, x=x, **params))
        self.assertEqual(y, [fit.evaluate(t) for t in x])
        broken = session.dispatch(dict(op="approximant", m=2, n=1, x=[1.9, 2.1], **params))
        self.assertIsNone(broken[1])

    def test_log_partition_fit_with_exact_offset(self):
        name = "log_partition_per_site"
        entry = dict(known_order=3, variable="beta", normalization="per site",
                     coefficients=["0", "0", "3/16", "1/32"],
                     log_offset=dict(argument="2", multiplier="1"))
        data = dict(schema_version=2, arithmetic="rational", coefficient_encoding="reduced_fraction",
                    backend="high_temperature", computed_order=3, series={name: entry})
        session = bridge.Session()
        handle = session.dispatch(dict(op="load", text=json.dumps(data)))["handle"]
        table = session.dispatch(dict(op="table", handle=handle, name=name, degree=2, at=.5))
        ref = glc.Series([math.log(2), 0, 3/16, 1/32], variable="beta",
                         normalization="per site", name=name)
        self.assertEqual(table, ref.pade_table(at=.5, max_degree=2))

    def test_planar(self):
        r = self.solve(example("planar"))
        self.assertEqual(r.susceptibility("x").coefficients[:3], (0, .5, 1))

    def test_single_ion_tensor(self):
        # One isolated spin gives E = <H> - beta Var(H) + ... at infinite
        # temperature. Test Sz² and Sx Sy + Sy Sx, including the factor of two.
        tensors = ([[0, 0, 0], [0, 0, 0], [0, 0, 1]],
                   [[0, 1, 0], [1, 0, 0], [0, 0, 0]])
        # Uniform traces for quantum spins and unit-sphere moments for classical spins.
        cases = [
            (dict(kind="spin", spin="1/2"), ((1/4, 0), (0, 0))),
            (dict(kind="spin", spin="1"), ((2/3, 2/9), (0, 2/3))),
            (dict(kind="spin", spin="5/2"), ((35/12, 56/9), (0, 56/3))),
            (dict(kind="classical_heisenberg"), ((1/3, 4/45), (0, 4/15))),
            (dict(kind="classical_planar"), ((0, 0), (0, 1/2))),
            (dict(kind="classical_ising"), ((1, 0), (0, 0))),
        ]
        for spin, moments in cases:
            for tensor, (mean, variance) in zip(tensors, moments, strict=True):
                with self.subTest(spin=spin, tensor=tensor):
                    site = dict(spin, id="a", position=[0], anisotropy=tensor)
                    model = dict(schema=1, id="ion", name="single ion", cell=dict(vectors=[[1]]),
                                 sites=[site], bonds=[])
                    r = self.solve(dict(schema=1, id="single", model="ion", modelSnapshot=model,
                                        expansion=dict(kind="high_temperature", order=3)))
                    self.assertAlmostEqual(r.energy.coefficients[0], mean, places=12)
                    self.assertAlmostEqual(r.energy.coefficients[1], -variance, places=12)
                    self.assertAlmostEqual(r.heat_capacity().coefficients[2], variance, places=12)

    def test_grouped(self):
        saved = bridge.run(example("dimer"))
        r = bridge.load(saved["text"], saved["sitesText"])
        self.assertEqual(len(r.site_map()["sites"]), 2)
        self.assertEqual(r.energy.coefficients[0], -3/8)
        energies = r.spectrum([[.5]], at=1)[0]["energies"]
        self.assertEqual(len(energies), 3)
        for value in energies:
            self.assertAlmostEqual(value, 1.161165625, places=12)
        other = bridge.run(example("square"))
        self.assertIsNone(other["sitesText"])
        with self.assertRaisesRegex(ValueError, "site map"):
            bridge.load(other["text"], saved["sitesText"])

    def test_limit_and_recovery(self):
        spec = example("square")
        spec["expansion"]["limits"] = {"max_clusters": 1}
        session = bridge.Session()
        reply = json.loads(session.message(json.dumps({"op": "run", "run": spec}), None))
        self.assertEqual(reply["type"], "error")
        self.assertIn("max_clusters", reply["error"]["message"])
        self.assertIn("RuntimeError", reply["error"]["traceback"])
        updates = []
        result = session.dispatch({"op": "run", "run": example("square")},
                                  lambda size, count: updates.append((size, count)))
        self.assertTrue(updates)
        self.assertEqual(json.loads(result["text"])["computed_order"], 4)

    def test_result_access(self):
        session = bridge.Session()
        saved = bridge.run(example("square"))
        summary = session.dispatch(dict(op="load", **saved))
        handle = summary["handle"]
        self.assertEqual(summary["observables"], ("mz",))
        query = dict(op="series", handle=handle, accessor="susceptibility", args={"first": "mz"})
        s = session.dispatch(query)
        self.assertEqual(s["order"], 3)
        self.assertEqual(s["variable"], "beta")
        self.assertEqual(tuple(map(float, s["decimals"])), s["coefficients"])
        for name in ("save", "__class__", "__dict__"):
            with self.assertRaisesRegex(ValueError, "accessor"):
                session.dispatch(dict(query, accessor=name))
        session.dispatch(dict(op="release", handle=handle))
        with self.assertRaises(KeyError):
            session.dispatch(query)

    def test_unknown_input(self):
        with self.assertRaises(ValueError):
            bridge.Session().dispatch(dict(op="eval"))
        with self.assertRaises(ValueError):
            bridge.load('{"schema_version": 88, "series": {}}')
        spec = example("square")
        spec["overrides"] = {"bad": 1}
        with self.assertRaisesRegex(ValueError, "override"):
            bridge.calculation(spec)
        spec["overrides"] = {"J": -1}
        self.assertEqual(self.solve(spec).susceptibility("mz").coefficients[2], .25)
        spec["expansion"]["limits"] = {"max_local_workspace_bytes": 2**34}
        with self.assertRaisesRegex(ValueError, "max_local"):
            bridge.calculation(spec)

    def test_measurement_operators(self):
        spec = example("square")
        source = spec["measurements"][0]
        source["operator"] = {"kind": "bond_energy", "bonds": ["x"]}
        one = self.solve(spec)
        self.assertEqual(one.expectation("mz").coefficients[1], -3/16)
        source["operator"] = {"kind": "bond", "tensor": 1}
        both = self.solve(spec)
        self.assertEqual(both.expectation("mz").coefficients[1], -3/8)
        source["operator"] = {"kind": "onsite", "matrices": [[[0, [0, -.5]], [[0, .5], 0]]]}
        self.assertEqual(self.solve(spec).susceptibility("mz").coefficients, (0, .25, -.25, .125))
        source["operator"] = {"kind": "moment", "direction": [1, 0, 0], "weights": {"a": 2}}
        self.assertEqual(self.solve(spec).susceptibility("mz").coefficients[1], 1)

    def test_response_selection(self):
        spec = example("square")
        m = spec["measurements"]
        m[0]["kind"] = "expectation"
        m.append(dict(kind="expectation", name="second", operator=m[0]["operator"]))
        m.append(dict(kind="susceptibility", first="mz", second="second"))
        m.append(dict(kind="covariances", momenta=[[0, 0, 0], [.5, .5, 0]]))
        result = self.solve(spec)
        self.assertEqual(result.susceptibility("mz", "second").coefficients, (0, .25, -.25, .125))
        self.assertNotIn("susceptibility_0_0_per_site", result.series_names)
        self.assertIn("static_structure_q1_probe1", result.series_names)
        spec["expansion"] = dict(kind="high_field", order=3, reference_fields=[[0, 0, 1]])
        spec["measurements"] = [dict(kind="static_response", operator=dict(kind="spin", direction=[1, 0, 0]))]
        self.assertIn("susceptibility_per_site", self.solve(spec).series_names)

    def test_measurement_checks(self):
        spec = example("square")
        measurement = spec["measurements"][0]
        measurement["kind"] = "expectation"
        measurement["operator"]["weights"] = {"a": 1}
        spec["measurements"].append({"kind": "susceptibility", "first": "mz"})
        result = self.solve(spec)
        self.assertEqual(result.susceptibility("mz").coefficients, (0, .25, -.25, .125))
        spec["modelSnapshot"]["bonds"].append(spec["modelSnapshot"]["bonds"][0])
        with self.assertRaises(ValueError):
            bridge.calculation(spec)
