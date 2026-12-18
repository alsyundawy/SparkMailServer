/*
 * terminal.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package server

import (
	"context"
	"errors"
	"io"
	"os"
	"os/exec"

	"github.com/creack/pty"
	agentv1 "mail-hostname/backend/gen/agent/v1"
)

const (
	defaultBashShell  = "/bin/bash"
	defaultPOSIXShell = "/bin/sh"
)

func resolveHostLoginShell() string {
	candidates := []string{
		"/usr/local/bin/bash",
		defaultBashShell,
		"/usr/bin/bash",
		defaultPOSIXShell,
	}
	for _, candidate := range candidates {
		if st, err := os.Stat(candidate); err == nil && !st.IsDir() {
			return candidate
		}
	}
	return defaultPOSIXShell
}

func resolveRootHome() string {
	if st, err := os.Stat("/root"); err == nil && st.IsDir() {
		if _, rErr := os.ReadDir("/root"); rErr == nil {
			return "/root"
		}
	}
	return "/"
}

func buildRootShellCommand(ctx context.Context, shell string) *exec.Cmd {
	var selected string
	switch shell {
	case "/usr/local/bin/bash", defaultBashShell, "/usr/bin/bash", defaultPOSIXShell:
		selected = shell
	default:
		selected = defaultBashShell
	}
	homeDir := resolveRootHome()
	cmd := exec.CommandContext(ctx, selected, "-l") // #nosec G204 -- allowlisted host login shell for superadmin root PTY # nosemgrep: go.lang.security.audit.dangerous-exec-command.dangerous-exec-command
	cmd.Dir = homeDir
	cmd.Env = []string{
		"TERM=xterm-256color",
		"HOME=" + homeDir,
		"USER=root",
		"LOGNAME=root",
		"SHELL=" + selected,
		"PATH=/opt/sparkmail/postfix/sbin:/opt/sparkmail/dovecot/bin:/opt/sparkmail/rspamd/bin:/opt/sparkmail/unbound/sbin:/opt/sparkmail/restic/bin:/opt/sparkmail/nginx/sbin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
		"LANG=C.UTF-8",
		"LC_ALL=C.UTF-8",
	}
	return cmd
}

func pumpPTYToGRPC(ptmx *os.File, stream agentv1.SystemAgentService_OpenTerminalServer) error {
	buf := make([]byte, 4096)
	for {
		n, rErr := ptmx.Read(buf)
		if n > 0 {
			payload := make([]byte, n)
			copy(payload, buf[:n])
			if sErr := stream.Send(&agentv1.OpenTerminalResponse{Data: payload}); sErr != nil {
				return sErr
			}
		}
		if rErr != nil {
			if errors.Is(rErr, io.EOF) {
				return nil
			}
			return rErr
		}
	}
}

func pumpGRPCToPTY(ptmx *os.File, stream agentv1.SystemAgentService_OpenTerminalServer) error {
	for {
		in, rErr := stream.Recv()
		if rErr != nil {
			return rErr
		}
		if in.GetResize() && in.GetCols() > 0 && in.GetRows() > 0 {
			_ = pty.Setsize(ptmx, &pty.Winsize{
				Cols: uint16(min(in.GetCols(), 65535)), // #nosec G115 -- clamped to uint16 max
				Rows: uint16(min(in.GetRows(), 65535)), // #nosec G115 -- clamped to uint16 max
			})
			continue
		}
		if data := in.GetData(); len(data) > 0 {
			if _, wErr := ptmx.Write(data); wErr != nil {
				return wErr
			}
		}
	}
}

// OpenTerminal spawns an unrestricted root login PTY session bridged over gRPC to authenticated superadmin WebSocket operators.
func (s *AgentServer) OpenTerminal(stream agentv1.SystemAgentService_OpenTerminalServer) error {
	if _, err := ExtractVerifiedPeerUID(stream.Context()); err != nil {
		return err
	}
	ctx, cancel := context.WithCancel(stream.Context())
	defer cancel()

	cmd := buildRootShellCommand(ctx, resolveHostLoginShell())
	ptmx, err := pty.Start(cmd)
	if err != nil {
		return err
	}
	defer func() {
		_ = ptmx.Close()
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
	}()

	ptyDone := make(chan error, 1)
	recvDone := make(chan error, 1)

	go func() { ptyDone <- pumpPTYToGRPC(ptmx, stream) }()
	go func() { recvDone <- pumpGRPCToPTY(ptmx, stream) }()

	select {
	case <-ctx.Done():
		return nil
	case err := <-ptyDone:
		cancel()
		return err
	case err := <-recvDone:
		cancel()
		if errors.Is(err, io.EOF) {
			return nil
		}
		return err
	}
}
