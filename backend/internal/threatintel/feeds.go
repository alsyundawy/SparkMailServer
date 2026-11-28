/*
 * feeds.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package threatintel

import (
	"bufio"
	"errors"
	"fmt"
	"io"
	"net/url"
	"regexp"
	"sort"
	"strings"
	"sync"

	"golang.org/x/net/idna"
)

// FeedFormat selects line parsing rules matching domain-check.sh & RPZ feeds.
type FeedFormat string

const (
	FormatExact    FeedFormat = "exact"
	FormatHosts    FeedFormat = "hosts"
	FormatWildcard FeedFormat = "wildcard"
	FormatRPZ      FeedFormat = "rpz"
)

// FeedSpec describes one verified upstream threat-intelligence blocklist feed.
type FeedSpec struct {
	ID         string     `json:"id"`
	Category   string     `json:"category"`
	Format     FeedFormat `json:"format"`
	URL        string     `json:"url"`
	DefaultRPZ bool       `json:"default_rpz"`
}

// Catalog54 contains the 54 curated threat-intelligence feeds ported from bind-rpz-generator/domain-check.sh v2.1.0.
var Catalog54 = []FeedSpec{
	// TrustPositif & Alsyundawy (9)
	{ID: "ALSYUNDAWY-TRUSTPOSITIF-SUNAT", Category: "trustpositif", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/beta/domains_isp_valid_sunat.txt"},
	{ID: "ALSYUNDAWY-SUNAT-TRUSTPOSITIF", Category: "trustpositif", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/beta/sunat-trustpositif.txt"},
	{ID: "ALSYUNDAWY-GAMBLING", Category: "judol", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/beta/alsyundawy_gambling_v2.txt"},
	{ID: "ALSYUNDAWY-PORN", Category: "adult", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/beta/alsyundawy_porn_v2.txt"},
	{ID: "ALSYUNDAWY-OTHER", Category: "trustpositif", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/beta/alsyundawy_blacklist_other_v2.txt"},
	{ID: "ALSYUNDAWY-BLACKLIST", Category: "trustpositif", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/beta/alsyundawy_blacklist_v2.txt"},
	{ID: "ALSYUNDAWY-BLACKLIST-COMPLETE", Category: "trustpositif", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/beta/alsyundawy_blacklist_complete_v2.txt"},
	{ID: "ALSYUNDAWY-GAMBLING-ID", Category: "judol", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/gambling_indonesia_domainonly.txt"},
	{ID: "ALSYUNDAWY-GAMBLING-CUSTOM", Category: "judol", Format: FormatExact, URL: "http://db.netadmin.my.id/trustpositif/gambling-au.txt"},

	// Hagezi DNS Wildcard Lists (5)
	{ID: "HAGEZI-GAMBLING", Category: "judol", Format: FormatWildcard, URL: "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/gambling-onlydomains.txt"},
	{ID: "HAGEZI-DOH", Category: "doh", Format: FormatWildcard, URL: "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/doh-onlydomains.txt"},
	{ID: "HAGEZI-FAKE", Category: "scam", Format: FormatWildcard, URL: "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/fake-onlydomains.txt", DefaultRPZ: true},
	{ID: "HAGEZI-TIF", Category: "malware", Format: FormatWildcard, URL: "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/tif-onlydomains.txt", DefaultRPZ: true},
	{ID: "HAGEZI-NSFW", Category: "adult", Format: FormatWildcard, URL: "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/nsfw-onlydomains.txt"},

	// StevenBlack (1)
	{ID: "STEVENBLACK-FGP", Category: "scam", Format: FormatHosts, URL: "https://raw.githubusercontent.com/StevenBlack/hosts/master/alternates/fakenews-gambling-porn-only/hosts"},

	// Judi Online / Gambling (7)
	{ID: "JUDOL-BRIGSLABS", Category: "judol", Format: FormatExact, URL: "https://raw.githubusercontent.com/BrigsLabs/judol/refs/heads/main/judol_domains.txt"},
	{ID: "SHADOWWHISPERER-GAMBLING", Category: "judol", Format: FormatExact, URL: "https://raw.githubusercontent.com/ShadowWhisperer/BlockLists/master/RAW/Gambling"},
	{ID: "ARFSHL-GAMBLING", Category: "judol", Format: FormatExact, URL: "https://raw.githubusercontent.com/arfshl/anti-gambling-domains/refs/heads/main/domains.txt"},
	{ID: "SEFINEK-GAMBLING-BLOCKLISTPROJECT", Category: "judol", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/gambling/blocklistproject/hosts.fork.txt"},
	{ID: "SEFINEK-GAMBLING-MAJKIIT", Category: "judol", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/gambling/MajkiIT/gambling-hosts.fork.txt"},
	{ID: "SEFINEK-GAMBLING-1", Category: "judol", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/gambling/sefinek.hosts.txt"},
	{ID: "SEFINEK-GAMBLING-2", Category: "judol", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/gambling/sefinek.hosts2.txt"},

	// Adult / Porn (10)
	{ID: "SHADOWWHISPERER-PORN", Category: "adult", Format: FormatExact, URL: "https://raw.githubusercontent.com/ShadowWhisperer/BlockLists/master/RAW/Adult"},
	{ID: "ADULT-EMILIO", Category: "adult", Format: FormatExact, URL: "https://raw.githubusercontent.com/emiliodallatorre/adult-hosts-list/refs/heads/main/list.txt"},
	{ID: "SEFINEK-PORN-STEVENBLACK", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/StevenBlack/porn.fork.txt"},
	{ID: "SEFINEK-PORN-BLOCKLISTPROJECT", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/blocklistproject/porn.fork.txt"},
	{ID: "SEFINEK-PORN-CHADMAYFIELD", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/chadmayfield/pi-blocklist-porn-all.fork.txt"},
	{ID: "SEFINEK-PORN-OISD", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/oisd/nsfw.fork.txt"},
	{ID: "SEFINEK-PORN-1", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/sefinek.hosts.txt"},
	{ID: "SEFINEK-PORN-2", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/sefinek.hosts2.txt"},
	{ID: "SEFINEK-PORN-SINFONIETTA", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/Sinfonietta/pornography-hosts.fork.txt"},
	{ID: "SEFINEK-PORN-4SKINSKYWALKER", Category: "adult", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/porn/4skinSkywalker/hosts.fork.txt"},

	// Sites (1)
	{ID: "SEFINEK-LGBTQ", Category: "sites", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/sites/lgbtqplus.txt"},

	// Security: Malware, Phishing, Ransomware, Scam, Web Attacks (20)
	{ID: "SEFINEK-RANSOMWARE-BLOCKLISTPROJECT", Category: "ransomware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/ransomware/blocklistproject/ransomware.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-PHISHING", Category: "phishing", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/phishing.txt", DefaultRPZ: true},
	{ID: "SEFINEK-PHISHING-BLOCKLISTPROJECT", Category: "phishing", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/phishing/blocklistproject/phishing.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-PHISHING-DOGINO", Category: "phishing", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/phishing/Dogino/Discord-Phishing-URLs-phishing.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-PHISHING-ARMY", Category: "phishing", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/phishing/phishing.army/blocklist-extended.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-PHISHING-RPILIST", Category: "phishing", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/phishing/RPiList/Phishing-Angriffe.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-ASSOECHAP", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/AssoEchap/stalkerware-indicators.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-SHADOWWHISPERER", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/ShadowWhisperer/malware.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-BLOCKLISTPROJECT", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/blocklistproject/malware.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-DANDELION", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/DandelionSprout-AntiMalwareHosts.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-MALVERTISING", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/disconnectme/simple-malvertising.fork.txt"},
	{ID: "SEFINEK-MALICIOUS-URLHAUS", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/malware-filter/urlhaus-filter-hosts-online.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-QUIDSUP", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/quidsup/notrack-malware.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-NORTON", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/reported-by-norton.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-RPILIST", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/RPiList/Malware.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-HOSTS", Category: "malware", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/sefinek.hosts.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-SPAM404", Category: "scam", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/Spam404/main-blacklist.fork.txt", DefaultRPZ: true},
	{ID: "SEFINEK-MALICIOUS-WEBATTACKS", Category: "web_attacks", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/malicious/web-attacks.txt", DefaultRPZ: true},
	{ID: "SEFINEK-SCAM", Category: "scam", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/scam/blocklistproject/scam.fork.txt", DefaultRPZ: true},
	{ID: "ANTIAD", Category: "malware", Format: FormatExact, URL: "https://raw.githubusercontent.com/privacy-protection-tools/anti-AD/master/anti-ad-domains.txt"},

	// Dead Domains (1)
	{ID: "SEFINEK-DEAD-DOMAINS", Category: "dead_domains", Format: FormatHosts, URL: "https://raw.githubusercontent.com/sefinek/Sefinek-Blocklist-Collection/refs/heads/blocklists/generated/0.0.0.0/dead-domains/jarelllama/dead-domains.fork.txt"},
}

var domainLabelRegexp = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$`)

// NormalizeDomainOrURL sanitizes raw user/URL/blocklist input to canonical ASCII Punycode domain with >=2 labels.
func NormalizeDomainOrURL(raw string) (string, error) {
	s := strings.TrimSpace(raw)
	s = strings.Trim(s, `"'`+"`<>")
	if s == "" {
		return "", errors.New("empty domain input")
	}
	if strings.ContainsAny(s, "\r\n\x00") {
		return "", errors.New("invalid control characters in domain")
	}
	if strings.Contains(s, "://") {
		if u, err := url.Parse(s); err == nil && u.Hostname() != "" {
			s = u.Hostname()
		}
	} else {
		// Strip accidental userinfo/path/port when scheme was omitted (e.g. sub.example.com:8443/login?a=1)
		if idx := strings.IndexAny(s, "/?#"); idx >= 0 {
			s = s[:idx]
		}
		if at := strings.LastIndex(s, "@"); at >= 0 {
			s = s[at+1:]
		}
		if colon := strings.LastIndex(s, ":"); colon >= 0 && !strings.Contains(s, "]") {
			s = s[:colon]
		}
	}

	s = strings.TrimSuffix(strings.ToLower(strings.TrimSpace(s)), ".")
	s = strings.TrimPrefix(s, "*.")
	if s == "" || len(s) > 253 {
		return "", errors.New("domain length out of bounds")
	}
	if s == "localhost" || s == "local" || s == "localhost.localdomain" {
		return "", errors.New("localhost excluded from threat feeds")
	}
	asciiDom, err := idna.Lookup.ToASCII(s)
	if err != nil {
		return "", fmt.Errorf("IDNA conversion failed: %w", err)
	}
	asciiDom = strings.ToLower(strings.TrimSuffix(asciiDom, "."))
	if !domainLabelRegexp.MatchString(asciiDom) {
		return "", fmt.Errorf("invalid domain syntax %q", raw)
	}
	// Protect root/single-label TLDs from being blocked globally (bind-rpz-astro.sh n >= 2 guard)
	if strings.Count(asciiDom, ".") < 1 {
		return "", errors.New("single-label domain rejected")
	}
	return asciiDom, nil
}

// IsHTMLChallengePayload rejects Cloudflare/WAF/HTML error documents masquerading as blocklist downloads.
func IsHTMLChallengePayload(sample string) bool {
	lower := strings.ToLower(sample)
	signatures := []string{
		"<html",
		"<!doctype",
		"cf-mitigated",
		"challenges.cloudflare.com",
		"cf-browser-verification",
		"attention required! | cloudflare",
	}
	for _, sig := range signatures {
		if strings.Contains(lower, sig) {
			return true
		}
	}
	return false
}

// ParseFeedLine extracts a validated canonical domain from one feed line matching exact, hosts, wildcard, or RPZ syntax.
func ParseFeedLine(raw string, format FeedFormat) (string, bool) {
	line := strings.TrimSpace(raw)
	if line == "" {
		return "", false
	}
	if strings.HasPrefix(line, "#") || strings.HasPrefix(line, "!") || strings.HasPrefix(line, ";") || strings.HasPrefix(line, "//") {
		return "", false
	}
	if idx := strings.IndexAny(line, "#;"); idx >= 0 {
		line = strings.TrimSpace(line[:idx])
	}
	if line == "" {
		return "", false
	}
	if IsHTMLChallengePayload(line) {
		return "", false
	}

	var candidate string
	switch format {
	case FormatHosts:
		fields := strings.Fields(line)
		if len(fields) < 2 {
			return "", false
		}
		if fields[0] != "0.0.0.0" && fields[0] != "127.0.0.1" && fields[0] != "::" && fields[0] != "::1" {
			return "", false
		}
		candidate = fields[1]
	case FormatWildcard:
		if strings.HasPrefix(line, "@@") {
			return "", false
		}
		if dollar := strings.IndexByte(line, '$'); dollar >= 0 {
			line = line[:dollar]
		}
		line = strings.TrimPrefix(line, "||")
		line = strings.TrimPrefix(line, "*.")
		line = strings.TrimSuffix(line, "^")
		candidate = line
	case FormatRPZ:
		fields := strings.Fields(line)
		if len(fields) == 0 {
			return "", false
		}
		candidate = strings.TrimPrefix(fields[0], "*.")
	default:
		fields := strings.Fields(line)
		if len(fields) == 0 {
			return "", false
		}
		candidate = fields[0]
	}

	dom, err := NormalizeDomainOrURL(candidate)
	if err != nil {
		return "", false
	}
	return dom, true
}

// ParseFeedReader parses a streaming blocklist feed safely with an upper entry cap and zero-data-loss error detection.
func ParseFeedReader(r io.Reader, format FeedFormat, maxEntries int) ([]string, error) {
	if maxEntries <= 0 {
		maxEntries = 1000000
	}
	sc := bufio.NewScanner(r)
	sc.Buffer(make([]byte, 0, 64*1024), 512*1024)
	seen := make(map[string]struct{}, 1024)
	linesChecked := 0
	for sc.Scan() {
		raw := sc.Text()
		if linesChecked < 30 && IsHTMLChallengePayload(raw) {
			return nil, errors.New("HTML or Cloudflare challenge payload detected; aborting feed parse")
		}
		linesChecked++
		dom, ok := ParseFeedLine(raw, format)
		if !ok {
			continue
		}
		seen[dom] = struct{}{}
		if len(seen) >= maxEntries {
			break
		}
	}
	if err := sc.Err(); err != nil {
		return nil, err
	}
	out := make([]string, 0, len(seen))
	for d := range seen {
		out = append(out, d)
	}
	sort.Strings(out)
	return out, nil
}

// SubtractWhitelistExact filters blocked domains by exact normalized match only (sortir-domain-whitelist.sh v1.5.1 parity).
func SubtractWhitelistExact(blocked []string, whitelist []string) []string {
	allow := make(map[string]struct{}, len(whitelist))
	for _, raw := range whitelist {
		if norm, err := NormalizeDomainOrURL(raw); err == nil {
			allow[norm] = struct{}{}
		}
	}
	if len(allow) == 0 {
		out := append([]string(nil), blocked...)
		sort.Strings(out)
		return out
	}
	out := make([]string, 0, len(blocked))
	seen := make(map[string]struct{}, len(blocked))
	for _, raw := range blocked {
		norm, err := NormalizeDomainOrURL(raw)
		if err != nil {
			continue
		}
		if _, allowed := allow[norm]; allowed {
			continue
		}
		if _, dup := seen[norm]; !dup {
			seen[norm] = struct{}{}
			out = append(out, norm)
		}
	}
	sort.Strings(out)
	return out
}

// HierarchicalParentDomains returns canonical hierarchy a.b.domain.com -> b.domain.com -> domain.com (>=2 labels).
func HierarchicalParentDomains(domain string) []string {
	parts := strings.Split(strings.ToLower(strings.TrimSpace(domain)), ".")
	if len(parts) < 2 {
		return nil
	}
	out := make([]string, 0, len(parts)-1)
	for i := 0; i <= len(parts)-2; i++ {
		out = append(out, strings.Join(parts[i:], "."))
	}
	return out
}

// Scanner holds normalized threat-intel domain sets and exact-match allowlists for microsecond hierarchical queries.
type Scanner struct {
	mu        sync.RWMutex
	feeds     map[string]map[string]struct{}
	whitelist map[string]struct{}
}

// NewScanner initializes a concurrency-safe ThreatIntel domain scanner.
func NewScanner() *Scanner {
	return &Scanner{
		feeds:     make(map[string]map[string]struct{}),
		whitelist: make(map[string]struct{}),
	}
}

// ReplaceFeed swaps an individual feed atomically only when incoming domain count > 0 (zero data-loss invariant).
func (s *Scanner) ReplaceFeed(feedID string, domains []string) error {
	if len(domains) == 0 {
		return fmt.Errorf("zero data-loss guard: refusing empty replacement for feed %q", feedID)
	}
	next := make(map[string]struct{}, len(domains))
	for _, raw := range domains {
		if dom, err := NormalizeDomainOrURL(raw); err == nil {
			next[dom] = struct{}{}
		}
	}
	if len(next) == 0 {
		return fmt.Errorf("zero data-loss guard: zero valid domains parsed for feed %q", feedID)
	}
	s.mu.Lock()
	s.feeds[feedID] = next
	s.mu.Unlock()
	return nil
}

// SetWhitelist replaces exact-match exempt domains cleanly.
func (s *Scanner) SetWhitelist(whitelist []string) {
	allow := make(map[string]struct{}, len(whitelist))
	for _, raw := range whitelist {
		if dom, err := NormalizeDomainOrURL(raw); err == nil {
			allow[dom] = struct{}{}
		}
	}
	s.mu.Lock()
	s.whitelist = allow
	s.mu.Unlock()
}

// Match checks an input domain or URL across all loaded feeds using exact + hierarchical subdomain matching.
func (s *Scanner) Match(rawInput string) (matched bool, normalizedDomain string, matchedFeeds []string, err error) {
	dom, err := NormalizeDomainOrURL(rawInput)
	if err != nil {
		return false, "", nil, err
	}
	candidates := HierarchicalParentDomains(dom)

	s.mu.RLock()
	defer s.mu.RUnlock()

	// Exact-match whitelist check protects specifically exempted partner/subdomains cleanly.
	if _, exactWhitelisted := s.whitelist[dom]; exactWhitelisted {
		return false, dom, nil, nil
	}
	for feedID, set := range s.feeds {
		for _, cand := range candidates {
			if _, ok := set[cand]; ok {
				matchedFeeds = append(matchedFeeds, feedID)
				break
			}
		}
	}
	sort.Strings(matchedFeeds)
	return len(matchedFeeds) > 0, dom, matchedFeeds, nil
}

// TotalUniqueDomains returns unique domain count across active feeds after exact-match whitelist subtraction.
func (s *Scanner) TotalUniqueDomains() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	uniq := make(map[string]struct{}, 1024)
	for _, set := range s.feeds {
		for d := range set {
			if _, allowed := s.whitelist[d]; !allowed {
				uniq[d] = struct{}{}
			}
		}
	}
	return len(uniq)
}

// ExportMergedRPZDomains returns deduplicated sorted domains after whitelist subtraction.
func (s *Scanner) ExportMergedRPZDomains(activeFeedIDs []string) []string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	filterSet := make(map[string]struct{}, len(activeFeedIDs))
	for _, id := range activeFeedIDs {
		filterSet[strings.TrimSpace(id)] = struct{}{}
	}
	uniq := make(map[string]struct{}, 2048)
	for feedID, set := range s.feeds {
		if len(filterSet) > 0 {
			if _, ok := filterSet[feedID]; !ok {
				continue
			}
		}
		for d := range set {
			if _, allowed := s.whitelist[d]; !allowed {
				uniq[d] = struct{}{}
			}
		}
	}
	out := make([]string, 0, len(uniq))
	for d := range uniq {
		out = append(out, d)
	}
	sort.Strings(out)
	return out
}
