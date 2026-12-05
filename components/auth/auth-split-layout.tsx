import type { ReactNode } from "react";
import {
  BarChart3,
  CalendarCheck,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

type AuthSplitLayoutProps = {
  badge: string;
  heading: string;
  description: string;
  formTitle: string;
  formSubtitle: string;
  children: ReactNode;
};

const highlights = [
  {
    icon: BarChart3,
    title: "Analytique & simulation",
    text: "Moyennes pondérées, tendances par matière et simulateur d’impact.",
  },
  {
    icon: CalendarCheck,
    title: "Planification intelligente",
    text: "Disponibilités hebdomadaires, plans d’étude et suivi de séances.",
  },
  {
    icon: ShieldCheck,
    title: "Consentement maîtrisé",
    text: "Données privées en mode autonome, liaison école sur acceptation.",
  },
];

export function AuthSplitLayout({
  badge,
  heading,
  description,
  formTitle,
  formSubtitle,
  children,
}: AuthSplitLayoutProps) {
  return (
    <main className="grid min-h-screen lg:grid-cols-12">
      {/* Left Brand Showcase (#0F172A) */}
      <section className="relative flex flex-col justify-between overflow-hidden bg-slate-950 px-6 py-10 text-white sm:px-10 lg:col-span-5 lg:px-12 lg:py-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-indigo-600/25 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl"
        />

        <div className="relative z-10 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-cyan-500 text-sm font-extrabold text-white shadow-lg shadow-indigo-950/60">
            GT
          </span>
          <div>
            <span className="block text-base font-bold tracking-tight">
              GradeTrack-Evolve
            </span>
            <span className="block text-xs text-cyan-300/80">
              Plateforme de suivi scolaire
            </span>
          </div>
        </div>

        <div className="relative z-10 my-10 space-y-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200">
            <Sparkles className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
            {badge}
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {heading}
          </h1>
          <p className="max-w-md text-sm leading-6 text-slate-300">
            {description}
          </p>

          <ul className="space-y-4 pt-2">
            {highlights.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-cyan-300">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="text-xs leading-5 text-slate-400">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Élèves · Professeurs · Établissements · Parents
        </p>
      </section>

      {/* Right Workspace Form */}
      <section className="flex items-center justify-center bg-slate-100/80 px-4 py-12 sm:px-8 lg:col-span-7">
        <div className="w-full max-w-md rounded-2xl border border-slate-200/90 bg-white p-6 shadow-soft sm:p-8">
          <div className="mb-6">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {formTitle}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">{formSubtitle}</p>
          </div>
          {children}
        </div>
      </section>
    </main>
  );
}
