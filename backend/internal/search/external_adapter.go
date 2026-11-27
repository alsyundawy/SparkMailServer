/*
 * external_adapter.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package search

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// ExternalSearchClient is an optional Meilisearch/Tantivy adapter disabled cleanly when unset.
type ExternalSearchClient interface {
	IndexDocument(ctx context.Context, indexName string, doc map[string]any) error
	Query(ctx context.Context, indexName, q string, limit int) ([]string, error)
}

type MeilisearchAdapter struct {
	Endpoint string
	APIKey   string
	Client   *http.Client
}

func NewMeilisearchAdapter(endpoint, apiKey string) (*MeilisearchAdapter, error) {
	trimmed := strings.TrimRight(strings.TrimSpace(endpoint), "/")
	if !strings.HasPrefix(trimmed, "http://127.0.0.1") && !strings.HasPrefix(trimmed, "https://") {
		return nil, fmt.Errorf("external search endpoint must use loopback or HTTPS (%q)", endpoint)
	}
	return &MeilisearchAdapter{
		Endpoint: trimmed,
		APIKey:   apiKey,
		Client:   &http.Client{Timeout: 5 * time.Second},
	}, nil
}

func (m *MeilisearchAdapter) IndexDocument(ctx context.Context, indexName string, doc map[string]any) error {
	body, err := json.Marshal([]map[string]any{doc})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, m.Endpoint+"/indexes/"+indexName+"/documents", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if m.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+m.APIKey)
	}
	resp, err := m.Client.Do(req) // #nosec G704 -- configured loopback/HTTPS Meilisearch endpoint
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("meilisearch index status %d", resp.StatusCode)
	}
	return nil
}

func (m *MeilisearchAdapter) Query(ctx context.Context, indexName, q string, limit int) ([]string, error) {
	payload, _ := json.Marshal(map[string]any{"q": q, "limit": limit})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, m.Endpoint+"/indexes/"+indexName+"/search", bytes.NewReader(payload))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if m.APIKey != "" {
		req.Header.Set("Authorization", "Bearer "+m.APIKey)
	}
	resp, err := m.Client.Do(req) // #nosec G704 -- configured loopback/HTTPS Meilisearch endpoint
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if err != nil {
		return nil, err
	}
	var parsed struct {
		Hits []struct {
			ID string `json:"id"`
		} `json:"hits"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, err
	}
	ids := make([]string, 0, len(parsed.Hits))
	for _, h := range parsed.Hits {
		ids = append(ids, h.ID)
	}
	return ids, nil
}
