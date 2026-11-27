/*
 * migration_test.go
 *
 * This file is part of SparkMailServer.
 * Copyright 2025-2026 Harry Dertin Sutisna Alsyundawy <alsyundawy@gmail.com>
 * Licensed under the GNU General Public License v3.0 (GPL-3.0-or-later).
 */

package migration

import "testing"

func TestZimbraCSVAndIRedMailDumpImport(t *testing.T) {
	csvData := "email,display_name\nalice@corp.example,Alice Smith\nbob@corp.example,Bob Tan\n"
	zList, err := ParseZimbraAccountCSV(csvData)
	if err != nil || len(zList) != 2 || zList[0].Email != "alice@corp.example" {
		t.Fatalf("ParseZimbraAccountCSV failed: %+v err=%v", zList, err)
	}

	sqlDump := "INSERT INTO mailbox (username, name) VALUES ('ceo@legacy.example', 'CEO'), ('ops@legacy.example', 'Ops');"
	iList := ExtractIRedMailMailboxEmails(sqlDump)
	if len(iList) != 2 || iList[0] != "ceo@legacy.example" {
		t.Fatalf("ExtractIRedMailMailboxEmails failed: %v", iList)
	}
}
