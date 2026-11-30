/**
 * In-memory call_id → lead/session registry for ACS CreateCall → events → hangup.
 * Process-local only (App Builder / single instance). Not CRM SoR.
 */

export type CallSession = {
  call_id: string;
  session_id?: string | null;
  lead_id?: string | null;
  lead_name?: string | null;
  lead_phone?: string | null;
  to_number?: string | null;
  connected: boolean;
  disposition?: string | null;
  created_at: number;
  updated_at: number;
};

const byCall = new Map<string, CallSession>();

export function clearCallSessions(): void {
  byCall.clear();
}

export function registerCallSession(
  callId: string,
  fields: {
    session_id?: string | null;
    lead_id?: string | null;
    lead_name?: string | null;
    lead_phone?: string | null;
    to_number?: string | null;
  },
): CallSession {
  const cid = (callId || "").trim();
  if (!cid) throw new Error("call_id required");
  const now = Date.now();
  const existing = byCall.get(cid);
  const next: CallSession = {
    call_id: cid,
    session_id: fields.session_id ?? existing?.session_id ?? null,
    lead_id: fields.lead_id ?? existing?.lead_id ?? null,
    lead_name: fields.lead_name ?? existing?.lead_name ?? null,
    lead_phone:
      fields.lead_phone ??
      fields.to_number ??
      existing?.lead_phone ??
      null,
    to_number:
      fields.to_number ??
      fields.lead_phone ??
      existing?.to_number ??
      null,
    connected: existing?.connected ?? false,
    disposition: existing?.disposition ?? null,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };
  byCall.set(cid, next);
  return { ...next };
}

export function getCallSession(callId: string | null | undefined): CallSession | null {
  const cid = (callId || "").trim();
  if (!cid) return null;
  const s = byCall.get(cid);
  return s ? { ...s } : null;
}

export function markCallConnected(callId: string): CallSession | null {
  const s = byCall.get((callId || "").trim());
  if (!s) return null;
  s.connected = true;
  s.disposition = "connected";
  s.updated_at = Date.now();
  return { ...s };
}

export function markCallNoConnect(
  callId: string,
  disposition = "no_answer",
): CallSession | null {
  const s = byCall.get((callId || "").trim());
  if (!s) return null;
  s.connected = false;
  s.disposition = disposition;
  s.updated_at = Date.now();
  return { ...s };
}

export function sessionPublicFields(
  callId: string | null | undefined,
): Record<string, string | boolean | null> | null {
  const s = getCallSession(callId);
  if (!s) return null;
  return {
    session_id: s.session_id ?? null,
    lead_id: s.lead_id ?? null,
    lead_name: s.lead_name ?? null,
    lead_phone: s.lead_phone ?? s.to_number ?? null,
    to_number: s.to_number ?? s.lead_phone ?? null,
    connected: s.connected,
    disposition: s.disposition ?? null,
  };
}
