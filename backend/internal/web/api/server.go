/*
 * server.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"encoding/json"
	"net/http"

	"github.com/alsyundawy/SparkMailServer/backend/internal/auth"
	"github.com/alsyundawy/SparkMailServer/backend/internal/collab"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
	"github.com/alsyundawy/SparkMailServer/backend/internal/core"
	"github.com/alsyundawy/SparkMailServer/backend/internal/dav"
	"github.com/alsyundawy/SparkMailServer/backend/internal/eas"
	"github.com/alsyundawy/SparkMailServer/backend/internal/gateway"
	"github.com/alsyundawy/SparkMailServer/backend/internal/mail/jmap"
	"github.com/alsyundawy/SparkMailServer/backend/internal/search"
	"github.com/alsyundawy/SparkMailServer/backend/internal/storage/blob"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/agentclient"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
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
	RateLimiter        *ipRateLimiter
	StaticHandler      http.Handler
	StaticWebHandler   http.Handler
	StaticAdminHandler http.Handler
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
	return &Server{
		Config:        cfg,
		DB:            db,
		Repo:          repo,
		Auth:          authMgr,
		Agent:         agent,
		ProxyResolver: auth.NewTrustedProxyResolver(cfg.TrustedProxies),
		JMAP:          jmapSrv,
		DAV:           dav.NewService(db),
		Collab:        collab.NewService(db),
		Search:        search.NewService(db),
		CAS:           cas,
		EAS:           eas.NewBridge(db),
		SSEHub:        jmapSrv.PushHub,
		ThreatSvc:     gateway.NewThreatService(),
		RateLimiter:   newIPRateLimiter(120),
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
