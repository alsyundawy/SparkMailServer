import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../../i18n/config";
import { canAccessFeature } from "../../hooks/useFeatureGate";
import { NocSlaPage } from "./NocSlaPage";
import { AdminViewMailModal } from "../../components/admin/AdminViewMailModal";
import { MigrationBackupPanels } from "../../components/admin/MigrationBackupPanels";
import { MailDomainToolsPanels } from "../../components/admin/MailDomainToolsPanels";
import type { MailDomainItem, MailboxAccount } from "../../types";

const TEST_ADMIN: MailboxAccount = {
  id: "acc-admin",
  org_id: "org-1",
  domain_id: "dom-1",
  email: "postmaster@sparkmail.local",
  local_part: "postmaster",
  display_name: "Postmaster Admin",
  role: "global_admin",
  locale: "en",
  theme: "dark",
  status: "active",
  quota_mb: 10240,
  used_mb: 256,
  outbound_limit_hour: 500,
  totp_enabled: true,
  litigation_hold: false,
  created_at: "2026-11-29T00:00:00Z",
};

const TEST_DOMAIN: MailDomainItem = {
  id: "dom-1",
  org_id: "org-1",
  domain_name: "mailops.example.com",
  dkim_selector: "default",
  dkim_rsa_public: "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A",
  dkim_ed25519_public: "v=DKIM1; k=ed25519; p=ABCD",
  mta_sts_mode: "testing",
  catchall_address: "",
  outbound_limit_hour: 1000,
  antispam_enabled: true,
  greylisting_enabled: true,
  arc_enabled: true,
  spam_greylist_score: 4,
  spam_header_score: 6,
  spam_quarantine_score: 10,
  spam_reject_score: 15,
  status: "active",
  created_at: "2026-11-29T00:00:00Z",
};

describe("NOC & SLA, Zimbra View Mail, Migration Bundles & Domain Tools", () => {
  it("enforces noc_sla RBAC feature gating across roles", () => {
    expect(canAccessFeature("global_admin", "noc_sla")).toBe(true);
    expect(canAccessFeature("domain_admin", "noc_sla")).toBe(true);
    expect(canAccessFeature("auditor", "noc_sla")).toBe(true);
    expect(canAccessFeature("user", "noc_sla")).toBe(false);
  });

  it("renders NOC & SLA command center subtabs and runs preview diagnostics", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <NocSlaPage apiEnabled={false} account={TEST_ADMIN} />
      </I18nextProvider>,
    );
    expect(screen.getAllByText(/30d SLA Availability/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Monthly Error Budget/i).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("tab", { name: /NOC Diagnostic Toolkit/i }));
    fireEvent.click(screen.getByRole("button", { name: /Execute Probe/i }));
    expect(screen.getByText(/Probe Result:/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: /Incidents & MTTR/i }));
    expect(screen.getByText(/Incident & Maintenance Ledger/i)).toBeTruthy();
  });

  it("renders AdminViewMailModal strictly read-only with immutable audit banner", async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <AdminViewMailModal account={TEST_ADMIN} apiEnabled={false} onClose={() => undefined} />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Zimbra View Mail \(Read-Only Inspector\)/i)).toBeTruthy();
    expect(screen.getByText(/Strictly read-only/i)).toBeTruthy();
    await waitFor(() => {
      expect(
        screen.getAllByText(/Q4 Deliverability & DMARC Report/i).length,
      ).toBeGreaterThanOrEqual(1);
    });
  });

  it("renders MigrationBackupPanels with preflight RESTORE confirmation guard", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <MigrationBackupPanels apiEnabled={false} />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Full-Server Migration Bundle/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Inspect \/ Restore/i }));
    expect(screen.getByText(/Preflight Migration Verification & Restore/i)).toBeTruthy();
    const restoreBtn = screen.getByRole("button", { name: /Execute Verified Restore/i });
    expect((restoreBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it("renders MailDomainToolsPanels with 1-Click Auto-DNS, ACME SSL & 4-tier Rspamd scores", () => {
    render(
      <I18nextProvider i18n={i18n}>
        <MailDomainToolsPanels domain={TEST_DOMAIN} apiEnabled={false} onUpdated={() => undefined} />
      </I18nextProvider>,
    );
    expect(screen.getByText(/Mail Policy & 4-Tier Rspamd Scoring/i)).toBeTruthy();
    expect(screen.getByText(/Issue Mail TLS Cert/i)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /1-Click Auto-DNS/i }));
    expect(screen.getByText(/BIND Zone Export/i)).toBeTruthy();
  });
});
