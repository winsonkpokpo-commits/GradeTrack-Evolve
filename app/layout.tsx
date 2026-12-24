import type { Metadata, Viewport } from "next";

import { Bricolage_Grotesque, Figtree } from "next/font/google";

import { scriptInstallation } from "@/lib/app/script-installation";

import "./globals.css";

const policeTexte = Figtree({ subsets: ["latin"], display: "swap", variable: "--police-texte" });
const policeTitre = Bricolage_Grotesque({ subsets: ["latin"], display: "swap", variable: "--police-titre" });

// Interface claire uniquement : déclaré dans le <head> (meta color-scheme) pour que
// le navigateur peigne les champs natifs en clair dès le premier rendu.
export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#12294b",
};

export const metadata: Metadata = {
  title: "GradeTrack-Evolve",
  description: "Plateforme moderne de suivi scolaire, progression et planification d'étude.",
  applicationName: "GradeTrack",
  appleWebApp: { capable: true, title: "GradeTrack", statusBarStyle: "default" },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${policeTexte.variable} ${policeTitre.variable}`}>
      <body className="min-h-screen bg-white font-sans text-slate-900 antialiased selection:bg-indigo-600 selection:text-white">
        <script dangerouslySetInnerHTML={{ __html: scriptInstallation(process.env.NODE_ENV === "production") }} />
        {children}
      </body>
    </html>
  );
}
