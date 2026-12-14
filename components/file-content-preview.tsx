"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, ChevronUp, ChevronDown } from "lucide-react";
import { findDocumentMatches, type PreviewPage } from "../lib/document-search";
export type FilePreview = { pages: PreviewPage[] };
export function FileContentPreview({
  fileId,
  version,
  pages: initialPages,
  onLoad,
  paginated = true,
}: {
  fileId: string;
  version?: number;
  paginated?: boolean;
  pages?: PreviewPage[];
  onLoad?: (id: string, signal: AbortSignal) => Promise<FilePreview>;
}) {
  const [pages, setPages] = useState(initialPages ?? []),
    [loading, setLoading] = useState(!initialPages),
    [error, setError] = useState(""),
    [draft, setDraft] = useState(""),
    [term, setTerm] = useState(""),
    [active, setActive] = useState(0),
    [sequence, setSequence] = useState(0),
    [attempt, setAttempt] = useState(0);
  const loader = useRef(onLoad);
  loader.current = onLoad;
  const container = useRef<HTMLDivElement>(null),
    marks = useRef(new Map<number, HTMLElement>());
  useEffect(() => {
    const abort = new AbortController();
    if (initialPages) {
      setPages(initialPages);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setPages([]);
    if (!loader.current) {
      setLoading(false);
      setError("この資料の本文はまだ読み込まれていません。");
      return;
    }
    const timeout = setTimeout(() => {
      abort.abort();
      setLoading(false);
      setError("本文の読み込みに時間がかかっています。再試行してください。");
    }, 15000);
    loader
      .current(fileId, abort.signal)
      .then((result) => {
        if (!abort.signal.aborted) setPages(result.pages);
      })
      .catch(() => {
        if (!abort.signal.aborted)
          setError(
            "本文を表示できませんでした。権限・資料の形式を確認してください。",
          );
      })
      .finally(() => {
        clearTimeout(timeout);
        if (!abort.signal.aborted) setLoading(false);
      });
    return () => {
      clearTimeout(timeout);
      abort.abort();
    };
  }, [fileId, version, initialPages, attempt]);
  const matches = useMemo(
    () => findDocumentMatches(pages, term),
    [pages, term],
  );
  useEffect(() => {
    const box = container.current,
      target = marks.current.get(active);
    if (box && target) {
      const delta =
        target.getBoundingClientRect().top - box.getBoundingClientRect().top;
      box.scrollTo({
        top: box.scrollTop + delta - box.clientHeight / 2,
        behavior: "smooth",
      });
    }
  }, [active, sequence, matches]);
  return (
    <>
      <form
        className="file-content-find"
        onSubmit={(event) => {
          event.preventDefault();
          setTerm(draft.trim());
          setActive(0);
          setSequence((value) => value + 1);
        }}
      >
        <Search size={14} />
        <input
          aria-label="資料内を検索"
          placeholder="単語・文章で検索"
          maxLength={200}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit">検索</button>
      </form>
      <div className="file-content-find-status">
        <span aria-live="polite">
          {term
            ? matches.length
              ? `${active + 1} / ${matches.length}${matches.length === 1000 ? "件まで表示" : ""}`
              : "一致する箇所はありません"
            : "本文のキーワードを検索できます"}
        </span>
        <div>
          <button
            aria-label="前の一致箇所"
            disabled={!matches.length}
            onClick={() =>
              setActive(
                (value) => (value - 1 + matches.length) % matches.length,
              )
            }
          >
            <ChevronUp size={14} />
          </button>
          <button
            aria-label="次の一致箇所"
            disabled={!matches.length}
            onClick={() => setActive((value) => (value + 1) % matches.length)}
          >
            <ChevronDown size={14} />
          </button>
        </div>
      </div>
      <div
        className="file-content-scroll"
        ref={container}
        tabIndex={0}
        aria-label="資料の本文"
      >
        {loading && <p role="status">本文を読み込み中…</p>}
        {error && (
          <div>
            <p role="alert">{error}</p>
            <button onClick={() => setAttempt((value) => value + 1)}>
              本文を再読み込み
            </button>
          </div>
        )}
        {!loading && !error && !pages.length && (
          <p>表示できる本文はありません。</p>
        )}
        {pages.map((page) => {
          const segments: React.ReactNode[] = [];
          let offset = 0;
          matches.forEach((match, index) => {
            if (match.page !== page.page) return;
            segments.push(page.text.slice(offset, match.start));
            segments.push(
              <mark
                key={index}
                className={index === active ? "active" : ""}
                ref={(node) => {
                  if (node) marks.current.set(index, node);
                  else marks.current.delete(index);
                }}
              >
                {page.text.slice(match.start, match.end)}
              </mark>,
            );
            offset = match.end;
          });
          segments.push(page.text.slice(offset));
          return (
            <section className="file-content-page" key={page.page}>
              <div className="file-content-page-number">
                {paginated ? `${page.page}ページ` : "本文"}
              </div>
              <div>{segments}</div>
            </section>
          );
        })}
      </div>
    </>
  );
}
