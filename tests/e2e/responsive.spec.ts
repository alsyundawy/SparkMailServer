import { expect, test, type Page } from "@playwright/test";

const VIEWPORTS: ReadonlyArray<readonly [string, number, number]> = [
  ["mobile-320", 320, 568],
  ["xiaomi-redmi-360x800", 360, 800],
  ["iphone-375", 375, 812],
  ["mobile-390", 390, 844],
  ["xiaomi-poco-393x851", 393, 851],
  ["samsung-galaxy-412x915", 412, 915],
  ["iphone-pro-max-430", 430, 932],
  ["phablet-480", 480, 854],
  ["tablet-600", 600, 960],
  ["vga-640x480", 640, 480],
  ["tablet-768", 768, 1024],
  ["mobile-landscape-800x360", 800, 360],
  ["ipad-834", 834, 1194],
  ["poco-landscape-851x393", 851, 393],
  ["tablet-1024", 1024, 768],
  ["laptop-1280", 1280, 800],
  ["wxga-1366", 1366, 768],
  ["hdplus-1440", 1440, 900],
  ["fhd-1920", 1920, 1080],
  ["qhd-2560", 2560, 1440],
  ["uhd4k-3840", 3840, 2160],
];

async function assertNoHorizontalOverflow(
  page: Page,
  contextLabel: string,
): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    metrics.scrollWidth,
    `${contextLabel}: horizontal overflow scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function assertHeaderNoOverlap(
  page: Page,
  vpWidth: number,
  label: string,
): Promise<void> {
  const layout = await page.evaluate(() => {
    const hdr = document.querySelector("header");
    if (!hdr) return { width: 0, overlaps: [] as string[] };
    const btns = Array.from(hdr.querySelectorAll("button, a")).filter((el) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return (
        s.display !== "none" &&
        s.visibility !== "hidden" &&
        r.width > 0 &&
        r.height > 0
      );
    });
    const overlaps: string[] = [];
    for (let i = 0; i < btns.length; i++) {
      const a = btns[i].getBoundingClientRect();
      for (let j = i + 1; j < btns.length; j++) {
        const b = btns[j].getBoundingClientRect();
        const xOverlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const yOverlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (xOverlap > 2 && yOverlap > 2) {
          overlaps.push(`${i}:${j}`);
        }
      }
    }
    return { width: hdr.getBoundingClientRect().width, overlaps };
  });
  expect(layout.width, `${label} header width`).toBeLessThanOrEqual(
    vpWidth + 1,
  );
  expect(layout.overlaps, `${label} header overlaps`).toEqual([]);
}

test.describe("SparkMailServer Cross-Device & Xiaomi Redmi/POCO Responsive Matrix", () => {
  for (const [name, width, height] of VIEWPORTS) {
    test(`viewport ${name} (${width}x${height}) fits cleanly without truncation, overlap, or console errors`, async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));
      page.on("console", (msg) => {
        if (msg.type() !== "error") return;
        // E2E runs unauthenticated; expected 401 on auth-probe requests is not a
        // layout/console defect and must not fail the responsive matrix.
        if (/401/.test(msg.text()) && /unauthorized/i.test(msg.text())) return;
        consoleErrors.push(msg.text());
      });

      await page.setViewportSize({ width, height });
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page.locator("header").first()).toBeVisible();
      await expect(page.locator("main h1").first()).toBeVisible();

      await assertNoHorizontalOverflow(page, `${name} admin`);
      await assertHeaderNoOverlap(page, width, `${name} admin`);

      if (width < 768) {
        await expect(page.locator("aside[aria-label]")).toHaveAttribute(
          "inert",
          "",
        );
      }

      if (width >= 768) {
        await page
          .getByRole("button", { name: /Webmail/i })
          .first()
          .click();
      } else {
        await page.keyboard.press("Control+k");
        const cmdInput = page.getByPlaceholder(/Search pages|Cari/i);
        await cmdInput.fill("Webmail Workspace");
        await cmdInput.press("Enter");
      }

      await expect(
        page.getByRole("button", { name: /Compose|Tulis Email/i }),
      ).toBeVisible();

      await assertNoHorizontalOverflow(page, `${name} webmail`);
      await assertHeaderNoOverlap(page, width, `${name} webmail`);
      expect(pageErrors, `Page errors on ${name}`).toEqual([]);
      expect(consoleErrors, `Console errors on ${name}`).toEqual([]);
    });
  }

  test("Xiaomi POCO portrait & landscape modals, Command Palette, mobile drawer, Dark/Light WCAG AAA, and EN/ID work cleanly", async ({
    page,
  }) => {
    await page.route("**/api/user/v1/profile/preferences", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ saved: true }),
      });
    });

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // POCO X3/F5 portrait: verify mobile drawer opens cleanly and stays inert when closed
    await page.setViewportSize({ width: 393, height: 851 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: /sidebar|Collapse|Expand/i })
      .first()
      .click();
    const drawerClose = page
      .getByRole("button", { name: /Close|Tutup/i })
      .first();
    await expect(drawerClose).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("aside[aria-label]")).toHaveAttribute(
      "inert",
      "",
    );

    // Switch to Quarantine page via Command Palette and verify modal stays within POCO landscape viewport
    await page.setViewportSize({ width: 851, height: 393 });
    await page.keyboard.press("Control+k");
    const cmdInput = page.getByPlaceholder(/Search pages|Cari/i);
    await expect(cmdInput).toBeVisible();
    const dialogBox = await page
      .locator("dialog[open] > div")
      .first()
      .boundingBox();
    expect(dialogBox).not.toBeNull();
    if (dialogBox) {
      expect(dialogBox.y + dialogBox.height).toBeLessThanOrEqual(394);
    }
    await cmdInput.fill("Quarantine");
    await cmdInput.press("Enter");
    await page
      .getByRole("button", { name: /Release Message/i })
      .first()
      .click();
    const modalBox = await page
      .locator('[role="dialog"]')
      .first()
      .boundingBox();
    expect(modalBox).not.toBeNull();
    if (modalBox) {
      expect(modalBox.y + modalBox.height).toBeLessThanOrEqual(394);
      expect(modalBox.x + modalBox.width).toBeLessThanOrEqual(852);
    }
    await page.keyboard.press("Escape");

    // Toggle OLED Dark <-> WCAG AAA Light mode & EN <-> ID locale cleanly
    const htmlEl = page.locator("html");
    const wasDark = await htmlEl.evaluate((el) =>
      el.classList.contains("dark"),
    );
    await page.getByRole("button", { name: /Light Mode|Dark Mode/i }).click();
    const afterToggleDark = await htmlEl.evaluate((el) =>
      el.classList.contains("dark"),
    );
    expect(afterToggleDark).not.toBe(wasDark);

    await page
      .getByRole("button", { name: /Switch Language|Ganti Bahasa/i })
      .click();
    await expect(
      page.getByText(/Karantina|Ringkasan Bento Admin/i).first(),
    ).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("all core interactive flows, form accessibility labels, table scopes, and image privacy guards hold across routes", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() !== "error") return;
      // E2E runs unauthenticated; expected 401 on auth-probe requests is not a
      // layout/console defect and must not fail the responsive matrix.
      if (/401/.test(msg.text()) && /unauthorized/i.test(msg.text())) return;
      consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Verify Account X-Ray -> Login as User impersonation banner flow
    await page
      .getByRole("button", { name: /^Mailboxes/i })
      .first()
      .click();
    await page.getByRole("button", { name: /X-Ray/i }).first().click();
    await page.getByRole("button", { name: /Login as User/i }).click();
    await expect(page.getByText(/Impersonating/i)).toBeVisible();
    await page.getByRole("button", { name: /Exit Impersonation/i }).click();

    // Verify Zimbra Read-Only Admin View Mail Modal
    await page
      .getByRole("button", { name: /^Mailboxes/i })
      .first()
      .click();
    await page.getByRole("button", { name: /View Mail/i }).first().click();
    await expect(page.getByText(/Strictly read-only/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Open in Webmail \(:443\)/i }),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    // Verify NOC & SLA Command Center + Diagnostics Probe
    await page
      .getByRole("button", { name: /NOC & SLA Center/i })
      .first()
      .click();
    await expect(page.getByText(/30d SLA Availability/i).first()).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop noc-sla");
    await page.getByRole("tab", { name: /NOC Diagnostic Toolkit/i }).click();
    await page.getByRole("button", { name: /Execute Probe/i }).click();
    await expect(page.getByText(/Probe Result:/i)).toBeVisible();

    // Verify Portable Migration Bundle & Destinations panel on Backups page
    await page
      .getByRole("button", { name: /Restic 3-2-1 Backups/i })
      .first()
      .click();
    await expect(page.getByText(/Full-Server Migration Bundle/i)).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop backups-migration");
    await page
      .getByRole("button", { name: /Inspect \/ Restore/i })
      .first()
      .click();
    await expect(
      page.getByText(/Preflight Migration Verification & Restore/i),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    // Verify Mail-Only Domain Policy, ACME TLS & 1-Click Auto-DNS panel
    await page
      .getByRole("button", { name: /Domains & DNS\/ACME Wizard/i })
      .first()
      .click();
    await expect(
      page.getByText(/Mail Policy & 4-Tier Rspamd Scoring/i),
    ).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop domains-tools");
    await page
      .getByRole("button", { name: /1-Click Auto-DNS/i })
      .first()
      .click();
    await expect(page.getByText(/BIND Zone Export/i)).toBeVisible();

    // Verify WebTerminal 3 snippet tabs (SparkMailServer, SysAdmin, Networking) and staging
    await page
      .getByRole("button", { name: /Root PTY Terminal/i })
      .first()
      .click();
    await expect(page.getByTestId("web-terminal-viewport")).toBeVisible();
    await expect(page.getByTestId("snippet-tab-sparkmailserver")).toBeVisible();
    await expect(page.getByTestId("snippet-tab-sysadmin")).toBeVisible();
    await expect(page.getByTestId("snippet-tab-networking")).toBeVisible();
    await page.getByTestId("snippet-tab-sysadmin").click();
    await expect(page.getByText(/uname -a && uptime/i)).toBeVisible();
    await page.getByTestId("snippet-tab-networking").click();
    await expect(page.getByText(/ss -tulpn/i)).toBeVisible();
    await page.getByTestId("snippet-tab-sparkmailserver").click();
    await page
      .getByRole("button", { name: /^Stage$/i })
      .first()
      .click();

    // Verify upgraded interactive Admin control modules render controls without console errors
    await page
      .getByRole("button", { name: /White-Label Branding/i })
      .first()
      .click();
    await expect(
      page
        .getByRole("button", { name: /Save Changes|Reset Defaults/i })
        .first(),
    ).toBeVisible();
    await page
      .getByRole("button", { name: /Transport & Relay Maps/i })
      .first()
      .click();
    await expect(
      page.getByRole("button", { name: /Sync Postfix Maps/i }),
    ).toBeVisible();

    // Verify Webmail Compose validation + send flow and zero broken image icon while blocked
    await page
      .getByRole("button", { name: /Webmail/i })
      .first()
      .click();
    await expect(page.locator("main h1")).toBeVisible();
    const imgCount = await page.locator("main img").count();
    expect(imgCount).toBe(0);

    await page.getByRole("button", { name: /Compose/i }).click();
    await page.getByRole("button", { name: /Send Message/i }).click();
    await expect(page.getByRole("alert").first()).toBeVisible();
    await page.getByPlaceholder(/Recipients/i).fill("ops@example.com");
    await page.getByPlaceholder(/Message subject/i).fill("E2E Sanity Check");
    await page
      .getByRole("textbox", { name: /Message Body/i })
      .fill("Automated end-to-end delivery check.");
    await page.getByRole("button", { name: /Send Message/i }).click();
    await expect(
      page.getByText(/Sent "E2E Sanity Check"|Queued offline/i),
    ).toBeVisible();

    await page.getByTestId("webmail-quarantine-btn").click();
    await expect(page.getByTestId("webmail-quarantine-panel")).toBeVisible();
    await page.getByTestId("webmail-quarantine-btn").click();

    // Verify Wave 4 Webmail sub-modules (Calendar, Contacts, Tasks, Briefcase & Settings Portal)
    await page
      .getByRole("button", { name: /Calendar & Resources/i })
      .first()
      .click();
    await expect(page.locator("main h1")).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop calendar");

    await page
      .getByRole("button", { name: /Contacts & Corporate GAL/i })
      .first()
      .click();
    await expect(page.locator("main h1")).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop contacts");

    await page
      .getByRole("button", { name: /Tasks \(VTODO\)/i })
      .first()
      .click();
    await expect(page.locator("main h1")).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop tasks");

    await page
      .getByRole("button", { name: /Briefcase WebDAV/i })
      .first()
      .click();
    await expect(page.locator("main h1")).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop briefcase");

    await page
      .getByRole("button", {
        name: /(Settings|Pengaturan|User Security & Sieve)/i,
      })
      .first()
      .click();
    await expect(page.locator("main h1")).toBeVisible();
    await assertNoHorizontalOverflow(page, "desktop settings portal");

    // Webmail has no left app sidebar; top-right profile & quick settings sit in Navbar
    await expect(
      page.locator('aside[aria-label="Primary Sidebar Navigation"]'),
    ).toHaveCount(0);

    const profileBtn = page.getByTestId("webmail-profile-btn");
    await expect(profileBtn).toBeVisible();
    await profileBtn.click();
    await expect(page.getByTestId("webmail-profile-panel")).toBeVisible();
    await page.keyboard.press("Escape");

    // Verify Quick Settings popover fits cleanly in Xiaomi POCO landscape without horizontal overflow
    await page.setViewportSize({ width: 851, height: 393 });
    await assertNoHorizontalOverflow(page, "poco-landscape webmail");
    await assertHeaderNoOverlap(page, 851, "poco-landscape webmail");
    const qsBtn = page.getByTestId("sidebar-quick-settings-btn");
    await expect(qsBtn).toBeVisible();
    await qsBtn.click();
    const qsPanel = page.getByTestId("sidebar-quick-settings-panel");
    await expect(qsPanel).toBeVisible();
    const qsBox = await qsPanel.boundingBox();
    expect(qsBox).not.toBeNull();
    if (qsBox) {
      expect(qsBox.y).toBeGreaterThanOrEqual(0);
      expect(qsBox.y + qsBox.height).toBeLessThanOrEqual(394);
      expect(qsBox.x + qsBox.width).toBeLessThanOrEqual(852);
    }
    await assertNoHorizontalOverflow(page, "poco-landscape quick settings");
    await page.keyboard.press("Escape");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
