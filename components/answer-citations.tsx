"use client";
import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { plainAnswer } from "../lib/answer-text";
export type CitationSource = {
  id: string;
  name: string;
  body?: string;
  excerpt?: string;
  file_id?: string;
  fileId?: string;
  page_number?: number;
  pageNumber?: number;
};
export function AnswerCitations({
  text,
  sources,
  onOpen,
}: {
  text: string;
  sources: CitationSource[];
  onOpen: (source: CitationSource) => void;
}) {
  return (
    <p style={{ whiteSpace: "pre-wrap" }}>
      {plainAnswer(text)
        .split(/(\[\d+\])/g)
        .map((part, index) => {
          const reference = /^\[(\d+)\]$/.exec(part);
          const source = reference
            ? sources[Number(reference[1]) - 1]
            : undefined;
          return source ? (
            <button
              key={index}
              type="button"
              className="citation"
              aria-label={`参照元${reference![1]}：${source.name}`}
              onClick={() => onOpen(source)}
            >
              {part}
            </button>
          ) : (
            part
          );
        })}
    </p>
  );
}
export function SourceDialog({
  source,
  onClose,
}: {
  source: CitationSource;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const node = dialog.current!;
    if (!node.open) node.showModal();
  }, []);
  const fileId = source.file_id ?? source.fileId;
  const page = source.page_number ?? source.pageNumber;
  return (
    <dialog
      ref={dialog}
      className="dialog reference-dialog source-reference-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) dialog.current?.close();
      }}
    >
      <button
        type="button"
        className="dialog-close"
        aria-label="参照元を閉じる"
        autoFocus
        onClick={() => dialog.current?.close()}
      >
        <X size={20} />
      </button>
      <div className="reference-kicker">参照資料の内容</div>
      <h2 id={titleId}>{source.name}</h2>
      <p className="muted">
        {/\.pdf$/i.test(source.name) && page ? `${page}ページ` : "本文"}
      </p>
      <h3>参照箇所</h3>
      <div className="notice">
        <p style={{ whiteSpace: "pre-wrap" }}>
          <mark>
            {plainAnswer(
              source.body ??
                source.excerpt ??
                "参照箇所の本文はありません。原本を確認してください。",
            )}
          </mark>
        </p>
      </div>
      <div className="dialog-actions">
        <button
          type="button"
          className="primary"
          onClick={() => dialog.current?.close()}
        >
          回答に戻る
        </button>
        {fileId && (
          <a
            className="source-original-link"
            href={`/api/files/${encodeURIComponent(fileId)}`}
          >
            原本をダウンロード
          </a>
        )}
      </div>
    </dialog>
  );
}
