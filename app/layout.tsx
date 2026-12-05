import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "GradeTrack-Evolve",
  description: "Plateforme moderne de suivi scolaire, progression et planification d'étude.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body className="min-h-screen bg-slate-100/70 text-slate-900 antialiased selection:bg-indigo-600 selection:text-white">
        {children}
      </body>
    </html>
  );
}
