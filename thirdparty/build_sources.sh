#!/usr/bin/env bash
# build_sources.sh: Verify latest official upstream versions and compile core source tarballs
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd -P)"
LOCK_FILE="${SCRIPT_DIR}/versions.lock"

# shellcheck source=/dev/null
source "${LOCK_FILE}"

BUILD_ROOT="${BUILD_ROOT:-/var/sparkmail/tmp/src-builds}"
TARGET="${1:-unbound}"

usage() {
  cat <<'EOF'
Usage: thirdparty/build_sources.sh <unbound|postfix|dovecot|check|all>
Compiles official stable upstream sources verified by scripts/check_upstream_versions.py.
EOF
}

build_postfix() {
  local work="${BUILD_ROOT}/postfix-${POSTFIX_VERSION}"
  local url="https://de.postfix.org/ftpmirror/official/postfix-${POSTFIX_VERSION}.tar.gz"
  mkdir -p "${work}"
  echo "Downloading official Postfix ${POSTFIX_VERSION}..."
  curl -fsSL "${url}" -o "${work}/postfix.tar.gz"
  tar -xzf "${work}/postfix.tar.gz" -C "${work}"
  cd "${work}/postfix-${POSTFIX_VERSION}"
  make makefiles \
    CCARGS='-DUSE_TLS -DUSE_SASL_AUTH -DDEF_SERVER_SASL_TYPE=\"dovecot\" -I/usr/include/openssl' \
    AUXLIBS='-lssl -lcrypto'
  make -j"$(nproc)"
  make non-interactive-package install_root=/ daemon_directory=/opt/sparkmail/postfix/libexec command_directory=/opt/sparkmail/postfix/sbin
}

build_dovecot() {
  local work="${BUILD_ROOT}/dovecot-${DOVECOT_VERSION}"
  local branch="${DOVECOT_VERSION%.*}"
  local url="https://dovecot.org/releases/${branch}/dovecot-${DOVECOT_VERSION}.tar.gz"
  mkdir -p "${work}"
  echo "Downloading official Dovecot ${DOVECOT_VERSION}..."
  curl -fsSL "${url}" -o "${work}/dovecot.tar.gz"
  tar -xzf "${work}/dovecot.tar.gz" -C "${work}"
  cd "${work}/dovecot-${DOVECOT_VERSION}"
  ./configure --prefix=/opt/sparkmail/dovecot --with-ssl=openssl --with-sqlite
  make -j"$(nproc)"
  make install
}

case "${TARGET}" in
  check)
    python3 "${REPO_ROOT}/scripts/check_upstream_versions.py" --check
    ;;
  unbound)
    UNBOUND_VERSION="${UNBOUND_VERSION}" "${REPO_ROOT}/scripts/build_dnscache.sh"
    ;;
  postfix)
    build_postfix
    ;;
  dovecot)
    build_dovecot
    ;;
  all)
    python3 "${REPO_ROOT}/scripts/check_upstream_versions.py" --check
    UNBOUND_VERSION="${UNBOUND_VERSION}" "${REPO_ROOT}/scripts/build_dnscache.sh"
    ;;
  -h | --help)
    usage
    ;;
  *)
    usage
    exit 1
    ;;
esac
