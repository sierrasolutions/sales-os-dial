/**
 * Dry smoke entry (no tsx required): pre-dial + session registry + CRM identity.
 * ACS_LIVE / TEAMS_BOT_LIVE / DATAVERSE_LIVE off. No network.
 */
import { createRequire } from "module";
import { pathToFileURL } from "url";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const tsPath = join(__dirname, "dry_smoke_session_state.ts");

const r = spawnSync("npx", ["tsx", tsPath], {
  stdio: "inherit",
  env: process.env,
  shell: process.platform === "win32",
});
process.exit(r.status ?? 1);
