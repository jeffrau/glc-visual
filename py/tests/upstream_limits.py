"""Test fixture for upstream examples which assume a 64-bit address space."""
from functools import partial

import glc
import pytest

from glcapp.bridge import BUDGET


@pytest.fixture(autouse=True)
def browser_budget(request, monkeypatch):
    if request.module.__name__ == "test_sequence":
        # Supply only the two public limit arguments that the app sets.
        # pytest restores the original default after each upstream test.
        limits = dict(max_local_workspace_bytes=BUDGET, max_support_workspace_bytes=BUDGET)
        monkeypatch.setattr(glc, "nlce", partial(glc.nlce, limits=limits))
    elif request.module.__name__ == "test_thermal_covariance":
        # Keep upstream batch and cache settings. Supply only missing wasm32
        # workspace defaults, as the normal browser bridge does.
        original = glc.high_temperature

        def thermal(*args, limits=None, **kwargs):
            workspace = dict(max_local_workspace_bytes=BUDGET, max_support_workspace_bytes=BUDGET)
            return original(*args, limits={**workspace, **(limits or {})}, **kwargs)

        monkeypatch.setattr(glc, "high_temperature", thermal)
