/*
 * peercred.go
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

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/peer"
	"google.golang.org/grpc/status"
)

// PeerAuthInfo carries verified OS kernel UID/PID credentials across UNIX domain sockets (SMS-102).
type PeerAuthInfo struct {
	UID int
	PID int
}

// AuthType identifies UNIX kernel peer credentials authentication.
func (PeerAuthInfo) AuthType() string {
	return "unix_peercred"
}

// PeerCreds implements gRPC TransportCredentials enforcing SO_PEERCRED / LOCAL_PEERCRED UID allowlisting.
type PeerCreds struct {
	AllowedUIDs map[int]bool
}

// NewPeerCreds returns transport credentials accepting only calls from the specified UIDs.
func NewPeerCreds(allowedUIDs ...int) credentials.TransportCredentials {
	allowed := make(map[int]bool, len(allowedUIDs))
	for _, u := range allowedUIDs {
		allowed[u] = true
	}
	return &PeerCreds{AllowedUIDs: allowed}
}

func (c *PeerCreds) ServerHandshake(rawConn net.Conn) (net.Conn, credentials.AuthInfo, error) {
	unixConn, ok := rawConn.(*net.UnixConn)
	if !ok {
		return nil, nil, status.Errorf(codes.PermissionDenied, "non-unix socket transport rejected")
	}
	uid, pid, err := extractPeerCredentials(unixConn)
	if err != nil {
		return nil, nil, status.Errorf(codes.PermissionDenied, "peer credential extraction failed: %v", err)
	}
	if len(c.AllowedUIDs) > 0 && !c.AllowedUIDs[uid] {
		return nil, nil, status.Errorf(codes.PermissionDenied, "unauthorized peer UID %d (PID %d)", uid, pid)
	}
	return rawConn, PeerAuthInfo{UID: uid, PID: pid}, nil
}

func (c *PeerCreds) ClientHandshake(_ context.Context, _ string, rawConn net.Conn) (net.Conn, credentials.AuthInfo, error) {
	return rawConn, PeerAuthInfo{}, nil
}

func (c *PeerCreds) Info() credentials.ProtocolInfo {
	return credentials.ProtocolInfo{SecurityProtocol: "unix_peercred"}
}

func (c *PeerCreds) Clone() credentials.TransportCredentials {
	cloned := make(map[int]bool, len(c.AllowedUIDs))
	for k, v := range c.AllowedUIDs {
		cloned[k] = v
	}
	return &PeerCreds{AllowedUIDs: cloned}
}

func (c *PeerCreds) OverrideServerName(_ string) error {
	return nil
}

// ExtractVerifiedPeerUID validates that ctx carries PeerAuthInfo authorized by AllowedUIDs.
func ExtractVerifiedPeerUID(ctx context.Context) (PeerAuthInfo, error) {
	p, ok := peer.FromContext(ctx)
	if !ok {
		return PeerAuthInfo{}, fmt.Errorf("missing gRPC peer context")
	}
	info, ok := p.AuthInfo.(PeerAuthInfo)
	if !ok {
		return PeerAuthInfo{}, fmt.Errorf("unexpected auth info type %T", p.AuthInfo)
	}
	return info, nil
}
