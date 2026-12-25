import Link from "next/link";
import { Calculator, BookText, Languages, Layers, Leaf, MessageCircle, Network, TrendingUp, type LucideIcon } from "lucide-react";

import { EssaiMoyenne, EssaiQuiz } from "@/components/accueil/essayer";
import { Espaces } from "@/components/accueil/espaces";
import { Questions } from "@/components/accueil/questions";
import { ChoixLangue } from "@/components/langue/choix-langue";
import { Logo } from "@/components/ui/logo";
import { Eureka } from "@/components/ui/personnages";
import { Photo } from "@/components/ui/photo";
import { traducteurDe } from "@/lib/langue/serveur";
import type { Langue } from "@/lib/langue/traduire";

const large = "mx-auto w-[min(77.5rem,100%-1.5rem)] sm:w-[min(77.5rem,100%-2.5rem)]";
const bouton = "inline-flex min-h-12 items-center justify-center rounded-xl px-6 font-bold transition-colors";
const blanc = `${bouton} bg-white text-indigo-900 hover:bg-sauge`;
const grandTitre = "mb-6 text-4xl font-bold leading-[1.08] sm:mb-8 sm:text-5xl lg:text-6xl";
const tuile = "flex flex-col gap-3 rounded-3xl p-5 sm:p-8";
const titreTuile = "font-titre text-2xl font-bold tracking-tight text-balance sm:text-3xl";

const TRAVAUX: [LucideIcon, string, string, string][] = [
  [Calculator, "bg-blue-50 text-blue-700", "Exercices 3 et 4, page 52", "Mathématiques, demain"],
  [BookText, "bg-rose-50 text-rose-700", "Lire le chapitre 2 de « Sous l’orage »", "Français, demain"],
  [Languages, "bg-amber-50 text-amber-800", "Apprendre les verbes irréguliers", "Anglais, lundi"],
  [Leaf, "bg-emerald-50 text-emerald-700", "Quiz : la respiration, 5 questions", "SVT, cette semaine"],
];
const EUREKA: [LucideIcon, string, string][] = [
  [Layers, "Des fiches et un quiz", "Tirés du cours que vous ajoutez, même en photo."],
  [Network, "Une carte mentale", "Les idées du cours reliées, formules comprises."],
  [MessageCircle, "Des réponses", "Avec le passage du cours où elle les a trouvées."],
];
const COURBE = [8, 12, 15, 9, 13, 11, 11, 16, 14.5, 16, 8.5, 12, 9.5, 18, 17, 14, 13]
  .map((note, n) => `${(n * 20).toFixed(0)},${100 - note * 5}`)
  .join(" ");

/** Présentation publique. Une personne déjà connectée est envoyée vers son espace par le middleware. */
export function PageAccueil({ langue }: { langue: Langue }) {
  const t = traducteurDe(langue);
  return (
    <div className="pb-8 text-indigo-900">
      <header className={`sticky top-3 z-20 mt-3 ${large}`}>
        <div className="flex items-center gap-6 rounded-2xl bg-white py-2 pl-4 pr-2 shadow-[0_12px_32px_-12px_rgb(13_31_60/0.35)] ring-1 ring-indigo-900/5">
          <Link className="rounded-xl" href="/">
            <Logo />
          </Link>
          <nav aria-label={t("Menu")} className="ml-auto hidden gap-1 md:flex">
            {[
              ["#essayer", t("Essayer")],
              ["#espaces", t("Les espaces")],
              ["#eureka", t("Eureka")],
              ["#questions", t("Questions")],
            ].map(([href, texte]) => (
              <a className="rounded-xl px-3.5 py-2.5 font-medium hover:bg-indigo-50" href={href} key={href}>
                {texte}
              </a>
            ))}
          </nav>
          <ChoixLangue className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 font-medium transition-colors hover:bg-indigo-50 -mr-3 ml-auto md:ml-0" court />
          <Link className="inline-flex min-h-11 items-center whitespace-nowrap rounded-xl bg-indigo-900 px-4 font-bold text-white transition-colors hover:bg-indigo-700" href="/login">
            {t("Se connecter")}
          </Link>
        </div>
      </header>

      <main>
        <section className="relative isolate mx-2 -mt-14 overflow-hidden rounded-[1.75rem] pb-52 pt-72 text-white sm:mx-3 lg:pb-60 lg:pt-36">
          <Photo nom="duo" prioritaire />
          <div className={large}>
            <h1 className="max-w-[11ch] text-5xl font-bold leading-[1.04] sm:text-6xl lg:text-7xl xl:text-8xl">
              {t("L’école, claire pour tout le monde.")}
            </h1>
            <p className="mt-5 max-w-[42ch] text-pretty text-lg sm:text-xl">
              {t("Notes, devoirs, révisions et bulletins des collèges et lycées, dans un seul espace.")}
            </p>
            <p className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Link className={blanc} href="/inscription">
                {t("Créer mon compte")}
              </Link>
              <Link className={`${bouton} bg-indigo-700 text-white hover:bg-indigo-600`} href="/login">
                {t("J’ai déjà un compte")}
              </Link>
            </p>
          </div>
        </section>

        {/* Aperçu : un exemple figé de l'espace élève. */}
        <div
          aria-label={t("Exemple d’espace élève")}
          className={`relative -mt-40 grid gap-2 rounded-[1.75rem] bg-indigo-100 p-2 shadow-[0_30px_70px_-30px_rgb(13_31_60/0.6)] sm:gap-3.5 sm:p-3.5 lg:-mt-44 lg:grid-cols-[1.35fr_1fr] ${large}`}
          role="group"
        >
          <div className="rounded-3xl bg-white p-5 sm:p-7">
            <h2 className="text-2xl font-bold">{t("Travail à faire")}</h2>
            <ul className="mt-2 divide-y divide-slate-200">
              {TRAVAUX.map(([Icone, couleur, titre, detail]) => (
                <li className="flex items-center gap-3.5 py-3" key={titre}>
                  <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${couleur}`}>
                    <Icone className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold leading-snug">{t(titre)}</span>
                    <span className="block text-sm text-slate-700">{t(detail)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
            <h2 className="text-2xl font-bold">{t("Ma moyenne")}</h2>
            <p className="font-titre text-7xl font-bold tracking-tighter">
              {langue === "en" ? "12.81" : "12,81"}<span className="text-xl tracking-normal text-indigo-200">/20</span>
            </p>
            <p className="mt-1 flex items-center gap-2 font-bold text-sauge-clair">
              <TrendingUp aria-hidden="true" className="h-5 w-5" />
              {t("En hausse de 1,68")}
            </p>
            <svg aria-hidden="true" className="mt-auto w-full overflow-visible pt-5 text-sauge-clair" viewBox="0 0 320 100">
              <polygon fill="currentColor" opacity="0.14" points={`0,100 ${COURBE} 320,100`} />
              <polyline fill="none" points={COURBE} stroke="currentColor" strokeLinejoin="round" strokeWidth="2.5" />
            </svg>
          </div>
        </div>

        <section className={`pt-20 lg:pt-28 ${large}`} id="essayer">
          <h2 className={grandTitre}>{t("Essayez tout de suite")}</h2>
          <div className="grid gap-3 sm:gap-4 lg:grid-cols-5">
            <div className={`bg-sauge lg:col-span-3 ${tuile}`}>
              <h3 className={titreTuile}>{t("Un cours devient un quiz")}</h3>
              <p>{t("L’élève ajoute son cours, GradeTrack prépare les questions. En voici une.")}</p>
              <EssaiQuiz />
            </div>
            <div className={`bg-sable lg:col-span-2 ${tuile}`}>
              <h3 className={titreTuile}>{t("La moyenne se calcule seule")}</h3>
              <EssaiMoyenne />
            </div>
            <div className={`bg-terre lg:col-span-2 ${tuile}`} id="classe">
              <h3 className={titreTuile}>{t("Un code pour rejoindre sa classe")}</h3>
              <p>{t("Le professeur l’affiche. L’élève le saisit ou scanne le QR code, puis l’école confirme.")}</p>
              <p className="mt-auto flex gap-2 pt-5">
                <span className="sr-only">{t("Exemple de code : 3AK7P2")}</span>
                {[..."3AK7P2"].map((lettre) => (
                  <span
                    aria-hidden="true"
                    className="grid aspect-[4/5] max-w-14 flex-1 place-items-center rounded-xl bg-white font-titre text-2xl font-bold text-terre-fonce"
                    key={lettre}
                  >
                    {lettre}
                  </span>
                ))}
              </p>
            </div>
            <div className={`relative isolate min-h-80 justify-end overflow-hidden text-white lg:col-span-3 ${tuile}`}>
              <Photo cadrage="object-center" nom="mains" taille="(min-width: 1024px) 46rem, 100vw" />
              <h3 className={titreTuile}>{t("Réviser au bon moment")}</h3>
              <p className="max-w-[36ch]">{t("Chaque fiche revient juste avant d’être oubliée.")}</p>
            </div>
          </div>
        </section>

        <section className={`pt-20 lg:pt-28 ${large}`} id="eureka">
          <div className="grid items-center gap-8 rounded-[1.75rem] bg-sable p-5 sm:p-10 lg:grid-cols-[1fr_1.4fr] lg:gap-14 lg:p-14">
            <Eureka className="mx-auto w-48 sm:w-64 lg:w-full lg:max-w-80" />
            <div>
              <h2 className="text-4xl font-bold leading-[1.08] sm:text-5xl lg:text-6xl">{t("Eureka ! J’ai compris.")}</h2>
              <p className="mt-4 max-w-prose text-pretty text-lg">
                {t("Eureka est l’IA de GradeTrack. Elle lit le cours de l’élève et l’aide à le retenir.")}
              </p>
              <ul className="mt-6 divide-y divide-slate-200 rounded-2xl bg-white px-4">
                {EUREKA.map(([Icone, titre, detail]) => (
                  <li className="flex items-center gap-3.5 py-3" key={titre}>
                    <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
                      <Icone className="h-5 w-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-semibold">{t(titre)}</span>
                      <span className="block text-sm text-slate-700">{t(detail)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className={`pt-20 lg:pt-28 ${large}`} id="espaces">
          <h2 className={grandTitre}>{t("Chacun voit ce qui le concerne")}</h2>
          <Espaces />
        </section>

        <section aria-labelledby="titre-questions" className={`pt-20 lg:pt-28 ${large}`} id="questions">
          <h2 className={grandTitre} id="titre-questions">
            {t("Questions fréquentes")}
          </h2>
          <div className="rounded-[1.75rem] bg-indigo-50 p-2 sm:p-3.5">
            <Questions />
          </div>
        </section>

        <section className={`pt-20 lg:pt-28 ${large}`}>
          <div className="relative isolate overflow-hidden rounded-[1.75rem] px-6 pb-12 pt-56 text-white sm:px-12 lg:py-20">
            <Photo cadrage="object-[50%_34%]" nom="campus" />
            <h2 className="mb-7 max-w-[14ch] text-4xl font-bold leading-[1.08] sm:text-5xl">
              {t("Prêt pour le prochain trimestre ?")}
            </h2>
            <Link className={blanc} href="/inscription">
              {t("Créer mon compte")}
            </Link>
          </div>
        </section>
      </main>

      <footer className={`flex flex-wrap items-center justify-between gap-3 pt-9 ${large}`}>
        <Logo />
        <p>{t("Suivi scolaire pour les collèges et lycées")}</p>
        <Link className="inline-flex min-h-11 items-center rounded-xl px-3 font-semibold hover:bg-indigo-50" href="/confidentialite">
          {t("Politique de confidentialité")}
        </Link>
      </footer>
    </div>
  );
}
