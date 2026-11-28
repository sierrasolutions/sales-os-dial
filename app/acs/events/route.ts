import { NextResponse } from "next/server";
import {
  checkCallbackSecret,
  eventGridValidationResponse,
} from "@/lib/auth";
import { handleAcsEvents } from "@/lib/teams-acs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * ACS Call Automation CloudEvents callback (header-authenticated).
 * Azure POSTs with no Cursor sign-in — app must be public.
 * Requires ACS_CALLBACK_SECRET via X-ACS-Callback-Secret or Bearer
 * (never query string). Event Grid subscription validation is allowed
 * as an alternate handshake with no paid side effects.
 *
 * For ACS CreateCall (no custom headers), use POST /acs/cb/[token] instead.
 */
async function parseBody(req: Request): Promise<unknown> {
  const text = await req.text();
  if (!text) return null;
  return JSON.parse(text);
}

export async function POST(req: Request) {
  let payload: unknown = null;
  try {
    payload = await parseBody(req);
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

  const auth = checkCallbackSecret(req);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.reason },
      { status: 401 },
    );
  }

  const body = await handleAcsEvents(payload, { execute: true });
  return NextResponse.json(body, { status: 200 });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    route: "/acs/events",
    method: "POST",
    auth: "X-ACS-Callback-Secret or Authorization Bearer required",
    note: "ACS CloudEvents webhook — POST only; no query-string secrets",
  });
}
