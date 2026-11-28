/*
 * server.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"crypto/rand"
	"encoding/json"
	"net/http"
	"sync"

	"mail-hostname/backend/internal/auth"
	"mail-hostname/backend/internal/collab"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/dav"
	"mail-hostname/backend/internal/eas"
	"mail-hostname/backend/internal/gateway"
	"mail-hostname/backend/internal/mail/jmap"
	"mail-hostname/backend/internal/search"
	"mail-hostname/backend/internal/storage/blob"
	"mail-hostname/backend/internal/web/agentclient"
	"mail-hostname/backend/internal/web/store"
)

type Server struct {
	Config             config.ControlPlaneConfig
	DB                 *store.Store
	Repo               *core.Repo
	Auth               *auth.Manager
	Agent              *agentclient.Client
	ProxyResolver      *auth.TrustedProxyResolver
	JMAP               *jmap.Server
	DAV                *dav.Service
	Collab             *collab.Service
	Search             *search.Service
	CAS                *blob.ContentAddressedStore
	EAS                *eas.Bridge
	SSEHub             *jmap.EventHub
	ThreatSvc          *gateway.ThreatService
	IPBlocklistSvc     *gateway.IPBlocklistService
	ipBlocklistOnce    sync.Once
	RateLimiter        *ipRateLimiter
	StaticHandler      http.Handler
	StaticWebHandler   http.Handler
	StaticAdminHandler http.Handler
	digestMu           sync.Mutex
	digestSecret       []byte
	digestLoadedFromDB bool
}

func NewServer(
	cfg config.ControlPlaneConfig,
	db *store.Store,
	agent *agentclient.Client,
	cas *blob.ContentAddressedStore,
) *Server {
	repo := core.NewRepo(db)
	authMgr := auth.NewManager(db, repo)
	jmapSrv := jmap.NewServer(db, "")
	bootSecret := make([]byte, 32)
	_, _ = rand.Read(bootSecret)
	return &Server{
		Config:         cfg,
		DB:             db,
		Repo:           repo,
		Auth:           authMgr,
		Agent:          agent,
		ProxyResolver:  auth.NewTrustedProxyResolver(cfg.TrustedProxies),
		JMAP:           jmapSrv,
		DAV:            dav.NewService(db),
		Collab:         collab.NewService(db),
		Search:         search.NewService(db),
		CAS:            cas,
		EAS:            eas.NewBridge(db),
		SSEHub:         jmapSrv.PushHub,
		ThreatSvc:      gateway.NewThreatService(),
		IPBlocklistSvc: gateway.NewIPBlocklistService(),
		RateLimiter:    newIPRateLimiter(120),
		digestSecret:   bootSecret,
	}
}

func respondJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func respondError(w http.ResponseWriter, status int, msg string) {
	respondJSON(w, status, map[string]string{"error": msg})
}

func decodeJSONBody(w http.ResponseWriter, r *http.Request, dst any, maxBytes int64) error {
	if maxBytes <= 0 {
		maxBytes = 2 * 1024 * 1024
	}
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBytes))
	return dec.Decode(dst)
}
