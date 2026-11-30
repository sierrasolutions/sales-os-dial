/**
 * Dry smoke: placeCall registers session → events resolve lead + dry CRM stubs.
 * Run: node scripts/dry_smoke_session_state.mjs
 * Requires: npm install (tsx not required — dynamic import of compiled? use node --experimental?)
 *
 * Prefer: npx tsx scripts/dry_smoke_session_state.ts when deps present.
 * This .mjs mirrors assertions via child process of tsx if available.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ts = path.join(root, "scripts", "dry_smoke_session_state.ts");

for (const flag of ["ACS_LIVE", "CONFIRM_LIVE_DIAL", "STT_LIVE", "DATAVERSE_LIVE"]) {
  delete process.env[flag];
}

const r = spawnSync("npx", ["--yes", "tsx", ts], {
  cwd: root,
  encoding: "utf8",
  env: { ...process.env },
});
if (r.stdout) process.stdout.write(r.stdout);
if (r.stderr) process.stderr.write(r.stderr);
process.exit(r.status ?? 1);
