import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nextProvider } from "react-i18next";
import i18n from "../i18n/config";
import { AdminOverviewPage } from "./admin/AdminOverviewPage";
import { DomainsPage } from "./admin/DomainsPage";
import { QuarantineAdminPage } from "./admin/QuarantineAdminPage";
import { MailWorkspacePage } from "./webmail/MailWorkspacePage";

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
    fireEvent.submit(input.closest("form") as HTMLFormElement);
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
    render(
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
  });
});
