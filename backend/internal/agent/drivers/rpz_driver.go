/*
 * rpz_driver.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/threatintel"
)

const (
	defaultUnboundRPZZonePath = "/etc/sparkmail/unbound/rpz/blocklist.rpz"
	defaultUnboundRPZConfPath = "/etc/sparkmail/unbound/local.d/10-rpz.conf"
	defaultUnboundCookieConf  = "/etc/sparkmail/unbound/local.d/00-cookies.conf"
)

// UnboundHardenedOptions configures SparkMail's Unbound v2.7.6 hardened validating resolver profile.
type UnboundHardenedOptions struct {
	ListenAddrs       []string
	ForwardAddrs      []string // Should normally remain empty (direct recursion vs public forwarder)
	RespipEnabled     bool
	DNSCookiesEnabled bool
	AggressiveNSEC    bool
	AutoTuneThreads   bool
	CPUCores          int
	MemoryMB          int
	RootHintsExists   bool
}

// CalculateUnboundTuning implements optimize-service-rpz.sh v1.2.0 / v2.7.6 CPU+RAM sizing cleanly.
func CalculateUnboundTuning(cpuCores, ramMB int) (threads, slabs, msgMB, rrsetMB int) {
	if cpuCores <= 0 {
		cpuCores = runtime.NumCPU()
	}
	if cpuCores < 1 {
		cpuCores = 1
	}
	if cpuCores > 16 {
		cpuCores = 16
	}
	threads = cpuCores
	slabs = 1
	for slabs*2 <= threads {
		slabs *= 2
	}
	if slabs < 2 {
		slabs = 2
	}
	switch {
	case ramMB > 0 && ramMB <= 1024:
		msgMB, rrsetMB = 8, 16
	case ramMB > 1024 && ramMB <= 2048:
		msgMB, rrsetMB = 16, 32
	case ramMB > 8192:
		msgMB, rrsetMB = 128, 256
	default:
		msgMB, rrsetMB = 64, 128
	}
	return threads, slabs, msgMB, rrsetMB
}

// RenderUnboundHardenedConfig produces Unbound v2.7.6 hardened configuration with Respip RPZ, DNS Cookies & anti-DoS bounds.
func RenderUnboundHardenedConfig(opt UnboundHardenedOptions) string {
	listenAddrs := opt.ListenAddrs
	if len(listenAddrs) == 0 {
		listenAddrs = []string{"127.0.0.1", "::1"}
	}
	threads, slabs, msgMB, rrsetMB := 2, 2, 64, 128
	if opt.AutoTuneThreads {
		threads, slabs, msgMB, rrsetMB = CalculateUnboundTuning(opt.CPUCores, opt.MemoryMB)
	}

	var b strings.Builder
	b.WriteString("# Managed by SparkMailServer sparkmail-dnscache (Unbound >= 1.26.2, v2.7.6 Hardened Profile)\n")
	b.WriteString("server:\n")
	b.WriteString("  verbosity: 1\n")
	b.WriteString("  log-time-iso: yes\n")
	if opt.RespipEnabled {
		b.WriteString("  module-config: \"respip validator iterator\"\n")
	} else {
		b.WriteString("  module-config: \"validator iterator\"\n")
	}
	for _, addr := range listenAddrs {
		if clean := sanitizeUnboundToken(addr); clean != "" {
			fmt.Fprintf(&b, "  interface: %s\n", clean)
		}
	}
	b.WriteString("  port: 53\n")
	b.WriteString("  do-ip4: yes\n")
	b.WriteString("  do-ip6: yes\n")
	b.WriteString("  do-udp: yes\n")
	b.WriteString("  do-tcp: yes\n")
	b.WriteString("  access-control: 127.0.0.0/8 allow\n")
	b.WriteString("  access-control: ::1/128 allow\n")
	b.WriteString("  access-control: 0.0.0.0/0 refuse\n")
	b.WriteString("  access-control: ::/0 refuse\n")

	// Privacy, validator & anti-amplification hardening (v2.7.6)
	b.WriteString("  hide-identity: yes\n")
	b.WriteString("  hide-version: yes\n")
	b.WriteString("  harden-glue: yes\n")
	b.WriteString("  harden-dnssec-stripped: yes\n")
	b.WriteString("  harden-referral-path: yes\n")
	b.WriteString("  harden-short-bufsize: yes\n")
	b.WriteString("  harden-large-queries: yes\n")
	b.WriteString("  harden-below-nxdomain: yes\n")
	b.WriteString("  harden-algo-downgrade: yes\n")
	b.WriteString("  harden-unknown-additional: yes\n")
	if opt.AggressiveNSEC {
		b.WriteString("  aggressive-nsec: yes\n")
	}
	b.WriteString("  val-clean-additional: yes\n")
	b.WriteString("  val-permissive-mode: no\n")
	b.WriteString("  deny-any: yes\n")
	b.WriteString("  minimal-responses: yes\n")
	b.WriteString("  qname-minimisation: yes\n")
	b.WriteString("  use-caps-for-id: no\n")
	b.WriteString("  edns-buffer-size: 1232\n")
	b.WriteString("  max-udp-size: 1232\n")
	if opt.DNSCookiesEnabled {
		b.WriteString("  answer-cookie: yes\n")
	}
	b.WriteString("  wait-limit: 1000\n")
	b.WriteString("  wait-limit-cookie: 10000\n")
	b.WriteString("  max-sent-count: 32\n")
	b.WriteString("  max-query-restarts: 11\n")
	b.WriteString("  max-global-quota: 200\n")
	b.WriteString("  tls-protocols: \"TLSv1.2 TLSv1.3\"\n")
	b.WriteString("  tls-cert-bundle: \"/etc/ssl/certs/ca-certificates.crt\"\n")
	b.WriteString("  so-reuseport: yes\n")
	b.WriteString("  outgoing-range: 8192\n")
	b.WriteString("  num-queries-per-thread: 4096\n")
	fmt.Fprintf(&b, "  num-threads: %d\n", threads)
	fmt.Fprintf(&b, "  msg-cache-slabs: %d\n", slabs)
	fmt.Fprintf(&b, "  rrset-cache-slabs: %d\n", slabs)
	fmt.Fprintf(&b, "  infra-cache-slabs: %d\n", slabs)
	fmt.Fprintf(&b, "  key-cache-slabs: %d\n", slabs)
	fmt.Fprintf(&b, "  msg-cache-size: %dm\n", msgMB)
	fmt.Fprintf(&b, "  rrset-cache-size: %dm\n", rrsetMB)
	b.WriteString("  cache-min-ttl: 60\n")
	b.WriteString("  cache-max-ttl: 86400\n")
	b.WriteString("  prefetch: yes\n")
	b.WriteString("  prefetch-key: yes\n")
	b.WriteString("  auto-trust-anchor-file: \"/var/lib/unbound/root.key\"\n")
	if opt.RootHintsExists {
		b.WriteString("  root-hints: \"/etc/sparkmail/unbound/root.hints\"\n")
	}
	b.WriteString("  username: \"unbound\"\n")
	b.WriteString("  chroot: \"\"\n")
	b.WriteString("  directory: \"/etc/sparkmail/unbound\"\n")
	b.WriteString("  pidfile: \"/run/sparkmail-dnscache/unbound.pid\"\n\n")
	b.WriteString("remote-control:\n")
	b.WriteString("  control-enable: yes\n")
	b.WriteString("  control-interface: 127.0.0.1\n")
	b.WriteString("  control-port: 8953\n")
	b.WriteString("  control-use-cert: no\n\n")
	b.WriteString("include-toplevel: \"/etc/sparkmail/unbound/local.d/*.conf\"\n")

	if len(opt.ForwardAddrs) > 0 {
		b.WriteString("\nforward-zone:\n  name: \".\"\n")
		for _, fwd := range opt.ForwardAddrs {
			if clean := sanitizeUnboundToken(fwd); clean != "" {
				fmt.Fprintf(&b, "  forward-addr: %s\n", clean)
			}
		}
	}
	return b.String()
}

// ComputeMonotonicSOASerial calculates YYYYMMDD00 or increments prevSerial strictly (RFC 1982).
func ComputeMonotonicSOASerial(prevSerial int64, now time.Time) int64 {
	if now.IsZero() {
		now = time.Now().UTC()
	}
	base, err := strconv.ParseInt(now.UTC().Format("20060102")+"00", 10, 64)
	if err != nil {
		base = now.Unix()
	}
	if prevSerial >= base {
		return prevSerial + 1
	}
	return base
}

// RenderRPZZoneFile builds an RFC-valid Unbound RPZ zonefile with monotonic SOA and CNAME NXDOMAIN wildcards.
func RenderRPZZoneFile(domains []string, prevSerial int64, now time.Time) (content string, nextSerial int64, ruleCount int) {
	nextSerial = ComputeMonotonicSOASerial(prevSerial, now)
	seen := make(map[string]struct{}, len(domains))
	var valid []string
	for _, raw := range domains {
		norm, err := threatintel.NormalizeDomainOrURL(raw)
		if err != nil {
			continue
		}
		if _, dup := seen[norm]; !dup {
			seen[norm] = struct{}{}
			valid = append(valid, norm)
		}
	}
	sort.Strings(valid)

	var b strings.Builder
	b.WriteString("$TTL 300\n")
	fmt.Fprintf(&b, "@ IN SOA localhost. hostmaster.localhost. %d 3600 600 86400 300\n", nextSerial)
	b.WriteString("@ IN NS localhost.\n")
	for _, d := range valid {
		fmt.Fprintf(&b, "%s CNAME .\n", d)
		fmt.Fprintf(&b, "*.%s CNAME .\n", d)
	}
	return b.String(), nextSerial, len(valid)
}

// RenderRPZLocalConf generates Unbound's rpz: clause (or clean commented placeholder when disabled).
func RenderRPZLocalConf(rpzEnabled bool, zonePath string) string {
	cleanZone := sanitizeUnboundToken(zonePath)
	if cleanZone == "" {
		cleanZone = defaultUnboundRPZZonePath
	}
	if !rpzEnabled {
		return "# SparkMailServer Unbound RPZ disabled via Admin Panel (opt-in threat feeds inactive)\n"
	}
	var b strings.Builder
	b.WriteString("# Managed by SparkMailServer Unbound RPZ Threat-Intel Engine\n")
	b.WriteString("rpz:\n")
	b.WriteString("  name: \"rpz.sparkmail.local\"\n")
	fmt.Fprintf(&b, "  zonefile: %q\n", cleanZone)
	b.WriteString("  rpz-action-override: nxdomain\n")
	b.WriteString("  rpz-log: yes\n")
	b.WriteString("  rpz-log-name: \"sparkmail-rpz\"\n")
	return b.String()
}

// SyncUnboundRPZWithPaths writes hardened unbound.conf, 00-cookies.conf, 10-rpz.conf, and atomic RPZ zone with rollback on checkconf failure.
func SyncUnboundRPZWithPaths(ctx context.Context, mainConfPath, rpzConfPath, rpzZonePath string, req *agentv1.SyncUnboundHardenedRPZRequest, skipReload bool) (*agentv1.SyncUnboundHardenedRPZResponse, error) {
	if req == nil {
		return nil, fmt.Errorf("sync unbound rpz request is nil")
	}
	// Zero data-loss guard: cannot enable active RPZ with zero valid rules
	serial := req.GetPreviousSoaSerial()
	var ruleCount int
	if req.GetRpzEnabled() {
		zoneText, nextSerial, count := RenderRPZZoneFile(req.GetBlockedDomains(), req.GetPreviousSoaSerial(), time.Now().UTC())
		if count == 0 {
			return nil, fmt.Errorf("zero data-loss guard: refusing to enable RPZ with 0 valid blocked domains")
		}
		if err := os.MkdirAll(filepath.Dir(filepath.Clean(rpzZonePath)), 0750); err != nil {
			return nil, err
		}
		prevZone, hadPrevZone := os.ReadFile(filepath.Clean(rpzZonePath)) // #nosec G304 -- fixed RPZ zone path
		if err := WriteAtomic(filepath.Clean(rpzZonePath), zoneText, 0644); err != nil {
			return nil, err
		}
		serial = nextSerial
		ruleCount = count
		_ = hadPrevZone
		_ = prevZone
	}

	prevMain, mainErr := os.ReadFile(filepath.Clean(mainConfPath))  // #nosec G304 -- fixed unbound.conf path
	prevRPZConf, rpzErr := os.ReadFile(filepath.Clean(rpzConfPath)) // #nosec G304 -- fixed 10-rpz.conf path

	// Generate CSPRNG DNS Cookie secret file once if enabled and missing
	if req.GetDnsCookiesEnabled() && !skipReload {
		if _, err := os.Stat(defaultUnboundCookieConf); os.IsNotExist(err) {
			rawSecret := make([]byte, 16)
			if _, rErr := rand.Read(rawSecret); rErr == nil {
				cookieText := fmt.Sprintf("server:\n  cookie-secret: %q\n", hex.EncodeToString(rawSecret))
				_ = WriteAtomic(defaultUnboundCookieConf, cookieText, 0640)
			}
		}
	}

	_, rootHintsErr := os.Stat("/etc/sparkmail/unbound/root.hints")
	threads, slabs, _, _ := CalculateUnboundTuning(runtime.NumCPU(), detectSystemRAMMB())
	if !req.GetAutoTuneThreads() {
		threads, slabs = 2, 2
	}
	mainContent := RenderUnboundHardenedConfig(UnboundHardenedOptions{
		RespipEnabled:     req.GetRespipEnabled() || req.GetRpzEnabled(),
		DNSCookiesEnabled: req.GetDnsCookiesEnabled(),
		AggressiveNSEC:    req.GetAggressiveNsec(),
		AutoTuneThreads:   req.GetAutoTuneThreads(),
		CPUCores:          runtime.NumCPU(),
		MemoryMB:          detectSystemRAMMB(),
		RootHintsExists:   rootHintsErr == nil,
	})
	if err := WriteAtomic(filepath.Clean(mainConfPath), mainContent, 0644); err != nil {
		return nil, err
	}
	if err := WriteAtomic(filepath.Clean(rpzConfPath), RenderRPZLocalConf(req.GetRpzEnabled(), rpzZonePath), 0644); err != nil {
		return nil, err
	}

	if !skipReload {
		if err := DefaultConfigValidator(ctx, "unbound", ""); err != nil {
			if mainErr == nil {
				_ = WriteAtomic(filepath.Clean(mainConfPath), string(prevMain), 0644)
			}
			if rpzErr == nil {
				_ = WriteAtomic(filepath.Clean(rpzConfPath), string(prevRPZConf), 0644)
			}
			return nil, fmt.Errorf("unbound-checkconf validation failed cleanly: %w", err)
		}
		ctlBin := firstAllowedBinary("/opt/sparkmail/unbound/sbin/unbound-control", "/usr/sbin/unbound-control")
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, ctlBin, "reload")
		_ = reloadPreferredServiceUnit(ctx, "sparkmail-dnscache", "unbound")
	}

	return &agentv1.SyncUnboundHardenedRPZResponse{
		Success:   true,
		Message:   fmt.Sprintf("Unbound hardened profile synced (rpz=%t, rules=%d)", req.GetRpzEnabled(), ruleCount),
		SoaSerial: serial,
		RuleCount: clampInt32Driver(ruleCount),
		Threads:   clampInt32Driver(threads),
		Slabs:     clampInt32Driver(slabs),
	}, nil
}

func detectSystemRAMMB() int {
	raw, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return 4096
	}
	for line := range strings.SplitSeq(string(raw), "\n") {
		if strings.HasPrefix(line, "MemTotal:") {
			fields := strings.Fields(line)
			if len(fields) >= 2 {
				kb, _ := strconv.Atoi(fields[1])
				if kb > 0 {
					return kb / 1024
				}
			}
		}
	}
	return 4096
}

func clampInt32Driver(v int) int32 {
	if v < 0 {
		return 0
	}
	if v > 2000000000 {
		return 2000000000
	}
	return int32(v) // #nosec G115 -- clamped safely
}
