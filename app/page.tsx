import { publicStatus } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const status = publicStatus();

  return (
    <main
      style={{
        maxWidth: 720,
        margin: "0 auto",
        padding: "4rem 1.5rem",
      }}
    >
      <p
        style={{
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          fontSize: 12,
          color: "#7aa0a8",
          marginBottom: 12,
        }}
      >
        Sales OS
      </p>
      <h1
        style={{
          fontFamily: '"IBM Plex Serif", Georgia, serif',
          fontWeight: 600,
          fontSize: "2.4rem",
          lineHeight: 1.15,
          margin: "0 0 0.75rem",
        }}
      >
        ACS callback host
      </h1>
      <p style={{ color: "#a8b8bc", maxWidth: 42 * 16, lineHeight: 1.5 }}>
        Public HTTPS endpoint for Azure Communication Services Call Automation.
        Dry by default. Twilio abandoned for this dial path.
      </p>

      <dl
        style={{
          marginTop: "2.5rem",
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "0.85rem 1.5rem",
          fontSize: 14,
        }}
      >
        {(
          [
            ["Service", status.service],
            ["Provider", status.provider],
            ["ACS live", String(status.acs_live)],
            ["Confirm live dial", String(status.confirm_live_dial)],
            ["Callback URI set", String(status.callback_uri_configured)],
            ["Callback secret set", String(status.callback_secret_configured)],
            ["Connection set", String(status.connection_configured)],
            ["Dry by default", String(status.dry_by_default)],
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt style={{ color: "#7aa0a8", marginBottom: 2 }}>{label}</dt>
            <dd style={{ margin: 0, fontFamily: "ui-monospace, monospace" }}>
              {value}
            </dd>
          </div>
        ))}
      </dl>

      <p style={{ marginTop: "2.5rem", fontSize: 13, color: "#6a8088" }}>
        Routes: <code>GET /health</code> · <code>POST /acs/events</code> ·{" "}
        <code>POST /tools/place_call</code> (gated)
      </p>
    </main>
  );
}
