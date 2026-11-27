package execsafe

import (
	"context"
	"strings"
	"testing"
	"time"
)

func TestRejectsShellAndDangerousEnv(t *testing.T) {
	ctx := context.Background()

	if _, err := RunDirect(ctx, time.Second, "/bin/sh", "-c", "id"); err == nil {
		t.Fatal("expected /bin/sh to be rejected by allowlist")
	}
	if _, err := RunDirect(ctx, time.Second, "/usr/bin/bash", "-c", "id"); err == nil {
		t.Fatal("expected /usr/bin/bash to be rejected by allowlist")
	}
	if _, err := RunWithEnv(ctx, time.Second, []string{"LD_PRELOAD=/tmp/evil.so"}, "/usr/bin/doveadm", "reload"); err == nil {
		t.Fatal("expected LD_PRELOAD env injection to be rejected")
	}
	if _, err := RunWithEnv(ctx, time.Second, []string{"PATH=/tmp/evil"}, "/usr/bin/doveadm", "reload"); err == nil {
		t.Fatal("expected PATH override to be rejected")
	}
	if _, err := RunDirect(ctx, time.Second, "/usr/bin/doveadm", "reload\nid"); err == nil {
		t.Fatal("expected newline control character in argument to be rejected")
	}
	if _, err := RunAsUser(ctx, time.Second, 0, 0, nil, "/usr/bin/sievec", "/tmp/a.sieve"); err == nil || !strings.Contains(err.Error(), ">= 2000") {
		t.Fatalf("expected UID 0 to be rejected by RunAsUser, got: %v", err)
	}
}
