"""Publish only the tested artifact type and its identity. Never copy the source tree."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
from zipfile import ZipFile

revision, pyodide, filename = sys.argv[1:]
wheel = Path(filename)
with ZipFile(wheel) as archive:
    [extension] = [p for p in archive.namelist() if p.startswith("glc/_native.") and p.endswith(".so")]
    binary = archive.read(extension)
    if not binary.startswith(b"\0asm") or b"dylink.0" not in binary[:32]:
        raise ValueError("GLC needs a dynamic WebAssembly module")
    if os.fsencode(Path.home()) + b"/" in binary:
        raise ValueError("The binary contains the build user's home path")

manifest = {
    "glc": wheel.name.split("-")[1],
    "glcCommit": revision,
    "pyodide": pyodide,
    "wheels": [{
        "file": wheel.name,
        "bytes": wheel.stat().st_size,
        "sha256": hashlib.sha256(wheel.read_bytes()).hexdigest(),
        "arithmetic": "quad",
        "spglib": False,
    }],
}
shutil.copyfile(wheel, Path("wheels") / wheel.name)
Path("wheels/manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
