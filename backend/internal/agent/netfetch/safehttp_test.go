package netfetch

import (
	"context"
	"net"
	"testing"
)

func TestSSRFBlocksMetadataAndPrivateTargets(t *testing.T) {
	ctx := context.Background()

	blockedURLs := []string{
		"http://169.254.169.254/latest/meta-data/",
		"https://169.254.169.254/latest/meta-data/",
		"https://127.0.0.1:8081/api/v1/servers",
		"https://10.0.0.1/internal",
		"https://192.168.1.1/admin",
		"https://[::1]/local",
		"https://[fd00::1]/ula",
	}
	for _, raw := range blockedURLs {
		if _, err := ValidatePublicURL(ctx, raw); err == nil {
			t.Fatalf("expected SSRF URL %q to be blocked", raw)
		}
	}

	if !IsPublicIP(net.ParseIP("93.184.216.34")) {
		t.Fatal("expected public IPv4 93.184.216.34 to be allowed")
	}
	if IsPublicIP(net.ParseIP("100.64.0.1")) {
		t.Fatal("expected CGNAT 100.64.0.1 to be blocked")
	}
}
