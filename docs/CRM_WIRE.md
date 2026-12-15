# CRM wire — Fono / session → SalesPro Dataverse

**Audience:** Sierra / Ops  
**Date:** 2026-12-14 (America/New_York)  
**Repo role:** This package is the **ACS callback host** (App Builder / Function mirror). Live CRM logic lives in the Project store host tree and must be synced to **Function App `sales-os-acs-host`** / SharePoint Ops bridge.

**Do not flip:** `ACS_LIVE`, `STT_LIVE`, `TEAMS_BOT_LIVE`, `CONFIRM_LIVE_DIAL`.  
**Already on host:** `DATAVERSE_LIVE=1`, `DATAVERSE_SCHEMA_READY=1` (after supervised smoke).

---

## What was wired (store host)

| Path | Behavior |
|------|----------|
| Pre-dial | `crm_context` / `get_crm_context` → live Lead GET + last `gude_call` disposition when `DATAVERSE_LIVE` |
| Dial handoff | Fono → notes bot with CRM context (name, number, context, start_time) |
| Connect / no-connect | `session_disposition` → `crm_log_call` with lead identity |
| Listen post-call | `gude_call` + `gude_transcript` + pending `gude_approval` |
| Choices | Labels coerced to Sales Pro 2 option ints (`dataverse_choices.py`) |
| OData binds | `gude_regardingid_lead@odata.bind`; SchemaName `gude_CallId` / `gude_LeadId` |

Canonical docs (Project store):

- `docs/dataverse-crm-adapter.md`
- `docs/session-loop-integration.md`
- `docs/salespro-crm-drive-status.md`
- `internal/sales-os-host/APPLY.md`

---

## Copy to live host (Ops)

From Project store `internal/sales-os-host/` → SharePoint `01 Gude Code/sales-os/host/` (and/or Function App package):

1. `adapters/dataverse_choices.py` (**new**)
2. `adapters/dataverse.py`, `adapters/dataverse_webapi.py`
3. `host_src/crm_context.py`, `dataverse_wiring.py`, `dial_handoff.py`, `session_disposition.py`, `grokbot_listen_pipeline.py`
4. Merge `grokbot_bridge_dataverse_snippet.py` → bridge (`/tools/crm_context`, `/tools/crm_write_transcript`, existing `crm_*`)

Keep ACS/STT/Teams bot flags **off**. Leave CRM live flags **on** after sync.

---

## Dry smoke (store)

```text
cd internal/sales-os-host
python3 scripts/dry_smoke_dataverse.py
python3 scripts/dry_smoke_session_loop.py
python3 scripts/dry_smoke_grokbot_listen.py
# expect SMOKE_OK; DATAVERSE_LIVE=off in process; network=none
```

---

## Ops live verification (after sync)

1. `POST /tools/get_crm_context` `{ "lead_id": "<real GUID>" }` → `provider=dataverse_live`
2. `POST /tools/crm_log_call` with real lead + disposition `no_answer` → real `gude_call` GUID; UCI shows regarding + choice
3. Optional transcript/approval tools with that call GUID
4. No secret paste — Key Vault `DATAVERSE-*` only

---

## Residual Sierra taps

| Item | Status |
|------|--------|
| Ops sync of CRM-wire adapters | **Open** |
| Supervised live verify on Function App | **Open** |
| Anthony Teams bot sideload / `TEAMS_BOT_LIVE` | **Parked** |
| Power Automate Flows A–D Turn on | Parked (Teams connection in Sales Pro 2) |
| ACS live dial | Not this slice |
