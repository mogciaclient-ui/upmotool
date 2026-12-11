import { withActor } from "../../../lib/server/auth";
import { AppError } from "../../../lib/server/config";
import {
  boundedJson,
  text,
  uuid,
  sameOrigin,
  responseError,
} from "../../../lib/server/security";
import { rankDocuments } from "../../../lib/search";
export const runtime = "nodejs";
function version(value: unknown) {
  if (!Number.isInteger(value) || Number(value) < 1)
    throw new AppError(400, "version_required", "版番号が必要です");
  return value;
}
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const input = await boundedJson(request);
    const action = text(input.action, 40);
    const result = await withActor(async ({ call, actor }) => {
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
        case "question.ask": {
          const question = text(input.question, 2000);
          const folderId = input.folderId ? uuid(input.folderId) : null;
          const chunks = await call<
            { id: string; body: string; folder: string }[]
          >("question.sources", { folderId });
          const sources = rankDocuments(
            chunks,
            question,
            "owner",
            "すべてのフォルダ",
          );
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
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return responseError(e);
  }
}
