#!/usr/bin/env python3
"""Verify or update SparkMailServer thirdparty/versions.lock against official stable releases."""

from __future__ import annotations

import argparse
import http.client
import json
import os
import re
import sys
import urllib.parse
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
LOCK_PATH = ROOT_DIR / "thirdparty" / "versions.lock"


def fetch_text(
    url: str, accept: str = "text/html,application/json", max_hops: int = 5
) -> str:
    current_url = url
    for _ in range(max_hops):
        parsed = urllib.parse.urlsplit(current_url)
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError(f"Only HTTPS URLs are permitted: {current_url}")
        path = parsed.path or "/"
        if parsed.query:
            path = f"{path}?{parsed.query}"
        headers = {
            "User-Agent": "SparkMailServer-ReleaseChecker/1.0",
            "Accept": accept,
        }
        gh_token = os.environ.get("GITHUB_TOKEN", "").strip()
        if gh_token and parsed.netloc == "api.github.com":
            headers["Authorization"] = f"Bearer {gh_token}"

        conn = http.client.HTTPSConnection(parsed.netloc, timeout=20)
        try:
            conn.request("GET", path, headers=headers)
            resp = conn.getresponse()
            if resp.status in (301, 302, 303, 307, 308):
                loc = resp.getheader("Location")
                if not loc:
                    raise ValueError(
                        f"HTTP {resp.status} without Location for {current_url}"
                    )
                current_url = urllib.parse.urljoin(current_url, loc)
                continue
            if resp.status < 200 or resp.status >= 300:
                raise ValueError(f"HTTP {resp.status} for {current_url}")
            return resp.read().decode("utf-8", errors="replace")
        finally:
            conn.close()
    raise ValueError(f"Too many redirects fetching {url}")


def parse_semver(ver: str) -> tuple[int, ...]:
    nums = [int(x) for x in re.findall(r"\d+", ver)]
    return tuple(nums)


def max_version(candidates: list[str]) -> str:
    if not candidates:
        raise ValueError("no version candidates found")
    return max(set(candidates), key=parse_semver)


def probe_postfix() -> str:
    try:
        html = fetch_text("https://www.postfix.org/announcements.html")
        matches = re.findall(r"postfix-(\d+\.\d+\.\d+)", html)
        if matches:
            return max_version(matches)
    except (http.client.HTTPException, OSError, ValueError, TimeoutError):
        pass
    html = fetch_text("https://ghostarchive.org/postfix/postfix-release/official/")
    matches = re.findall(r"postfix-(\d+\.\d+\.\d+)\.tar\.gz", html)
    return max_version(matches)


def probe_dovecot() -> str:
    html = fetch_text("https://dovecot.org/releases/2.4/")
    matches = re.findall(r"dovecot-(\d+\.\d+\.\d+)\.tar", html)
    return max_version(matches)


def probe_pigeonhole() -> str:
    html = fetch_text("https://pigeonhole.dovecot.org/releases/2.4/")
    matches = re.findall(r"dovecot-pigeonhole-(\d+\.\d+\.\d+)\.tar", html)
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


def probe_openssl_lts() -> str:
    payload = fetch_text(
        "https://api.github.com/repos/openssl/openssl/releases?per_page=30",
        accept="application/vnd.github+json",
    )
    items = json.loads(payload)
    matches: list[str] = []
    for item in items:
        if item.get("prerelease") or item.get("draft"):
            continue
        tag = str(item.get("tag_name", ""))
        m = re.fullmatch(r"openssl-(3\.5\.\d+)", tag)
        if m:
            matches.append(m.group(1))
    return max_version(matches)


def probe_amavis() -> str:
    payload = fetch_text(
        "https://gitlab.com/api/v4/projects/amavis%2Famavis/repository/tags?per_page=20",
        accept="application/json",
    )
    items = json.loads(payload)
    matches: list[str] = []
    for item in items:
        name = str(item.get("name", ""))
        m = re.search(r"v?(\d+\.\d+\.\d+)$", name)
        if m:
            matches.append(m.group(1))
    return max_version(matches)


def probe_github_release(repo: str) -> str:
    payload = fetch_text(
        f"https://api.github.com/repos/{repo}/releases/latest",
        accept="application/vnd.github+json",
    )
    data = json.loads(payload)
    tag = str(data.get("tag_name", "")).strip()
    clean = re.sub(r"^[vVR]_", "", tag)
    clean = re.sub(r"^[vV]", "", clean)
    clean = re.sub(r"^clamav-|^curl-|^pcre2-", "", clean)
    clean = clean.replace("_", ".")
    match = re.search(r"(\d+\.\d+(?:\.\d+)?)", clean)
    if not match:
        raise ValueError(f"unexpected release tag {tag!r} from {repo}")
    return match.group(1)


def download_sha256(url: str, timeout: int = 60) -> str | None:
    """Download ``url`` and return its SHA-256, or None on network failure."""
    import hashlib
    import urllib.request

    try:
        req = urllib.request.Request(url, headers={"User-Agent": "SparkMailServer-ReleaseChecker/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            digest = hashlib.sha256()
            while chunk := resp.read(1 << 20):
                digest.update(chunk)
        return digest.hexdigest()
    except (OSError, http.client.HTTPException, TimeoutError, ValueError):
        return None


def pinned_verify(
    locked: dict[str, str],
    pinned: dict[str, str],
) -> list[str]:
    """Check that versions.lock declares every version with a SHA-256 pin.

    ``SHA256SUMS`` keys are ``<LOCK_KEY>_SHA256`` while ``versions.lock`` keys
    are ``<LOCK_KEY>``. Returns problems for pinned keys with no lock entry.
    """
    problems: list[str] = []
    for pin_key in pinned:
        if not pin_key.endswith("_SHA256"):
            continue
        version_key = pin_key[: -len("_SHA256")]
        if version_key not in locked:
            problems.append(f"{version_key}: missing from versions.lock (pinned)")
    return problems


def archive_url_for(version_key: str, version: str) -> str | None:
    """Return the download URL for a locked upstream version, if known."""
    known: dict[str, tuple[str, str]] = {
        "ZLIB_VERSION": ("madler/zlib", f"v{version}"),
        "PCRE2_VERSION": ("PCRE2Project/pcre2", f"pcre2-{version}"),
        "EXPAT_VERSION": ("libexpat/libexpat", f"R_{version.replace('.', '_')}"),
        "NGHTTP2_VERSION": ("nghttp2/nghttp2", f"v{version}"),
        "CURL_VERSION": ("curl/curl", f"curl-{version.replace('.', '_')}"),
        "OPENSSL_VERSION": ("openssl/openssl", f"openssl-{version}"),
    }
    entry = known.get(version_key)
    if entry is None:
        return None
    repo, tag = entry
    filename = {
        "ZLIB_VERSION": f"zlib-{version}.tar.gz",
        "PCRE2_VERSION": f"pcre2-{version}.tar.gz",
        "EXPAT_VERSION": f"expat-{version}.tar.gz",
        "NGHTTP2_VERSION": f"nghttp2-{version}.tar.gz",
        "CURL_VERSION": f"curl-{version}.tar.gz",
        "OPENSSL_VERSION": f"openssl-{version}.tar.gz",
    }[version_key]
    return f"https://github.com/{repo}/releases/download/{tag}/{filename}"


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
    parser.add_argument(
        "--pinned-check",
        action="store_true",
        help=(
            "Verify versions.lock against the SHA-256 pins in thirdparty/SHA256SUMS "
            "without contacting the GitHub API. Used as a fallback when the API is "
            "rate-limited so a network blip cannot masquerade as a pass."
        ),
    )
    args = parser.parse_args()

    probes = {
        "ZLIB_VERSION": lambda: probe_github_release("madler/zlib"),
        "OPENSSL_VERSION": probe_openssl_lts,
        "PCRE2_VERSION": lambda: probe_github_release("PCRE2Project/pcre2"),
        "EXPAT_VERSION": lambda: probe_github_release("libexpat/libexpat"),
        "NGHTTP2_VERSION": lambda: probe_github_release("nghttp2/nghttp2"),
        "CURL_VERSION": lambda: probe_github_release("curl/curl"),
        "POSTFIX_VERSION": probe_postfix,
        "DOVECOT_VERSION": probe_dovecot,
        "PIGEONHOLE_VERSION": probe_pigeonhole,
        "UNBOUND_VERSION": probe_unbound,
        "RSPAMD_VERSION": lambda: probe_github_release("rspamd/rspamd"),
        "CLAMAV_VERSION": lambda: probe_github_release("Cisco-Talos/clamav"),
        "CORAZA_NGINX_VERSION": lambda: probe_github_release("corazawaf/coraza"),
        "LIBCORAZA_VERSION": lambda: probe_github_release("corazawaf/libcoraza"),
        "CORAZA_NGINX_VERSION_MOD": lambda: probe_github_release(
            "corazawaf/coraza-nginx"
        ),
        "RESTIC_VERSION": lambda: probe_github_release("restic/restic"),
        "AMAVIS_VERSION": probe_amavis,
        "NGINX_VERSION": probe_nginx,
    }

    locked = read_lock(LOCK_PATH)

    if args.pinned_check:
        sha_path = ROOT_DIR / "thirdparty" / "SHA256SUMS"
        if not sha_path.exists():
            print(f"ERROR: missing {sha_path}", file=sys.stderr)
            return 1
        pins = read_lock(sha_path)
        problems = pinned_verify(locked, pins)
        if problems:
            print(
                "ERROR: versions.lock does not declare pinned versions:\n  "
                + "\n  ".join(problems),
                file=sys.stderr,
            )
            return 1

        # Where possible, prove the pinned digest matches the real archive.
        # If the network is unavailable this is a verification error, not a pass.
        verified = 0
        unverified: list[str] = []
        for pin_key, digest in pins.items():
            if not pin_key.endswith("_SHA256"):
                continue
            version_key = pin_key[: -len("_SHA256")]
            url = archive_url_for(version_key, locked.get(version_key, ""))
            if url is None:
                continue
            actual = download_sha256(url)
            if actual is None:
                unverified.append(f"{version_key}: could not reach {url}")
            elif actual != digest:
                problems.append(f"{version_key}: digest mismatch ({actual} != {digest})")
            else:
                verified += 1
        if problems:
            print(
                "ERROR: pinned verification failed:\n  " + "\n  ".join(problems),
                file=sys.stderr,
            )
            return 1
        if unverified:
            print(
                "ERROR: could not verify pinned digests (network unavailable):\n  "
                + "\n  ".join(unverified),
                file=sys.stderr,
            )
            return 1
        print(f"pinned verification passed: {verified} SHA-256 digests match upstream archives")
        return 0

    report: dict[str, dict[str, object]] = {}
    outdated: list[str] = []
    failed: list[str] = []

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
            # Fail closed: a probe that could not reach upstream must not be
            # reported as "no outdated components found" (exit 0).
            failed.append(f"{key}: {exc}")
            report[key] = {
                "locked": current,
                "official": None,
                "error": str(exc),
                "up_to_date": None,
            }

    if failed and not args.update:
        print(
            "ERROR: could not verify the following components against upstream:\n  "
            + "\n  ".join(failed),
            file=sys.stderr,
        )
        return 1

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
                f"{k:<26} locked={entry['locked'] or '-':<8} official={entry['official'] or 'ERR':<8}"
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
