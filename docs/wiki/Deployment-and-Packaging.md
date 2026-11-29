# Deployment & Packaging

## Supported Target Platforms

- **Debian:** `11` (`bullseye`), `12` (`bookworm`), `13` (`trixie`)
- **Ubuntu:** `22.04 LTS` (`jammy`), `24.04 LTS` (`noble`), `26.04 LTS` (`resolute`)
- **Enterprise Linux:** RHEL / AlmaLinux / Rocky Linux `8`, `9` & `10`

## Building Artifacts, SBOM & Installer Staging

```bash
# Build all static Linux amd64 binaries (agent, web, cli, worker, eas-bridge, policyd) and React SPA
make build-all

# Generate CycloneDX 1.5 JSON SBOM manifest (Go modules + frontend package-lock.json)
make sbom

# Stage .deb root (builds .deb cleanly when dpkg-deb is present on Linux)
./scripts/build_deb.sh --version 1.1.3 --output dist/packages

# Build x86_64 .rpm package cleanly via rpmbuild
./scripts/build_rpm.sh --version 1.1.3 --output dist/packages
```

## Production Installation

```bash
sudo bash installer/install.sh
```

During `deploy_configs_and_services`, the installer copies compiled `dist/bin/sparkmail-*` binaries and `sparkmail-ctl` into `/usr/local/bin/`, compiles latest official **Unbound (`>= 1.26.2`)** with `respip` + `libev`/`threads` into `/opt/sparkmail/unbound` (`scripts/build_dnscache.sh`), installs `/etc/sparkmail/unbound/local.d/{00-cookies.conf,10-rpz.conf}`, applies `99-sparkmail.conf` and `90-unbound-performance.conf` kernel sysctls plus `limits/99-sparkmail.conf`, pre-creates `/etc/rspamd/{local.d,maps.d}` (`0755`), syncs compiled SPA assets (`dist/web` or `frontend/dist`) into `/usr/share/sparkmail/frontend/dist/`, configures Postfix `postscreen` (`25/tcp`), `smtpd_forbid_bare_newline = yes`, ordered `10026` -> `11332` Milters, loop-free `10025`/`10028` reinjection, Dovecot `2.4.5` drop-in `/etc/dovecot/conf.d/99-sparkmail.conf`, hardened Zimbra-style `systemd` units (`sparkmail-{dnscache,mta,store,antispam,antivirus,amavis,policyd,cache,proxy,agent,web,worker,eas}`), `nftables`/`firewalld` rules, native version floor checks, and paired SQL migrations (`001–006`). See [FIREWALL_PORT_MATRIX.md](../security/FIREWALL_PORT_MATRIX.md) for complete Zimbra-style firewall documentation.

## Staging VM Automation

Copy `.env.vm.example` to gitignored `.env.vm` (`VM_HOST`, `VM_USER`, `VM_PORT` — e.g. Debian 13 staging node `sparkmail.warungkopi.my.id` over custom SSH port `1688`) and use key-based SSH authentication (`~/.ssh/id_ed25519.pub`):

```bash
make vm-deploy   # Full build + rsync + remote installer run
make vm-sync     # Fast binary sync + systemd restart
make vm-status   # Check sparkmail-* Zimbra-style service units & /run/sparkmail/agent.sock
make vm-verify   # Probe local Webmail :443 and Admin :19443 HTTPS health endpoints
make vm-logs     # Tail journald output for sparkmail-agent & sparkmail-web
```
