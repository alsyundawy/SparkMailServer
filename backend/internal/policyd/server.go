/*
 * server.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package policyd

import (
	"bufio"
	"context"
	"fmt"
	"log/slog"
	"net"
	"strconv"
	"strings"
	"time"
)

// Server implements Postfix smtpd_access_policy delegation over TCP (default 127.0.0.1:10031).
type Server struct {
	Engine *Engine
	Logger *slog.Logger
}

func parsePolicyBlock(attrs map[string]string) PolicyRequest {
	sz, _ := strconv.ParseInt(attrs["size"], 10, 64)
	return PolicyRequest{
		Request:           attrs["request"],
		ProtocolState:     attrs["protocol_state"],
		ClientAddress:     attrs["client_address"],
		ClientName:        attrs["client_name"],
		ReverseClientName: attrs["reverse_client_name"],
		HeloName:          attrs["helo_name"],
		Sender:            attrs["sender"],
		Recipient:         attrs["recipient"],
		Size:              sz,
		SASLUsername:      attrs["sasl_username"],
		SASLSender:        attrs["sasl_sender"],
		QueueID:           attrs["queue_id"],
	}
}

// HandleConn serves persistent Postfix policy delegation transactions on one TCP connection.
func (s *Server) HandleConn(ctx context.Context, conn net.Conn) {
	defer func() { _ = conn.Close() }()
	reader := bufio.NewReaderSize(conn, 16384)
	attrs := make(map[string]string, 16)

	for {
		if ctx.Err() != nil {
			return
		}
		_ = conn.SetReadDeadline(time.Now().Add(30 * time.Second))
		line, err := reader.ReadString('\n')
		if err != nil {
			return
		}
		trimmed := strings.TrimRight(line, "\r\n")
		if trimmed == "" {
			if len(attrs) == 0 {
				continue
			}
			req := parsePolicyBlock(attrs)
			dec := s.Engine.Evaluate(ctx, req)
			actionLine := strings.ReplaceAll(dec.Action, "\r", " ")
			actionLine = strings.ReplaceAll(actionLine, "\n", " ")

			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if _, wErr := fmt.Fprintf(conn, "action=%s\n\n", actionLine); wErr != nil {
				return
			}
			attrs = make(map[string]string, 16)
			continue
		}
		if len(attrs) >= 128 {
			continue
		}
		if k, v, ok := strings.Cut(trimmed, "="); ok {
			attrs[strings.ToLower(strings.TrimSpace(k))] = strings.TrimSpace(v)
		}
	}
}

// ListenAndServe starts the loopback Postfix policy listener and stops cleanly on ctx cancellation.
func (s *Server) ListenAndServe(ctx context.Context, network, addr string) error {
	lc := net.ListenConfig{}
	lis, err := lc.Listen(ctx, network, addr)
	if err != nil {
		return err
	}
	go func() {
		<-ctx.Done()
		_ = lis.Close()
	}()
	if s.Logger != nil {
		s.Logger.Info("sparkmail-policyd listening", "network", network, "addr", lis.Addr().String())
	}
	for {
		c, aErr := lis.Accept()
		if aErr != nil {
			if ctx.Err() != nil {
				return nil
			}
			return aErr
		}
		go s.HandleConn(ctx, c)
	}
}
