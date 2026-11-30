/**
 * Fono / Teams pre-dial context — dry by default, live-capable.
 * Informational “now dialing” only (not Call/Skip). No ACS dials.
 *
 * Gates: TEAMS_BOT_LIVE (default off). Optional GRAPH_TEAMS_SEND.
 * Secrets: TEAMS_BOT_APP_ID / MicrosoftAppId + password/token — never logged.
 */

import { randomUUID } from "crypto";

function envTruthy(name: string): boolean {
  const v = (process.env[name] || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

function envFirst(...names: string[]): string {
  for (const name of names) {
    const v = (process.env[name] || "").trim();
    if (v) return v;
  }
  return "";
}

export function isTeamsBotLive(): boolean {
  return envTruthy("TEAMS_BOT_LIVE");
}

export function isGraphTeamsSend(): boolean {
  return envTruthy("GRAPH_TEAMS_SEND") || envTruthy("TEAMS_GRAPH_SEND");
}

export function botAppId(): string {
  return envFirst(
    "TEAMS_BOT_APP_ID",
    "MicrosoftAppId",
    "MICROSOFT_APP_ID",
    "BOT_APP_ID",
  );
}

export function botAppPasswordSet(): boolean {
  return Boolean(
    envFirst(
      "TEAMS_BOT_APP_PASSWORD",
      "MicrosoftAppPassword",
      "MICROSOFT_APP_PASSWORD",
      "BOT_APP_PASSWORD",
      "TEAMS_BOT_TOKEN",
    ),
  );
}

export function botConversationRef(): string {
  return envFirst(
    "TEAMS_BOT_CONVERSATION_REF",
    "TEAMS_PREDIAL_CONVERSATION_ID",
    "TEAMS_ANTHONY_CHAT_ID",
  );
}

export type PreDialFields = {
  lead_id?: string | null;
  lead_name?: string | null;
  lead_phone?: string | null;
  company?: string | null;
  session_id?: string | null;
  call_id?: string | null;
};

export type PreDialResult = {
  ok: boolean;
  dry_run: boolean;
  action: "pre_dial_context";
  channel?: string;
  stub_id?: string;
  fono_message: string;
  teams_card: Record<string, unknown>;
  sent: boolean;
  lead_id?: string | null;
  lead_name?: string | null;
  lead_phone?: string | null;
  error?: string | null;
  detail: Record<string, unknown>;
};

const SIERRA_CHECKLIST = [
  "Register Azure Bot + Teams channel (teams-approval-cards SETUP)",
  "Put bot app id + password/token in Key Vault (never chat)",
  "Set TEAMS_BOT_CONVERSATION_REF (or Anthony chat id) for proactive card",
  "Set TEAMS_BOT_LIVE=true on Ops / App Builder host",
  "Optional: GRAPH_TEAMS_SEND + Graph Chat.ReadWrite for Graph path",
  "Set DATAVERSE_LIVE only after SalesPro schema confirm (CRM)",
  "Do NOT set ACS_LIVE for this pre-dial step",
];

export function validateTeamsBotLiveEnv(): {
  ok: boolean;
  error?: string;
  detail: Record<string, unknown>;
} {
  const missing: string[] = [];
  const appId = botAppId();
  const hasSecret = botAppPasswordSet();
  if (!appId) missing.push("TEAMS_BOT_APP_ID|MicrosoftAppId");
  if (!hasSecret) {
    missing.push("TEAMS_BOT_APP_PASSWORD|MicrosoftAppPassword|TEAMS_BOT_TOKEN");
  }
  const detail: Record<string, unknown> = {
    has_app_id: Boolean(appId),
    has_app_password: hasSecret,
    has_conversation_ref: Boolean(botConversationRef()),
    graph_teams_send: isGraphTeamsSend(),
    sierra_checklist: SIERRA_CHECKLIST,
    env_names: [
      "TEAMS_BOT_LIVE",
      "TEAMS_BOT_APP_ID",
      "MicrosoftAppId",
      "TEAMS_BOT_APP_PASSWORD",
      "MicrosoftAppPassword",
      "TEAMS_BOT_TOKEN",
      "TEAMS_BOT_CONVERSATION_REF",
      "GRAPH_TEAMS_SEND",
      "DATAVERSE_LIVE",
    ],
  };
  if (missing.length) {
    return { ok: false, error: "missing_env", detail: { ...detail, missing } };
  }
  return { ok: true, detail };
}

export function buildContextCard(fields: PreDialFields): Record<string, unknown> {
  const name = (fields.lead_name || "Unknown lead").trim() || "Unknown lead";
  const phone = (fields.lead_phone || "—").trim() || "—";
  const facts: { title: string; value: string }[] = [
    { title: "Lead", value: name },
    { title: "Phone", value: phone },
  ];
  if (fields.company) facts.push({ title: "Company", value: String(fields.company) });
  if (fields.lead_id) facts.push({ title: "Lead id", value: String(fields.lead_id) });
  if (fields.session_id) {
    facts.push({ title: "Session", value: String(fields.session_id) });
  }
  if (fields.call_id) facts.push({ title: "Call id", value: String(fields.call_id) });

  return {
    type: "AdaptiveCard",
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    version: "1.5",
    body: [
      {
        type: "TextBlock",
        text: "Sales OS — now dialing",
        weight: "Bolder",
        size: "Medium",
      },
      { type: "TextBlock", text: `${name} · ${phone}`, wrap: true },
      { type: "FactSet", facts },
      {
        type: "TextBlock",
        text: "Informational only — queue continues without Call/Skip.",
        isSubtle: true,
        wrap: true,
        size: "Small",
      },
    ],
  };
}

export function buildFonoMessage(fields: PreDialFields): string {
  const name = (fields.lead_name || "Unknown lead").trim() || "Unknown lead";
  const phone = (fields.lead_phone || "unknown").trim() || "unknown";
  const bits = [`Now dialing ${name} (${phone})`];
  if (fields.company) bits.push(`at ${String(fields.company).trim()}`);
  if (fields.lead_id) bits.push(`lead_id=${fields.lead_id}`);
  if (fields.session_id) bits.push(`session=${fields.session_id}`);
  return bits.length > 1 ? bits.join(" — ") : bits[0];
}

export type PreDialSendFn = (
  payload: Record<string, unknown>,
) => Promise<Record<string, unknown>> | Record<string, unknown>;

/**
 * Dry-safe default. Live when TEAMS_BOT_LIVE set — validates bot token env;
 * injectable sendFn for Ops/tests. Never dials ACS / never logs secrets.
 */
export async function sendPreDialContext(
  fields: PreDialFields,
  opts?: { sendFn?: PreDialSendFn },
): Promise<PreDialResult> {
  const card = buildContextCard(fields);
  const fono = buildFonoMessage(fields);
  const identity = {
    lead_id: fields.lead_id ?? null,
    lead_name: fields.lead_name ?? null,
    lead_phone: fields.lead_phone ?? null,
    company: fields.company ?? null,
    session_id: fields.session_id ?? null,
    call_id: fields.call_id ?? null,
  };

  if (!isTeamsBotLive()) {
    const stubId = `predial-dry-${randomUUID().replace(/-/g, "").slice(0, 12)}`;
    return {
      ok: true,
      dry_run: true,
      action: "pre_dial_context",
      channel: "fono_stub",
      stub_id: stubId,
      fono_message: fono,
      teams_card: card,
      sent: false,
      ...identity,
      detail: {
        note: "dry — no Teams Bot / Graph HTTP; Fono + Teams card body only",
        teams_bot_live: false,
        graph_teams_send: isGraphTeamsSend(),
        ...identity,
      },
    };
  }

  const liveId = `predial-live-${randomUUID().replace(/-/g, "").slice(0, 12)}`;
  const gate = validateTeamsBotLiveEnv();
  if (!gate.ok) {
    return {
      ok: false,
      dry_run: false,
      action: "pre_dial_context",
      channel: "teams_bot",
      error: gate.error || "missing_env",
      stub_id: liveId,
      fono_message: fono,
      teams_card: card,
      sent: false,
      ...identity,
      detail: {
        message:
          "TEAMS_BOT_LIVE set but bot app id/password missing — Key Vault only",
        ...gate.detail,
        ...identity,
      },
    };
  }

  if (opts?.sendFn) {
    try {
      const sendResult = (await opts.sendFn({
        type: "pre_dial_context",
        card,
        fono_message: fono,
        conversation_ref: botConversationRef() || null,
        ...identity,
      })) as Record<string, unknown>;
      return {
        ok: Boolean(sendResult.ok ?? true),
        dry_run: false,
        action: "pre_dial_context",
        channel: (sendResult.channel as string) || "teams_bot",
        stub_id: (sendResult.message_id as string) || liveId,
        fono_message: fono,
        teams_card: card,
        sent: Boolean(sendResult.sent ?? true),
        error: (sendResult.error as string) || null,
        ...identity,
        detail: {
          note: "live send via injected sender",
          send_result: sendResult,
          ...gate.detail,
          ...identity,
        },
      };
    } catch (exc) {
      const err = exc as Error;
      return {
        ok: false,
        dry_run: false,
        action: "pre_dial_context",
        channel: "teams_bot",
        error: "send_failed",
        stub_id: liveId,
        fono_message: fono,
        teams_card: card,
        sent: false,
        ...identity,
        detail: {
          message: String(err.message ?? err).slice(0, 400),
          ...gate.detail,
          ...identity,
        },
      };
    }
  }

  return {
    ok: false,
    dry_run: false,
    action: "pre_dial_context",
    channel: isGraphTeamsSend() ? "graph_teams" : "teams_bot",
    error: "live_not_wired",
    stub_id: liveId,
    fono_message: fono,
    teams_card: card,
    sent: false,
    ...identity,
    detail: {
      message:
        "TEAMS_BOT_LIVE set and bot token env present, but proactive Teams send client not wired — Sierra: finish Azure Bot + wire sender; card + fono ready",
      conversation_ref_set: Boolean(botConversationRef()),
      would_send_card: true,
      setup_ref: "docs/teams-approval-cards.md",
      ...gate.detail,
      ...identity,
    },
  };
}
