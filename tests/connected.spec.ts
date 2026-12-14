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
  kind: "personal",
  owner_id: actor.id,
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
  await expect(
    page.getByRole("heading", { name: "スマホでログイン" }),
  ).toBeVisible();
  await expect(page.getByLabel("デモ権限")).toHaveCount(0);
  await expect(page.getByText("就業規則_2026年版.pdf")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "このPCのパスキーで認証" }),
  ).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "設定が必要" }),
  ).toBeVisible();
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
  await page.getByRole("button", { name: "編集", exact: true }).click();
  await page.getByLabel("ページ本文").fill("試験の本文です");
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "監査ログ" }),
  ).toBeVisible();
  expect(saved?.folderId).toBe(folder.id);
  expect(saved).not.toHaveProperty("company_id");
  expect(saved).not.toHaveProperty("updated_by");
  conflict = true;
  await page.getByLabel("ページタイトル").fill("変更した試験手順");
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
      ["ファイル・フォルダ", "ファイル・フォルダ"],
      ["ナレッジページ", "ナレッジページ"],
      ["バックアップ", "管理"],
      ["脆弱性診断", "管理"],
      ["アクセスログ", "管理"],
      ["権限設定", "管理"],
    ]) {
      if (width <= 760)
        await page.getByRole("button", { name: "メニューを開く" }).click();
      const admin = [
        "バックアップ",
        "脆弱性診断",
        "アクセスログ",
        "権限設定",
      ].includes(name);
      await page
        .locator(".sidebar")
        .getByRole("button", { name: admin ? "管理" : name, exact: true })
        .click();
      if (admin)
        await page
          .locator(".studio-admin-tabs")
          .getByRole("button", {
            name: name === "権限設定" ? "権限" : name,
            exact: true,
          })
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

test("AI回答・参照元・続けての質問を表示し、新しい会話ボタンは出さない（外部API通信なし）", async ({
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
  const citation = page.getByRole("button", {
    name: "参照元1：申請手順",
    exact: true,
  });
  await citation.click();
  await expect(page.getByRole("dialog", { name: "申請手順" })).toContainText(
    "申請期限は金曜日です。",
  );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(citation).toBeFocused();

  await page.getByLabel("質問", { exact: true }).fill("必要なものは？");
  await page.getByRole("button", { name: "AIに質問", exact: true }).click();
  await expect(page.locator(".chat-history")).toContainText("申請期限は？");
  expect(inputs[1].previousIds).toEqual(["q1"]);
  expect(inputs[1]).not.toHaveProperty("answer");
  await page
    .locator(".chat-history")
    .getByRole("button", { name: "参照元1：申請手順" })
    .click();
  await expect(page.getByRole("dialog", { name: "申請手順" })).toContainText(
    "金曜日",
  );
  await page.getByRole("button", { name: "回答に戻る", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await expect(
    page.getByRole("button", { name: "新しい会話", exact: true }),
  ).toHaveCount(0);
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
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await page
    .getByLabel("資料をアップロード", { exact: true })
    .setInputFiles("tests/fixtures/upload-guide.pdf");
  await expect(
    page.getByRole("status").filter({ hasText: "監査ログ" }),
  ).toBeVisible();
  await expect(page.locator(".studio-upload-result")).toContainText("保存済み");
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

test("ログインのメール・QRタブを切り替え、未接続メール認証で送信しない", async ({
  page,
}) => {
  let nativeCalls = 0;
  await page.route("**/api/auth/native", (route) => {
    nativeCalls++;
    return route.fulfill({
      status: 503,
      json: { error: "テスト用・認証未接続" },
    });
  });
  await page.goto("/");
  await expect(page.getByRole("tab", { name: "QRコード" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("tab", { name: "メールアドレス" }).click();
  await expect(
    page.getByRole("heading", { name: "ログイン", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("textbox", { name: "メールアドレス", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "ログイン", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByText(
      "メールログインは準備中です。QRコードまたはPCのパスキーをご利用ください。",
    ),
  ).toBeVisible();
  const before = nativeCalls;
  await page.getByRole("tab", { name: "メールアドレス" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "QRコード" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  expect(nativeCalls).toBe(before);
  await page.setViewportSize({ width: 320, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("資料一覧で本人の保存先へ追加し、複数ファイルの成否を個別表示する", async ({
  page,
}) => {
  const second = {
    ...folder,
    id: "30000000-0000-4000-8000-000000000002",
    name: "保存先2",
  };
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: { ...workspace, folders: [folder, second] } }),
  );
  const destinations: string[] = [];
  await page.route("**/api/uploads", (route) => {
    const body = route.request().postDataBuffer()?.toString() ?? "";
    destinations.push(body);
    return body.includes("rejected.txt")
      ? route.fulfill({ status: 409, json: { error: "同名資料が存在します" } })
      : route.fulfill({ json: { id: "uploaded" } });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await expect(page.getByRole("radiogroup")).toHaveCount(0);
  await expect(page.locator(".studio-upload-memo")).toHaveCount(0);
  await page.getByLabel("資料をアップロード", { exact: true }).setInputFiles([
    {
      name: "accepted.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("local fixture"),
    },
    {
      name: "rejected.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("local fixture"),
    },
  ]);
  await expect(
    page.locator(".studio-upload-result").filter({ hasText: "accepted.txt" }),
  ).toContainText("保存済み");
  await expect(
    page.locator(".studio-upload-result").filter({ hasText: "rejected.txt" }),
  ).toContainText("失敗");
  expect(destinations).toHaveLength(2);
  expect(destinations.every((body) => body.includes(folder.id))).toBe(true);
  await page.getByLabel("資料をアップロード", { exact: true }).setInputFiles({
    name: "unsupported.doc",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("invalid"),
  });
  await expect(
    page.getByRole("alert").filter({ hasText: "1ファイル2MB" }),
  ).toBeVisible();
  expect(destinations).toHaveLength(2);
});
test("社員にはAdmin入口と社長フォルダを出さない", async ({ page }) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: {
        ...workspace,
        actor: { ...actor, role: "member" },
        members: [],
        logs: [],
      },
    }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "ナレッジ検索" }),
  ).toBeVisible();
  await expect(
    page.locator(".sidebar").getByRole("button", { name: "管理", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await expect(page.getByRole("radiogroup")).toHaveCount(0);
});

test("日本語の見出しと通常の履歴を表示し、検証用質問と回答のMarkdown記号を出さない", async ({
  page,
}) => {
  const answer = {
    id: "normal-question",
    question: "申請方法は？",
    answer:
      "## 申請手順\n**金曜日**までに申請してください。[1]\n- `領収書`を添付します。",
    sources: [
      { id: "source1", name: "申請手順", body: "**領収書**が必要です。" },
    ],
  };
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: {
        ...workspace,
        questions: [
          { ...answer, id: "fixture1", question: "ReleasePanda approver name" },
          { ...answer, id: "fixture2", question: "BudgetPenguin" },
          answer,
        ],
      },
    }),
  );
  await page.goto("/");
  await expect(page.locator("h1")).toContainText("ナレッジ検索");
  await expect(page.locator(".search-section-title")).toHaveText([
    "参照した資料",
    "最近の質問",
  ]);
  await expect(page.getByText("ReleasePanda", { exact: false })).toHaveCount(0);
  await expect(page.getByText("BudgetPenguin", { exact: false })).toHaveCount(
    0,
  );
  await page
    .locator(".search-recent")
    .getByRole("button", { name: "申請方法は？" })
    .click();
  await expect(page.locator(".answer-body")).toContainText(
    "金曜日までに申請してください。[1]",
  );
  await expect(page.locator(".answer-body")).not.toContainText("**");
  await expect(page.locator(".answer-body")).not.toContainText("##");
  await expect(page.locator(".source")).toContainText("領収書が必要です。");
});

test("QR認証完了後は文書全体を再読み込みせず、権限確認した画面へ切り替わる", async ({
  page,
}) => {
  let authenticated = false,
    workspaceCalls = 0,
    authenticatedWorkspaceCalls = 0,
    polls = 0,
    documentRequests = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame())
      documentRequests++;
  });
  await page.route("**/api/workspace", (route) => {
    workspaceCalls++;
    if (authenticated) authenticatedWorkspaceCalls++;
    return authenticated
      ? route.fulfill({ json: workspace })
      : route.fulfill({ status: 401, json: { error: "ログインしてください" } });
  });
  await page.route("**/api/auth/native", (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "qr")
      return route.fulfill({
        json: {
          id: "qr-test",
          number: 42,
          qr: "data:image/png;base64,iVBORw0KGgo=",
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      });
    if (input.action === "poll") {
      polls++;
      authenticated = polls >= 2;
      return route.fulfill({
        json: { status: authenticated ? "complete" : "scanned" },
      });
    }
    return route.fulfill({
      status: 400,
      json: { error: "Unexpected request" },
    });
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "ナレッジ検索", exact: true }),
  ).toBeVisible();
  expect(polls).toBe(2);
  expect(workspaceCalls).toBeGreaterThanOrEqual(2);
  expect(authenticatedWorkspaceCalls).toBe(1);
  expect(documentRequests).toBe(1);
  await expect(page.getByRole("tablist", { name: "ログイン方法" })).toHaveCount(
    0,
  );
});

test("最近の質問の下端をチャット欄に揃え、添付ロゴのアイコンを配信する", async ({
  page,
  request,
}, testInfo) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: workspace }),
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "ナレッジ検索", exact: true }),
  ).toBeVisible();
  await expect
    .poll(async () =>
      page.locator(".search-layout").evaluate((node) => {
        const chat = node
          .querySelector(":scope > section")!
          .getBoundingClientRect();
        const recent = node
          .querySelector(".search-recent")!
          .getBoundingClientRect();
        return Math.abs(chat.bottom - recent.bottom);
      }),
    )
    .toBeLessThanOrEqual(1);
  await expect(page.locator(".search-recent")).toContainText(
    "社内の資料を閲覧・検索できます。",
  );
  await expect(
    page.getByText("社内の手順やルールをナレッジページにまとめましょう。", {
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "ページを作る", exact: true }),
  ).toHaveCount(0);
  const favicon = page.locator('link[rel="icon"][type="image/x-icon"]');
  await expect(favicon).toHaveAttribute("href", /favicon.ico/);
  for (const path of ["/favicon.ico", "/icon.png", "/apple-icon.png"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toMatch(/image\//);
  }
  await page.screenshot({
    path: testInfo.outputPath("search-card-alignment.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("月額上限では待機を促さず、勝手に再試行しない", async ({ page }) => {
  let asks = 0;
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: { ...workspace, aiEnabled: true } }),
  );
  await page.route("**/api/actions", (route) => {
    asks++;
    return route.fulfill({
      status: 429,
      json: {
        code: "ai_monthly_budget",
        error:
          "今月のAI利用上限に達しました。翌月に再開するか、管理者に利用枠を確認してください。",
      },
    });
  });
  await page.goto("/");
  await page.getByLabel("質問", { exact: true }).fill("申請期限は？");
  await page.getByRole("button", { name: "AIに質問", exact: true }).click();
  await expect(page.locator(".notice[role=alert]")).toContainText(
    "今月のAI利用上限",
  );
  await expect(page.locator(".notice[role=alert]")).not.toContainText(
    "しばらく待って",
  );
  expect(asks).toBe(1);
});

test("整理後の検索・空ページ・フォルダ・管理6タブと評価を確認する", async ({
  page,
}, testInfo) => {
  let reported = false;
  const question = {
    id: "10000000-0000-4000-8000-000000000001",
    question: "事故対応",
    answer: "担当者へ報告します。[1]",
    sources: [
      {
        id: "s1",
        name: "基本方針.docx",
        body: "文書番号：SCS-1\n教育を行う。\n事故やその疑いは担当者へ報告し復旧に努める。",
      },
    ],
    helpful: null as boolean | null,
  };
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: {
        ...workspace,
        aiEnabled: true,
        questions: [{ ...question, helpful: reported ? false : null }],
        logs: [
          {
            id: "log1",
            user_id: actor.id,
            created_at: "2026-12-14T01:00:00Z",
            action: "view",
            target: "workspace:employee-personal-folders",
          },
        ],
      },
    }),
  );
  await page.route("**/api/actions", (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "question.feedback") {
      expect(input.id).toBe(question.id);
      reported = true;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({ json: question });
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/");
  await expect(page.locator(".search-workspace-bar")).toHaveCount(0);
  await expect(page.locator(".follow-up")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "ページを作る", exact: true }),
  ).toHaveCount(0);
  await page.locator(".search-recent").getByRole("button").click();
  await expect(page.locator(".source")).toContainText("事故やその疑い");
  await expect(page.locator(".source")).not.toContainText("文書番号");
  await page
    .getByRole("button", { name: "解決しなかった", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "報告済み", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "ページを作る", exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("search.png") });
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "保存する", exact: true }),
  ).toBeDisabled();
  await expect(page.getByText("未保存の変更", { exact: true })).toHaveCount(0);
  await expect(
    page.getByText(
      "まだページはありません。新しいページから書き始めましょう。",
      { exact: true },
    ),
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("pages.png") });
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await expect(page.getByLabel("資料のフォルダ")).toBeVisible();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await expect(page.locator(".studio-upload-results")).toHaveCount(0);
  await page.getByRole("button", { name: "管理", exact: true }).click();
  const tabs = page.locator(".studio-admin-tabs");
  for (const name of [
    "概要",
    "解決しなかった質問",
    "権限",
    "アクセスログ",
    "脆弱性診断",
    "バックアップ",
  ]) {
    await tabs.getByRole("button", { name, exact: true }).click();
    await expect(page.locator("main")).not.toContainText(
      "workspace:employee-personal-folders",
    );
    if (name === "概要") {
      await expect(page.locator(".studio-admin-log")).toContainText("閲覧");
      await expect(page.locator(".studio-admin-log")).toContainText(
        "メンバーの資料一覧",
      );
      await page.screenshot({ path: testInfo.outputPath("admin.png") });
    }
  }
});

test("資料本文の初回失敗から画面内で再試行できる", async ({ page }) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: {
        ...workspace,
        files: [
          {
            id: "f1",
            name: "手順.docx",
            folder_id: folder.id,
            kind: "docx",
            status: "ready",
          },
        ],
      },
    }),
  );
  let recover = false;
  await page.route("**/api/files/f1/preview", (route) =>
    !recover
      ? route.fulfill({ status: 503, json: { error: "一時的な失敗" } })
      : route.fulfill({
          json: { pages: [{ page: 1, text: "事故対応の手順" }] },
        }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await expect(
    page.getByRole("alert").filter({ hasText: "本文を表示できません" }),
  ).toBeVisible();
  recover = true;
  await page
    .getByRole("button", { name: "本文を再読み込み", exact: true })
    .click();
  await expect(page.getByLabel("資料の本文")).toContainText("事故対応の手順");
});

test("PDF解析の理由を個別表示し、回数制限で残りを未送信にして手動再試行する", async ({
  page,
}) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: workspace }),
  );
  const requests: string[] = [];
  let retry = false;
  await page.route("**/api/uploads", (route) => {
    const body = route.request().postDataBuffer()?.toString() ?? "";
    requests.push(body);
    if (retry) return route.fulfill({ json: { id: "saved" } });
    return body.includes("scan.pdf")
      ? route.fulfill({
          status: 422,
          json: { error: "スキャンPDFはOCRしてからお試しください" },
        })
      : route.fulfill({
          status: 429,
          json: {
            error:
              "1分間の追加上限に達しました。1分ほど待ってから再試行してください。",
          },
        });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await page.getByLabel("資料をアップロード", { exact: true }).setInputFiles(
    ["scan.pdf", "limited.pdf", "waiting.pdf"].map((name) => ({
      name,
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-fixture"),
    })),
  );
  await expect(
    page.locator(".studio-upload-result").filter({ hasText: "scan.pdf" }),
  ).toContainText("OCR");
  await expect(
    page.locator(".studio-upload-result").filter({ hasText: "limited.pdf" }),
  ).toContainText("1分間");
  await expect(
    page.locator(".studio-upload-result").filter({ hasText: "waiting.pdf" }),
  ).toContainText("未送信");
  expect(requests).toHaveLength(2);
  retry = true;
  await page
    .getByRole("button", { name: "失敗・未送信の資料を再試行", exact: true })
    .click();
  await expect(
    page.locator(".studio-upload-result").filter({ hasText: "waiting.pdf" }),
  ).toContainText("保存済み");
  expect(requests).toHaveLength(5);
});

test("保存後の一覧更新に失敗してもアップロードを失敗扱いにしない", async ({
  page,
}) => {
  let saved = false;
  await page.route("**/api/workspace", (route) =>
    saved
      ? route.fulfill({ status: 503, json: { error: "一時的な失敗" } })
      : route.fulfill({ json: workspace }),
  );
  await page.route("**/api/uploads", (route) => {
    saved = true;
    return route.fulfill({ json: { id: "saved" } });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "ファイル・フォルダ", exact: true })
    .click();
  await page.getByRole("button", { name: "資料を追加", exact: true }).click();
  await page.getByLabel("資料をアップロード", { exact: true }).setInputFiles({
    name: "saved.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("保存済み"),
  });
  await expect(page.locator(".studio-upload-result")).toContainText("保存済み");
  await expect(
    page.getByRole("status").filter({ hasText: "資料は保存しました。" }),
  ).toBeVisible();
});

test("ページ保存後の取得失敗でも保存済みIDを保持して二重作成しない", async ({
  page,
}) => {
  await page.route("**/api/workspace", (route) =>
    route.fulfill({ json: workspace }),
  );
  const saves: Record<string, unknown>[] = [];
  await page.route("**/api/actions", (route) => {
    const input = route.request().postDataJSON();
    if (input.action === "page.save") {
      saves.push(input);
      return route.fulfill({
        json: { id: "saved-page", current_version: saves.length },
      });
    }
    return route.fulfill({
      status: 503,
      json: { error: "一時的な読み込み失敗" },
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await page.getByLabel("ページタイトル").fill("保存する手順");
  await page.getByRole("button", { name: "編集", exact: true }).click();
  await page.getByLabel("ページ本文").fill("本文");
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("ページは保存しました");
  await expect(
    page.getByRole("button", { name: "保存する", exact: true }),
  ).toBeDisabled();
  await page.getByLabel("ページタイトル").fill("更新した手順");
  await page.getByRole("button", { name: "保存する", exact: true }).click();
  await expect.poll(() => saves.length).toBe(2);
  expect(saves[1].id).toBe("saved-page");
  expect(saves[1].version).toBe(1);
});

test("回答後に履歴の取得が失敗しても回答を表示し、自動再質問しない", async ({
  page,
}) => {
  let answered = false,
    calls = 0;
  await page.route("**/api/workspace", (route) =>
    answered
      ? route.fulfill({ status: 503, json: { error: "一時的な失敗" } })
      : route.fulfill({ json: workspace }),
  );
  await page.route("**/api/actions", (route) => {
    answered = true;
    calls++;
    return route.fulfill({
      json: {
        id: "q1",
        question: "確認",
        answer: "取得済みの回答です。",
        sources: [],
      },
    });
  });
  await page.goto("/");
  await page.getByLabel("質問", { exact: true }).fill("確認");
  await page.getByRole("button", { name: "資料を検索", exact: true }).click();
  await expect(page.locator(".answer-body")).toContainText("取得済みの回答");
  await expect(page.getByRole("status")).toContainText("回答は取得しました");
  expect(calls).toBe(1);
});

test("ログアウトして別アカウントで入ると前の回答や編集中ページを残さない", async ({
  page,
}) => {
  let second = false,
    count = 0;
  await page.route("**/api/workspace", (route) =>
    route.fulfill({
      json: second
        ? {
            ...workspace,
            actor: {
              ...actor,
              name: "別の利用者",
              id: "20000000-0000-4000-8000-000000000002",
            },
          }
        : workspace,
    }),
  );
  await page.route("**/api/actions", (route) =>
    route.fulfill({
      json: {
        id: `q${++count}`,
        question: route.request().postDataJSON().question,
        answer: "前の利用者だけの回答",
        sources: [],
      },
    }),
  );
  await page.route("**/api/auth/logout", (route) => {
    second = true;
    return route.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/auth/native", (route) =>
    route.fulfill({
      json:
        route.request().postDataJSON().action === "qr"
          ? {
              id: "new-login",
              number: 42,
              qr: "data:image/png;base64,iVBORw0KGgo=",
              expiresAt: new Date(Date.now() + 60000).toISOString(),
            }
          : { status: "complete" },
    }),
  );
  await page.goto("/");
  for (const question of ["前の質問1", "前の質問2"]) {
    await page.getByLabel("質問", { exact: true }).fill(question);
    await page.getByRole("button", { name: "資料を検索", exact: true }).click();
    await expect.poll(() => count).toBe(question.endsWith("1") ? 1 : 2);
  }
  await expect(page.locator(".chat-history")).toHaveCount(1);
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await page.getByLabel("ページタイトル").fill("前の利用者の下書き");
  await page.getByRole("button", { name: "ログアウト", exact: true }).click();
  await expect(page.locator(".profile")).toContainText("別の利用者");
  await expect(page.getByLabel("質問", { exact: true })).toHaveValue("");
  await expect(page.locator(".chat-history")).toHaveCount(0);
  await expect(
    page.getByText("前の利用者だけの回答", { exact: false }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "ナレッジページ", exact: true })
    .click();
  await expect(page.getByLabel("ページタイトル")).toHaveValue("");
});
