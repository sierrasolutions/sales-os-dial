# sales-os-dial

Sales OS ACS Call Automation callback host (Cursor App Builder package).

**Production ACS webhook:** Azure Function App `sales-os-acs-host` (anonymous HTTPS + `ACS_CALLBACK_SECRET`). This repo is the App Builder / TypeScript mirror for place_call + `/acs/events`.

## Flags

| Flag | Default | Notes |
|------|---------|-------|
| `ACS_LIVE` | **off** | No PSTN until hardwire spike + Sierra OK |
| `STT_LIVE` | **off** | Deepgram fallback parked |
| `TEAMS_BOT_LIVE` | **off** | Anthony sideload parked |
| `DATAVERSE_LIVE` | **on** on Function App | CRM writes — see [docs/CRM_WIRE.md](docs/CRM_WIRE.md) |

## CRM wire

Fono / session-loop CRM (pre-dial context + disposition + listen → Lead / `gude_call` / `gude_transcript` / `gude_approval`) is implemented in the Project store host (`internal/sales-os-host/`) and must be copied to the live host per [docs/CRM_WIRE.md](docs/CRM_WIRE.md). Choice ints + OData binds required for live Web API.

Related open PR (session loop ACS stubs): #1.

## Local

```bash
npm install
npm run build
```

Env names only — see `.env.example`. Never commit secrets.
