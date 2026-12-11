import { withActor } from "../../../lib/server/auth";
import { AppError } from "../../../lib/server/config";
import { sameOrigin, responseError, uuid } from "../../../lib/server/security";
import { MAX_UPLOAD_BYTES, uploadDocument } from "../../../lib/server/uploads";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    return await withActor(async (context) => {
      if (
        !request.headers.get("content-type")?.startsWith("multipart/form-data")
      )
        throw new AppError(
          415,
          "multipart_required",
          "ファイルを選んでください",
        );
      const reader = request.body?.getReader();
      if (!reader)
        throw new AppError(400, "body_required", "ファイルが必要です");
      let size = 0;
      const buffers: Uint8Array[] = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > MAX_UPLOAD_BYTES + 16384) {
          await reader.cancel();
          throw new AppError(413, "too_large", "1ファイル2MBまでです");
        }
        buffers.push(value);
      }
      const form = await new Response(Buffer.concat(buffers), {
        headers: { "Content-Type": request.headers.get("content-type")! },
      }).formData();
      const file = form.get("file");
      if (!(file instanceof File))
        throw new AppError(400, "file_required", "ファイルを選んでください");
      const parsed = await uploadDocument(
        file,
        uuid(form.get("folderId")),
        context,
      );
      const result = await withActor(({ call }) => call("file.upload", parsed));
      return Response.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    });
  } catch (e) {
    return responseError(e);
  }
}
