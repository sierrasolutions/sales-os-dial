Sales OS ACS Call Automation callback host (Cursor App Builder).

Dry by default (`ACS_LIVE` off). `place_call` accepts `lead_id` / `lead_name` /
`lead_phone` / `company` / `session_id`, runs a **gated** Fono/Teams pre-dial
context stub (`TEAMS_BOT_LIVE` off → dry card + fono text), and registers lead
fields for `/acs/events` resolution (CallConnected → dry CRM `connected` with
lead identity; no-connect → disposition stub with lead identity;
CallDisconnected → hangup_next with session fields).

Standalone: `POST /tools/pre_dial_context`.

Dry smoke: `npx tsx scripts/dry_smoke_session_state.ts` → `SMOKE_OK`.

## Sierra live flips (not ACS dial)

| Flag | Purpose | When |
|------|---------|------|
| `TEAMS_BOT_LIVE` | Real Teams pre-dial / approval card send | After Azure Bot + bot token in Key Vault |
| `GRAPH_TEAMS_SEND` | Optional Graph chat send path | After Chat.ReadWrite / Teams send consent |
| `DATAVERSE_LIVE` | Live CRM connect/no-connect writes | After SalesPro schema confirm + client |
| `ACS_LIVE` | **Do not** flip for this slice | Hardwire spike + allowlist only |

Never paste secrets in chat. Prefer dry until Ops wires Bot Framework sender.
