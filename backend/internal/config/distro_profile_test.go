package config

import "testing"

func TestDistroProfileMatrix(t *testing.T) {
	cases := []struct {
		name           string
		osRelease      string
		wantKey        string
		wantRedis      string
		wantFirewall   string
		wantMAC        string
		wantNginxDir   string
		wantThirdparty bool
	}{
		{
			name:           "Debian 11",
			osRelease:      "ID=debian\nVERSION_ID=\"11\"\n",
			wantKey:        "debian-11",
			wantRedis:      "redis-server",
			wantFirewall:   "nftables",
			wantMAC:        "apparmor",
			wantNginxDir:   "/etc/nginx/sites-enabled",
			wantThirdparty: true,
		},
		{
			name:           "Debian 12",
			osRelease:      "ID=debian\nVERSION_ID=\"12\"\n",
			wantKey:        "debian-12",
			wantRedis:      "redis-server",
			wantFirewall:   "nftables",
			wantMAC:        "apparmor",
			wantNginxDir:   "/etc/nginx/sites-enabled",
			wantThirdparty: true,
		},
		{
			name:           "Debian 13",
			osRelease:      "ID=debian\nVERSION_ID=\"13\"\n",
			wantKey:        "debian-13",
			wantRedis:      "redis-server",
			wantFirewall:   "nftables",
			wantMAC:        "apparmor",
			wantNginxDir:   "/etc/nginx/sites-enabled",
			wantThirdparty: false,
		},
		{
			name:           "Ubuntu 22.04",
			osRelease:      "ID=ubuntu\nVERSION_ID=\"22.04\"\n",
			wantKey:        "ubuntu-22.04",
			wantRedis:      "redis-server",
			wantFirewall:   "nftables",
			wantMAC:        "apparmor",
			wantNginxDir:   "/etc/nginx/sites-enabled",
			wantThirdparty: true,
		},
		{
			name:           "Ubuntu 24.04",
			osRelease:      "ID=ubuntu\nVERSION_ID=\"24.04\"\n",
			wantKey:        "ubuntu-24.04",
			wantRedis:      "redis-server",
			wantFirewall:   "nftables",
			wantMAC:        "apparmor",
			wantNginxDir:   "/etc/nginx/sites-enabled",
			wantThirdparty: true,
		},
		{
			name:           "Ubuntu 26.04",
			osRelease:      "ID=ubuntu\nVERSION_ID=\"26.04\"\n",
			wantKey:        "ubuntu-26.04",
			wantRedis:      "redis-server",
			wantFirewall:   "nftables",
			wantMAC:        "apparmor",
			wantNginxDir:   "/etc/nginx/sites-enabled",
			wantThirdparty: false,
		},
		{
			name:           "EL8 RHEL",
			osRelease:      "ID=\"rhel\"\nVERSION_ID=\"8.10\"\n",
			wantKey:        "el-8",
			wantRedis:      "redis",
			wantFirewall:   "firewalld",
			wantMAC:        "selinux",
			wantNginxDir:   "/etc/nginx/conf.d",
			wantThirdparty: true,
		},
		{
			name:           "EL9 AlmaLinux",
			osRelease:      "ID=\"almalinux\"\nVERSION_ID=\"9.5\"\n",
			wantKey:        "el-9",
			wantRedis:      "redis",
			wantFirewall:   "firewalld",
			wantMAC:        "selinux",
			wantNginxDir:   "/etc/nginx/conf.d",
			wantThirdparty: true,
		},
		{
			name:           "EL10 Rocky",
			osRelease:      "ID=\"rocky\"\nVERSION_ID=\"10.0\"\n",
			wantKey:        "el-10",
			wantRedis:      "valkey",
			wantFirewall:   "firewalld",
			wantMAC:        "selinux",
			wantNginxDir:   "/etc/nginx/conf.d",
			wantThirdparty: false,
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			p := DetectDistroProfileFromOSRelease(tc.osRelease)
			if p.Key != tc.wantKey {
				t.Fatalf("key mismatch: got %q want %q", p.Key, tc.wantKey)
			}
			if p.RedisServiceUnit != tc.wantRedis {
				t.Fatalf("redis unit mismatch: got %q want %q", p.RedisServiceUnit, tc.wantRedis)
			}
			if p.FirewallEngine != tc.wantFirewall || p.MACEngine != tc.wantMAC {
				t.Fatalf("security engine mismatch: got %s/%s", p.FirewallEngine, p.MACEngine)
			}
			if p.NginxSitesDir != tc.wantNginxDir {
				t.Fatalf("nginx sites dir mismatch: got %q want %q", p.NginxSitesDir, tc.wantNginxDir)
			}
			if p.UnboundConfPath != "/etc/sparkmail/unbound/unbound.conf" {
				t.Fatalf("unbound conf path mismatch: got %q", p.UnboundConfPath)
			}
			if p.NeedsThirdparty != tc.wantThirdparty {
				t.Fatalf("thirdparty mismatch: got %v want %v", p.NeedsThirdparty, tc.wantThirdparty)
			}
			if p.StagingTmpDir != "/var/sparkmail/tmp" {
				t.Fatalf("staging tmp must avoid /tmp tmpfs, got %q", p.StagingTmpDir)
			}
		})
	}
}
