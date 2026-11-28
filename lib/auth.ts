import { timingSafeEqual } from "crypto";
import { callbackSecret } from "./env";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function providedHeaderSecret(req: Request): string {
  const header =
    req.headers.get("x-acs-callback-secret") ??
    req.headers.get("x-callback-secret") ??
    "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ")
    ? auth.slice(7).trim()
    : "";
  return header || bearer;
}

/**
 * Require ACS_CALLBACK_SECRET via header only (never query string).
 * Accepts X-ACS-Callback-Secret, X-Callback-Secret, or Authorization: Bearer.
 * Rejects when the secret is unset or the header does not match.
 */
export function checkCallbackSecret(req: Request): {
  required: boolean;
  ok: boolean;
  reason?: string;
} {
  const expected = callbackSecret();
  if (!expected) {
    return {
      required: true,
      ok: false,
      reason: "acs_callback_secret_required",
    };
  }

  const provided = providedHeaderSecret(req);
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

/** Path-segment token for ACS CreateCall callbacks (no query string). */
export function checkPathToken(token: string | undefined): {
  required: boolean;
  ok: boolean;
  reason?: string;
} {
  const expected = callbackSecret();
  if (!expected) {
    return {
      required: true,
      ok: false,
      reason: "acs_callback_secret_required",
    };
  }
  const provided = (token ?? "").trim();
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

/** place_call always requires the callback secret (dry and live). */
export function requireToolSecret(req: Request) {
  return checkCallbackSecret(req);
}

/** Event Grid subscription validation handshake (no paid API side effects). */
export function eventGridValidationResponse(
  payload: unknown,
): { validationResponse: string } | null {
  const items = Array.isArray(payload) ? payload : payload ? [payload] : [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const ev = item as Record<string, unknown>;
    const type = String(ev.eventType ?? ev.type ?? "");
    if (
      type === "Microsoft.EventGrid.SubscriptionValidationEvent" ||
      type.endsWith("SubscriptionValidationEvent")
    ) {
      const data = ev.data;
      if (data && typeof data === "object" && !Array.isArray(data)) {
        const code = (data as Record<string, unknown>).validationCode;
        if (typeof code === "string" && code.trim()) {
          return { validationResponse: code.trim() };
        }
      }
    }
  }
  return null;
}
