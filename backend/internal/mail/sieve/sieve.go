/*
 * sieve.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package sieve

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/execsafe"
)

const (
	DefaultVmailUID uint32 = 5000
	DefaultVmailGID uint32 = 5000
	sievecBinOpt           = "/opt/sparkmail/dovecot/bin/sievec"
	sievecBinSys           = "/usr/bin/sievec"
)

func resolveSievecBinary() string {
	for _, candidate := range []string{sievecBinOpt, sievecBinSys} {
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	return ""
}

var safeScriptNameRegex = regexp.MustCompile(`^[a-zA-Z0-9_-]{1,64}$`)

// DotStuffTextBlock enforces RFC 5228 Section 2.4.2 dot-stuffing on multiline Sieve text: literals
// so user-controlled "\n.\n;\nredirect ..." payloads cannot break out of text: blocks (CWE-94).
func DotStuffTextBlock(body string) string {
	normalized := strings.ReplaceAll(body, "\r\n", "\n")
	normalized = strings.ReplaceAll(normalized, "\r", "\n")
	lines := strings.Split(normalized, "\n")
	for i, line := range lines {
		if strings.HasPrefix(line, ".") {
			lines[i] = "." + line
		}
	}
	return strings.Join(lines, "\n")
}

// SanitizeQuotedHeader strips line breaks, NUL bytes, and escapes quotes/backslashes for Sieve string literals.
func SanitizeQuotedHeader(input string) string {
	clean := strings.NewReplacer("\r\n", " ", "\r", " ", "\n", " ", "\x00", "").Replace(input)
	clean = strings.ReplaceAll(clean, `\`, `\\`)
	clean = strings.ReplaceAll(clean, `"`, `\"`)
	return strings.TrimSpace(clean)
}

// BuildVacationScript compiles an RFC 5228 loop-safe vacation autoresponder script with dot-stuffing.
func BuildVacationScript(subject, bodyText string, daysInterval uint32) string {
	if daysInterval == 0 {
		daysInterval = 1
	}
	safeSubject := SanitizeQuotedHeader(subject)
	stuffedBody := DotStuffTextBlock(bodyText)
	return fmt.Sprintf(
		"require [\"vacation\"];\n"+
			"if allof (\n"+
			"  not header :contains \"Precedence\" [\"bulk\", \"junk\", \"list\"],\n"+
			"  not exists \"List-Unsubscribe\",\n"+
			"  not exists \"Auto-Submitted\"\n"+
			") {\n"+
			"  vacation\n"+
			"    :days %d\n"+
			"    :subject \"%s\"\n"+
			"text:\n%s\n.\n;\n"+
			"}\n",
		daysInterval,
		safeSubject,
		stuffedBody,
	)
}

// SieveWriteInput encapsulates validated Sieve deployment targets and non-root execution identity.
type SieveWriteInput struct {
	VmailBaseDir  string
	DomainName    string
	LocalPart     string
	ScriptName    string
	ScriptContent string
	UID           uint32
	GID           uint32
}

func validateSieveWriteInput(in SieveWriteInput) error {
	if in.UID < 2000 || in.GID < 2000 {
		return fmt.Errorf("security violation: sieve compilation requires non-root UID/GID >= 2000 (got %d:%d)", in.UID, in.GID)
	}
	if !safeScriptNameRegex.MatchString(in.ScriptName) {
		return fmt.Errorf("invalid sieve script name %q", in.ScriptName)
	}
	if strings.ContainsAny(in.DomainName+in.LocalPart, "/\\\x00") || strings.Contains(in.DomainName+in.LocalPart, "..") {
		return fmt.Errorf("invalid mailbox path segments")
	}
	return nil
}

func stageWriteSieveFile(sieveDir, scriptName, scriptContent string, uid, gid uint32) (string, error) {
	if err := os.MkdirAll(sieveDir, 0750); err != nil {
		return "", fmt.Errorf("failed to ensure sieve directory: %w", err)
	}
	root, err := os.OpenRoot(sieveDir)
	if err != nil {
		return "", fmt.Errorf("failed to open sieve root: %w", err)
	}
	defer func() { _ = root.Close() }()

	sieveFile := scriptName + ".sieve"
	tmpName := fmt.Sprintf("%s.tmp.%d", sieveFile, time.Now().UnixNano())
	f, err := root.OpenFile(tmpName, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0640)
	if err != nil {
		return "", fmt.Errorf("failed to stage sieve script: %w", err)
	}
	_, wErr := f.WriteString(scriptContent)
	cErr := f.Close()
	if wErr != nil || cErr != nil {
		_ = root.Remove(tmpName)
		if wErr != nil {
			return "", wErr
		}
		return "", cErr
	}

	sievePath := filepath.Join(sieveDir, sieveFile)
	if err := os.Rename(filepath.Join(sieveDir, tmpName), sievePath); err != nil {
		_ = root.Remove(tmpName)
		return "", err
	}
	if os.Geteuid() == 0 {
		_ = os.Chown(sieveDir, int(uid), int(gid))
		_ = os.Chown(sievePath, int(uid), int(gid))
	}
	return sievePath, nil
}

func compileSieveFile(ctx context.Context, sievePath string, uid, gid uint32) error {
	sievecBinPath := resolveSievecBinary()
	if sievecBinPath == "" {
		return nil
	}
	if os.Geteuid() == 0 {
		if _, runErr := execsafe.RunAsUser(ctx, 10*time.Second, uid, gid, nil, sievecBinPath, sievePath); runErr != nil {
			return fmt.Errorf("sievec validation failed under vmail: %w", runErr)
		}
		return nil
	}
	if _, runErr := execsafe.RunDirect(ctx, 10*time.Second, sievecBinPath, sievePath); runErr != nil {
		return fmt.Errorf("sievec validation failed: %w", runErr)
	}
	return nil
}

// WriteAndCompileMailboxSieve atomically writes a Sieve script, assigns vmail ownership,
// and compiles it with sievec under the non-root vmail UID/GID (SMS-AUD-03).
func WriteAndCompileMailboxSieve(ctx context.Context, in SieveWriteInput) (string, error) {
	if err := validateSieveWriteInput(in); err != nil {
		return "", err
	}
	sieveDir := filepath.Join(filepath.Clean(in.VmailBaseDir), in.DomainName, in.LocalPart, "sieve")
	sievePath, err := stageWriteSieveFile(sieveDir, in.ScriptName, in.ScriptContent, in.UID, in.GID)
	if err != nil {
		return "", err
	}
	if err := compileSieveFile(ctx, sievePath, in.UID, in.GID); err != nil {
		return "", err
	}
	return sievePath, nil
}
