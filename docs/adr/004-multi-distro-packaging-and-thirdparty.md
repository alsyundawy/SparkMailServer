# ADR-004: Multi-Distro Packaging, Pinned Omnibus `thirdparty/` Stage & SELinux Enforcing

## Status

Accepted

## Date

2026-11-27

## Context

`SparkPanelHost` previously targeted Debian/Ubuntu only, omitting RHEL/Rocky/AlmaLinux (`EL9`/`EL10`) support and encountering major mail-engine drift across OS repositories:

- Debian `12` (Bookworm), Ubuntu `24.04 LTS` (Noble), and EL `9` ship **Dovecot `2.3.x`**, whereas Ubuntu `26.04 LTS` and Debian `13` introduce **Dovecot `2.4.x`** requiring mandatory `dovecot_config_version` and `dovecot_storage_version` headers and updated auth/quota syntax.
- Debian `13` mounts `/tmp` on RAM-backed `tmpfs`, risking kernel OOM kills when staging backups, archives, or Zimbra imports inside `/tmp`.
- EL `9` and EL `10` enforce **SELinux `Enforcing`**, `firewalld` (`nftables` backend), `/etc/nginx/conf.d`, and `valkey` instead of `redis-server`.

## Decision

1. **OS Abstraction (`internal/config/distro_profile.go`):** Replace all hardcoded Debian paths and unit names with an explicit `DistroProfile` supporting Debian `12`/`13`, Ubuntu `24.04`/`26.04 LTS`, and EL `9`/`10`.
2. **Pinned `thirdparty/` Stage:** Provide reproducible, SHA-256-verified source builds (`scripts/check_upstream_versions.py`, `thirdparty/build_sources.sh`) and CycloneDX SBOM generation for **Postfix `3.11.8`**, **Dovecot `2.4.5`**, **Rspamd `4.3.3`**, **ClamAV `1.5.5`**, **Unbound `>= 1.26.2`** (`sparkmail-dnscache`), **Nginx `1.30.8` + Coraza WAF `>= v3.8.1`**, and **Restic `>= 0.20.0`**, guaranteeing uniform runtime versions across all 6 distros.
3. **Native Packages & MAC Profiles:** Ship native `.deb` (`packaging/deb/` + AppArmor) and `.rpm` (`packaging/rpm/sparkmailserver.spec`, `GOAMD64=v3` for EL10, compiled `sparkmail.pp` SELinux module enforcing zero AVC denials) with disk-backed `/var/sparkmail/tmp` staging (`RSK-005`).

## Alternatives Considered

### Supporting Both Dovecot 2.3 and 2.4 Config Templates Simultaneously

- **Pros:** Avoids shipping pinned Dovecot `2.4.5` packages on Debian 12 / EL9.
- **Cons:** Doubles config generator surface, testing matrix, and CVE patch backport divergence (`CVE-2026-24031`, `CVE-2026-27860`, etc.).
- **Rejected:** Pinning `Dovecot 2.4.5` via `thirdparty/` yields identical config syntax and security patch level across all 6 distros.

### Disabling SELinux or Recommending Permissive Mode on EL9/EL10

- **Pros:** Eliminates policy authoring effort.
- **Cons:** Unacceptable enterprise compliance regression; violates CIS/RHEL production baselines.
- **Rejected:** Ship tested `sparkmail.te` / `sparkmail.fc` -> `sparkmail.pp` module passing `ausearch -m AVC` with zero denials in `Enforcing` mode.

## Consequences

- `sparkmail-agent` and `sparkmail-web` binaries stay OS-agnostic while loading exact filesystem paths and systemd unit names from `distro.DetectProfile()`.
- Restic cache (`RESTIC_CACHE_HOME`), archive staging, and Zimbra import staging are strictly pinned to `/var/sparkmail/tmp` (never `/tmp`).
