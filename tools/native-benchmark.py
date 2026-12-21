"""Run from the repository root with py/ and the matching GLC on PYTHONPATH."""
import json
from pathlib import Path
from time import perf_counter

start = perf_counter()
from glcapp import bridge

cold_ms = (perf_counter() - start) * 1000
spec = json.loads(Path("examples/square.json").read_text())
times = {}
for order in (4, 6, 8, 9):
    spec["expansion"]["order"] = order
    times[order] = [bridge.run(spec)["seconds"] for _ in range(1 if order == 4 else 3)]
print(json.dumps(dict(capabilities=bridge.capabilities(), coldMs=cold_ms, times=times), indent=2))
