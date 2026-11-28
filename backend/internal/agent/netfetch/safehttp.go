package netfetch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"syscall"
	"time"
)

const httpsScheme = "https"

// IsPublicIP returns true strictly for globally routable unicast IPs (blocks loopback, RFC 1918, link-local, metadata, multicast).
func IsPublicIP(ip net.IP) bool {
	if ip == nil || ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() ||
		ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return false
	}
	if ip4 := ip.To4(); ip4 != nil {
		// Reject carrier-grade NAT 100.64.0.0/10 and benchmark 198.18.0.0/15
		if ip4[0] == 100 && ip4[1] >= 64 && ip4[1] <= 127 {
			return false
		}
		if ip4[0] == 198 && (ip4[1] == 18 || ip4[1] == 19) {
			return false
		}
	}
	return true
}

// ValidatePublicURL enforces HTTPS, blocks literal private/metadata IPs, and validates resolved DNS addresses.
func ValidatePublicURL(ctx context.Context, rawURL string) (*url.URL, error) {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" || strings.HasPrefix(trimmed, "-") || strings.ContainsAny(trimmed, " \t\r\n\x00") {
		return nil, fmt.Errorf("security violation: invalid URL %q", rawURL)
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Scheme != httpsScheme || parsed.Hostname() == "" {
		return nil, fmt.Errorf("security violation: only HTTPS URLs are permitted (%q)", rawURL)
	}

	host := parsed.Hostname()
	if ip := net.ParseIP(host); ip != nil {
		if !IsPublicIP(ip) {
			return nil, fmt.Errorf("SSRF blocked: non-public target IP %s", host)
		}
		return parsed, nil
	}

	lookupCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	addrs, err := net.DefaultResolver.LookupIPAddr(lookupCtx, host)
	if err != nil {
		return nil, fmt.Errorf("DNS lookup failed for %s: %w", host, err)
	}
	if len(addrs) == 0 {
		return nil, fmt.Errorf("no IP addresses resolved for %s", host)
	}
	for _, addr := range addrs {
		if !IsPublicIP(addr.IP) {
			return nil, fmt.Errorf("SSRF blocked: host %s resolves to non-public IP %s", host, addr.IP.String())
		}
	}
	return parsed, nil
}

// NewSSRFSafeClient builds an HTTP client that verifies every dialed socket IP is globally routable (CWE-918).
func NewSSRFSafeClient(timeout time.Duration) *http.Client {
	return NewSSRFSafeClientWithAllowedHTTP(timeout)
}

// NewSSRFSafeClientWithAllowedHTTP builds an SSRF-safe HTTP client that permits HTTPS URLs
// and strictly enumerated curated HTTP feed URLs while blocking all private/loopback/metadata sockets.
func NewSSRFSafeClientWithAllowedHTTP(timeout time.Duration, allowedHTTPURLs ...string) *http.Client {
	if timeout <= 0 {
		timeout = 15 * time.Second
	}
	allowHTTP := make(map[string]struct{}, len(allowedHTTPURLs))
	for _, raw := range allowedHTTPURLs {
		if trimmed := strings.TrimSpace(raw); trimmed != "" {
			allowHTTP[trimmed] = struct{}{}
		}
	}
	dialer := &net.Dialer{
		Timeout: 10 * time.Second,
		Control: func(_, address string, _ syscall.RawConn) error {
			host, _, err := net.SplitHostPort(address)
			if err != nil {
				return err
			}
			if ip := net.ParseIP(host); !IsPublicIP(ip) {
				return fmt.Errorf("SSRF blocked: non-public socket target %s rejected", host)
			}
			return nil
		},
	}
	return &http.Client{
		Timeout: timeout,
		Transport: &http.Transport{
			DialContext:         dialer.DialContext,
			TLSHandshakeTimeout: 8 * time.Second,
		},
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return errors.New("SSRF blocked: redirect depth exceeded")
			}
			if req.URL.Scheme != httpsScheme {
				if _, ok := allowHTTP[req.URL.String()]; !ok {
					return fmt.Errorf("SSRF blocked: non-HTTPS redirect to %s", req.URL.Redacted())
				}
			}
			if ip := net.ParseIP(req.URL.Hostname()); ip != nil && !IsPublicIP(ip) {
				return fmt.Errorf("SSRF blocked: redirect to non-public IP %s", ip.String())
			}
			return nil
		},
	}
}

// CopyBounded copies up to maxBytes from src to dst and fails loudly if src exceeds maxBytes.
func CopyBounded(dst io.Writer, src io.Reader, maxBytes int64) (int64, error) {
	if maxBytes < 0 {
		return 0, fmt.Errorf("invalid maxBytes limit: %d", maxBytes)
	}
	n, err := io.Copy(dst, io.LimitReader(src, maxBytes+1))
	if err != nil {
		return n, err
	}
	if n > maxBytes {
		return n, fmt.Errorf("stream exceeds maximum permitted size of %d bytes", maxBytes)
	}
	return n, nil
}
