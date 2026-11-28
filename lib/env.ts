/**
 * Server-only env helpers. Never use NEXT_PUBLIC_ for secrets.
 * Values are never logged or returned to clients.
 */

export const DEFAULT_TEST_DEST = "+12137004066";
export const DEFAULT_ACS_IMMUTABLE_ID = "94fab7d4-b9e0-4435-bdb6-6c1393e81b5d";

export function envTruthy(name: string): boolean {
  const v = (process.env[name] ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes" || v === "on";
}

export function envFirst(...names: string[]): string {
  for (const name of names) {
    const val = (process.env[name] ?? "").trim();
    if (val) return val;
  }
  return "";
}

/** True only when ACS_LIVE is explicitly enabled. */
export function isAcsLive(): boolean {
  return envTruthy("ACS_LIVE");
}

export function confirmLiveDial(): boolean {
  return envTruthy("CONFIRM_LIVE_DIAL");
}

/** Live paid ACS only when both gates are on. */
export function liveExecuteAllowed(): boolean {
  return isAcsLive() && confirmLiveDial();
}

export function connectionString(): string {
  return (process.env.ACS_CONNECTION_STRING ?? "").trim();
}

export function endpoint(): string {
  return (process.env.ACS_ENDPOINT ?? "").trim().replace(/\/$/, "");
}

export function callbackSecret(): string {
  return (process.env.ACS_CALLBACK_SECRET ?? "").trim();
}

export function publicBaseUrl(): string {
  return (process.env.PUBLIC_BASE_URL ?? "").trim().replace(/\/$/, "");
}

/**
 * Server-controlled callback URI only (never from request body).
 * When ACS_CALLBACK_SECRET is set, use path token (not query) so ACS can POST.
 */
export function callbackUri(): string {
  const explicit = (process.env.ACS_CALLBACK_URI ?? "").trim();
  const secret = callbackSecret();
  const base = publicBaseUrl();

  if (explicit) {
    // Strip any legacy ?token= from configured URI — secrets must not be in query.
    try {
      const u = new URL(explicit);
      u.searchParams.delete("token");
      const qs = u.searchParams.toString();
      u.search = qs ? `?${qs}` : "";
      return sanitizeCallbackUri(u.toString().replace(/\/$/, "")) ?? "";
    } catch {
      return "";
    }
  }

  if (!base) return "";
  if (secret) {
    return `${base}/acs/cb/${encodeURIComponent(secret)}`;
  }
  return `${base}/acs/events`;
}

/**
 * Only https URLs whose host matches PUBLIC_BASE_URL or ACS_CALLBACK_URI host.
 * Rejects open redirects / arbitrary callback targets.
 */
export function sanitizeCallbackUri(candidate: string): string | null {
  const raw = (candidate ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  // Never allow secrets in query
  if (url.searchParams.has("token")) {
    url.searchParams.delete("token");
  }
  const allowedHosts = new Set<string>();
  const base = publicBaseUrl();
  if (base) {
    try {
      allowedHosts.add(new URL(base).host.toLowerCase());
    } catch {
      /* ignore */
    }
  }
  const explicit = (process.env.ACS_CALLBACK_URI ?? "").trim();
  if (explicit) {
    try {
      allowedHosts.add(new URL(explicit).host.toLowerCase());
    } catch {
      /* ignore */
    }
  }
  if (!allowedHosts.size) return null;
  if (!allowedHosts.has(url.host.toLowerCase())) return null;
  // Path must stay under /acs/
  if (!url.pathname.startsWith("/acs/")) return null;
  return url.toString().replace(/\/$/, "");
}

export function raObjectId(): string {
  return envFirst("TEAMS_RA_OBJECT_ID", "RA_OBJECT_ID");
}

export function workNumber(): string {
  return envFirst("TEAMS_WORK_NUMBER", "ACS_FROM_NUMBER");
}

export function anthonyUpn(): string {
  return (process.env.ANTHONY_TEAMS_UPN ?? "").trim();
}

export function anthonyObjectId(): string {
  return (process.env.ANTHONY_TEAMS_OBJECT_ID ?? "").trim();
}

export function acsImmutableId(): string {
  return (
    envFirst("ACS_RESOURCE_ID", "ACS_IMMUTABLE_RESOURCE_ID") ||
    DEFAULT_ACS_IMMUTABLE_ID
  );
}

export function tenantId(): string {
  return (process.env.AZURE_TENANT_ID ?? "").trim();
}

export function clientId(): string {
  return (process.env.AZURE_CLIENT_ID ?? "").trim();
}

export function clientSecret(): string {
  return (process.env.AZURE_CLIENT_SECRET ?? "").trim();
}

export function spikeAllowlist(): Set<string> {
  const raw = (process.env.SPIKE_ALLOWLIST ?? "").trim();
  if (!raw) return new Set([DEFAULT_TEST_DEST]);
  return new Set(
    raw
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean),
  );
}

/** Public status flags only — never secret presence details beyond booleans. */
export function publicStatus() {
  return {
    ok: true,
    service: "sales-os-acs-host",
    provider: "teams_acs",
    acs_live: isAcsLive(),
    confirm_live_dial: confirmLiveDial(),
    callback_secret_configured: Boolean(callbackSecret()),
    callback_uri_configured: Boolean(callbackUri()),
    connection_configured: Boolean(connectionString()),
    dry_by_default: !isAcsLive(),
    note: "ACS Call Automation callback host. Twilio abandoned. Dry unless ACS_LIVE.",
  };
}

export function missingLiveEnvNames(): string[] {
  const missing: string[] = [];
  if (!connectionString()) missing.push("ACS_CONNECTION_STRING");
  if (!callbackUri()) missing.push("ACS_CALLBACK_URI or PUBLIC_BASE_URL");
  if (!callbackSecret()) missing.push("ACS_CALLBACK_SECRET");
  if (!raObjectId()) missing.push("TEAMS_RA_OBJECT_ID");
  if (!workNumber()) missing.push("TEAMS_WORK_NUMBER");
  if (!anthonyUpn()) missing.push("ANTHONY_TEAMS_UPN");
  if (!tenantId()) missing.push("AZURE_TENANT_ID");
  if (!clientId()) missing.push("AZURE_CLIENT_ID");
  return missing;
}
