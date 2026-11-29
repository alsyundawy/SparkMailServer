package config

import (
	"os"
	"strings"
)

// DistroFamily categorizes Debian/Ubuntu (.deb) vs Enterprise Linux (.rpm).
type DistroFamily string

const (
	FamilyDebian DistroFamily = "debian"
	FamilyEL     DistroFamily = "el"
)

// DistroProfile captures OS-specific unit names, paths, firewall, and MAC engines across all 9 target distros.
type DistroProfile struct {
	Key              string
	ID               string
	VersionID        string
	Family           DistroFamily
	PackageFormat    string
	FirewallEngine   string
	MACEngine        string
	NginxConfDir     string
	NginxSitesDir    string
	RedisServiceUnit string
	MariaDBConfPath  string
	UnboundConfPath  string
	PostfixMainCF    string
	DovecotDropIn    string
	RspamdLocalDir   string
	StagingTmpDir    string
	NeedsThirdparty  bool
}

var knownProfiles = map[string]DistroProfile{
	"debian-11": {
		Key: "debian-11", ID: "debian", VersionID: "11", Family: FamilyDebian,
		PackageFormat: "deb", FirewallEngine: "nftables", MACEngine: "apparmor",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/sites-enabled",
		RedisServiceUnit: "redis-server", MariaDBConfPath: "/etc/mysql/mariadb.conf.d/50-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: true,
	},
	"debian-12": {
		Key: "debian-12", ID: "debian", VersionID: "12", Family: FamilyDebian,
		PackageFormat: "deb", FirewallEngine: "nftables", MACEngine: "apparmor",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/sites-enabled",
		RedisServiceUnit: "redis-server", MariaDBConfPath: "/etc/mysql/mariadb.conf.d/50-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: true,
	},
	"debian-13": {
		Key: "debian-13", ID: "debian", VersionID: "13", Family: FamilyDebian,
		PackageFormat: "deb", FirewallEngine: "nftables", MACEngine: "apparmor",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/sites-enabled",
		RedisServiceUnit: "redis-server", MariaDBConfPath: "/etc/mysql/mariadb.conf.d/50-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: false,
	},
	"ubuntu-22.04": {
		Key: "ubuntu-22.04", ID: "ubuntu", VersionID: "22.04", Family: FamilyDebian,
		PackageFormat: "deb", FirewallEngine: "nftables", MACEngine: "apparmor",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/sites-enabled",
		RedisServiceUnit: "redis-server", MariaDBConfPath: "/etc/mysql/mariadb.conf.d/50-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: true,
	},
	"ubuntu-24.04": {
		Key: "ubuntu-24.04", ID: "ubuntu", VersionID: "24.04", Family: FamilyDebian,
		PackageFormat: "deb", FirewallEngine: "nftables", MACEngine: "apparmor",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/sites-enabled",
		RedisServiceUnit: "redis-server", MariaDBConfPath: "/etc/mysql/mariadb.conf.d/50-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: true,
	},
	"ubuntu-26.04": {
		Key: "ubuntu-26.04", ID: "ubuntu", VersionID: "26.04", Family: FamilyDebian,
		PackageFormat: "deb", FirewallEngine: "nftables", MACEngine: "apparmor",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/sites-enabled",
		RedisServiceUnit: "redis-server", MariaDBConfPath: "/etc/mysql/mariadb.conf.d/50-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: false,
	},
	"el-8": {
		Key: "el-8", ID: "rocky", VersionID: "8", Family: FamilyEL,
		PackageFormat: "rpm", FirewallEngine: "firewalld", MACEngine: "selinux",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/conf.d",
		RedisServiceUnit: "redis", MariaDBConfPath: "/etc/my.cnf.d/mariadb-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: true,
	},
	"el-9": {
		Key: "el-9", ID: "rocky", VersionID: "9", Family: FamilyEL,
		PackageFormat: "rpm", FirewallEngine: "firewalld", MACEngine: "selinux",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/conf.d",
		RedisServiceUnit: "redis", MariaDBConfPath: "/etc/my.cnf.d/mariadb-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: true,
	},
	"el-10": {
		Key: "el-10", ID: "rocky", VersionID: "10", Family: FamilyEL,
		PackageFormat: "rpm", FirewallEngine: "firewalld", MACEngine: "selinux",
		NginxConfDir: "/etc/nginx/conf.d", NginxSitesDir: "/etc/nginx/conf.d",
		RedisServiceUnit: "valkey", MariaDBConfPath: "/etc/my.cnf.d/mariadb-server.cnf",
		UnboundConfPath: "/etc/sparkmail/unbound/unbound.conf", PostfixMainCF: "/etc/postfix/main.cf",
		DovecotDropIn: "/etc/dovecot/conf.d/99-sparkmail.conf", RspamdLocalDir: "/etc/rspamd/local.d",
		StagingTmpDir: "/var/sparkmail/tmp", NeedsThirdparty: false,
	},
}

// ResolveDistroProfile resolves canonical paths and service units for Debian 11/12/13, Ubuntu 22.04/24.04/26.04, and EL8/EL9/EL10.
func ResolveDistroProfile(distroID, versionID string) DistroProfile {
	id := strings.ToLower(strings.TrimSpace(distroID))
	ver := strings.TrimSpace(versionID)
	major, _, _ := strings.Cut(ver, ".")

	switch id {
	case "debian":
		switch major {
		case "11":
			return knownProfiles["debian-11"]
		case "12":
			return knownProfiles["debian-12"]
		default:
			return knownProfiles["debian-13"]
		}
	case "ubuntu":
		switch {
		case strings.HasPrefix(ver, "22."):
			return knownProfiles["ubuntu-22.04"]
		case strings.HasPrefix(ver, "24."):
			return knownProfiles["ubuntu-24.04"]
		default:
			return knownProfiles["ubuntu-26.04"]
		}
	case "rhel", "rocky", "almalinux", "centos":
		var key string
		switch major {
		case "8":
			key = "el-8"
		case "9":
			key = "el-9"
		default:
			key = "el-10"
		}
		p := knownProfiles[key]
		p.ID = id
		return p
	default:
		return knownProfiles["ubuntu-24.04"]
	}
}

// DetectDistroProfileFromOSRelease parses /etc/os-release content (or reads host /etc/os-release when empty).
func DetectDistroProfileFromOSRelease(rawContent string) DistroProfile {
	content := rawContent
	if content == "" {
		raw, err := os.ReadFile("/etc/os-release")
		if err != nil {
			return knownProfiles["ubuntu-24.04"]
		}
		content = string(raw)
	}
	var id, ver string
	for line := range strings.SplitSeq(content, "\n") {
		k, v, ok := strings.Cut(strings.TrimSpace(line), "=")
		if !ok {
			continue
		}
		val := strings.Trim(v, `"`)
		switch k {
		case "ID":
			id = val
		case "VERSION_ID":
			ver = val
		}
	}
	return ResolveDistroProfile(id, ver)
}
