import { withActor } from "../../../lib/server/auth";
import { responseError } from "../../../lib/server/security";
export const runtime = "nodejs";
export async function GET() {
  try {
    const workspace = await withActor(({ call }) => call("workspace"));
    return Response.json(
      { ...workspace, aiEnabled: process.env.UPMO_AI_ENABLED === "1" },
      {
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (e) {
    return responseError(e);
  }
}
