/*
 * server.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package server

import (
	"context"
	"fmt"
	"net"
	"os"
	"os/user"
	"path/filepath"
	"strconv"
	"sync"

	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/mail/sieve"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// AgentServer implements SparkMailServer's privileged root SystemAgentService over UNIX SO_PEERCRED.
type AgentServer struct {
	agentv1.UnimplementedSystemAgentServiceServer
	Profile       config.DistroProfile
	MailPaths     drivers.MailMapPaths
	ConfigBackups string
	mu            sync.RWMutex
	dnsCluster    map[string][]*agentv1.DNSClusterNodeTarget
}

// NewAgentServer builds an initialized privileged SystemAgentServer bound to DistroProfile.
func NewAgentServer(profile config.DistroProfile, paths drivers.MailMapPaths) *AgentServer {
	return &AgentServer{
		Profile:       profile,
		MailPaths:     paths,
		ConfigBackups: "/var/sparkmail/config-backups",
		dnsCluster:    make(map[string][]*agentv1.DNSClusterNodeTarget),
	}
}

// ListenAndServeUnix binds the UNIX socket with mode 0660 and kernel SO_PEERCRED UID verification.
func ListenAndServeUnix(socketPath string, allowedUIDs []int, srv *AgentServer) (*grpc.Server, net.Listener, error) {
	cleanPath := filepath.Clean(socketPath)
	if err := os.MkdirAll(filepath.Dir(cleanPath), 0750); err != nil {
		return nil, nil, err
	}
	_ = os.Remove(cleanPath)

	lis, err := net.Listen("unix", cleanPath)
	if err != nil {
		return nil, nil, err
	}
	if err := os.Chmod(cleanPath, 0660); err != nil { // #nosec G302 -- group access needed by sparkmail-web with SO_PEERCRED enforcement
		_ = lis.Close()
		return nil, nil, err
	}
	if os.Geteuid() == 0 {
		if grp, gErr := user.LookupGroup("sparkmail"); gErr == nil {
			if gid, pErr := strconv.Atoi(grp.Gid); pErr == nil && gid >= 0 {
				_ = os.Chown(filepath.Dir(cleanPath), -1, gid)
				_ = os.Chown(cleanPath, -1, gid)
			}
		}
	}

	grpcServer := grpc.NewServer(grpc.Creds(NewPeerCreds(allowedUIDs...)))
	agentv1.RegisterSystemAgentServiceServer(grpcServer, srv)
	return grpcServer, lis, nil
}

func okOp(msg string) *agentv1.OperationResponse {
	return &agentv1.OperationResponse{Success: true, Message: msg}
}

func errStatus(err error) error {
	if err == nil {
		return nil
	}
	return status.Error(codes.InvalidArgument, err.Error())
}

func (s *AgentServer) ProvisionMailDomain(ctx context.Context, req *agentv1.ProvisionMailDomainRequest) (*agentv1.ProvisionMailDomainResponse, error) {
	res, err := drivers.ProvisionMailDomain(ctx, s.MailPaths, req.GetDomainName(), req.GetDkimSelector(), req.GetMtaStsMode())
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.ProvisionMailDomainResponse{
		Success:              true,
		Message:              "domain provisioned cleanly",
		DkimRsaDnsRecord:     res.DKIMRSADNS,
		DkimEd25519DnsRecord: res.DKIMEd25519DNS,
	}, nil
}

func (s *AgentServer) DeleteMailDomain(ctx context.Context, req *agentv1.DeleteMailDomainRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.DeleteMailDomainResourcesWithPaths(ctx, s.MailPaths, req.GetDomainName()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("mail domain deleted cleanly"), nil
}

func (s *AgentServer) SyncMailbox(ctx context.Context, req *agentv1.SyncMailboxRequest) (*agentv1.OperationResponse, error) {
	err := drivers.SyncMailboxWithPaths(ctx, s.MailPaths, drivers.MailboxSyncConfig{
		DomainName:        req.GetDomainName(),
		LocalPart:         req.GetLocalPart(),
		PasswordHash:      req.GetPasswordHash(),
		QuotaMB:           req.GetQuotaMb(),
		Active:            req.GetActive(),
		OutboundLimitHour: req.GetOutboundLimitHour(),
		RatelimitBurst:    req.GetRatelimitBurst(),
	})
	if err != nil {
		return nil, errStatus(err)
	}
	return okOp("mailbox synchronized"), nil
}

func (s *AgentServer) DeleteMailbox(ctx context.Context, req *agentv1.DeleteMailboxRequest) (*agentv1.OperationResponse, error) {
	err := drivers.SyncMailboxWithPaths(ctx, s.MailPaths, drivers.MailboxSyncConfig{
		DomainName: req.GetDomainName(),
		LocalPart:  req.GetLocalPart(),
		Active:     false,
	})
	if err != nil {
		return nil, errStatus(err)
	}
	if req.GetPurgeMaildir() {
		if err := drivers.ValidateDomain(req.GetDomainName()); err != nil {
			return nil, errStatus(err)
		}
		if err := drivers.ValidateLocalPart(req.GetLocalPart()); err != nil {
			return nil, errStatus(err)
		}
		target := filepath.Join(filepath.Clean(s.MailPaths.VmailBaseDir), req.GetDomainName(), req.GetLocalPart())
		_ = os.RemoveAll(target)
	}
	return okOp("mailbox deleted cleanly"), nil
}

func (s *AgentServer) SyncMailAlias(ctx context.Context, req *agentv1.SyncMailAliasRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncMailAliasWithPaths(ctx, s.MailPaths, req.GetDomainName(), req.GetSourceLocalPart(), req.GetDestinationEmails(), req.GetActive()); err != nil {
		return nil, errStatus(err)
	}
	if req.GetSenderBcc() != "" || req.GetRecipientBcc() != "" {
		srcEmail := fmt.Sprintf("%s@%s", req.GetSourceLocalPart(), req.GetDomainName())
		if err := drivers.SyncAliasBCCMaps(ctx, drivers.AliasBCCConfig{
			SourceEmail:        srcEmail,
			SenderBCC:          req.GetSenderBcc(),
			RecipientBCC:       req.GetRecipientBcc(),
			Active:             req.GetActive(),
			SenderMapPath:      "/etc/postfix/sender_bcc",
			RecipientMapPath:   "/etc/postfix/recipient_bcc",
			SkipExternalReload: s.MailPaths.SkipExternalReload,
		}); err != nil {
			return nil, errStatus(err)
		}
	}
	return okOp("mail alias synchronized"), nil
}

func (s *AgentServer) SyncMailDomainPolicy(ctx context.Context, req *agentv1.SyncMailDomainPolicyRequest) (*agentv1.OperationResponse, error) {
	if req.GetCatchallAddress() != "" {
		if err := drivers.SyncCatchallAlias(ctx, s.MailPaths, req.GetDomainName(), req.GetCatchallAddress()); err != nil {
			return nil, errStatus(err)
		}
	}
	if err := drivers.SyncRspamdDomainPolicy(ctx, s.Profile, req, s.MailPaths.SkipExternalReload); err != nil {
		return nil, errStatus(err)
	}
	return okOp("mail domain policy synchronized"), nil
}

func (s *AgentServer) SyncTransportMaps(ctx context.Context, req *agentv1.SyncTransportMapsRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncTransportMaps(ctx, req.GetEntries(), req.GetDefaultSmarthost(), s.MailPaths.SkipExternalReload); err != nil {
		return nil, errStatus(err)
	}
	return okOp("transport maps synchronized"), nil
}

func (s *AgentServer) GetMailboxQuotaUsage(ctx context.Context, req *agentv1.GetMailboxQuotaUsageRequest) (*agentv1.GetMailboxQuotaUsageResponse, error) {
	items, err := drivers.GetMailboxQuotaUsage(ctx, req.GetDomainName())
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.GetMailboxQuotaUsageResponse{Success: true, Items: items}, nil
}

func (s *AgentServer) ManageAutoresponder(ctx context.Context, req *agentv1.ManageAutoresponderRequest) (*agentv1.OperationResponse, error) {
	script := ""
	if req.GetEnabled() {
		script = sieve.BuildVacationScript(req.GetSubject(), req.GetBodyText(), req.GetDaysInterval())
	} else {
		script = "# Autoresponder disabled by SparkMailServer\nkeep;\n"
	}
	_, err := sieve.WriteAndCompileMailboxSieve(ctx, sieve.SieveWriteInput{
		VmailBaseDir:  s.MailPaths.VmailBaseDir,
		DomainName:    req.GetDomainName(),
		LocalPart:     req.GetLocalPart(),
		ScriptName:    "vacation",
		ScriptContent: script,
		UID:           drivers.VmailUID,
		GID:           drivers.VmailGID,
	})
	if err != nil {
		return nil, errStatus(err)
	}
	return okOp("autoresponder updated"), nil
}

func (s *AgentServer) CompileAndInstallSieve(ctx context.Context, req *agentv1.CompileAndInstallSieveRequest) (*agentv1.OperationResponse, error) {
	path, err := sieve.WriteAndCompileMailboxSieve(ctx, sieve.SieveWriteInput{
		VmailBaseDir:  s.MailPaths.VmailBaseDir,
		DomainName:    req.GetDomainName(),
		LocalPart:     req.GetLocalPart(),
		ScriptName:    req.GetScriptName(),
		ScriptContent: req.GetScriptContent(),
		UID:           drivers.VmailUID,
		GID:           drivers.VmailGID,
	})
	if err != nil {
		return nil, errStatus(err)
	}
	return okOp("sieve script installed at " + path), nil
}

func (s *AgentServer) GetRspamdStats(ctx context.Context, _ *agentv1.GetRspamdStatsRequest) (*agentv1.GetRspamdStatsResponse, error) {
	return drivers.GetRspamdStats(ctx)
}

func (s *AgentServer) ManageRspamdList(ctx context.Context, req *agentv1.ManageRspamdListRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.ManageRspamdList(ctx, req.GetListType(), req.GetEntries()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("rspamd list updated"), nil
}

func (s *AgentServer) ManageRspamdQuarantine(ctx context.Context, req *agentv1.ManageRspamdQuarantineRequest) (*agentv1.ManageRspamdQuarantineResponse, error) {
	return drivers.ManageRspamdQuarantine(ctx, req.GetAction(), req.GetDomainName(), req.GetQid())
}

func (s *AgentServer) SyncAmavisConfig(ctx context.Context, req *agentv1.SyncAmavisConfigRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncAmavisConfig(ctx, req, s.MailPaths.SkipExternalReload); err != nil {
		return nil, errStatus(err)
	}
	return okOp("amavisd configuration synchronized cleanly"), nil
}

func (s *AgentServer) ManagePostfixQueue(ctx context.Context, req *agentv1.ManagePostfixQueueRequest) (*agentv1.ManagePostfixQueueResponse, error) {
	return drivers.ManagePostfixQueue(ctx, req.GetAction(), req.GetQueueId())
}

func (s *AgentServer) CheckRBLStatus(ctx context.Context, req *agentv1.CheckRBLStatusRequest) (*agentv1.CheckRBLStatusResponse, error) {
	clean, listings, err := drivers.CheckRBLStatus(ctx, req.GetServerIp())
	if err != nil {
		return nil, errStatus(err)
	}
	results := make([]*agentv1.RBLListing, 0, len(listings))
	for _, l := range listings {
		results = append(results, &agentv1.RBLListing{Provider: l.Provider, Listed: l.Listed, Detail: l.Detail})
	}
	return &agentv1.CheckRBLStatusResponse{ServerIp: req.GetServerIp(), Clean: clean, Results: results}, nil
}

func (s *AgentServer) SyncDNSZone(ctx context.Context, req *agentv1.SyncDNSZoneRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncDNSZone(ctx, req.GetZoneName(), req.GetRecords(), req.GetEnableDnssec()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("DNS zone synced"), nil
}

func (s *AgentServer) RegisterDNSClusterNode(_ context.Context, req *agentv1.RegisterDNSClusterNodeRequest) (*agentv1.OperationResponse, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	cluster := req.GetClusterName()
	s.dnsCluster[cluster] = append(s.dnsCluster[cluster], &agentv1.DNSClusterNodeTarget{
		Hostname:    req.GetHostname(),
		ApiEndpoint: req.GetApiEndpoint(),
		Role:        req.GetRole(),
		ApiToken:    req.GetApiToken(),
	})
	return okOp("DNS cluster node registered"), nil
}

func (s *AgentServer) SyncDNSZoneToCluster(ctx context.Context, req *agentv1.SyncDNSZoneToClusterRequest) (*agentv1.OperationResponse, error) {
	nodes := req.GetNodes()
	if len(nodes) == 0 {
		s.mu.RLock()
		nodes = s.dnsCluster[req.GetClusterName()]
		s.mu.RUnlock()
	}
	if err := drivers.SyncDNSZoneToCluster(ctx, req.GetZoneName(), nodes); err != nil {
		return nil, errStatus(err)
	}
	return okOp("DNS zone synced to cluster"), nil
}

func (s *AgentServer) GetDNSClusterStatus(ctx context.Context, req *agentv1.GetDNSClusterStatusRequest) (*agentv1.GetDNSClusterStatusResponse, error) {
	nodes := req.GetNodes()
	if len(nodes) == 0 {
		s.mu.RLock()
		nodes = s.dnsCluster[req.GetClusterName()]
		s.mu.RUnlock()
	}
	return &agentv1.GetDNSClusterStatusResponse{Success: true, Nodes: drivers.ProbeDNSClusterStatus(ctx, nodes)}, nil
}

func (s *AgentServer) SyncVirtualHost(ctx context.Context, req *agentv1.SyncVirtualHostRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncVirtualHost(ctx, s.Profile, req); err != nil {
		return nil, errStatus(err)
	}
	return okOp("virtual host synced"), nil
}

func (s *AgentServer) IssueSSLCertificate(ctx context.Context, req *agentv1.IssueSSLCertificateRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.IssueSSLCertificate(ctx, req.GetDomainName(), req.GetChallengeType(), req.GetWildcard()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("SSL certificate issued"), nil
}

func (s *AgentServer) CreateDatabase(ctx context.Context, req *agentv1.CreateDatabaseRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.CreateDatabase(ctx, req.GetEngine(), req.GetDbName(), req.GetDbUser(), req.GetDbPassword()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("database provisioned"), nil
}

func (s *AgentServer) DeleteDatabase(ctx context.Context, req *agentv1.DeleteDatabaseRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.DeleteDatabase(ctx, req.GetEngine(), req.GetDbName(), req.GetDbUser()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("database deleted"), nil
}

func (s *AgentServer) ApplyFirewallRule(ctx context.Context, req *agentv1.ApplyFirewallRuleRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.ApplyFirewallRule(ctx, s.Profile, req.GetAction(), req.GetCidrOrIp(), req.GetProtocol(), req.GetPort()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("firewall rule applied"), nil
}

func (s *AgentServer) RehydrateFirewallBans(ctx context.Context, req *agentv1.RehydrateFirewallBansRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.RehydrateFirewallBans(ctx, s.Profile, req.GetBlockedCidrs()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("firewall bans rehydrated"), nil
}

func (s *AgentServer) ListCrowdSecDecisions(ctx context.Context, _ *agentv1.ListCrowdSecDecisionsRequest) (*agentv1.ListCrowdSecDecisionsResponse, error) {
	decs, err := drivers.ListCrowdSecDecisions(ctx)
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.ListCrowdSecDecisionsResponse{Success: true, Decisions: decs}, nil
}

func (s *AgentServer) DeleteCrowdSecDecision(ctx context.Context, req *agentv1.DeleteCrowdSecDecisionRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.DeleteCrowdSecDecision(ctx, req.GetDecisionId(), req.GetIp()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("CrowdSec decision deleted"), nil
}

func (s *AgentServer) SyncWAFRulesPolicy(ctx context.Context, req *agentv1.SyncWAFRulesPolicyRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncWAFRulesPolicy(ctx, req.GetWafMode(), req.GetActiveProfiles()); err != nil {
		return nil, errStatus(err)
	}
	return okOp("WAF policy synchronized"), nil
}

func (s *AgentServer) CreateBackup(ctx context.Context, req *agentv1.CreateBackupRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.CreateResticBackup(ctx, req); err != nil {
		return nil, errStatus(err)
	}
	return okOp("backup created"), nil
}

func (s *AgentServer) RestoreBackup(ctx context.Context, req *agentv1.RestoreBackupRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.RestoreResticBackup(ctx, req); err != nil {
		return nil, errStatus(err)
	}
	return okOp("backup restored"), nil
}

func (s *AgentServer) TestRestoreBackup(ctx context.Context, req *agentv1.TestRestoreBackupRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.TestRestoreResticBackup(ctx, req); err != nil {
		return nil, errStatus(err)
	}
	return okOp("backup restore test passed"), nil
}

func (s *AgentServer) ListResticSnapshots(ctx context.Context, req *agentv1.ListResticSnapshotsRequest) (*agentv1.ListResticSnapshotsResponse, error) {
	items, err := drivers.ListResticSnapshots(ctx, req.GetRepoUrl(), req.GetRepoPassword())
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.ListResticSnapshotsResponse{Success: true, Snapshots: items}, nil
}

func (s *AgentServer) GetSystemTelemetry(ctx context.Context, _ *agentv1.GetSystemTelemetryRequest) (*agentv1.GetSystemTelemetryResponse, error) {
	return drivers.CollectSystemTelemetry(ctx), nil
}

func (s *AgentServer) GetDetailedTelemetry(ctx context.Context, _ *agentv1.GetDetailedTelemetryRequest) (*agentv1.GetDetailedTelemetryResponse, error) {
	return drivers.CollectDetailedTelemetry(ctx, s.Profile), nil
}

func (s *AgentServer) ManageServiceUnit(ctx context.Context, req *agentv1.ManageServiceUnitRequest) (*agentv1.ManageServiceUnitResponse, error) {
	return drivers.ManageServiceUnit(ctx, s.Profile, req.GetUnit(), req.GetAction(), req.GetLogLines())
}

func (s *AgentServer) RunDiagnosticTool(ctx context.Context, req *agentv1.RunDiagnosticToolRequest) (*agentv1.RunDiagnosticToolResponse, error) {
	out, err := drivers.RunDiagnosticTool(ctx, req.GetTool(), req.GetTarget(), req.GetPort(), req.GetRecordType())
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.RunDiagnosticToolResponse{Success: true, JsonResult: out}, nil
}

func (s *AgentServer) GetSecurityPostureFacts(ctx context.Context, _ *agentv1.GetSecurityPostureFactsRequest) (*agentv1.GetSecurityPostureFactsResponse, error) {
	return drivers.CollectSecurityPostureFacts(ctx, s.Profile), nil
}

func (s *AgentServer) ReadServiceConfig(_ context.Context, req *agentv1.ReadServiceConfigRequest) (*agentv1.ReadServiceConfigResponse, error) {
	path, content, err := drivers.ReadServiceConfig(s.Profile, req.GetService(), req.GetSubPath())
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.ReadServiceConfigResponse{Success: true, FilePath: path, Content: content}, nil
}

func (s *AgentServer) WriteServiceConfig(ctx context.Context, req *agentv1.WriteServiceConfigRequest) (*agentv1.WriteServiceConfigResponse, error) {
	bakPath, err := drivers.WriteServiceConfigValidated(ctx, drivers.ServiceConfigWriteInput{
		BackupRootOverride: s.ConfigBackups,
		Profile:            s.Profile,
		Service:            req.GetService(),
		SubPath:            req.GetSubPath(),
		Content:            req.GetContent(),
		Validator:          drivers.DefaultConfigValidator,
	})
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.WriteServiceConfigResponse{Success: true, Message: "configuration saved & validated", BackupPath: bakPath}, nil
}

func (s *AgentServer) RollbackServiceConfig(ctx context.Context, req *agentv1.RollbackServiceConfigRequest) (*agentv1.OperationResponse, error) {
	err := drivers.RollbackServiceConfig(ctx, drivers.ServiceConfigWriteInput{
		BackupRootOverride: s.ConfigBackups,
		Profile:            s.Profile,
		Service:            req.GetService(),
		SubPath:            req.GetSubPath(),
		Validator:          drivers.DefaultConfigValidator,
	}, req.GetBackupTimestamp())
	if err != nil {
		return nil, errStatus(err)
	}
	return okOp("configuration rolled back & validated"), nil
}

func (s *AgentServer) ListServiceConfigBackups(_ context.Context, req *agentv1.ListServiceConfigBackupsRequest) (*agentv1.ListServiceConfigBackupsResponse, error) {
	items, err := drivers.ListServiceConfigBackups(s.ConfigBackups, req.GetService(), req.GetSubPath())
	if err != nil {
		return nil, errStatus(err)
	}
	return &agentv1.ListServiceConfigBackupsResponse{Success: true, Backups: items}, nil
}

func (s *AgentServer) CheckRBLStatusDetailed(ctx context.Context, req *agentv1.CheckRBLStatusDetailedRequest) (*agentv1.CheckRBLStatusDetailedResponse, error) {
	rep, err := drivers.CheckRBLStatusWithOptions(ctx, req.GetServerIp(), req.GetDqsKey(), req.GetZones())
	if err != nil {
		return nil, errStatus(err)
	}
	items := make([]*agentv1.RBLZoneDetailedResult, 0, len(rep.Results))
	for _, r := range rep.Results {
		items = append(items, &agentv1.RBLZoneDetailedResult{
			Provider:      r.Provider,
			EffectiveZone: r.EffectiveZone,
			Listed:        r.Listed,
			IsErrorCode:   r.IsErrorCode,
			ReturnCodes:   r.ReturnCodes,
			Detail:        r.Detail,
			LatencyMs:     r.LatencyMS,
		})
	}
	errCnt := max(rep.ErrorCount, 0)
	return &agentv1.CheckRBLStatusDetailedResponse{
		Success:    true,
		ServerIp:   rep.ServerIP,
		Clean:      rep.Clean,
		ErrorCount: int32(min(errCnt, 10000)), // #nosec G115 -- clamped safely
		Results:    items,
	}, nil
}

func (s *AgentServer) SyncPostscreenPolicy(ctx context.Context, req *agentv1.SyncPostscreenPolicyRequest) (*agentv1.OperationResponse, error) {
	masterPath := filepath.Join(filepath.Dir(s.MailPaths.PostfixVirtualFile), "master.cf")
	cidrPath := filepath.Join(filepath.Dir(s.MailPaths.PostfixVirtualFile), "postscreen_access.cidr")
	if err := drivers.SyncPostscreenPolicyWithPaths(ctx, masterPath, cidrPath, req, s.MailPaths.SkipExternalReload); err != nil {
		return nil, errStatus(err)
	}
	return okOp("Postfix postscreen & CVE-2023-51764 bare-newline hardening synchronized"), nil
}

func (s *AgentServer) SyncUnboundHardenedRPZ(ctx context.Context, req *agentv1.SyncUnboundHardenedRPZRequest) (*agentv1.SyncUnboundHardenedRPZResponse, error) {
	return drivers.SyncUnboundRPZWithPaths(
		ctx,
		"/etc/sparkmail/unbound/unbound.conf",
		"/etc/sparkmail/unbound/local.d/10-rpz.conf",
		"/etc/sparkmail/unbound/rpz/blocklist.rpz",
		req,
		s.MailPaths.SkipExternalReload,
	)
}

func (s *AgentServer) InspectOrPruneMailboxFolders(ctx context.Context, req *agentv1.InspectOrPruneMailboxFoldersRequest) (*agentv1.InspectOrPruneMailboxFoldersResponse, error) {
	return drivers.InspectOrPruneMailboxFolders(ctx, req)
}

func (s *AgentServer) ManagePostfixQueueBulk(ctx context.Context, req *agentv1.ManagePostfixQueueBulkRequest) (*agentv1.ManagePostfixQueueBulkResponse, error) {
	return drivers.ManagePostfixQueueBulk(ctx, req.GetAction(), req.GetFilterValue())
}

func (s *AgentServer) SyncGeoFirewall(ctx context.Context, req *agentv1.SyncGeoFirewallRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncGeoFirewall(ctx, s.Profile, req); err != nil {
		return nil, errStatus(err)
	}
	return okOp("Geo-CIDR firewall sets updated"), nil
}

func (s *AgentServer) SyncSecurityRulesAndVerify(ctx context.Context, req *agentv1.SyncSecurityRulesAndVerifyRequest) (*agentv1.SyncSecurityRulesAndVerifyResponse, error) {
	return drivers.SyncSecurityRulesAndVerify(ctx, s.Profile, req)
}

func (s *AgentServer) SyncMTAGlobalSettings(ctx context.Context, req *agentv1.SyncMTAGlobalSettingsRequest) (*agentv1.OperationResponse, error) {
	if err := drivers.SyncMTAGlobalSettings(ctx, req, s.MailPaths.SkipExternalReload); err != nil {
		return nil, errStatus(err)
	}
	return okOp("MTA global settings synchronized"), nil
}

func (s *AgentServer) SyncThreatIPBlocklists(ctx context.Context, req *agentv1.SyncThreatIPBlocklistsRequest) (*agentv1.SyncThreatIPBlocklistsResponse, error) {
	return drivers.SyncThreatIPBlocklists(ctx, s.Profile, req, s.MailPaths.SkipExternalReload)
}
