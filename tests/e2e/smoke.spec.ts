import { expect, test } from "@playwright/test";
import { makePdf } from "../helpers/pdf";

test("owner uploads a PDF, shares a protected link, and sees page analytics", async ({
  page,
  browser,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const unique = Date.now();
  const email = `e2e+${unique}@example.com`;
  const title = `E2E Deck ${unique}`;
  const passcode = "2468";

  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByLabel("Document title").fill(title);
  await page.getByLabel("PDF file").setInputFiles({
    name: "e2e.pdf",
    mimeType: "application/pdf",
    buffer: await makePdf(2),
  });
  await page.getByRole("button", { name: "Upload document" }).click();
  const documentLink = page.getByRole("link", { name: title });
  await expect(documentLink).toBeVisible();
  await documentLink.click();
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]+$/);

  await page.getByLabel("Passcode (optional)").fill(passcode);
  await page.getByRole("button", { name: "Create link" }).click();
  await expect(page.getByText("Tracked link created")).toBeVisible();
  const oneTimeUrl = await page.locator("#one-time-url").inputValue();
  const viewerPath = new URL(oneTimeUrl).pathname;

  const viewerContext = await browser.newContext();
  const viewerPage = await viewerContext.newPage();
  const viewerErrors: string[] = [];
  viewerPage.on("pageerror", (error) => viewerErrors.push(error.message));
  const gateResponse = await viewerPage.goto(viewerPath);
  const gateHeaders = gateResponse?.headers() ?? {};
  // Next.js dev rewrites Cache-Control to "no-store, must-revalidate"; both modes must block caching.
  expect(gateHeaders["cache-control"] ?? "").toContain("no-store");
  expect(gateHeaders["cache-control"] ?? "").not.toContain("public");
  expect(gateHeaders["referrer-policy"]).toBe("no-referrer");
  expect(gateHeaders["x-robots-tag"]).toBe("noindex");
  expect(gateHeaders["x-content-type-options"]).toBe("nosniff");
  await expect(viewerPage.getByRole("heading", { name: "Protected document" })).toBeVisible();
  await expect(viewerPage.locator("body")).not.toContainText(title);

  await viewerPage.getByLabel("Passcode").fill("0000");
  await viewerPage.getByRole("button", { name: "Unlock document" }).click();
  await expect(viewerPage.locator("#passcode-error")).toContainText("Incorrect passcode");

  await viewerPage.getByLabel("Passcode").fill(passcode);
  await viewerPage.getByRole("button", { name: "Unlock document" }).click();
  await expect(viewerPage.getByRole("heading", { name: title })).toBeVisible();
  await expect(viewerPage.locator('[data-page="1"] canvas')).toBeVisible();
  await expect(viewerPage.locator('[data-page="2"] canvas')).toBeVisible();
  await expect(viewerPage.getByText("Page 1 of 2")).toBeVisible();

  await viewerPage.waitForTimeout(800);
  await viewerPage.locator('[data-page="2"]').scrollIntoViewIfNeeded();
  await expect(viewerPage.getByText("Page 2 of 2")).toBeVisible();
  await viewerPage.waitForTimeout(800);
  await viewerContext.close();

  await page.getByRole("link", { name: "Analytics" }).first().click();
  await expect(page).toHaveURL(/\/links\/[0-9a-f-]+$/);
  const totals = page.locator('section[aria-labelledby="totals-heading"] dd');
  await expect(totals.nth(0)).toHaveText("1");
  await expect(totals.nth(1)).toHaveText("1");
  await expect(totals.nth(2)).toHaveText("2");

  const pageEngagement = page.locator('section[aria-labelledby="pages-heading"]');
  await expect(pageEngagement.getByText("Page 1", { exact: true })).toBeVisible();
  await expect(pageEngagement.getByText("Page 2", { exact: true })).toBeVisible();

  expect(pageErrors).toEqual([]);
  expect(viewerErrors).toEqual([]);
});
