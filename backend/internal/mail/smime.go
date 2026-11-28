/*
 * smime.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package mail

import (
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"strings"
	"time"
)

type SMIMECertInfo struct {
	Subject      string    `json:"subject"`
	Issuer       string    `json:"issuer"`
	EmailAddrs   []string  `json:"email_addrs"`
	ValidFrom    time.Time `json:"valid_from"`
	ValidUntil   time.Time `json:"valid_until"`
	Expired      bool      `json:"expired"`
	SerialNumber string    `json:"serial_number"`
}

// InspectSMIMECertificatePEM parses an uploaded X.509 S/MIME certificate and validates SAN emails & expiry.
func InspectSMIMECertificatePEM(pemBytes []byte, expectedEmail string) (*SMIMECertInfo, error) {
	blk, _ := pem.Decode(pemBytes)
	if blk == nil {
		return nil, errors.New("invalid PEM block in S/MIME certificate")
	}
	cert, err := x509.ParseCertificate(blk.Bytes)
	if err != nil {
		return nil, fmt.Errorf("failed parsing X.509 certificate: %w", err)
	}
	now := time.Now().UTC()
	info := &SMIMECertInfo{
		Subject:      cert.Subject.String(),
		Issuer:       cert.Issuer.String(),
		EmailAddrs:   cert.EmailAddresses,
		ValidFrom:    cert.NotBefore,
		ValidUntil:   cert.NotAfter,
		Expired:      now.Before(cert.NotBefore) || now.After(cert.NotAfter),
		SerialNumber: cert.SerialNumber.String(),
	}
	if expectedEmail != "" {
		matched := false
		for _, e := range cert.EmailAddresses {
			if strings.EqualFold(e, strings.TrimSpace(expectedEmail)) {
				matched = true
				break
			}
		}
		if !matched {
			return info, fmt.Errorf("S/MIME certificate email SAN %v does not match %s", cert.EmailAddresses, expectedEmail)
		}
	}
	return info, nil
}
