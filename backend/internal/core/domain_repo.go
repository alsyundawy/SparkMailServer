/*
 * domain_repo.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package core

import (
	"context"
	"fmt"
	"strings"

	"github.com/alsyundawy/SparkMailServer/backend/internal/agent/drivers"
	"github.com/alsyundawy/SparkMailServer/backend/internal/web/store"
	"github.com/google/uuid"
)

type Organization struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Status      string `json:"status"`
	MaxDomains  int    `json:"max_domains"`
	MaxAccounts int    `json:"max_accounts"`
}

type Domain struct {
	ID                string `json:"id"`
	OrgID             string `json:"org_id"`
	DomainName        string `json:"domain_name"`
	DKIMSelector      string `json:"dkim_selector"`
	DKIMRSAPublic     string `json:"dkim_rsa_public"`
	DKIMEd25519Public string `json:"dkim_ed25519_public"`
	MTASTSMode        string `json:"mta_sts_mode"`
	CatchallAddress   string `json:"catchall_address"`
	DisclaimerHTML    string `json:"disclaimer_html"`
	DisclaimerText    string `json:"disclaimer_text"`
	AuthMode          string `json:"auth_mode"`
	AntispamEnabled   bool   `json:"antispam_enabled"`
	Greylisting       bool   `json:"greylisting_enabled"`
	ARCEnabled        bool   `json:"arc_enabled"`
	Status            string `json:"status"`
}

// Repo binds SparkMailServer's core domain/COS/RBAC/audit repositories onto dual PostgreSQL/SQLite Store.
type Repo struct {
	Store *store.Store
}

func NewRepo(st *store.Store) *Repo {
	return &Repo{Store: st}
}

func (r *Repo) CreateOrganization(ctx context.Context, name, slug string, maxDomains, maxAccounts int) (*Organization, error) {
	if strings.TrimSpace(name) == "" || strings.TrimSpace(slug) == "" {
		return nil, fmt.Errorf("organization name and slug are required")
	}
	if maxDomains <= 0 {
		maxDomains = 100
	}
	if maxAccounts <= 0 {
		maxAccounts = 5000
	}
	org := &Organization{
		ID:          uuid.NewString(),
		Name:        strings.TrimSpace(name),
		Slug:        strings.ToLower(strings.TrimSpace(slug)),
		Status:      "active",
		MaxDomains:  maxDomains,
		MaxAccounts: maxAccounts,
	}
	_, err := r.Store.Exec(ctx,
		`INSERT INTO organizations (id, name, slug, status, max_domains, max_accounts) VALUES (?, ?, ?, ?, ?, ?)`,
		org.ID, org.Name, org.Slug, org.Status, org.MaxDomains, org.MaxAccounts,
	)
	if err != nil {
		return nil, err
	}
	return org, nil
}

func (r *Repo) CreateDomain(ctx context.Context, orgID, domainName, dkimSelector, mtaSTSMode string) (*Domain, error) {
	if err := drivers.ValidateDomain(domainName); err != nil {
		return nil, err
	}
	if dkimSelector == "" {
		dkimSelector = "default"
	}
	if mtaSTSMode == "" {
		mtaSTSMode = "testing"
	}
	d := &Domain{
		ID:              uuid.NewString(),
		OrgID:           orgID,
		DomainName:      strings.ToLower(strings.TrimSpace(domainName)),
		DKIMSelector:    dkimSelector,
		MTASTSMode:      mtaSTSMode,
		AuthMode:        "local",
		AntispamEnabled: true,
		Greylisting:     true,
		ARCEnabled:      true,
		Status:          "active",
	}
	_, err := r.Store.Exec(ctx,
		`INSERT INTO domains (id, org_id, domain_name, dkim_selector, mta_sts_mode, auth_mode, antispam_enabled, greylisting_enabled, arc_enabled, status)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		d.ID, d.OrgID, d.DomainName, d.DKIMSelector, d.MTASTSMode, d.AuthMode, d.AntispamEnabled, d.Greylisting, d.ARCEnabled, d.Status,
	)
	if err != nil {
		return nil, err
	}
	return d, nil
}

func (r *Repo) GetDomainByName(ctx context.Context, domainName string) (*Domain, error) {
	dom := strings.ToLower(strings.TrimSpace(domainName))
	var out Domain
	err := r.Store.QueryRow(ctx,
		`SELECT id, org_id, domain_name, dkim_selector, dkim_rsa_public, dkim_ed25519_public,
		        mta_sts_mode, catchall_address, disclaimer_html, disclaimer_text, auth_mode,
		        antispam_enabled, greylisting_enabled, arc_enabled, status
		 FROM domains WHERE domain_name = ?`,
		dom,
	).Scan(
		&out.ID, &out.OrgID, &out.DomainName, &out.DKIMSelector, &out.DKIMRSAPublic, &out.DKIMEd25519Public,
		&out.MTASTSMode, &out.CatchallAddress, &out.DisclaimerHTML, &out.DisclaimerText, &out.AuthMode,
		&out.AntispamEnabled, &out.Greylisting, &out.ARCEnabled, &out.Status,
	)
	if err != nil {
		return nil, err
	}
	return &out, nil
}

func (r *Repo) ListDomains(ctx context.Context, orgID string) ([]Domain, error) {
	query := `SELECT id, org_id, domain_name, dkim_selector, mta_sts_mode, auth_mode, antispam_enabled, greylisting_enabled, arc_enabled, status FROM domains`
	var args []any
	if orgID != "" {
		query += ` WHERE org_id = ?`
		args = append(args, orgID)
	}
	query += ` ORDER BY domain_name ASC`
	rows, err := r.Store.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()

	var out []Domain
	for rows.Next() {
		var d Domain
		if err := rows.Scan(&d.ID, &d.OrgID, &d.DomainName, &d.DKIMSelector, &d.MTASTSMode, &d.AuthMode, &d.AntispamEnabled, &d.Greylisting, &d.ARCEnabled, &d.Status); err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (r *Repo) AddDomainAlias(ctx context.Context, domainID, aliasDomain string) error {
	if err := drivers.ValidateDomain(aliasDomain); err != nil {
		return err
	}
	_, err := r.Store.Exec(ctx,
		`INSERT INTO domain_aliases (id, domain_id, alias_domain, active) VALUES (?, ?, ?, ?)`,
		uuid.NewString(), domainID, strings.ToLower(strings.TrimSpace(aliasDomain)), true,
	)
	return err
}

// DeleteDomainExact removes ONLY the exact primary domain record cleanly (cascades strictly by FK domain_id).
func (r *Repo) DeleteDomainExact(ctx context.Context, domainID string) error {
	res, err := r.Store.Exec(ctx, `DELETE FROM domains WHERE id = ?`, domainID)
	if err != nil {
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("domain %q not found", domainID)
	}
	return nil
}
