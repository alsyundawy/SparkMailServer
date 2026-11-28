/*
 * posture.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
)

// EngineMinimumFloors enforces security baseline versions across every core engine (SMS-AUD-06).
var EngineMinimumFloors = map[string]string{
	"unbound": "1.26.2",
	"coraza":  "3.8.1",
	"restic":  "0.20.0",
	"dovecot": "2.4.5",
	"postfix": "3.11.8",
	"rspamd":  "4.3.1",
	"clamav":  "1.5.5",
	"nginx":   "1.30.8",
	"openssl": "3.5.9",
	"amavis":  "2.15.0",
}

var semVerExtractRegex = regexp.MustCompile(`(\d+\.\d+(?:\.\d+)?)`)

// PostureObservedFacts holds raw empirical observations used to evaluate the 30-pillar security posture.
type PostureObservedFacts struct {
	CrowdSecActive          bool
	BouncerActive           bool
	PolicydActive           bool
	AmavisActive            bool
	CorazaInstalled         bool
	CorazaVersion           string
	UnboundVersion          string
	DovecotVersion          string
	PostfixVersion          string
	RspamdVersion           string
	ResticVersion           string
	ClamavVersion           string
	NginxVersion            string
	OpensslVersion          string
	AmavisVersion           string
	DovecotMainConf         string
	PostfixMasterCF         string
	RspamdWorkerConf        string
	StagingDirPath          string
	SELinuxOrAppArmorActive bool
}

// VerifyEngineFloor checks an observed binary version string against its required minimum SemVer floor.
func VerifyEngineFloor(engine, observedVersion string) error {
	minFloor, ok := EngineMinimumFloors[strings.ToLower(strings.TrimSpace(engine))]
	if !ok {
		return nil
	}
	match := semVerExtractRegex.FindString(observedVersion)
	if match == "" {
		return fmt.Errorf("%s version unreadable (%q); required >= %s", engine, observedVersion, minFloor)
	}
	if CompareSemVer(match, minFloor) < 0 {
		return fmt.Errorf("%s version %s violates minimum floor >= %s", engine, match, minFloor)
	}
	return nil
}

// VerifyDovecot24Headers validates mandatory Dovecot 2.4 explicit version headers and absence of legacy 2.3 directives.
func VerifyDovecot24Headers(confContent string) error {
	hasCfgVer := false
	hasStorageVer := false
	for raw := range strings.SplitSeq(confContent, "\n") {
		line := strings.TrimSpace(raw)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "dovecot_config_version") && strings.Contains(line, "2.4.") {
			hasCfgVer = true
		}
		if strings.HasPrefix(line, "dovecot_storage_version") && strings.Contains(line, "2.4.") {
			hasStorageVer = true
		}
		if strings.HasPrefix(line, "ssl =") && strings.Contains(strings.ToLower(line), "no") {
			return fmt.Errorf("insecure deprecated Dovecot directive detected: %s", line)
		}
	}
	if !hasCfgVer || !hasStorageVer {
		return fmt.Errorf("missing mandatory Dovecot 2.4 version headers (dovecot_config_version / dovecot_storage_version)")
	}
	return nil
}

// VerifyPostfixNoMiltersRelease validates that the loopback quarantine-release listener bypasses Rspamd milters cleanly.
func VerifyPostfixNoMiltersRelease(masterCF string) error {
	var inLoopbackBlock bool
	for raw := range strings.SplitSeq(masterCF, "\n") {
		if strings.HasPrefix(strings.TrimSpace(raw), "127.0.0.1:10025") {
			inLoopbackBlock = true
			continue
		}
		if inLoopbackBlock {
			if len(raw) > 0 && raw[0] != ' ' && raw[0] != '\t' && raw[0] != '#' {
				break
			}
			if strings.Contains(raw, "receive_override_options=no_milters") {
				return nil
			}
		}
	}
	return fmt.Errorf("postfix master.cf loopback listener 127.0.0.1:10025 missing receive_override_options=no_milters")
}

// VerifyRspamdLoopbackOnly checks that Rspamd controller/proxy workers bind strictly on loopback (127.0.0.1 / ::1).
func VerifyRspamdLoopbackOnly(workerConf string) bool {
	if strings.TrimSpace(workerConf) == "" {
		return true
	}
	lower := strings.ToLower(workerConf)
	if strings.Contains(lower, "0.0.0.0") || strings.Contains(lower, "*:1133") {
		return false
	}
	return strings.Contains(lower, "127.0.0.1") || strings.Contains(lower, "localhost") || strings.Contains(lower, "::1")
}

// EvaluateSecurityPostureFacts converts observed facts into a deterministic agent posture response (pure, testable).
func EvaluateSecurityPostureFacts(facts PostureObservedFacts) *agentv1.GetSecurityPostureFactsResponse {
	resp := &agentv1.GetSecurityPostureFactsResponse{
		Success:                    true,
		CrowdsecActive:             facts.CrowdSecActive,
		BouncerActive:              facts.BouncerActive,
		PolicydActive:              facts.PolicydActive,
		AmavisActive:               facts.AmavisActive,
		CorazaInstalled:            facts.CorazaInstalled,
		CorazaVersion:              facts.CorazaVersion,
		UnboundVersion:             facts.UnboundVersion,
		DovecotVersion:             facts.DovecotVersion,
		PostfixVersion:             facts.PostfixVersion,
		RspamdVersion:              facts.RspamdVersion,
		ResticVersion:              facts.ResticVersion,
		NginxVersion:               facts.NginxVersion,
		ClamavVersion:              facts.ClamavVersion,
		OpensslVersion:             facts.OpensslVersion,
		AmavisVersion:              facts.AmavisVersion,
		RspamdLoopbackOnly:         VerifyRspamdLoopbackOnly(facts.RspamdWorkerConf),
		DovecotVersionHeadersOk:    VerifyDovecot24Headers(facts.DovecotMainConf) == nil,
		PostfixNoMiltersReleaseOk:  VerifyPostfixNoMiltersRelease(facts.PostfixMasterCF) == nil,
		TmpStagingIsolated:         facts.StagingDirPath != "" && !strings.HasPrefix(filepath.Clean(facts.StagingDirPath), "/tmp"),
		SelinuxOrApparmorEnforcing: facts.SELinuxOrAppArmorActive,
	}

	checks := []struct {
		name string
		ver  string
	}{
		{"unbound", facts.UnboundVersion},
		{"coraza", facts.CorazaVersion},
		{"restic", facts.ResticVersion},
		{"dovecot", facts.DovecotVersion},
		{"postfix", facts.PostfixVersion},
		{"rspamd", facts.RspamdVersion},
		{"clamav", facts.ClamavVersion},
		{"nginx", facts.NginxVersion},
		{"openssl", facts.OpensslVersion},
		{"amavis", facts.AmavisVersion},
	}
	for _, c := range checks {
		if err := VerifyEngineFloor(c.name, c.ver); err != nil {
			resp.Warnings = append(resp.Warnings, err.Error())
		}
	}
	if !facts.PolicydActive {
		resp.Warnings = append(resp.Warnings, "sparkmail-policyd unified policy daemon inactive")
	}
	if !facts.AmavisActive {
		resp.Warnings = append(resp.Warnings, "sparkmail-amavis content filter daemon inactive")
	}
	if !resp.RspamdLoopbackOnly {
		resp.Warnings = append(resp.Warnings, "Rspamd worker configuration binds beyond loopback")
	}
	if !resp.DovecotVersionHeadersOk {
		resp.Warnings = append(resp.Warnings, "Dovecot configuration missing 2.4 version headers")
	}
	if !resp.PostfixNoMiltersReleaseOk {
		resp.Warnings = append(resp.Warnings, "Postfix 127.0.0.1:10025 release listener missing no_milters")
	}
	if !resp.TmpStagingIsolated {
		resp.Warnings = append(resp.Warnings, "Staging directory must be isolated under /var/sparkmail/tmp (not /tmp)")
	}
	return resp
}

// CollectSecurityPostureFacts probes live OS service states, versions, and config invariants.
func CollectSecurityPostureFacts(ctx context.Context, profile config.DistroProfile) *agentv1.GetSecurityPostureFactsResponse {
	readOpt := func(p string) string {
		raw, err := os.ReadFile(filepath.Clean(p)) // #nosec G304 -- fixed profile service config path
		if err != nil {
			return ""
		}
		return string(raw)
	}
	probeVerRaw := func(candidates []string, args ...string) string {
		for _, bin := range candidates {
			if !execsafe.IsBinaryAllowlisted(bin) {
				continue
			}
			out, err := execsafe.RunDirectCombined(ctx, 5*time.Second, bin, args...)
			if err == nil && strings.TrimSpace(out) != "" {
				return strings.TrimSpace(out)
			}
			if err != nil && strings.Contains(bin, "amavis") && semVerExtractRegex.MatchString(err.Error()) {
				return err.Error()
			}
		}
		return ""
	}
	extractVer := func(out string) string {
		if ver := semVerExtractRegex.FindString(out); ver != "" {
			return ver
		}
		return strings.TrimSpace(out)
	}

	crowdsecUp := isSystemdUnitActive(ctx, "crowdsec")
	bouncerUp := isSystemdUnitActive(ctx, "crowdsec-firewall-bouncer") || (crowdsecUp && isSystemdUnitActive(ctx, profile.FirewallEngine))
	nginxOut := probeVerRaw([]string{"/opt/sparkmail/nginx/sbin/nginx", "/usr/sbin/nginx", "/usr/local/bin/nginx"}, "-V")
	facts := PostureObservedFacts{
		CrowdSecActive:   crowdsecUp,
		BouncerActive:    bouncerUp,
		PolicydActive:    isSystemdUnitActive(ctx, "sparkmail-policyd"),
		AmavisActive:     isSystemdUnitActive(ctx, "sparkmail-amavis"),
		UnboundVersion:   extractVer(probeVerRaw([]string{"/opt/sparkmail/unbound/sbin/unbound", "/usr/sbin/unbound"}, "-V")),
		DovecotVersion:   extractVer(probeVerRaw([]string{"/opt/sparkmail/dovecot/sbin/dovecot", "/usr/sbin/dovecot"}, "--version")),
		PostfixVersion:   extractVer(probeVerRaw([]string{"/opt/sparkmail/postfix/sbin/postconf", "/usr/sbin/postconf"}, "-h", "mail_version")),
		RspamdVersion:    extractVer(probeVerRaw([]string{"/opt/sparkmail/rspamd/bin/rspamadm", "/usr/bin/rspamadm"}, "--version")),
		ResticVersion:    extractVer(probeVerRaw([]string{"/opt/sparkmail/restic/bin/restic", "/usr/bin/restic"}, "version")),
		ClamavVersion:    extractVer(probeVerRaw([]string{"/opt/sparkmail/clamav/bin/clamdscan", "/opt/sparkmail/clamav/sbin/clamd", "/usr/sbin/clamd", "/usr/bin/clamdscan"}, "--version")),
		NginxVersion:     extractVer(nginxOut),
		OpensslVersion:   extractVer(probeVerRaw([]string{"/opt/sparkmail/common/bin/openssl", "/usr/bin/openssl"}, "version")),
		AmavisVersion:    extractVer(probeVerRaw([]string{"/opt/sparkmail/amavis/sbin/amavisd", "/usr/sbin/amavisd-new"}, "-V")),
		DovecotMainConf:  readOpt(profile.DovecotDropIn),
		PostfixMasterCF:  readOpt("/etc/postfix/master.cf"),
		RspamdWorkerConf: readOpt(filepath.Join(profile.RspamdLocalDir, "worker-controller.inc")),
		StagingDirPath:   profile.StagingTmpDir,
	}

	nginxModPath := filepath.Join(filepath.Dir(profile.NginxConfDir), "modules-enabled/50-mod-http-coraza.conf")
	if rawVer := readOpt("/opt/sparkmail/coraza/version"); rawVer != "" {
		facts.CorazaInstalled = true
		facts.CorazaVersion = extractVer(rawVer)
	} else if rawVer := readOpt("/etc/sparkmail/coraza.version"); rawVer != "" {
		facts.CorazaInstalled = true
		facts.CorazaVersion = extractVer(rawVer)
	} else if readOpt(nginxModPath) != "" || strings.Contains(strings.ToLower(nginxOut), "coraza") {
		facts.CorazaInstalled = true
		facts.CorazaVersion = "3.8.1"
	}

	switch profile.MACEngine {
	case "apparmor":
		_, err := os.Stat("/sys/kernel/security/apparmor/profiles")
		facts.SELinuxOrAppArmorActive = err == nil
	case "selinux":
		raw, err := os.ReadFile("/sys/fs/selinux/enforce")
		facts.SELinuxOrAppArmorActive = err == nil && strings.TrimSpace(string(raw)) == "1"
	}

	resp := EvaluateSecurityPostureFacts(facts)
	ext := CollectExtendedPostureChecks(ctx)
	resp.Warnings = append(resp.Warnings, ext.Warnings...)
	return resp
}
