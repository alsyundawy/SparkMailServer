#!/usr/bin/env bash
# SparkMailServer Multi-Distro Hardened Installer
# Supports: Debian 12/13, Ubuntu 24.04/26.04, RHEL/AlmaLinux/Rocky Linux 9/10
# SPDX-License-Identifier: GPL-3.0-or-later

set -euo pipefail

require_root() {
  if [[ ${EUID:-$(id -u)} -ne 0 ]]; then
    echo "ERROR: SparkMailServer installer must run as root." >&2
    exit 1
  fi
}

detect_distro() {
  if [[ ! -r /etc/os-release ]]; then
    echo "ERROR: /etc/os-release not found." >&2
    exit 1
  fi
  # shellcheck disable=SC1091
  . /etc/os-release
  DISTRO_ID="${ID,,}"
  DISTRO_VER="${VERSION_ID%%.*}"
}

provision_accounts_and_dirs() {
  if ! getent group vmail >/dev/null 2>&1; then
    groupadd -g 5000 vmail
  fi
  if ! getent passwd vmail >/dev/null 2>&1; then
    useradd -u 5000 -g 5000 -s /usr/sbin/nologin -d /var/vmail -M vmail
  fi
  if ! getent group sparkmail >/dev/null 2>&1; then
    groupadd --system sparkmail
  fi
  if ! getent passwd sparkmail >/dev/null 2>&1; then
    useradd --system --gid sparkmail --home-dir /var/lib/sparkmail --shell /usr/sbin/nologin sparkmail
  fi

  install -d -m 0750 -o vmail -g vmail /var/vmail /var/vmail/quarantine
  install -d -m 0750 -o sparkmail -g sparkmail /var/lib/sparkmail /var/sparkmail/tmp /var/sparkmail/blobs /var/sparkmail/backups /var/sparkmail/config-backups
  install -d -m 0750 -o root -g sparkmail /run/sparkmail /etc/sparkmail
}

install_distro_packages() {
  case "${DISTRO_ID}" in
    debian | ubuntu)
      export DEBIAN_FRONTEND=noninteractive
      apt-get update -qq
      apt-get install -y --no-install-recommends \
        postfix postfix-lmdb dovecot-core dovecot-imapd dovecot-lmtpd dovecot-sieve \
        dovecot-managesieved rspamd clamav-daemon redis-server pdns-server \
        nginx certbot restic nftables crowdsec sqlite3 jq curl ca-certificates
      ;;
    rocky | almalinux | rhel)
      local cache_pkg="redis"
      if [[ ${DISTRO_VER} -ge 10 ]]; then
        cache_pkg="valkey"
      fi
      dnf install -y \
        postfix dovecot dovecot-pigeonhole rspamd clamd "${cache_pkg}" pdns \
        nginx certbot restic firewalld crowdsec sqlite jq curl ca-certificates
      ;;
    *)
      echo "ERROR: Unsupported Linux distribution '${DISTRO_ID}'." >&2
      exit 1
      ;;
  esac
}

deploy_configs_and_services() {
  local src_dir
  src_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

  install -m 0644 "${src_dir}/installer/sysctl/99-sparkmail.conf" /etc/sysctl.d/99-sparkmail.conf
  sysctl --system >/dev/null 2>&1 || true

  install -m 0644 "${src_dir}/installer/dovecot/99-sparkmail.conf" /etc/dovecot/conf.d/99-sparkmail.conf
  install -d -m 0755 /etc/rspamd/local.d
  install -m 0644 "${src_dir}/installer/rspamd/local.d/worker-controller.inc" /etc/rspamd/local.d/worker-controller.inc

  if [[ ${DISTRO_ID} == "debian" || ${DISTRO_ID} == "ubuntu" ]]; then
    install -m 0644 "${src_dir}/installer/nftables/sparkmail.nft" /etc/nftables.conf
    systemctl enable --now nftables || true
  else
    install -d -m 0755 /etc/firewalld/services
    install -m 0644 "${src_dir}/installer/firewalld/sparkmail.xml" /etc/firewalld/services/sparkmail.xml
    systemctl enable --now firewalld || true
    firewall-cmd --permanent --add-service=sparkmail >/dev/null 2>&1 || true
    firewall-cmd --reload >/dev/null 2>&1 || true
  fi

  for unit_file in "${src_dir}"/packaging/systemd/*.service; do
    install -m 0644 "${unit_file}" "/etc/systemd/system/$(basename "${unit_file}")"
  done
  systemctl daemon-reload
}

main() {
  require_root
  detect_distro
  provision_accounts_and_dirs
  install_distro_packages
  deploy_configs_and_services
  echo "SparkMailServer installation baseline completed cleanly on ${DISTRO_ID} ${DISTRO_VER}."
}

if [[ ${BASH_SOURCE[0]} == "${0}" ]]; then
  main "$@"
fi
