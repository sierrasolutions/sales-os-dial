/**
 * Dry smoke: CreateCall session registry → events → hangup lead fields.
 * ACS_LIVE / CONFIRM_LIVE_DIAL off. No network.
 */
import {
  clearCallSessions,
  getCallSession,
} from "../lib/call-session-store";
import { handleAcsEvents, placeCall } from "../lib/teams-acs";

for (const flag of [
  "ACS_LIVE",
  "CONFIRM_LIVE_DIAL",
  "STT_LIVE",
  "DATAVERSE_LIVE",
]) {
  delete process.env[flag];
}

async function main(): Promise<void> {
  clearCallSessions();

  const placed = await placeCall("+15555550101", {
    lead_id: "lead-dial-1",
    lead_name: "Dial Smoke",
    lead_phone: "+15555550101",
    session_id: "sess-dial-1",
  });
  if (!placed.ok || !placed.dry_run || !placed.call_id?.startsWith("ACSdry")) {
    throw new Error(`place failed: ${JSON.stringify(placed)}`);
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

  console.log("SMOKE_OK");
  console.log(`call_id=${placed.call_id}`);
  console.log(`connect_disposition=${cCrm.disposition}`);
  console.log(`fail_disposition=${fCrm.disposition}`);
  console.log("network=none");
}

main().catch((err) => {
  console.error(`SMOKE_FAIL: ${err}`);
  process.exit(1);
});
