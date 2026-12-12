import { test, expect } from "@playwright/test";
test("nonce CSP permits hydration and inline QR, blocks injected scripts, keeps PC popup", async ({
  page,
}) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy"))
      violations.push(message.text());
  });
  await page.route("**/api/auth/native", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "qr")
      return route.fulfill({
        json: {
          id: "local-qr",
          number: 42,
          qr: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aPioAAAAASUVORK5CYII=",
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      });
    if (data.action === "poll")
      return route.fulfill({ json: { status: "pending" } });
    if (data.action === "popup")
      return route.fulfill({
        json: {
          url: "http://127.0.0.1:35271/local-passkey-fixture",
          state: "local-state",
        },
      });
    return route.fulfill({ json: { ok: true } });
  });
  await page.context().route("**/local-passkey-fixture", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>Local passkey fixture</title><p>Local authentication fixture</p>",
    }),
  );
  const response = await page.goto("/");
  const policy = response!.headers()["content-security-policy"];
  expect(policy).not.toMatch(/script-src[^;]*unsafe-(?:inline|eval)/);
  await expect(
    page.getByAltText("スマホで本人確認するログイン用QRコード"),
  ).toBeVisible();
  await expect(page.getByLabel("確認番号 42")).toBeVisible();
  const scripts = await page
    .locator("script:not([src])")
    .evaluateAll((nodes) =>
      nodes
        .filter((n) => n.textContent)
        .map((n) => (n as HTMLScriptElement).nonce),
    );
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.every((n) => n && policy.includes(`'nonce-${n}'`))).toBe(true);
  expect(violations).toEqual([]);
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: "このPCのパスキーで認証" }).click();
  const popup = await popupPromise;
  await popup.waitForURL("**/local-passkey-fixture");
  await expect(popup.getByText("Local authentication fixture")).toBeVisible();
  await popup.close();
  await page.evaluate(() => {
    const button = document.createElement("button");
    button.textContent = "CSP injection probe";
    button.setAttribute("onclick", "window.__cspInjected=true");
    document.body.append(button);
  });
  await page.getByRole("button", { name: "CSP injection probe" }).click();
  expect(
    await page.evaluate(() => Boolean((window as any).__cspInjected)),
  ).toBe(false);
});
