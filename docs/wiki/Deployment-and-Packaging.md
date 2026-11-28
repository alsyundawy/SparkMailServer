# Deployment & Packaging

## Supported Target Platforms

- **Debian:** `12` (`bookworm`), `13` (`trixie`)
- **Ubuntu:** `24.04 LTS` (`noble`), `26.04 LTS` (`resolute`)
- **Enterprise Linux:** RHEL / AlmaLinux / Rocky Linux `9` & `10`

## Building Artifacts, SBOM & Installer Staging

```bash
# Build all static Linux amd64 binaries (agent, web, cli, worker, eas-bridge) and React SPA
make build-all

# Generate CycloneDX 1.5 JSON SBOM manifest (Go modules + frontend package-lock.json)
make sbom

# Stage .deb root (builds .deb cleanly when dpkg-deb is present on Linux)
./scripts/build_deb.sh --version 1.0.0 --output dist/packages

# Build x86_64 .rpm package cleanly via rpmbuild
./scripts/build_rpm.sh --version 1.0.0 --output dist/packages
```

## Production Installation

```bash
sudo bash installer/install.sh
```

During `deploy_configs_and_services`, the installer copies compiled `dist/bin/sparkmail-*` binaries into `/usr/local/bin/`, syncs compiled SPA assets (`dist/web` or `frontend/dist`) into `/usr/share/sparkmail/frontend/dist/`, installs the Postfix `master.cf` release fragment (`127.0.0.1:10025`, `no_milters`) directly into `/etc/postfix/master.cf`, initializes `/etc/dovecot/users` and `/etc/sparkmail/sparkmail.yaml` (`listen_admin_addr: 0.0.0.0:19443`, `listen_web_addr: 0.0.0.0:2083`) if missing, configures hardened `systemd` units (`sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas-bridge`), applies `99-sparkmail.conf` kernel sysctl tuning, loads `nftables`/`firewalld` rules (including ManageSieve `4190`, SSH `1688/22`, Webmail `2083`, and Admin `19443`), enforces native version floors, and initializes the dual SQLite/PostgreSQL schema. See [FIREWALL_PORT_MATRIX.md](../security/FIREWALL_PORT_MATRIX.md) for complete Zimbra-style firewall documentation.

## Staging VM Automation

Copy `.env.vm.example` to gitignored `.env.vm` (`VM_HOST`, `VM_USER`, `VM_PORT` — e.g. Debian 13 staging node `sparkmail.warungkopi.my.id` over custom SSH port `1688`) and use key-based SSH authentication (`~/.ssh/id_ed25519.pub`):

```bash
make vm-deploy   # Full build + rsync + remote installer run
make vm-sync     # Fast binary sync + systemd restart
make vm-status   # Check service units & /run/sparkmail/agent.sock
make vm-verify   # Probe local :19443 and :2083 HTTPS/HTTP health endpoints
make vm-logs     # Tail journald output for sparkmail-agent & sparkmail-web
```
