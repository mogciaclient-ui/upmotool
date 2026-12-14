"use client";
import { useRef, useState } from "react";

function inline(text: string) {
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((part, index) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={index}>{part.slice(2, -2)}</strong>
      ) : (
        part
      ),
    );
}
function DocumentBody({ body }: { body: string }) {
  const lines = body.split("\n"),
    blocks: React.ReactNode[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    if (!line) continue;
    if (/^\d+\.\s/.test(line)) {
      const steps: string[] = [];
      while (index < lines.length && /^\d+\.\s/.test(lines[index].trim())) {
        steps.push(lines[index].trim().replace(/^\d+\.\s/, ""));
        index++;
      }
      index--;
      blocks.push(
        <ol className="page-document-steps" key={index}>
          {steps.map((step, i) => (
            <li key={i}>
              <span>{String(i + 1).padStart(2, "0")}</span>
              <div>{inline(step)}</div>
            </li>
          ))}
        </ol>,
      );
    } else if (/^[-*]\s/.test(line)) {
      const bullets: string[] = [];
      while (index < lines.length && /^[-*]\s/.test(lines[index].trim())) {
        bullets.push(lines[index].trim().replace(/^[-*]\s/, ""));
        index++;
      }
      index--;
      blocks.push(
        <ul className="page-document-bullets" key={index}>
          {bullets.map((item, i) => (
            <li key={i}>{inline(item)}</li>
          ))}
        </ul>,
      );
    } else if (/^#{1,3}\s/.test(line))
      blocks.push(<h3 key={index}>{inline(line.replace(/^#{1,3}\s/, ""))}</h3>);
    else blocks.push(<p key={index}>{inline(line)}</p>);
  }
  return (
    <div className="page-document-content">
      {blocks.length ? (
        blocks
      ) : (
        <p className="muted">「編集」から本文を書き始められます。</p>
      )}
    </div>
  );
}
export function PageDocument({
  title,
  body,
  onTitle,
  onBody,
  folder,
  author,
  version,
  saved,
}: {
  title: string;
  body: string;
  onTitle: (value: string) => void;
  onBody: (value: string) => void;
  folder: string;
  author: string;
  version: number;
  saved: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);
  function insert(snippet: string) {
    const start = textarea.current?.selectionStart ?? body.length,
      end = textarea.current?.selectionEnd ?? body.length;
    onBody(body.slice(0, start) + snippet + body.slice(end));
    setEditing(true);
    requestAnimationFrame(() => {
      textarea.current?.focus();
      textarea.current?.setSelectionRange(
        start + snippet.length,
        start + snippet.length,
      );
    });
  }
  return (
    <section className="card page-document">
      <div className="page-document-toolbar">
        <div className="page-format-buttons">
          {[
            ["B", "太字", "**太字**"],
            ["H", "見出し", "\n## 見出し\n"],
            ["•", "箇条書き", "\n- 項目\n"],
            ["1.", "番号付きリスト", "\n1. 項目\n"],
            ["Link", "リンク", "[リンク](https://example.com)"],
          ].map(([label, name, snippet]) => (
            <button
              key={label}
              aria-label={`${name}を挿入`}
              onClick={() => insert(snippet)}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="page-document-toolbar-meta">
          <small>
            {!title.trim() && !body.trim()
              ? "新しいページ"
              : saved
                ? "保存済み"
                : "未保存の変更"}
          </small>
          <button aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {editing ? "プレビュー" : "編集"}
          </button>
          <span className="page-document-scope">公開範囲：{folder}</span>
        </div>
      </div>
      <div className="page-document-sheet">
        <div className="search-kicker">ページ · {folder}</div>
        <input
          className="page-document-title"
          aria-label="ページタイトル"
          placeholder="ページのタイトル"
          value={title}
          onChange={(event) => onTitle(event.target.value)}
        />
        <div className="page-document-meta">
          <span className="page-document-avatar">{author.slice(0, 1)}</span>
          <span>
            編集者：{author} · 版 {version}
          </span>
        </div>
        {editing ? (
          <textarea
            ref={textarea}
            className="page-document-input"
            aria-label="ページ本文"
            value={body}
            onChange={(event) => onBody(event.target.value)}
            placeholder="社内ルールや手順を書いてください"
          />
        ) : (
          <DocumentBody body={body} />
        )}
        <div className="page-document-memo">
          <b>メモ</b>
          <span>保存したページの内容もAIの検索対象になります。</span>
        </div>
      </div>
    </section>
  );
}
