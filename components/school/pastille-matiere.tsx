import {
  BookText, Calculator, Dumbbell, FlaskConical, Globe2, Languages, Laptop, Leaf, Lightbulb, NotebookPen, Scale,
  type LucideIcon,
} from "lucide-react";

type Style = { icone: LucideIcon; plein: string; doux: string; photo?: string };

/** Une icône et une couleur par matière, les mêmes partout. Le nom reste toujours écrit à côté. */
const STYLES: [RegExp, Style][] = [
  [/math/, { icone: Calculator, plein: "bg-blue-700", doux: "border-blue-700 bg-blue-50", photo: "maths" }],
  [/physi|chimi|\bpct\b/, { icone: FlaskConical, plein: "bg-violet-700", doux: "border-violet-700 bg-violet-50", photo: "pct" }],
  [/\bsvt\b|vie et|biolog/, { icone: Leaf, plein: "bg-emerald-700", doux: "border-emerald-700 bg-emerald-50", photo: "svt" }],
  [/fran[cç]ais|lecture|communication|litt/, { icone: BookText, plein: "bg-rose-700", doux: "border-rose-700 bg-rose-50", photo: "fr" }],
  [/anglais|allemand|espagnol|langue/, { icone: Languages, plein: "bg-amber-700", doux: "border-amber-700 bg-amber-50", photo: "ang" }],
  [/hist|g[eé]o/, { icone: Globe2, plein: "bg-orange-700", doux: "border-orange-700 bg-orange-50", photo: "hg" }],
  [/philo/, { icone: Lightbulb, plein: "bg-fuchsia-700", doux: "border-fuchsia-700 bg-fuchsia-50" }],
  [/\beps\b|sport|physique et sportive/, { icone: Dumbbell, plein: "bg-teal-700", doux: "border-teal-700 bg-teal-50" }],
  [/info|num[eé]ri/, { icone: Laptop, plein: "bg-cyan-700", doux: "border-cyan-700 bg-cyan-50" }],
  [/[eé]conom|droit|compta/, { icone: Scale, plein: "bg-lime-800", doux: "border-lime-800 bg-lime-50" }],
];
const AUTRE: Style = { icone: NotebookPen, plein: "bg-slate-700", doux: "border-slate-700 bg-slate-50" };

export function styleMatiere(nom: string): Style {
  const cle = nom.toLocaleLowerCase("fr");
  // « Éducation physique et sportive » contient aussi « physique ».
  if (/sporti/.test(cle)) return STYLES[7][1];
  return STYLES.find(([motif]) => motif.test(cle))?.[1] ?? AUTRE;
}

export function PastilleMatiere({ nom, petite = false }: { nom: string; petite?: boolean }) {
  const { icone: Icone, plein } = styleMatiere(nom);
  return (
    <span
      aria-hidden="true"
      className={`inline-grid shrink-0 place-items-center text-white ${plein} ${petite ? "h-6 w-6 rounded-md" : "h-10 w-10 rounded-xl"}`}
    >
      <Icone className={petite ? "h-3.5 w-3.5" : "h-5 w-5"} />
    </span>
  );
}
