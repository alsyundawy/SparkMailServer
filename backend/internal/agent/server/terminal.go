/*
 * terminal.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package server

import (
	"fmt"
	"io"
	"os"
	"os/exec"
	"sync"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/creack/pty"
)

var allowedTerminalShells = []string{
	"/usr/local/bin/bash",
	"/bin/bash",
	"/bin/sh",
}

func resolveAllowedShell() string {
	for _, sh := range allowedTerminalShells {
		if st, err := os.Stat(sh); err == nil && !st.IsDir() {
			return sh
		}
	}
	return "/bin/sh"
}

// OpenTerminal spawns an isolated root-level PTY shell stream with allowlisted shell resolution & terminal resize.
func (s *AgentServer) OpenTerminal(stream agentv1.SystemAgentService_OpenTerminalServer) error {
	if _, err := ExtractVerifiedPeerUID(stream.Context()); err != nil {
		return err
	}
	sh := resolveAllowedShell()
	cmd := exec.CommandContext(stream.Context(), sh, "-l") // #nosec G204 -- strict allowlisted shell binary
	cmd.Env = []string{
		"PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
		"TERM=xterm-256color",
		"LANG=C.UTF-8",
	}

	ptmx, err := pty.Start(cmd)
	if err != nil {
		return fmt.Errorf("failed starting PTY shell: %w", err)
	}
	defer func() {
		_ = ptmx.Close()
		if cmd.Process != nil {
			_ = cmd.Process.Kill()
		}
		_ = cmd.Wait()
	}()

	var wg sync.WaitGroup
	wg.Add(1)
	errCh := make(chan error, 2)

	go func() {
		defer wg.Done()
		buf := make([]byte, 4096)
		for {
			n, rErr := ptmx.Read(buf)
			if n > 0 {
				if sErr := stream.Send(&agentv1.OpenTerminalResponse{Data: append([]byte(nil), buf[:n]...)}); sErr != nil {
					errCh <- sErr
					return
				}
			}
			if rErr != nil {
				if rErr != io.EOF {
					errCh <- rErr
				}
				return
			}
		}
	}()

	for {
		req, rErr := stream.Recv()
		if rErr == io.EOF {
			break
		}
		if rErr != nil {
			break
		}
		if req.GetResize() && req.GetRows() > 0 && req.GetCols() > 0 {
			rows := min(req.GetRows(), 500)
			cols := min(req.GetCols(), 500)
			_ = pty.Setsize(ptmx, &pty.Winsize{
				Rows: uint16(rows), // #nosec G115 -- clamped <= 500
				Cols: uint16(cols), // #nosec G115 -- clamped <= 500
			})
			continue
		}
		if len(req.GetData()) > 0 {
			if _, wErr := ptmx.Write(req.GetData()); wErr != nil {
				break
			}
		}
	}

	_ = ptmx.Close()
	wg.Wait()
	return nil
}
