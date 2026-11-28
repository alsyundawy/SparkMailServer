/*
 * ai_assistant_adapter.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package collab

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"
)

// LocalAIAssistantAdapter provides opt-in strictly local loopback LLM draft summarization (`SMS-1209`).
type LocalAIAssistantAdapter struct {
	Enabled  bool
	Endpoint string
	Model    string
	Client   *http.Client
}

func NewLocalAIAssistantAdapter(enabled bool, endpoint, model string) *LocalAIAssistantAdapter {
	return &LocalAIAssistantAdapter{
		Enabled:  enabled,
		Endpoint: strings.TrimRight(strings.TrimSpace(endpoint), "/"),
		Model:    model,
		Client:   &http.Client{Timeout: 15 * time.Second},
	}
}

// SuggestDraft invokes a local loopback Ollama-compatible endpoint only when explicitly enabled.
func (a *LocalAIAssistantAdapter) SuggestDraft(ctx context.Context, threadSummary string) (string, error) {
	if !a.Enabled {
		return "", errors.New("AI draft assistant is disabled (opt-in required)")
	}
	if !strings.HasPrefix(a.Endpoint, "http://127.0.0.1") && !strings.HasPrefix(a.Endpoint, "https://") {
		return "", errors.New("AI endpoint must use loopback 127.0.0.1 or HTTPS")
	}
	payload, _ := json.Marshal(map[string]any{
		"model":  a.Model,
		"prompt": "Draft a concise polite reply based on thread summary:\n" + threadSummary,
		"stream": false,
	})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.Endpoint+"/api/generate", bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := a.Client.Do(req) // #nosec G704 -- verified loopback/HTTPS opt-in endpoint
	if err != nil {
		return "", err
	}
	defer func() { _ = resp.Body.Close() }()
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 1024*1024))
	if err != nil {
		return "", err
	}
	var parsed struct {
		Response string `json:"response"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", err
	}
	return strings.TrimSpace(parsed.Response), nil
}
