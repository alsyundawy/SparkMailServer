#!/usr/bin/env bash
# deploy_vm.sh
#
# This file is part of SparkMailServer.
#
# Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
# https://github.com/alsyundawy/SparkMailServer
# ALSYUNDAWY IT SOLUTION <https://alsyundawy.com>
#
# Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).

set -Eeuo pipefail
if ((BASH_VERSINFO[0] > 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] >= 4))); then
  shopt -s inherit_errexit
fi
IFS=$'\n\t'

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd -P)"
readonly SCRIPT_DIR REPO_ROOT

for env_file in "${REPO_ROOT}/.env.vm" "${REPO_ROOT}/.env.vm.local"; do
  if [[ -f ${env_file} ]]; then
    # shellcheck source=/dev/null
    source "${env_file}"
  fi
done

VM_HOST="${VM_HOST:-172.16.204.147}"
VM_USER="${VM_USER:-root}"
VM_PORT="${VM_PORT:-22}"
VM_REMOTE_DIR="${VM_REMOTE_DIR:-/opt/sparkmailserver}"
SPARKMAIL_VERSION="${SPARKMAIL_VERSION:-1.1.2}"
BUILD_FIRST=false
PKG_PATH=""

usage() {
  cat <<'EOF'
Usage: scripts/deploy_vm.sh <command> [options]

Commands:
  deploy    Build (optional) and sync installer/packages cleanly to the staging VM
  sync      Fast-sync compiled static binaries and restart SparkMailServer units
  status    Show VM OS, systemd services, /run/sparkmail/agent.sock, and listening ports
  logs      Tail recent logs from sparkmail-agent and sparkmail-web
  verify    Probe HTTPS/HTTP/REST health endpoints on the VM
  ssh       Run interactive shell or command on the staging VM

Options:
  --host <ip/host>   Override VM_HOST (default: 172.16.204.147)
  --user <user>      Override VM_USER (default: root)
  --port <port>      Override VM_PORT (default: 22)
  --package <path>   Explicit .deb or .rpm artifact path
  --build            Build binaries and frontend before deploying
  -h, --help         Show this help text
EOF
}

validate_inputs() {
  [[ ${VM_HOST} =~ ^[a-zA-Z0-9._:-]+$ ]] || {
    printf '[ERROR] Invalid VM_HOST format: %s\n' "${VM_HOST}" >&2
    exit 1
  }
  [[ ${VM_USER} =~ ^[a-zA-Z0-9_-]+$ ]] || {
    printf '[ERROR] Invalid VM_USER format: %s\n' "${VM_USER}" >&2
    exit 1
  }
  if ! [[ ${VM_PORT} =~ ^[0-9]+$ ]] || ((VM_PORT < 1 || VM_PORT > 65535)); then
    printf '[ERROR] Invalid VM_PORT: %s\n' "${VM_PORT}" >&2
    exit 1
  fi
  [[ ${VM_REMOTE_DIR} =~ ^/[a-zA-Z0-9/_-]+$ ]] || {
    printf '[ERROR] Unsafe VM_REMOTE_DIR: %s\n' "${VM_REMOTE_DIR}" >&2
    exit 1
  }
}

run_ssh() {
  ssh -o BatchMode=yes -o ConnectTimeout=5 -p "${VM_PORT}" "${VM_USER}@${VM_HOST}" "$@"
}

run_privileged_ssh() {
  local cmd="$1"
  if [[ ${VM_USER} == "root" ]]; then
    run_ssh "${cmd}"
  else
    run_ssh "sudo -n bash -lc $(printf '%q' "${cmd}")"
  fi
}

ensure_vm_reachable() {
  if ! run_ssh "true" >/dev/null 2>&1; then
    printf '[ERROR] Staging VM %s@%s:%s is unreachable or SSH key auth is not configured.\n' \
      "${VM_USER}" "${VM_HOST}" "${VM_PORT}" >&2
    exit 2
  fi
}

cmd_deploy() {
  if [[ ${BUILD_FIRST} == true ]]; then
    (cd "${REPO_ROOT}" && make build-all package-deb package-rpm VERSION="${SPARKMAIL_VERSION}")
  fi
  ensure_vm_reachable
  run_privileged_ssh "mkdir -p '${VM_REMOTE_DIR}' && chown -R '${VM_USER}:${VM_USER}' '${VM_REMOTE_DIR}'"
  rsync -az --delete \
    -e "ssh -o BatchMode=yes -o ConnectTimeout=5 -p ${VM_PORT}" \
    "${REPO_ROOT}/installer" "${REPO_ROOT}/packaging" "${REPO_ROOT}/scripts" "${REPO_ROOT}/thirdparty" "${REPO_ROOT}/dist" \
    "${VM_USER}@${VM_HOST}:${VM_REMOTE_DIR}/"
  if [[ -n ${PKG_PATH} ]]; then
    scp -P "${VM_PORT}" "${PKG_PATH}" "${VM_USER}@${VM_HOST}:${VM_REMOTE_DIR}/"
  fi
  run_privileged_ssh "bash '${VM_REMOTE_DIR}/installer/install.sh'"
}

cmd_sync() {
  if [[ ${BUILD_FIRST} == true ]]; then
    (cd "${REPO_ROOT}" && make build-all VERSION="${SPARKMAIL_VERSION}")
  fi
  ensure_vm_reachable
  run_privileged_ssh "mkdir -p '${VM_REMOTE_DIR}/dist/bin' && chown -R '${VM_USER}:${VM_USER}' '${VM_REMOTE_DIR}'"
  rsync -az \
    -e "ssh -o BatchMode=yes -o ConnectTimeout=5 -p ${VM_PORT}" \
    "${REPO_ROOT}/dist/bin/" \
    "${VM_USER}@${VM_HOST}:${VM_REMOTE_DIR}/dist/bin/"
  run_privileged_ssh "install -m 0755 '${VM_REMOTE_DIR}'/dist/bin/sparkmail-* /usr/local/bin/ && systemctl restart sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas sparkmail-policyd sparkmail-amavis"
}

cmd_status() {
  ensure_vm_reachable
  run_privileged_ssh "sparkmail-ctl status || systemctl status sparkmail-agent sparkmail-web sparkmail-worker sparkmail-dnscache sparkmail-mta sparkmail-store sparkmail-proxy --no-pager -l; ls -l /run/sparkmail/agent.sock && ss -tulnp"
}

cmd_logs() {
  ensure_vm_reachable
  run_privileged_ssh "journalctl -u sparkmail-agent -u sparkmail-web -u sparkmail-dnscache -u sparkmail-proxy -n 100 --no-pager"
}

cmd_verify() {
  ensure_vm_reachable
  run_ssh "curl -fsSk https://127.0.0.1/healthz | grep -q 'webmail' && curl -fsSk https://127.0.0.1:19443/healthz | grep -q 'admin'"
}

main() {
  if (($# == 0)); then
    usage
    exit 1
  fi
  local cmd="$1"
  shift
  if [[ ${cmd} == "ssh" ]]; then
    validate_inputs
    run_ssh "$@"
    return
  fi
  while (($# > 0)); do
    case "$1" in
      --host)
        VM_HOST="$2"
        shift 2
        ;;
      --user)
        VM_USER="$2"
        shift 2
        ;;
      --port)
        VM_PORT="$2"
        shift 2
        ;;
      --package)
        PKG_PATH="$2"
        shift 2
        ;;
      --build)
        BUILD_FIRST=true
        shift
        ;;
      -h | --help)
        usage
        exit 0
        ;;
      --)
        shift
        break
        ;;
      *)
        printf '[ERROR] Unknown option: %s\n' "$1" >&2
        exit 1
        ;;
    esac
  done
  validate_inputs
  case "${cmd}" in
    deploy) cmd_deploy ;;
    sync) cmd_sync ;;
    status) cmd_status ;;
    logs) cmd_logs ;;
    verify) cmd_verify ;;
    ssh) run_ssh "$@" ;;
    *)
      printf '[ERROR] Unknown command: %s\n' "${cmd}" >&2
      usage
      exit 1
      ;;
  esac
}

main "$@"
