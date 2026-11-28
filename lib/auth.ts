import { timingSafeEqual } from "crypto";
import { callbackSecret } from "./env";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

/**
 * Optional shared-secret gate for ACS / tools routes.
 * Accepts Authorization: Bearer <secret>, X-ACS-Callback-Secret, or ?token=.
 * When ACS_CALLBACK_SECRET is unset, returns { required: false, ok: true }.
 */
export function checkCallbackSecret(req: Request): {
  required: boolean;
  ok: boolean;
  reason?: string;
} {
  const expected = callbackSecret();
  if (!expected) {
    return { required: false, ok: true };
  }

  const header =
    req.headers.get("x-acs-callback-secret") ??
    req.headers.get("x-callback-secret") ??
    "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : "";
  const url = new URL(req.url);
  const token = url.searchParams.get("token") ?? "";

  const provided = header || bearer || token;
  if (!provided) {
    return {
      required: true,
      ok: false,
      reason: "missing_callback_secret",
    };
  }
  if (!safeEqual(provided, expected)) {
    return {
      required: true,
      ok: false,
      reason: "invalid_callback_secret",
    };
  }
  return { required: true, ok: true };
}

/** place_call always requires secret when configured; refuses live without it. */
export function requireToolSecret(req: Request, { live }: { live: boolean }) {
  const check = checkCallbackSecret(req);
  if (check.required && !check.ok) {
    return check;
  }
  if (live && !check.required) {
    return {
      required: true,
      ok: false,
      reason: "acs_callback_secret_required_for_live",
    };
  }
  return check;
}
