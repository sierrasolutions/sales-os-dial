import { NextResponse } from "next/server";
import { requireToolSecret } from "@/lib/auth";
import { isAcsLive } from "@/lib/env";
import { placeCall } from "@/lib/teams-acs";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Gated place_call for orchestrator / Grokbot.
 * Live CreateCall requires ACS_LIVE + CONFIRM_LIVE_DIAL + ACS_CALLBACK_SECRET
 * + allowlisted To. Dry by default (fake ACSdry… ids).
 */
export async function POST(req: Request) {
  const live = isAcsLive();
  const auth = requireToolSecret(req, { live });
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.reason, dry_run: !live },
      { status: 401 },
    );
  }

  let body: {
    to?: string;
    lead_id?: string;
    session_id?: string;
    callback_uri?: string;
  } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { ok: false, error: "invalid_json", dry_run: !live },
      { status: 400 },
    );
  }

  const result = await placeCall(body.to ?? "", {
    lead_id: body.lead_id,
    session_id: body.session_id,
    callback_uri: body.callback_uri,
  });

  const status = result.ok ? 200 : result.error === "missing_to" ? 400 : 422;
  return NextResponse.json(result, { status });
}
