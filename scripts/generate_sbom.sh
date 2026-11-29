#!/usr/bin/env bash
# generate_sbom.sh — Generate CycloneDX 1.5 JSON SBOM for SparkMailServer Go & Node dependencies.
# Licensed under GNU General Public License v3.0 or later (GPL-3.0-or-later).
set -euo pipefail

OUT_DIR="dist/sbom"
VERSION="1.1.3"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --output)
      OUT_DIR="$2"
      shift 2
      ;;
    --version)
      VERSION="$2"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

mkdir -p "$OUT_DIR"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export ROOT_DIR OUT_DIR VERSION

python3 - <<'PY'
import datetime
import json
import os
import subprocess
import uuid

root_dir = os.environ["ROOT_DIR"]
out_dir = os.environ["OUT_DIR"]
version = os.environ["VERSION"]

components = []
seen = set()

go_out = subprocess.check_output(
    ["go", "list", "-m", "-json", "all"],
    cwd=os.path.join(root_dir, "backend"),
    text=True,
)
decoder = json.JSONDecoder()
idx = 0
length = len(go_out)
while idx < length:
    while idx < length and go_out[idx].isspace():
        idx += 1
    if idx >= length:
        break
    obj, next_idx = decoder.raw_decode(go_out, idx)
    idx = next_idx
    if obj.get("Main"):
        continue
    path = obj.get("Path", "")
    ver = obj.get("Version", "0.0.0")
    key = ("go", path, ver)
    if path and key not in seen:
        seen.add(key)
        components.append(
            {
                "type": "library",
                "name": path,
                "version": ver,
                "purl": f"pkg:golang/{path}@{ver}",
            }
        )

lock_path = os.path.join(root_dir, "frontend", "package-lock.json")
if os.path.isfile(lock_path):
    with open(lock_path, encoding="utf-8") as fh:
        lock_data = json.load(fh)
    for pkg_key, meta in lock_data.get("packages", {}).items():
        if not pkg_key or "node_modules/" not in pkg_key:
            continue
        name = pkg_key.split("node_modules/")[-1]
        ver = meta.get("version", "")
        key = ("npm", name, ver)
        if name and ver and key not in seen:
            seen.add(key)
            components.append(
                {
                    "type": "library",
                    "name": name,
                    "version": ver,
                    "purl": f"pkg:npm/{name}@{ver}",
                }
            )

sbom = {
    "bomFormat": "CycloneDX",
    "specVersion": "1.5",
    "serialNumber": f"urn:uuid:{uuid.uuid4()}",
    "version": 1,
    "metadata": {
        "timestamp": datetime.datetime.now(datetime.timezone.utc).strftime(
            "%Y-%m-%dT%H:%M:%SZ"
        ),
        "component": {
            "type": "application",
            "name": "sparkmailserver",
            "version": version,
            "licenses": [{"license": {"id": "GPL-3.0-or-later"}}],
        },
    },
    "components": components,
}

out_file = os.path.join(out_dir, f"sparkmailserver-{version}.cdx.json")
with open(out_file, "w", encoding="utf-8") as out:
    json.dump(sbom, out, indent=2)
    out.write("\n")
print(f"Generated CycloneDX 1.5 SBOM ({len(components)} components): {out_file}")
PY
