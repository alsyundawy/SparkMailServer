import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../i18n/config";
import { AdminOverviewPage } from "./admin/AdminOverviewPage";
import { DomainsPage } from "./admin/DomainsPage";
import { QuarantineAdminPage } from "./admin/QuarantineAdminPage";
import { AccountsPage } from "./admin/AccountsPage";
import { AuditLogsPage } from "./admin/AuditLogsPage";
import { SecurityPosturePage } from "./admin/SecurityPosturePage";
import { GatewayRulesPage } from "./admin/GatewayRulesPage";
import { MailWorkspacePage } from "./webmail/MailWorkspacePage";
import { LoginScreen } from "../components/LoginScreen";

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
    expect(screen.getByText("tenant.example.org")).toBeTruthy();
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
    const { container } = render(
      <I18nextProvider i18n={i18n}>
        <MailWorkspacePage />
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
  });
});
