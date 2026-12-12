import type { Metadata } from "next";
import { Atkinson_Hyperlegible_Next } from "next/font/google";
import { Shell } from "@/components/shell";
import { RolProvider } from "@/lib/rol";
import "./globals.css";

// Tipografia dissenyada per a la llegibilitat amb baixa visió: pensada també per als participants.
const atkinson = Atkinson_Hyperlegible_Next({
  variable: "--font-atkinson",
  subsets: ["latin", "latin-ext"],
  display: "swap",
  fallback: ["system-ui", "sans-serif"],
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: { default: "TrialFlow", template: "%s · TrialFlow" },
  description: "Coordinació i programació d'assaigs clínics de la Unitat de Memòria. Prototip amb dades sintètiques.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ca" className={`${atkinson.variable} antialiased`}>
      <body>
        <RolProvider>
          <Shell>{children}</Shell>
        </RolProvider>
      </body>
    </html>
  );
}
