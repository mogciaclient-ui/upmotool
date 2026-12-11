import { withActor } from "../../../lib/server/auth";
import { responseError } from "../../../lib/server/security";
export const runtime = "nodejs";
export async function GET() {
  try {
    return Response.json(await withActor(({ call }) => call("workspace")), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return responseError(e);
  }
}
