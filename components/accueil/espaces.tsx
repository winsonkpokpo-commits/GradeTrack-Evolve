"use client";

import Image from "next/image";
import { useRef, useState, type KeyboardEvent } from "react";
import {
  Calculator, FileText, Layers, Leaf, MessageCircle, NotebookPen, School, UserCheck, UserX, Users,
  type LucideIcon,
} from "lucide-react";

import { Etudiante } from "@/components/ui/personnages";
import { useT } from "@/lib/langue/contexte";

type Ligne = { icone: LucideIcon; titre: string; detail: string; note?: string };

const ESPACES: { nom: string; photo?: string; cadrage?: string; fond: string; titre: string; texte: string; lignes: Ligne[] }[] = [
  {
    nom: "Élève",
    photo: "biblio",
    cadrage: "object-center",
    fond: "bg-sauge",
    titre: "Tout le travail au même endroit",
    texte: "Les devoirs à rendre, la moyenne et des fiches tirées de ses cours.",
    lignes: [
      { icone: Calculator, titre: "Exercices 3 et 4", detail: "Pour demain" },
      { icone: Leaf, titre: "Quiz : la respiration", detail: "5 questions" },
      { icone: Layers, titre: "6 fiches à revoir", detail: "Quelques minutes" },
    ],
  },
  {
    nom: "Parent",
    photo: "campus",
    cadrage: "object-center",
    fond: "bg-sable",
    titre: "Savoir sans attendre le bulletin",
    texte: "Les notes, les absences et les messages des professeurs, enfant par enfant.",
    lignes: [
      { icone: Leaf, titre: "Nouvelle note en SVT", detail: "Interrogation 3", note: "17/20" },
      { icone: UserX, titre: "Absence signalée", detail: "Lundi, de 8 h à 10 h" },
      { icone: MessageCircle, titre: "Message du professeur", detail: "Mathématiques" },
    ],
  },
  {
    nom: "Professeur",
    photo: "mains",
    cadrage: "object-center",
    fond: "bg-indigo-100",
    titre: "Moins de calculs, plus de cours",
    texte: "L’appel, les notes de la classe et le cahier de texte. Les moyennes se font seules.",
    lignes: [
      { icone: UserCheck, titre: "Appel de la 3e A", detail: "36 présents, 2 absents" },
      { icone: Calculator, titre: "Devoir surveillé", detail: "38 copies notées" },
      { icone: NotebookPen, titre: "Cahier de texte", detail: "Théorème de Thalès" },
    ],
  },
  {
    nom: "Établissement",
    photo: "duo",
    cadrage: "object-[66%_30%]",
    fond: "bg-terre",
    titre: "Toute l’école en un coup d’œil",
    texte: "Les classes, l’équipe et les bulletins prêts à imprimer.",
    lignes: [
      { icone: School, titre: "Tableau de bord", detail: "La moyenne de chaque classe" },
      { icone: FileText, titre: "Bulletins du trimestre", detail: "Prêts à imprimer" },
      { icone: Users, titre: "Équipe", detail: "Direction et professeurs" },
    ],
  },
  {
    nom: "Étudiant",
    fond: "bg-sauge",
    titre: "L’université arrive",
    texte: "Un espace pour les étudiants est à venir. En attendant, GradeTrack accompagne le collège et le lycée.",
    lignes: [],
  },
];

/** Un onglet par rôle. Flèches gauche et droite pour passer de l'un à l'autre. */
export function Espaces() {
  const t = useT();
  const [actif, setActif] = useState(0);
  const onglets = useRef<(HTMLButtonElement | null)[]>([]);

  function touche(e: KeyboardEvent) {
    const pas = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!pas) return;
    e.preventDefault();
    const suivant = (actif + pas + ESPACES.length) % ESPACES.length;
    setActif(suivant);
    onglets.current[suivant]?.focus();
  }

  return (
    <>
      <div aria-label={t("Les espaces")} className="mb-4 grid grid-cols-2 gap-2 sm:flex" onKeyDown={touche} role="tablist">
        {ESPACES.map(({ nom }, n) => (
          <button
            aria-selected={n === actif}
            className={`min-h-12 rounded-xl px-5 font-bold last:col-span-2 transition-colors ${
              n === actif ? "bg-indigo-900 text-white" : "bg-indigo-50 hover:bg-indigo-100"
            }`}
            id={`onglet-${n}`}
            key={nom}
            onClick={() => setActif(n)}
            ref={(element) => {
              onglets.current[n] = element;
            }}
            role="tab"
            tabIndex={n === actif ? 0 : -1}
            type="button"
          >
            {t(nom)}{n === ESPACES.length - 1 ? (
              <span className="ml-2 rounded-full bg-sable px-2.5 py-0.5 text-sm text-indigo-900">{t("À venir")}</span>
            ) : null}
          </button>
        ))}
      </div>
      {ESPACES.map((e, n) => (
        <div
          aria-labelledby={`onglet-${n}`}
          className={`panneau-entre overflow-hidden rounded-3xl lg:grid-cols-[1fr_1.1fr] ${e.fond} ${n === actif ? "grid" : "hidden"}`}
          key={e.nom}
          role="tabpanel"
          tabIndex={0}
        >
          <div className="self-center px-5 py-7 sm:p-11">
            <h3 className="font-titre text-2xl font-bold tracking-tight sm:text-3xl">{t(e.titre)}</h3>
            <p className="mt-3 max-w-prose text-pretty text-lg">{t(e.texte)}</p>
            {e.lignes.length ? <ul className="mt-6 divide-y divide-slate-200 rounded-2xl bg-white px-4">
              {e.lignes.map(({ icone: Icone, titre, detail, note }) => (
                <li className="flex items-center gap-3.5 py-3" key={titre}>
                  <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700">
                    <Icone className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t(titre)}</span>
                    <span className="block text-sm text-slate-700">{t(detail)}</span>
                  </span>
                  {note ? <span className="font-titre text-xl font-bold">{t(note)}</span> : null}
                </li>
              ))}
            </ul> : null}
          </div>
          {e.photo ? (
            <div className="relative -order-1 h-60 lg:order-none lg:h-auto lg:min-h-[30rem]">
              <Image alt="" className={`object-cover ${e.cadrage}`} fill sizes="(min-width: 1024px) 40rem, 100vw" src={`/photos/${e.photo}.webp`} />
            </div>
          ) : (
            <div className="-order-1 flex items-end justify-center pt-8 lg:order-none lg:min-h-[30rem]">
              <Etudiante className="w-72 sm:w-96 lg:w-[28rem]" />
            </div>
          )}
        </div>
      ))}
    </>
  );
}
