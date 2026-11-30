Sales OS ACS Call Automation callback host (Cursor App Builder).

Dry by default (`ACS_LIVE` off). `place_call` accepts `lead_id` / `lead_name` /
`lead_phone` / `session_id` and registers them for `/acs/events` resolution
(CallConnected → dry CRM `connected` stub; no-connect → disposition stub;
CallDisconnected → hangup_next with session fields).

Dry smoke: `npx tsx scripts/dry_smoke_session_state.ts` → `SMOKE_OK`.
