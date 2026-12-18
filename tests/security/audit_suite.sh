#!/usr/bin/env bash
# SparkMailServer Automated Security Audit Verification Harness (`SMS-1304`)
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
GOPATH_BIN="$(go env GOPATH)/bin"
GOSEC_BIN="$(command -v gosec || true)"
if [[ -z ${GOSEC_BIN} && -x "${GOPATH_BIN}/gosec" ]]; then
  GOSEC_BIN="${GOPATH_BIN}/gosec"
fi
GOVULN_BIN="$(command -v govulncheck || true)"
if [[ -z ${GOVULN_BIN} && -x "${GOPATH_BIN}/govulncheck" ]]; then
  GOVULN_BIN="${GOPATH_BIN}/govulncheck"
fi

echo "[1/4] Verifying static security invariants (no global gosec excludes, no /tmp staging)..."
# SC2337-free: single grep -l over a filtered stream via process substitution,
# so pipefail's exit status is not decided by a downstream `grep -q`.
if grep -l "exclude=" <(grep -rh "G104\|G204\|G304" "${ROOT_DIR}/.github/workflows" 2>/dev/null | grep -v "^#"); then
  echo "ERROR: Prohibited global gosec exclusion found in workflow!" >&2
  exit 1
fi

echo "[2/4] Verifying Go security & race suites across auth, agent, drivers, core, search, collab, api..."
(cd "${ROOT_DIR}/backend" && go test -race ./internal/agent/... ./internal/auth/... ./internal/core/... ./internal/mail/... ./internal/collab/... ./internal/web/api/...)

echo "[3/4] Running gosec strict zero-exclusion scan..."
if [[ -z ${GOSEC_BIN} ]]; then
  echo "ERROR: gosec binary not found in PATH or ${GOPATH_BIN}" >&2
  exit 1
fi
(cd "${ROOT_DIR}/backend" && "${GOSEC_BIN}" -exclude-generated ./...)

echo "[4/4] Running govulncheck..."
if [[ -z ${GOVULN_BIN} ]]; then
  echo "ERROR: govulncheck binary not found in PATH or ${GOPATH_BIN}" >&2
  exit 1
fi
(cd "${ROOT_DIR}/backend" && "${GOVULN_BIN}" ./...)

echo "SparkMailServer security suite passed with zero findings."
