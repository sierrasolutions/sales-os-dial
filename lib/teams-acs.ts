/**
 * Teams ACS Call Automation — port of store adapters/teams_acs.py.
 * Dry by default. Live CreateCall/AddParticipant only when
 * ACS_LIVE + CONFIRM_LIVE_DIAL + allowlist + server callback URI.
 * Twilio is out of scope.
 */

import { randomUUID } from "crypto";
import {
  markCallConnected,
  markCallNoConnect,
  registerCallSession,
  sessionPublicFields,
} from "./call-session-store";
import {
  anthonyObjectId,
  anthonyUpn,
  acsImmutableId,
  callbackUri,
  clientId,
  clientSecret,
  confirmLiveDial,
  connectionString,
  isAcsLive,
  liveExecuteAllowed,
  missingLiveEnvNames,
  raObjectId,
  sanitizeCallbackUri,
  spikeAllowlist,
  tenantId,
  workNumber,
} from "./env";
import { sendPreDialContext, type PreDialResult } from "./pre-dial";

export type PlaceCallResult = {
  ok: boolean;
  dry_run: boolean;
  call_id?: string | null;
  call_sid?: string | null;
  to?: string | null;
  /** Live responses may include staff identifiers; dry responses omit PII. */
  from_number?: string | null;
  anthony_upn?: string | null;
  ra_object_id?: string | null;
  provider: string;
  placement_mode: string;
  error?: string | null;
  detail: Record<string, unknown>;
  /** Fono / Teams pre-dial context (dry by default; TEAMS_BOT_LIVE gated). */
  pre_dial?: PreDialResult | null;
  session?: Record<string, string | boolean | null> | null;
};

export function fakeCallId(): string {
  return `ACSdry${randomUUID().replace(/-/g, "").slice(0, 26)}`;
}

function eventTypeOf(event: Record<string, unknown>): string {
  for (const key of ["type", "eventType", "kind", "name"] as const) {
    const val = event[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  const data = event.data;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const d = data as Record<string, unknown>;
    for (const key of ["type", "eventType", "kind"] as const) {
      const val = d[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  return "";
}

function callIdOf(event: Record<string, unknown>): string | null {
  for (const key of ["callConnectionId", "call_id", "callId"] as const) {
    const val = event[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }
  const data = event.data;
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const d = data as Record<string, unknown>;
    for (const key of ["callConnectionId", "call_id", "callId"] as const) {
      const val = d[key];
      if (typeof val === "string" && val.trim()) return val.trim();
    }
  }
  return null;
}

function actionForEventType(eventType: string): string {
  const et = (eventType || "").toLowerCase();
  if (et.endsWith("calldisconnected") || et.includes("calldisconnected")) {
    return "hangup_next";
  }
  if (et.endsWith("callconnected") || et.endsWith(".callconnected")) {
    return "bridge_anthony";
  }
  if (
    et.includes("createcallfailed") ||
    (et.includes("failed") && et.includes("call") && !et.includes("participant"))
  ) {
    return "disposition_fail_next";
  }
  if (et.includes("participantsupdated")) {
    return "log_participants";
  }
  return "ignore";
}

export function normalizeAcsEvents(payload: unknown): Record<string, unknown>[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) {
    return payload.flatMap((item) => normalizeAcsEvents(item));
  }
  if (typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  if (Array.isArray(obj.events)) {
    return normalizeAcsEvents(obj.events);
  }
  return [obj];
}

async function resolveAnthonyObjectId(upn: string): Promise<string> {
  const oid = anthonyObjectId();
  if (oid) return oid;
  const tenant = tenantId();
  const cid = clientId();
  const secret = clientSecret();
  if (!(tenant && cid && secret && upn)) {
    throw new Error(
      "missing ANTHONY_TEAMS_OBJECT_ID or AZURE_CLIENT_SECRET for Graph resolve",
    );
  }
  const tokenRes = await fetch(
    `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: cid,
        client_secret: secret,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }),
    },
  );
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  const token = tokenJson.access_token;
  if (!token) throw new Error("graph_token_failed");
  const userRes = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(upn)}?$select=id,userPrincipalName`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  const userJson = (await userRes.json()) as { id?: string };
  const resolved = (userJson.id ?? "").trim();
  if (!resolved) throw new Error("anthony_object_id_not_found");
  return resolved;
}

export async function bridgeAnthony(
  callId: string,
  opts?: { anthony_upn?: string },
): Promise<Record<string, unknown>> {
  const upn = (opts?.anthony_upn || anthonyUpn()).trim();

  // Refuse paid AddParticipant unless both live gates are on.
  if (!liveExecuteAllowed()) {
    return {
      ok: true,
      dry_run: true,
      action: "bridge_anthony",
      call_id: callId,
      provider: "teams_acs",
      detail: {
        note: "dry — no AddParticipant HTTP",
        acs_live: isAcsLive(),
        confirm_live_dial: confirmLiveDial(),
      },
    };
  }

  if (!upn) {
    return {
      ok: false,
      dry_run: false,
      action: "bridge_anthony",
      call_id: callId,
      error: "missing_env",
      detail: { missing: ["ANTHONY_TEAMS_UPN"] },
    };
  }
  const conn = connectionString();
  if (!conn) {
    return {
      ok: false,
      dry_run: false,
      action: "bridge_anthony",
      call_id: callId,
      error: "missing_env",
      detail: { missing: ["ACS_CONNECTION_STRING"] },
    };
  }
  try {
    const { CallAutomationClient } = await import(
      "@azure/communication-call-automation"
    );
    const oid = await resolveAnthonyObjectId(upn);
    const client = new CallAutomationClient(conn);
    const callConn = client.getCallConnection(callId);
    const target = {
      userId: oid,
      tenantId: tenantId(),
      resourceId: acsImmutableId(),
    };
    const result = await callConn.addParticipant({ targetParticipant: target });
    return {
      ok: true,
      dry_run: false,
      action: "bridge_anthony",
      call_id: callId,
      provider: "teams_acs",
      detail: {
        invitation_id: result.invitationId ?? null,
        operation_context: result.operationContext ?? null,
        bridged: true,
      },
    };
  } catch (exc) {
    const err = exc as Error;
    return {
      ok: false,
      dry_run: false,
      action: "bridge_anthony",
      call_id: callId,
      error: "bridge_failed",
      detail: {
        message: String(err.message ?? err).slice(0, 500),
        exc_type: err.name ?? "Error",
      },
    };
  }
}

export async function handleAcsEvents(
  payload: unknown,
  opts?: { execute?: boolean },
): Promise<Record<string, unknown>> {
  const execute = Boolean(opts?.execute);
  let events = normalizeAcsEvents(payload);
  if (!events.length) events = [{}];

  const live = liveExecuteAllowed();
  const actions: Record<string, unknown>[] = [];
  let primary: Record<string, unknown> | null = null;

  for (const event of events) {
    const eventType = eventTypeOf(event);
    const callId = callIdOf(event);
    const action = actionForEventType(eventType);
    const entry: Record<string, unknown> = {
      action,
      event_type: eventType || null,
      call_id: callId,
    };
    const session = sessionPublicFields(callId);
    if (session) entry.session = session;

    if (action === "bridge_anthony" && callId) {
      markCallConnected(callId);
      entry.session = sessionPublicFields(callId);
      const s = entry.session as Record<string, string | boolean | null> | null;
      // Dry CRM disposition stub — lead identity from session registry.
      entry.crm_disposition = {
        ok: true,
        dry_run: true,
        disposition: "connected",
        connected: true,
        lead_id: s?.lead_id ?? null,
        lead_name: s?.lead_name ?? null,
        lead_phone: s?.lead_phone ?? s?.to_number ?? null,
        session_id: s?.session_id ?? null,
        note: "dry stub — host session_disposition / DATAVERSE_LIVE for CRM write",
      };
    } else if (action === "disposition_fail_next" && callId) {
      markCallNoConnect(callId, "failed");
      entry.session = sessionPublicFields(callId);
      const s = entry.session as Record<string, string | boolean | null> | null;
      entry.crm_disposition = {
        ok: true,
        dry_run: true,
        disposition: "failed",
        connected: false,
        lead_id: s?.lead_id ?? null,
        lead_name: s?.lead_name ?? null,
        lead_phone: s?.lead_phone ?? s?.to_number ?? null,
        session_id: s?.session_id ?? null,
        note: "dry stub — CRM note anyway on no-connect (lead identity attached)",
      };
    } else if (action === "hangup_next" && callId) {
      const prior = sessionPublicFields(callId);
      if (prior && !prior.connected) {
        markCallNoConnect(callId, "no_answer");
        const s = sessionPublicFields(callId);
        entry.crm_disposition = {
          ok: true,
          dry_run: true,
          disposition: "no_answer",
          connected: false,
          lead_id: s?.lead_id ?? prior.lead_id ?? null,
          lead_name: s?.lead_name ?? prior.lead_name ?? null,
          lead_phone: s?.lead_phone ?? prior.lead_phone ?? prior.to_number ?? null,
          session_id: s?.session_id ?? prior.session_id ?? null,
          note: "dry stub — hangup without connect; CRM note with lead identity",
        };
      }
      entry.session = sessionPublicFields(callId);
    }

    // Paid bridge only when ACS_LIVE + CONFIRM_LIVE_DIAL and execute requested.
    if (execute && live && action === "bridge_anthony" && callId) {
      entry.bridge_result = await bridgeAnthony(callId);
    }
    actions.push(entry);
    if (
      primary == null ||
      (primary.action === "ignore" && action !== "ignore")
    ) {
      primary = entry;
    }
  }

  const body: Record<string, unknown> = {
    ok: true,
    action: primary!.action,
    event_type: primary!.event_type,
    call_id: primary!.call_id,
    events: actions,
    provider: "teams_acs",
    dry_run: !live,
    hint:
      "CallConnected→bridge_anthony + dry CRM connected; CallDisconnected→hangup_next; CreateCallFailed→disposition_fail_next + dry CRM no-connect",
  };
  if ("bridge_result" in (primary ?? {})) {
    body.bridge_result = primary!.bridge_result;
  }
  if ("session" in (primary ?? {})) {
    body.session = primary!.session;
  }
  if ("crm_disposition" in (primary ?? {})) {
    body.crm_disposition = primary!.crm_disposition;
  }
  return body;
}

export async function placeCall(
  to: string,
  opts?: {
    lead_id?: string;
    lead_name?: string;
    lead_phone?: string;
    company?: string;
    session_id?: string;
    /** Default true — Fono/Teams pre-dial context before CreateCall. */
    send_pre_dial?: boolean;
    /** Ignored for live — server callback URI only (no open redirect). */
    callback_uri?: string;
  },
): Promise<PlaceCallResult> {
  const toE164 = (to || "").trim();
  const live = isAcsLive();
  const phone = opts?.lead_phone || toE164 || null;
  const baseDetail = {
    lead_id: opts?.lead_id ?? null,
    lead_name: opts?.lead_name ?? null,
    lead_phone: phone,
    session_id: opts?.session_id ?? null,
  };
  const wantPreDial = opts?.send_pre_dial !== false;

  async function maybePreDial(callId?: string | null): Promise<PreDialResult | null> {
    if (!wantPreDial) return null;
    return sendPreDialContext({
      lead_id: opts?.lead_id,
      lead_name: opts?.lead_name,
      lead_phone: phone,
      company: opts?.company,
      session_id: opts?.session_id,
      call_id: callId ?? null,
    });
  }

  if (!toE164) {
    return {
      ok: false,
      dry_run: !live,
      error: "missing_to",
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      detail: baseDetail,
    };
  }

  // Dry path — no staff PII in responses; pre-dial dry stub + session registry.
  if (!live) {
    const cid = fakeCallId();
    const preDial = await maybePreDial(cid);
    registerCallSession(cid, {
      lead_id: opts?.lead_id,
      lead_name: opts?.lead_name,
      lead_phone: opts?.lead_phone || toE164,
      session_id: opts?.session_id,
      to_number: toE164,
    });
    return {
      ok: true,
      dry_run: true,
      call_id: cid,
      call_sid: cid,
      to: toE164,
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      pre_dial: preDial,
      session: sessionPublicFields(cid),
      detail: {
        ...baseDetail,
        note:
          "dry — no ACS/Graph HTTP; fake call id only; staff identifiers omitted; session registered for events",
        would_bridge: "AddParticipant after CallConnected when live gates on",
        callback_uri_configured: Boolean(callbackUri()),
        session: sessionPublicFields(cid),
        pre_dial_stub_id: preDial?.stub_id ?? null,
      },
    };
  }

  if (!confirmLiveDial()) {
    return {
      ok: false,
      dry_run: false,
      to: toE164,
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      error: "confirm_live_dial_required",
      detail: {
        message:
          "ACS_LIVE is on but CONFIRM_LIVE_DIAL is not set — refusing CreateCall",
        ...baseDetail,
      },
    };
  }

  const missing = missingLiveEnvNames();
  if (missing.length) {
    return {
      ok: false,
      dry_run: false,
      to: toE164,
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      error: "missing_env",
      detail: {
        message: "ACS live place refused — set required env names",
        missing,
        ...baseDetail,
      },
    };
  }

  const allowed = spikeAllowlist();
  if (!allowed.has(toE164)) {
    return {
      ok: false,
      dry_run: false,
      to: toE164,
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      error: "not_allowlisted",
      detail: {
        message: "live CreateCall refused — To not in SPIKE_ALLOWLIST",
        allowlist_count: allowed.size,
        ...baseDetail,
      },
    };
  }

  // Server-controlled callback only — ignore client-supplied callback_uri (open redirect).
  const cb = sanitizeCallbackUri(callbackUri());
  if (!cb) {
    return {
      ok: false,
      dry_run: false,
      to: toE164,
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      error: "invalid_callback_uri",
      detail: {
        message:
          "ACS_CALLBACK_URI / PUBLIC_BASE_URL must be https under /acs/ on the configured host",
        ...baseDetail,
      },
    };
  }

  try {
    const { CallAutomationClient } = await import(
      "@azure/communication-call-automation"
    );
    const client = new CallAutomationClient(connectionString());
    const targetParticipant = { phoneNumber: toE164 };
    const sourceCallIdNumber = { phoneNumber: workNumber() };
    const props = await client.createCall(
      {
        targetParticipant,
        sourceCallIdNumber,
      },
      cb,
      {
        sourceCallIdNumber,
        teamsAppSource: { teamsAppId: raObjectId() },
        operationContext: opts?.session_id || opts?.lead_id || "sales-os-spike",
      },
    );
    const cid = props.callConnectionProperties?.callConnectionId ?? "";
    const preDial = await maybePreDial(cid || null);
    if (cid) {
      registerCallSession(cid, {
        lead_id: opts?.lead_id,
        lead_name: opts?.lead_name,
        lead_phone: opts?.lead_phone || toE164,
        session_id: opts?.session_id,
        to_number: toE164,
      });
    }
    return {
      ok: true,
      dry_run: false,
      call_id: cid,
      call_sid: cid,
      to: toE164,
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      pre_dial: preDial,
      session: cid ? sessionPublicFields(cid) : null,
      detail: {
        ...baseDetail,
        callback_host: new URL(cb).host,
        sdk: "@azure/communication-call-automation",
        note: "live CreateCall accepted — wait for /acs/events",
        session: cid ? sessionPublicFields(cid) : null,
        pre_dial_stub_id: preDial?.stub_id ?? null,
      },
    };
  } catch (exc) {
    const err = exc as Error;
    return {
      ok: false,
      dry_run: false,
      to: toE164,
      provider: "teams_acs",
      placement_mode: "hardwired_server",
      error: "create_call_failed",
      detail: {
        message: String(err.message ?? err).slice(0, 500),
        exc_type: err.name ?? "Error",
        ...baseDetail,
      },
    };
  }
}
