/*
 * client.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package agentclient

import (
	"fmt"
	"sync"

	agentv1 "github.com/alsyundawy/SparkMailServer/backend/gen/agent/v1"
	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/server"
	"google.golang.org/grpc"
)

// Client manages the gRPC UNIX domain socket connection to sparkmail-agent.
type Client struct {
	socketPath string
	mu         sync.Mutex
	conn       *grpc.ClientConn
	rpc        agentv1.SystemAgentServiceClient
}

// NewClient returns an initialized UNIX socket agent client (connection established lazily or via Service()).
func NewClient(socketPath string) *Client {
	return &Client{socketPath: socketPath}
}

// Service returns the SystemAgentServiceClient over unix:// peer-credential transport.
func (c *Client) Service() (agentv1.SystemAgentServiceClient, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.rpc != nil {
		return c.rpc, nil
	}
	conn, err := grpc.NewClient("unix://"+c.socketPath, grpc.WithTransportCredentials(server.NewPeerCreds()))
	if err != nil {
		return nil, fmt.Errorf("failed creating gRPC agent client for %s: %w", c.socketPath, err)
	}
	c.conn = conn
	c.rpc = agentv1.NewSystemAgentServiceClient(conn)
	return c.rpc, nil
}

// Close closes the underlying gRPC UNIX socket connection.
func (c *Client) Close() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.conn != nil {
		err := c.conn.Close()
		c.conn = nil
		c.rpc = nil
		return err
	}
	return nil
}
