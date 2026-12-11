import { test, expect } from "@playwright/test";
test("質問・参照元・見つからない質問", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "ナレッジ検索" }),
  ).toBeVisible();
  await expect(page.locator(".answer-body")).toContainText("3営業日前");
  await page.locator(".source").first().click();
  await expect(page.locator(".dialog mark")).toContainText("3営業日前");
  await page.getByRole("button", { name: "詳細を閉じる" }).click();
  await page
    .getByRole("textbox", { name: "AIへの質問" })
    .fill("宇宙船の操縦方法");
  await page.getByRole("button", { name: "AIに聞く" }).click();
  await expect(page.locator(".answer-body")).toContainText(
    "答えは見つかりませんでした",
  );
});
test("ページ保存後の検索と再読み込み", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await page
    .getByRole("textbox", { name: "ページタイトル" })
    .fill("テスト用社内ルール");
  await page
    .getByRole("textbox", { name: "ページ本文" })
    .fill("備品購入申請は毎週水曜日に総務部へ提出します。");
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await page.reload();
  await page.getByRole("textbox", { name: "AIへの質問" }).fill("備品購入申請");
  await page.getByRole("button", { name: "AIに聞く" }).click();
  await expect(page.locator(".answer-body")).toContainText("毎週水曜日");
});
test("社員表示では社長の資料を検索しない", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "社長フォルダ", exact: true })
    .first()
    .click();
  await page.locator("input[type=file]").setInputFiles({
    name: "経営機密.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("極秘計画の予算は500万円です。"),
  });
  await page.getByLabel("デモ権限").selectOption("member");
  await expect(
    page.getByRole("button", { name: "権限設定", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("textbox", { name: "AIへの質問" }).fill("極秘計画");
  await page.getByRole("button", { name: "AIに聞く" }).click();
  await expect(page.locator(".answer-body")).not.toContainText("500万円");
});
test("テキスト追加と版管理", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "共有フォルダ", exact: true })
    .first()
    .click();
  const file = {
    name: "備品.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("備品は火曜日に到着します。"),
  };
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(
    page.getByRole("button", { name: "TXT 備品.txt", exact: true }),
  ).toBeVisible();
  page.on("dialog", (d) => d.accept());
  await page.locator("input[type=file]").setInputFiles({
    ...file,
    buffer: Buffer.from("備品は木曜日に到着します。"),
  });
  await page.getByRole("button", { name: "TXT 備品.txt", exact: true }).click();
  await expect(page.locator(".dialog mark")).toContainText("木曜日");
  await page.getByRole("button", { name: "この版に戻す", exact: true }).click();
  await page.getByRole("button", { name: "TXT 備品.txt", exact: true }).click();
  await expect(page.locator(".dialog mark")).toContainText("火曜日");
});
test("未接続サービスを成功と表示しない", async ({ page }) => {
  await page.goto("/");
  for (const name of ["バックアップ", "脆弱性診断"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("main")).toContainText("未接続");
    await page
      .getByRole("button", {
        name: "今すぐ" + (name === "バックアップ" ? "バックアップ" : "診断"),
      })
      .click();
    await expect(page.getByRole("status")).toContainText("実行できません");
  }
});
test("スマホ画面のナビゲーションと横幅", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "ナレッジ検索" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "メニューを開く" }).click();
  await page.getByRole("button", { name: "権限設定", exact: true }).click();
  await expect(page.getByRole("heading", { name: "権限設定" })).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});
