/*
 * routes.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/cors"
	"mail-hostname/backend/internal/core"
)

func (s *Server) Handler() http.Handler {
	return s.buildRouter("all", s.StaticHandler)
}

// WebHandler serves strictly Webmail, JMAP, ActiveSync & DAV routes (ports 80/443), blocking Admin endpoints.
func (s *Server) WebHandler() http.Handler {
	st := s.StaticWebHandler
	if st == nil {
		st = s.StaticHandler
	}
	return s.buildRouter("webmail", st)
}

// AdminHandler serves strictly Admin Control Plane routes (port 19443), blocking end-user webmail data routes.
func (s *Server) AdminHandler() http.Handler {
	st := s.StaticAdminHandler
	if st == nil {
		st = s.StaticHandler
	}
	return s.buildRouter("admin", st)
}

func denyWorkspacePlane(msg string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		respondError(w, http.StatusForbidden, msg)
	}
}

func (s *Server) registerUserWebmailRoutes(authed chi.Router) {
	// JMAP RFC 8620/8621 + SSE
	authed.Get("/.well-known/jmap", func(w http.ResponseWriter, r *http.Request) {
		a, _ := actorFromCtx(r.Context())
		s.JMAP.HandleSession(a.AccountID, a.Email).ServeHTTP(w, r)
	})
	authed.Post("/jmap", func(w http.ResponseWriter, r *http.Request) {
		a, _ := actorFromCtx(r.Context())
		s.JMAP.HandleAPI(a.AccountID, a.Email).ServeHTTP(w, r)
	})
	authed.Get("/jmap/events", func(w http.ResponseWriter, r *http.Request) {
		a, _ := actorFromCtx(r.Context())
		s.JMAP.HandleEventSource(a.AccountID).ServeHTTP(w, r)
	})

	// Exchange ActiveSync bridge
	authed.HandleFunc("/Microsoft-Server-ActiveSync", s.EAS.ServeActiveSync(func(r *http.Request) (string, bool) {
		a, ok := actorFromCtx(r.Context())
		if !ok {
			return "", false
		}
		return a.AccountID, true
	}))

	// End-User Webmail, Collab & Groupware Routes
	authed.Get("/api/v1/mail/folders", s.handleMailFolders)
	authed.Post("/api/v1/mail/folders", s.handleCreateMailFolder)
	authed.Get("/api/v1/mail/threads", s.handleMailThreads)
	authed.Get("/api/v1/mail/messages", s.handleMailMessages)
	authed.Patch("/api/v1/mail/messages/{id}", s.handleMailMessageMutate)
	authed.Delete("/api/v1/mail/messages/{id}", s.handleMailMessageMutate)
	authed.Get("/api/v1/mail/quarantine", s.handleOwnQuarantine)
	authed.Post("/api/v1/mail/quarantine/release", s.handleOwnQuarantine)
	authed.Get("/api/v1/mail/search", s.handleMailSearch)
	authed.Post("/api/v1/mail/send", s.handleMailSend)
	authed.Get("/api/v1/mail/client-config", s.handleGetClientConfig)
	authed.Put("/api/v1/mail/client-config", s.handleSaveClientConfig)
	authed.Get("/api/v1/mail/sieve", s.handleGetVisualSieve)
	authed.Put("/api/v1/mail/sieve", s.handleVisualSieve)
	authed.Get("/api/v1/mail/autoresponder", s.handleOwnAutoresponder)
	authed.Put("/api/v1/mail/autoresponder", s.handleOwnAutoresponder)
	authed.Post("/api/v1/mail/identities", s.handleOwnIdentities)
	authed.Delete("/api/v1/mail/identities/{id}", s.handleOwnIdentities)
	authed.Get("/api/v1/mail/mobileconfig", s.handleMobileConfigDownload)

	authed.Get("/api/v1/collab/shared-inboxes", s.handleSharedInboxes)
	authed.Post("/api/v1/collab/shared-inboxes", s.handleSharedInboxes)
	authed.Get("/api/v1/collab/threads/{threadID}/comments", s.handleThreadComments)
	authed.Post("/api/v1/collab/threads/{threadID}/comments", s.handleThreadComments)

	authed.Get("/api/v1/dav/events", s.handleCalendarEvents)
	authed.Post("/api/v1/dav/events", s.handleCalendarEvents)
	authed.Delete("/api/v1/dav/events/{id}", s.handleCalendarEvents)
	authed.Get("/api/v1/dav/contacts", s.handleContactsAndGAL)
	authed.Post("/api/v1/dav/contacts", s.handleContactsAndGAL)
	authed.Put("/api/v1/dav/contacts/{id}", s.handleContactsAndGAL)
	authed.Delete("/api/v1/dav/contacts/{id}", s.handleContactsAndGAL)
	authed.Get("/api/v1/dav/tasks", s.handleTasksAndNotes)
	authed.Post("/api/v1/dav/tasks", s.handleTasksAndNotes)
	authed.Patch("/api/v1/dav/tasks/{id}", s.handleTasksAndNotes)
	authed.Delete("/api/v1/dav/tasks/{id}", s.handleTasksAndNotes)
	authed.Get("/api/v1/dav/briefcase", s.handleBriefcase)
	authed.Post("/api/v1/dav/briefcase", s.handleBriefcase)
	authed.Get("/api/v1/dav/briefcase/{id}", s.handleBriefcaseItem)
	authed.Delete("/api/v1/dav/briefcase/{id}", s.handleBriefcaseItem)
	authed.Post("/api/v1/dav/briefcase/{id}/share", s.handleBriefcaseItem)

	authed.Get("/ws/presence", s.handlePresenceWebSocket)
}

func (s *Server) registerAdminControlRoutes(authed chi.Router) {
	// Admin / Delegated / Auditor Control Plane Routes
	authed.Group(func(admin chi.Router) {
		admin.Use(RequireRoles(core.RoleGlobalAdmin, core.RoleDomainAdmin, core.RoleHelpdesk, core.RoleAuditor))

		admin.Get("/api/v1/overview", s.handleOverview)
		admin.Get("/api/v1/security/posture", s.handleSecurityPosture)
		admin.Get("/api/v1/admin/services", s.handleAdminServices)
		admin.Get("/api/v1/admin/mail-domains", s.handleListDomains)
		admin.Get("/api/v1/admin/accounts", s.handleListAccounts)
		admin.Get("/api/v1/admin/accounts/{id}", s.handleAccountDetail)
		admin.Get("/api/v1/admin/accounts/{id}/xray", s.handleAccountXRay)
		admin.Get("/api/v1/admin/aliases", s.handleAliasesCRUD)
		admin.Get("/api/v1/admin/aliases/{id}", s.handleAliasesCRUD)
		admin.Get("/api/v1/admin/cos", s.handleCOSCRUD)
		admin.Get("/api/v1/admin/cos/{id}", s.handleCOSCRUD)
		admin.Get("/api/v1/admin/distribution-lists", s.handleDistributionLists)
		admin.Get("/api/v1/admin/distribution-lists/{id}", s.handleDistributionLists)
		admin.Get("/api/v1/admin/gateway/rules", s.handleGatewayRules)
		admin.Get("/api/v1/admin/gateway/policyd", s.handleGatewayPolicyd)
		admin.Get("/api/v1/admin/gateway/amavis", s.handleGatewayAmavis)
		admin.Get("/api/v1/admin/quarantine", s.handleQuarantine)
		admin.Get("/api/v1/admin/tracking", s.handleTrackingCenter)
		admin.Get("/api/v1/admin/audit-logs", s.handleAuditLogs)
		admin.Get("/api/v1/admin/audit-logs/verify", s.handleAuditLogs)
		admin.Get("/api/v1/admin/ediscovery", s.handleEDiscovery)
		admin.Get("/api/v1/admin/dmarc-reports", s.handleDMARCReports)
		admin.Get("/api/v1/admin/tlsrpt-reports", s.handleTLSRPTReports)
		admin.Get("/api/v1/security/rbl", s.handleGetRBLStatus)
		admin.Get("/api/v1/security/postscreen", s.handlePostscreenAccess)
		admin.Get("/api/v1/security/rpz", s.handleRPZThreatIntel)
		admin.Get("/api/v1/security/geo-acl", s.handleGeoACLRules)
		admin.Get("/api/v1/security/crowdsec", s.handleCrowdSecControl)
		admin.Get("/api/v1/admin/mail-domains/{id}/deliverability", s.handleDomainDeliverability)
		admin.Get("/api/v1/admin/accounts/{id}/folders", s.handleAccountFoldersAndPrune)
		admin.Get("/api/v1/admin/accounts/{id}/autoresponder", s.handleAccountLimitsAndAutoresponder)
		admin.Get("/api/v1/admin/distribution-lists/{id}/members", s.handleManageDLMembers)
		admin.Get("/api/v1/admin/imap-sync", s.handleIMAPSyncJobs)
		admin.Get("/api/v1/admin/gateway/antispam-analytics", s.handleAntispamAnalytics)
		admin.Get("/api/v1/admin/gateway/security-prefs", s.handleGatewaySecurityPrefs)
		admin.Get("/api/v1/admin/tracking/trace", s.handleTrackingHopTrace)
		admin.Get("/api/v1/admin/suppression-list", s.handleSuppressionList)
		admin.Get("/api/v1/admin/ip-pools", s.handleIPPools)
		admin.Get("/api/v1/admin/queue", s.handleQueueAdmin)
		admin.Get("/api/v1/admin/queue/inspect", s.handleQueueInspect)
		admin.Get("/api/v1/admin/mta/settings", s.handleMTAGlobalSettings)
		admin.Get("/api/v1/admin/telemetry/charts", s.handleTelemetryCharts)
		admin.Get("/api/v1/admin/delegated-admins", s.handleDelegatedAdmins)
		admin.Get("/api/v1/admin/mobile-devices", s.handleMobileDevices)
		admin.Get("/api/v1/admin/transport-maps", s.handleTransportMaps)
		admin.Get("/api/v1/security/firewall", s.handleFirewallMatrix)
		admin.Get("/api/v1/security/firewall/blocklists", s.handleFirewallThreatBlocklists)
		admin.Get("/api/v1/admin/noc/sla", s.handleGetNOCSLA)
		admin.Get("/api/v1/admin/noc/probes", s.handleGetNOCProbes)
		admin.Get("/api/v1/admin/noc/incidents", s.handleNOCIncidents)
		admin.Get("/api/v1/admin/mail-domains/{id}/dns-export", s.handleDomainDNSExport)
		admin.Get("/api/v1/admin/dns/zones", s.handleMailDNSZones)
		admin.Get("/api/v1/admin/backups/migration/bundles", s.handleMigrationList)
		admin.Get("/api/v1/admin/backups/destinations", s.handleBackupDestinations)
		admin.Get("/api/v1/admin/backups/jobs", s.handleBackupSchedules)
	})

	// Privileged Mutation Routes (Global/Domain Admins only)
	authed.Group(func(mut chi.Router) {
		mut.Use(RequireRoles(core.RoleGlobalAdmin, core.RoleDomainAdmin))

		mut.Post("/api/v1/admin/services/{unit}", s.handleAdminServices)
		mut.Post("/api/v1/admin/mail-domains", s.handleCreateDomain)
		mut.Put("/api/v1/admin/mail-domains/{id}/settings", s.handleUpdateDomainRoutingAndDisclaimer)
		mut.Put("/api/v1/admin/mail-domains/{id}/bimi", s.handleDomainBIMI)
		mut.Post("/api/v1/admin/mail-domains/{id}/dkim/rollover", s.handleDomainDKIMRollover)
		mut.Delete("/api/v1/admin/mail-domains/{id}", s.handleDeleteDomain)
		mut.Post("/api/v1/admin/mailboxes", s.handleCreateMailbox)
		mut.Put("/api/v1/admin/accounts/{id}", s.handleAccountUpdate)
		mut.Patch("/api/v1/admin/accounts/{id}", s.handleAccountUpdate)
		mut.Delete("/api/v1/admin/accounts/{id}", s.handleAccountDelete)
		mut.Post("/api/v1/admin/accounts/import-csv", s.handleBulkImportAccountsCSV)
		mut.Post("/api/v1/admin/accounts/{id}/folders", s.handleAccountFoldersAndPrune)
		mut.Put("/api/v1/admin/accounts/{id}/limits", s.handleAccountLimitsAndAutoresponder)
		mut.Put("/api/v1/admin/accounts/{id}/autoresponder", s.handleAccountLimitsAndAutoresponder)
		mut.Post("/api/v1/admin/aliases", s.handleAliasesCRUD)
		mut.Put("/api/v1/admin/aliases/{id}", s.handleAliasesCRUD)
		mut.Patch("/api/v1/admin/aliases/{id}", s.handleAliasesCRUD)
		mut.Delete("/api/v1/admin/aliases/{id}", s.handleAliasesCRUD)
		mut.Post("/api/v1/admin/aliases/import-csv", s.handleAliasesImportCSV)
		mut.Post("/api/v1/admin/cos", s.handleCOSCRUD)
		mut.Put("/api/v1/admin/cos/{id}", s.handleCOSCRUD)
		mut.Patch("/api/v1/admin/cos/{id}", s.handleCOSCRUD)
		mut.Delete("/api/v1/admin/cos/{id}", s.handleCOSCRUD)
		mut.Post("/api/v1/admin/distribution-lists", s.handleDistributionLists)
		mut.Put("/api/v1/admin/distribution-lists/{id}", s.handleDistributionLists)
		mut.Delete("/api/v1/admin/distribution-lists/{id}", s.handleDistributionLists)
		mut.Patch("/api/v1/admin/distribution-lists/{id}", s.handleManageDLMembers)
		mut.Post("/api/v1/admin/distribution-lists/{id}/members", s.handleManageDLMembers)
		mut.Delete("/api/v1/admin/distribution-lists/{id}/members/{memberId}", s.handleManageDLMembers)
		mut.Post("/api/v1/admin/distribution-lists/{id}/import-csv", s.handleManageDLMembers)
		mut.Post("/api/v1/admin/gateway/rules", s.handleGatewayRules)
		mut.Put("/api/v1/admin/gateway/rules/{id}", s.handleGatewayRuleByID)
		mut.Patch("/api/v1/admin/gateway/rules/{id}", s.handleGatewayRuleByID)
		mut.Delete("/api/v1/admin/gateway/rules/{id}", s.handleGatewayRuleByID)
		mut.Post("/api/v1/admin/gateway/rules/simulate", s.handleGatewaySimulate)
		mut.Put("/api/v1/admin/gateway/policyd", s.handleGatewayPolicyd)
		mut.Post("/api/v1/admin/gateway/policyd/simulate", s.handlePolicydSimulate)
		mut.Put("/api/v1/admin/gateway/amavis", s.handleGatewayAmavis)
		mut.Post("/api/v1/admin/gateway/antispam-analytics", s.handleAntispamAnalytics)
		mut.Put("/api/v1/admin/gateway/security-prefs", s.handleGatewaySecurityPrefs)
		mut.Post("/api/v1/admin/quarantine", s.handleQuarantine)
		mut.Post("/api/v1/admin/quarantine/digest", s.handleQuarantineDigest)
		mut.Post("/api/v1/admin/impersonate", s.handleImpersonate)
		mut.Post("/api/v1/admin/dmarc-reports", s.handleDMARCReports)
		mut.Post("/api/v1/admin/tlsrpt-reports", s.handleTLSRPTReports)
		mut.Post("/api/v1/security/rbl/check", s.handleRunRBLCheck)
		mut.Post("/api/v1/security/threat-check", s.handleThreatIntelDomainCheck)
		mut.Post("/api/v1/admin/imap-sync", s.handleIMAPSyncJobs)
		mut.Delete("/api/v1/admin/imap-sync", s.handleIMAPSyncJobs)
		mut.Post("/api/v1/admin/suppression-list", s.handleSuppressionList)
		mut.Delete("/api/v1/admin/suppression-list", s.handleSuppressionList)
		mut.Post("/api/v1/admin/ip-pools", s.handleIPPools)
		mut.Delete("/api/v1/admin/ip-pools", s.handleIPPools)
		mut.Post("/api/v1/admin/queue", s.handleQueueAdmin)
		mut.Post("/api/v1/admin/queue/bulk", s.handleQueueAdmin)
		mut.Post("/api/v1/admin/queue/repair", s.handleQueueRepair)
		mut.Put("/api/v1/admin/mta/settings", s.handleMTAGlobalSettings)
		mut.Post("/api/v1/admin/mta/settings", s.handleMTAGlobalSettings)
		mut.Post("/api/v1/admin/mobile-devices", s.handleMobileDevices)
		mut.Delete("/api/v1/admin/mobile-devices/{id}", s.handleMobileDevices)
		mut.Post("/api/v1/admin/transport-maps", s.handleTransportMaps)
		mut.Put("/api/v1/admin/transport-maps/{id}", s.handleTransportMaps)
		mut.Delete("/api/v1/admin/transport-maps/{id}", s.handleTransportMaps)
		mut.Post("/api/v1/admin/transport-maps/sync", s.handleTransportMaps)
		mut.Put("/api/v1/admin/mail-domains/{id}/policy", s.handleUpdateDomainPolicy)
		mut.Post("/api/v1/admin/mail-domains/{id}/auto-dns", s.handleAutoProvisionDomainDNS)
		mut.Post("/api/v1/admin/mail-domains/{id}/ssl", s.handleIssueDomainMailSSL)
		mut.Post("/api/v1/admin/dns/zones/sync-all", s.handleSyncAllMailDNSZones)
		mut.Post("/api/v1/admin/dns/zones", s.handleMailDNSZones)
		mut.Delete("/api/v1/admin/dns/zones/{id}", s.handleMailDNSZones)
		mut.Post("/api/v1/admin/dns/zones/{id}/records", s.handleMailDNSRecordMutate)
		mut.Delete("/api/v1/admin/dns/zones/{id}/records/{recID}", s.handleMailDNSRecordMutate)
		mut.Post("/api/v1/admin/dns/zones/{id}/sync", s.handleMailDNSSyncZone)
		mut.Get("/api/v1/admin/accounts/{id}/mailbox", s.handleAdminViewMailbox)
		mut.Get("/api/v1/admin/accounts/{id}/mailbox/{msgID}/eml", s.handleAdminViewMessageEML)
		mut.Post("/api/v1/admin/accounts/{id}/view-mail-token", s.handleCreateViewMailToken)
		mut.Post("/api/v1/admin/tools/network", s.handleNetworkDiagnosticTool)
		mut.Post("/api/v1/admin/noc/probe-now", s.handleNOCProbeNow)
		mut.Post("/api/v1/admin/noc/incidents", s.handleNOCIncidents)
		mut.Patch("/api/v1/admin/noc/incidents/{id}", s.handleNOCIncidentUpdate)
	})

	// Host Superadmin Config Editor & OS-Level Controls
	authed.Group(func(root chi.Router) {
		root.Use(RequireRoles(core.RoleGlobalAdmin))
		root.Get("/api/v1/terminal/ws", s.handleWebTerminalWS)
		root.Get("/api/v1/admin/config", s.handleServiceConfigEditor)
		root.Put("/api/v1/admin/config", s.handleServiceConfigEditor)
		root.Get("/api/v1/admin/config/backups", s.handleConfigBackups)
		root.Post("/api/v1/admin/config/rollback", s.handleConfigRollback)
		root.Put("/api/v1/admin/branding", s.handleBranding)
		root.Put("/api/v1/admin/delegated-admins/{id}", s.handleDelegatedAdmins)
		root.Patch("/api/v1/admin/delegated-admins/{id}", s.handleDelegatedAdmins)
		root.Get("/api/v1/admin/sso", s.handleSSOConfig)
		root.Put("/api/v1/admin/sso", s.handleSSOConfig)
		root.Post("/api/v1/admin/sso/test", s.handleSSOConfig)
		root.Get("/api/v1/admin/hsm/policy", s.handleHSMStorage)
		root.Put("/api/v1/admin/hsm/policy", s.handleHSMStorage)
		root.Post("/api/v1/admin/hsm/migrate", s.handleHSMStorage)
		root.Post("/api/v1/security/postscreen", s.handlePostscreenAccess)
		root.Delete("/api/v1/security/postscreen", s.handlePostscreenAccess)
		root.Put("/api/v1/security/rpz", s.handleRPZThreatIntel)
		root.Post("/api/v1/security/rpz", s.handleRPZThreatIntel)
		root.Post("/api/v1/security/geo-acl", s.handleGeoACLRules)
		root.Delete("/api/v1/security/geo-acl", s.handleGeoACLRules)
		root.Post("/api/v1/security/crowdsec", s.handleCrowdSecControl)
		root.Delete("/api/v1/security/crowdsec", s.handleCrowdSecControl)
		root.Post("/api/v1/security/firewall/rehydrate", s.handleFirewallMatrix)
		root.Put("/api/v1/security/firewall/blocklists", s.handleFirewallThreatBlocklists)
		root.Post("/api/v1/security/firewall/blocklists/sync", s.handleFirewallThreatBlocklists)
		root.Put("/api/v1/security/waf", s.handleFirewallMatrix)
		root.Post("/api/v1/admin/backups/ops", s.handleBackupOps)
		root.Get("/api/v1/admin/backups/snapshots", s.handleBackupsManage)
		root.Get("/api/v1/admin/backups/policy", s.handleBackupsManage)
		root.Put("/api/v1/admin/backups/policy", s.handleBackupsManage)
		root.Put("/api/v1/admin/noc/sla/targets/{id}", s.handleUpdateSLATarget)
		root.Post("/api/v1/admin/backups/migration/export", s.handleMigrationExport)
		root.Get("/api/v1/admin/backups/migration/bundles/{id}/download", s.handleMigrationDownload)
		root.Delete("/api/v1/admin/backups/migration/bundles/{id}", s.handleMigrationDelete)
		root.Post("/api/v1/admin/backups/migration/inspect", s.handleMigrationInspect)
		root.Post("/api/v1/admin/backups/migration/restore", s.handleMigrationRestore)
		root.Post("/api/v1/admin/backups/destinations", s.handleBackupDestinations)
		root.Delete("/api/v1/admin/backups/destinations/{id}", s.handleBackupDestinations)
		root.Post("/api/v1/admin/backups/jobs", s.handleBackupSchedules)
		root.Delete("/api/v1/admin/backups/jobs/{id}", s.handleBackupSchedules)
	})
}

func (s *Server) buildRouter(plane string, staticHandler http.Handler) http.Handler {
	r := chi.NewRouter()
	r.Use(cors.Handler(cors.Options{
		AllowOriginFunc:  IsAllowedCORSOrigin,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token", "X-Requested-With"},
		AllowCredentials: true,
		MaxAge:           300,
	}))
	r.Use(s.SecurityHeadersMiddleware)

	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		respondJSON(w, http.StatusOK, map[string]string{"status": "ok", "plane": plane})
	})
	if plane != "admin" {
		r.Get("/autodiscover/autodiscover.xml", s.handleAutodiscoverXML)
		r.Post("/autodiscover/autodiscover.xml", s.handleAutodiscoverXML)
	}

	r.Post("/api/v1/auth/login", s.handleLoginForPlane(plane))
	r.Post("/api/v1/auth/logout", s.handleLogout)
	if plane != "admin" {
		r.Post("/api/v1/auth/view-mail-exchange", s.handleExchangeViewMailToken)
	}
	r.Get("/api/v1/auth/session", s.handleSessionForPlane(plane))
	r.Get("/api/v1/branding", s.handleBranding)
	r.Get("/api/v1/quarantine/digest-release", s.handleQuarantineDigest)

	r.Group(func(authed chi.Router) {
		authed.Use(s.RequireAuth)

		authed.Get("/api/v1/auth/me", s.handleMe)
		authed.Patch("/api/user/v1/profile/preferences", s.handleUpdateProfilePreferences)
		authed.Post("/api/v1/auth/app-passwords", s.handleIssueAppPassword)
		authed.Delete("/api/v1/auth/app-passwords/{id}", s.handleRevokeAppPassword)
		authed.Get("/api/v1/auth/sessions", s.handleListOwnSessions)
		authed.Delete("/api/v1/auth/sessions/{id}", s.handleRevokeOwnSession)
		authed.Post("/api/v1/auth/totp/setup", s.handleSetupTOTP)
		authed.Post("/api/v1/auth/totp/disable", s.handleDisableTOTP)
		authed.Post("/api/v1/auth/change-password", s.handleChangeOwnPassword)
		authed.Post("/api/v1/webmail/sso", s.handleWebmailSSOLaunch)

		if plane == "admin" {
			denyMail := denyWorkspacePlane("webmail endpoints are disabled on the admin listener (:19443); use :443")
			authed.HandleFunc("/.well-known/jmap", denyMail)
			authed.HandleFunc("/jmap", denyMail)
			authed.HandleFunc("/Microsoft-Server-ActiveSync", denyMail)
			authed.HandleFunc("/api/v1/mail/*", denyMail)
			authed.HandleFunc("/api/v1/collab/*", denyMail)
			authed.HandleFunc("/api/v1/dav/*", denyMail)
			authed.HandleFunc("/ws/*", denyMail)
		} else {
			s.registerUserWebmailRoutes(authed)
		}

		if plane == "webmail" {
			denyAdmin := denyWorkspacePlane("admin control plane is disabled on webmail ports (:80/:443); use :19443")
			authed.HandleFunc("/api/v1/overview", denyAdmin)
			authed.HandleFunc("/api/v1/security/*", denyAdmin)
			authed.HandleFunc("/api/v1/admin", denyAdmin)
			authed.HandleFunc("/api/v1/admin/*", denyAdmin)
		} else {
			s.registerAdminControlRoutes(authed)
		}
	})

	if staticHandler != nil {
		r.NotFound(staticHandler.ServeHTTP)
	}
	return r
}
