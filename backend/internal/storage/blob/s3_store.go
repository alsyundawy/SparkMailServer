/*
 * s3_store.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package blob

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

type S3Config struct {
	Endpoint  string
	Bucket    string
	Region    string
	AccessKey string
	SecretKey string
}

// S3Backend stores compressed AES-GCM blobs against S3-compatible object storage (MinIO / Ceph / AWS S3).
type S3Backend struct {
	cfg    S3Config
	client *http.Client
}

func NewS3Backend(cfg S3Config) (*S3Backend, error) {
	if strings.TrimSpace(cfg.Endpoint) == "" || strings.TrimSpace(cfg.Bucket) == "" {
		return nil, errors.New("S3 endpoint and bucket are required")
	}
	if cfg.Region == "" {
		cfg.Region = "us-east-1"
	}
	return &S3Backend{
		cfg:    cfg,
		client: &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func (s *S3Backend) objectURL(shaHex string) string {
	return strings.TrimRight(s.cfg.Endpoint, "/") + "/" + s.cfg.Bucket + "/blobs/" + shaHex + ".zst.enc"
}

func (s *S3Backend) signHeaders(req *http.Request, payload []byte) {
	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	sum := sha256.Sum256(payload)
	payloadHash := hex.EncodeToString(sum[:])

	req.Header.Set("x-amz-date", amzDate)
	req.Header.Set("x-amz-content-sha256", payloadHash)
	if s.cfg.AccessKey == "" || s.cfg.SecretKey == "" {
		return
	}
	kDate := hmacSHA256([]byte("AWS4"+s.cfg.SecretKey), dateStamp)
	kRegion := hmacSHA256(kDate, s.cfg.Region)
	kService := hmacSHA256(kRegion, "s3")
	kSigning := hmacSHA256(kService, "aws4_request")
	scope := fmt.Sprintf("%s/%s/s3/aws4_request", dateStamp, s.cfg.Region)
	canonical := fmt.Sprintf("%s\n%s\n\nhost:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n\nhost;x-amz-content-sha256;x-amz-date\n%s",
		req.Method, req.URL.Path, req.URL.Host, payloadHash, amzDate, payloadHash)
	canSum := sha256.Sum256([]byte(canonical))
	strToSign := fmt.Sprintf("AWS4-HMAC-SHA256\n%s\n%s\n%s", amzDate, scope, hex.EncodeToString(canSum[:]))
	sig := hex.EncodeToString(hmacSHA256(kSigning, strToSign))
	req.Header.Set("Authorization", fmt.Sprintf("AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=%s",
		s.cfg.AccessKey, scope, sig))
}

func hmacSHA256(key []byte, data string) []byte {
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(data))
	return mac.Sum(nil)
}

func (s *S3Backend) PutObject(ctx context.Context, shaHex string, ciphertext []byte) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, s.objectURL(shaHex), bytes.NewReader(ciphertext))
	if err != nil {
		return err
	}
	s.signHeaders(req, ciphertext)
	resp, err := s.client.Do(req) // #nosec G704 -- configured S3/MinIO object store endpoint
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("S3 PUT returned %d", resp.StatusCode)
	}
	return nil
}

func (s *S3Backend) GetObject(ctx context.Context, shaHex string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.objectURL(shaHex), nil)
	if err != nil {
		return nil, err
	}
	s.signHeaders(req, nil)
	resp, err := s.client.Do(req) // #nosec G704 -- configured S3/MinIO object store endpoint
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("S3 GET returned %d", resp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(resp.Body, 256*1024*1024))
}

func (s *S3Backend) DeleteObject(ctx context.Context, shaHex string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, s.objectURL(shaHex), nil)
	if err != nil {
		return err
	}
	s.signHeaders(req, nil)
	resp, err := s.client.Do(req) // #nosec G704 -- configured S3/MinIO object store endpoint
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode >= 300 && resp.StatusCode != http.StatusNotFound {
		return fmt.Errorf("S3 DELETE returned %d", resp.StatusCode)
	}
	return nil
}
