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
  await page.getByRole("button", { name: "編集", exact: true }).click();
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
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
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
test("資料を追加した内容をFoldersで読み、検索で該当箇所へ移動できる", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await page.getByLabel("資料をアップロード", { exact: true }).setInputFiles({
    name: "備品.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("備品は火曜日に到着します。\n次の備品は木曜日です。"),
  });
  await expect(page.locator(".studio-upload-result")).toContainText(
    "デモに追加済み",
  );
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "備品.txt", exact: true }).click();
  await expect(page.locator(".file-content-scroll")).toContainText("木曜日");
  await expect(page.locator(".studio-file-drop")).toHaveCount(0);
  await expect(page.locator(".studio-folder-grid")).toHaveCount(0);
  await page.getByLabel("資料内を検索").fill("木曜日");
  await page
    .locator(".file-content-find")
    .getByRole("button", { name: "検索", exact: true })
    .click();
  await expect(page.locator(".file-content-scroll mark.active")).toHaveText(
    "木曜日",
  );
  const heights = await page
    .locator(".studio-reader-layout > .card")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getBoundingClientRect().height),
    );
  expect(heights[0]).toBe(heights[1]);
});
test("追加したPDF本文をFoldersでページ番号付き表示する", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  const previewResponse = page.waitForResponse((response) =>
    response.url().includes("/api/local/document-preview"),
  );
  await page
    .getByLabel("資料をアップロード", { exact: true })
    .setInputFiles("tests/fixtures/upload-guide.pdf");
  const response = await previewResponse;
  expect(response.status()).toBe(200);
  await expect(page.locator(".studio-upload-result")).toContainText(
    "デモに追加済み",
  );
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page
    .getByRole("button", { name: "upload-guide.pdf", exact: true })
    .click();
  await expect(page.locator(".file-content-scroll")).toContainText(
    "BudgetPenguin",
  );
  await page.getByLabel("資料内を検索").fill("BudgetPenguin");
  await page
    .locator(".file-content-find")
    .getByRole("button", { name: "検索", exact: true })
    .click();
  await expect(
    page
      .locator(".file-content-page")
      .filter({ has: page.locator("mark.active") }),
  ).toContainText("2ページ");
});
test("未接続サービスを成功と表示しない", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "管理", exact: true }).click();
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
  await page.getByRole("button", { name: "管理", exact: true }).click();
  await page
    .locator(".studio-admin-tabs")
    .getByRole("button", { name: "権限", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "管理", level: 1 }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
});

test("Pagesは文書プレビューを表示し、別ページの保存内容を維持する", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await expect(page.locator(".page-document-steps li")).toHaveCount(3);
  await expect(page.locator(".page-document-memo")).toBeVisible();
  await expect(page.locator(".studio-page-options")).not.toHaveAttribute(
    "open",
  );
  await page.getByLabel("ページタイトル").fill("保存したページA");
  await page.getByRole("button", { name: "編集", exact: true }).click();
  await page.getByLabel("ページ本文").fill("最初のページの本文");
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await page.getByRole("button", { name: "新しいページ", exact: true }).click();
  await page.getByLabel("ページタイトル").fill("保存したページB");
  await page.getByRole("button", { name: "編集", exact: true }).click();
  await page.getByLabel("ページ本文").fill("二つ目のページの本文");
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await page
    .locator(".studio-page-list-items")
    .getByRole("button", { name: /保存したページA/ })
    .click();
  await expect(page.locator(".page-document-content")).toContainText(
    "最初のページの本文",
  );
  await expect(page.getByLabel("ページタイトル")).toHaveValue(
    "保存したページA",
  );
  await page.reload();
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await expect(page.locator(".studio-page-list-items")).toContainText(
    "保存したページB",
  );
});

test("資料内の検索で右カードだけをスクロールし、一致箇所へ移動する", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await page.getByLabel("資料をアップロード", { exact: true }).setInputFiles({
    name: "long-guide.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("案内\n".repeat(300) + "最後の申請手順です。"),
  });
  await expect(page.locator(".studio-upload-result")).toContainText(
    "デモに追加済み",
  );
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page
    .getByRole("button", { name: "long-guide.txt", exact: true })
    .click();
  await page.getByLabel("資料内を検索").fill("最後の申請手順");
  await page
    .locator(".file-content-find")
    .getByRole("button", { name: "検索", exact: true })
    .click();
  await expect(page.locator("mark.active")).toHaveText("最後の申請手順");
  await expect
    .poll(() =>
      page.locator(".file-content-scroll").evaluate((node) => node.scrollTop),
    )
    .toBeGreaterThan(100);
  await expect
    .poll(() =>
      page.locator("mark.active").evaluate((node) => {
        const parent = node
            .closest(".file-content-scroll")!
            .getBoundingClientRect(),
          mark = node.getBoundingClientRect();
        return mark.top >= parent.top && mark.bottom <= parent.bottom;
      }),
    )
    .toBe(true);
});

test("DOCXを追加し、表の本文を検索・参照できる", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await page
    .getByLabel("資料をアップロード", { exact: true })
    .setInputFiles("tests/fixtures/upload-guide.docx");
  await expect(page.locator(".studio-upload-result")).toContainText(
    "デモに追加済み",
  );
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page
    .getByRole("button", { name: "upload-guide.docx", exact: true })
    .click();
  await expect(page.locator(".file-content-scroll")).toContainText("翌月5日");
  await expect(page.locator(".file-content-scroll")).toContainText(
    "領収書と利用日",
  );
  await expect(page.locator(".file-content-page-number")).toHaveText("本文");
  await page.getByLabel("資料内を検索").fill("領収書と利用日");
  await page
    .locator(".file-content-find")
    .getByRole("button", { name: "検索", exact: true })
    .click();
  await expect(page.locator("mark.active")).toHaveText("領収書と利用日");
});
