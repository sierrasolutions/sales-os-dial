import { NextResponse } from "next/server";
import { requireToolSecret } from "@/lib/auth";
import { isAcsLive } from "@/lib/env";
import { placeCall } from "@/lib/teams-acs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Gated place_call for orchestrator / Grokbot.
 * Always requires ACS_CALLBACK_SECRET (header / Bearer).
 * Live CreateCall also needs ACS_LIVE + CONFIRM_LIVE_DIAL + allowlisted To.
 * Dry by default (fake ACSdry… ids; registers lead id/name/phone for events).
 */
export async function POST(req: Request) {
  const live = isAcsLive();
  const auth = requireToolSecret(req);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.reason, dry_run: !live },
      { status: 401 },
    );
  }

  let body: {
    to?: string;
    lead_id?: string;
    lead_name?: string;
    lead_phone?: string;
    company?: string;
    session_id?: string;
    send_pre_dial?: boolean;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json", dry_run: !live },
      { status: 400 },
    );
  }

  // Client callback_uri intentionally ignored (no open redirect).
  const result = await placeCall(body.to ?? "", {
    lead_id: body.lead_id,
    lead_name: body.lead_name,
    lead_phone: body.lead_phone,
    company: body.company,
    session_id: body.session_id,
    send_pre_dial: body.send_pre_dial,
  });

  const status = result.ok ? 200 : result.error === "missing_to" ? 400 : 422;
  return NextResponse.json(result, { status });
}
