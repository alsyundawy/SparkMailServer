#!/usr/bin/env python3
"""Verify or update SparkMailServer thirdparty/versions.lock against official stable releases."""

from __future__ import annotations

import argparse
import http.client
import json
import re
import sys
import urllib.parse
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
LOCK_PATH = ROOT_DIR / "thirdparty" / "versions.lock"


def fetch_text(url: str, accept: str = "text/html,application/json") -> str:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or not parsed.netloc:
        raise ValueError(f"Only HTTPS URLs are permitted: {url}")
    path = parsed.path or "/"
    if parsed.query:
        path = f"{path}?{parsed.query}"
    conn = http.client.HTTPSConnection(parsed.netloc, timeout=20)
    try:
        conn.request(
            "GET",
            path,
            headers={
                "User-Agent": "SparkMailServer-ReleaseChecker/1.0",
                "Accept": accept,
            },
        )
        resp = conn.getresponse()
        if resp.status < 200 or resp.status >= 300:
            raise ValueError(f"HTTP {resp.status} for {url}")
        return resp.read().decode("utf-8", errors="replace")
    finally:
        conn.close()


def parse_semver(ver: str) -> tuple[int, ...]:
    nums = [int(x) for x in re.findall(r"\d+", ver)]
    return tuple(nums)


def max_version(candidates: list[str]) -> str:
    if not candidates:
        raise ValueError("no version candidates found")
    return max(set(candidates), key=parse_semver)


def probe_postfix() -> str:
    html = fetch_text("https://www.postfix.org/announcements.html")
    matches = re.findall(r"postfix-(\d+\.\d+\.\d+)", html)
    return max_version(matches)


def probe_dovecot() -> str:
    html = fetch_text("https://www.dovecot.org/releases/2.4/")
    matches = re.findall(r"dovecot-(\d+\.\d+\.\d+)\.tar", html)
    return max_version(matches)


def probe_unbound() -> str:
    html = fetch_text("https://nlnetlabs.nl/projects/unbound/download/")
    matches = re.findall(r"unbound-(\d+\.\d+\.\d+)\.tar\.gz", html)
    return max_version(matches)


def probe_nginx() -> str:
    html = fetch_text("https://nginx.org/en/download.html")
    stable_block = re.search(
        r"Stable version(.*?)Legacy versions", html, re.IGNORECASE | re.DOTALL
    )
    search_space = stable_block.group(1) if stable_block else html
    matches = re.findall(r"nginx-(\d+\.\d+\.\d+)\.tar\.gz", search_space)
    return max_version(matches)


def probe_github_release(repo: str) -> str:
    payload = fetch_text(
        f"https://api.github.com/repos/{repo}/releases/latest",
        accept="application/vnd.github+json",
    )
    data = json.loads(payload)
    tag = str(data.get("tag_name", "")).strip()
    clean = re.sub(r"^[vV]", "", tag)
    clean = re.sub(r"^clamav-", "", clean)
    match = re.search(r"(\d+\.\d+\.\d+)", clean)
    if not match:
        raise ValueError(f"unexpected release tag {tag!r} from {repo}")
    return match.group(1)


def read_lock(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in stripped:
            continue
        k, v = stripped.split("=", 1)
        values[k.strip()] = v.strip()
    return values


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Fail if versions.lock is behind official stable",
    )
    parser.add_argument(
        "--update",
        action="store_true",
        help="Rewrite updated versions into thirdparty/versions.lock",
    )
    parser.add_argument("--json", action="store_true", help="Print JSON summary")
    args = parser.parse_args()

    probes = {
        "POSTFIX_VERSION": probe_postfix,
        "DOVECOT_VERSION": probe_dovecot,
        "UNBOUND_VERSION": probe_unbound,
        "RSPAMD_VERSION": lambda: probe_github_release("rspamd/rspamd"),
        "CLAMAV_VERSION": lambda: probe_github_release("Cisco-Talos/clamav"),
        "CORAZA_NGINX_VERSION": lambda: probe_github_release("corazawaf/coraza"),
        "RESTIC_VERSION": lambda: probe_github_release("restic/restic"),
        "NGINX_VERSION": probe_nginx,
    }

    locked = read_lock(LOCK_PATH)
    report: dict[str, dict[str, object]] = {}
    outdated: list[str] = []

    for key, fn in probes.items():
        current = locked.get(key, "")
        try:
            upstream = fn()
            up_to_date = bool(current) and parse_semver(current) >= parse_semver(
                upstream
            )
            if not up_to_date:
                outdated.append(
                    f"{key}: locked={current or 'missing'} official={upstream}"
                )
            report[key] = {
                "locked": current,
                "official": upstream,
                "up_to_date": up_to_date,
            }
        except (http.client.HTTPException, OSError, ValueError, TimeoutError) as exc:
            report[key] = {
                "locked": current,
                "official": None,
                "error": str(exc),
                "up_to_date": None,
            }

    if args.update:
        lines = LOCK_PATH.read_text(encoding="utf-8").splitlines()
        new_lines: list[str] = []
        seen: set[str] = set()
        for line in lines:
            if "=" in line and not line.lstrip().startswith("#"):
                k = line.split("=", 1)[0].strip()
                if k in report and report[k].get("official"):
                    new_lines.append(f"{k}={report[k]['official']}")
                    seen.add(k)
                    continue
            new_lines.append(line)
        for k, entry in report.items():
            if k not in seen and entry.get("official"):
                new_lines.append(f"{k}={entry['official']}")
        LOCK_PATH.write_text("\n".join(new_lines) + "\n", encoding="utf-8")

    if args.json:
        print(json.dumps(report, indent=2))
    else:
        for k, entry in report.items():
            print(
                f"{k:<22} locked={entry['locked'] or '-':<8} official={entry['official'] or 'ERR':<8}"
            )

    if args.check and outdated:
        print(
            "ERROR: thirdparty/versions.lock has outdated components:\n  "
            + "\n  ".join(outdated),
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
