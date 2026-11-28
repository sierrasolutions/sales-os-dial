import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Sales OS ACS Host",
  description: "ACS Call Automation callback host for Sales OS dial",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily:
            '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif',
          background:
            "radial-gradient(1200px 600px at 10% -10%, #1a3a4a 0%, transparent 55%), radial-gradient(900px 500px at 90% 0%, #2a4a3a 0%, transparent 50%), #0e1518",
          color: "#e8eef0",
          minHeight: "100vh",
        }}
      >
        {children}
      </body>
    </html>
  );
}
