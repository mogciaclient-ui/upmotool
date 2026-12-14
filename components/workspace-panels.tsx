"use client";
import { uploadFailure } from "../lib/upload-response";
import { FileContentPreview, type FilePreview } from "./file-content-preview";
import type { PreviewPage } from "../lib/document-search";
import { useRef, useState } from "react";
import {
  FileText,
  Folder,
  Upload,
  Search,
  Lock,
  Plus,
  Download,
  Shield,
} from "lucide-react";

export type StudioFolder = { id: string; name: string; kind: string };
export type StudioFile = {
  id: string;
  name: string;
  folderId: string;
  kind: string;
  status: string;
  version?: number;
  date?: string;
  size?: string;
  href?: string;
  pages?: PreviewPage[];
  versions?: { label: string; date: string }[];
};
const pageNames: Record<
  string,
  { title: string; description: string; kicker: string; label: string }
> = {
  files: {
    title: "資料一覧",
    description: "追加した資料を一覧で確認",
    kicker: "資料の管理",
    label: "ファイル・フォルダ",
  },
  pages: {
    title: "ナレッジページ",
    description: "upmo.の中で書ける社内マニュアル",
    kicker: "社内の知識をまとめる",
    label: "ナレッジページ",
  },
  upload: {
    title: "資料を追加",
    description: "資料を追加すると、AIが答えられることが増えます",
    kicker: "資料を追加",
    label: "資料を追加",
  },
  admin: {
    title: "管理",
    description: "権限・ログ・安全の管理",
    kicker: "権限・ログ・安全の管理",
    label: "管理",
  },
};
export function WorkspaceHeading({ view }: { view: string }) {
  const data = pageNames[view] ?? pageNames.admin;
  return (
    <div className="studio-heading">
      <div className="search-title-line">
        <h1 aria-label={data.label}>
          {data.title}
          <span>.</span>
        </h1>
      </div>
    </div>
  );
}
export function PanelTitle({
  children,
}: {
  english: string;
  children: React.ReactNode;
}) {
  return (
    <h3>
      <span className="search-section-title">{children}</span>
    </h3>
  );
}
function FileTag({ kind }: { kind: string }) {
  return (
    <span className={`studio-file-tag ${kind.toUpperCase()}`}>
      {kind.toUpperCase()}
    </span>
  );
}
export function UploadWorkspace({
  demo = false,
  folderId,
  onUpload,
  busy = false,
  files,
}: {
  folderId: string;
  demo?: boolean;
  onUpload: (files: File[]) => Promise<void> | void;
  busy?: boolean;
  files: StudioFile[];
}) {
  const input = useRef<HTMLInputElement>(null),
    [error, setError] = useState(""),
    [dragging, setDragging] = useState(false),
    [pending, setPending] = useState(false),
    [results, setResults] = useState<
      { name: string; status: string; message?: string }[]
    >([]),
    [failedFiles, setFailedFiles] = useState<File[]>([]);
  const disabled = busy || pending || !folderId;
  async function submit(list: File[]) {
    if (disabled || !list.length) return;
    setError("");
    if (list.length > 10) {
      setError("一度に10ファイルまで選択してください。");
      return;
    }
    const invalid = list.find(
      (file) =>
        file.size > 2 * 1024 * 1024 ||
        !/^.+\.(pdf|docx|txt|md|csv)$/i.test(file.name),
    );
    if (invalid) {
      setError("PDF・DOCX・TXT・Markdown・CSV、1ファイル2MBまで選択できます。");
      return;
    }
    setPending(true);
    setFailedFiles([]);
    const retry: File[] = [];
    setResults(list.map((file) => ({ name: file.name, status: "待機中" })));
    try {
      for (let index = 0; index < list.length; index++) {
        setResults((previous) =>
          previous.map((row, i) =>
            i === index ? { ...row, status: "保存中" } : row,
          ),
        );
        try {
          await onUpload([list[index]]);
          setResults((previous) =>
            previous.map((row, i) =>
              i === index
                ? { ...row, status: demo ? "デモに追加済み" : "保存済み" }
                : row,
            ),
          );
        } catch (error) {
          const failure = uploadFailure(error);
          retry.push(list[index]);
          setResults((previous) =>
            previous.map((row, i) =>
              i === index
                ? { ...row, status: "失敗", message: failure.message }
                : failure.stop && i > index
                  ? {
                      ...row,
                      status: "未送信",
                      message: "先のエラーにより追加を停止しました。",
                    }
                  : row,
            ),
          );
          setError(
            failure.stop
              ? "追加を停止しました。各ファイルの理由を確認してください。"
              : "追加できなかった資料があります。各ファイルの理由を確認してください。",
          );
          if (failure.stop) {
            retry.push(...list.slice(index + 1));
            break;
          }
        }
      }
    } finally {
      setFailedFiles(retry);
      setPending(false);
    }
  }

  return (
    <div className="studio-upload-layout">
      <section className="card studio-upload-main">
        <div
          className={`studio-dropzone ${dragging ? "dragging" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            if (!disabled) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            void submit(Array.from(event.dataTransfer.files));
          }}
        >
          <div className="studio-upload-icon">
            <Upload size={30} />
          </div>
          <h2>ここにファイルをドラッグ＆ドロップ</h2>
          <p>PDF・DOCX・TXT・Markdown・CSV（1ファイル2MBまで）</p>
          <small>
            PDFは100ページまで。画像のPDFは文字認識後に追加してください。
          </small>
          <button
            className="studio-dark-button"
            disabled={disabled}
            onClick={() => input.current?.click()}
          >
            パソコンから選ぶ
          </button>
          <input
            ref={input}
            type="file"
            multiple
            accept=".pdf,.docx,.txt,.md,.csv"
            aria-label="資料をアップロード"
            hidden
            disabled={disabled}
            onChange={(event) => {
              const list = Array.from(event.target.files ?? []);
              event.target.value = "";
              void submit(list);
            }}
          />
        </div>
        {error && (
          <p className="studio-error" role="alert">
            {error}
          </p>
        )}
        {results.length > 0 && (
          <div className="studio-upload-results">
            <PanelTitle english="Uploading">追加した資料</PanelTitle>
            {results.map((result, index) => (
              <div
                className="studio-upload-result"
                key={`${result.name}-${index}`}
              >
                <FileText size={16} />
                <b>{result.name}</b>
                <span role="status">
                  {result.status}
                  {result.message && (
                    <small className="upload-failure-message">
                      {result.message}
                    </small>
                  )}
                </span>
              </div>
            ))}
            {failedFiles.length > 0 && (
              <button
                disabled={disabled}
                onClick={() => void submit(failedFiles)}
              >
                失敗・未送信の資料を再試行
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
export function FolderWorkspace({
  files,
  onLoadPreview,
  folders = [],
}: {
  files: StudioFile[];
  folders?: StudioFolder[];
  onLoadPreview?: (id: string, signal: AbortSignal) => Promise<FilePreview>;
}) {
  const [query, setQuery] = useState(""),
    [selectedId, setSelectedId] = useState(""),
    [folderFilter, setFolderFilter] = useState("");
  const visible = files.filter(
    (file) =>
      file.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()) &&
      (!folderFilter || file.folderId === folderFilter),
  );
  const selected = visible.find((file) => file.id === selectedId) ?? visible[0];
  return (
    <div className="studio-files-layout studio-reader-layout">
      <section className="card studio-file-table">
        <div className="card-top">
          <b>
            資料一覧 <small>{visible.length}件</small>
          </b>
          <select
            aria-label="資料のフォルダ"
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
          >
            <option value="">すべてのフォルダ</option>
            {folders.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.name}
              </option>
            ))}
          </select>
          <label className="studio-file-filter">
            <Search size={15} />
            <input
              aria-label="ファイル検索"
              placeholder="ファイル名で絞り込み"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
        <div className="table-scroll studio-file-list-scroll">
          <table>
            <thead>
              <tr>
                <th>名前</th>
                <th>更新日</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((file) => (
                <tr
                  key={file.id}
                  className={
                    selected?.id === file.id ? "studio-selected-row" : ""
                  }
                >
                  <td>
                    <button
                      className="file-name"
                      aria-pressed={selected?.id === file.id}
                      onClick={() => setSelectedId(file.id)}
                    >
                      <b>{file.name}</b>
                    </button>
                  </td>
                  <td>{file.date ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!visible.length && (
            <div className="empty">
              <FileText size={28} />
              <p>
                表示できる資料はありません。「資料を追加」から追加してください。
              </p>
            </div>
          )}
        </div>
      </section>
      <aside className="card studio-file-detail studio-reader-detail">
        <div className="search-kicker">選択中の資料</div>
        {selected ? (
          <>
            <h3>{selected.name}</h3>
            <FileContentPreview
              key={selected.id}
              fileId={selected.id}
              version={selected.version}
              paginated={!/\.docx$/i.test(selected.name)}
              pages={selected.pages}
              onLoad={onLoadPreview}
            />
            {selected.href && (
              <a className="studio-reader-download" href={selected.href}>
                原本をダウンロード <span aria-hidden="true">↓</span>
              </a>
            )}
          </>
        ) : (
          <div className="empty">
            <FileText size={28} />
            <p>一覧から資料を選択してください。</p>
          </div>
        )}
      </aside>
    </div>
  );
}
export function PageCollection({
  pages,
  currentId,
  onOpen,
  onNew,
}: {
  pages: { id: string; title: string; folder: string; version?: number }[];
  currentId?: string;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [query, setQuery] = useState(""),
    [scope, setScope] = useState("all"),
    [showAll, setShowAll] = useState(false);
  const list = pages.filter(
    (page) =>
      page.title.includes(query) && (scope === "all" || page.folder === scope),
  );
  const visible = showAll ? list : list.slice(0, 5);
  return (
    <section className="card studio-page-list">
      <div className="studio-page-scope" aria-label="ページの範囲">
        {[
          ["all", `すべて ${pages.length}`],
          ...Array.from(new Set(pages.map((page) => page.folder))).map(
            (folder) => [folder, folder],
          ),
        ].map(([value, label]) => (
          <button
            key={value}
            className={scope === value ? "selected" : ""}
            aria-pressed={scope === value}
            onClick={() => {
              setScope(value);
              setShowAll(false);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <input
        aria-label="ページを絞り込み"
        placeholder="タイトルで検索"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="studio-page-list-items">
        {visible.map((page) => (
          <button
            key={page.id}
            className={currentId === page.id ? "selected" : ""}
            onClick={() => onOpen(page.id)}
          >
            <b>{page.title}</b>
            <small>
              {page.folder} {page.version ? `· 版 ${page.version}` : ""}
            </small>
          </button>
        ))}
      </div>
      {!list.length && (
        <p className="muted">
          {pages.length
            ? "該当するページはありません。"
            : "まだページはありません。新しいページから書き始めましょう。"}
        </p>
      )}
      <div className="studio-page-list-footer">
        <small>
          {list.length}件中 {visible.length}件を表示
        </small>
        {list.length > 5 ? (
          <button className="link" onClick={() => setShowAll(!showAll)}>
            {showAll ? "少なく表示" : "すべて見る"} →
          </button>
        ) : (
          <button className="link" onClick={onNew}>
            新しいページ →
          </button>
        )}
      </div>
    </section>
  );
}

export const ADMIN_VIEWS = [
  "admin",
  "unsolved",
  "members",
  "logs",
  "scan",
  "backup",
];
export function AdminNavigation({
  view,
  onNavigate,
}: {
  view: string;
  onNavigate: (view: string) => void;
}) {
  return (
    <nav className="studio-admin-tabs" aria-label="管理メニュー">
      {[
        ["admin", "概要"],
        ["unsolved", "解決しなかった質問"],
        ["members", "権限"],
        ["logs", "アクセスログ"],
        ["scan", "脆弱性診断"],
        ["backup", "バックアップ"],
      ].map(([id, label]) => (
        <button
          key={id}
          className={view === id ? "active" : ""}
          aria-current={view === id ? "page" : undefined}
          onClick={() => onNavigate(id)}
        >
          {label}
        </button>
      ))}
    </nav>
  );
}
export function AdminOverview({
  members,
  questions,
  logs,
  onNavigate,
  onUpload,
  onlyUnsolved = false,
}: {
  members: { name: string; role: string }[];
  questions: {
    id?: string;
    question: string;
    sources?: unknown[];
    helpful?: boolean | null;
  }[];
  logs: { date: string; name: string; action: string; target: string }[];
  onNavigate: (view: string) => void;
  onUpload: () => void;
  onlyUnsolved?: boolean;
}) {
  const unresolved = questions.filter(
    (question) => question.sources?.length === 0 || question.helpful === false,
  );
  return (
    <>
      {!onlyUnsolved && (
        <div className="stats studio-admin-stats">
          {[
            ["利用者", members.length, "登録メンバー"],
            ["質問", questions.length, "現在閲覧できる質問"],
            ["対応が必要な質問", unresolved.length, "資料を追加して回答を充実"],
            ["最終バックアップ", "未接続", "自動バックアップ未設定"],
          ].map(([label, value, note], index) => (
            <div
              className={
                index === 2 && unresolved.length > 0
                  ? "card needs-attention"
                  : "card"
              }
              key={label}
            >
              <small>{label}</small>
              <h2>{value}</h2>
              <p>{note}</p>
            </div>
          ))}
        </div>
      )}
      <div className="studio-admin-overview">
        <section className="card">
          <div className="studio-section-heading">
            <PanelTitle english="Unanswered">解決しなかった質問</PanelTitle>
            <button className="link" onClick={() => onNavigate("unsolved")}>
              すべて見る →
            </button>
          </div>
          <p className="muted studio-explanation">
            参照元がない質問と、解決しなかったと報告された質問を表示します。
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>質問</th>
                  <th>対応</th>
                </tr>
              </thead>
              <tbody>
                {(onlyUnsolved ? unresolved : unresolved.slice(0, 5)).map(
                  (question, index) => (
                    <tr key={question.id ?? index}>
                      <td>{question.question}</td>
                      <td>
                        <button className="link" onClick={onUpload}>
                          ＋ 資料を追加
                        </button>
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
          </div>
          {!unresolved.length && (
            <div className="empty">
              <p>該当する質問はありません。</p>
            </div>
          )}
        </section>
        {!onlyUnsolved && (
          <section className="card">
            <PanelTitle english="Scan">脆弱性診断</PanelTitle>
            <div className="studio-service-unconnected">
              <Shield size={28} />
              <div>
                <b>定期診断は未接続です</b>
                <p>ローカル診断とオンラインの定期診断は別管理です。</p>
              </div>
            </div>
            <button onClick={() => onNavigate("scan")}>診断の詳細 →</button>
          </section>
        )}
      </div>
      {!onlyUnsolved && (
        <>
          <section className="card studio-admin-permissions">
            <div className="studio-section-heading">
              <PanelTitle english="Permissions">権限</PanelTitle>
              <button onClick={() => onNavigate("members")}>
                権限を確認 →
              </button>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>ユーザー</th>
                    <th>役割</th>
                    <th>個人</th>
                    <th>共有</th>
                    <th>管理者専用</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((member, index) => (
                    <tr key={index}>
                      <td>
                        <b>{member.name}</b>
                      </td>
                      <td>{member.role === "owner" ? "管理者" : "メンバー"}</td>
                      <td>
                        {member.role === "owner"
                          ? "全員の資料を閲覧"
                          : "本人のみ"}
                      </td>
                      <td>閲覧・編集</td>
                      <td>{member.role === "owner" ? "閲覧・編集" : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card studio-admin-log">
            <div className="studio-section-heading">
              <PanelTitle english="Access log">アクセスログ</PanelTitle>
              <button className="link" onClick={() => onNavigate("logs")}>
                すべて見る →
              </button>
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
                  {logs.slice(0, 5).map((log, index) => (
                    <tr key={index}>
                      <td>{log.date}</td>
                      <td>{log.name}</td>
                      <td>
                        <span className="pill">{log.action}</span>
                      </td>
                      <td>{log.target}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!logs.length && <p className="muted">記録はまだありません。</p>}
          </section>
        </>
      )}
    </>
  );
}

export function exportVisibleLogs(rows: string[][]) {
  const escaped = rows
    .map((row) =>
      row
        .map((value) => {
          const safe = /^[=+@\-\t\r]/.test(value) ? "'" + value : value;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF" + escaped], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "upmo-visible-audit-logs.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function auditAction(action: string) {
  return (
    (
      {
        login: "ログイン",
        logout: "ログアウト",
        view: "閲覧",
        search: "検索",
        "pages.insert": "ページ作成",
        "pages.update": "ページ更新",
        "files.insert": "資料追加",
        "files.update": "資料更新",
        "folders.insert": "フォルダ作成",
        "folders.update": "フォルダ更新",
        "questions.insert": "質問",
        "questions.update": "回答評価",
        "question.feedback": "解決しなかった報告",
        "role.change": "権限変更",
        "verification.completed": "動作確認",
      } as Record<string, string>
    )[action] ?? "その他の操作"
  );
}
export function auditTarget(
  target: string,
  files: { id: string; name: string }[],
  pages: { id: string; title: string }[],
) {
  if (!target) return "—";
  if (target === "workspace:employee-personal-folders")
    return "メンバーの資料一覧";
  const id = target.match(/[0-9a-f]{8}-[0-9a-f-]{27,}/i)?.[0];
  if (id)
    return (
      files.find((file) => file.id === id)?.name ??
      pages.find((page) => page.id === id)?.title ??
      "記録済みの対象"
    );
  if (
    /^(workspace|session|page|file|question|folder|user|member)[.:]/.test(
      target,
    )
  )
    return "ワークスペースの操作";
  return target;
}
