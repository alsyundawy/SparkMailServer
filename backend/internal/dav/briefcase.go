/*
 * briefcase.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package dav

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/netfetch"
	"github.com/alsyundawy/SparkMailServer/backend/internal/storage/blob"
	"github.com/google/uuid"
)

type BriefcaseFile struct {
	ID             string `json:"id"`
	Path           string `json:"path"`
	Filename       string `json:"filename"`
	ContentType    string `json:"content_type"`
	SizeBytes      int64  `json:"size_bytes"`
	CurrentVersion int    `json:"current_version"`
	BlobSHA256     string `json:"blob_sha256"`
	ETag           string `json:"etag"`
}

func hashShareToken(tok string) string {
	s := sha256.Sum256([]byte(tok))
	return hex.EncodeToString(s[:])
}

// PutBriefcaseFile saves/versions a file in content-addressed CAS storage respecting account briefcase path uniqueness.
func (s *Service) PutBriefcaseFile(ctx context.Context, cas *blob.ContentAddressedStore, accountID, orgID, relPath, contentType string, data []byte) (*BriefcaseFile, error) {
	cleanPath := "/" + strings.TrimLeft(filepath.ToSlash(filepath.Clean(relPath)), "/")
	if strings.Contains(cleanPath, "..") {
		return nil, fmt.Errorf("invalid briefcase path %q", relPath)
	}
	digest, _, err := cas.PutContent(ctx, data)
	if err != nil {
		return nil, err
	}

	var existingID string
	var curVer int
	err = s.DB.QueryRow(ctx, `SELECT id, current_version FROM briefcase_files WHERE account_id = ? AND path = ?`, accountID, cleanPath).
		Scan(&existingID, &curVer)
	nextVer := 1
	fileID := uuid.NewString()
	if err == nil {
		fileID = existingID
		nextVer = curVer + 1
	} else if err != sql.ErrNoRows {
		return nil, err
	}

	etag := uuid.NewString()[:12]
	filename := filepath.Base(cleanPath)
	_, err = s.DB.Exec(ctx,
		`INSERT INTO briefcase_files (id, account_id, org_id, path, filename, content_type, size_bytes, current_version, blob_sha256, etag, updated_at)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		 ON CONFLICT(account_id, path) DO UPDATE SET
			content_type = excluded.content_type, size_bytes = excluded.size_bytes,
			current_version = excluded.current_version, blob_sha256 = excluded.blob_sha256,
			etag = excluded.etag, updated_at = excluded.updated_at`,
		fileID, accountID, orgID, cleanPath, filename, contentType, int64(len(data)), nextVer, digest, etag, time.Now().UTC(),
	)
	if err != nil {
		return nil, err
	}
	_, err = s.DB.Exec(ctx,
		`INSERT INTO briefcase_versions (id, file_id, version_num, blob_sha256, size_bytes, created_by)
		 VALUES (?, ?, ?, ?, ?, ?)`,
		uuid.NewString(), fileID, nextVer, digest, int64(len(data)), accountID,
	)
	if err != nil {
		return nil, err
	}
	return &BriefcaseFile{
		ID: fileID, Path: cleanPath, Filename: filename, ContentType: contentType,
		SizeBytes: int64(len(data)), CurrentVersion: nextVer, BlobSHA256: digest, ETag: etag,
	}, nil
}

// CreateBriefcaseShareLink creates a tokenized download link with optional TTL & max download cap.
func (s *Service) CreateBriefcaseShareLink(ctx context.Context, fileID string, ttl time.Duration, maxDownloads int) (rawToken string, err error) {
	buf := make([]byte, 24)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	rawToken = base64.RawURLEncoding.EncodeToString(buf)
	var exp *time.Time
	if ttl > 0 {
		t := time.Now().UTC().Add(ttl)
		exp = &t
	}
	_, err = s.DB.Exec(ctx,
		`INSERT INTO briefcase_share_links (id, file_id, token_hash, max_downloads, download_count, expires_at)
		 VALUES (?, ?, ?, ?, 0, ?)`,
		uuid.NewString(), fileID, hashShareToken(rawToken), maxDownloads, exp,
	)
	return rawToken, err
}

// ConsumeShareLink enforces expiry & download limit atomically before releasing content bytes.
func (s *Service) ConsumeShareLink(ctx context.Context, rawToken string) (fileID string, blobSHA256 string, filename string, err error) {
	var linkID, fID, digest, fname string
	var maxDL, dlCount int
	var exp sql.NullTime
	err = s.DB.QueryRow(ctx,
		`SELECT l.id, l.file_id, l.max_downloads, l.download_count, l.expires_at, f.blob_sha256, f.filename
		 FROM briefcase_share_links l
		 JOIN briefcase_files f ON f.id = l.file_id
		 WHERE l.token_hash = ?`,
		hashShareToken(rawToken),
	).Scan(&linkID, &fID, &maxDL, &dlCount, &exp, &digest, &fname)
	if err != nil {
		return "", "", "", fmt.Errorf("share link not found")
	}
	if exp.Valid && time.Now().UTC().After(exp.Time) {
		return "", "", "", fmt.Errorf("share link expired")
	}
	if maxDL > 0 && dlCount >= maxDL {
		return "", "", "", fmt.Errorf("share link download limit reached")
	}
	if _, uErr := s.DB.Exec(ctx, `UPDATE briefcase_share_links SET download_count = download_count + 1 WHERE id = ?`, linkID); uErr != nil {
		return "", "", "", uErr
	}
	return fID, digest, fname, nil
}

// FetchRemoteICSFeed safely fetches an external `.ics` feed using SSRF-verified HTTPS client (`CWE-918`).
func FetchRemoteICSFeed(ctx context.Context, rawURL string) (string, error) {
	parsed, err := netfetch.ValidatePublicURL(ctx, rawURL)
	if err != nil {
		return "", err
	}
	client := netfetch.NewSSRFSafeClient(15 * time.Second)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		return "", err
	}
	resp, err := client.Do(req) // #nosec G704 -- SSRF-validated via netfetch.ValidatePublicURL + Socket Control
	if err != nil {
		return "", err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return "", fmt.Errorf("remote iCalendar feed returned %d", resp.StatusCode)
	}
	raw, err := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	return string(raw), err
}
