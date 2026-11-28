/*
 * mail_antispam.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package drivers

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/mail"
	"net/textproto"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

const (
	vmailQuarantineDir = "/var/vmail/quarantine"
	quarantineMetaExt  = ".meta.json"
	rspamdMapsDir      = "/etc/rspamd/maps.d"
	releaseSMTPAddr    = "127.0.0.1:10025"
)

var quarantineIDRegex = regexp.MustCompile(`^[a-zA-Z0-9._-]{4,96}$`)

// SyncCatchallAlias updates the catch-all entry for domain using fail-closed map reads and flock (SMS-AUD-01).
func SyncCatchallAlias(ctx context.Context, paths MailMapPaths, domainName, targetEmail string) error {
	if err := ValidateDomain(domainName); err != nil {
		return err
	}
	dom := strings.ToLower(strings.TrimSpace(domainName))
	target := strings.ToLower(strings.TrimSpace(targetEmail))
	if target != "" {
		parsed, err := mail.ParseAddress(target)
		if err != nil || strings.ContainsAny(parsed.Address, "\r\n\t \x00") {
			return fmt.Errorf("invalid catchall target address %q", targetEmail)
		}
		target = parsed.Address
	}

	lhs := "@" + dom
	return withMapFileLock(paths.PostfixVirtualFile, func() error {
		existing, err := readExistingMapFailClosed(paths.PostfixVirtualFile)
		if err != nil {
			return err
		}
		var kept []string
		for raw := range strings.SplitSeq(existing, "\n") {
			trimmed := strings.TrimSpace(raw)
			if trimmed == "" {
				continue
			}
			fields := strings.Fields(trimmed)
			if len(fields) > 0 && strings.EqualFold(fields[0], lhs) {
				continue
			}
			kept = append(kept, raw)
		}
		if target != "" {
			kept = append(kept, lhs+"\t"+target)
		}
		out := ""
		if len(kept) > 0 {
			out = strings.Join(kept, "\n") + "\n"
		}
		if err := WriteAtomic(paths.PostfixVirtualFile, out, 0644); err != nil {
			return err
		}
		if !paths.SkipExternalReload {
			postmap := activePostmapBin()
			if _, err := os.Stat(postmap); err == nil {
				_, _ = execsafe.RunDirect(ctx, 10*time.Second, postmap, paths.PostfixVirtualFile)
			}
		}
		return nil
	})
}

func resolveRspamdPassword() string {
	if p := strings.TrimSpace(os.Getenv("RSPAMD_CONTROLLER_PASSWORD")); p != "" {
		return p
	}
	if raw, err := os.ReadFile("/etc/sparkmail/rspamd-controller.pass"); err == nil {
		if p := strings.TrimSpace(string(raw)); p != "" {
			return p
		}
	}
	return ""
}

func rspamdLoopbackGet(ctx context.Context, path string) ([]byte, error) {
	if !strings.HasPrefix(path, "/") {
		return nil, fmt.Errorf("invalid rspamd loopback path")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1:11334"+path, nil)
	if err != nil {
		return nil, err
	}
	if pass := resolveRspamdPassword(); pass != "" {
		req.Header.Set("Password", pass)
	}
	client := &http.Client{
		Timeout: 4 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error {
			return http.ErrUseLastResponse
		},
	}
	resp, err := client.Do(req) // #nosec G107 -- strictly fixed loopback URL 127.0.0.1:11334
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("rspamd controller HTTP %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 4<<20))
}

// GetRspamdStats queries loopback Rspamd controller statistics cleanly without duplicate assignments (SMS-AUD-10).
func GetRspamdStats(ctx context.Context) (*agentv1.GetRspamdStatsResponse, error) {
	out := &agentv1.GetRspamdStatsResponse{
		Success: true,
		Message: "telemetry sampled",
	}
	raw, err := rspamdLoopbackGet(ctx, "/stat")
	if err != nil {
		out.Message = "rspamd controller offline: " + err.Error()
		return out, nil
	}
	var st struct {
		Scanned uint64            `json:"scanned"`
		Learned uint64            `json:"learned"`
		Spam    uint64            `json:"spam_count"`
		Ham     uint64            `json:"ham_count"`
		Actions map[string]uint64 `json:"actions"`
	}
	if err := json.Unmarshal(raw, &st); err == nil {
		out.Scanned = st.Scanned
		out.Learned = st.Learned
		out.SpamCount = st.Spam
		out.HamCount = st.Ham
		for k, v := range st.Actions {
			out.Actions = append(out.Actions, &agentv1.RspamdActionCounter{Action: k, Count: v})
		}
	}
	return out, nil
}

// InjectReleasedMessageLoopback delivers a released message directly into the non-milter Postfix re-injection
// listener (127.0.0.1:10025) so released quarantine messages never enter a Rspamd re-scan loop (SMS-AUD-05).
func InjectReleasedMessageLoopback(ctx context.Context, addr string, sender string, recipient string, rawEml []byte) error {
	if strings.TrimSpace(addr) == "" {
		addr = releaseSMTPAddr
	}
	parsedRcpt, err := mail.ParseAddress(strings.TrimSpace(recipient))
	if err != nil || strings.ContainsAny(parsedRcpt.Address, "\r\n\x00") {
		return fmt.Errorf("invalid release recipient %q", recipient)
	}
	cleanSender := ""
	if strings.TrimSpace(sender) != "" {
		parsedSender, sErr := mail.ParseAddress(strings.TrimSpace(sender))
		if sErr == nil && !strings.ContainsAny(parsedSender.Address, "\r\n\x00") {
			cleanSender = parsedSender.Address
		}
	}

	dialer := &net.Dialer{Timeout: 5 * time.Second}
	conn, err := dialer.DialContext(ctx, "tcp", addr)
	if err != nil {
		return fmt.Errorf("loopback non-milter delivery unavailable on %s: %w", addr, err)
	}
	defer func() { _ = conn.Close() }()
	_ = conn.SetDeadline(time.Now().Add(15 * time.Second))

	tp := textproto.NewConn(conn)
	defer func() { _ = tp.Close() }()

	if _, _, err := tp.ReadResponse(220); err != nil {
		return fmt.Errorf("smtp greeting failed: %w", err)
	}
	for _, cmd := range []struct {
		line string
		code int
	}{
		{"EHLO localhost", 250},
		{fmt.Sprintf("MAIL FROM:<%s>", cleanSender), 250},
		{fmt.Sprintf("RCPT TO:<%s>", parsedRcpt.Address), 250},
		{"DATA", 354},
	} {
		if _, err := tp.Cmd("%s", cmd.line); err != nil {
			return err
		}
		if _, _, err := tp.ReadResponse(cmd.code); err != nil {
			return fmt.Errorf("smtp command %q rejected: %w", cmd.line, err)
		}
	}

	dw := tp.DotWriter()
	headerLine := "X-SparkMail-Released: true\r\n"
	if _, err := dw.Write([]byte(headerLine)); err != nil {
		return err
	}
	normalized := strings.ReplaceAll(strings.ReplaceAll(string(rawEml), "\r\n", "\n"), "\n", "\r\n")
	if _, err := io.Copy(dw, bufio.NewReader(strings.NewReader(normalized))); err != nil {
		return err
	}
	if err := dw.Close(); err != nil {
		return err
	}
	if _, _, err := tp.ReadResponse(250); err != nil {
		return fmt.Errorf("smtp DATA commit rejected: %w", err)
	}
	_, _ = tp.Cmd("QUIT")
	return nil
}

// ManageRspamdList atomically updates sender/IP allow/block multimap files for Rspamd.
func ManageRspamdList(ctx context.Context, listType string, entries []string) error {
	allowedTypes := map[string]string{
		"allow_sender": filepath.Join(rspamdMapsDir, "allow_sender.map"),
		"block_sender": filepath.Join(rspamdMapsDir, "block_sender.map"),
		"allow_ip":     filepath.Join(rspamdMapsDir, "allow_ip.map"),
		"block_ip":     filepath.Join(rspamdMapsDir, "block_ip.map"),
	}
	dest, ok := allowedTypes[strings.TrimSpace(listType)]
	if !ok {
		return fmt.Errorf("unsupported rspamd list type %q", listType)
	}
	var cleaned []string
	for _, raw := range entries {
		e := strings.ToLower(strings.TrimSpace(raw))
		if e == "" || strings.ContainsAny(e, "\r\n\t;# ") {
			continue
		}
		cleaned = append(cleaned, e)
	}
	if err := os.MkdirAll(rspamdMapsDir, 0750); err != nil {
		return err
	}
	content := strings.Join(cleaned, "\n")
	if content != "" {
		content += "\n"
	}
	if err := WriteAtomic(dest, content, 0640); err != nil {
		return err
	}
	if _, err := os.Stat("/usr/bin/systemctl"); err == nil {
		_ = reloadPreferredServiceUnit(ctx, "sparkmail-antispam", "rspamd")
	}
	return nil
}

func previewQuarantineItem(emlPath string) *agentv1.ManageRspamdQuarantineResponse {
	raw, err := os.ReadFile(emlPath) // #nosec G304 -- validated qid under vmailQuarantineDir
	if err != nil {
		return &agentv1.ManageRspamdQuarantineResponse{Success: true, Message: "metadata only"}
	}
	if len(raw) > 16384 {
		raw = raw[:16384]
	}
	return &agentv1.ManageRspamdQuarantineResponse{Success: true, PreviewText: string(raw)}
}

func releaseQuarantineItem(ctx context.Context, qid, emlPath, metaPath string) (*agentv1.ManageRspamdQuarantineResponse, error) {
	rawEml, err := os.ReadFile(emlPath) // #nosec G304
	if err != nil {
		return nil, fmt.Errorf("missing quarantined eml for %s: %w", qid, err)
	}
	metaRaw, err := os.ReadFile(metaPath) // #nosec G304
	if err != nil {
		return nil, fmt.Errorf("missing quarantine metadata for %s: %w", qid, err)
	}
	var meta struct {
		Sender    string `json:"sender"`
		Recipient string `json:"recipient"`
	}
	if err := json.Unmarshal(metaRaw, &meta); err != nil {
		return nil, err
	}
	if err := InjectReleasedMessageLoopback(ctx, releaseSMTPAddr, meta.Sender, meta.Recipient, rawEml); err != nil {
		return nil, err
	}
	_ = os.Remove(emlPath)
	_ = os.Remove(metaPath)
	return &agentv1.ManageRspamdQuarantineResponse{Success: true, Message: "released cleanly via non-milter loopback"}, nil
}

func trainQuarantineBayes(ctx context.Context, action, emlPath string) *agentv1.ManageRspamdQuarantineResponse {
	rspamc := firstAllowedBinary("/opt/sparkmail/rspamd/bin/rspamc", "/usr/bin/rspamc")
	if _, err := os.Stat(rspamc); err == nil {
		args := []string{"-h", "127.0.0.1:11334"}
		if pass := resolveRspamdPassword(); pass != "" {
			args = append(args, "-P", pass)
		}
		args = append(args, action, emlPath)
		_, _ = execsafe.RunDirect(ctx, 10*time.Second, rspamc, args...)
	}
	return &agentv1.ManageRspamdQuarantineResponse{Success: true, Message: "bayes trained"}
}

// ManageRspamdQuarantine safely lists, previews, releases (via loopback non-milter), trains, or deletes quarantine items.
func ManageRspamdQuarantine(ctx context.Context, action, domainName, qid string) (*agentv1.ManageRspamdQuarantineResponse, error) {
	dom := strings.ToLower(strings.TrimSpace(domainName))
	if dom != "" {
		if err := ValidateDomain(dom); err != nil {
			return nil, err
		}
	}
	if err := os.MkdirAll(vmailQuarantineDir, 0750); err != nil {
		return nil, err
	}
	if action == "list" {
		return listQuarantineFromSpool(dom), nil
	}
	if !quarantineIDRegex.MatchString(qid) {
		return nil, fmt.Errorf("invalid quarantine identifier %q", qid)
	}
	emlPath := filepath.Clean(filepath.Join(vmailQuarantineDir, qid+".eml"))
	metaPath := filepath.Clean(filepath.Join(vmailQuarantineDir, qid+quarantineMetaExt))
	if filepath.Dir(emlPath) != vmailQuarantineDir {
		return nil, fmt.Errorf("path traversal rejected")
	}

	switch action {
	case "preview":
		return previewQuarantineItem(emlPath), nil
	case "release":
		return releaseQuarantineItem(ctx, qid, emlPath, metaPath)
	case "learn_spam", "learn_ham":
		return trainQuarantineBayes(ctx, action, emlPath), nil
	case "delete":
		_ = os.Remove(emlPath)
		_ = os.Remove(metaPath)
		return &agentv1.ManageRspamdQuarantineResponse{Success: true, Message: "deleted"}, nil
	default:
		return nil, fmt.Errorf("unsupported quarantine action %q", action)
	}
}

func listQuarantineFromSpool(dom string) *agentv1.ManageRspamdQuarantineResponse {
	resp := &agentv1.ManageRspamdQuarantineResponse{Success: true, Message: "quarantine listed"}
	files, err := os.ReadDir(vmailQuarantineDir)
	if err != nil {
		return resp
	}
	for _, f := range files {
		if f.IsDir() || !strings.HasSuffix(f.Name(), ".eml") {
			continue
		}
		id := strings.TrimSuffix(f.Name(), ".eml")
		entry := &agentv1.RspamdQuarantineEntry{Qid: id}
		if metaRaw, mErr := os.ReadFile(filepath.Join(vmailQuarantineDir, id+quarantineMetaExt)); mErr == nil { // #nosec G304
			var m struct {
				Sender    string   `json:"sender"`
				Recipient string   `json:"recipient"`
				Subject   string   `json:"subject"`
				Score     float64  `json:"score"`
				Symbols   []string `json:"symbols"`
			}
			if json.Unmarshal(metaRaw, &m) == nil {
				entry.Sender = m.Sender
				entry.Recipient = m.Recipient
				entry.Subject = m.Subject
				entry.Score = m.Score
				entry.Symbols = m.Symbols
			}
		}
		if dom == "" || strings.HasSuffix(strings.ToLower(entry.Recipient), "@"+dom) {
			resp.Entries = append(resp.Entries, entry)
		}
	}
	return resp
}
