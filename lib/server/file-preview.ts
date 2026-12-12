import "server-only";
import type { ActorContext } from "./auth";
import { AppError } from "./config";
import { parseDocument } from "./uploads";
export async function loadFilePreview(
  id: string,
  { actor, call }: ActorContext,
) {
  const workspace = await call<{
    files: { id: string; folder_id: string }[];
    folders: { id: string; kind: string; owner_id: string | null }[];
  }>("workspace");
  const row = workspace.files.find((file) => file.id === id),
    folder = workspace.folders.find((folder) => folder.id === row?.folder_id);
  if (
    !row ||
    !folder ||
    (actor.role !== "owner" &&
      (folder.kind !== "personal" || folder.owner_id !== actor.id))
  )
    throw new AppError(404, "not_found", "資料が見つかりません");
  const file = await call<{ name: string; content: string }>("file.download", {
    id,
  });
  const parsed = await parseDocument(
    file.name,
    Buffer.from(file.content, "base64"),
  );
  return { name: file.name, pages: parsed.pages };
}
