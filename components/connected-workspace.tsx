"use client";
import { plainAnswer, isVerificationQuestion } from "../lib/answer-text";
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
import { useEffect, useState, useRef } from "react";
import {
  Brand,
  SearchPageTitle,
  SearchNavLabel,
  RoleOverview,
  ServiceOverview,
  AuditGuide,
} from "./workspace-ui";
import { LoginScreen } from "./login-screen";
import {
  Bot,
  Search,
  FileText,
  Folder,
  Shield,
  Download,
  Logs,
  Users,
  Lock,
  Plus,
  LogOut,
  Menu,
  X,
  History,
  Upload,
} from "lucide-react";
type Actor = {
  id: string;
  name: string;
  email: string;
  role: "owner" | "member";
};
type FolderRow = {
  id: string;
  name: string;
  kind: string;
  owner_id: string | null;
};
type PageRow = {
  id: string;
  title: string;
  folder_id: string;
  current_version: number;
  body?: { text?: string };
};
type Answer = {
  id?: string;
  question?: string;
  answer: string;
  mode?: string;
  generation?: { mode: string };
  sources: {
    id: string;
    name: string;
    body?: string;
    page_number?: number;
    file_id?: string;
    fileId?: string;
    pageNumber?: number;
    excerpt?: string;
  }[];
};
type Workspace = {
  actor: Actor;
  folders: FolderRow[];
  files: {
    id: string;
    name: string;
    folder_id: string;
    kind: string;
    status: string;
    current_version?: number;
    updated_at?: string;
    size_bytes?: number;
  }[];
  pages: PageRow[];
  questions: (Answer & { id: string; question: string })[];
  aiEnabled?: boolean;
  members: { id: string; name: string; email: string; role: string }[];
  logs: {
    id: string;
    created_at: string;
    user_id: string;
    action: string;
    target: string;
  }[];
};
async function api(path: string, body?: unknown) {
  const response = await fetch(path, {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    cache: "no-store",
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok)
    throw Object.assign(new Error(data.error ?? "通信に失敗しました"), {
      status: response.status,
    });
  return data;
}
export default function ConnectedWorkspace() {
  const [showUpload, setShowUpload] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace | null>(null),
    [error, setError] = useState(""),
    [checkingSession, setCheckingSession] = useState(true),
    [busy, setBusy] = useState(false),
    [view, setView] = useState("search"),
    [menu, setMenu] = useState(false),
    [folderId, setFolderId] = useState(""),
    [question, setQuestion] = useState(""),
    [answer, setAnswer] = useState<Answer | null>(null),
    [turns, setTurns] = useState<Answer[]>([]),
    [current, setCurrent] = useState<PageRow | null>(null),
    [title, setTitle] = useState(""),
    [body, setBody] = useState(""),
    [versions, setVersions] = useState<
      { version: number; updated_at: string }[]
    >([]),
    [notice, setNotice] = useState("");
  const pageEditor = useRef<HTMLTextAreaElement>(null);
  const refresh = async () => {
    const data = (await api("/api/workspace")) as Workspace;
    const readableFolders =
      data.actor.role === "owner"
        ? data.folders
        : data.folders.filter(
            (folder) =>
              folder.kind === "personal" && folder.owner_id === data.actor.id,
          );
    const readableIds = new Set(readableFolders.map((folder) => folder.id));
    data.questions = data.questions.filter(
      (item) => !isVerificationQuestion(item.question),
    );
    data.folders = readableFolders;
    data.files = data.files.filter((file) => readableIds.has(file.folder_id));
    data.pages = data.pages.filter((page) => readableIds.has(page.folder_id));
    setWorkspace(data);
    setFolderId((previous) =>
      data.folders.some((f) => f.id === previous)
        ? previous
        : (data.folders.find(
            (folder) =>
              folder.kind === "personal" && folder.owner_id === data.actor.id,
          )?.id ??
          data.folders[0]?.id ??
          ""),
    );
  };
  useEffect(() => {
    let active = true;
    refresh()
      .catch((e) => {
        if (active && e.status !== 401) setError(e.message);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (e) {
      const err = e as Error & { status?: number };
      setError(err.message);
      if (err.status === 401) setWorkspace(null);
    } finally {
      setBusy(false);
    }
  };
  const act = (action: string, input: Record<string, unknown> = {}) =>
    api("/api/actions", { action, ...input });
  const openPage = async (id: string) => {
    const data = await act("page.read", { id });
    setCurrent(data.page);
    setTitle(data.page.title);
    setBody(data.page.body.text ?? "");
    setFolderId(data.page.folder_id);
    setVersions(data.versions);
    setView("pages");
  };
  const save = async () => {
    const saved = await act("page.save", {
      id: current?.id,
      version: current?.current_version,
      folderId,
      title,
      body,
    });
    await refresh();
    await openPage(saved.id);
    setNotice("保存しました。版の履歴と監査ログを記録しました。");
  };
  const items = [
    { id: "search", label: "ナレッジ検索", icon: Search },
    { id: "files", label: "ファイル・フォルダ", icon: Folder },
    { id: "pages", label: "ナレッジページ", icon: FileText },
    ...(workspace?.actor.role === "owner"
      ? [
          { id: "backup", label: "バックアップ", icon: Download },
          { id: "scan", label: "脆弱性診断", icon: Shield },
          { id: "logs", label: "アクセスログ", icon: Logs },
          { id: "members", label: "権限設定", icon: Users },
        ]
      : []),
  ];
  if (checkingSession)
    return (
      <main
        aria-busy="true"
        style={{
          minHeight: "100dvh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 24,
          background: "#f7f9fd",
        }}
      >
        <Brand />
        <p role="status">ワークスペースを開いています…</p>
      </main>
    );
  if (!workspace)
    return (
      <LoginScreen
        busy={busy}
        error={error}
        onAuthenticated={async () => {
          setCheckingSession(true);
          try {
            await refresh();
          } finally {
            setCheckingSession(false);
          }
        }}
        onLogin={() =>
          run(async () => {
            const result = await api("/api/auth/login", {});
            window.location.assign(result.url);
          })
        }
      />
    );
  const newPage = () => {
    setCurrent(null);
    setTitle("");
    setBody("");
    setVersions([]);
    setView("pages");
  };
  const createFolder = () =>
    run(async () => {
      const name = prompt("フォルダ名");
      if (!name) return;
      const kind = prompt("種類：personal / shared / owner", "personal");
      if (!kind) return;
      await act("folder.create", { name, kind });
      await refresh();
      setNotice("フォルダを作成しました");
    });
  const uploadFiles = async (list: File[]) => {
    if (busy || !folderId) throw new Error("保存先を選んでください");
    if (!list.length) return;
    const destination = folderId;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      for (const file of list) {
        if (file.size > 2 * 1024 * 1024)
          throw new Error("1ファイル2MBまでです");
        const form = new FormData();
        form.set("file", file);
        form.set("folderId", destination);
        const response = await fetch("/api/uploads", {
          method: "POST",
          body: form,
          credentials: "same-origin",
        });
        const result = await response.json();
        if (!response.ok)
          throw Object.assign(
            new Error(result.error ?? "アップロードできませんでした"),
            { status: response.status },
          );
      }
      await refresh();
      setNotice(
        "資料を保存しました。本文を検索対象に追加し、監査ログを記録しました。",
      );
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "アップロードできませんでした",
      );
      throw error;
    } finally {
      setBusy(false);
    }
  };
  const studioFolders = workspace.folders
    .filter(
      (folder) =>
        folder.kind === "personal" && folder.owner_id === workspace.actor.id,
    )
    .map((folder) => ({ id: folder.id, name: folder.name, kind: folder.kind }));
  const openUpload = () => {
    setFolderId(studioFolders[0]?.id ?? "");
    setShowUpload(true);
    setView("files");
    setMenu(false);
  };
  const loadFilePreview = async (id: string, signal: AbortSignal) => {
    const response = await fetch(`/api/files/${id}/preview`, {
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    if (!response.ok) throw new Error("本文を表示できません");
    return response.json();
  };
  const studioFiles = workspace.files.map((file) => ({
    id: file.id,
    name: file.name,
    folderId: file.folder_id,
    kind: file.kind,
    status: file.status,
    version: file.current_version,
    date: file.updated_at
      ? new Date(file.updated_at).toLocaleDateString("ja-JP", {
          timeZone: "Asia/Tokyo",
        })
      : undefined,
    size:
      file.size_bytes === undefined
        ? undefined
        : `${(file.size_bytes / 1024).toFixed(1)} KB`,
    href: `/api/files/${file.id}`,
  }));
  return (
    <div className="app workspace-screen connected-screen" data-view={view}>
      <aside className={"sidebar " + (menu ? "open" : "")}>
        <Brand />
        <button
          className="close-mobile icon-button"
          aria-label="閉じる"
          onClick={() => setMenu(false)}
        >
          <X />
        </button>
        <nav>
          {items
            .filter((i) => ["search", "pages"].includes(i.id))
            .map((i) => (
              <button
                key={i.id}
                aria-label={i.label}
                className={view === i.id ? "active" : ""}
                onClick={() => {
                  setView(i.id);
                  setMenu(false);
                }}
              >
                <i.icon size={18} />
                <SearchNavLabel id={i.id} label={i.label} />
              </button>
            ))}
          {
            <button
              aria-label="ファイル・フォルダ"
              className={view === "files" ? "active" : ""}
              onClick={() => {
                setShowUpload(false);
                setView("files");
                setMenu(false);
              }}
            >
              <Folder size={18} />
              <SearchNavLabel id="files" label="資料一覧" />
            </button>
          }

          {workspace.actor.role === "owner" && (
            <button
              aria-label="管理"
              className={ADMIN_VIEWS.includes(view) ? "active" : ""}
              onClick={() => {
                setView("admin");
                setMenu(false);
              }}
            >
              <Shield size={18} />
              <SearchNavLabel id="members" label="権限・ログ" />
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile">
            <span className="avatar">{workspace.actor.name[0]}</span>
            <div>
              <b>{workspace.actor.name}</b>
              <small>
                {workspace.actor.role === "owner" ? "社長（管理者）" : "社員"}
              </small>
            </div>
            <button
              className="icon-button"
              title="ログアウト"
              onClick={() =>
                run(async () => {
                  await api("/api/auth/logout", {});
                  setWorkspace(null);
                  setAnswer(null);
                  setBody("");
                })
              }
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <main>
        {
          <div className="search-workspace-bar">
            <b>ナレッジワークスペース</b>
            <span>閲覧できる社内資料から、必要な知識を探せます。</span>
            <span className="search-role">
              {workspace.actor.role === "owner" ? "社長" : "社員"}
            </span>
          </div>
        }
        <header>
          <div className="header-top">
            <div>
              <div className="workspace-title-row">
                <button
                  className="menu-button icon-button"
                  aria-label="メニューを開く"
                  onClick={() => setMenu(true)}
                >
                  <Menu />
                </button>
                {view === "search" ? (
                  <SearchPageTitle
                    count={
                      workspace.files.filter((f) => f.status === "ready")
                        .length + workspace.pages.length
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
              {workspace.actor.role === "owner" &&
                ADMIN_VIEWS.includes(view) && (
                  <button
                    onClick={() =>
                      exportVisibleLogs([
                        ["日時", "ユーザー", "操作", "対象"],
                        ...workspace.logs.map((log) => [
                          log.created_at,
                          workspace.members.find(
                            (member) => member.id === log.user_id,
                          )?.name ?? "—",
                          log.action,
                          log.target ?? "",
                        ]),
                      ])
                    }
                  >
                    <Download size={14} />
                    ログを書き出す
                  </button>
                )}

              {view === "pages" && (
                <button className="primary" disabled={busy} onClick={newPage}>
                  <Plus size={15} />
                  新しいページ
                </button>
              )}

              {view === "pages" && (
                <button disabled={busy || !folderId} onClick={() => run(save)}>
                  保存する
                </button>
              )}
            </div>
          </div>
          {view === "search" && (
            <form
              className="search-box"
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const result = await act("question.ask", {
                    question,
                    folderId: null,
                    previousIds: [...turns, ...(answer ? [answer] : [])]
                      .flatMap((t) => (t.id ? [t.id] : []))
                      .slice(-2),
                  });
                  if (answer)
                    setTurns((previous) => [...previous, answer].slice(-5));
                  setAnswer(result);
                  await refresh();
                });
              }}
            >
              <Search />
              <input
                aria-label="質問"
                placeholder="社内の資料について聞いてください"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                required
              />
              <button className="primary" disabled={busy}>
                {busy
                  ? "回答を準備中…"
                  : workspace.aiEnabled
                    ? "AIに質問"
                    : "資料を検索"}
              </button>
            </form>
          )}
          {view === "pages" && (
            <div className="filters workspace-folder-controls">
              <label htmlFor="folder">対象フォルダ</label>
              <select
                id="folder"
                value={folderId}
                onChange={(e) => {
                  (setFolderId(e.target.value), setAnswer(null), setTurns([]));
                  setAnswer(null);
                  setCurrent(null);
                  setTitle("");
                  setBody("");
                }}
              >
                <option value="">フォルダを選択</option>
                {workspace.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const name = prompt("フォルダ名");
                    if (!name) return;
                    const kind = prompt(
                      "種類：personal / shared / owner",
                      "personal",
                    );
                    if (!kind) return;
                    await act("folder.create", { name, kind });
                    await refresh();
                    setNotice("フォルダを作成しました");
                  })
                }
              >
                <Plus size={15} />
                フォルダ作成
              </button>
            </div>
          )}
        </header>
        <div className="content">
          {error && (
            <div
              className="notice"
              role="alert"
              style={{ color: "#b42335", background: "#fff0f1" }}
            >
              {error}
            </div>
          )}
          {notice && (
            <div className="notice" role="status">
              {notice}
            </div>
          )}
          {view === "search" && (
            <div className="columns search-layout">
              <section>
                {turns.map((turn, i) => (
                  <div className="chat-history" key={turn.id ?? i}>
                    <div className="question">{turn.question}</div>
                    <div className="card answer">
                      <p style={{ whiteSpace: "pre-wrap" }}>
                        {plainAnswer(turn.answer)}
                      </p>
                      <small>
                        参照元：{turn.sources.map((s) => s.name).join("、")}
                      </small>
                    </div>
                  </div>
                ))}
                {answer && (
                  <div className="question">{answer.question ?? question}</div>
                )}
                {answer && (
                  <button
                    className="ghost"
                    disabled={busy}
                    onClick={() => {
                      setTurns([]);
                      setAnswer(null);
                      setQuestion("");
                    }}
                  >
                    新しい会話
                  </button>
                )}
                <div className="card answer">
                  <div className="ai-heading">
                    <span className="ai-icon">
                      <Bot size={26} />
                    </span>
                    <b>回答 · upmo. AI</b>
                  </div>
                  <div className="answer-body">
                    {answer && (
                      <h2 className="search-answer-question">
                        {answer.question ?? question}
                      </h2>
                    )}
                    {answer ? (
                      <>
                        <p style={{ whiteSpace: "pre-wrap" }}>
                          {plainAnswer(answer.answer)}
                        </p>
                        <div className="notice">
                          <b>参照元を確認してください</b>
                          <p>回答とあわせて、右側の資料も確認してください。</p>
                        </div>
                        <p className="muted search-disclaimer">
                          {(answer.mode ?? answer.generation?.mode) ===
                          "generated"
                            ? "閲覧できる資料をもとにAIが回答しました。内容は参照元と照合してください。"
                            : "資料本文を引用した検索結果です。"}
                        </p>
                      </>
                    ) : (
                      <div className="empty">
                        <Search size={38} />
                        <h3>社内の知識を、すぐそばに。</h3>
                        <p>
                          {workspace.aiEnabled
                            ? "閲覧できる資料をもとにAIが回答します。続けて質問することもできます。"
                            : "質問すると、閲覧できる資料の該当箇所を表示します。"}
                        </p>
                      </div>
                    )}
                  </div>
                </div>
                {workspace.questions.length > 0 && (
                  <div className="follow-up">
                    <p>最近の質問から聞く</p>
                    <div>
                      {workspace.questions.slice(0, 3).map((q) => (
                        <button
                          key={q.id}
                          onClick={() => {
                            setQuestion(q.question);
                            setAnswer(q);
                            setTurns([]);
                          }}
                        >
                          {q.question}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="card add-knowledge">
                  <FileText size={42} />
                  <div>
                    <h3>答えが見つからないときは</h3>
                    <p>社内の手順やルールをナレッジページにまとめましょう。</p>
                  </div>
                  <button
                    className="primary"
                    onClick={() => {
                      setCurrent(null);
                      setTitle("");
                      setBody("");
                      setVersions([]);
                      setView("pages");
                    }}
                  >
                    ページを作る
                  </button>
                </div>
              </section>
              <aside className="right-column">
                <div className="card">
                  <h3>
                    <span className="search-section-title">
                      参照した資料<i>.</i>
                    </span>

                    <small>{answer?.sources.length ?? 0}件</small>
                  </h3>
                  {answer?.sources.map((source, i) => (
                    <div className="source" key={source.id}>
                      <div className="source-title">
                        <span className="source-number">{i + 1}</span>
                        <FileText size={17} />
                        <b>{source.name}</b>
                      </div>
                      <p>{plainAnswer(source.body ?? source.excerpt ?? "")}</p>
                      {(source.page_number ?? source.pageNumber) && (
                        <small>
                          {source.page_number ?? source.pageNumber}ページ
                        </small>
                      )}
                      {(source.file_id ?? source.fileId) && (
                        <a
                          href={`/api/files/${source.file_id ?? source.fileId}`}
                        >
                          原本をダウンロード{" "}
                          <span
                            className="search-round-arrow"
                            aria-hidden="true"
                          >
                            →
                          </span>
                        </a>
                      )}
                    </div>
                  ))}
                  {!answer?.sources.length && (
                    <div className="empty">
                      <FileText size={32} />
                      <p>検索した資料の参照元が表示されます。</p>
                    </div>
                  )}
                </div>
                <div className="card search-recent">
                  <h3>
                    <span className="search-section-title">
                      最近の質問<i>.</i>
                    </span>
                  </h3>
                  {workspace.questions.slice(0, 3).map((q) => (
                    <button
                      key={q.id}
                      onClick={() => {
                        setQuestion(q.question);
                        setAnswer(q);
                        setTurns([]);
                      }}
                    >
                      {q.question}
                      <span className="search-round-arrow" aria-hidden="true">
                        →
                      </span>
                    </button>
                  ))}
                  {!workspace.questions.length && (
                    <p className="muted">まだ質問はありません。</p>
                  )}

                  <div className="notice">
                    <Lock size={27} />
                    <p>
                      {workspace.actor.role === "owner"
                        ? "社内の資料を閲覧・検索できます。"
                        : "自分の資料だけを閲覧・検索できます。"}
                    </p>
                  </div>
                </div>
              </aside>
            </div>
          )}
          {view === "files" && showUpload && (
            <UploadWorkspace
              folderId={folderId}
              files={studioFiles}
              onUpload={uploadFiles}
              busy={busy}
            />
          )}
          {view === "files" && (
            <FolderWorkspace
              files={studioFiles}
              onLoadPreview={loadFilePreview}
            />
          )}

          {workspace.actor.role === "owner" && ADMIN_VIEWS.includes(view) && (
            <AdminNavigation view={view} onNavigate={setView} />
          )}
          {workspace.actor.role === "owner" &&
            ["admin", "unsolved"].includes(view) && (
              <AdminOverview
                members={workspace.members}
                questions={workspace.questions}
                logs={workspace.logs.map((log) => ({
                  date: new Date(log.created_at).toLocaleString("ja-JP", {
                    timeZone: "Asia/Tokyo",
                  }),
                  name:
                    workspace.members.find(
                      (member) => member.id === log.user_id,
                    )?.name ?? "—",
                  action: log.action,
                  target: log.target,
                }))}
                onNavigate={setView}
                onUpload={openUpload}
                onlyUnsolved={view === "unsolved"}
              />
            )}
          {view === "pages" && (
            <div className="columns editor-layout">
              <PageCollection
                pages={workspace.pages.map((page) => ({
                  id: page.id,
                  title: page.title,
                  folder:
                    workspace.folders.find(
                      (folder) => folder.id === page.folder_id,
                    )?.name ?? "—",
                  version: page.current_version,
                }))}
                currentId={current?.id}
                onOpen={(id) => {
                  void run(() => openPage(id));
                }}
                onNew={newPage}
              />

              <PageDocument
                key={current?.id ?? "new"}
                title={title}
                body={body}
                onTitle={setTitle}
                onBody={setBody}
                folder={
                  workspace.folders.find((folder) => folder.id === folderId)
                    ?.name ?? "未選択"
                }
                author={workspace.actor.name}
                version={current?.current_version ?? 1}
                saved={Boolean(
                  current &&
                  current.title === title &&
                  (current.body?.text ?? "") === body,
                )}
              />
              <details className="studio-page-options">
                <summary>版の履歴・テンプレート</summary>
                <div className="blue-card">
                  <small>検索への反映</small>
                  <h2>
                    {current ? "保存済みの内容を検索" : "保存して検索に追加"}
                  </h2>
                  <p>編集後は「保存する」で反映します</p>
                </div>
                <div className="card">
                  <h3>
                    <History size={18} />
                    版の履歴
                  </h3>
                  {versions.length === 0 && (
                    <p className="muted empty-inline">
                      保存すると版の履歴が残ります。
                    </p>
                  )}
                  {versions.map((v) => (
                    <div className="version" key={v.version}>
                      <span>第{v.version}版</span>
                      <small>
                        {new Date(v.updated_at).toLocaleString("ja-JP", {
                          timeZone: "Asia/Tokyo",
                        })}
                      </small>
                      {v.version !== current?.current_version && (
                        <button
                          className="link"
                          onClick={() => {
                            if (
                              confirm(
                                "この版を新しい最新版として復元しますか？",
                              )
                            )
                              run(async () => {
                                await act("page.restore", {
                                  id: current?.id,
                                  version: v.version,
                                  expectedVersion: current?.current_version,
                                });
                                await openPage(current!.id);
                                await refresh();
                              });
                          }}
                        >
                          戻す
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="card">
                  <h3>
                    <FileText size={19} />
                    テンプレートから新しく作る
                  </h3>
                  {["手順書", "社内ルール", "よくある質問"].map((template) => (
                    <button
                      className="template"
                      key={template}
                      onClick={() => {
                        if (
                          confirm(
                            "編集中の内容をテンプレートに置き換えますか？",
                          )
                        ) {
                          setTitle(template);
                          setBody(
                            template === "手順書"
                              ? "目的\n\n手順\n1. \n2. \n\n注意事項"
                              : template === "社内ルール"
                                ? "目的\n\n対象\n\nルール"
                                : "質問\n\n回答",
                          );
                        }
                      }}
                    >
                      <FileText size={22} />
                      <b>{template}</b>
                    </button>
                  ))}
                </div>
                <div className="notice">
                  <Lock size={24} />
                  <p>
                    閲覧できるフォルダのページだけを編集できます。保存時に版の履歴が残ります。
                  </p>
                </div>
              </details>
            </div>
          )}
          {view === "logs" && (
            <>
              <div className="stats">
                {[
                  [
                    "操作の記録",
                    workspace.logs.length + "件",
                    "閲覧可能な監査ログ",
                  ],
                  [
                    "ページの更新",
                    workspace.logs.filter((l) => l.action.includes("page"))
                      .length + "件",
                    "保存・復元の記録",
                  ],
                  [
                    "権限の変更",
                    workspace.logs.filter((l) => l.action.includes("role"))
                      .length + "件",
                    "役割変更の記録",
                  ],
                  [
                    "メンバー",
                    workspace.members.length + "名",
                    "現在の登録メンバー",
                  ],
                ].map(([label, value, note], i) => (
                  <div className={i ? "card" : "blue-card"} key={label}>
                    <small>{label}</small>
                    <h2>{value}</h2>
                    <p>{note}</p>
                  </div>
                ))}
              </div>
              <div className="columns management-layout">
                <div className="card table-card">
                  <div className="card-top">
                    <h3>アクセスログ</h3>
                    <button onClick={() => run(refresh)}>更新</button>
                  </div>
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th>日時</th>
                          <th>ユーザー</th>
                          <th>操作</th>
                          <th>対象</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workspace.logs.map((l) => (
                          <tr key={l.id}>
                            <td>
                              {new Date(l.created_at).toLocaleString("ja-JP", {
                                timeZone: "Asia/Tokyo",
                              })}
                            </td>
                            <td>
                              {workspace.members.find((m) => m.id === l.user_id)
                                ?.name ?? "—"}
                            </td>
                            <td>
                              <span className="pill">
                                {(
                                  {
                                    login: "ログイン",
                                    logout: "ログアウト",
                                    view: "閲覧",
                                    search: "検索",
                                    "pages.insert": "ページ作成",
                                    "files.insert": "資料アップロード",
                                    "pages.update": "ページ更新",
                                    "folders.insert": "フォルダ作成",
                                    "folders.update": "フォルダ更新",
                                    "questions.insert": "資料検索",
                                    "role.change": "役割変更",
                                  } as Record<string, string>
                                )[l.action] ?? l.action}
                              </span>
                            </td>
                            <td>{l.target}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                <AuditGuide />
              </div>
            </>
          )}
          {view === "members" && (
            <>
              <RoleOverview />
              <div className="card table-card">
                <div className="card-top">
                  <h3>メンバー</h3>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>名前</th>
                        <th>メールアドレス</th>
                        <th>役割</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.members.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <span className="mini-avatar">{m.name[0]}</span>
                            <b>{m.name}</b>
                          </td>
                          <td>{m.email}</td>
                          <td>
                            <select
                              aria-label={m.name + "の役割"}
                              value={m.role}
                              disabled={busy || m.id === workspace.actor.id}
                              onChange={(e) => {
                                const role = e.target.value;
                                if (confirm(m.name + "の役割を変更しますか？"))
                                  run(async () => {
                                    await act("member.role", {
                                      id: m.id,
                                      role,
                                    });
                                    await refresh();
                                    setNotice(
                                      "役割変更と監査ログを保存しました",
                                    );
                                  });
                              }}
                            >
                              <option value="owner">社長（管理者）</option>
                              <option value="member">社員</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="notice">
                  <p>
                    招待メールは未接続です。kagimo.の本人IDは管理者が明示的に紐付けます。
                  </p>
                </div>
              </div>
            </>
          )}
          {(view === "backup" || view === "scan") && (
            <ServiceOverview kind={view} />
          )}
        </div>
      </main>
    </div>
  );
}
