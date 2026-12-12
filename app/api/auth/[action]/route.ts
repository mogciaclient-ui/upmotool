import {nativeLogin,upmoCallback} from "../../../../lib/server/native-auth";
import { NextResponse } from "next/server";
import {
  startLogin,
  logout,
  withActor,
} from "../../../../lib/server/auth";
import { sameOrigin, responseError } from "../../../../lib/server/security";
export const runtime = "nodejs";
export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    sameOrigin(request);
    const { action } = await params;
    if (action === "native")return await nativeLogin(request);
    if (action === "login")
      return NextResponse.json(
        { url: await startLogin() },
        { headers: { "Cache-Control": "no-store" } },
      );
    if (action === "logout") {
      await logout();
      return NextResponse.json({ ok: true });
    }
    return new Response(null, { status: 404 });
  } catch (e) {
    return responseError(e);
  }
}
export async function GET(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    const { action } = await params;
    if (action === "callback")
      return await upmoCallback(request);
    if (action === "me")
      return NextResponse.json(await withActor(async ({ actor }) => actor), {
        headers: { "Cache-Control": "no-store" },
      });
    return new Response(null, { status: 404 });
  } catch (e) {
    return responseError(e);
  }
}
