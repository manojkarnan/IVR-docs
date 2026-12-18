import assert from "node:assert/strict";
import { chromium } from "playwright";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:3000";
const TEST_EMAIL = process.env.E2E_EMAIL || "agent.e2e@test.local";
const TEST_PASSWORD = process.env.E2E_PASSWORD || "TestPass@123";

async function run() {
  const launchOpts = {
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  };
  let browser;
  try {
    browser = await chromium.launch({ ...launchOpts, channel: "chrome" });
  } catch {
    try {
      browser = await chromium.launch({ ...launchOpts, channel: "msedge" });
    } catch {
      browser = await chromium.launch(launchOpts);
    }
  }

  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await context.newPage();

  const consoleErrors = [];
  const serverErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  await page.addInitScript(() => {
    window.__xssTriggered = false;
  });

  // 1. Logged-out access to /clients/new redirects to /login?next=%2Fclients%2Fnew
  await page.goto(`${BASE_URL}/clients/new`, { waitUntil: "domcontentloaded" });
  await page.waitForURL((url) => url.pathname === "/login");
  const redirectedUrl = new URL(page.url());
  assert.equal(redirectedUrl.searchParams.get("next"), "/clients/new");

  // 2. Log in and verify automatic return to /clients/new
  await page.fill('input[type="text"], input[name="email"]', TEST_EMAIL);
  await page.fill('input[type="password"]', TEST_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => url.pathname === "/clients/new", { timeout: 15000 });
  await page.waitForSelector("text=Add New Client", { timeout: 15000 });

  // Verify no tokens in localStorage or sessionStorage (HttpOnly cookies only)
  const storedTokens = await page.evaluate(() => ({
    lsAccess: localStorage.getItem("access_token"),
    lsRefresh: localStorage.getItem("refresh_token"),
    ssAccess: sessionStorage.getItem("access_token"),
    ssRefresh: sessionStorage.getItem("refresh_token"),
  }));
  assert.deepEqual(storedTokens, {
    lsAccess: null,
    lsRefresh: null,
    ssAccess: null,
    ssRefresh: null,
  });

  // Verify 360px layout fits without horizontal page overflow
  const overflow360 = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1
  );
  assert.equal(overflow360, false, "Horizontal overflow detected at 360px width");

  // 3. Invalid-field validation: focuses first invalid input & sets aria-invalid
  await page.click('button[type="submit"]');
  const nameInput = page.getByLabel("Contact Name *");
  await nameInput.waitFor({ state: "visible" });
  assert.equal(await nameInput.getAttribute("aria-invalid"), "true");
  const isNameFocused = await nameInput.evaluate((el) => document.activeElement === el);
  assert.equal(isNameFocused, true, "First invalid field should be focused");

  // Fill invalid Indian phone -> should flag phone input with aria-invalid
  await nameInput.fill("கார்த்திக் ராஜன்");
  const phoneInput = page.getByLabel("Phone Number *");
  await phoneInput.fill("12345");
  await page.click('button[type="submit"]');
  assert.equal(await phoneInput.getAttribute("aria-invalid"), "true");
  const isPhoneFocused = await phoneInput.evaluate((el) => document.activeElement === el);
  assert.equal(isPhoneFocused, true, "Invalid phone field should be focused");

  // 4. Valid create + double-click protection -> single POST & single record on /clients
  let postCount = 0;
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/api/v1/clients")) {
      postCount += 1;
    }
  });

  await phoneInput.fill("098765 43299");
  await page.getByLabel("Email Address").fill("  Karthik.E2E@Example.COM ");
  await page.getByLabel("Pin Code").fill("600001");

  const submitBtn = page.getByRole("button", { name: /Create Client/i });
  await submitBtn.dblclick();

  await page.waitForURL((url) => url.pathname === "/clients", { timeout: 15000 });
  assert.equal(postCount, 1, `Expected single POST on double-click, saw ${postCount}`);

  // Confirm newly created Tamil client is immediately visible in list on /clients without reload
  const tamilRowLink = page.locator("main a:visible", { hasText: "கார்த்திக் ராஜன்" });
  await tamilRowLink.waitFor({ state: "visible", timeout: 15000 });
  const rowCount = await tamilRowLink.count();
  assert.equal(rowCount, 1, "Expected exactly 1 client row for double-click submit");

  // 5. XSS payload saved -> rendered safely as plain text
  await page.goto(`${BASE_URL}/clients/new`, { waitUntil: "domcontentloaded" });
  try {
    await page.waitForSelector("text=Add New Client", { timeout: 15000 });
  } catch (err) {
    console.error("Step 5 URL:", page.url(), "Console errors:", consoleErrors, "Server errors:", serverErrors);
    console.error("Body snippet:", (await page.locator("body").innerText()).slice(0, 500));
    throw err;
  }
  const xssPayload = "<img src=x onerror=\"window.__xssTriggered=true\">XSSSafe";
  await page.getByLabel("Contact Name *").fill(xssPayload);
  await page.getByLabel("Phone Number *").fill("9876543298");
  await page.getByRole("button", { name: /Create Client/i }).click();

  await page.waitForURL((url) => url.pathname === "/clients", { timeout: 15000 });
  await page.locator("main a:visible", { hasText: xssPayload }).waitFor({ state: "visible", timeout: 15000 });
  const xssRan = await page.evaluate(() => Boolean(window.__xssTriggered));
  assert.equal(xssRan, false, "XSS payload must never execute");

  assert.deepEqual(serverErrors, [], `Unexpected 5xx responses: ${serverErrors.join(", ")}`);
  assert.deepEqual(consoleErrors, [], `Unexpected console errors: ${consoleErrors.join(", ")}`);

  await browser.close();
  console.log("E2E_PASS: All /clients/new Playwright checks passed!");
}

run().catch((err) => {
  console.error("E2E_FAIL:", err);
  process.exit(1);
});
