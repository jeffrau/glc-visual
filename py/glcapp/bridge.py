"""Native reference for checking the JavaScript and WebAssembly worker."""
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter
import json
import math
import traceback

import glc

from .builder import calculation


def run(run_spec, progress=None):
    calc = calculation(run_spec)
    start = perf_counter()
    result = calc.run(threads=1, progress=progress)
    seconds = perf_counter() - start
    # A fresh directory prevents a stale site map being attached to a later run.
    with TemporaryDirectory() as directory:
        path = Path(directory) / "run.json"
        result.save(path)
        companion = path.with_suffix(".json.sites.json")
        return {"text": path.read_text(), "sitesText": companion.read_text() if companion.exists() else None,
                "seconds": seconds}


def load(text, sites_text=None):
    with TemporaryDirectory() as directory:
        path = Path(directory) / "run.json"
        path.write_text(text)
        if sites_text is not None:
            path.with_suffix(".json.sites.json").write_text(sites_text)
        result = glc.Result.load(path)
    # Floating classical results carry classical.schema instead of schema_version.
    classical = ("schema_version" not in result and result.get("backend") == "high_temperature"
                 and result.get("arithmetic") == "floating"
                 and result.get("classical", {}).get("schema") == "v1")
    if not (result.get("schema_version") == 1 or classical or isinstance(result, glc.ExactResult)) or not result.get("series"):
        raise ValueError("Unsupported GLC result")
    if not isinstance(result["series"], dict) or not isinstance(result.get("backend"), str):
        raise ValueError("Unsupported GLC result")
    for name in result.series_names:
        result.series(name)  # GLC checks the number of coefficients against known_order.
    return result


ACCESSORS = {
    "series": lambda r, name: r.series(name),
    "energy": lambda r: r.energy,
    "energy_per_cell": lambda r: r.energy_per_cell,
    "heat_capacity": glc.Result.heat_capacity,
    "log_partition": glc.Result.log_partition,
    "entropy": glc.Result.entropy,
    "expectation": glc.Result.expectation,
    "susceptibility": glc.Result.susceptibility,
    "field_derivative": glc.Result.field_derivative,
    "covariance": glc.Result.covariance,
    "variance": glc.Result.variance,
}


def series(result, accessor, args):
    if accessor not in ACCESSORS:
        raise ValueError("Unknown series accessor")
    s = ACCESSORS[accessor](result, **args)
    if isinstance(s, glc.ExactSeries):
        s = s.to_numeric()
    try:
        decimals = list(map(str, s.coefficients_decimal))
    except ValueError:
        # GLC's ordinary solver has already rounded the saved JSON through
        # Python float. Never suggest those digits are a binary128 transcript.
        decimals = list(map(repr, s.coefficients))
    return dict(coefficients=s.coefficients, decimals=decimals, order=s.order,
                variable=s.variable, normalization=s.normalization)


def capabilities():
    return dict(glc=glc.__version__, has_spglib=glc.has_spglib, has_exact=glc.has_exact,
                has_quad=glc.has_quad, has_openmp=glc.has_openmp, has_xdiag=glc.has_xdiag,
                arithmetic="native long double")


class Session:
    """One result registry per interpreter. The caller owns handle lifetimes."""
    def __init__(self):
        self.results = {}
        self.next_id = 1

    def dispatch(self, request, progress=None):
        op = request["op"]
        if op == "capabilities":
            return capabilities()
        if op == "shells":
            spec = request["model"]
            lattice = spec["cell"]
            cell = glc.unit_cell(*lattice["vectors"], dimension=lattice["dimension"],
                                 coordinates=lattice["coordinates"])
            ids = []
            for site in spec["sites"]:
                cell.add_site(site["position"])
                ids.append(site["id"])
            return [[dict(a=ids[b.a.index], b=ids[b.b.index], shift=list(b.shift))
                     for b in glc.neighbours(cell, shell)] for shell in range(1, 4)]
        if op == "check":
            calc = calculation(request["run"])
            return dict(description=calc.describe(), request=glc.native_input(calc.request()))
        if op == "run":
            return run(request["run"], progress)
        if op == "load":
            r = load(request["text"], request.get("sitesText"))
            key = self.next_id
            self.next_id += 1
            self.results[key] = r
            return dict(handle=key, backend=r["backend"], series=r.series_names,
                        observables=r.observable_names)
        if op == "release":
            del self.results[request["handle"]]
            return None
        if op == "series":
            return series(self.results[request["handle"]], request["accessor"], request.get("args", {}))
        if op in ("table", "approximant"):
            s = self.results[request["handle"]].series(request["name"])
            if isinstance(s, glc.ExactSeries):
                s = s.to_numeric()  # Include the saved logarithmic constant in thermal fits.
            dlog = request.get("dlog", False)
            if op == "table":
                return s.pade_table(at=request["at"], max_degree=request["degree"], dlog=dlog)
            fit = (s.dlog_pade if dlog else s.pade)(request["m"], request["n"])
            poles = [z.real for z in fit.poles if abs(z.imag) < 1e-9 * (1 + abs(z.real))]
            if dlog and fit.origin_power:
                poles.append(0.)
            values = []
            previous = None
            for x in request["x"]:
                try:
                    # Leave a break at a pole even when no grid sample lands on it.
                    crosses = previous is not None and any(
                        min(previous, x) < pole < max(previous, x) for pole in poles)
                    value = None if crosses else fit.evaluate(x)
                    values.append(value if value is not None and math.isfinite(value) else None)
                except (RuntimeError, ValueError):
                    values.append(None)
                previous = x
            return values
        if op == "spectrum":
            return self.results[request["handle"]].spectrum(
                request["momenta"], at=request.get("at", 1), order=request.get("order"))
        raise ValueError(f"Unknown operation {op!r}")

    def message(self, text, progress):
        try:
            value = self.dispatch(json.loads(text), progress)
            return json.dumps(dict(type="done", value=value), allow_nan=False)
        except Exception as error:
            return json.dumps(dict(type="error", error=dict(
                type=type(error).__name__, message=str(error), traceback=traceback.format_exc())))
