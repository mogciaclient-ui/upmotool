import type { ActorContext } from "./auth";
import { AppError } from "./config";
import { text, uuid } from "./security";
import {
  aiSettings,
  generateAnswer,
  generationRequest,
  type Source,
} from "./ai";
import { rankDocuments } from "../search";
function version(value: unknown) {
  if (!Number.isInteger(value) || Number(value) < 1)
    throw new AppError(400, "version_required", "版番号が必要です");
  return value;
}
export async function executeAction(
  input: Record<string, unknown>,
  { call, actor }: ActorContext,
  revalidate: <T>(work: (context: ActorContext) => Promise<T>) => Promise<T>,
) {
  const action = text(input.action, 40);
  switch (action) {
    case "folder.create":
      return call(action, {
        name: text(input.name, 120),
        kind: text(input.kind, 20),
        parentId: input.parentId ? uuid(input.parentId) : null,
      });
    case "page.read":
      return call(action, { id: uuid(input.id) });
    case "page.save":
      return call(action, {
        id: input.id ? uuid(input.id) : null,
        version: input.id ? version(input.version) : null,
        folderId: input.id ? null : uuid(input.folderId),
        title: text(input.title, 200),
        body: text(input.body, 100000),
      });
    case "page.restore":
      return call(action, {
        id: uuid(input.id),
        version: version(input.version),
        expectedVersion: version(input.expectedVersion),
      });
    case "question.feedback":
      if (input.helpful !== false)
        throw new AppError(400, "invalid_feedback", "評価が正しくありません");
      return call(action, { id: uuid(input.id), helpful: false });
    case "question.ask": {
      const question = text(input.question, 2000);
      const folderId = input.folderId ? uuid(input.folderId) : null;
      const config = aiSettings();
      const ids = Array.isArray(input.previousIds)
        ? input.previousIds.slice(-2).map(uuid)
        : [];
      const previous =
        config && ids.length
          ? await call<{ id: string; question: string }[]>("question.context", {
              ids,
              folderId,
            })
          : [];
      const chunks = await call<Source[]>("question.sources", { folderId });
      const sources = rankDocuments(
        chunks,
        [...previous.map((q) => q.question), question].join("\n"),
        "owner",
        "すべてのフォルダ",
      );
      if (config && sources.length) {
        generationRequest(
          question,
          sources,
          previous.map((q) => q.question),
        );
        const reserved = await call<{ id: string }>("question.ai.reserve", {
          question,
          sourceIds: sources.map((s) => s.id),
          verificationKey: config.verificationKey ?? null,
        });
        const generated = await generateAnswer(
          question,
          sources,
          previous.map((q) => q.question),
        );
        // Recheck provider status after generation; DB revalidates source access and versions atomically.
        return revalidate(({ call: save }) =>
          save("question.ai.save", {
            requestId: reserved.id,
            ...generated,
          }),
        );
      }
      // Send IDs only. DB revalidates current source access and constructs the saved answer atomically.
      return call("question.save", {
        question,
        sourceIds: sources.map((s) => s.id),
      });
    }
    case "member.role":
      if (actor.role !== "owner")
        throw new AppError(403, "owner_required", "社長権限が必要です");
      return call(action, {
        id: uuid(input.id),
        role: text(input.role, 10),
      });
    default:
      throw new AppError(
        400,
        "unsupported_action",
        "この操作はまだ接続されていません",
      );
  }
}
