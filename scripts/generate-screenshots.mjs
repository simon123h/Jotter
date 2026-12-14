#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const require = createRequire(path.join(rootDir, "apps", "web", "package.json"));
const { chromium } = require("playwright");
const assetsDir = path.join(rootDir, "docs", "assets");

function startVite(cwd, port, env = {}) {
  return spawn("npx", ["vite", "--port", String(port)], {
    cwd,
    env: { ...process.env, ...env },
    stdio: "ignore",
    detached: true,
  });
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // server not ready yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function getExecutablePath() {
  const candidates = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"];
  return candidates.find((p) => existsSync(p));
}

async function captureThemePair(page, baseName) {
  await page.screenshot({ path: path.join(assetsDir, `${baseName}-light.png`) });
  await page.evaluate(() => document.documentElement.classList.add("theme-frost"));
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(assetsDir, `${baseName}-dark.png`) });
  await page.evaluate(() => document.documentElement.classList.remove("theme-frost"));
}

async function main() {
  const webProc = startVite(path.join(rootDir, "apps", "web"), 5179, { VITE_DEMO_MODE: "true" });
  const mobileProc = startVite(path.join(rootDir, "apps", "mobile"), 5180);

  const cleanup = () => {
    for (const proc of [webProc, mobileProc]) {
      if (proc.pid) {
        try {
          process.kill(-proc.pid, "SIGTERM");
        } catch {
          // already exited
        }
      }
    }
  };

  try {
    await Promise.all([
      waitForServer("http://localhost:5179/"),
      waitForServer("http://localhost:5180/"),
    ]);

    const executablePath = getExecutablePath();
    const browser = await chromium.launch(executablePath ? { executablePath } : {});

    // 1. Web: Kanban & Eisenhower Matrix
    const webCtx = await browser.newContext({
      viewport: { width: 1280, height: 760 },
      locale: "en-US",
    });
    const webPage = await webCtx.newPage();
    await webPage.goto("http://localhost:5179/", { waitUntil: "networkidle" });
    await webPage.waitForTimeout(400);
    await webPage.getByText("Demo Project").first().click();
    await webPage.waitForTimeout(600);
    await captureThemePair(webPage, "screenshot-kanban");

    await webPage.getByText("Matrix", { exact: true }).click();
    await webPage.waitForTimeout(600);
    await captureThemePair(webPage, "screenshot-matrix");
    await webCtx.close();

    // 2. Mobile: Board view with sample tasks
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      locale: "en-US",
    });
    const mobilePage = await mobileCtx.newPage();
    await mobilePage.goto("http://localhost:5180/", { waitUntil: "networkidle" });
    await mobilePage.waitForTimeout(400);

    const inputs = mobilePage.locator("input");
    await inputs.nth(0).fill("Jotter");
    await inputs.nth(1).fill("Work");
    await mobilePage.getByTestId("vault-submit").click();
    await mobilePage.waitForTimeout(500);

    await mobilePage.getByRole("button", { name: "Create project" }).click();
    await mobilePage.waitForTimeout(300);
    await mobilePage.locator("input").first().fill("Product Launch");
    await mobilePage.keyboard.press("Enter");
    await mobilePage.waitForTimeout(500);

    await mobilePage.getByText("To Do").click();
    await mobilePage.waitForTimeout(300);

    const mobileTasks = [
      "Finalize API rate limiting !high #backend",
      "Write migration guide for v2.0 !medium #docs",
      "Fix mobile drawer swipe gesture !high #mobile",
      "Update dependencies & run audit #chore",
    ];
    for (const title of mobileTasks) {
      await mobilePage.locator("button").last().click();
      await mobilePage.waitForTimeout(250);
      const dialog = mobilePage.locator('[role="dialog"]');
      await dialog.locator("input").first().fill(title);
      await dialog.locator('button[type="submit"]').click();
      await mobilePage.waitForTimeout(300);
      await mobilePage.keyboard.press("Escape");
      await mobilePage.waitForTimeout(250);
    }

    await mobilePage.locator('[data-testid="task-page"] button').first().click();
    await mobilePage.waitForTimeout(400);
    await captureThemePair(mobilePage, "screenshot-mobile");
    await mobileCtx.close();

    await browser.close();
    console.log("Generated all three screenshots in docs/assets/");
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
