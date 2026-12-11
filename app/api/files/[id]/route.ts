import { withActor } from "../../../../lib/server/auth";
import { responseError, uuid } from "../../../../lib/server/security";
export const runtime = "nodejs";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const file = await withActor(({ call }) =>
      call<{ name: string; content: string }>("file.download", {
        id: uuid(id),
      }),
    );
    return new Response(Buffer.from(file.content, "base64"), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return responseError(e);
  }
}
