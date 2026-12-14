import "server-only";
import { AppError } from "./config";
import type { Actor } from "./auth";
type Folder = { id: string; kind: string; owner_id: string | null };
type Item = { id: string; folder_id: string };
type Question = { sources?: Record<string, unknown>[] };
type Workspace = {
  folders: Folder[];
  files: Item[];
  pages: Item[];
  questions?: Question[];
  [key: string]: unknown;
};
type Call = <T = Record<string, unknown>>(
  operation: string,
  payload?: Record<string, unknown>,
) => Promise<T>;
export function personalVisibilityCall(actor: Actor, raw: Call): Call {
  if (actor.role === "owner") return raw;
  let workspace: Promise<Workspace> | undefined;
  const visible = () =>
    (workspace ??= (async () => {
      const data = await raw<Workspace>("workspace");
      const folders = data.folders.filter(
        (folder) => folder.kind === "personal" && folder.owner_id === actor.id,
      );
      const ids = new Set(folders.map((folder) => folder.id));
      const files = data.files.filter((file) => ids.has(file.folder_id)),
        pages = data.pages.filter((page) => ids.has(page.folder_id));
      const result = { ...data, folders, files, pages };
      return {
        ...result,
        questions: data.questions?.filter((question) =>
          allowedQuestion(question, result),
        ),
      };
    })());
  function allowedQuestion(question: Question, data: Workspace) {
    return (
      Array.isArray(question.sources) &&
      question.sources.every((source) => allowedSource(source, data))
    );
  }
  function allowedSource(source: Record<string, unknown>, data: Workspace) {
    const file = source.fileId ?? source.file_id,
      page = source.pageId ?? source.page_id;
    return Boolean(
      (file && data.files.some((item) => item.id === file)) ||
      (page && data.pages.some((item) => item.id === page)),
    );
  }
  function deny() {
    throw new AppError(404, "not_found", "対象が見つかりません");
  }
  return async <T>(
    operation: string,
    payload: Record<string, unknown> = {},
  ) => {
    if (operation === "workspace") return (await visible()) as T;
    if (
      operation === "file.download" ||
      operation === "page.read" ||
      operation === "page.restore"
    ) {
      const data = await visible(),
        items = operation === "file.download" ? data.files : data.pages;
      if (!items.some((item) => item.id === payload.id)) deny();
    }
    if (
      operation === "folder.check" ||
      operation === "page.save" ||
      operation === "file.authorize" ||
      operation === "file.upload"
    ) {
      const data = await visible();
      if (operation === "page.save" && payload.id) {
        // Existing pages keep their stored folder; the action deliberately sends folderId=null.
        const page = data.pages.find((page) => page.id === payload.id);
        if (
          !page ||
          !data.folders.some((folder) => folder.id === page.folder_id)
        )
          deny();
      } else if (!data.folders.some((folder) => folder.id === payload.folderId))
        deny();
    }
    if (operation === "folder.create" && payload.kind !== "personal") deny();
    if (operation === "question.sources") {
      const data = await visible(),
        sources = await raw<Record<string, unknown>[]>(operation, payload);
      return sources.filter((source) => allowedSource(source, data)) as T;
    }
    if (operation === "question.context") {
      const data = await visible(),
        questions = await raw<Question[]>(operation, payload);
      return questions.filter((question) =>
        allowedQuestion(question, data),
      ) as T;
    }
    return raw<T>(operation, payload);
  };
}
