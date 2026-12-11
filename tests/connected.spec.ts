import { test, expect } from "@playwright/test";
const actor = {
  id: "20000000-0000-4000-8000-000000000001",
  name: "試験利用者",
  email: "test@example.invalid",
  role: "owner",
};
const folder = {
  id: "30000000-0000-4000-8000-000000000001",
  name: "試験共有",
  kind: "shared",
  owner_id: null,
};
const workspace = {
  actor,
  folders: [folder],
  files: [],
  pages: [],
  questions: [],
  members: [actor],
  logs: [],
};
test("未認証のDB/APIアクセスを拒否する", async ({ request }) => {
  expect((await request.get("/api/workspace")).status()).toBe(401);
  expect((await request.get("/api/auth/me")).status()).toBe(401);
  const response = await request.post("/api/auth/login", {
    headers: { Origin: "http://127.0.0.1:3211" },
    data: {},
  });
  expect(response.status()).toBe(503);
  expect(await response.text()).not.toContain("access_token");
});
test("本番画面はデモデータや権限切替を表示しない", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "ログイン" })).toBeVisible();
  await expect(page.getByLabel("デモ権限")).toHaveCount(0);
  await expect(page.getByText("就業規則_2026年版.pdf")).toHaveCount(0);
  await page.getByRole("button", { name: "kagimo.でログイン" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "設定が必要" }),
  ).toContainText("設定が必要");
});
test("接続画面の保存・競合表示（API応答をモック）", async ({ page }) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: workspace }),
  );
  let conflict = false;
  let saved: Record<string, unknown> | undefined;
  await page.route("**/api/actions", async (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "page.save") {
      saved = input;
      if (conflict)
        return route.fulfill({
          status: 409,
          json: { error: "他の人が更新しています" },
        });
      return route.fulfill({ json: { id: "p1", current_version: 1 } });
    }
    if (input.action === "page.read")
      return route.fulfill({
        json: {
          page: {
            id: "p1",
            folder_id: folder.id,
            title: saved?.title,
            body: { text: saved?.body },
            current_version: 1,
          },
          versions: [{ version: 1, updated_at: "2026-12-10T03:00:00Z" }],
        },
      });
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await page.getByLabel("ページタイトル").fill("試験手順");
  await page.getByLabel("ページ本文").fill("試験の本文です");
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("監査ログ");
  expect(saved?.folderId).toBe(folder.id);
  expect(saved).not.toHaveProperty("company_id");
  expect(saved).not.toHaveProperty("updated_by");
  conflict = true;
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "他の人が更新" }),
  ).toContainText("他の人が更新");
});

test("接続画面の全ページがPC・スマホで収まり、管理画面は未接続状態を保つ", async ({
  page,
}) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: workspace }),
  );
  for (const width of [1500, 700, 390, 320]) {
    await page.setViewportSize({ width, height: 960 });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "ナレッジ検索", exact: true }),
    ).toBeVisible();
    for (const [name, title] of [
      ["ナレッジ検索", "ナレッジ検索"],
      ["試験共有", "ファイル・フォルダ"],
      ["ナレッジページ", "ナレッジページ"],
      ["バックアップ", "バックアップ"],
      ["脆弱性診断", "脆弱性診断"],
      ["アクセスログ", "アクセスログ"],
      ["権限設定", "権限設定"],
    ]) {
      if (width <= 760)
        await page.getByRole("button", { name: "メニューを開く" }).click();
      await page
        .locator(".sidebar")
        .getByRole("button", { name, exact: true })
        .click();
      await expect(
        page.getByRole("heading", { name: title, exact: true, level: 1 }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (name === "バックアップ" || name === "脆弱性診断")
        await expect(page.getByRole("main")).toContainText("未接続");
    }
  }
});

test("AI回答・参照元・続けての質問・会話リセット（外部API通信なし）", async ({
  page,
}) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: { ...workspace, aiEnabled: true } }),
  );
  const inputs: Record<string, unknown>[] = [];
  await page.route("**/api/actions", async (route) => {
    const input = route.request().postDataJSON();
    inputs.push(input);
    return route.fulfill({
      json: {
        id: `q${inputs.length}`,
        question: input.question,
        answer: "申請期限は金曜日です。[1]",
        mode: "generated",
        sources: [
          { id: "s1", name: "申請手順", body: "申請期限は金曜日です。" },
        ],
      },
    });
  });
  await page.goto("/");
  await page.getByLabel("質問", { exact: true }).fill("申請期限は？");
  await page.getByRole("button", { name: "AIに質問", exact: true }).click();
  await expect(
    page.getByText("閲覧できる資料をもとにAIが回答しました。", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByText("申請手順", { exact: true })).toBeVisible();
  await page.getByLabel("質問", { exact: true }).fill("必要なものは？");
  await page.getByRole("button", { name: "AIに質問", exact: true }).click();
  await expect(page.locator(".chat-history")).toContainText("申請期限は？");
  expect(inputs[1].previousIds).toEqual(["q1"]);
  expect(inputs[1]).not.toHaveProperty("answer");
  await page.getByRole("button", { name: "新しい会話", exact: true }).click();
  await expect(page.locator(".chat-history")).toHaveCount(0);
  await expect(page.getByLabel("質問", { exact: true })).toHaveValue("");
});

test("資料アップロードの成功とページ付き参照元（有料APIなし）", async ({
  page,
}) => {
  let uploaded = false;
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: {
        ...workspace,
        aiEnabled: true,
        files: uploaded
          ? [
              {
                id: "f1",
                folder_id: folder.id,
                name: "upload-guide.pdf",
                kind: "pdf",
                status: "ready",
              },
            ]
          : [],
      },
    }),
  );
  await page.route("**/api/uploads", async (route) => {
    uploaded = true;
    return route.fulfill({ json: { id: "f1", status: "ready" } });
  });
  await page.route("**/api/actions", (route) =>
    route.fulfill({
      json: {
        id: "q1",
        question: "BudgetPenguin deadline?",
        answer: "金曜日16時までです。[1]",
        mode: "generated",
        sources: [
          {
            id: "s1",
            name: "upload-guide.pdf",
            body: "BudgetPenguin Friday 16:00",
            file_id: "f1",
            page_number: 2,
          },
        ],
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "試験共有", exact: true }).click();
  await page
    .getByLabel("資料をアップロード", { exact: true })
    .setInputFiles("tests/fixtures/upload-guide.pdf");
  await expect(page.getByRole("status")).toContainText("監査ログ");
  await expect(page.getByText("読込済", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "ナレッジ検索", exact: true }).click();
  await page
    .getByLabel("質問", { exact: true })
    .fill("BudgetPenguin deadline?");
  await page.getByRole("button", { name: "AIに質問", exact: true }).click();
  await expect(page.getByText("2ページ", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("link", { name: "原本をダウンロード" }),
  ).toHaveAttribute("href", "/api/files/f1");
});

test("セッション確認中にログイン画面を挟まずツールを開く", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/workspace", async (route) => {
    await gate;
    await route.fulfill({ json: workspace });
  });
  await page.goto("/");
  await expect(page.getByRole("status")).toContainText(
    "ワークスペースを開いています",
  );
  await expect(
    page.getByRole("heading", { name: "ログイン", exact: true }),
  ).toHaveCount(0);
  release();
  await expect(
    page.getByRole("heading", { name: "ナレッジ検索", exact: true, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "ログイン", exact: true }),
  ).toHaveCount(0);
});
