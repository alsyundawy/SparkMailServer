/*
 * saml_provider.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package auth

import (
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/xml"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
)

type SAMLResponseEnvelope struct {
	XMLName   xml.Name      `xml:"Response"`
	ID        string        `xml:"ID,attr"`
	Assertion SAMLAssertion `xml:"Assertion"`
}

type SAMLAssertion struct {
	ID         string         `xml:"ID,attr"`
	Issuer     string         `xml:"Issuer"`
	Subject    SAMLSubject    `xml:"Subject"`
	Conditions SAMLConditions `xml:"Conditions"`
}

type SAMLSubject struct {
	NameID string `xml:"NameID"`
}

type SAMLConditions struct {
	NotBefore    string `xml:"NotBefore,attr"`
	NotOnOrAfter string `xml:"NotOnOrAfter,attr"`
}

// SAMLValidator enforces X.509 RSA-SHA256 signature verification, clock-skew bounds, and AssertionID anti-replay (SMS-AUD-08).
type SAMLValidator struct {
	ExpectedIssuer string
	IdPPublicKey   *rsa.PublicKey
	mu             sync.Mutex
	seenAssertions map[string]time.Time
}

func NewSAMLValidator(expectedIssuer string, cert *x509.Certificate) (*SAMLValidator, error) {
	if cert == nil {
		return nil, errors.New("IdP X.509 certificate is required for SAML validation")
	}
	rsaPub, ok := cert.PublicKey.(*rsa.PublicKey)
	if !ok {
		return nil, errors.New("expected RSA IdP public key")
	}
	return &SAMLValidator{
		ExpectedIssuer: expectedIssuer,
		IdPPublicKey:   rsaPub,
		seenAssertions: make(map[string]time.Time),
	}, nil
}

// ValidateSignedAssertion verifies IdP signature, validity timestamps, and AssertionID uniqueness.
func (v *SAMLValidator) ValidateSignedAssertion(rawXML []byte, sigBase64 string, now time.Time) (subjectEmail string, err error) {
	if len(sigBase64) == 0 {
		return "", errors.New("security violation: unsigned SAML assertion rejected")
	}
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(sigBase64))
	if err != nil {
		return "", fmt.Errorf("invalid SAML signature base64: %w", err)
	}
	digest := sha256.Sum256(rawXML)
	if err := rsa.VerifyPKCS1v15(v.IdPPublicKey, crypto.SHA256, digest[:], sig); err != nil {
		return "", fmt.Errorf("security violation: SAML signature verification failed: %w", err)
	}

	var env SAMLResponseEnvelope
	if err := xml.Unmarshal(rawXML, &env); err != nil {
		return "", fmt.Errorf("invalid SAML XML: %w", err)
	}
	a := env.Assertion
	if strings.TrimSpace(a.ID) == "" || strings.TrimSpace(a.Subject.NameID) == "" {
		return "", errors.New("missing Assertion ID or Subject NameID")
	}
	if v.ExpectedIssuer != "" && a.Issuer != v.ExpectedIssuer {
		return "", fmt.Errorf("SAML issuer mismatch %q", a.Issuer)
	}

	nb, err := time.Parse(time.RFC3339, a.Conditions.NotBefore)
	if err != nil {
		return "", fmt.Errorf("invalid NotBefore timestamp: %w", err)
	}
	noa, err := time.Parse(time.RFC3339, a.Conditions.NotOnOrAfter)
	if err != nil {
		return "", fmt.Errorf("invalid NotOnOrAfter timestamp: %w", err)
	}
	if now.Add(30*time.Second).Before(nb) || !now.Before(noa.Add(30*time.Second)) {
		return "", errors.New("SAML assertion expired or not yet valid")
	}

	v.mu.Lock()
	defer v.mu.Unlock()
	if exp, seen := v.seenAssertions[a.ID]; seen && now.Before(exp) {
		return "", fmt.Errorf("security violation: SAML AssertionID %s replay detected", a.ID)
	}
	v.seenAssertions[a.ID] = noa.Add(5 * time.Minute)
	return strings.ToLower(strings.TrimSpace(a.Subject.NameID)), nil
}
