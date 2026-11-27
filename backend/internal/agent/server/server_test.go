/*
 * server_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package server

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/drivers"
	"github.com/alsyundawy/SparkMailServer/backend/internal/config"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func TestUnixPeerCredsAllowsSameUIDAndRejectsForeignUID(t *testing.T) {
	// Use a short socket path (< 104 chars on macOS)
	sockDir, err := os.MkdirTemp("", "sms-sock-")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = os.RemoveAll(sockDir) })
	sockPath := filepath.Join(sockDir, "a.sock")

	uid := os.Getuid()
	tmpMail := filepath.Join(sockDir, "mail")
	srv := NewAgentServer(config.ResolveDistroProfile("debian", "13"), drivers.MailMapPaths{
		DovecotUsersFile:   filepath.Join(tmpMail, "users"),
		PostfixVirtualFile: filepath.Join(tmpMail, "virtual"),
		PostfixDomainsFile: filepath.Join(tmpMail, "domains"),
		PostfixMailboxMap:  filepath.Join(tmpMail, "vmaps"),
		VmailBaseDir:       filepath.Join(tmpMail, "vmail"),
		DKIMKeyDir:         filepath.Join(tmpMail, "dkim"),
		MTASTSDir:          filepath.Join(tmpMail, "mta-sts"),
		SkipExternalReload: true,
	})

	// 1. Authorized UID succeeds
	gSrv, lis, err := ListenAndServeUnix(sockPath, []int{uid}, srv)
	if err != nil {
		t.Fatalf("ListenAndServeUnix failed: %v", err)
	}
	go func() { _ = gSrv.Serve(lis) }()

	conn, err := grpc.NewClient("unix://"+sockPath, grpc.WithTransportCredentials(NewPeerCreds()))
	if err != nil {
		t.Fatalf("grpc.NewClient failed: %v", err)
	}
	client := agentv1.NewSystemAgentServiceClient(conn)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	res, err := client.ProvisionMailDomain(ctx, &agentv1.ProvisionMailDomainRequest{
		DomainName: "peercred-test.example.org",
	})
	if err != nil || !res.GetSuccess() {
		t.Fatalf("expected authorized UID RPC to succeed, got err=%v res=%+v", err, res)
	}
	_ = conn.Close()
	gSrv.Stop()

	// 2. Foreign allowlist UID rejects connection at SO_PEERCRED / LOCAL_PEERCRED handshake
	foreignUID := uid + 12345
	gSrv2, lis2, err := ListenAndServeUnix(sockPath, []int{foreignUID}, srv)
	if err != nil {
		t.Fatalf("ListenAndServeUnix(foreign) failed: %v", err)
	}
	go func() { _ = gSrv2.Serve(lis2) }()
	defer gSrv2.Stop()

	conn2, err := grpc.NewClient("unix://"+sockPath, grpc.WithTransportCredentials(NewPeerCreds()))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn2.Close() }()
	client2 := agentv1.NewSystemAgentServiceClient(conn2)
	_, err = client2.GetSystemTelemetry(ctx, &agentv1.GetSystemTelemetryRequest{})
	if err == nil {
		t.Fatalf("expected foreign UID RPC to be rejected")
	}
	st, ok := status.FromError(err)
	if !ok || (st.Code() != codes.Unavailable && st.Code() != codes.PermissionDenied) {
		t.Fatalf("unexpected gRPC status on rejected peercred handshake: %v", err)
	}
}
