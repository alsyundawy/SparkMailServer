# Deployment & Packaging

## Supported Target Platforms

- **Debian:** `12` (`bookworm`), `13` (`trixie`)
- **Ubuntu:** `24.04 LTS` (`noble`), `26.04 LTS` (`resolute`)
- **Enterprise Linux:** RHEL / AlmaLinux / Rocky Linux `9` & `10`

## Building Artifacts & Installer Staging

```bash
# Build all static Linux amd64 binaries (agent, web, cli, worker, eas-bridge) and React SPA
make build-all

# Stage .deb root (builds .deb cleanly when dpkg-deb is present on Linux)
./scripts/build_deb.sh

# Build x86_64 .rpm package cleanly via rpmbuild
./scripts/build_rpm.sh
```

## Production Installation

```bash
sudo bash installer/install.sh
```

The installer configures hardened `systemd` units (`sparkmail-agent`, `sparkmail-web`, `sparkmail-worker`, `sparkmail-eas-bridge`), applies `99-sparkmail.conf` kernel sysctl tuning, loads `nftables`/`firewalld` rules including ManageSieve port `4190`, enforces native version floors, and initializes the dual SQLite/PostgreSQL schema.

## Local Staging VM Automation

Copy `.env.vm.example` to gitignored `.env.vm` (`VM_HOST=172.16.204.147`, `VM_USER=root`) and use key-based SSH authentication (`~/.ssh/id_ed25519.pub`):

```bash
make vm-deploy   # Full build + rsync + remote installer run
make vm-sync     # Fast binary sync + systemd restart
make vm-status   # Check service units & /run/sparkmail/agent.sock
make vm-verify   # Probe local :2087 and :2083 HTTPS health endpoints
make vm-logs     # Tail journald output for sparkmail-agent & sparkmail-web
```
