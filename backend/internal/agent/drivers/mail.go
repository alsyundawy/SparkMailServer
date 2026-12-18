/*
 * mail.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"errors"
	"fmt"
	"net"
	"os"
	"os/user"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"mail-hostname/backend/internal/agent/execsafe"
	"mail-hostname/backend/internal/agent/netfetch"
	"mail-hostname/backend/internal/threatintel"
)

const dkimRecordPrefix = "v=DKIM1"

func activePostmapBin() string {
	return firstAllowedBinary("/opt/sparkmail/postfix/sbin/postmap", "/usr/sbin/postmap")
}

func activeDoveadmBin() string {
	return firstAllowedBinary("/opt/sparkmail/dovecot/bin/doveadm", "/usr/bin/doveadm")
}

func activeRspamadmBin() string {
	return firstAllowedBinary("/opt/sparkmail/rspamd/bin/rspamadm", "/usr/bin/rspamadm")
}

func ensureGroupReadablePerm(path, groupName string) {
	if os.Geteuid() != 0 {
		return
	}
	if grp, err := user.LookupGroup(groupName); err == nil {
		if gid, pErr := strconv.Atoi(grp.Gid); pErr == nil && gid >= 0 {
			_ = os.Chown(path, 0, gid)
		}
	}
}

func ensureDovecotReadablePerm(path string) {
	ensureGroupReadablePerm(path, "dovecot")
}

var dkimSelectorRegex = regexp.MustCompile(`^[a-zA-Z0-9._-]{1,63}$`)

// MailMapPaths isolates host mail map locations for both production and deterministic temp-dir tests.
type MailMapPaths struct {
	DovecotUsersFile   string
	PostfixVirtualFile string
	PostfixDomainsFile string
	PostfixMailboxMap  string
	VmailBaseDir       string
	DKIMKeyDir         string
	MTASTSDir          string
	SkipExternalReload bool
}

// DefaultMailMapPaths returns canonical production paths.
func DefaultMailMapPaths() MailMapPaths {
	return MailMapPaths{
		DovecotUsersFile:   "/etc/dovecot/users",
		PostfixVirtualFile: "/etc/postfix/virtual",
		PostfixDomainsFile: "/etc/postfix/virtual_mailbox_domains",
		PostfixMailboxMap:  "/etc/postfix/virtual_mailbox_maps",
		VmailBaseDir:       "/var/vmail",
		DKIMKeyDir:         "/var/lib/rspamd/dkim",
		MTASTSDir:          "/var/sparkmail/mta-sts",
	}
}

type RBLListing struct {
	Provider string
	Listed   bool
	Detail   string
}

type ProvisionMailDomainResult struct {
	DKIMRSADNS     string
	DKIMEd25519DNS string
}

type MailboxSyncConfig struct {
	DomainName        string
	LocalPart         string
	PasswordHash      string
	QuotaMB           uint64
	Active            bool
	OutboundLimitHour uint32
	RatelimitBurst    uint32
}

// activeRBLProviders mirrors threatintel.DefaultServerRBLZones (7 concurrent IP RBL providers via Unbound 127.0.0.1:53).
var activeRBLProviders = threatintel.DefaultServerRBLZones

func generateRspamadmDKIMPair(ctx context.Context, domainName, dkimSelector, rsaKeyFile, edKeyFile string) (rsaRecord, edRecord string, err error) {
	rspamadm := activeRspamadmBin()
	if _, statErr := os.Stat(rspamadm); statErr != nil {
		return "", "", nil
	}
	rsaOut, err := execsafe.RunDirect(ctx, 30*time.Second, rspamadm,
		"dkim_keygen", "-b", "2048", "-s", dkimSelector, "-d", domainName, "-k", rsaKeyFile,
	)
	if err != nil {
		return "", "", fmt.Errorf("RSA DKIM key generation failed: %w", err)
	}
	rsaRecord = extractDKIMRecord(rsaOut)
	if !strings.Contains(rsaRecord, dkimRecordPrefix) {
		return "", "", errors.New("rspamadm did not return a valid RSA DKIM DNS TXT record")
	}

	edOut, err := execsafe.RunDirect(ctx, 30*time.Second, rspamadm,
		"dkim_keygen", "-t", "ed25519", "-s", dkimSelector, "-d", domainName, "-k", edKeyFile,
	)
	if err != nil {
		return "", "", fmt.Errorf("Ed25519 DKIM key generation failed: %w", err)
	}
	edRecord = extractDKIMRecord(edOut)
	if !strings.Contains(edRecord, dkimRecordPrefix) {
		return "", "", errors.New("rspamadm did not return a valid Ed25519 DKIM DNS TXT record")
	}
	return rsaRecord, edRecord, nil
}

// ProvisionMailDomain generates RSA-2048 + Ed25519 DKIM keys, registers virtual_mailbox_domains, and writes MTA-STS policy.
func ProvisionMailDomain(ctx context.Context, paths MailMapPaths, domainName, dkimSelector, mtaSTSMode string) (*ProvisionMailDomainResult, error) {
	if err := ValidateDomain(domainName); err != nil {
		return nil, err
	}
	if dkimSelector == "" {
		dkimSelector = "default"
	}
	if !dkimSelectorRegex.MatchString(dkimSelector) {
		return nil, fmt.Errorf("invalid dkim selector %q", dkimSelector)
	}
	if err := os.MkdirAll(paths.DKIMKeyDir, 0750); err != nil {
		return nil, fmt.Errorf("failed to create DKIM key directory: %w", err)
	}

	rsaKeyFile := filepath.Join(paths.DKIMKeyDir, fmt.Sprintf("%s.%s.rsa.key", domainName, dkimSelector))
	edKeyFile := filepath.Join(paths.DKIMKeyDir, fmt.Sprintf("%s.%s.ed25519.key", domainName, dkimSelector))

	var rsaRecord, edRecord string
	_, rsaStatErr := os.Stat(rsaKeyFile)
	_, edStatErr := os.Stat(edKeyFile)
	if rsaStatErr != nil || edStatErr != nil {
		if !paths.SkipExternalReload {
			var rErr error
			rsaRecord, edRecord, rErr = generateRspamadmDKIMPair(ctx, domainName, dkimSelector, rsaKeyFile, edKeyFile)
			if rErr != nil {
				return nil, rErr
			}
		}
		if rsaRecord == "" || edRecord == "" {
			var genErr error
			rsaRecord, edRecord, genErr = generateNativeDKIMKeypairs(rsaKeyFile, edKeyFile)
			if genErr != nil {
				return nil, genErr
			}
		}
	}

	if err := os.Chmod(rsaKeyFile, 0640); err != nil { // #nosec G302 -- _rspamd group read required
		return nil, fmt.Errorf("failed to chmod RSA key: %w", err)
	}
	if err := os.Chmod(edKeyFile, 0640); err != nil { // #nosec G302 -- _rspamd group read required
		return nil, fmt.Errorf("failed to chmod Ed25519 key: %w", err)
	}
	ensureGroupReadablePerm(paths.DKIMKeyDir, "_rspamd")
	ensureGroupReadablePerm(rsaKeyFile, "_rspamd")
	ensureGroupReadablePerm(edKeyFile, "_rspamd")

	if err := ensureDomainRegisteredInDomainsFile(paths.PostfixDomainsFile, domainName); err != nil {
		return nil, err
	}

	if mtaSTSMode == "" {
		mtaSTSMode = "testing"
	}
	stsDir := filepath.Join(paths.MTASTSDir, domainName, ".well-known")
	if err := os.MkdirAll(stsDir, 0750); err != nil {
		return nil, err
	}
	stsBody := fmt.Sprintf("version: STSv1\nmode: %s\nmx: mail.%s\nmax_age: 86400\n", mtaSTSMode, domainName)
	if err := WriteAtomic(filepath.Join(stsDir, "mta-sts.txt"), stsBody, 0644); err != nil {
		return nil, err
	}

	return &ProvisionMailDomainResult{DKIMRSADNS: rsaRecord, DKIMEd25519DNS: edRecord}, nil
}

func generateNativeDKIMKeypairs(rsaKeyFile, edKeyFile string) (rsaTXT string, edTXT string, err error) {
	rsaPriv, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return "", "", fmt.Errorf("failed generating RSA-2048 DKIM key: %w", err)
	}
	rsaPKCS8, err := x509.MarshalPKCS8PrivateKey(rsaPriv)
	if err != nil {
		return "", "", err
	}
	rsaPEM := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: rsaPKCS8})
	if err := WriteAtomic(rsaKeyFile, string(rsaPEM), 0640); err != nil {
		return "", "", err
	}
	rsaPubDER, err := x509.MarshalPKIXPublicKey(&rsaPriv.PublicKey)
	if err != nil {
		return "", "", err
	}
	rsaTXT = "v=DKIM1; k=rsa; p=" + base64.StdEncoding.EncodeToString(rsaPubDER)

	edPub, edPriv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return "", "", fmt.Errorf("failed generating Ed25519 DKIM key: %w", err)
	}
	edPKCS8, err := x509.MarshalPKCS8PrivateKey(edPriv)
	if err != nil {
		return "", "", err
	}
	edPEM := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: edPKCS8})
	if err := WriteAtomic(edKeyFile, string(edPEM), 0640); err != nil {
		return "", "", err
	}
	edTXT = "v=DKIM1; k=ed25519; p=" + base64.StdEncoding.EncodeToString(edPub)
	return rsaTXT, edTXT, nil
}

// ensureDomainRegisteredInDomainsFile registers domainName cleanly.
func ensureDomainRegisteredInDomainsFile(domainsFile, domainName string) error {
	dom := strings.ToLower(strings.TrimSpace(domainName))
	return withMapFileLock(domainsFile, func() error {
		existing, err := readExistingMapFailClosed(domainsFile)
		if err != nil {
			return err
		}
		var kept []string
		found := false
		for raw := range strings.SplitSeq(existing, "\n") {
			trimmed := strings.TrimSpace(raw)
			if trimmed == "" {
				continue
			}
			fields := strings.Fields(trimmed)
			if len(fields) > 0 && strings.ToLower(fields[0]) == dom {
				kept = append(kept, dom+" OK")
				found = true
				continue
			}
			kept = append(kept, raw)
		}
		if !found {
			kept = append(kept, dom+" OK")
		}
		return WriteAtomic(domainsFile, strings.Join(kept, "\n")+"\n", 0644)
	})
}

func reconcilePasswdFileLines(existing, email, passwordHash string, maildir string, quotaMB uint64, active bool) string {
	var newLines []string
	found := false
	keyPrefix := email + ":"

	formattedHash := passwordHash
	extraFields := fmt.Sprintf("userdb_quota_storage_size=%dM", quotaMB)
	if !active {
		// SMS-AUD-01: suspend mailbox via {LOCKED}/nologin instead of deleting entry
		formattedHash = "{LOCKED}"
		extraFields += " nologin"
	} else if !strings.HasPrefix(formattedHash, "{") {
		formattedHash = "{ARGON2ID}" + formattedHash
	}
	entry := fmt.Sprintf("%s:%s:%d:%d::%s::%s", email, formattedHash, VmailUID, VmailGID, maildir, extraFields)

	for raw := range strings.SplitSeq(existing, "\n") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		if strings.HasPrefix(strings.ToLower(trimmed), strings.ToLower(keyPrefix)) {
			newLines = append(newLines, entry)
			found = true
			continue
		}
		newLines = append(newLines, raw)
	}
	if !found {
		newLines = append(newLines, entry)
	}
	return rebuildBarePasswdAliases(strings.Join(newLines, "\n") + "\n")
}

// rebuildBarePasswdAliases adds unambiguous `local_part:...::user=email` lines so
// IMAP/SMTP/POP3 clients can log in with bare usernames without breaking multi-domain uniqueness.
func rebuildBarePasswdAliases(content string) string {
	type canonicalEntry struct {
		localPart   string
		email       string
		hash        string
		uidGidHome  string
		extraFields string
		line        string
	}
	var canonical []canonicalEntry
	localCounts := make(map[string]int)

	for raw := range strings.SplitSeq(content, "\n") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		fields := strings.SplitN(trimmed, ":", 8)
		userKey := strings.ToLower(strings.TrimSpace(fields[0]))
		atIdx := strings.Index(userKey, "@")
		if atIdx <= 0 {
			// Bare alias lines are regenerated below strictly from surviving canonical entries.
			continue
		}
		if len(fields) < 8 {
			canonical = append(canonical, canonicalEntry{line: trimmed})
			continue
		}
		lp := userKey[:atIdx]
		canonical = append(canonical, canonicalEntry{
			localPart:   lp,
			email:       userKey,
			hash:        fields[1],
			uidGidHome:  strings.Join(fields[2:7], ":"),
			extraFields: fields[7],
			line:        trimmed,
		})
		if fields[1] != "{LOCKED}" && !strings.Contains(fields[7], "nologin") {
			localCounts[lp]++
		}
	}

	out := make([]string, 0, len(canonical)*2)
	for _, c := range canonical {
		out = append(out, c.line)
	}
	for _, c := range canonical {
		if c.email == "" || c.hash == "{LOCKED}" || strings.Contains(c.extraFields, "nologin") {
			continue
		}
		if localCounts[c.localPart] == 1 {
			extra := "user=" + c.email
			if trimmedExtra := strings.TrimSpace(c.extraFields); trimmedExtra != "" {
				extra += " " + trimmedExtra
			}
			out = append(out, fmt.Sprintf("%s:%s:%s:%s", c.localPart, c.hash, c.uidGidHome, extra))
		}
	}
	if len(out) == 0 {
		return ""
	}
	return strings.Join(out, "\n") + "\n"
}

func reconcileVirtualMailboxMapLines(existing, email, domainName, localPart string, _ bool) string {
	var newLines []string
	found := false
	maildirRel := fmt.Sprintf("%s/%s/", domainName, localPart)
	entry := fmt.Sprintf("%s\t%s", email, maildirRel)

	for raw := range strings.SplitSeq(existing, "\n") {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		fields := strings.Fields(trimmed)
		if len(fields) > 0 && strings.EqualFold(fields[0], email) {
			newLines = append(newLines, entry)
			found = true
			continue
		}
		newLines = append(newLines, raw)
	}
	if !found {
		newLines = append(newLines, entry)
	}
	return strings.Join(newLines, "\n") + "\n"
}

// SyncMailboxWithPaths atomically syncs Dovecot users + Postfix virtual_mailbox_maps using fail-closed reads & flock (SMS-AUD-01).
func SyncMailboxWithPaths(ctx context.Context, paths MailMapPaths, cfg MailboxSyncConfig) error {
	if err := ValidateDomain(cfg.DomainName); err != nil {
		return err
	}
	if err := ValidateLocalPart(cfg.LocalPart); err != nil {
		return err
	}
	if strings.ContainsAny(cfg.PasswordHash, ":\r\n\x00") || (cfg.Active && strings.TrimSpace(cfg.PasswordHash) == "") {
		return errors.New("invalid or empty password hash")
	}

	dom := strings.ToLower(strings.TrimSpace(cfg.DomainName))
	lp := strings.ToLower(strings.TrimSpace(cfg.LocalPart))
	email := fmt.Sprintf("%s@%s", lp, dom)
	maildir := filepath.Join(paths.VmailBaseDir, dom, lp)

	if err := withMapFileLock(paths.DovecotUsersFile, func() error {
		existing, err := readExistingMapFailClosed(paths.DovecotUsersFile)
		if err != nil {
			return err
		}
		rendered := reconcilePasswdFileLines(existing, email, cfg.PasswordHash, maildir, cfg.QuotaMB, cfg.Active)
		if wErr := WriteAtomic(paths.DovecotUsersFile, rendered, 0640); wErr != nil {
			return wErr
		}
		ensureDovecotReadablePerm(paths.DovecotUsersFile)
		return nil
	}); err != nil {
		return err
	}

	postmap := activePostmapBin()
	if err := withMapFileLock(paths.PostfixMailboxMap, func() error {
		existing, err := readExistingMapFailClosed(paths.PostfixMailboxMap)
		if err != nil {
			return err
		}
		rendered := reconcileVirtualMailboxMapLines(existing, email, dom, lp, cfg.Active)
		if err := WriteAtomic(paths.PostfixMailboxMap, rendered, 0644); err != nil {
			return err
		}
		if !paths.SkipExternalReload {
			if _, statErr := os.Stat(postmap); statErr == nil {
				if _, pErr := execsafe.RunDirect(ctx, 10*time.Second, postmap, paths.PostfixMailboxMap); pErr != nil {
					return pErr
				}
			}
		}
		return nil
	}); err != nil {
		return err
	}

	if cfg.Active {
		domDir := filepath.Join(paths.VmailBaseDir, dom)
		if err := os.MkdirAll(domDir, 0750); err != nil {
			return err
		}
		for _, base := range []string{maildir, filepath.Join(maildir, "Maildir")} {
			for _, sub := range []string{"cur", "new", "tmp"} {
				if err := os.MkdirAll(filepath.Join(base, sub), 0700); err != nil {
					return err
				}
			}
		}
		if os.Geteuid() == 0 && !paths.SkipExternalReload {
			if _, err := execsafe.RunDirect(ctx, 10*time.Second, "/usr/bin/chown", "-R", "5000:5000", domDir); err != nil {
				return err
			}
		}
	}

	if !paths.SkipExternalReload {
		doveadm := activeDoveadmBin()
		if _, statErr := os.Stat(doveadm); statErr == nil {
			_, _ = execsafe.RunDirect(ctx, 10*time.Second, doveadm, actionReload)
		}
	}
	return nil
}

// SyncMailAliasWithPaths atomically updates Postfix virtual aliases with fail-closed reads & flock (SMS-AUD-01).
func SyncMailAliasWithPaths(ctx context.Context, paths MailMapPaths, domainName, sourceLocalPart string, destinationEmails []string, active bool) error {
	if err := ValidateDomain(domainName); err != nil {
		return err
	}
	if err := ValidateLocalPart(sourceLocalPart); err != nil {
		return err
	}
	for _, dest := range destinationEmails {
		if dest == "" || strings.ContainsAny(dest, " \t,\r\n\x00") || !strings.Contains(dest, "@") {
			return fmt.Errorf("invalid destination email %q", dest)
		}
	}

	dom := strings.ToLower(strings.TrimSpace(domainName))
	sourceEmail := fmt.Sprintf("%s@%s", strings.ToLower(strings.TrimSpace(sourceLocalPart)), dom)
	destinations := strings.Join(destinationEmails, ",")
	entry := fmt.Sprintf("%s\t%s", sourceEmail, destinations)

	return withMapFileLock(paths.PostfixVirtualFile, func() error {
		existing, err := readExistingMapFailClosed(paths.PostfixVirtualFile)
		if err != nil {
			return err
		}
		var newLines []string
		found := false
		includeEntry := active && destinations != ""
		for raw := range strings.SplitSeq(existing, "\n") {
			trimmed := strings.TrimSpace(raw)
			if trimmed == "" {
				continue
			}
			fields := strings.Fields(trimmed)
			if len(fields) > 0 && strings.EqualFold(fields[0], sourceEmail) {
				if includeEntry {
					newLines = append(newLines, entry)
				}
				found = true
				continue
			}
			newLines = append(newLines, raw)
		}
		if includeEntry && !found {
			newLines = append(newLines, entry)
		}
		out := ""
		if len(newLines) > 0 {
			out = strings.Join(newLines, "\n") + "\n"
		}
		if err := WriteAtomic(paths.PostfixVirtualFile, out, 0644); err != nil {
			return err
		}
		if !paths.SkipExternalReload {
			postmap := activePostmapBin()
			if _, statErr := os.Stat(postmap); statErr == nil {
				_, err = execsafe.RunDirect(ctx, 15*time.Second, postmap, paths.PostfixVirtualFile)
				return err
			}
		}
		return nil
	})
}

// DeleteMailDomainResourcesWithPaths removes ONLY exact domain entries without sibling-domain clobber (SMS-AUD-02).
func DeleteMailDomainResourcesWithPaths(ctx context.Context, paths MailMapPaths, domainName string) error {
	if err := ValidateDomain(domainName); err != nil {
		return err
	}
	dom := strings.ToLower(strings.TrimSpace(domainName))

	if err := withMapFileLock(paths.DovecotUsersFile, func() error {
		raw, err := readExistingMapFailClosed(paths.DovecotUsersFile)
		if err != nil {
			return err
		}
		if raw == "" {
			return nil
		}
		if wErr := WriteAtomic(paths.DovecotUsersFile, rebuildBarePasswdAliases(removeDomainEntriesFromPasswd(raw, dom)), 0640); wErr != nil {
			return wErr
		}
		ensureDovecotReadablePerm(paths.DovecotUsersFile)
		return nil
	}); err != nil {
		return err
	}

	if err := withMapFileLock(paths.PostfixVirtualFile, func() error {
		raw, err := readExistingMapFailClosed(paths.PostfixVirtualFile)
		if err != nil {
			return err
		}
		if raw == "" {
			return nil
		}
		return WriteAtomic(paths.PostfixVirtualFile, removeDomainEntriesFromVirtualMap(raw, dom), 0644)
	}); err != nil {
		return err
	}

	if err := withMapFileLock(paths.PostfixDomainsFile, func() error {
		raw, err := readExistingMapFailClosed(paths.PostfixDomainsFile)
		if err != nil {
			return err
		}
		if raw == "" {
			return nil
		}
		return WriteAtomic(paths.PostfixDomainsFile, removeDomainEntriesFromDomainsFile(raw, dom), 0644)
	}); err != nil {
		return err
	}

	if err := withMapFileLock(paths.PostfixMailboxMap, func() error {
		raw, err := readExistingMapFailClosed(paths.PostfixMailboxMap)
		if err != nil {
			return err
		}
		if raw == "" {
			return nil
		}
		return WriteAtomic(paths.PostfixMailboxMap, removeDomainEntriesFromVirtualMap(raw, dom), 0644)
	}); err != nil {
		return err
	}

	if !paths.SkipExternalReload {
		postmap := activePostmapBin()
		if _, statErr := os.Stat(postmap); statErr == nil {
			_, _ = execsafe.RunDirect(ctx, 10*time.Second, postmap, paths.PostfixVirtualFile)
			_, _ = execsafe.RunDirect(ctx, 10*time.Second, postmap, paths.PostfixMailboxMap)
		}
		doveadm := activeDoveadmBin()
		if _, statErr := os.Stat(doveadm); statErr == nil {
			_, _ = execsafe.RunDirect(ctx, 10*time.Second, doveadm, actionReload)
		}
	}

	removeDirWithin(paths.VmailBaseDir, dom)
	removeDirWithin(paths.MTASTSDir, dom)
	if dkimMatches, err := filepath.Glob(filepath.Join(paths.DKIMKeyDir, dom+".*.key")); err == nil {
		for _, m := range dkimMatches {
			_ = os.Remove(m)
		}
	}
	return nil
}

func removeDirWithin(baseDir, targetName string) {
	if strings.TrimSpace(baseDir) == "" || strings.TrimSpace(targetName) == "" {
		return
	}
	dirPath := filepath.Clean(filepath.Join(baseDir, targetName))
	if filepath.Dir(dirPath) == filepath.Clean(baseDir) && filepath.Base(dirPath) == targetName {
		_ = os.RemoveAll(dirPath)
	}
}

func extractDKIMRecord(output string) string {
	for line := range strings.SplitSeq(output, "\n") {
		trimmed := strings.TrimSpace(line)
		if strings.Contains(trimmed, dkimRecordPrefix) {
			return strings.Trim(trimmed, `";`)
		}
	}
	return strings.TrimSpace(output)
}

// RBLResolverOverride allows offline deterministic unit tests without requiring a live socket on 127.0.0.1:53.
var RBLResolverOverride threatintel.DNSLookup

// CheckRBLStatus queries Unbound-pinned DNSBL providers concurrently and filters Spamhaus diagnostic codes (SMS-GW-05).
func CheckRBLStatus(ctx context.Context, serverIP string) (bool, []RBLListing, error) {
	rep, err := CheckRBLStatusWithOptions(ctx, serverIP, "", nil)
	if err != nil {
		return false, nil, err
	}
	results := make([]RBLListing, 0, len(rep.Results))
	for _, r := range rep.Results {
		results = append(results, RBLListing{
			Provider: r.Provider,
			Listed:   r.Listed,
			Detail:   r.Detail,
		})
	}
	return rep.Clean, results, nil
}

// CheckRBLStatusWithOptions returns detailed concurrent multi-RBL telemetry with optional Spamhaus DQS key support.
func CheckRBLStatusWithOptions(ctx context.Context, serverIP, dqsKey string, zones []string) (threatintel.RBLReport, error) {
	trimmed := strings.TrimSpace(serverIP)
	if trimmed != "" {
		ip := net.ParseIP(trimmed)
		if ip == nil {
			return threatintel.RBLReport{}, fmt.Errorf("invalid IP address: %q", serverIP)
		}
		if !netfetch.IsPublicIP(ip) {
			return threatintel.RBLReport{}, fmt.Errorf("refusing RBL check on non-public IP address: %q", serverIP)
		}
	}
	resolver := RBLResolverOverride
	if resolver == nil {
		resolver = threatintel.NewUnboundResolver("127.0.0.1:53")
	}
	if len(zones) == 0 {
		zones = activeRBLProviders
	}
	return threatintel.CheckIPAcrossRBLs(ctx, resolver, trimmed, dqsKey, zones)
}
