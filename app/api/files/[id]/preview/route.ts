import { withActor } from "../../../../../lib/server/auth";
import { responseError, uuid } from "../../../../../lib/server/security";
import { loadFilePreview } from "../../../../../lib/server/file-preview";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const id = uuid((await params).id);
    const result = await withActor((context) => loadFilePreview(id, context));
    return Response.json(result, {
      headers: {
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return responseError(error);
  }
}
