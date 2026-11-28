#!/usr/bin/env bash
# build_dnscache.sh: Compile & install official upstream Unbound for sparkmail-dnscache
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd -P)"
VERSIONS_LOCK="${REPO_ROOT}/thirdparty/versions.lock"

UNBOUND_VERSION="${UNBOUND_VERSION:-1.26.2}"
if [[ -f ${VERSIONS_LOCK} ]]; then
  # shellcheck source=/dev/null
  source "${VERSIONS_LOCK}"
fi

PREFIX="${PREFIX:-/opt/sparkmail/unbound}"
COMMON_PREFIX="${COMMON_PREFIX:-/opt/sparkmail/common}"
BUILD_DIR="${BUILD_DIR:-/var/sparkmail/tmp/build-unbound-${UNBOUND_VERSION}}"
TARBALL="unbound-${UNBOUND_VERSION}.tar.gz"
DOWNLOAD_URL="https://nlnetlabs.nl/downloads/unbound/${TARBALL}"
SHA_URL="${DOWNLOAD_URL}.sha256"
ASC_URL="${DOWNLOAD_URL}.asc"
ROOT_HINTS_URL="https://www.internic.net/domain/named.root"

if [[ -x "${PREFIX}/sbin/unbound" ]]; then
  CURRENT_VER="$("${PREFIX}/sbin/unbound" -V 2>/dev/null | sed -n 's/^Version \([0-9.]*\).*/\1/p' | head -n1 || true)"
  if [[ ${CURRENT_VER} == "${UNBOUND_VERSION}" && ${FORCE_REBUILD:-0} != "1" ]]; then
    echo "sparkmail-dnscache Unbound ${CURRENT_VER} already installed at ${PREFIX}."
    exit 0
  fi
fi

if [[ $(id -u) -ne 0 ]]; then
  echo "ERROR: build_dnscache.sh must run as root to install to ${PREFIX}." >&2
  exit 1
fi

install_build_deps() {
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y --no-install-recommends \
      build-essential gcc make flex bison libssl-dev libexpat1-dev curl ca-certificates
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y gcc make flex bison openssl-devel expat-devel curl ca-certificates
  fi
}

cleanup() {
  rm -rf "${BUILD_DIR}"
}
trap cleanup EXIT

install_build_deps
mkdir -p "${BUILD_DIR}" /etc/sparkmail/unbound/local.d /var/lib/unbound /run/sparkmail-dnscache

if ! id -u unbound >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin --home-dir /var/lib/unbound unbound
fi

echo "Fetching official Unbound ${UNBOUND_VERSION} from ${DOWNLOAD_URL}..."
curl -fsSL "${DOWNLOAD_URL}" -o "${BUILD_DIR}/${TARBALL}"
curl -fsSL "${SHA_URL}" -o "${BUILD_DIR}/${TARBALL}.sha256"
curl -fsSL "${ASC_URL}" -o "${BUILD_DIR}/${TARBALL}.asc" 2>/dev/null || true

EXPECTED_SHA="$(awk '{print $1}' "${BUILD_DIR}/${TARBALL}.sha256")"
ACTUAL_SHA="$(sha256sum "${BUILD_DIR}/${TARBALL}" | awk '{print $1}')"
if [[ -z ${EXPECTED_SHA} || ${EXPECTED_SHA} != "${ACTUAL_SHA}" ]]; then
  echo "ERROR: SHA-256 verification failed for ${TARBALL}: expected ${EXPECTED_SHA}, got ${ACTUAL_SHA}" >&2
  exit 1
fi
if [[ -s "${BUILD_DIR}/${TARBALL}.asc" ]] && command -v gpg >/dev/null 2>&1; then
  gpg --batch --verify "${BUILD_DIR}/${TARBALL}.asc" "${BUILD_DIR}/${TARBALL}" >/dev/null 2>&1 || true
fi

tar -xzf "${BUILD_DIR}/${TARBALL}" -C "${BUILD_DIR}"
cd "${BUILD_DIR}/unbound-${UNBOUND_VERSION}"

ssl_prefix="/usr"
expat_prefix="/usr"
extra_ldflags=""
if [[ -f "${COMMON_PREFIX}/include/openssl/ssl.h" ]]; then
  ssl_prefix="${COMMON_PREFIX}"
  extra_ldflags="-L${COMMON_PREFIX}/lib -Wl,-rpath,${COMMON_PREFIX}/lib"
fi
if [[ -f "${COMMON_PREFIX}/include/expat.h" ]]; then
  expat_prefix="${COMMON_PREFIX}"
fi

LDFLAGS="${extra_ldflags}" ./configure \
  --prefix="${PREFIX}" \
  --with-conf-file=/etc/sparkmail/unbound/unbound.conf \
  --with-run-dir=/run/sparkmail-dnscache \
  --with-pidfile=/run/sparkmail-dnscache/unbound.pid \
  --with-rootkey-file=/var/lib/unbound/root.key \
  --with-username=unbound \
  --with-libexpat="${expat_prefix}" \
  --with-ssl="${ssl_prefix}" \
  --enable-pie \
  --enable-relro-now \
  --enable-tfo-client \
  --enable-tfo-server

make -j"$(nproc)"
make install

chown -R unbound:unbound /var/lib/unbound /run/sparkmail-dnscache
mkdir -p /etc/sparkmail/unbound/local.d /etc/sparkmail/unbound/rpz
curl -fsSL "${ROOT_HINTS_URL}" -o /etc/sparkmail/unbound/root.hints 2>/dev/null || true
"${PREFIX}/sbin/unbound-anchor" -a /var/lib/unbound/root.key || true
echo "Installed official Unbound ${UNBOUND_VERSION} cleanly into ${PREFIX}."
