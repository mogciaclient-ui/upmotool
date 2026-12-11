import { withActor } from "../../../lib/server/auth";
import { executeAction } from "../../../lib/server/actions";
import {
  boundedJson,
  sameOrigin,
  responseError,
} from "../../../lib/server/security";
export const runtime = "nodejs";
export const maxDuration = 60;
export async function POST(request: Request) {
  try {
    sameOrigin(request);
    const input = await boundedJson(request);
    const result = await withActor((context) =>
      executeAction(input, context, withActor),
    );
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return responseError(e);
  }
}
