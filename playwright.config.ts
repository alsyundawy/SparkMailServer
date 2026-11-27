import { defineConfig } from "@playwright/test";
import fs from "node:fs";

const chromiumPath = "/Applications/Chromium.app/Contents/MacOS/Chromium";
const chromePath =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (fs.existsSync(chromiumPath) ? chromiumPath : undefined);

const launchArgs = [
  "--disable-gpu",
  "--disable-dev-shm-usage",
  "--no-sandbox",
  "--disable-extensions",
  "--mute-audio",
  "--js-flags=--max-old-space-size=512",
];

const extraBrowserProjects = fs.existsSync(chromePath)
  ? [
      {
        name: "google-chrome",
        use: {
          browserName: "chromium" as const,
          launchOptions: {
            executablePath: chromePath,
            args: launchArgs,
          },
        },
      },
    ]
  : [];

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 45_000,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    headless: true,
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: launchArgs,
    },
  },
  projects: [
    {
      name: "chromium",
      use: { browserName: "chromium" },
    },
    {
      name: "firefox",
      use: {
        browserName: "firefox",
        launchOptions: {},
      },
    },
    {
      name: "webkit",
      use: {
        browserName: "webkit",
        launchOptions: {},
      },
    },
    ...extraBrowserProjects,
  ],
  webServer: {
    command:
      "npm --prefix frontend run preview -- --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
