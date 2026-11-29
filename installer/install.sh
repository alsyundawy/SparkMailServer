#!/usr/bin/env bash
# SparkMailServer Multi-Distro Hardened Installer
# Supports: Debian 11/12/13, Ubuntu 22.04/24.04/26.04, RHEL/AlmaLinux/Rocky Linux 8/9/10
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
  if ! getent group amavis >/dev/null 2>&1; then
    groupadd --system amavis
  fi
  if ! getent passwd amavis >/dev/null 2>&1; then
    useradd --system --gid amavis --home-dir /var/lib/amavis --shell /usr/sbin/nologin amavis
  else
    usermod -d /var/lib/amavis amavis >/dev/null 2>&1 || true
  fi

  install -d -m 0750 -o vmail -g vmail /var/vmail /var/vmail/quarantine
  install -d -m 0750 -o amavis -g amavis /var/lib/amavis /var/lib/amavis/var /var/lib/amavis/tmp /var/lib/amavis/quarantine /run/amavis
  install -d -m 0750 -o sparkmail -g sparkmail /var/lib/sparkmail /var/sparkmail/tmp /var/sparkmail/blobs /var/sparkmail/backups /var/sparkmail/config-backups
  install -d -m 0750 -o root -g sparkmail /run/sparkmail /etc/sparkmail
  install -d -m 0750 -o root -g amavis /etc/amavis
}

install_distro_packages() {
  case "${DISTRO_ID}" in
    debian | ubuntu)
      export DEBIAN_FRONTEND=noninteractive
      apt-get update -qq -o Acquire::Retries=5
      apt-get purge -y pdns-server >/dev/null 2>&1 || true
      apt-get install -y --no-install-recommends -o Acquire::Retries=5 \
        postfix postfix-lmdb dovecot-core dovecot-imapd dovecot-lmtpd dovecot-sieve \
        dovecot-managesieved rspamd clamav-daemon redis-server \
        nginx certbot restic nftables sqlite3 jq curl openssl ca-certificates
      if apt-cache show crowdsec >/dev/null 2>&1; then
        apt-get install -y --no-install-recommends -o Acquire::Retries=5 crowdsec || true
      fi
      ;;
    rocky | almalinux | rhel)
      local cache_pkg="redis"
      if [[ ${DISTRO_VER} -ge 10 ]]; then
        cache_pkg="valkey"
      fi
      dnf install -y epel-release >/dev/null 2>&1 || true
      if [[ ${DISTRO_VER} -eq 8 ]]; then
        dnf -y module enable redis:6 >/dev/null 2>&1 || true
      fi
      dnf remove -y pdns >/dev/null 2>&1 || true
      dnf install -y \
        postfix dovecot dovecot-pigeonhole rspamd clamd "${cache_pkg}" \
        nginx certbot restic firewalld sqlite jq curl openssl ca-certificates
      if dnf list available crowdsec >/dev/null 2>&1; then
        dnf install -y crowdsec || true
      fi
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

  if ! id -u unbound >/dev/null 2>&1; then
    useradd --system --no-create-home --shell /usr/sbin/nologin --home-dir /var/lib/unbound unbound
  fi
  install -d -m 0755 /etc/sparkmail/unbound /etc/sparkmail/unbound/local.d /etc/sparkmail/unbound/rpz
  install -d -m 0750 -o unbound -g unbound /var/lib/unbound /run/sparkmail-dnscache
  if [[ -f ${src_dir}/installer/unbound/sparkmail-dnscache.conf ]]; then
    install -m 0644 "${src_dir}/installer/unbound/sparkmail-dnscache.conf" /etc/sparkmail/unbound/unbound.conf
  fi
  if [[ ! -f /etc/sparkmail/unbound/local.d/00-cookies.conf ]]; then
    printf 'server:\n  cookie-secret: "%s"\n' "$(openssl rand -hex 16)" >/etc/sparkmail/unbound/local.d/00-cookies.conf
    chmod 0640 /etc/sparkmail/unbound/local.d/00-cookies.conf
  fi
  if [[ ! -f /etc/sparkmail/unbound/local.d/10-rpz.conf ]]; then
    printf '# SparkMailServer Unbound RPZ opt-in configuration\n' >/etc/sparkmail/unbound/local.d/10-rpz.conf
  fi

  if [[ -x ${src_dir}/scripts/build_dnscache.sh ]]; then
    "${src_dir}/scripts/build_dnscache.sh" || echo "[WARN] Skipping Unbound source compile; continuing with existing binary if present."
  fi

  install -m 0644 "${src_dir}/installer/sysctl/99-sparkmail.conf" /etc/sysctl.d/99-sparkmail.conf
  if [[ -f ${src_dir}/installer/sysctl/90-unbound-performance.conf ]]; then
    install -m 0644 "${src_dir}/installer/sysctl/90-unbound-performance.conf" /etc/sysctl.d/90-unbound-performance.conf
  fi
  if [[ -f ${src_dir}/installer/limits/99-sparkmail.conf ]]; then
    install -d -m 0755 /etc/security/limits.d
    install -m 0644 "${src_dir}/installer/limits/99-sparkmail.conf" /etc/security/limits.d/99-sparkmail.conf
  fi
  sysctl --system >/dev/null 2>&1 || true

  install -m 0644 "${src_dir}/installer/dovecot/99-sparkmail.conf" /etc/dovecot/conf.d/99-sparkmail.conf
  install -d -m 0755 /etc/rspamd/local.d /etc/rspamd/maps.d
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
    for bin_name in sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas-bridge sparkmail-policyd sparkmail-cli; do
      if [[ -f "${src_dir}/dist/bin/${bin_name}" ]]; then
        install -m 0755 "${src_dir}/dist/bin/${bin_name}" "/usr/local/bin/${bin_name}"
      fi
    done
  fi
  if [[ -f ${src_dir}/scripts/sparkmail-ctl ]]; then
    install -m 0755 "${src_dir}/scripts/sparkmail-ctl" /usr/local/bin/sparkmail-ctl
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
    install -d -m 0750 -o postfix -g root /var/spool/postfix/private 2>/dev/null || true
    install -m 0644 "${src_dir}/installer/postfix/master.cf" /etc/postfix/master.cf.d/sparkmail-release.cf
    if [[ -f /etc/postfix/master.cf ]] && ! grep -q "127.0.0.1:10025" /etc/postfix/master.cf; then
      printf '\n' >>/etc/postfix/master.cf
      cat "${src_dir}/installer/postfix/master.cf" >>/etc/postfix/master.cf
    elif [[ -f /etc/postfix/master.cf ]] && ! grep -q "127.0.0.1:10028" /etc/postfix/master.cf; then
      printf '\n' >>/etc/postfix/master.cf
      sed -n '/^smtp-amavis/,/^$/p; /^127\.0\.0\.1:10028/,$p' "${src_dir}/installer/postfix/master.cf" >>/etc/postfix/master.cf
    fi
    if [[ -f /etc/postfix/master.cf ]] && ! grep -qE '^submission[[:space:]]+inet' /etc/postfix/master.cf; then
      cat >>/etc/postfix/master.cf <<'EOF'

submission inet n       -       n       -       -       smtpd
  -o syslog_name=postfix/submission
  -o smtpd_tls_security_level=encrypt
  -o smtpd_sasl_auth_enable=yes
  -o smtpd_client_restrictions=permit_sasl_authenticated,reject
  -o content_filter=smtp-amavis:[127.0.0.1]:10027

submissions inet n      -       n       -       -       smtpd
  -o syslog_name=postfix/submissions
  -o smtpd_tls_wrappermode=yes
  -o smtpd_sasl_auth_enable=yes
  -o smtpd_client_restrictions=permit_sasl_authenticated,reject
  -o content_filter=smtp-amavis:[127.0.0.1]:10027
EOF
    fi
    local pm_bin="/opt/sparkmail/postfix/sbin/postmap"
    [[ -x ${pm_bin} ]] || pm_bin="/usr/sbin/postmap"
    for mapf in virtual virtual_mailbox_domains virtual_mailbox_maps transport tls_policy sender_bcc recipient_bcc; do
      touch "/etc/postfix/${mapf}"
      "${pm_bin}" "/etc/postfix/${mapf}" 2>/dev/null || true
    done
  fi

  if [[ -d /etc/dovecot ]]; then
    touch /etc/dovecot/users
    if getent group dovecot >/dev/null 2>&1; then
      chown root:dovecot /etc/dovecot/users
    else
      chown vmail:vmail /etc/dovecot/users
    fi
    chmod 0640 /etc/dovecot/users
    if [[ -f /etc/dovecot/conf.d/10-auth.conf ]]; then
      sed -i 's|^!include auth-system\.conf\.ext$|# disabled by sparkmail-store: !include auth-system.conf.ext|' /etc/dovecot/conf.d/10-auth.conf
    fi
  fi

  if [[ -f ${src_dir}/installer/amavis/amavisd.conf ]]; then
    install -d -m 0750 -o root -g amavis /etc/amavis
    if [[ ! -f /etc/amavis/amavisd.conf ]]; then
      install -m 0640 -o root -g amavis "${src_dir}/installer/amavis/amavisd.conf" /etc/amavis/amavisd.conf
    fi
  fi

  if [[ ! -f /etc/sparkmail/sparkmail.yaml ]]; then
    cat >/etc/sparkmail/sparkmail.yaml <<'EOF'
listen_admin_addr: "127.0.0.1:19440"
listen_web_addr: "127.0.0.1:12080"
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
  else
    sed -i -e 's|0\.0\.0\.0:19443|127.0.0.1:19440|g' -e 's|0\.0\.0\.0:2083|127.0.0.1:12080|g' -e 's|127\.0\.0\.1:12083|127.0.0.1:12080|g' /etc/sparkmail/sparkmail.yaml
  fi

  local fqdn ssl_cert ssl_key nginx_target
  fqdn="$(hostname -f 2>/dev/null || hostname 2>/dev/null || echo localhost)"
  ssl_cert="/etc/letsencrypt/live/${fqdn}/fullchain.pem"
  ssl_key="/etc/letsencrypt/live/${fqdn}/privkey.pem"
  if [[ ! -f ${ssl_cert} || ! -f ${ssl_key} ]]; then
    install -d -m 0750 /etc/sparkmail/tls
    ssl_cert="/etc/sparkmail/tls/fullchain.pem"
    ssl_key="/etc/sparkmail/tls/privkey.pem"
    if [[ ! -f ${ssl_cert} ]]; then
      openssl req -x509 -nodes -newkey rsa:2048 -days 365 \
        -subj "/CN=${fqdn}" \
        -keyout "${ssl_key}" -out "${ssl_cert}" >/dev/null 2>&1 || true
    fi
  fi

  if [[ -d /etc/dovecot/conf.d ]]; then
    cat >"/etc/dovecot/conf.d/99-sparkmail-tls.conf" <<EOF
ssl_server_cert_file = ${ssl_cert}
ssl_server_key_file = ${ssl_key}
EOF
  fi

  local pc_bin="/opt/sparkmail/postfix/sbin/postconf" pf_dollar='$'
  [[ -x ${pc_bin} ]] || pc_bin="/usr/sbin/postconf"
  if [[ -x ${pc_bin} && -f /etc/postfix/main.cf ]]; then
    if [[ ! -f /etc/postfix/postscreen_access.cidr ]]; then
      printf '# Managed by SparkMailServer\n127.0.0.0/8\tpermit\n::1/128\tpermit\n' >/etc/postfix/postscreen_access.cidr
      chmod 0644 /etc/postfix/postscreen_access.cidr
    fi
    if [[ -f /etc/postfix/master.cf ]] && ! grep -qE '^[[:space:]]*smtp[[:space:]]+inet.*postscreen' /etc/postfix/master.cf; then
      sed -i -E 's|^([[:space:]]*smtp[[:space:]]+inet[[:space:]].*smtpd.*)$|#sparkmail-replaced# \1|' /etc/postfix/master.cf
      cat >>/etc/postfix/master.cf <<'EOF'

# BEGIN SPARKMAIL POSTSCREEN
smtp      inet  n       -       n       -       1       postscreen
smtpd     pass  -       -       n       -       -       smtpd
dnsblog   unix  -       -       n       -       0       dnsblog
tlsproxy  unix  -       -       n       -       0       tlsproxy
# END SPARKMAIL POSTSCREEN
EOF
    fi
    "${pc_bin}" -X postscreen_blacklist_action postscreen_dnsbl_ttl 2>/dev/null || true
    "${pc_bin}" -e \
      "compatibility_level = 3.9" \
      "myhostname = ${fqdn}" \
      "smtpd_forbid_bare_newline = yes" \
      "smtpd_forbid_bare_newline_exclusions = ${pf_dollar}mynetworks" \
      "postscreen_greet_wait = 2s" \
      "postscreen_greet_action = enforce" \
      "postscreen_bare_newline_enable = yes" \
      "postscreen_bare_newline_action = enforce" \
      "postscreen_pipelining_enable = yes" \
      "postscreen_non_smtp_command_enable = yes" \
      "postscreen_dnsbl_threshold = 3" \
      "postscreen_dnsbl_max_ttl = 5m" \
      "postscreen_dnsbl_action = enforce" \
      "postscreen_denylist_action = drop" \
      "postscreen_access_list = permit_mynetworks, cidr:/etc/postfix/postscreen_access.cidr" \
      "postscreen_dnsbl_sites = zen.spamhaus.org=127.0.0.[2..11]*2, bl.spamcop.net*1, b.barracudacentral.org*2, psbl.surriel.com*1" \
      "smtpd_tls_cert_file = ${ssl_cert}" \
      "smtpd_tls_key_file = ${ssl_key}" \
      "smtpd_tls_security_level = may" \
      "smtpd_tls_protocols = >=TLSv1.2" \
      "smtp_tls_security_level = may" \
      "smtpd_sasl_type = dovecot" \
      "smtpd_sasl_path = private/auth" \
      "smtpd_sasl_auth_enable = yes" \
      "virtual_mailbox_domains = hash:/etc/postfix/virtual_mailbox_domains" \
      "virtual_mailbox_maps = hash:/etc/postfix/virtual_mailbox_maps" \
      "virtual_alias_maps = hash:/etc/postfix/virtual" \
      "transport_maps = hash:/etc/postfix/transport" \
      "smtp_tls_policy_maps = hash:/etc/postfix/tls_policy" \
      "sender_bcc_maps = hash:/etc/postfix/sender_bcc" \
      "recipient_bcc_maps = hash:/etc/postfix/recipient_bcc" \
      "virtual_transport = lmtp:unix:private/dovecot-lmtp" \
      "smtpd_recipient_restrictions = permit_sasl_authenticated, permit_mynetworks, reject_unauth_destination, check_policy_service inet:127.0.0.1:10031" \
      "content_filter = smtp-amavis:[127.0.0.1]:10024" \
      "smtpd_milters = inet:127.0.0.1:10026, inet:127.0.0.1:11332" \
      "non_smtpd_milters = inet:127.0.0.1:10026, inet:127.0.0.1:11332" \
      "milter_default_action = tempfail" \
      "milter_protocol = 6" 2>/dev/null || true
  fi

  install -d -m 0755 /etc/letsencrypt/renewal-hooks/deploy
  cat >/etc/letsencrypt/renewal-hooks/deploy/sparkmail-reload.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
for unit in sparkmail-proxy sparkmail-mta sparkmail-store; do
  systemctl reload "${unit}" 2>/dev/null || true
done
EOF
  chmod 0755 /etc/letsencrypt/renewal-hooks/deploy/sparkmail-reload.sh

  install -d -m 0755 /etc/nginx/coraza /etc/nginx/coraza/profiles
  chmod 0755 /etc/nginx/coraza /etc/nginx/coraza/profiles
  for prof in owasp-crs sparkmail-webmail sparkmail-admin; do
    if [[ ! -f "/etc/nginx/coraza/profiles/${prof}.conf" ]]; then
      printf '# SparkMailServer Coraza profile baseline (%s)\n' "${prof}" >"/etc/nginx/coraza/profiles/${prof}.conf"
    fi
  done
  if [[ ! -f /etc/nginx/coraza/threat-ips.data ]]; then
    printf '# Threat IP WAF blocklist disabled or empty\n' >/etc/nginx/coraza/threat-ips.data
  fi
  if [[ ! -f /etc/nginx/coraza/sparkmail-threat-ip.conf ]]; then
    printf '# Threat IP WAF blocklist disabled or empty\n' >/etc/nginx/coraza/sparkmail-threat-ip.conf
  fi
  if [[ ! -f /etc/nginx/coraza/sparkmail-coraza.conf ]]; then
    cat >/etc/nginx/coraza/sparkmail-coraza.conf <<'EOF'
# SparkMailServer Coraza >= v3.8.1 Policy
SecRuleEngine On
Include /etc/nginx/coraza/profiles/owasp-crs.conf
Include /etc/nginx/coraza/profiles/sparkmail-webmail.conf
Include /etc/nginx/coraza/profiles/sparkmail-admin.conf
Include /etc/nginx/coraza/sparkmail-threat-ip.conf
EOF
  fi
  if [[ ! -f /etc/nginx/coraza/sparkmail-detection.conf ]]; then
    cat >/etc/nginx/coraza/sparkmail-detection.conf <<'EOF'
# SparkMailServer Coraza >= v3.8.1 DetectionOnly Policy
SecRuleEngine DetectionOnly
Include /etc/nginx/coraza/profiles/owasp-crs.conf
Include /etc/nginx/coraza/profiles/sparkmail-webmail.conf
Include /etc/nginx/coraza/profiles/sparkmail-admin.conf
Include /etc/nginx/coraza/sparkmail-threat-ip.conf
EOF
  fi

  install -d -m 0755 /var/www/sparkmail-acme
  if [[ -f ${src_dir}/installer/nginx/sparkmail.conf.template ]]; then
    if [[ ${DISTRO_ID} == "debian" || ${DISTRO_ID} == "ubuntu" ]]; then
      nginx_target="/etc/nginx/sites-available/sparkmail"
      rm -f /etc/nginx/sites-enabled/default /etc/nginx/sites-enabled/sparkmail-2083*
    else
      nginx_target="/etc/nginx/conf.d/sparkmail.conf"
    fi
    sed \
      -e "s|{{DOMAIN}}|${fqdn}|g" \
      -e "s|{{SSL_CERT}}|${ssl_cert}|g" \
      -e "s|{{SSL_KEY}}|${ssl_key}|g" \
      "${src_dir}/installer/nginx/sparkmail.conf.template" >"${nginx_target}"
    if [[ ${DISTRO_ID} == "debian" || ${DISTRO_ID} == "ubuntu" ]]; then
      ln -sf /etc/nginx/sites-available/sparkmail /etc/nginx/sites-enabled/sparkmail
    fi
  fi

  rm -f /etc/systemd/system/sparkmail-eas-bridge.service
  for unit_file in "${src_dir}"/packaging/systemd/*.service; do
    install -m 0644 "${unit_file}" "/etc/systemd/system/$(basename "${unit_file}")"
  done
  if [[ ${DISTRO_ID} == "rocky" || ${DISTRO_ID} == "almalinux" || ${DISTRO_ID} == "rhel" ]]; then
    sed -i -e 's|User=clamav|User=clamscan|' -e 's|Group=clamav|Group=clamscan|' -e 's|/usr/sbin/clamd --foreground=true|/usr/sbin/clamd -c /etc/clamd.d/scan.conf --foreground=yes|' /etc/systemd/system/sparkmail-antivirus.service
    if [[ ${DISTRO_VER} -ge 10 ]]; then
      sed -i -e 's|User=redis|User=valkey|' -e 's|Group=redis|Group=valkey|' -e 's|/usr/bin/redis-server /etc/redis/redis.conf|/usr/bin/valkey-server /etc/valkey/valkey.conf|' /etc/systemd/system/sparkmail-cache.service
    fi
    if [[ ${DISTRO_VER} -le 8 ]]; then
      # RHEL/Rocky/AlmaLinux 8 ships systemd 239 (predating ProtectHostname/Logs/Clock/Proc).
      sed -i -E '/^(ProtectProc|ProtectClock|ProtectHostname|ProtectKernelLogs)=/d' /etc/systemd/system/sparkmail-*.service
    fi
  fi

  systemctl disable --now postfix 'postfix@*' dovecot rspamd clamav-daemon clamd@scan redis-server redis valkey nginx pdns-server unbound amavis amavisd-new 2>/dev/null || true
  if [[ -x ${src_dir}/thirdparty/build_sources.sh ]]; then
    "${src_dir}/thirdparty/build_sources.sh" systemd || true
  fi
  systemctl daemon-reload
  if [[ -x /usr/local/bin/sparkmail-cli && -f /var/lib/sparkmail/sparkmail.db ]]; then
    /usr/local/bin/sparkmail-cli prov sync-mail-maps >/dev/null 2>&1 || true
  fi
  systemctl enable --now sparkmail-dnscache sparkmail-cache sparkmail-mta sparkmail-store sparkmail-antispam sparkmail-proxy || true
  systemctl reload-or-restart sparkmail-dnscache sparkmail-mta 2>/dev/null || true
  systemctl restart sparkmail-proxy 2>/dev/null || true
  systemctl enable --now sparkmail-antivirus sparkmail-amavis sparkmail-policyd 2>/dev/null || true
  if [[ -x /usr/local/bin/sparkmail-agent && -x /usr/local/bin/sparkmail-web ]]; then
    systemctl enable --now sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas sparkmail-policyd || true
    systemctl restart sparkmail-agent sparkmail-web sparkmail-worker sparkmail-eas sparkmail-policyd || true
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
