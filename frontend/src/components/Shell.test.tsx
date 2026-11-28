import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../i18n/config";
import { sanitizeEmailHtml } from "../lib/sanitize";
import { canAccessFeature } from "../hooks/useFeatureGate";
import { NAV_ITEMS, Sidebar } from "./Sidebar";
import { Navbar } from "./Navbar";
import type { MailboxAccount } from "../types";
import en from "../i18n/locales/en.json";
import id from "../i18n/locales/id.json";

function lookupKey(obj: Record<string, unknown>, dotted: string): unknown {
  return dotted.split(".").reduce<unknown>((acc, part) => {
    if (acc && typeof acc === "object" && part in acc) {
      return (acc as Record<string, unknown>)[part];
    }
    return undefined;
  }, obj);
}

describe("SparkMailServer Shared Shell & Security Invariants", () => {
  it("neutralizes SVG onload and script XSS payloads while blocking remote tracking pixels by default", () => {
    const payload =
      '<p>Hello</p><svg onload="alert(1)"><script>alert(2)</script><img src="https://tracker.evil/pixel.png" alt="track"><a href="javascript:alert(3)">click</a>';
    const result = sanitizeEmailHtml(payload);
    expect(result.html).not.toContain("<svg");
    expect(result.html).not.toContain("onload");
    expect(result.html).not.toContain("<script");
    expect(result.html).not.toContain("javascript:");
    expect(result.blockedRemoteImages).toBe(1);
    expect(result.html).not.toContain("https://tracker.evil/pixel.png");
  });

  it("enforces 6-role RBAC feature gate isolation", () => {
    expect(canAccessFeature("global_admin", "terminal")).toBe(true);
    expect(canAccessFeature("domain_admin", "terminal")).toBe(false);
    expect(canAccessFeature("domain_admin", "domains")).toBe(true);
    expect(canAccessFeature("auditor", "audit_logs")).toBe(true);
    expect(canAccessFeature("auditor", "domains")).toBe(false);
    expect(canAccessFeature("user", "webmail")).toBe(true);
    expect(canAccessFeature("user", "cos")).toBe(false);
  });

  it("maintains identical EN and ID translation sections and resolves every NAV_ITEMS labelKey", () => {
    const byCodePoint = (a: string, b: string) => a.localeCompare(b);
    expect(Object.keys(en).sort(byCodePoint)).toEqual(
      Object.keys(id).sort(byCodePoint),
    );
    expect(Object.keys(en.admin).sort(byCodePoint)).toEqual(
      Object.keys(id.admin).sort(byCodePoint),
    );
    expect(Object.keys(en.webmail).sort(byCodePoint)).toEqual(
      Object.keys(id.webmail).sort(byCodePoint),
    );
    for (const item of NAV_ITEMS) {
      expect(
        typeof lookupKey(en, item.labelKey),
        `Missing en.${item.labelKey}`,
      ).toBe("string");
      expect(
        typeof lookupKey(id, item.labelKey),
        `Missing id.${item.labelKey}`,
      ).toBe("string");
    }
  });

  it("hides internal RBAC role string on webmail sidebar and displays mailbox identity", () => {
    const { rerender } = render(
      <I18nextProvider i18n={i18n}>
        <Sidebar
          currentTab="webmail"
          onSelectTab={() => undefined}
          role="global_admin"
          workspaceMode="webmail"
          accountEmail="mailadmin@sparkmail.warungkopi.my.id"
          accountName="Postmaster Admin"
        />
      </I18nextProvider>,
    );
    expect(screen.queryByText(/global_admin/i)).toBeNull();
    expect(
      screen.getByText("mailadmin@sparkmail.warungkopi.my.id"),
    ).toBeTruthy();
    const adminShortcut = screen.getByRole("link", { name: /Admin Area/i });
    expect(adminShortcut.getAttribute("href")).toContain(":19443/");

    rerender(
      <I18nextProvider i18n={i18n}>
        <Sidebar
          currentTab="webmail"
          onSelectTab={() => undefined}
          role="user"
          workspaceMode="webmail"
          accountEmail="alice@sparkmail.warungkopi.my.id"
          accountName="Alice"
        />
      </I18nextProvider>,
    );
    expect(screen.queryByRole("link", { name: /Admin Area/i })).toBeNull();
    expect(screen.queryByText(/global_admin/i)).toBeNull();

    rerender(
      <I18nextProvider i18n={i18n}>
        <Sidebar
          currentTab="overview"
          onSelectTab={() => undefined}
          role="global_admin"
          workspaceMode="admin"
          accountEmail="mailadmin@sparkmail.warungkopi.my.id"
          accountName="Postmaster Admin"
        />
      </I18nextProvider>,
    );
    expect(screen.getByText("global_admin")).toBeTruthy();
  });

  it("renders horizontal Webmail top navigation tabs, top-right profile menu, and hides left sidebar toggle", () => {
    const account: MailboxAccount = {
      id: "acc-1",
      org_id: "org-1",
      domain_id: "dom-1",
      cos_name: "Default COS",
      email: "alice@sparkmail.warungkopi.my.id",
      local_part: "alice",
      display_name: "Alice Doe",
      role: "user",
      locale: "en",
      theme: "dark",
      status: "active",
      quota_mb: 1024,
      used_mb: 128,
      outbound_limit_hour: 100,
      totp_enabled: true,
      litigation_hold: false,
      created_at: "2026-01-01T00:00:00Z",
    };
    render(
      <I18nextProvider i18n={i18n}>
        <Navbar
          account={account}
          workspaceMode="webmail"
          currentTab="webmail"
          onSelectTab={() => undefined}
          onLogout={() => undefined}
          onOpenCommandPalette={() => undefined}
          isDark={false}
          onToggleTheme={() => undefined}
          onToggleSidebar={() => undefined}
        />
      </I18nextProvider>,
    );
    expect(
      screen.queryByRole("button", { name: /Collapse|Expand/i }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: /Webmail Workspace/i }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Calendar & Resources/i }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Contacts & Corporate GAL/i }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Tasks \(VTODO\)/i }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: /Briefcase WebDAV/i }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Settings$/i })).toBeTruthy();
    expect(screen.getByTestId("webmail-profile-btn")).toBeTruthy();
    expect(screen.queryByTestId("webmail-admin-area-btn")).toBeNull();

    render(
      <I18nextProvider i18n={i18n}>
        <Navbar
          account={{ ...account, role: "global_admin" }}
          workspaceMode="webmail"
          workspacePlane="webmail"
          currentTab="webmail"
          onSelectTab={() => undefined}
          onLogout={() => undefined}
          onOpenCommandPalette={() => undefined}
          isDark={false}
          onToggleTheme={() => undefined}
          canAccessAdmin
        />
      </I18nextProvider>,
    );
    const adminBtn = screen.getByTestId("webmail-admin-area-btn");
    expect(adminBtn.getAttribute("href")).toContain(":19443/");
  });
});
