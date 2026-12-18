#!/usr/bin/env bash
# build_sources.sh: Compile official upstream dependencies and engines into isolated Zimbra-style /opt/sparkmail
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd -P)"
LOCK_FILE="${SCRIPT_DIR}/versions.lock"
SHA256_FILE="${SCRIPT_DIR}/SHA256SUMS"

# shellcheck source=/dev/null
source "${LOCK_FILE}"

# shellcheck source=/dev/null
if [[ -f "${SHA256_FILE}" ]]; then
  source "${SHA256_FILE}"
else
  echo "ERROR: missing ${SHA256_FILE}; refusing to build without pinned checksums" >&2
  exit 1
fi

BUILD_ROOT="${BUILD_ROOT:-/var/sparkmail/tmp/src-builds}"
OPT_ROOT="${OPT_ROOT:-/opt/sparkmail}"
COMMON_PREFIX="${OPT_ROOT}/common"
TARGET="${1:-check}"
FORCE_REBUILD="${FORCE_REBUILD:-0}"

usage() {
  cat <<'EOF'
Usage: thirdparty/build_sources.sh <target>
Targets:
  check      Verify thirdparty/versions.lock matches official upstream versions
  common     Compile zlib, OpenSSL LTS, PCRE2, Expat, nghttp2, curl into /opt/sparkmail/common
  unbound    Compile Unbound DNSSEC resolver into /opt/sparkmail/unbound
  postfix    Compile Postfix MTA into /opt/sparkmail/postfix
  dovecot    Compile Dovecot + Pigeonhole into /opt/sparkmail/dovecot
  nginx      Compile Nginx + libcoraza + coraza-nginx WAF into /opt/sparkmail/nginx
  rspamd     Compile Rspamd into /opt/sparkmail/rspamd
  clamav     Compile ClamAV into /opt/sparkmail/clamav
  restic     Compile Restic into /opt/sparkmail/restic
  amavis     Install upstream amavisd-new into /opt/sparkmail/amavis
  systemd    Write /opt/sparkmail systemd drop-in overrides and ldconfig/profile env
  all        Build common + all core engines into /opt/sparkmail and activate systemd overrides
EOF
}

require_root() {
  if [[ $(id -u) -ne 0 ]]; then
    echo "ERROR: build_sources.sh target '${TARGET}' must run as root." >&2
    exit 1
  fi
}

install_prereqs() {
  if command -v apt-get >/dev/null 2>&1; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y --no-install-recommends \
      build-essential gcc g++ make cmake ninja-build pkg-config autoconf automake libtool \
      flex bison curl ca-certificates git golang-go rustc cargo \
      libsqlite3-dev libicu-dev libdb-dev libsasl2-dev libluajit-5.1-dev \
      libglib2.0-dev ragel libsodium-dev libbz2-dev liblzma-dev libxml2-dev \
      libarchive-dev libmagic-dev libzstd-dev libjson-c-dev libncurses-dev \
      check patchelf python3 \
      libnet-server-perl libio-socket-ssl-perl libmailtools-perl libmime-tools-perl \
      libcompress-raw-zlib-perl libconvert-uulib-perl libconvert-tnef-perl \
      libarchive-zip-perl libunix-syslog-perl libberkeleydb-perl libmail-dkim-perl \
      libnet-libidn2-perl spamassassin || true
  elif command -v dnf >/dev/null 2>&1; then
    dnf install -y gcc gcc-c++ make cmake ninja-build pkgconfig autoconf automake libtool \
      flex bison curl ca-certificates git golang rust cargo sqlite-devel libicu-devel \
      libdb-devel cyrus-sasl-devel luajit-devel glib2-devel ragel libsodium-devel bzip2-devel \
      xz-devel libxml2-devel ncurses-devel perl-Net-LibIDN2 spamassassin python3 || true
  fi
}

write_env_profile() {
  mkdir -p "${OPT_ROOT}/bin" /etc/profile.d
  rm -f /etc/ld.so.conf.d/sparkmail.conf
  ldconfig || true

  cat >"${OPT_ROOT}/bin/sparkmail-env" <<'EOF'
export SPARKMAIL_HOME="/opt/sparkmail"
export PATH="/opt/sparkmail/bin:/opt/sparkmail/common/bin:/opt/sparkmail/postfix/sbin:/opt/sparkmail/dovecot/bin:/opt/sparkmail/dovecot/sbin:/opt/sparkmail/unbound/sbin:/opt/sparkmail/rspamd/bin:/opt/sparkmail/clamav/bin:/opt/sparkmail/clamav/sbin:/opt/sparkmail/amavis/sbin:/opt/sparkmail/nginx/sbin:/opt/sparkmail/restic/bin:${PATH}"
export PKG_CONFIG_PATH="/opt/sparkmail/common/lib/pkgconfig:${PKG_CONFIG_PATH:-}"
EOF
  chmod 0755 "${OPT_ROOT}/bin/sparkmail-env"
  install -m 0644 "${OPT_ROOT}/bin/sparkmail-env" /etc/profile.d/sparkmail.sh
}

# SHA-256 of each upstream archive, keyed by the versioned archive basename.
declare -A ARCHIVE_SHA256=(
  ["zlib-${ZLIB_VERSION}.tar.gz"]="${ZLIB_SHA256:-}"
  ["openssl-${OPENSSL_VERSION}.tar.gz"]="${OPENSSL_SHA256:-}"
  ["pcre2-${PCRE2_VERSION}.tar.gz"]="${PCRE2_SHA256:-}"
  ["expat-${EXPAT_VERSION}.tar.gz"]="${EXPAT_SHA256:-}"
  ["nghttp2-${NGHTTP2_VERSION}.tar.gz"]="${NGHTTP2_SHA256:-}"
  ["curl-${CURL_VERSION}.tar.gz"]="${CURL_SHA256:-}"
)

download_extract() {
  local name="$1"
  local url="$2"
  local archive
  archive="$(basename "${url}")"
  local work="${BUILD_ROOT}/${name}"
  local expected="${ARCHIVE_SHA256[${archive}]:-}"

  if [[ -z "${expected}" ]]; then
    echo "ERROR: no SHA-256 pinned for ${archive}; refusing to download unverified" >&2
    return 1
  fi

  rm -rf "${work}"
  mkdir -p "${work}"
  curl -fsSL --retry 3 "${url}" -o "${work}/src.tar.gz"

  local actual
  actual="$(sha256sum "${work}/src.tar.gz" | awk '{print $1}')"
  if [[ "${actual}" != "${expected}" ]]; then
    echo "ERROR: SHA-256 mismatch for ${archive}" >&2
    echo "  expected: ${expected}" >&2
    echo "  actual:   ${actual}" >&2
    return 1
  fi

  tar -xzf "${work}/src.tar.gz" -C "${work}"
  find "${work}" -mindepth 1 -maxdepth 1 -type d | head -n1
}

build_zlib() {
  if [[ -f "${COMMON_PREFIX}/lib/libz.so" && ${FORCE_REBUILD} != "1" ]]; then
    return 0
  fi
  local dir
  dir="$(download_extract "zlib-${ZLIB_VERSION}" "https://github.com/madler/zlib/releases/download/v${ZLIB_VERSION}/zlib-${ZLIB_VERSION}.tar.gz")"
  (
    cd "${dir}"
    CFLAGS="-O2 -fPIC" ./configure --prefix="${COMMON_PREFIX}" --libdir="${COMMON_PREFIX}/lib"
    make -j"$(nproc)"
    make install
  )
}

build_openssl() {
  local current=""
  if [[ -x "${COMMON_PREFIX}/bin/openssl" ]]; then
    current="$(LD_LIBRARY_PATH="${COMMON_PREFIX}/lib" "${COMMON_PREFIX}/bin/openssl" version | awk '{print $2}' || true)"
  fi
  if [[ ${current} == "${OPENSSL_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "OpenSSL ${current} already installed at ${COMMON_PREFIX}."
    return 0
  fi
  local dir
  dir="$(download_extract "openssl-${OPENSSL_VERSION}" "https://github.com/openssl/openssl/releases/download/openssl-${OPENSSL_VERSION}/openssl-${OPENSSL_VERSION}.tar.gz")"
  (
    cd "${dir}"
    ./Configure linux-x86_64 \
      --prefix="${COMMON_PREFIX}" \
      --libdir=lib \
      --openssldir=/etc/ssl \
      shared zlib \
      -I"${COMMON_PREFIX}/include" \
      -L"${COMMON_PREFIX}/lib" \
      "-Wl,-rpath,${COMMON_PREFIX}/lib"
    make -j"$(nproc)"
    make install_sw
  )
}

build_pcre2() {
  if [[ -f "${COMMON_PREFIX}/lib/libpcre2-8.so" && ${FORCE_REBUILD} != "1" ]]; then
    return 0
  fi
  local dir
  dir="$(download_extract "pcre2-${PCRE2_VERSION}" "https://github.com/PCRE2Project/pcre2/releases/download/pcre2-${PCRE2_VERSION}/pcre2-${PCRE2_VERSION}.tar.gz")"
  (
    cd "${dir}"
    ./configure --prefix="${COMMON_PREFIX}" --libdir="${COMMON_PREFIX}/lib" --enable-jit --enable-unicode
    make -j"$(nproc)"
    make install
  )
}

build_expat() {
  if [[ -f "${COMMON_PREFIX}/lib/libexpat.so" && ${FORCE_REBUILD} != "1" ]]; then
    return 0
  fi
  local tag="R_${EXPAT_VERSION//./_}"
  local dir
  dir="$(download_extract "expat-${EXPAT_VERSION}" "https://github.com/libexpat/libexpat/releases/download/${tag}/expat-${EXPAT_VERSION}.tar.gz")"
  (
    cd "${dir}"
    ./configure --prefix="${COMMON_PREFIX}" --libdir="${COMMON_PREFIX}/lib" --without-examples --without-tests --without-docbook
    make -j"$(nproc)"
    make install
  )
}

build_nghttp2() {
  if [[ -f "${COMMON_PREFIX}/lib/libnghttp2.so" && ${FORCE_REBUILD} != "1" ]]; then
    return 0
  fi
  local dir
  dir="$(download_extract "nghttp2-${NGHTTP2_VERSION}" "https://github.com/nghttp2/nghttp2/releases/download/v${NGHTTP2_VERSION}/nghttp2-${NGHTTP2_VERSION}.tar.gz")"
  (
    cd "${dir}"
    PKG_CONFIG_PATH="${COMMON_PREFIX}/lib/pkgconfig" \
      ./configure --prefix="${COMMON_PREFIX}" --libdir="${COMMON_PREFIX}/lib" --enable-lib-only
    make -j"$(nproc)"
    make install
  )
}

build_curl() {
  local current=""
  if [[ -x "${COMMON_PREFIX}/bin/curl" ]]; then
    current="$(LD_LIBRARY_PATH="${COMMON_PREFIX}/lib" "${COMMON_PREFIX}/bin/curl" --version | awk 'NR==1{print $2}' || true)"
  fi
  if [[ ${current} == "${CURL_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "curl ${current} already installed at ${COMMON_PREFIX}."
    return 0
  fi
  local tag="curl-${CURL_VERSION//./_}"
  local dir
  dir="$(download_extract "curl-${CURL_VERSION}" "https://github.com/curl/curl/releases/download/${tag}/curl-${CURL_VERSION}.tar.gz")"
  (
    cd "${dir}"
    PKG_CONFIG_PATH="${COMMON_PREFIX}/lib/pkgconfig" \
      LDFLAGS="-L${COMMON_PREFIX}/lib -Wl,-rpath,${COMMON_PREFIX}/lib" \
      ./configure \
      --prefix="${COMMON_PREFIX}" \
      --libdir="${COMMON_PREFIX}/lib" \
      --with-openssl="${COMMON_PREFIX}" \
      --with-nghttp2="${COMMON_PREFIX}" \
      --with-zlib="${COMMON_PREFIX}" \
      --without-libpsl
    make -j"$(nproc)"
    make install
  )
}

build_common() {
  require_root
  install_prereqs
  mkdir -p "${COMMON_PREFIX}/lib" "${COMMON_PREFIX}/include" "${COMMON_PREFIX}/bin"
  build_zlib
  build_openssl
  build_pcre2
  build_expat
  build_nghttp2
  build_curl
  write_env_profile
  echo "Built common support libraries into ${COMMON_PREFIX} cleanly."
}

build_postfix() {
  require_root
  local dest="${OPT_ROOT}/postfix"
  local current=""
  if [[ -x "${dest}/sbin/postconf" ]]; then
    current="$("${dest}/sbin/postconf" -d mail_version 2>/dev/null | awk '{print $3}' || true)"
  fi
  if [[ ${current} == "${POSTFIX_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "Postfix ${current} already installed at ${dest}."
    return 0
  fi
  local url="https://ghostarchive.org/postfix/postfix-release/official/postfix-${POSTFIX_VERSION}.tar.gz"
  local dir
  dir="$(download_extract "postfix-${POSTFIX_VERSION}" "${url}")"
  mkdir -p "${dest}/sbin" "${dest}/libexec" /var/spool/postfix /var/lib/postfix
  (
    cd "${dir}"
    env -u LD_LIBRARY_PATH make makefiles \
      CCARGS="-DUSE_TLS -DUSE_SASL_AUTH -DNO_NIS -DDEF_SERVER_SASL_TYPE=\\\"dovecot\\\" -DDEF_COMMAND_DIR=\\\"${dest}/sbin\\\" -DDEF_DAEMON_DIR=\\\"${dest}/libexec\\\" -DDEF_MAILQ_PATH=\\\"${dest}/sbin/mailq\\\" -DDEF_NEWALIAS_PATH=\\\"${dest}/sbin/newaliases\\\" -DDEF_SENDMAIL_PATH=\\\"${dest}/sbin/sendmail\\\" -I${COMMON_PREFIX}/include" \
      AUXLIBS="-L${COMMON_PREFIX}/lib -lssl -lcrypto -lpcre2-8 -Wl,-rpath,${COMMON_PREFIX}/lib" \
      command_directory="${dest}/sbin" \
      daemon_directory="${dest}/libexec" \
      config_directory=/etc/postfix \
      queue_directory=/var/spool/postfix \
      data_directory=/var/lib/postfix
    env -u LD_LIBRARY_PATH make -j"$(nproc)"
    env -u LD_LIBRARY_PATH sh postfix-install -non-interactive \
      install_root=/ \
      command_directory="${dest}/sbin" \
      daemon_directory="${dest}/libexec" \
      config_directory=/etc/postfix \
      queue_directory=/var/spool/postfix \
      data_directory=/var/lib/postfix \
      shlib_directory="${dest}/lib" \
      mailq_path="${dest}/sbin/mailq" \
      newaliases_path="${dest}/sbin/newaliases" \
      sendmail_path="${dest}/sbin/sendmail" \
      manpage_directory="${dest}/man" \
      sample_directory=/etc/postfix \
      readme_directory="${dest}/doc"
  )
  echo "Installed Postfix ${POSTFIX_VERSION} cleanly into ${dest}."
}

build_dovecot() {
  require_root
  local dest="${OPT_ROOT}/dovecot"
  local current=""
  if [[ -x "${dest}/sbin/dovecot" ]]; then
    current="$("${dest}/sbin/dovecot" --version 2>/dev/null | awk '{print $1}' || true)"
  fi
  if [[ ${current} == "${DOVECOT_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "Dovecot ${current} already installed at ${dest}."
    return 0
  fi
  local branch="${DOVECOT_VERSION%.*}"
  local url="https://dovecot.org/releases/${branch}/dovecot-${DOVECOT_VERSION}.tar.gz"
  local dir
  dir="$(download_extract "dovecot-${DOVECOT_VERSION}" "${url}")"
  (
    cd "${dir}"
    PKG_CONFIG_PATH="${COMMON_PREFIX}/lib/pkgconfig" \
      CPPFLAGS="-I${COMMON_PREFIX}/include" \
      LDFLAGS="-L${COMMON_PREFIX}/lib -Wl,-rpath,${COMMON_PREFIX}/lib -Wl,-rpath,${dest}/lib/dovecot" \
      ./configure \
      --prefix="${dest}" \
      --sysconfdir=/etc \
      --localstatedir=/var \
      --with-ssl=openssl \
      --with-sqlite
    make -j"$(nproc)"
    make install
  )

  local pig_branch="${PIGEONHOLE_VERSION%.*}"
  local pig_url="https://pigeonhole.dovecot.org/releases/${pig_branch}/dovecot-pigeonhole-${PIGEONHOLE_VERSION}.tar.gz"
  local pig_dir
  pig_dir="$(download_extract "pigeonhole-${PIGEONHOLE_VERSION}" "${pig_url}")"
  (
    cd "${pig_dir}"
    CPPFLAGS="-I${COMMON_PREFIX}/include" \
      LDFLAGS="-L${COMMON_PREFIX}/lib -Wl,-rpath,${COMMON_PREFIX}/lib" \
      ./configure \
      --prefix="${dest}" \
      --with-dovecot="${dest}/lib/dovecot"
    make -j"$(nproc)"
    make install
  )
  echo "Installed Dovecot ${DOVECOT_VERSION} + Pigeonhole ${PIGEONHOLE_VERSION} cleanly into ${dest}."
}

build_rspamd() {
  require_root
  local dest="${OPT_ROOT}/rspamd"
  local current=""
  if [[ -x "${dest}/bin/rspamd" ]]; then
    current="$("${dest}/bin/rspamd" --version 2>/dev/null | sed -n 's/.*version \([0-9.]*\).*/\1/p' | head -n1 || true)"
  fi
  if [[ ${current} == "${RSPAMD_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "Rspamd ${current} already installed at ${dest}."
    return 0
  fi
  local dir
  dir="$(download_extract "rspamd-${RSPAMD_VERSION}" "https://github.com/rspamd/rspamd/archive/refs/tags/${RSPAMD_VERSION}.tar.gz")"
  cmake -S "${dir}" -B "${dir}/build" -G Ninja \
    -DCMAKE_INSTALL_PREFIX="${dest}" \
    -DCONFDIR=/etc/rspamd \
    -DRUNDIR=/run/rspamd \
    -DDBDIR=/var/lib/rspamd \
    -DLOGDIR=/var/log/rspamd \
    -DOPENSSL_ROOT_DIR="${COMMON_PREFIX}" \
    -DPCRE2_ROOT_DIR="${COMMON_PREFIX}" \
    -DCMAKE_INSTALL_RPATH="${COMMON_PREFIX}/lib;${dest}/lib/rspamd"
  cmake --build "${dir}/build" -j"$(nproc)"
  cmake --install "${dir}/build"
  if command -v patchelf >/dev/null 2>&1; then
    patchelf --set-rpath "${COMMON_PREFIX}/lib:${dest}/lib/rspamd" "${dest}/bin"/* "${dest}/lib/rspamd"/*.so* >/dev/null 2>&1 || true
  fi
  echo "Installed Rspamd ${RSPAMD_VERSION} cleanly into ${dest}."
}

build_clamav() {
  require_root
  local dest="${OPT_ROOT}/clamav"
  local current=""
  if [[ -x "${dest}/sbin/clamd" ]]; then
    current="$("${dest}/sbin/clamd" --version 2>/dev/null | sed -n 's/^ClamAV \([0-9.]*\).*/\1/p' | head -n1 || true)"
  fi
  if [[ ${current} == "${CLAMAV_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "ClamAV ${current} already installed at ${dest}."
    return 0
  fi

  local rust_root="${OPT_ROOT}/rust"
  export RUSTUP_HOME="${rust_root}/rustup"
  export CARGO_HOME="${rust_root}/cargo"
  if [[ ! -x "${CARGO_HOME}/bin/rustc" ]]; then
    mkdir -p "${rust_root}"
    curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | sh -s -- -y --no-modify-path --profile minimal --default-toolchain stable
  fi
  export PATH="${CARGO_HOME}/bin:${PATH}"

  local dir
  dir="$(download_extract "clamav-${CLAMAV_VERSION}" "https://github.com/Cisco-Talos/clamav/releases/download/clamav-${CLAMAV_VERSION}/clamav-${CLAMAV_VERSION}.tar.gz")"
  cmake -S "${dir}" -B "${dir}/build" -G Ninja \
    -DCMAKE_INSTALL_PREFIX="${dest}" \
    -DAPP_CONFIG_DIRECTORY=/etc/clamav \
    -DDATABASE_DIRECTORY=/var/lib/clamav \
    -DRust_COMPILER="${CARGO_HOME}/bin/rustc" \
    -DRust_CARGO="${CARGO_HOME}/bin/cargo" \
    -DOPENSSL_ROOT_DIR="${COMMON_PREFIX}" \
    -DZLIB_ROOT="${COMMON_PREFIX}" \
    -DPCRE2_INCLUDE_DIR="${COMMON_PREFIX}/include" \
    -DPCRE2_LIBRARY="${COMMON_PREFIX}/lib/libpcre2-8.so" \
    -DCURL_INCLUDE_DIR="${COMMON_PREFIX}/include" \
    -DCURL_LIBRARY="${COMMON_PREFIX}/lib/libcurl.so" \
    -DENABLE_MILTER=OFF \
    -DENABLE_TESTS=OFF \
    -DENABLE_EXAMPLES=OFF \
    -DCMAKE_INSTALL_RPATH="${COMMON_PREFIX}/lib;${dest}/lib"
  cmake --build "${dir}/build" -j"$(nproc)"
  cmake --install "${dir}/build"
  echo "Installed ClamAV ${CLAMAV_VERSION} cleanly into ${dest}."
}

build_nginx() {
  require_root
  local dest="${OPT_ROOT}/nginx"
  local current=""
  if [[ -x "${dest}/sbin/nginx" ]]; then
    current="$("${dest}/sbin/nginx" -v 2>&1 | sed -n 's/.*nginx\/\([0-9.]*\).*/\1/p' | head -n1 || true)"
  fi
  if [[ ${current} == "${NGINX_VERSION}" && -x "${dest}/sbin/nginx" && ${FORCE_REBUILD} != "1" ]]; then
    echo "Nginx ${current} already installed at ${dest}."
    return 0
  fi

  if [[ ! -f "${COMMON_PREFIX}/lib/libcoraza.so" || ${FORCE_REBUILD} == "1" ]]; then
    local libcoraza_dir
    libcoraza_dir="$(download_extract "libcoraza-${LIBCORAZA_VERSION}" "https://github.com/corazawaf/libcoraza/archive/refs/tags/v${LIBCORAZA_VERSION}.tar.gz")"
    (
      cd "${libcoraza_dir}"
      if [[ -x ./build.sh ]]; then
        ./build.sh
      else
        autoreconf -fi
      fi
      ./configure --prefix="${COMMON_PREFIX}" --libdir="${COMMON_PREFIX}/lib"
      make -j"$(nproc)"
      make install
      ldconfig || true
    )
  fi

  local coraza_mod_dir
  coraza_mod_dir="$(download_extract "coraza-nginx-${CORAZA_NGINX_VERSION_MOD}" "https://github.com/corazawaf/coraza-nginx/archive/refs/tags/v${CORAZA_NGINX_VERSION_MOD}.tar.gz")"
  local nginx_dir
  nginx_dir="$(download_extract "nginx-${NGINX_VERSION}" "https://nginx.org/download/nginx-${NGINX_VERSION}.tar.gz")"
  (
    cd "${nginx_dir}"
    PKG_CONFIG_PATH="${COMMON_PREFIX}/lib/pkgconfig" \
      ./configure \
      --prefix=/etc/nginx \
      --sbin-path="${dest}/sbin/nginx" \
      --modules-path="${dest}/modules" \
      --conf-path=/etc/nginx/nginx.conf \
      --error-log-path=/var/log/nginx/error.log \
      --http-log-path=/var/log/nginx/access.log \
      --pid-path=/run/nginx.pid \
      --lock-path=/run/lock/nginx.lock \
      --user=www-data \
      --group=www-data \
      --with-compat \
      --with-http_ssl_module \
      --with-http_v2_module \
      --with-http_realip_module \
      --with-http_stub_status_module \
      --with-pcre-jit \
      --with-cc-opt="-I${COMMON_PREFIX}/include -Wno-unused-function" \
      --with-ld-opt="-L${COMMON_PREFIX}/lib -Wl,-rpath,${COMMON_PREFIX}/lib" \
      --add-dynamic-module="${coraza_mod_dir}"
    make -j"$(nproc)"
    make install
  )
  mkdir -p /etc/nginx/modules-enabled "${OPT_ROOT}/coraza"
  printf '%s\n' "${CORAZA_NGINX_VERSION}" >"${OPT_ROOT}/coraza/version"
  if [[ -f "${dest}/modules/ngx_http_coraza_module.so" ]]; then
    echo "load_module ${dest}/modules/ngx_http_coraza_module.so;" >/etc/nginx/modules-enabled/50-sparkmail-coraza.conf
  fi
  echo "Installed Nginx ${NGINX_VERSION} + libcoraza ${LIBCORAZA_VERSION} + coraza-nginx ${CORAZA_NGINX_VERSION_MOD} cleanly into ${dest}."
}

build_restic() {
  require_root
  local dest="${OPT_ROOT}/restic"
  local current=""
  if [[ -x "${dest}/bin/restic" ]]; then
    current="$("${dest}/bin/restic" version 2>/dev/null | sed -n 's/^restic \([0-9.]*\).*/\1/p' | head -n1 || true)"
  fi
  if [[ ${current} == "${RESTIC_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "Restic ${current} already installed at ${dest}."
    return 0
  fi
  local dir
  dir="$(download_extract "restic-${RESTIC_VERSION}" "https://github.com/restic/restic/releases/download/v${RESTIC_VERSION}/restic-${RESTIC_VERSION}.tar.gz")"
  mkdir -p "${dest}/bin"
  (
    cd "${dir}"
    CGO_ENABLED=0 go build -trimpath -o "${dest}/bin/restic" ./cmd/restic
  )
  chmod 0755 "${dest}/bin/restic"
  echo "Installed Restic ${RESTIC_VERSION} cleanly into ${dest}."
}

build_amavis() {
  require_root
  local dest="${OPT_ROOT}/amavis"
  local current=""
  if [[ -x "${dest}/sbin/amavisd" ]]; then
    current="$("${dest}/sbin/amavisd" -V 2>/dev/null | sed -n 's/.*amavis\(-new\)\{0,1\}-\([0-9.]*\).*/\2/p' | head -n1 || true)"
  fi
  if [[ ${current} == "${AMAVIS_VERSION}" && ${FORCE_REBUILD} != "1" ]]; then
    echo "Amavis ${current} already installed at ${dest}."
    return 0
  fi
  local dir
  dir="$(download_extract "amavis-${AMAVIS_VERSION}" "https://gitlab.com/amavis/amavis/-/archive/v${AMAVIS_VERSION}/amavis-v${AMAVIS_VERSION}.tar.gz")"
  mkdir -p "${dest}/sbin" "${dest}/lib" /etc/amavis /var/lib/amavis/var /var/lib/amavis/tmp /var/lib/amavis/quarantine /run/amavis
  cp -a "${dir}/lib/." "${dest}/lib/"
  for tool in amavisd amavisd-agent amavisd-nanny amavisd-release amavisd-status amavisd-submit; do
    if [[ -f "${dir}/bin/${tool}" ]]; then
      install -m 0755 "${dir}/bin/${tool}" "${dest}/sbin/${tool}"
    elif [[ -f "${dir}/${tool}" ]]; then
      install -m 0755 "${dir}/${tool}" "${dest}/sbin/${tool}"
    fi
  done
  if [[ -f "${dest}/sbin/amavisd" ]]; then
    sed -i "1a use lib '${dest}/lib';" "${dest}/sbin/amavisd"
  fi
  if ! getent group amavis >/dev/null 2>&1; then
    groupadd --system amavis
  fi
  if ! id -u amavis >/dev/null 2>&1; then
    useradd --system --gid amavis --home-dir /var/lib/amavis --shell /usr/sbin/nologin amavis
  else
    usermod -d /var/lib/amavis amavis >/dev/null 2>&1 || true
  fi
  usermod -a -G clamav amavis 2>/dev/null || true
  chown -R amavis:amavis /var/lib/amavis /run/amavis
  echo "Installed upstream Amavis ${AMAVIS_VERSION} cleanly into ${dest}."
}

sync_systemd_opt_overrides() {
  require_root
  write_env_profile
  if [[ -x "${OPT_ROOT}/postfix/sbin/postfix" ]]; then
    mkdir -p /etc/systemd/system/sparkmail-mta.service.d
    cat >/etc/systemd/system/sparkmail-mta.service.d/10-opt-sparkmail.conf <<'EOF'
[Service]
Environment="LD_LIBRARY_PATH=/opt/sparkmail/common/lib"
ExecStartPre=
ExecStartPre=+/opt/sparkmail/postfix/sbin/postfix check
ExecStart=
ExecStart=/opt/sparkmail/postfix/sbin/postfix start-fg
ExecReload=
ExecReload=/opt/sparkmail/postfix/sbin/postfix reload
ExecStop=
ExecStop=/opt/sparkmail/postfix/sbin/postfix stop
EOF
    /opt/sparkmail/postfix/sbin/postconf -e \
      "command_directory = /opt/sparkmail/postfix/sbin" \
      "daemon_directory = /opt/sparkmail/postfix/libexec" \
      "mailq_path = /opt/sparkmail/postfix/sbin/mailq" \
      "newaliases_path = /opt/sparkmail/postfix/sbin/newaliases" \
      "sendmail_path = /opt/sparkmail/postfix/sbin/sendmail" 2>/dev/null || true
  fi
  if [[ -x "${OPT_ROOT}/dovecot/sbin/dovecot" ]]; then
    mkdir -p /etc/systemd/system/sparkmail-store.service.d
    cat >/etc/systemd/system/sparkmail-store.service.d/10-opt-sparkmail.conf <<'EOF'
[Service]
Type=simple
Environment="LD_LIBRARY_PATH=/opt/sparkmail/common/lib:/opt/sparkmail/dovecot/lib/dovecot"
ExecStartPre=
ExecStartPre=/opt/sparkmail/dovecot/bin/doveconf -n
ExecStart=
ExecStart=/opt/sparkmail/dovecot/sbin/dovecot -F
ExecReload=
ExecReload=/opt/sparkmail/dovecot/bin/doveadm reload
ExecStop=
ExecStop=/opt/sparkmail/dovecot/bin/doveadm stop
EOF
  fi
  if [[ -x "${OPT_ROOT}/rspamd/bin/rspamd" ]]; then
    mkdir -p /etc/systemd/system/sparkmail-antispam.service.d
    cat >/etc/systemd/system/sparkmail-antispam.service.d/10-opt-sparkmail.conf <<'EOF'
[Service]
Environment="LD_LIBRARY_PATH=/opt/sparkmail/common/lib:/opt/sparkmail/rspamd/lib/rspamd"
ExecStartPre=
ExecStartPre=/opt/sparkmail/rspamd/bin/rspamadm configtest
ExecStart=
ExecStart=/opt/sparkmail/rspamd/bin/rspamd -c /etc/rspamd/rspamd.conf -f
EOF
  fi
  if [[ -x "${OPT_ROOT}/clamav/sbin/clamd" ]]; then
    mkdir -p /etc/systemd/system/sparkmail-antivirus.service.d
    cat >/etc/systemd/system/sparkmail-antivirus.service.d/10-opt-sparkmail.conf <<'EOF'
[Service]
Environment="LD_LIBRARY_PATH=/opt/sparkmail/common/lib:/opt/sparkmail/clamav/lib"
ExecStart=
ExecStart=/opt/sparkmail/clamav/sbin/clamd --foreground=true
EOF
  fi
  if [[ -x "${OPT_ROOT}/nginx/sbin/nginx" ]]; then
    mkdir -p /etc/systemd/system/sparkmail-proxy.service.d
    cat >/etc/systemd/system/sparkmail-proxy.service.d/10-opt-sparkmail.conf <<'EOF'
[Service]
Environment="LD_LIBRARY_PATH=/opt/sparkmail/common/lib"
ExecStartPre=
ExecStartPre=/opt/sparkmail/nginx/sbin/nginx -t -q
ExecStart=
ExecStart=/opt/sparkmail/nginx/sbin/nginx -g 'daemon off; master_process on;'
ExecReload=
ExecReload=/opt/sparkmail/nginx/sbin/nginx -s reload
ExecStop=
ExecStop=/opt/sparkmail/nginx/sbin/nginx -s quit
EOF
  fi
  systemctl daemon-reload
  echo "Synchronized /opt/sparkmail systemd overrides cleanly."
}

case "${TARGET}" in
  check)
    python3 "${REPO_ROOT}/scripts/check_upstream_versions.py" --check
    ;;
  common)
    build_common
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
  nginx)
    build_nginx
    ;;
  rspamd)
    build_rspamd
    ;;
  clamav)
    build_clamav
    ;;
  restic)
    build_restic
    ;;
  amavis)
    build_amavis
    ;;
  systemd)
    sync_systemd_opt_overrides
    ;;
  all)
    python3 "${REPO_ROOT}/scripts/check_upstream_versions.py" --check
    build_common
    UNBOUND_VERSION="${UNBOUND_VERSION}" "${REPO_ROOT}/scripts/build_dnscache.sh"
    build_postfix
    build_dovecot
    build_nginx
    build_rspamd
    build_clamav
    build_restic
    build_amavis
    sync_systemd_opt_overrides
    ;;
  -h | --help)
    usage
    ;;
  *)
    usage
    exit 1
    ;;
esac
