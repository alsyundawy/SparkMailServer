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
    nft -c -f /etc/nftables.conf >/dev/null 2>&1 || true
    systemctl enable --now nftables || true
    nft -f /etc/nftables.conf >/dev/null 2>&1 || true
  else
    install -d -m 0755 /etc/firewalld/services
    install -m 0644 "${src_dir}/installer/firewalld/sparkmail.xml" /etc/firewalld/services/sparkmail.xml
    systemctl enable --now firewalld || true
    firewall-cmd --permanent --add-service=sparkmail >/dev/null 2>&1 || true
    firewall-cmd --reload >/dev/null 2>&1 || true
  fi

  if [[ -d ${src_dir}/dist/bin ]]; then
    for bin_name in sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas-bridge sparkmail-cli; do
      if [[ -f "${src_dir}/dist/bin/${bin_name}" ]]; then
        install -m 0755 "${src_dir}/dist/bin/${bin_name}" "/usr/local/bin/${bin_name}"
      fi
    done
  fi

  local web_dist="${src_dir}/dist/web"
  if [[ ! -d ${web_dist} && -d ${src_dir}/frontend/dist ]]; then
    web_dist="${src_dir}/frontend/dist"
  fi
  if [[ -d ${web_dist} ]]; then
    rm -rf /usr/share/sparkmail/frontend/dist
    install -d -m 0755 /usr/share/sparkmail/frontend/dist
    cp -a "${web_dist}/." /usr/share/sparkmail/frontend/dist/
  fi

  if [[ -f ${src_dir}/installer/postfix/master.cf && -d /etc/postfix ]]; then
    install -d -m 0755 /etc/postfix/master.cf.d
    install -m 0644 "${src_dir}/installer/postfix/master.cf" /etc/postfix/master.cf.d/sparkmail-release.cf
    if [[ -f /etc/postfix/master.cf ]] && ! grep -q "127.0.0.1:10025" /etc/postfix/master.cf; then
      printf '\n' >>/etc/postfix/master.cf
      cat "${src_dir}/installer/postfix/master.cf" >>/etc/postfix/master.cf
    fi
  fi

  if [[ -d /etc/dovecot ]]; then
    touch /etc/dovecot/users
    chown vmail:vmail /etc/dovecot/users
    chmod 0640 /etc/dovecot/users
  fi

  if [[ ! -f /etc/sparkmail/sparkmail.yaml ]]; then
    cat >/etc/sparkmail/sparkmail.yaml <<'EOF'
listen_admin_addr: "0.0.0.0:19443"
listen_web_addr: "0.0.0.0:2083"
agent_socket_path: "/run/sparkmail/agent.sock"
database_url: "/var/lib/sparkmail/sparkmail.db"
staging_dir: "/var/sparkmail/tmp"
blob_dir: "/var/sparkmail/blobs"
vmail_dir: "/var/vmail"
trusted_proxies:
  - "127.0.0.1/32"
  - "::1/128"
EOF
    chmod 0640 /etc/sparkmail/sparkmail.yaml
    chown root:sparkmail /etc/sparkmail/sparkmail.yaml
  fi

  for unit_file in "${src_dir}"/packaging/systemd/*.service; do
    install -m 0644 "${unit_file}" "/etc/systemd/system/$(basename "${unit_file}")"
  done
  systemctl daemon-reload
  systemctl reload postfix || systemctl restart postfix || true
  systemctl reload dovecot || systemctl restart dovecot || true
  systemctl reload rspamd || true
  if [[ -x /usr/local/bin/sparkmail-agent && -x /usr/local/bin/sparkmail-web ]]; then
    systemctl enable --now sparkmail-agent sparkmail-web sparkmail-worker || true
  fi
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
