"use client";
import { PageDocument } from "./page-document";
import {
  exportVisibleLogs,
  WorkspaceHeading,
  FolderWorkspace,
  UploadWorkspace,
  PageCollection,
  AdminNavigation,
  AdminOverview,
  ADMIN_VIEWS,
} from "./workspace-panels";
import { LoginScreen } from "./login-screen";
import {
  Brand,
  RoleOverview,
  AuditGuide,
  SearchPageTitle,
  SearchNavLabel,
} from "./workspace-ui";
import { useState, useEffect, useRef } from "react";
import { rankDocuments } from "../lib/search";
import {
  Search,
  FileText,
  Folder,
  Download,
  Shield,
  Logs,
  Users,
  Plus,
  Menu,
  X,
  Bot,
  Sparkles,
  Lock,
  ChevronRight,
  ArrowUpRight,
  ArrowRight,
  History,
  Check,
  Copy,
  ThumbsUp,
  Upload,
  LogOut,
  Cloud,
  KeyRound,
  RefreshCw,
  MoreHorizontal,
} from "lucide-react";
type Doc = {
  ownerId?: string;
  pages?: { page: number; text: string }[];
  id: string;
  name: string;
  folder: string;
  kind: string;
  size: string;
  body: string;
  versions: {
    body: string;
    date: string;
    pages?: { page: number; text: string }[];
  }[];
  date: string;
};
const initial: Doc[] = [
  [
    "就業規則_2026年版.pdf",
    "PDF",
    "2.4 MB",
    "有給休暇は、取得日の3営業日前までに勤怠システムから申請してください。半日単位でも取得できます。連続5日以上の休暇は、1ヶ月前までに上長へ相談してください。",
  ],
  [
    "勤怠申請マニュアル.docx",
    "DOC",
    "380 KB",
    "勤怠システムで「休暇申請」を開き、「有給休暇」を選び、取得日と理由を入力して送信します。",
  ],
  [
    "研修スケジュール.xlsx",
    "XLS",
    "120 KB",
    "新入社員研修は毎週月曜日の午前9時から会議室Aで行います。",
  ],
  [
    "会社紹介_2026.pptx",
    "PPT",
    "8.1 MB",
    "私たちは、一人ひとりの可能性を広げる会社です。",
  ],
  ["オフィス案内図.png", "IMG", "1.2 MB", ""],
  [
    "経費精算ルール.pdf",
    "PDF",
    "640 KB",
    "交通費は毎月末日までに経費精算システムから申請してください。領収書を添付し、上長の承認を受けます。",
  ],
].map((d, i) => ({
  id: String(i),
  name: d[0],
  kind: d[1],
  size: d[2],
  body: d[3],
  folder: "共有フォルダ",
  versions: [],
  date: "2026/12/10",
}));
const recent = [
  "有給休暇の申請は何日前まで？",
  "交通費の精算方法",
  "見積書の承認フロー",
  "新人研修のスケジュール",
];
const nav = [
  { id: "search", label: "ナレッジ検索", icon: Search },
  { id: "pages", label: "ナレッジページ", icon: FileText },
];
const admin = [
  { id: "backup", label: "バックアップ", icon: Download },
  { id: "scan", label: "脆弱性診断", icon: Shield },
  { id: "logs", label: "アクセスログ", icon: Logs },
  { id: "members", label: "権限設定", icon: Users },
];
const title: Record<string, string> = {
  search: "ナレッジ検索",
  files: "ファイル・フォルダ",
  pages: "ナレッジページ",
  backup: "バックアップ",
  scan: "脆弱性診断",
  logs: "アクセスログ",
  members: "権限設定",
};
const intro: Record<string, string> = {
  search: "社内の知識を、あなたの力に。",
  files: "資料をひとつに。チームの知識を、もっと使いやすく。",
  pages: "upmo. の中で書いて直せる、チームのナレッジ。",
  backup: "大切なファイルと操作の記録を、毎日安全に。",
  scan: "安心して使い続けるために、定期的なセキュリティチェック。",
  logs: "誰が・いつ・何をしたか。チームの操作を記録します。",
  members: "一人ひとりに、適切なアクセス権限を。",
};
function Logo() {
  return <Brand />;
}
function Badge({ kind }: { kind: string }) {
  return <span className={"badge " + kind}>{kind}</span>;
}
function csv(name: string, rows: string[][]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob(
      [
        "\uFEFF" +
          rows
            .map((r) =>
              r.map((v) => '"' + v.replaceAll('"', '""') + '"').join(","),
            )
            .join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
export default function Home() {
  const [showUpload, setShowUpload] = useState(false);
  const [view, setView] = useState("search"),
    [folder, setFolder] = useState("共有フォルダ"),
    [mobile, setMobile] = useState(false),
    [docs, setDocs] = useState(initial),
    [ready, setReady] = useState(false),
    [q, setQ] = useState(""),
    [asked, setAsked] = useState("有給休暇の申請は何日前まで？"),
    [scope, setScope] = useState("すべてのフォルダ"),
    [kind, setKind] = useState("すべて"),
    [filter, setFilter] = useState(""),
    [toast, setToast] = useState(""),
    [selected, setSelected] = useState<Doc | null>(null),
    [history, setHistory] = useState(recent),
    [role, setRole] = useState("owner"),
    [modal, setModal] = useState(""),
    [name, setName] = useState(""),
    [extraFolders, setExtraFolders] = useState<string[]>([]),
    [demoPageId, setDemoPageId] = useState("page"),
    [pageTitle, setPageTitle] = useState("有給休暇の申請手順"),
    [body, setBody] = useState(
      "有給休暇は、取得日の3営業日前までに勤怠システムから申請します。\n\n申請の流れ\n1. 勤怠システムで「休暇申請」を開く\n2. 「有給休暇」を選び、取得日と理由を入力する\n3. 上長の承認が届いたら完了\n\n半日単位でも取得できます。連続5日以上休む場合は、1ヶ月前までに上長へ相談してください。",
    ),
    [pageVersions, setPageVersions] = useState<string[]>([]),
    [logs, setLogs] = useState([
      ["12/10 14:22", "山田", "アップロード", "就業規則_2026年版.pdf"],
      ["12/10 14:05", "山田", "AI検索", recent[0]],
      ["12/10 13:58", "佐藤", "閲覧", "見積手順.pdf"],
      ["12/10 12:31", "鈴木", "ダウンロード", "研修スケジュール.xlsx"],
    ]),
    [logType, setLogType] = useState("すべての操作"),
    [members, setMembers] = useState([
      { name: "堂本", email: "domoto@example.co.jp", role: "owner" },
      { name: "山田 太郎", email: "yamada@example.co.jp", role: "member" },
      { name: "佐藤 花子", email: "sato@example.co.jp", role: "member" },
      { name: "鈴木 一郎", email: "suzuki@example.co.jp", role: "member" },
    ]);
  const upload = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("upmo-demo-v1");
      if (saved) {
        const s = JSON.parse(saved);
        setDocs(s.docs ?? initial);
        setPageVersions(s.pageVersions ?? []);
        setBody(s.body ?? body);
        setPageTitle(s.pageTitle ?? pageTitle);
        setDemoPageId(s.pageId ?? "page");
        setExtraFolders(s.extraFolders ?? []);
        setLogs(s.logs ?? logs);
        setMembers(s.members ?? members);
      }
    } catch {}
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) {
      try {
        localStorage.setItem(
          "upmo-demo-v1",
          JSON.stringify({
            docs,
            body,
            pageTitle,
            pageId: demoPageId,
            pageVersions,
            extraFolders,
            logs,
            members,
          }),
        );
      } catch {
        setToast("保存容量が不足しています。変更を保持できません。");
      }
    }
  }, [docs, body, pageTitle, pageVersions, extraFolders, logs, members, ready]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  const notify = (s: string) => setToast(s);
  const log = (action: string, target: string) =>
    setLogs((l) => [
      [
        new Date().toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" }),
        "堂本",
        action,
        target,
      ],
      ...l,
    ]);
  const go = (v: string) => {
    setView(v);
    setFilter("");
    setMobile(false);
  };
  const ask = (s: string) => {
    if (!s.trim()) return;
    setAsked(s);
    setQ("");
    setHistory((h) => [s, ...h.filter((x) => x !== s)].slice(0, 6));
    log("AI検索", s);
  };
  const sources = rankDocuments(
    docs.filter((doc) => role === "owner" || doc.ownerId === "demo-member"),
    asked,
    role,
    scope,
    kind,
  );
  const answer = sources.length
    ? sources.map((d) => d.body).join("\n\n")
    : "閲覧できる資料の中に、この質問の答えは見つかりませんでした。関連する資料を追加するか、質問を言い換えてみてください。";
  const addFiles = async (list: FileList | File[]) => {
    for (const f of Array.from(list)) {
      if (f.size > 25 * 1024 * 1024) {
        notify("1ファイル25MBまでです");
        continue;
      }
      const ext = f.name.split(".").pop()?.toLowerCase() ?? "";
      if (
        ![
          "pdf",
          "docx",
          "xlsx",
          "pptx",
          "png",
          "jpg",
          "jpeg",
          "txt",
          "md",
          "csv",
        ].includes(ext)
      ) {
        notify("対応していないファイル形式です");
        continue;
      }
      const old = docs.find(
        (d) =>
          d.name === f.name &&
          d.folder === folder &&
          (d.ownerId ?? "demo-owner") ===
            (role === "owner" ? "demo-owner" : "demo-member"),
      );
      if (
        old &&
        !confirm("同じ名前のファイルがあります。新しい版として更新しますか？")
      )
        continue;
      let pages: { page: number; text: string }[] = [];
      if (ext === "pdf") {
        const form = new FormData();
        form.set("file", f);
        const response = await fetch("/api/local/document-preview", {
          method: "POST",
          body: form,
        });
        if (!response.ok) throw new Error("PDFの本文を読み込めませんでした");
        pages = (await response.json()).pages;
      } else if (["txt", "md", "csv"].includes(ext))
        pages = [{ page: 1, text: await f.text() }];
      const text = pages.map((page) => page.text).join("\n\n");
      const date = new Date().toLocaleDateString("ja-JP");
      setDocs((ds) =>
        old
          ? ds.map((d) =>
              d.id === old.id
                ? {
                    ...d,
                    body: text,
                    pages,
                    date,
                    versions: [
                      { body: d.body, date: d.date, pages: d.pages },
                      ...d.versions,
                    ],
                  }
                : d,
            )
          : [
              ...ds,
              {
                id: crypto.randomUUID(),
                ownerId: role === "owner" ? "demo-owner" : "demo-member",
                name: f.name,
                folder,
                kind:
                  ext === "pdf"
                    ? "PDF"
                    : ext === "docx"
                      ? "DOC"
                      : ext === "xlsx"
                        ? "XLS"
                        : ext === "pptx"
                          ? "PPT"
                          : "TXT",
                size: (f.size / 1024).toFixed(0) + " KB",
                body: text,
                pages,
                date,
                versions: [],
              },
            ],
      );
      log(old ? "更新" : "アップロード", f.name);
      notify(
        text
          ? "資料を追加しました。デモ検索に反映しました"
          : "ファイル情報を追加しました。本文の解析には本番サービスの接続が必要です",
      );
    }
  };
  const newDemoPage = () => {
    setDemoPageId(crypto.randomUUID());
    setPageTitle("");
    setBody("");
    setPageVersions([]);
  };
  const pageSave = () => {
    if (!pageTitle.trim()) {
      notify("ページタイトルを入力してください");
      return;
    }
    const previous = docs.find((doc) => doc.id === demoPageId);
    const history = previous
      ? [{ body: previous.body, date: previous.date }, ...previous.versions]
      : [];
    setPageVersions(history.map((version) => version.body));
    setDocs((ds) => [
      ...ds.filter((doc) => doc.id !== demoPageId),
      {
        id: demoPageId,
        ownerId: role === "owner" ? "demo-owner" : "demo-member",
        name: pageTitle,
        kind: "PAGE",
        size: "—",
        folder,
        body,
        versions: history,
        date: new Date().toLocaleDateString("ja-JP", {
          timeZone: "Asia/Tokyo",
        }),
      },
    ]);
    log("ページ保存", pageTitle);
    notify("保存しました。デモ検索に反映しました");
  };
  if (view === "login")
    return (
      <LoginScreen busy={false} error="" onLogin={() => go("search")} preview />
    );
  const studioFolders = [
    { id: "個人フォルダ", name: "マイフォルダ", kind: "personal" },
  ];
  const openUpload = () => {
    setFolder("個人フォルダ");
    setShowUpload(true);
    go("files");
  };
  const studioFiles = docs
    .filter((doc) => role === "owner" || doc.ownerId === "demo-member")
    .map((doc) => ({
      id: doc.id,
      name: doc.name,
      pages: doc.pages ?? (doc.body ? [{ page: 1, text: doc.body }] : []),
      folderId: doc.folder,
      kind: doc.kind,
      status: doc.body ? "ready" : "pending",
      version: doc.versions.length + 1,
      date: doc.date,
      size: doc.size,
      versions: doc.versions.map((version, index) => ({
        label: `v${doc.versions.length - index}`,
        date: version.date,
      })),
    }));
  return (
    <div className="app workspace-screen" data-view={view}>
      <aside className={mobile ? "sidebar open" : "sidebar"}>
        <Logo />
        <button
          className="close-mobile icon-button"
          onClick={() => setMobile(false)}
          aria-label="メニューを閉じる"
        >
          <X />
        </button>
        <nav>
          {nav.map((n) => (
            <button
              key={n.id}
              aria-label={n.label}
              className={view === n.id ? "active" : ""}
              onClick={() => go(n.id)}
            >
              <n.icon size={18} />
              <SearchNavLabel id={n.id} label={n.label} />
            </button>
          ))}
          {
            <button
              className={view === "files" ? "active" : ""}
              aria-label="ファイル・フォルダ"
              onClick={() => {
                setShowUpload(false);
                go("files");
              }}
            >
              <Folder size={18} />
              <SearchNavLabel id="files" label="資料一覧" />
            </button>
          }

          {role === "owner" && (
            <button
              aria-label="管理"
              className={ADMIN_VIEWS.includes(view) ? "active" : ""}
              onClick={() => go("admin")}
            >
              <Shield size={18} />
              <SearchNavLabel id="members" label="権限・ログ" />
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="storage">
            <Sparkles size={25} />
            <small>ストレージ</small>
            <div>
              <strong>{(docs.length * 0.4).toFixed(1)}</strong>{" "}
              <small>/ 100 GB</small>
            </div>
            <div className="meter">
              <i style={{ width: "12%" }} />
            </div>
          </div>
          <div className="profile">
            <span className="avatar">{role === "owner" ? "堂" : "山"}</span>
            <div>
              <b>{role === "owner" ? "堂本 社長" : "山田 太郎"}</b>
              <small>
                {role === "owner" ? "管理者（すべて閲覧可）" : "社員"}
              </small>
            </div>
            <button
              className="icon-button"
              title="ログイン画面へ"
              onClick={() => setView("login")}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <main>
        <div className="demo-bar">
          <span>
            <span className="status-dot" /> デモワークスペース{" "}
            <span className="desktop">
              — サンプルデータで操作をお試しいただけます
            </span>
          </span>
          <select
            aria-label="デモ権限"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPageTitle("");
              setBody("");
              setPageVersions([]);
              setDemoPageId(crypto.randomUUID());
              setHistory([]);
              setSelected(null);
              setFolder("共有フォルダ");
              go("search");
              setScope("すべてのフォルダ");
            }}
          >
            <option value="owner">社長として表示</option>
            <option value="member">社員として表示</option>
          </select>
        </div>
        <header>
          <div className="header-top">
            <div>
              <div className="workspace-title-row">
                <button
                  className="menu-button icon-button"
                  aria-label="メニューを開く"
                  onClick={() => setMobile(true)}
                >
                  <Menu />
                </button>
                {view === "search" ? (
                  <SearchPageTitle
                    count={
                      docs.filter(
                        (doc) =>
                          role === "owner" || doc.ownerId === "demo-member",
                      ).length
                    }
                  />
                ) : (
                  <WorkspaceHeading view={view} />
                )}
              </div>
            </div>
            <div className="header-actions">
              {view === "files" && (
                <button
                  className={showUpload ? "" : "primary"}
                  onClick={() =>
                    showUpload ? setShowUpload(false) : openUpload()
                  }
                >
                  {showUpload ? "追加欄を閉じる" : "資料を追加"}
                </button>
              )}
              {role === "owner" && ADMIN_VIEWS.includes(view) && (
                <button
                  onClick={() =>
                    exportVisibleLogs([
                      ["日時", "ユーザー", "操作", "対象"],
                      ...logs,
                    ])
                  }
                >
                  <Download size={14} />
                  ログを書き出す
                </button>
              )}

              {view === "pages" && (
                <button className="primary" onClick={newDemoPage}>
                  <Plus size={15} />
                  新しいページ
                </button>
              )}

              {view === "pages" && (
                <button onClick={pageSave}>
                  <Check size={18} /> 保存する
                </button>
              )}
              {["backup", "scan"].includes(view) && (
                <button
                  onClick={() =>
                    notify(
                      "本番サービス未接続のため、実行できません。接続手順はREADMEをご確認ください。",
                    )
                  }
                >
                  {view === "backup" ? (
                    <Download size={17} />
                  ) : (
                    <Shield size={17} />
                  )}
                  今すぐ{view === "backup" ? "バックアップ" : "診断"}
                </button>
              )}
              {view === "logs" && (
                <button
                  onClick={() =>
                    csv("upmo-access-logs.csv", [
                      ["日時", "ユーザー", "操作", "対象"],
                      ...logs,
                    ])
                  }
                >
                  <Download size={16} />
                  CSV出力
                </button>
              )}
              {view === "members" && (
                <button
                  onClick={() => {
                    setModal("invite");
                    setName("");
                  }}
                >
                  <Plus size={17} /> メンバーを招待
                </button>
              )}
            </div>
          </div>
          {view === "search" && (
            <>
              <form
                className="search-box"
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(q);
                }}
              >
                <Search size={23} />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="社内の資料について、何でも聞いてください"
                  aria-label="AIへの質問"
                />
                <button className="primary" type="submit">
                  <Sparkles size={17} />
                  AIに聞く
                </button>
              </form>
            </>
          )}
        </header>
        <div className="content">
          {view === "search" && (
            <>
              <div className="breadcrumb">
                ワークスペース <ChevronRight size={13} /> ナレッジ検索{" "}
                <span>
                  <Lock size={13} />
                  閲覧できる資料だけを検索
                </span>
              </div>
              <div className="columns">
                <section>
                  <div className="question">{asked}</div>
                  <div className="answer card">
                    <div className="ai-heading">
                      <span className="ai-icon">
                        <Bot size={26} />
                      </span>
                      <b>ANSWER · upmo. AI</b>
                      <span>社内の知識から回答</span>
                      <Sparkles size={18} />
                    </div>
                    <div className="answer-body">
                      <h2 className="search-answer-question">{asked}</h2>
                      {sources.length > 0 && (
                        <div className="answer-label">回答</div>
                      )}
                      {answer.split("\n\n").map((s, i) => (
                        <p key={i}>
                          {s}{" "}
                          {sources[i] && (
                            <button
                              className="citation"
                              onClick={() => setSelected(sources[i])}
                            >
                              [{i + 1}]
                            </button>
                          )}
                        </p>
                      ))}
                      {sources.length > 0 && (
                        <div className="notice">
                          <b>POINT</b>
                          <p>
                            申請前に最新の社内ルールを確認し、不明点は担当者にお問い合わせください。
                          </p>
                        </div>
                      )}
                      <div className="answer-actions">
                        <button
                          onClick={() => {
                            log("評価", asked);
                            notify("フィードバックを記録しました");
                          }}
                        >
                          <ThumbsUp size={15} />
                          役に立った
                        </button>
                        <button
                          onClick={() =>
                            navigator.clipboard
                              .writeText(answer)
                              .then(() => notify("回答をコピーしました"))
                              .catch(() => notify("コピーできませんでした"))
                          }
                        >
                          <Copy size={15} />
                          回答をコピー
                        </button>
                        <button onClick={() => ask(asked)}>
                          <RefreshCw size={14} />
                          もう一度検索
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="follow">
                    <small>続けて聞く</small>
                    <div>
                      {[
                        "有給の残日数はどこで見られる？",
                        "急な病欠の場合は？",
                        "特別休暇の種類",
                      ].map((s) => (
                        <button key={s} onClick={() => ask(s)}>
                          {s}
                          <ArrowUpRight size={13} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="add-card card">
                    <div className="illustration">
                      <Folder size={42} />
                      <Sparkles size={20} />
                    </div>
                    <div>
                      <b>答えが見つからないときは</b>
                      <p>
                        関連する資料を追加すると、チームの知識が広がります。
                      </p>
                    </div>
                    <button
                      className="primary"
                      onClick={() => {
                        setShowUpload(false);
                        go("files");
                      }}
                    >
                      資料を追加する
                    </button>
                  </div>
                  <div className="subtle-note">
                    AIの回答は参考情報です。大切な判断は参照元の資料もご確認ください。
                  </div>
                </section>
                <aside className="right-column">
                  <div className="card sources">
                    <h3>
                      <span className="search-section-title">
                        Sources<i>.</i>
                      </span>{" "}
                      <span className="search-section-subtitle">
                        参照した資料
                      </span>
                      <small>{sources.length}件</small>
                    </h3>
                    {sources.length === 0 ? (
                      <p className="muted">該当する資料はありません</p>
                    ) : (
                      sources.map((d, i) => (
                        <button
                          className="source"
                          key={d.id}
                          onClick={() => setSelected(d)}
                        >
                          <div>
                            <span className="number">{i + 1}</span>
                            <Badge kind={d.kind} />
                            <b>{d.name}</b>
                            <ArrowRight
                              className="search-round-arrow"
                              size={15}
                            />
                          </div>
                          <p>{d.body.slice(0, 85)}…</p>
                          <small>
                            {d.folder} <span>・</span> {d.date} 更新
                          </small>
                        </button>
                      ))
                    )}
                  </div>
                  <div className="card search-recent">
                    <h3>
                      <span className="search-section-title">
                        Recent<i>.</i>
                      </span>
                      <span className="search-section-subtitle">
                        最近の質問
                      </span>
                    </h3>
                    {history.slice(0, 3).map((item) => (
                      <button
                        key={item}
                        onClick={() => {
                          setQ(item);
                          ask(item);
                        }}
                      >
                        {item}
                        <span className="search-round-arrow" aria-hidden="true">
                          →
                        </span>
                      </button>
                    ))}
                    {!history.length && (
                      <p className="muted">まだ質問はありません。</p>
                    )}
                  </div>
                  <div className="notice privacy">
                    <Lock size={22} />
                    <p>
                      あなたが閲覧できるフォルダの中だけから回答しています。権限のない資料は検索対象外です。
                    </p>
                  </div>
                </aside>
              </div>
            </>
          )}
          {view === "files" && showUpload && (
            <UploadWorkspace
              demo
              folderId={folder}
              files={studioFiles}
              onUpload={addFiles}
            />
          )}
          {view === "files" && <FolderWorkspace files={studioFiles} />}

          {role === "owner" && ADMIN_VIEWS.includes(view) && (
            <AdminNavigation view={view} onNavigate={go} />
          )}
          {role === "owner" && ["admin", "unsolved"].includes(view) && (
            <AdminOverview
              members={members}
              questions={history.map((question, index) => ({
                id: String(index),
                question,
                sources: rankDocuments(
                  docs,
                  question,
                  role,
                  "すべてのフォルダ",
                  "すべて",
                ),
              }))}
              logs={logs.map(([date, name, action, target]) => ({
                date,
                name,
                action,
                target,
              }))}
              onNavigate={go}
              onUpload={openUpload}
              onlyUnsolved={view === "unsolved"}
            />
          )}
          {view === "pages" && (
            <div className="columns editor-layout">
              <PageCollection
                pages={[
                  ...docs
                    .filter(
                      (doc) =>
                        doc.kind === "PAGE" &&
                        (role === "owner" || doc.folder !== "社長フォルダ"),
                    )
                    .map((doc) => ({
                      id: doc.id,
                      title:
                        doc.id === demoPageId
                          ? pageTitle || "新しいページ"
                          : doc.name,
                      folder: doc.folder,
                      version: doc.versions.length + 1,
                    })),
                  ...(!docs.some((doc) => doc.id === demoPageId)
                    ? [
                        {
                          id: demoPageId,
                          title: pageTitle || "新しいページ",
                          folder,
                          version: 1,
                        },
                      ]
                    : []),
                ]}
                currentId={demoPageId}
                onOpen={(id) => {
                  const doc = docs.find((doc) => doc.id === id);
                  if (doc) {
                    setDemoPageId(doc.id);
                    setPageTitle(doc.name);
                    setBody(doc.body);
                    setFolder(doc.folder);
                    setPageVersions(
                      doc.versions.map((version) => version.body),
                    );
                  }
                }}
                onNew={newDemoPage}
              />

              <PageDocument
                key={demoPageId}
                title={pageTitle}
                body={body}
                onTitle={setPageTitle}
                onBody={setBody}
                folder={folder}
                author="堂本"
                version={pageVersions.length + 1}
                saved={docs.some(
                  (doc) =>
                    doc.id === demoPageId &&
                    doc.name === pageTitle &&
                    doc.body === body,
                )}
              />
              <details className="studio-page-options">
                <summary>版の履歴・テンプレート</summary>
                <div className="blue-card">
                  <small>デモ検索への反映</small>
                  <h2>
                    {docs.some((d) => d.id === "page" && d.body === body)
                      ? "反映済み"
                      : "未保存の変更"}
                  </h2>
                  <p>保存した内容を検索できるようになります</p>
                </div>
                <div className="card">
                  <h3>
                    <History size={19} />
                    版の履歴
                  </h3>
                  {pageVersions.length === 0 ? (
                    <p className="muted">保存すると履歴が残ります</p>
                  ) : (
                    pageVersions.map((s, i) => (
                      <div className="version" key={i}>
                        <span className="pill">
                          第{pageVersions.length - i}版
                        </span>
                        <span>堂本</span>
                        <button
                          className="link"
                          onClick={() => {
                            if (confirm("この版を編集画面に読み込みますか？")) {
                              setBody(s);
                              notify(
                                "履歴を読み込みました。保存で反映できます",
                              );
                            }
                          }}
                        >
                          この版に戻す
                        </button>
                      </div>
                    ))
                  )}
                </div>
                <div className="card">
                  <h3>
                    <Sparkles size={19} color="#ffbf36" />
                    テンプレートから作る
                  </h3>
                  {["手順書", "社内ルール", "よくある質問"].map((t) => (
                    <button
                      className="template"
                      key={t}
                      onClick={() => {
                        if (
                          confirm("編集内容をテンプレートに置き換えますか？")
                        ) {
                          setPageTitle(t);
                          setBody(
                            t === "手順書"
                              ? "## 目的\n\n## 手順\n1. \n2. \n\n## 注意事項"
                              : t === "社内ルール"
                                ? "## 目的\n\n## 対象\n\n## ルール"
                                : "## 質問\n\n## 回答",
                          );
                        }
                      }}
                    >
                      <FileText size={22} />
                      <b>{t}</b>
                      <ChevronRight size={16} />
                    </button>
                  ))}
                </div>
              </details>
            </div>
          )}
          {view === "backup" && (
            <>
              <div className="stats">
                {[
                  [
                    "最終バックアップ",
                    "未接続",
                    "本番サービスの設定が必要です",
                  ],
                  ["次回バックアップ", "毎日 03:00", "日本時間・接続後に有効"],
                  ["保存期間", "3ヶ月", "90日間保存する設計"],
                  ["バックアップ先", "Google Cloud", "東京リージョンを想定"],
                ].map((s, i) => (
                  <div className={i === 0 ? "blue-card" : "card"} key={s[0]}>
                    <small>{s[0]}</small>
                    <h2>{s[1]}</h2>
                    <p>{s[2]}</p>
                  </div>
                ))}
              </div>
              <div className="columns">
                <div className="card">
                  <h3>バックアップ履歴</h3>
                  <div className="empty">
                    <Cloud size={45} />
                    <h3>まだバックアップはありません</h3>
                    <p>
                      Google Cloud Storage と定期処理を接続すると、
                      <br />
                      ここに実行結果が表示されます。
                    </p>
                  </div>
                </div>
                <aside>
                  <div className="card">
                    <h3>自動バックアップの設定</h3>
                    {["ファイル・フォルダ", "アクセスログ・診断ログ"].map(
                      (s) => (
                        <div className="setting" key={s}>
                          <Folder size={23} />
                          <div>
                            <b>{s}</b>
                            <small>毎日 03:00（日本時間）</small>
                          </div>
                          <span className="pill">未接続</span>
                        </div>
                      ),
                    )}
                  </div>
                  <div className="notice">
                    <Lock size={25} />
                    <p>
                      バックアップはSupabaseとは別の会社に保管。障害が起きたときも大切なデータを守ります。
                    </p>
                  </div>
                </aside>
              </div>
            </>
          )}
          {view === "scan" && (
            <>
              <div className="card scan-summary">
                <div className="scan-title">
                  <Shield size={58} />
                  <div>
                    <small>定期セキュリティチェック</small>
                    <h2>診断サービスは未接続です</h2>
                    <p>接続後は、毎週月曜日 02:00 に診断します。</p>
                  </div>
                </div>
                <div className="weeks">
                  {Array.from({ length: 13 }, (_, i) => (
                    <div key={i}>
                      <span />
                      <small>{i + 1}週</small>
                    </div>
                  ))}
                </div>
                <small className="muted">
                  診断結果が記録されると、週ごとの状態を色で表示します。
                </small>
              </div>
              <div className="columns">
                <div className="card">
                  <div className="card-top">
                    <h3>診断履歴（3ヶ月）</h3>
                    <button
                      onClick={() =>
                        csv("upmo-scans.csv", [
                          ["日付", "開始", "終了", "対象", "結果"],
                        ])
                      }
                    >
                      CSV出力
                    </button>
                  </div>
                  <div className="empty">
                    <Shield size={40} />
                    <h3>診断履歴はありません</h3>
                    <p>実施した診断だけがここに記録されます。</p>
                  </div>
                </div>
                <aside>
                  <div className="card">
                    <h3>診断の対象</h3>
                    {[
                      "ログイン画面",
                      "API",
                      "ファイル保存領域",
                      "管理画面",
                    ].map((s) => (
                      <div className="setting" key={s}>
                        <span className="status-dot gray" />
                        <b>{s}</b>
                        <small>未診断</small>
                      </div>
                    ))}
                  </div>
                  <div className="card" style={{ marginTop: 20 }}>
                    <h3>対応メモ</h3>
                    <p className="muted">
                      要確認の診断が出た際に、対応内容を記録します。
                    </p>
                  </div>
                </aside>
              </div>
            </>
          )}
          {view === "logs" && (
            <>
              <div className="stats">
                {[
                  [
                    "操作の記録",
                    String(logs.length) + "件",
                    "このデモでの操作を含む",
                  ],
                  [
                    "アップロード",
                    String(logs.filter((l) => l[2] === "アップロード").length) +
                      "件",
                    "ファイルの追加",
                  ],
                  [
                    "AI検索",
                    String(logs.filter((l) => l[2] === "AI検索").length) + "件",
                    "ナレッジへの質問",
                  ],
                  ["保存期間", "3ヶ月", "本番では追記専用"],
                ].map((s, i) => (
                  <div className={i === 0 ? "blue-card" : "card"} key={s[0]}>
                    <small>{s[0]}</small>
                    <h2>{s[1]}</h2>
                    <p>{s[2]}</p>
                  </div>
                ))}
              </div>
              <div className="columns management-layout">
                <div className="card table-card">
                  <div className="card-top">
                    <h3>
                      ログ一覧 <small>{logs.length}件</small>
                    </h3>
                    <input
                      aria-label="ログ検索"
                      placeholder="対象・ユーザーで絞り込み"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    />
                    <select
                      value={logType}
                      onChange={(e) => setLogType(e.target.value)}
                      aria-label="操作の種類"
                    >
                      {[
                        "すべての操作",
                        "アップロード",
                        "閲覧",
                        "AI検索",
                        "削除",
                        "ページ保存",
                        "役割変更",
                      ].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          {["日時", "ユーザー", "操作", "対象", "環境"].map(
                            (s) => (
                              <th key={s}>{s}</th>
                            ),
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {logs
                          .filter(
                            (l) =>
                              (logType === "すべての操作" ||
                                l[2] === logType) &&
                              l.join(" ").includes(filter),
                          )
                          .map((l, i) => (
                            <tr key={i}>
                              {l.map((s, j) => (
                                <td key={j}>
                                  {j === 2 ? (
                                    <span className="pill">{s}</span>
                                  ) : (
                                    s
                                  )}
                                </td>
                              ))}
                              <td>デモ</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <AuditGuide />
              </div>
              <div className="notice">
                <Lock size={22} />
                <p>
                  本番のアクセスログはサーバーで記録し、更新・削除を禁止します。表示中のデモ記録はブラウザ内のデータです。
                </p>
              </div>
            </>
          )}
          {view === "members" && (
            <>
              <RoleOverview />
              <div className="card table-card">
                <div className="card-top">
                  <h3>
                    メンバー <small>{members.length}名</small>
                  </h3>
                  <span className="muted">デモ内の変更のみ</span>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        {[
                          "名前",
                          "メールアドレス（kagimo. ID）",
                          "役割",
                          "状態",
                        ].map((s) => (
                          <th key={s}>{s}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {members.map((m, i) => (
                        <tr key={m.email}>
                          <td>
                            <span className="mini-avatar">{m.name[0]}</span>
                            <b>{m.name}</b>
                          </td>
                          <td>{m.email}</td>
                          <td>
                            <select
                              aria-label={m.name + "の役割"}
                              value={m.role}
                              disabled={i === 0}
                              onChange={(e) => {
                                setMembers((ms) =>
                                  ms.map((x, j) =>
                                    i === j
                                      ? { ...x, role: e.target.value }
                                      : x,
                                  ),
                                );
                                log("役割変更", m.name);
                                notify("デモ内の役割を変更しました");
                              }}
                            >
                              <option value="owner">社長（管理者）</option>
                              <option value="member">社員</option>
                            </select>
                          </td>
                          <td>
                            <span className="pill green">デモメンバー</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="notice">
                <Lock size={25} />
                <p>
                  個人フォルダは本人だけ、社長はすべて閲覧可。本番はデータベースとストレージの両方で権限を確認します。
                </p>
              </div>
            </>
          )}
        </div>
        <footer className="main-footer">
          <Logo />
          <span>チームの知識が、次の一歩に。</span>
          <small>© 2026 upmo.</small>
        </footer>
      </main>
      {false && (
        <input
          ref={upload}
          type="file"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
          <button aria-label="通知を閉じる" onClick={() => setToast("")}>
            <X size={16} />
          </button>
        </div>
      )}
      {selected && (
        <div
          className="overlay reference-overlay"
          onClick={() => setSelected(null)}
        >
          <section
            className="dialog reference-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reference-title"
            onKeyDown={(e) => {
              if (e.key === "Escape") setSelected(null);
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="dialog-close icon-button"
              aria-label="詳細を閉じる"
              autoFocus
              onClick={() => setSelected(null)}
            >
              <X />
            </button>
            <div className="reference-kicker">KNOWLEDGE · SOURCE DETAIL</div>
            <div className="reference-title-row">
              <span className="search-section-title">
                Source<i>.</i>
              </span>
              <span className="search-section-subtitle">参照した資料</span>
              <Badge kind={selected.kind} />
            </div>
            <h2 id="reference-title">{selected.name}</h2>
            <p className="muted">
              {selected.folder} ・ {selected.date}
            </p>
            <h3>参照箇所</h3>
            <div className="notice">
              <p>
                <mark>
                  {selected.body ||
                    "この形式の本文解析は、本番サービス接続後に利用できます。"}
                </mark>
              </p>
            </div>
            <h3>
              <History size={17} />
              版の履歴
            </h3>
            <div className="version">
              <span className="pill">第{selected.versions.length + 1}版</span>
              <b>最新版・検索対象</b>
            </div>
            {selected.versions.map((v, i) => (
              <div className="version" key={i}>
                <span>第{selected.versions.length - i}版</span>
                <small>{v.date}</small>
                <button
                  className="link"
                  onClick={() => {
                    if (confirm("この版に戻しますか？")) {
                      setDocs((ds) =>
                        ds.map((d) =>
                          d.id === selected.id
                            ? {
                                ...d,
                                body: v.body,
                                pages: v.pages ?? [{ page: 1, text: v.body }],
                                versions: [
                                  { body: d.body, date: d.date },
                                  ...d.versions,
                                ],
                              }
                            : d,
                        ),
                      );
                      log("版の復元", selected.name);
                      setSelected(null);
                      notify("以前の版を最新版として復元しました");
                    }
                  }}
                >
                  この版に戻す
                </button>
              </div>
            ))}
            <div className="dialog-actions">
              <button className="primary" onClick={() => setSelected(null)}>
                回答に戻る
              </button>
              <button
                onClick={() => {
                  setSelected(null);
                  setShowUpload(true);
                  go("files");
                }}
              >
                ファイルを更新
              </button>
              <button
                className="danger"
                onClick={() => {
                  if (confirm("このデモの資料を削除しますか？")) {
                    setDocs((ds) => ds.filter((d) => d.id !== selected.id));
                    log("削除", selected.name);
                    setSelected(null);
                    notify("デモ資料を削除しました");
                  }
                }}
              >
                削除
              </button>
            </div>
          </section>
        </div>
      )}
      {modal && (
        <div className="overlay">
          <form
            className="dialog small-dialog"
            onSubmit={(e) => {
              e.preventDefault();
              if (modal === "folder") {
                setExtraFolders((fs) => [...fs, name]);
                log("フォルダ作成", name);
                notify("フォルダを作成しました");
              } else {
                if (members.some((m) => m.email === name)) {
                  notify("すでに登録されています");
                  return;
                }
                setMembers((ms) => [
                  ...ms,
                  { name: name.split("@")[0], email: name, role: "member" },
                ]);
                log("デモメンバー追加", name);
                notify(
                  "デモメンバーを追加しました。招待メールは送信していません。",
                );
              }
              setModal("");
            }}
          >
            <button
              type="button"
              className="dialog-close icon-button"
              aria-label="閉じる"
              onClick={() => setModal("")}
            >
              <X />
            </button>
            <h2>{modal === "folder" ? "新しいフォルダ" : "メンバーを招待"}</h2>
            <p>
              {modal === "folder"
                ? "フォルダ名を入力してください"
                : "kagimo. ID（メールアドレス）を入力してください"}
            </p>
            <input
              autoFocus
              required
              maxLength={150}
              type={modal === "invite" ? "email" : "text"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label={modal === "folder" ? "フォルダ名" : "メールアドレス"}
            />
            {modal === "invite" && (
              <p className="muted">
                デモではメンバー一覧への追加のみ行います。
                <br />
                Resend接続後に招待メールを送信できます。
              </p>
            )}
            <button className="primary" type="submit">
              {modal === "folder" ? "作成する" : "デモメンバーを追加"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
