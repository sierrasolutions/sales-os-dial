/**
 * Dry smoke: pre-dial → CreateCall session registry → events → hangup lead fields.
 * ACS_LIVE / CONFIRM_LIVE_DIAL / TEAMS_BOT_LIVE / DATAVERSE_LIVE off. No network.
 */
import {
  clearCallSessions,
  getCallSession,
} from "../lib/call-session-store";
import { sendPreDialContext } from "../lib/pre-dial";
import { handleAcsEvents, placeCall } from "../lib/teams-acs";

for (const flag of [
  "ACS_LIVE",
  "CONFIRM_LIVE_DIAL",
  "STT_LIVE",
  "DATAVERSE_LIVE",
  "TEAMS_BOT_LIVE",
  "GRAPH_TEAMS_SEND",
]) {
  delete process.env[flag];
}

async function main(): Promise<void> {
  clearCallSessions();

  const predial = await sendPreDialContext({
    lead_id: "lead-dial-1",
    lead_name: "Dial Smoke",
    lead_phone: "+15555550101",
    company: "Smoke Co",
    session_id: "sess-dial-1",
  });
  if (!predial.ok || !predial.dry_run || predial.sent) {
    throw new Error(`pre_dial dry failed: ${JSON.stringify(predial)}`);
  }
  if (!predial.fono_message.includes("Now dialing Dial Smoke")) {
    throw new Error(`fono message: ${predial.fono_message}`);
  }

  const placed = await placeCall("+15555550101", {
    lead_id: "lead-dial-1",
    lead_name: "Dial Smoke",
    lead_phone: "+15555550101",
    company: "Smoke Co",
    session_id: "sess-dial-1",
  });
  if (!placed.ok || !placed.dry_run || !placed.call_id?.startsWith("ACSdry")) {
    throw new Error(`place failed: ${JSON.stringify(placed)}`);
  }
  if (!placed.pre_dial?.ok || !placed.pre_dial.dry_run) {
    throw new Error(`place pre_dial: ${JSON.stringify(placed.pre_dial)}`);
  }
  const sess = getCallSession(placed.call_id);
  if (!sess || sess.lead_id !== "lead-dial-1" || sess.lead_name !== "Dial Smoke") {
    throw new Error(`registry miss: ${JSON.stringify(sess)}`);
  }

  const connected = await handleAcsEvents({
    type: "Microsoft.Communication.CallConnected",
    callConnectionId: placed.call_id,
  });
  if (connected.action !== "bridge_anthony") {
    throw new Error(`expected bridge_anthony: ${JSON.stringify(connected)}`);
  }
  const cSession = connected.session as Record<string, unknown>;
  if (cSession?.lead_id !== "lead-dial-1" || cSession?.lead_name !== "Dial Smoke") {
    throw new Error(`connect session: ${JSON.stringify(connected)}`);
  }
  const cCrm = connected.crm_disposition as Record<string, unknown>;
  if (!cCrm?.ok || cCrm.disposition !== "connected") {
    throw new Error(`connect crm: ${JSON.stringify(connected)}`);
  }
  if (cCrm.lead_id !== "lead-dial-1" || cCrm.lead_name !== "Dial Smoke") {
    throw new Error(`connect crm identity: ${JSON.stringify(cCrm)}`);
  }
  if (cCrm.lead_phone !== "+15555550101") {
    throw new Error(`connect crm phone: ${JSON.stringify(cCrm)}`);
  }

  const hung = await handleAcsEvents({
    type: "Microsoft.Communication.CallDisconnected",
    callConnectionId: placed.call_id,
  });
  if (hung.action !== "hangup_next") {
    throw new Error(`expected hangup_next: ${JSON.stringify(hung)}`);
  }
  const hSession = hung.session as Record<string, unknown>;
  if (hSession?.lead_id !== "lead-dial-1" || hSession?.connected !== true) {
    throw new Error(`hangup session: ${JSON.stringify(hung)}`);
  }
  // After connect, hangup should not emit no-connect CRM
  if (hung.crm_disposition != null) {
    throw new Error(`unexpected hangup crm: ${JSON.stringify(hung)}`);
  }

  clearCallSessions();
  const noPlace = await placeCall("+15555550102", {
    lead_id: "lead-nc",
    lead_name: "No Connect",
    session_id: "sess-nc",
  });
  const fail = await handleAcsEvents({
    type: "Microsoft.Communication.CreateCallFailed",
    data: { callConnectionId: noPlace.call_id },
  });
  if (fail.action !== "disposition_fail_next") {
    throw new Error(`expected fail: ${JSON.stringify(fail)}`);
  }
  const fCrm = fail.crm_disposition as Record<string, unknown>;
  if (!fCrm?.ok || fCrm.disposition !== "failed" || fCrm.connected !== false) {
    throw new Error(`fail crm: ${JSON.stringify(fail)}`);
  }
  if (fCrm.lead_id !== "lead-nc" || fCrm.lead_name !== "No Connect") {
    throw new Error(`fail crm identity: ${JSON.stringify(fCrm)}`);
  }

  // Live-capable pre-dial gate (no network)
  process.env.TEAMS_BOT_LIVE = "true";
  const missing = await sendPreDialContext({
    lead_id: "lead-gate",
    lead_name: "Gate",
    lead_phone: "+15555550177",
  });
  if (missing.error !== "missing_env" || missing.sent) {
    throw new Error(`expected missing_env: ${JSON.stringify(missing)}`);
  }
  process.env.TEAMS_BOT_APP_ID = "00000000-0000-0000-0000-000000000001";
  process.env.TEAMS_BOT_APP_PASSWORD = "redacted-not-a-real-secret";
  const notWired = await sendPreDialContext({
    lead_id: "lead-gate",
    lead_name: "Gate",
    lead_phone: "+15555550177",
  });
  if (notWired.error !== "live_not_wired") {
    throw new Error(`expected live_not_wired: ${JSON.stringify(notWired)}`);
  }
  const injected = await sendPreDialContext(
    { lead_id: "lead-gate", lead_name: "Gate", lead_phone: "+15555550177" },
    {
      sendFn: () => ({
        ok: true,
        sent: true,
        channel: "teams_bot",
        message_id: "predial-inject-1",
      }),
    },
  );
  if (!injected.ok || !injected.sent || injected.dry_run) {
    throw new Error(`inject failed: ${JSON.stringify(injected)}`);
  }
  for (const k of [
    "TEAMS_BOT_LIVE",
    "TEAMS_BOT_APP_ID",
    "TEAMS_BOT_APP_PASSWORD",
  ]) {
    delete process.env[k];
  }

  console.log("SMOKE_OK");
  console.log(`call_id=${placed.call_id}`);
  console.log(`pre_dial_stub=${placed.pre_dial?.stub_id}`);
  console.log(`connect_disposition=${cCrm.disposition}`);
  console.log(`connect_lead=${cCrm.lead_id}`);
  console.log(`fail_disposition=${fCrm.disposition}`);
  console.log(`pre_dial_live_inject=${injected.stub_id}`);
  console.log("network=none");
}

main().catch((err) => {
  console.error(`SMOKE_FAIL: ${err}`);
  process.exit(1);
});
