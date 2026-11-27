#!/usr/bin/env python3
"""Verify 100% key and placeholder parity across EN and ID locale files."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

PLACEHOLDER_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}")


def flatten_locale(data: object, prefix: str = "") -> dict[str, str]:
    """Flatten nested locale objects into dotted key paths."""
    out: dict[str, str] = {}
    if isinstance(data, dict):
        for key, value in data.items():
            joined = f"{prefix}.{key}" if prefix else str(key)
            out.update(flatten_locale(value, joined))
        return out
    if isinstance(data, str):
        out[prefix] = data
        return out
    type_name = type(data).__name__
    msg = f"Unsupported non-string locale value at {prefix!r}: {type_name}"
    raise ValueError(msg)


def check_locale_pair(en_path: Path, id_path: Path) -> list[str]:
    """Return human-readable validation errors for EN/ID locale mismatch."""
    errors: list[str] = []
    en_flat = flatten_locale(json.loads(en_path.read_text(encoding="utf-8")))
    id_flat = flatten_locale(json.loads(id_path.read_text(encoding="utf-8")))

    en_keys = set(en_flat.keys())
    id_keys = set(id_flat.keys())

    for key in sorted(en_keys - id_keys):
        errors.append(f"Missing Indonesian (id) translation key: {key}")
    for key in sorted(id_keys - en_keys):
        errors.append(f"Extra Indonesian (id) key missing in en.json: {key}")

    for key in sorted(en_keys & id_keys):
        en_val = en_flat[key].strip()
        id_val = id_flat[key].strip()
        if not en_val:
            errors.append(f"Empty English translation string at key: {key}")
        if not id_val:
            errors.append(f"Empty Indonesian translation string at key: {key}")
        en_vars = sorted(PLACEHOLDER_RE.findall(en_val))
        id_vars = sorted(PLACEHOLDER_RE.findall(id_val))
        if en_vars != id_vars:
            errors.append(
                f"Placeholder mismatch at {key}: en={en_vars} vs id={id_vars}"
            )
    return errors


def main() -> int:
    """Validate EN and ID localization files under frontend/src/i18n."""
    repo_root = Path(__file__).resolve().parent.parent
    locales_dir = repo_root / "frontend" / "src" / "i18n" / "locales"
    en_path = locales_dir / "en.json"
    id_path = locales_dir / "id.json"

    if not en_path.exists() or not id_path.exists():
        print(f"Locale files missing under {locales_dir}", file=sys.stderr)
        return 1

    errors = check_locale_pair(en_path, id_path)
    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    en_data = json.loads(en_path.read_text(encoding="utf-8"))
    en_count = len(flatten_locale(en_data))
    print(
        f"i18n parity verified cleanly: {en_count} keys "
        "matched across en.json and id.json"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
