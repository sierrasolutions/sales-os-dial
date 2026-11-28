import { NextResponse } from "next/server";
import { checkCallbackSecret } from "@/lib/auth";
import { handleAcsEvents } from "@/lib/teams-acs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * ACS Call Automation CloudEvents callback.
 * Must return 200 quickly. Azure POSTs with no Cursor sign-in — app must be public.
 * Optional ACS_CALLBACK_SECRET via header / bearer / ?token=.
 */
export async function POST(req: Request) {
  const auth = checkCallbackSecret(req);
  if (auth.required && !auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.reason },
      { status: 401 },
    );
  }

  let payload: unknown = null;
  try {
    const text = await req.text();
    payload = text ? JSON.parse(text) : null;
  } catch {
    // Still 200 with ignore so ACS does not retry-storm on bad JSON noise
    return NextResponse.json({
      ok: true,
      action: "ignore",
      error: "invalid_json",
      provider: "teams_acs",
      dry_run: true,
    });
  }

  // Respond path: process async work inline but keep handler thin.
  // execute=true enables bridge when ACS_LIVE (still dry-safe when unset).
  const body = await handleAcsEvents(payload, { execute: true });
  return NextResponse.json(body, { status: 200 });
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    route: "/acs/events",
    method: "POST",
    note: "ACS CloudEvents webhook — POST only",
  });
}
