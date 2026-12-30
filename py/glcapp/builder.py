from fractions import Fraction
from pathlib import Path
import json
import math

import glc

# The native default, size_t(8) << 30, wraps to zero on wasm32. Neither
# limit covers the entire process, so leave headroom for the solver and results.
DEFAULT_BUDGET = 1 << 30
MAX_BUDGET = (1 << 32) - 1  # Match wasm32 size_t for portable requests.


def _site(site):
    kind = site["kind"]
    if kind == "spin":
        spin = Fraction(site["spin"])
    elif kind == "classical_planar":
        spin = glc.classical_planar(normal=site.get("normal", [0, 0, 1]))
    elif kind == "classical_ising":
        spin = glc.classical_ising(axis=site.get("axis", [0, 0, 1]))
    elif kind == "classical_heisenberg":
        spin = glc.classical_heisenberg()
    elif kind == "classical_spin":
        spin = glc.classical_spin(site["n"])
    else:
        raise ValueError(f"Unknown site kind {kind!r}")
    onsite = site.get("onsite")
    if "anisotropy" in site:
        if onsite is not None:
            raise ValueError("Give one onsite Hamiltonian per site")
        k = site["anisotropy"]
        if len(k) != 3 or any(len(row) != 3 for row in k) or any(
            k[i][j] != k[j][i] or not math.isfinite(k[i][j]) for i in range(3) for j in range(3)
        ):
            raise ValueError("Single-ion anisotropy needs a symmetric 3 by 3 matrix")
        # GLC symmetrizes the complete monomials for quantum spins.
        x, y, z = glc.spin_components()
        components = (x, y, z)
        onsite = sum(k[i][j] * a * b for i, a in enumerate(components)
                     for j, b in enumerate(components))
    return glc.spin_site(spin, g=site.get("g"), field=site.get("field"), onsite=onsite)


def _exchange(value, parameters):
    # Scalar exchanges also let classical models use arbitrary spin dimension.
    if not isinstance(value, dict):
        return value
    parts = [(parameters[t["parameter"]], t["matrix"]) for t in value.get("terms", [])]
    if value.get("constant") is not None:
        parts.append((1, value["constant"]))
    if not parts or any(len(m) != 3 or any(len(row) != 3 for row in m) for _, m in parts):
        raise ValueError("Expected 3 by 3 exchange matrices")
    return [[math.fsum(scale * m[i][j] for scale, m in parts) for j in range(3)]
            for i in range(3)]


class _Handles(dict):
    """Keep oriented links and exchange handles for bond measurements."""

    def __init__(self):
        super().__init__()
        self.bonds = {}


def build_model(spec, overrides=None):
    if spec["schema"] != 1:
        raise ValueError("Unsupported model schema")
    lattice = spec["cell"]
    cell = glc.unit_cell(*lattice["vectors"], dimension=lattice.get("dimension"),
                         coordinates=lattice.get("coordinates", "cartesian"))
    handles, sites = _Handles(), {}
    for item in spec["sites"]:
        key = item["id"]
        if key in handles:
            raise ValueError(f"Duplicate site id {key!r}")
        handle = cell.add_site(item["position"], label=item.get("label"))
        handles[key] = handle
        sites[handle] = _site(item)
    model = glc.model(cell, sites=sites, name=spec["name"], field=spec.get("field"),
                      mu_b=spec.get("mu_b", 1))
    parameters = {p["name"]: p["value"] for p in spec.get("parameters", [])}
    if len(parameters) != len(spec.get("parameters", [])):
        raise ValueError("Duplicate parameter name")
    if overrides:
        if overrides.keys() - parameters.keys():
            raise ValueError("Unknown parameter override")
        parameters.update(overrides)
    for index, bond in enumerate(spec["bonds"]):
        link = cell.bond(handles[bond["a"]], handles[bond["b"]], bond["shift"])
        term = model.add_exchange(link, _exchange(bond["J"], parameters))
        handles.bonds[bond.get("id", str(index))] = (link, term)
    return model, handles


def _operator(spec, handles):
    if spec["kind"] in ("bond_energy", "bond"):
        selected = spec.get("bonds", list(handles.bonds))
        if not selected or any(key not in handles.bonds for key in selected):
            raise ValueError("Select existing exchange bonds for this measurement")
        links, terms = zip(*(handles.bonds[key] for key in selected))
        if spec["kind"] == "bond_energy":
            return glc.bond_energy(terms)
        return glc.bond_operator(links, tensor=spec["tensor"])
    if spec["kind"] == "onsite":
        return glc.onsite(spec["matrices"])
    weights = spec.get("weights")
    if weights is not None:
        weights = {handles[key]: value for key, value in weights.items()}
    constructor = {"spin": glc.spin, "moment": glc.moment}[spec["kind"]]
    return constructor(spec["direction"], weights=weights)


def build_calculation(model, handles, run_spec):
    exp = run_spec["expansion"]
    limits = dict(exp.get("limits", {}))
    if limits.get("max_clusters") is None:
        limits.pop("max_clusters", None)
    for key in ("max_support_workspace_bytes", "max_local_workspace_bytes"):
        size = limits.setdefault(key, DEFAULT_BUDGET)
        if type(size) is not int or not 0 < size <= MAX_BUDGET:
            raise ValueError(f"{key} must be between 1 and {MAX_BUDGET} bytes")
    if exp.get("symmetry", False) is not False:
        raise ValueError("Automatic symmetry needs spglib and is unavailable in this build")
    if exp.get("arithmetic") not in (None, "floating"):
        raise ValueError("Only GLC's default floating solver is available")
    options = dict(order=exp["order"], symmetry=False, limits=limits, algorithm=exp.get("algorithm"))
    if exp["kind"] == "high_temperature":
        calc = glc.high_temperature(model, field_order=exp.get("field_order", 2), **options)
    elif exp["kind"] == "ising":
        calc = glc.ising(model, axes=exp["axes"], auxiliary_field=exp.get("auxiliary_field"), **options)
    elif exp["kind"] == "high_field":
        calc = glc.high_field(model, reference_fields=exp.get("reference_fields"), **options)
    elif exp["kind"] == "local_product":
        def member(item):
            site = handles[item["site"]]
            return site.at(item["shift"]) if any(item.get("shift", [])) else site

        blocks = [[member(item) for item in block["members"]]
                  for block in run_spec["modelSnapshot"]["blocks"]]
        calc = glc.local_product(model, blocks=blocks, **options)
    else:
        raise ValueError("Unsupported expansion")
    for item in run_spec.get("measurements", []):
        kind = item["kind"]
        if kind == "observable":
            calc.add_observable(item["name"], _operator(item["operator"], handles))
        elif kind == "expectation":
            calc.add_expectation(item["name"], _operator(item["operator"], handles))
        elif kind == "susceptibility":
            calc.add_susceptibility(item["first"], item.get("second"))
        elif kind == "covariances":
            calc.add_covariances(momenta=item.get("momenta"), pairs=item.get("pairs"))
        elif kind == "static_response":
            calc.add_static_response(_operator(item["operator"], handles), kind="field")
        elif kind == "excitations":
            calc.add_excitations(levels=item.get("levels"), momenta=item.get("momenta"))
        elif kind == "dynamical_structure_factor":
            calc.add_dynamical_structure_factor(
                {name: _operator(op, handles) for name, op in item["probes"].items()})
        else:
            raise ValueError(f"Unsupported measurement {kind!r}")
    return calc


def calculation(spec):
    if spec["schema"] != 1 or spec["model"] != spec["modelSnapshot"]["id"]:
        raise ValueError("Expected a version 1 run with a matching model snapshot")
    model, handles = build_model(spec["modelSnapshot"], spec.get("overrides"))
    return build_calculation(model, handles, spec)
