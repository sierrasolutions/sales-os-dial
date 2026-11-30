import { NextResponse } from "next/server";
import { requireToolSecret } from "@/lib/auth";
import { sendPreDialContext } from "@/lib/pre-dial";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Standalone Fono/Teams pre-dial context (informational — not Call/Skip).
 * Dry by default. Live gated by TEAMS_BOT_LIVE (+ bot token env).
 * Never dials ACS.
 */
export async function POST(req: Request) {
  const auth = requireToolSecret(req);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.reason, dry_run: true },
      { status: 401 },
    );
  }

  let body: {
    lead_id?: string;
    lead_name?: string;
    lead_phone?: string;
    company?: string;
    session_id?: string;
    call_id?: string;
    to?: string;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json", dry_run: true },
      { status: 400 },
    );
  }

  const result = await sendPreDialContext({
    lead_id: body.lead_id,
    lead_name: body.lead_name,
    lead_phone: body.lead_phone || body.to,
    company: body.company,
    session_id: body.session_id,
    call_id: body.call_id,
  });

  const status = result.ok ? 200 : result.error === "missing_env" ? 422 : 200;
  return NextResponse.json(result, { status });
}
