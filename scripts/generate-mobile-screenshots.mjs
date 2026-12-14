#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const require = createRequire(path.join(rootDir, "apps", "web", "package.json"));
const { chromium } = require("playwright");
const outDir = path.join(rootDir, "fastlane", "metadata", "android", "en-US", "images", "phoneScreenshots");

function startVite(cwd, port) {
  return spawn("npx", ["vite", "--port", String(port)], {
    cwd,
    env: process.env,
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

async function main() {
  mkdirSync(outDir, { recursive: true });
  const mobileProc = startVite(path.join(rootDir, "apps", "mobile"), 5180);

  const cleanup = () => {
    if (mobileProc.pid) {
      try {
        process.kill(-mobileProc.pid, "SIGTERM");
      } catch {
        // already exited
      }
    }
  };

  try {
    await waitForServer("http://localhost:5180/");
    const executablePath = getExecutablePath();
    const browser = await chromium.launch(executablePath ? { executablePath } : {});
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      locale: "en-US",
    });
    const page = await ctx.newPage();

    await page.goto("http://localhost:5180/", { waitUntil: "networkidle" });
    await page.waitForTimeout(500);

    // Create initial vault if welcome dialog is shown
    const vaultSubmit = page.getByTestId("vault-submit");
    if (await vaultSubmit.count()) {
      await page.getByTestId("vault-path").fill("Jotter");
      await vaultSubmit.click();
      await page.waitForTimeout(400);
    }

    // Create a project if none exist
    const menuBtn = page.locator('button[aria-label*="Menu"], button[aria-label*="menu"], [data-testid="menu-button"]').first();
    if (await menuBtn.count()) {
      await menuBtn.click();
      await page.waitForTimeout(200);
      const newProj = page.getByTestId("drawer-new-project");
      if (await newProj.count()) {
        await newProj.click();
        await page.waitForTimeout(200);
        const projInput = page.locator('input[placeholder*="project" i], input[placeholder*="Project" i], input[placeholder*="Name" i]').first();
        if (await projInput.count()) {
          await projInput.fill("Jotter");
          await projInput.press("Enter");
          await page.waitForTimeout(300);
        }
        await page.keyboard.press("Escape");
        await page.waitForTimeout(200);
      }
    }

    // Add demo tasks via QuickAddSheet
    const addBtn = page.getByTestId("fab");
    if (await addBtn.count()) {
      await addBtn.click();
      await page.waitForTimeout(250);
      const input = page.getByTestId("quick-add-input");
      const submit = page.getByTestId("quick-add-submit");
      for (const title of [
        "Review F-Droid metadata !tomorrow p1 #release",
        "Draft weekly standup notes #work",
        "Update Capacitor plugins p2 #mobile",
      ]) {
        await input.fill(title);
        await submit.click();
        await page.waitForTimeout(150);
      }
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
    }

    await page.screenshot({ path: path.join(outDir, "01-board.png") });

    // Dark theme
    await page.evaluate(() => document.documentElement.classList.add("theme-frost"));
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(outDir, "02-board-dark.png") });

    await browser.close();
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
