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

During `deploy_configs_and_services`, the installer copies compiled `dist/bin/sparkmail-*` binaries into `/usr/local/bin/`, syncs compiled SPA assets (`dist/web` or `frontend/dist`) into `/usr/share/sparkmail/frontend/dist/`, installs the Postfix `master.cf` release fragment (`127.0.0.1:10025`, `no_milters`), initializes `/etc/sparkmail/sparkmail.yaml` if missing, configures hardened `systemd` units (`sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas-bridge`), applies `99-sparkmail.conf` kernel sysctl tuning, loads `nftables`/`firewalld` rules (including ManageSieve port `4190`), enforces native version floors, and initializes the dual SQLite/PostgreSQL schema.

## Local Staging VM Automation

Copy `.env.vm.example` to gitignored `.env.vm` (`VM_HOST=172.16.204.147`, `VM_USER=root`) and use key-based SSH authentication (`~/.ssh/id_ed25519.pub`):

```bash
make vm-deploy   # Full build + rsync + remote installer run
make vm-sync     # Fast binary sync + systemd restart
make vm-status   # Check service units & /run/sparkmail/agent.sock
make vm-verify   # Probe local :2087 and :2083 HTTPS health endpoints
make vm-logs     # Tail journald output for sparkmail-agent & sparkmail-web
```
