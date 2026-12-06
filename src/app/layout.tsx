import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { getThemeInitScript } from "@/modules/workspace/theme";
import "./globals.css";

const GOOGLE_FONTS_HREF =
  "https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Newsreader:ital,opsz,wght@0,6..72,400..700;1,6..72,400..600&family=Public+Sans:wght@400;500;600;700&display=swap";

export const metadata: Metadata = {
  title: "Note2PDF — Transcrição Editorial de Cadernos para Markdown e PDF",
  description:
    "Transforme fotos de anotações manuscritas em Markdown limpo, revise lado a lado e exporte para .md ou PDF pronto para impressão.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F6F9" },
    { media: "(prefers-color-scheme: dark)", color: "#0D1117" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: getThemeInitScript() }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="stylesheet" href={GOOGLE_FONTS_HREF} />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] font-sans text-[var(--fg-primary)] antialiased selection:bg-[var(--accent-soft)] selection:text-[var(--fg-primary)]">
        {children}
      </body>
    </html>
  );
}
