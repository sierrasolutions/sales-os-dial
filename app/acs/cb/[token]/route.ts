import { NextResponse } from "next/server";
import {
  checkPathToken,
  eventGridValidationResponse,
} from "@/lib/auth";
import { handleAcsEvents } from "@/lib/teams-acs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * ACS CreateCall callback with path-segment secret (not query string).
 * Set ACS_CALLBACK_URI / PUBLIC_BASE_URL so CreateCall targets:
 *   https://<host>/acs/cb/<ACS_CALLBACK_SECRET>
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ token: string }> },
) {
  const { token } = await ctx.params;

  let payload: unknown = null;
  try {
    const text = await req.text();
    payload = text ? JSON.parse(text) : null;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json", provider: "teams_acs" },
      { status: 400 },
    );
  }

  const eg = eventGridValidationResponse(payload);
  if (eg) {
    return NextResponse.json(eg, { status: 200 });
  }

  const auth = checkPathToken(token);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.reason },
      { status: 401 },
    );
  }

  const body = await handleAcsEvents(payload, { execute: true });
  return NextResponse.json(body, { status: 200 });
}
