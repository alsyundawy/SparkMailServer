/*
 * handlers_migration_backup.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	agentv1 "mail-hostname/backend/gen/agent/v1"
	"mail-hostname/backend/internal/agent/drivers"
	"mail-hostname/backend/internal/config"
	"mail-hostname/backend/internal/core"
	"mail-hostname/backend/internal/web/store"
)

var (
	validIdentNameRegex = regexp.MustCompile(`^[a-zA-Z_][a-zA-Z0-9_]{0,62}$`)
	portableTablesOrder = []string{
		"organizations",
		"classes_of_service",
		"domains",
		"domain_aliases",
		"accounts",
		"account_identities",
		"aliases",
		"distribution_lists",
		"distribution_list_members",
		"mailboxes",
		"threads",
		"messages",
		"attachments",
		"blob_objects",
		"sieve_scripts",
		"vacations",
		"mail_dns_zones",
		"mail_dns_records",
		"transport_maps",
		"gateway_rules",
		"mta_global_settings",
		"policyd_settings",
		"sla_targets",
		"system_settings",
	}
	tablePrimaryKeyCol = map[string]string{
		"blob_objects":    "sha256",
		"system_settings": "setting_key",
	}
)

type portableTableData struct {
	Columns []string `json:"columns"`
	Rows    [][]any  `json:"rows"`
}

type portableDatabaseSnapshot struct {
	FormatVersion string                       `json:"format_version"`
	Dialect       string                       `json:"dialect"`
	ExportedAt    string                       `json:"exported_at"`
	Tables        map[string]portableTableData `json:"tables"`
}

func (s *Server) resolveMigrationBaseDir() (string, error) {
	candidates := []string{}
	if s.Config.StagingDir != "" && s.Config.StagingDir != config.DefaultStagingDir {
		candidates = append(candidates, filepath.Join(s.Config.StagingDir, "migration-backups"))
	} else {
		candidates = append(candidates,
			filepath.Join(config.DefaultBackupDir, "migration"),
			filepath.Join(s.Config.StagingDir, "migration-backups"),
		)
	}
	for _, c := range candidates {
		if c == "" {
			continue
		}
		if err := os.MkdirAll(filepath.Clean(c), 0750); err == nil {
			return filepath.Clean(c), nil
		}
	}
	return "", errors.New("unable to initialize migration backup storage directory")
}

func normalizeScannedValue(v any) any {
	switch tv := v.(type) {
	case nil:
		return nil
	case []byte:
		return string(tv)
	case time.Time:
		return tv.UTC().Format(time.RFC3339Nano)
	default:
		return tv
	}
}

func exportSingleTable(ctx context.Context, db *store.Store, table string) (portableTableData, error) {
	if !validIdentNameRegex.MatchString(table) {
		return portableTableData{}, fmt.Errorf("invalid table identifier %q", table)
	}
	rows, err := db.Query(ctx, `SELECT * FROM `+table)
	if err != nil {
		return portableTableData{}, err
	}
	defer func() { _ = rows.Close() }()

	cols, err := rows.Columns()
	if err != nil {
		return portableTableData{}, err
	}
	out := portableTableData{Columns: cols, Rows: make([][]any, 0)}
	for rows.Next() {
		raw := make([]any, len(cols))
		ptrs := make([]any, len(cols))
		for i := range cols {
			ptrs[i] = &raw[i]
		}
		if sErr := rows.Scan(ptrs...); sErr != nil {
			return portableTableData{}, sErr
		}
		norm := make([]any, len(cols))
		for i, val := range raw {
			norm[i] = normalizeScannedValue(val)
		}
		out.Rows = append(out.Rows, norm)
	}
	return out, rows.Err()
}

func exportPortableDatabaseSnapshot(ctx context.Context, db *store.Store) (*portableDatabaseSnapshot, error) {
	snap := &portableDatabaseSnapshot{
		FormatVersion: "1.0",
		Dialect:       string(db.Dialect),
		ExportedAt:    time.Now().UTC().Format(time.RFC3339),
		Tables:        make(map[string]portableTableData, len(portableTablesOrder)),
	}
	for _, tbl := range portableTablesOrder {
		data, err := exportSingleTable(ctx, db, tbl)
		if err != nil {
			// Skip absent optional tables cleanly while failing on genuine DB I/O issues
			if strings.Contains(strings.ToLower(err.Error()), "no such table") || strings.Contains(strings.ToLower(err.Error()), "does not exist") {
				continue
			}
			return nil, err
		}
		snap.Tables[tbl] = data
	}
	return snap, nil
}

func copyRegularDirSafe(srcDir, dstDir string) error {
	cleanSrc := filepath.Clean(srcDir)
	root, err := os.OpenRoot(cleanSrc)
	if err != nil {
		return nil
	}
	defer func() { _ = root.Close() }()

	return filepath.WalkDir(cleanSrc, func(p string, d fs.DirEntry, wErr error) error {
		if wErr != nil || d.Type()&os.ModeSymlink != 0 {
			return nil
		}
		rel, err := filepath.Rel(cleanSrc, p)
		if err != nil || rel == "." {
			return nil
		}
		dst := filepath.Join(dstDir, rel)
		if d.IsDir() {
			return os.MkdirAll(dst, 0750)
		}
		fInfo, sErr := d.Info()
		if sErr != nil || !fInfo.Mode().IsRegular() || fInfo.Size() > 128*1024*1024 {
			return nil
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0750); err != nil {
			return err
		}
		in, iErr := root.Open(filepath.ToSlash(rel))
		if iErr != nil {
			return nil
		}
		defer func() { _ = in.Close() }()
		out, oErr := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0600) // #nosec G304 -- strictly confined staging path
		if oErr != nil {
			return oErr
		}
		_, cErr := io.Copy(out, in)
		_ = out.Close()
		return cErr
	})
}

func (s *Server) buildMigrationStagingTree(ctx context.Context, stagingDir string, includeBlobs, includeConfigs bool) (*drivers.MigrationManifest, error) {
	dbDir := filepath.Join(stagingDir, "db")
	if err := os.MkdirAll(dbDir, 0750); err != nil {
		return nil, err
	}
	snap, err := exportPortableDatabaseSnapshot(ctx, s.DB)
	if err != nil {
		return nil, err
	}
	snapBytes, err := json.MarshalIndent(snap, "", "  ")
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dbDir, "portable_export.json"), snapBytes, 0600); err != nil {
		return nil, err
	}

	if s.DB.Dialect == store.DialectSQLite {
		sqliteDst := filepath.Join(dbDir, "sparkmail.sqlite")
		_ = os.Remove(sqliteDst)
		_, _ = s.DB.Exec(ctx, fmt.Sprintf(`VACUUM INTO '%s'`, strings.ReplaceAll(sqliteDst, `'`, `''`)))
	}

	if includeBlobs && s.Config.BlobDir != "" {
		_ = copyRegularDirSafe(s.Config.BlobDir, filepath.Join(stagingDir, "blobs"))
	}
	if includeConfigs {
		for label, dirPath := range map[string]string{
			"dkim":        "/etc/rspamd/dkim",
			"sparkmail":   "/etc/sparkmail",
			"postfix_map": "/etc/postfix/sparkmail",
		} {
			_ = copyRegularDirSafe(dirPath, filepath.Join(stagingDir, "configs", label))
		}
	}

	hostname, _ := os.Hostname()
	return &drivers.MigrationManifest{
		SparkMailVersion: "1.1.3",
		SourceHostname:   hostname,
		DBDialect:        string(s.DB.Dialect),
		IncludeBlobs:     includeBlobs,
		IncludeConfigs:   includeConfigs,
		DomainsCount:     len(snap.Tables["domains"].Rows),
		AccountsCount:    len(snap.Tables["accounts"].Rows),
		MessagesCount:    len(snap.Tables["messages"].Rows),
	}, nil
}

func (s *Server) handleMigrationList(w http.ResponseWriter, r *http.Request) {
	rows, err := s.DB.Query(r.Context(),
		`SELECT id, filename, size_bytes, sha256, db_dialect, include_blobs, include_configs, accounts_count, domains_count, status, created_by, created_at
		 FROM migration_bundles ORDER BY created_at DESC LIMIT 50`,
	)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = rows.Close() }()
	bundles := make([]map[string]any, 0)
	for rows.Next() {
		var id, fname, sha, dialect, status, createdBy string
		var sz int64
		var accCnt, domCnt int
		var incBlobs, incCfgs bool
		var createdAt time.Time
		if rows.Scan(&id, &fname, &sz, &sha, &dialect, &incBlobs, &incCfgs, &accCnt, &domCnt, &status, &createdBy, &createdAt) == nil {
			bundles = append(bundles, map[string]any{
				"id":              id,
				"filename":        fname,
				"size_bytes":      sz,
				"sha256":          sha,
				"db_dialect":      dialect,
				"include_blobs":   incBlobs,
				"include_configs": incCfgs,
				"accounts_count":  accCnt,
				"domains_count":   domCnt,
				"status":          status,
				"created_by":      createdBy,
				"created_at":      createdAt.UTC().Format(time.RFC3339),
			})
		}
	}
	_ = rows.Err()
	respondJSON(w, http.StatusOK, map[string]any{"bundles": bundles})
}

func (s *Server) handleMigrationExport(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var req struct {
		IncludeBlobs   *bool `json:"include_blobs"`
		IncludeConfigs *bool `json:"include_configs"`
	}
	_ = decodeJSONBody(w, r, &req, 4096)
	incBlobs := true
	if req.IncludeBlobs != nil {
		incBlobs = *req.IncludeBlobs
	}
	incConfigs := true
	if req.IncludeConfigs != nil {
		incConfigs = *req.IncludeConfigs
	}

	baseDir, err := s.resolveMigrationBaseDir()
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	stagingDir, err := os.MkdirTemp("", "sparkmail-mig-export-*")
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = os.RemoveAll(stagingDir) }()

	manifest, err := s.buildMigrationStagingTree(r.Context(), stagingDir, incBlobs, incConfigs)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}

	id := uuid.NewString()
	fname := fmt.Sprintf("sparkmail-migration-%s-%s.tar.gz", time.Now().UTC().Format("20060102-150405"), id[:8])
	destPath := filepath.Join(baseDir, fname)
	sz, sum, err := drivers.WriteMigrationTarGz(destPath, stagingDir, manifest)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	manBytes, _ := json.Marshal(manifest)
	_, err = s.DB.Exec(r.Context(),
		`INSERT INTO migration_bundles (id, filename, bundle_path, size_bytes, sha256, db_dialect, include_blobs, include_configs, accounts_count, domains_count, status, manifest_json, created_by)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready', ?, ?)`,
		id, fname, destPath, sz, sum, manifest.DBDialect, incBlobs, incConfigs, manifest.AccountsCount, manifest.DomainsCount, string(manBytes), actor.Email,
	)
	if err != nil {
		_ = os.Remove(destPath)
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "backup.migration_export",
		ResourceType: "migration_bundle", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"filename": fname, "size_bytes": sz, "sha256": sum},
	})
	respondJSON(w, http.StatusCreated, map[string]any{
		"ok":             true,
		"id":             id,
		"filename":       fname,
		"size_bytes":     sz,
		"sha256":         sum,
		"accounts_count": manifest.AccountsCount,
		"domains_count":  manifest.DomainsCount,
		"messages_count": manifest.MessagesCount,
	})
}

func (s *Server) lookupBundlePathConfined(ctx context.Context, bundleID string) (bundlePath, filename string, err error) {
	baseDir, bErr := s.resolveMigrationBaseDir()
	if bErr != nil {
		return "", "", bErr
	}
	if qErr := s.DB.QueryRow(ctx, `SELECT bundle_path, filename FROM migration_bundles WHERE id = ?`, bundleID).Scan(&bundlePath, &filename); qErr != nil {
		return "", "", errors.New("migration bundle not found")
	}
	cleanPath := filepath.Clean(bundlePath)
	if !strings.HasPrefix(cleanPath, baseDir+string(filepath.Separator)) {
		return "", "", errors.New("security violation: bundle path outside backup directory")
	}
	return cleanPath, filename, nil
}

func (s *Server) handleMigrationDownload(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	bundlePath, fname, err := s.lookupBundlePathConfined(r.Context(), id)
	if err != nil {
		respondError(w, http.StatusNotFound, err.Error())
		return
	}
	f, oErr := os.Open(bundlePath) // #nosec G304 -- verified inside baseDir by lookupBundlePathConfined
	if oErr != nil {
		respondError(w, http.StatusNotFound, "migration bundle file missing on disk")
		return
	}
	defer func() { _ = f.Close() }()
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "backup.migration_download",
		ResourceType: "migration_bundle", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]string{"filename": fname},
	})
	w.Header().Set("Content-Type", "application/gzip")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filepath.Base(fname)))
	_, _ = io.Copy(w, f)
}

func (s *Server) handleMigrationDelete(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	id := chi.URLParam(r, "id")
	bundlePath, fname, err := s.lookupBundlePathConfined(r.Context(), id)
	if err != nil {
		respondError(w, http.StatusNotFound, err.Error())
		return
	}
	_ = os.Remove(bundlePath)
	_, _ = s.DB.Exec(r.Context(), `DELETE FROM migration_bundles WHERE id = ?`, id)
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "backup.migration_delete",
		ResourceType: "migration_bundle", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]string{"filename": fname},
	})
	respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
}

func saveUploadedArchiveTemp(w http.ResponseWriter, r *http.Request) (tmpPath string, cleanup func(), mode string, confirm string, err error) {
	r.Body = http.MaxBytesReader(w, r.Body, drivers.MaxMigrationArchiveBytes)
	mr, mrErr := r.MultipartReader()
	if mrErr != nil {
		return "", func() {}, "", "", fmt.Errorf("invalid multipart archive upload: %w", mrErr)
	}
	tmpF, tErr := os.CreateTemp("", "sparkmail-upload-*.tar.gz")
	if tErr != nil {
		return "", func() {}, "", "", tErr
	}
	gotBundle := false
	fail := func(cause error) (string, func(), string, string, error) {
		_ = tmpF.Close()
		_ = os.Remove(tmpF.Name())
		return "", func() {}, "", "", cause
	}
	for {
		part, pErr := mr.NextPart()
		if errors.Is(pErr, io.EOF) {
			break
		}
		if pErr != nil {
			return fail(fmt.Errorf("multipart stream failed: %w", pErr))
		}
		switch part.FormName() {
		case "bundle":
			if _, cErr := io.Copy(tmpF, io.LimitReader(part, drivers.MaxMigrationArchiveBytes)); cErr != nil {
				_ = part.Close()
				return fail(cErr)
			}
			gotBundle = true
		case "mode":
			raw, _ := io.ReadAll(io.LimitReader(part, 128))
			mode = strings.TrimSpace(string(raw))
		case "confirm_phrase":
			raw, _ := io.ReadAll(io.LimitReader(part, 128))
			confirm = strings.TrimSpace(string(raw))
		}
		_ = part.Close()
	}
	if !gotBundle {
		return fail(errors.New("bundle file upload field required"))
	}
	if err := tmpF.Close(); err != nil {
		_ = os.Remove(tmpF.Name())
		return "", func() {}, "", "", err
	}
	return tmpF.Name(), func() { _ = os.Remove(tmpF.Name()) }, mode, confirm, nil
}

func (s *Server) handleMigrationInspect(w http.ResponseWriter, r *http.Request) {
	var archivePath string
	cleanup := func() {}
	defer func() { cleanup() }()

	if strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "multipart/form-data") {
		p, fn, _, _, err := saveUploadedArchiveTemp(w, r)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		archivePath = p
		cleanup = fn
	} else {
		var req struct {
			BundleID string `json:"bundle_id"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil || strings.TrimSpace(req.BundleID) == "" {
			respondError(w, http.StatusBadRequest, "bundle_id or multipart bundle upload required")
			return
		}
		p, _, err := s.lookupBundlePathConfined(r.Context(), req.BundleID)
		if err != nil {
			respondError(w, http.StatusNotFound, err.Error())
			return
		}
		archivePath = p
	}

	insp, err := drivers.InspectMigrationArchive(archivePath, drivers.MaxMigrationArchiveBytes)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	respondJSON(w, http.StatusOK, map[string]any{"ok": insp.Valid, "inspection": insp})
}

func restoreTableRowsUpsert(ctx context.Context, tx *sql.Tx, dialect store.Dialect, table string, data portableTableData) error {
	if !validIdentNameRegex.MatchString(table) || len(data.Columns) == 0 || len(data.Rows) == 0 {
		return nil
	}
	pkCol := tablePrimaryKeyCol[table]
	if pkCol == "" {
		pkCol = "id"
	}
	cols := make([]string, 0, len(data.Columns))
	placeholders := make([]string, 0, len(data.Columns))
	updates := make([]string, 0, len(data.Columns))
	for _, c := range data.Columns {
		if !validIdentNameRegex.MatchString(c) {
			return fmt.Errorf("invalid column identifier %q", c)
		}
		cols = append(cols, c)
		placeholders = append(placeholders, "?")
		if c != pkCol {
			updates = append(updates, fmt.Sprintf("%s = excluded.%s", c, c))
		}
	}
	conflictClause := fmt.Sprintf(" ON CONFLICT (%s) DO NOTHING", pkCol)
	if len(updates) > 0 {
		conflictClause = fmt.Sprintf(" ON CONFLICT (%s) DO UPDATE SET %s", pkCol, strings.Join(updates, ", "))
	}
	stmtSQL := store.RebindQuery(dialect,
		fmt.Sprintf("INSERT INTO %s (%s) VALUES (%s)%s", table, strings.Join(cols, ", "), strings.Join(placeholders, ", "), conflictClause),
	)
	for _, row := range data.Rows {
		if len(row) != len(cols) {
			continue
		}
		if _, err := tx.ExecContext(ctx, stmtSQL, row...); err != nil {
			return fmt.Errorf("restore table %s failed: %w", table, err)
		}
	}
	return nil
}

func (s *Server) handleMigrationRestore(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	var archivePath, mode, confirm string
	cleanup := func() {}
	defer func() { cleanup() }()

	if strings.HasPrefix(strings.ToLower(r.Header.Get("Content-Type")), "multipart/form-data") {
		p, fn, m, c, err := saveUploadedArchiveTemp(w, r)
		if err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		archivePath, cleanup, mode, confirm = p, fn, m, c
	} else {
		var req struct {
			BundleID      string `json:"bundle_id"`
			Mode          string `json:"mode"`
			ConfirmPhrase string `json:"confirm_phrase"`
		}
		if err := decodeJSONBody(w, r, &req, 4096); err != nil || strings.TrimSpace(req.BundleID) == "" {
			respondError(w, http.StatusBadRequest, "bundle_id or multipart bundle upload required")
			return
		}
		p, _, err := s.lookupBundlePathConfined(r.Context(), req.BundleID)
		if err != nil {
			respondError(w, http.StatusNotFound, err.Error())
			return
		}
		archivePath, mode, confirm = p, req.Mode, req.ConfirmPhrase
	}

	if strings.TrimSpace(confirm) != "RESTORE" {
		respondError(w, http.StatusBadRequest, "explicit confirmation phrase RESTORE required")
		return
	}
	if mode != "replace" {
		mode = "merge"
	}

	extractDir, err := os.MkdirTemp("", "sparkmail-mig-restore-*")
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	defer func() { _ = os.RemoveAll(extractDir) }()

	insp, err := drivers.ExtractMigrationArchive(archivePath, extractDir, drivers.MaxMigrationArchiveBytes)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}

	snapPath := filepath.Join(extractDir, "db", "portable_export.json")
	rawSnap, err := os.ReadFile(filepath.Clean(snapPath)) // #nosec G304 -- extracted within confined extractDir
	if err != nil {
		respondError(w, http.StatusBadRequest, "missing db/portable_export.json in verified bundle")
		return
	}
	var snap portableDatabaseSnapshot
	if err := json.Unmarshal(rawSnap, &snap); err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("invalid portable snapshot JSON: %v", err))
		return
	}

	tx, err := s.DB.DB.BeginTx(r.Context(), nil)
	if err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}
	if mode == "replace" {
		for i := len(portableTablesOrder) - 1; i >= 0; i-- {
			tbl := portableTablesOrder[i]
			// Preserve accounts/organizations rows referenced by live admin sessions while replacing mail/routing tables cleanly
			if tbl == "accounts" || tbl == "organizations" || tbl == "classes_of_service" || tbl == "domains" {
				continue
			}
			_, _ = tx.ExecContext(r.Context(), "DELETE FROM "+tbl)
		}
	}
	restoredTables := 0
	restoredRows := 0
	for _, tbl := range portableTablesOrder {
		tData, ok := snap.Tables[tbl]
		if !ok || len(tData.Rows) == 0 {
			continue
		}
		if rErr := restoreTableRowsUpsert(r.Context(), tx, s.DB.Dialect, tbl, tData); rErr != nil {
			_ = tx.Rollback()
			respondError(w, http.StatusInternalServerError, rErr.Error())
			return
		}
		restoredTables++
		restoredRows += len(tData.Rows)
	}
	if err := tx.Commit(); err != nil {
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}

	if s.Config.BlobDir != "" {
		_ = copyRegularDirSafe(filepath.Join(extractDir, "blobs"), s.Config.BlobDir)
	}

	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "backup.migration_restore",
		ResourceType: "migration_bundle", ResourceID: insp.SourceHostname, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"mode": mode, "restored_tables": restoredTables, "restored_rows": restoredRows},
	})
	respondJSON(w, http.StatusOK, map[string]any{
		"ok":              true,
		"mode":            mode,
		"restored_tables": restoredTables,
		"restored_rows":   restoredRows,
		"inspection":      insp,
	})
}

func (s *Server) handleBackupDestinations(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodGet {
		rows, err := s.DB.Query(r.Context(),
			`SELECT id, name, kind, endpoint, bucket, region, path_prefix, is_default, enabled, created_at
			 FROM backup_destinations ORDER BY is_default DESC, name ASC`,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		out := make([]map[string]any, 0)
		for rows.Next() {
			var id, name, kind, ep, bucket, region, prefix string
			var isDef, enabled bool
			var created time.Time
			if rows.Scan(&id, &name, &kind, &ep, &bucket, &region, &prefix, &isDef, &enabled, &created) == nil {
				out = append(out, map[string]any{
					"id": id, "name": name, "kind": kind, "endpoint": ep,
					"bucket": bucket, "region": region, "path_prefix": prefix,
					"is_default": isDef, "enabled": enabled, "created_at": created.UTC().Format(time.RFC3339),
				})
			}
		}
		_ = rows.Err()
		respondJSON(w, http.StatusOK, map[string]any{"destinations": out})
		return
	}

	if r.Method == http.MethodDelete {
		id := chi.URLParam(r, "id")
		_, err := s.DB.Exec(r.Context(), `DELETE FROM backup_destinations WHERE id = ?`, id)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
			ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "backup.destination_delete",
			ResourceType: "backup_destination", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		})
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}

	var req struct {
		Name       string `json:"name"`
		Kind       string `json:"kind"`
		Endpoint   string `json:"endpoint"`
		Bucket     string `json:"bucket"`
		Region     string `json:"region"`
		PathPrefix string `json:"path_prefix"`
		IsDefault  bool   `json:"is_default"`
	}
	if err := decodeJSONBody(w, r, &req, 8192); err != nil {
		respondError(w, http.StatusBadRequest, "invalid destination payload")
		return
	}
	name := strings.TrimSpace(req.Name)
	kind := strings.ToLower(strings.TrimSpace(req.Kind))
	switch kind {
	case "local", "s3", "sftp":
	default:
		respondError(w, http.StatusBadRequest, "destination kind must be local, s3, or sftp")
		return
	}
	if name == "" {
		respondError(w, http.StatusBadRequest, "destination name required")
		return
	}
	ep := strings.TrimSpace(req.Endpoint)
	if kind == "s3" && ep != "" {
		if u, uErr := url.Parse(ep); uErr != nil || (u.Scheme != "https" && u.Scheme != "http") {
			respondError(w, http.StatusBadRequest, "invalid S3 endpoint URL")
			return
		}
	}
	id := uuid.NewString()
	if req.IsDefault {
		_, _ = s.DB.Exec(r.Context(), `UPDATE backup_destinations SET is_default = FALSE`)
	}
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO backup_destinations (id, name, kind, endpoint, bucket, region, path_prefix, is_default, enabled)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
		id, name, kind, ep, strings.TrimSpace(req.Bucket), strings.TrimSpace(req.Region), strings.TrimSpace(req.PathPrefix), req.IsDefault,
	)
	if err != nil {
		respondError(w, http.StatusConflict, err.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "backup.destination_create",
		ResourceType: "backup_destination", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"name": name, "kind": kind},
	})
	respondJSON(w, http.StatusCreated, map[string]any{"id": id, "name": name, "kind": kind})
}

func (s *Server) handleBackupSchedules(w http.ResponseWriter, r *http.Request) {
	actor, _ := actorFromCtx(r.Context())
	if r.Method == http.MethodGet {
		rows, err := s.DB.Query(r.Context(),
			`SELECT s.id, s.name, s.destination_id, COALESCE(d.name, ''), s.cron_expr, s.retention_days,
			        s.include_blobs, s.include_configs, s.enabled, s.last_status, s.last_run_at, s.created_at
			 FROM backup_schedules s
			 LEFT JOIN backup_destinations d ON d.id = s.destination_id
			 ORDER BY s.created_at DESC`,
		)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		defer func() { _ = rows.Close() }()
		jobs := make([]map[string]any, 0)
		for rows.Next() {
			var id, name, destID, destName, cronExpr, lastStatus string
			var retDays int
			var incBlobs, incCfgs, enabled bool
			var lastRun sql.NullTime
			var created time.Time
			if rows.Scan(&id, &name, &destID, &destName, &cronExpr, &retDays, &incBlobs, &incCfgs, &enabled, &lastStatus, &lastRun, &created) == nil {
				lr := ""
				if lastRun.Valid {
					lr = lastRun.Time.UTC().Format(time.RFC3339)
				}
				jobs = append(jobs, map[string]any{
					"id": id, "name": name, "destination_id": destID, "destination_name": destName,
					"cron_expr": cronExpr, "retention_days": retDays,
					"include_blobs": incBlobs, "include_configs": incCfgs, "enabled": enabled,
					"last_status": lastStatus, "last_run_at": lr, "created_at": created.UTC().Format(time.RFC3339),
				})
			}
		}
		_ = rows.Err()
		respondJSON(w, http.StatusOK, map[string]any{"jobs": jobs})
		return
	}

	if r.Method == http.MethodDelete {
		id := chi.URLParam(r, "id")
		_, err := s.DB.Exec(r.Context(), `DELETE FROM backup_schedules WHERE id = ?`, id)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		respondJSON(w, http.StatusOK, map[string]bool{"deleted": true})
		return
	}

	var req struct {
		Name           string `json:"name"`
		DestinationID  string `json:"destination_id"`
		CronExpr       string `json:"cron_expr"`
		RetentionDays  int    `json:"retention_days"`
		IncludeBlobs   *bool  `json:"include_blobs"`
		IncludeConfigs *bool  `json:"include_configs"`
		Enabled        *bool  `json:"enabled"`
	}
	if err := decodeJSONBody(w, r, &req, 8192); err != nil {
		respondError(w, http.StatusBadRequest, "invalid backup schedule payload")
		return
	}
	name := strings.TrimSpace(req.Name)
	destID := strings.TrimSpace(req.DestinationID)
	cronExpr := strings.TrimSpace(req.CronExpr)
	if cronExpr == "" {
		cronExpr = "0 2 * * *"
	}
	if len(strings.Fields(cronExpr)) != 5 {
		respondError(w, http.StatusBadRequest, "cron_expr must contain 5 fields (e.g. '0 2 * * *')")
		return
	}
	if name == "" || destID == "" {
		respondError(w, http.StatusBadRequest, "name and destination_id are required")
		return
	}
	if req.RetentionDays <= 0 || req.RetentionDays > 3650 {
		req.RetentionDays = 30
	}
	incBlobs := true
	if req.IncludeBlobs != nil {
		incBlobs = *req.IncludeBlobs
	}
	incCfgs := true
	if req.IncludeConfigs != nil {
		incCfgs = *req.IncludeConfigs
	}
	enabled := true
	if req.Enabled != nil {
		enabled = *req.Enabled
	}
	id := uuid.NewString()
	_, err := s.DB.Exec(r.Context(),
		`INSERT INTO backup_schedules (id, name, destination_id, cron_expr, retention_days, include_blobs, include_configs, enabled)
		 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		id, name, destID, cronExpr, req.RetentionDays, incBlobs, incCfgs, enabled,
	)
	if err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}
	_, _ = s.Repo.AppendAuditLog(r.Context(), core.AuditEventInput{
		ActorID: actor.AccountID, ActorEmail: actor.Email, Action: "backup.schedule_create",
		ResourceType: "backup_schedule", ResourceID: id, IPAddress: clientIPFromCtx(r.Context()),
		Detail: map[string]any{"name": name, "cron": cronExpr},
	})
	_ = (&agentv1.CreateBackupRequest{}) // ensures clean proto link awareness if extended later
	respondJSON(w, http.StatusCreated, map[string]any{"id": id, "name": name, "cron_expr": cronExpr})
}
