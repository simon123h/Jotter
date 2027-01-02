#!/usr/bin/env node
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const require = createRequire(path.join(rootDir, "apps", "web", "package.json"));
const { chromium } = require("playwright");
const outDir = path.join(rootDir, "fastlane", "metadata", "android", "en-US", "images", "phoneScreenshots");
const docsAssetsDir = path.join(rootDir, "docs", "assets");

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

async function addTask(page, text) {
  const input = page.getByTestId("quick-add-input");
  const submit = page.getByTestId("quick-add-submit");
  await input.fill(text);
  await page.waitForTimeout(200);
  await submit.click();
  await page.waitForTimeout(250);
}

async function addChecklistItem(page, text) {
  const input = page.getByTestId("checklist-add-input");
  await input.fill(text);
  await page.getByTestId("checklist-add").click();
  await page.waitForTimeout(150);
}

async function setSelectOption(page, testId, pattern) {
  const select = page.getByTestId(testId);
  const options = await select.locator("option").evaluateAll((opts) =>
    opts.map((o) => ({ value: o.value, text: o.textContent?.trim() || "" }))
  );
  const match = options.find((o) => pattern.test(o.text) || pattern.test(o.value));
  if (match) {
    await select.selectOption(match.value);
    await page.waitForTimeout(250);
  }
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  mkdirSync(docsAssetsDir, { recursive: true });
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

    // Create initial vault on onboarding screen
    const vaultSubmit = page.getByTestId("vault-submit");
    if (await vaultSubmit.count()) {
      await page.getByTestId("vault-path").fill("Jotter");
      await vaultSubmit.click();
      await page.waitForTimeout(500);
    }

    // Create "Home" project
    const createFirst = page.getByTestId("create-first-project");
    if (await createFirst.count()) {
      await createFirst.click();
      await page.waitForTimeout(250);
      await page.locator('[role="dialog"] input').first().fill("Home");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(500);
    }

    // Switch to "To Do" tab so new tasks land there
    const todoTab = page.getByRole("tab", { name: /To Do/i });
    if (await todoTab.count()) {
      await todoTab.click();
      await page.waitForTimeout(250);
    }

    // Add everyday tasks via QuickAddSheet (deadlines via "!", no future planned dates so all stay visible on Board)
    await page.getByTestId("fab").click();
    await page.waitForTimeout(250);
    for (const title of [
      "Buy groceries for dinner #errands",
      "Book dentist appointment p1 !tomorrow #health",
      "Fix kitchen drawer hinge p2 #home",
      "Return library books !friday #errands",
      "Plan weekend hike #outdoors",
      "Organize photo album #home",
      "Water balcony plants #home",
    ]) {
      await addTask(page, title);
    }
    await page.getByTestId("sheet-backdrop").click({ position: { x: 10, y: 10 } });
    await page.waitForTimeout(400);

    // Ensure "To Do" tab is active
    if (await todoTab.count()) {
      await todoTab.click();
      await page.waitForTimeout(300);
    }
    console.log("Visible To Do rows:", await page.getByTestId("row-title").allTextContents());

    // Enrich "Buy groceries for dinner" with a checklist, color, and Today plan
    await page.getByTestId("row-title").filter({ hasText: "Buy groceries" }).first().click();
    await page.waitForTimeout(350);
    await addChecklistItem(page, "Oats");
    await addChecklistItem(page, "Fresh pasta");
    await addChecklistItem(page, "Cherry tomatoes");
    await addChecklistItem(page, "Fresh basil");
    const mdCheckboxes = page.locator('[data-testid="markdown"] input[type="checkbox"]');
    if ((await mdCheckboxes.count()) >= 2) {
      await mdCheckboxes.nth(0).click();
      await page.waitForTimeout(150);
      await mdCheckboxes.nth(1).click();
      await page.waitForTimeout(150);
    }
    await setSelectOption(page, "task-planned", /^today$/i);
    const blueColor = page.getByTestId("color-blue");
    if (await blueColor.count()) await blueColor.click();
    await page.waitForTimeout(200);
    await page.getByTestId("task-back").click();
    await page.waitForTimeout(350);

    // Plan "Book dentist appointment" and "Fix kitchen drawer hinge" for Today
    await page.getByTestId("row-title").filter({ hasText: "Book dentist" }).first().click();
    await page.waitForTimeout(300);
    await setSelectOption(page, "task-planned", /^today$/i);
    await page.getByTestId("task-back").click();
    await page.waitForTimeout(300);

    await page.getByTestId("row-title").filter({ hasText: "Fix kitchen drawer" }).first().click();
    await page.waitForTimeout(300);
    await setSelectOption(page, "task-planned", /^today$/i);
    await page.getByTestId("task-back").click();
    await page.waitForTimeout(300);

    // Move "Organize photo album" to In Progress and "Water balcony plants" to Done
    await page.getByTestId("row-title").filter({ hasText: "Organize photo album" }).first().click();
    await page.waitForTimeout(300);
    await setSelectOption(page, "task-bucket", /in progress|doing/i);
    await page.getByTestId("task-back").click();
    await page.waitForTimeout(350);

    await page.getByTestId("row-title").filter({ hasText: "Water balcony plants" }).first().click();
    await page.waitForTimeout(300);
    await setSelectOption(page, "task-bucket", /done/i);
    await page.getByTestId("task-back").click();
    await page.waitForTimeout(400);

    // 1. Light Board view
    const boardPath = path.join(outDir, "01-board.png");
    await page.screenshot({ path: boardPath });
    copyFileSync(boardPath, path.join(docsAssetsDir, "screenshot-mobile-light.png"));

    // Plan "Return library books" for Tomorrow and "Plan weekend hike" for This week so Planning view is rich
    await page.getByTestId("row-title").filter({ hasText: "Return library books" }).first().click();
    await page.waitForTimeout(300);
    await setSelectOption(page, "task-planned", /^tomorrow$/i);
    await page.getByTestId("task-back").click();
    await page.waitForTimeout(300);

    await page.getByTestId("row-title").filter({ hasText: "Plan weekend hike" }).first().click();
    await page.waitForTimeout(300);
    await setSelectOption(page, "task-planned", /this week|week/i);
    await page.getByTestId("task-back").click();
    await page.waitForTimeout(300);

    // 2. Light Planning view
    await page.getByTestId("view-planning").click();
    await page.waitForTimeout(400);
    const todayTab = page.getByRole("tab", { name: /Today/i });
    if (await todayTab.count()) {
      await todayTab.click();
      await page.waitForTimeout(300);
    }
    const planningPath = path.join(outDir, "02-planning.png");
    await page.screenshot({ path: planningPath });
    copyFileSync(planningPath, path.join(docsAssetsDir, "screenshot-mobile-planning.png"));

    // 3. Dark Task Detail page ("Buy groceries for Sunday dinner")
    await page.getByTestId("view-board").click();
    await page.waitForTimeout(300);
    await page.getByTestId("row-title").filter({ hasText: "Buy groceries" }).first().click();
    await page.waitForTimeout(350);
    await page.evaluate(() => document.documentElement.classList.add("theme-frost"));
    await page.waitForTimeout(200);
    const taskDarkPath = path.join(outDir, "03-task-dark.png");
    await page.screenshot({ path: taskDarkPath });
    copyFileSync(taskDarkPath, path.join(docsAssetsDir, "screenshot-mobile-dark.png"));

    await browser.close();
    console.log("Generated 3 mobile screenshots in", outDir, "and", docsAssetsDir);
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
