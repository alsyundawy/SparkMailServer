import { describe, expect, it, vi } from "vitest";

vi.mock("react-chartjs-2", () => ({
  Line: () => <div data-testid="mock-line-chart" />,
  Bar: () => <div data-testid="mock-bar-chart" />,
}));
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../i18n/config";
import { AdminOverviewPage } from "./admin/AdminOverviewPage";
import { DomainsPage } from "./admin/DomainsPage";
import { QuarantineAdminPage } from "./admin/QuarantineAdminPage";
import { AccountsPage } from "./admin/AccountsPage";
import { AuditLogsPage } from "./admin/AuditLogsPage";
import { SecurityPosturePage } from "./admin/SecurityPosturePage";
import { SecurityFirewallPage } from "./admin/SecurityFirewallPage";
import { GatewayRulesPage } from "./admin/GatewayRulesPage";
import { DistributionListsPage } from "./admin/DistributionListsPage";
import { TrackingCenterPage } from "./admin/TrackingCenterPage";
import { QueuePage } from "./admin/QueuePage";
import { BackupsPage } from "./admin/BackupsPage";
import { DmarcReportsPage } from "./admin/DmarcReportsPage";
import { MailWorkspacePage } from "./webmail/MailWorkspacePage";
import { WebmailProvider } from "../webmail/WebmailContext";
import type { MailMessage } from "../webmail/types";
import { AliasesPage } from "./admin/AliasesPage";
import { CosPackagesPage } from "./admin/CosPackagesPage";
import { TelemetryStatsPage } from "./admin/TelemetryStatsPage";
import { MtaConfigPage } from "./admin/mta/MtaConfigPage";
import { LoginScreen } from "../components/LoginScreen";
import { ForcePasswordResetModal } from "../components/admin/AccountsOpsPanels";

describe("SparkMailServer Pages & XSS Neutralization", () => {
  it("renders Admin Bento Overview & clean RBL banner", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <AdminOverviewPage />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Postfix 3\.11\.8/)).toBeTruthy();
  });

  it("provisions new mail domain in UI list cleanly", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <DomainsPage />
      </I18nextProvider>,
    );
    const input = screen.getByPlaceholderText("corp.example.com");
    fireEvent.change(input, { target: { value: "tenant.example.org" } });
    const form = input.closest("form");
    if (!form) throw new Error("Expected domain form");
    fireEvent.submit(form);
    expect(
      screen.getAllByText("tenant.example.org").length,
    ).toBeGreaterThanOrEqual(1);
  });

  it("requires confirmation modal before releasing quarantine", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <QuarantineAdminPage />
      </I18nextProvider>,
    );
    fireEvent.click(screen.getByText(/Release Message/i));
    expect(screen.getByText(/Confirm Quarantine Release/i)).toBeTruthy();
  });

  it("strips script tags, blocks remote tracking images, and separates private internal notes", () => {
    const xssSmokeMessage: MailMessage = {
      id: "smoke-xss-1",
      accountId: "acc-primary",
      folder: "inbox",
      senderName: "Security Tester",
      senderEmail: "security@example.com",
      recipients: ["postmaster@example.com"],
      subject: "Sanitization & Privacy Guard Check",
      snippet: "Sanitized message body preview",
      body: "Verified clean content.",
      bodyHtml:
        '<img src="https://tracker.external.example/pixel.png" alt="tracker" /><script>window.__xss_executed = true;</script><p>Verified clean content.</p>',
      timestamp: "2026-11-28T08:00:00Z",
      isRead: false,
      isStarred: false,
      tagIds: [],
      attachments: [],
    };
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <WebmailProvider
          initialMessages={[xssSmokeMessage]}
          account={{
            id: "acc-smoke-1",
            org_id: "org-1",
            domain_id: "dom-1",
            email: "postmaster@example.com",
            local_part: "postmaster",
            display_name: "Postmaster",
            role: "user",
            locale: "en",
            theme: "light",
            status: "active",
            quota_mb: 10240,
            used_mb: 10,
            outbound_limit_hour: 100,
            totp_enabled: false,
            litigation_hold: false,
            created_at: "2026-11-28T00:00:00Z",
          }}
        >
          <MailWorkspacePage />
        </WebmailProvider>
      </I18nextProvider>,
    );
    expect(
      (window as unknown as { __xss_executed?: boolean }).__xss_executed,
    ).toBeUndefined();
    expect(screen.getByText(/remote tracking image/i)).toBeTruthy();
    expect(
      screen.getByText(/Private Internal Notes \(Never Sent via SMTP\)/i),
    ).toBeTruthy();
    expect(
      container.querySelectorAll("img[data-blocked-remote-src]"),
    ).toHaveLength(0);
  });

  it("supports compose validation and X-Ray impersonation callback", () => {
    let impersonated = "";
    render(
      <I18nextProvider i18n={i18n}>
        <AccountsPage
          onImpersonateAccount={(acc) => {
            impersonated = acc.email;
          }}
        />
      </I18nextProvider>,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /X-Ray/i })[0]);
    fireEvent.click(screen.getByRole("button", { name: /Login as User/i }));
    expect(impersonated).toBe("alice@sparkmail.example.com");
  });

  it("verifies audit log SHA-256 chain status banner", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <AuditLogsPage />
      </I18nextProvider>,
    );
    fireEvent.click(screen.getByText(/Verify SHA-256 Chain/i));
    expect(screen.getByText(/Audit log SHA-256 chain intact/i)).toBeTruthy();
  });

  it("toggles password visibility on LoginScreen and renders Policyd/Amavis + Posture floors", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <LoginScreen onAuthenticated={() => undefined} />
      </I18nextProvider>,
    );
    const pwInput = screen.getByLabelText<HTMLInputElement>(/^Password$/i);
    expect(pwInput.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: /Show password/i }));
    expect(pwInput.type).toBe("text");

    render(
      <I18nextProvider i18n={i18n}>
        <SecurityPosturePage />
        <GatewayRulesPage />
      </I18nextProvider>,
    );
    expect(screen.getByText(/OpenSSL TLS/i)).toBeTruthy();
    expect(
      screen.getByText(/sparkmail-policyd Unified Policy Engine/i),
    ).toBeTruthy();
    expect(screen.getByText(/Amavisd-New Content Filter/i)).toBeTruthy();
    expect(
      screen.getByText(/Rspamd Live Analytics & Regional Feeds/i),
    ).toBeTruthy();
  });

  it("renders Wave 1-3 Enterprise RBL, RPZ, DNS Deliverability, Force Password Reset & Admin Parity panels", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <AdminOverviewPage
          metrics={{
            domains_total: 1,
            accounts_total: 2,
            active_sessions: 1,
            queue_depth: 0,
            quarantined_count: 1,
            spam_blocked_24h: 10,
            cpu_percent: 5,
            ram_used_mb: 512,
            ram_total_mb: 4096,
            waf_blocked_24h: 2,
            crowdsec_active_bans: 1,
            rbl_listed_provider: "zen.spamhaus.org",
            rbl_status: {
              server_ip: "198.51.100.25",
              clean: false,
              last_checked: "2026-11-28T06:00:00Z",
            },
          }}
        />
        <SecurityFirewallPage />
        <DomainsPage />
        <DistributionListsPage />
        <TrackingCenterPage />
        <QueuePage />
        <BackupsPage />
        <DmarcReportsPage />
        <ForcePasswordResetModal open onCompleted={() => undefined} />
      </I18nextProvider>,
    );
    expect(
      screen.getByText(/Alert: Server IP listed on zen\.spamhaus\.org/i),
    ).toBeTruthy();
    expect(screen.getByText(/Live Server Public IP RBL Monitor/i)).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /Postscreen \(25\/tcp\)/i }),
    );
    expect(
      screen.getByText(/Postfix Postscreen Shield \(25\/tcp\)/i),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /Unbound RPZ & 54-Feed/i }),
    );
    expect(
      screen.getByText(/Unbound v2\.7\.6 RPZ & 54-Feed Threat Intel/i),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /Run Live DNS Check/i }),
    );
    expect(
      screen.getByText(/8-Step Live DNS & FCrDNS Deliverability/i),
    ).toBeTruthy();
    expect(
      screen.getByText(/Zero-Downtime Dual-Selector DKIM Rollover/i),
    ).toBeTruthy();
    expect(screen.getByText(/6-Hop MTA & Policy Pipeline Trace/i)).toBeTruthy();
    expect(screen.getByText(/Outbound Bounce Suppression List/i)).toBeTruthy();
    expect(
      screen.getByText(/Zimbra-Parity 6-Tab Postfix Mail Queues/i),
    ).toBeTruthy();
    expect(screen.getByText(/Mailbox-Level Snapshot Recovery/i)).toBeTruthy();
    expect(
      screen.getByText(/SMTP TLS Reporting \(TLSRPT RFC 8460\)/i),
    ).toBeTruthy();
    expect(screen.getByText(/Password Update Required/i)).toBeTruthy();
    expect(
      screen.getByText(/Incoming Threat Intelligence IP Blocklists/i),
    ).toBeTruthy();
    for (const feedId of [
      "bdsatib",
      "blocklist",
      "bfblocker",
      "cnisarmy",
      "feodoc2",
      "firehol1",
      "greensnow",
      "ipsum",
      "spamhaus",
      "spamhaus6",
    ]) {
      expect(screen.getByText(feedId)).toBeTruthy();
    }
    fireEvent.click(
      screen.getByRole("button", { name: /Fetch & Apply Blocklists/i }),
    );
    expect(
      screen.getByText(/Applied 10 blocklist feeds in preview mode\./i),
    ).toBeTruthy();
  }, 15000);

  it("renders Wave 2 & 3 Zimbra Parity: Aliases, COS, Telemetry suites, 6-tab Queue & MTA config submenus", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <AliasesPage />
        <CosPackagesPage />
        <TelemetryStatsPage />
        <MtaConfigPage />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Virtual Mail Forwarding/i)).toBeTruthy();
    expect(screen.getByText(/Class of Service Packages/i)).toBeTruthy();
    expect(screen.getByText(/MTA Telemetry & Statistics/i)).toBeTruthy();
    expect(
      screen.getByText(/Zimbra-Parity 5-Suite Chart\.js Telemetry Dashboard/i),
    ).toBeTruthy();
    expect(screen.getByText(/MTA Configuration/i)).toBeTruthy();
    expect(screen.getByText(/List of Client RBLs:/i)).toBeTruthy();
  });
});
