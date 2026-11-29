/*
 * middleware.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/core"
)

type ctxKey string

const (
	ctxActorKey    ctxKey = "sms_actor"
	ctxSessionKey  ctxKey = "sms_session"
	ctxIPKey       ctxKey = "sms_client_ip"
	maxRateBuckets        = 4096
)

type ipRateBucket struct {
	count int
	reset time.Time
}

type ipRateLimiter struct {
	mu      sync.Mutex
	maxReq  int
	buckets map[string]*ipRateBucket
}

func newIPRateLimiter(maxPerMin int) *ipRateLimiter {
	if maxPerMin <= 0 {
		maxPerMin = 120
	}
	return &ipRateLimiter{maxReq: maxPerMin, buckets: make(map[string]*ipRateBucket)}
}

func (l *ipRateLimiter) allow(ip string) bool {
	now := time.Now().UTC()
	l.mu.Lock()
	defer l.mu.Unlock()
	if len(l.buckets) >= maxRateBuckets {
		for k, v := range l.buckets {
			if now.After(v.reset) {
				delete(l.buckets, k)
			}
		}
		if len(l.buckets) >= maxRateBuckets {
			l.buckets = make(map[string]*ipRateBucket)
		}
	}
	b, ok := l.buckets[ip]
	if !ok || now.After(b.reset) {
		l.buckets[ip] = &ipRateBucket{count: 1, reset: now.Add(time.Minute)}
		return true
	}
	if b.count >= l.maxReq {
		return false
	}
	b.count++
	return true
}

func actorFromCtx(ctx context.Context) (*core.ActorIdentity, bool) {
	a, ok := ctx.Value(ctxActorKey).(*core.ActorIdentity)
	return a, ok && a != nil
}

func sessionFromCtx(ctx context.Context) *auth.Session {
	s, ok := ctx.Value(ctxSessionKey).(*auth.Session)
	if !ok {
		return nil
	}
	return s
}

func clientIPFromCtx(ctx context.Context) string {
	ip, _ := ctx.Value(ctxIPKey).(string)
	return ip
}

func (s *Server) SecurityHeadersMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clientIP := s.ProxyResolver.ClientIP(r)
		ctx := context.WithValue(r.Context(), ctxIPKey, clientIP)

		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ws: wss:")

		if !s.RateLimiter.allow(clientIP) {
			respondError(w, http.StatusTooManyRequests, "rate limit exceeded")
			return
		}
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func extractSessionToken(r *http.Request) string {
	authz := strings.TrimSpace(r.Header.Get("Authorization"))
	if len(authz) > 7 && strings.EqualFold(authz[:7], "Bearer ") {
		return strings.TrimSpace(authz[7:])
	}
	if c, err := r.Cookie("sms_session"); err == nil && strings.TrimSpace(c.Value) != "" {
		return strings.TrimSpace(c.Value)
	}
	return ""
}

func (s *Server) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tok := extractSessionToken(r)
		if tok == "" {
			respondError(w, http.StatusUnauthorized, "authentication required")
			return
		}
		sess, actor, err := s.Auth.ValidateSession(r.Context(), tok)
		if err != nil {
			respondError(w, http.StatusUnauthorized, "invalid or expired session")
			return
		}
		// Enforce Fetch Metadata + explicit X-Requested-With / X-CSRF-Token when authenticating via browser cookies on mutations
		if r.Method != http.MethodGet && r.Method != http.MethodHead && r.Header.Get("Authorization") == "" {
			if strings.EqualFold(strings.TrimSpace(r.Header.Get("Sec-Fetch-Site")), "cross-site") {
				respondError(w, http.StatusForbidden, "cross-site mutation blocked by Fetch Metadata")
				return
			}
			if r.Header.Get("X-Requested-With") == "" && r.Header.Get("X-CSRF-Token") == "" {
				respondError(w, http.StatusForbidden, "missing CSRF verification header")
				return
			}
		}
		ctx := context.WithValue(r.Context(), ctxActorKey, actor)
		ctx = context.WithValue(ctx, ctxSessionKey, sess)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

func RequireRoles(allowed ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			actor, ok := actorFromCtx(r.Context())
			if !ok {
				respondError(w, http.StatusUnauthorized, "authentication required")
				return
			}
			if !slices.Contains(allowed, actor.Role) {
				respondError(w, http.StatusForbidden, "insufficient role privilege")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}

func extractHostname(hostPort string) string {
	hostPort = strings.TrimSpace(hostPort)
	if h, _, err := net.SplitHostPort(hostPort); err == nil {
		return strings.Trim(h, "[]")
	}
	return strings.Trim(hostPort, "[]")
}

func normalizeHostPort(hostPort, scheme string) string {
	trimmed := strings.ToLower(strings.TrimSpace(hostPort))
	if h, p, err := net.SplitHostPort(trimmed); err == nil {
		if (scheme == "https" && p == "443") || (scheme == "http" && p == "80") {
			return strings.Trim(h, "[]")
		}
		return strings.Trim(h, "[]") + ":" + p
	}
	return strings.Trim(trimmed, "[]")
}

// ValidateWSOrigin enforces strict same-host origin verification for WebSockets preventing CSWSH (SMS-AUD-08 / CWE-346).
func ValidateWSOrigin(r *http.Request) bool {
	origin := strings.TrimSpace(r.Header.Get("Origin"))
	if origin == "" {
		return false
	}
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" {
		return false
	}
	scheme := strings.ToLower(parsed.Scheme)
	reqScheme := "http"
	if r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") {
		reqScheme = "https"
	}
	return normalizeHostPort(parsed.Host, scheme) == normalizeHostPort(r.Host, reqScheme)
}

// IsAllowedCORSOrigin restricts credentialed CORS responses strictly to loopback dev origins or same-hostname HTTPS endpoints (CWE-942).
func IsAllowedCORSOrigin(r *http.Request, origin string) bool {
	trimmed := strings.TrimSpace(origin)
	if trimmed == "" {
		return false
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" {
		return false
	}
	hostname := strings.ToLower(parsed.Hostname())
	if (parsed.Scheme == "http" || parsed.Scheme == "https") &&
		(hostname == "localhost" || hostname == "127.0.0.1" || hostname == "::1") {
		return true
	}
	if parsed.Scheme != "https" {
		return false
	}
	reqHost := strings.ToLower(extractHostname(r.Host))
	return reqHost != "" && strings.EqualFold(hostname, reqHost)
}
