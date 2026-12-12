import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { RolProvider } from "@/lib/rol";
import "./globals.css";
import "./tandem.css";

export const metadata: Metadata = {
  title: { default: "Tàndem · Coordinació d’assaigs", template: "%s · Tàndem" },
  description:
    "Coordinació i programació d'assaigs clínics de la Unitat de Memòria. Prototip amb dades sintètiques.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ca" className="antialiased">
      <head>
        <link
          rel="stylesheet"
          href="https://api.fontshare.com/v2/css?f[]=satoshi@400,500,700,900&amp;display=swap"
        />
      </head>
      <body>
        <RolProvider>
          <Shell>{children}</Shell>
        </RolProvider>
      </body>
    </html>
  );
}
