"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  GraduationCap,
  HandHeart,
  Layers,
  NotebookPen,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import type { UserRole } from "@/lib/auth";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

export type CommandItem = {
  id: string;
  label: string;
  description: string;
  href: string;
  section: string;
  keywords: string;
  icon: typeof BarChart3;
};

function itemsForRole(t: Traducteur, role: UserRole): CommandItem[] {
  if (role === "eleve") {
    return [
      {
        id: "nav-dashboard",
        label: t("Ma progression"),
        description: t("Vue d’ensemble, graphiques, simulateur et conseils"),
        href: "/dashboard",
        section: t("Navigation"),
        keywords: t("dashboard progression moyenne graphique simulateur ia"),
        icon: BarChart3,
      },
      {
        id: "nav-notes",
        label: t("Mes notes"),
        description: t("Consulter, filtrer, saisir et exporter vos évaluations"),
        href: "/dashboard/notes",
        section: t("Navigation"),
        keywords: t("notes saisir ajouter csv pdf bulletin"),
        icon: FileSpreadsheet,
      },
      {
        id: "nav-planification",
        label: t("Planification"),
        description: t("Disponibilités hebdomadaires, plans d’étude et séances"),
        href: "/dashboard/planification",
        section: t("Navigation"),
        keywords: t("planification agenda creneaux seances revisions"),
        icon: CalendarClock,
      },
      {
        id: "nav-ressources",
        label: t("Ressources extrascolaires"),
        description: t("Catalogue filtrable par thème et avis utiles"),
        href: "/dashboard/ressources",
        section: t("Navigation"),
        keywords: t("ressources cours exercices liens themes"),
        icon: BookOpen,
      },
      {
        id: "nav-carnets",
        label: t("Mes carnets"),
        description: t("Cours, liens et PDF par chapitre, recherche dans le texte"),
        href: "/dashboard/carnets",
        section: t("Navigation"),
        keywords: t("carnet notebook cours pdf sources recherche notes"),
        icon: NotebookPen,
      },
      {
        id: "nav-revisions",
        label: t("Révisions du jour"),
        description: t("Fiches à revoir aujourd’hui dans tous vos carnets"),
        href: "/dashboard/revisions",
        section: t("Navigation"),
        keywords: t("revision fiches flashcards memoriser quiz repetition"),
        icon: Layers,
      },
      {
        id: "nav-ecole",
        label: t("Mon école & consentement"),
        description: t("Invitations scolaires et liaisons actives"),
        href: "/ecole",
        section: t("Établissement"),
        keywords: t("ecole invitation consentement liaison classe"),
        icon: GraduationCap,
      },
      {
        id: "nav-entraide",
        label: t("Entraide de la classe"),
        description: t("Posez une question, aidez un camarade."),
        href: "/ecole/entraide",
        section: t("Établissement"),
        keywords: t("entraide question aide camarade reponse"),
        icon: HandHeart,
      },
    ];
  }

  if (role === "admin_etablissement") {
    return [
      {
        id: "nav-admin-etab",
        label: t("Administration établissement"),
        description: t("Examiner les demandes d’accès administrateur"),
        href: "/administration",
        section: t("Établissement"),
        keywords: t("administration demandes acces approbation"),
        icon: Building2,
      },
      {
        id: "nav-ecole",
        label: t("Invitations et liaisons scolaires"),
        description: t("Inviter des élèves et gérer les liaisons actives"),
        href: "/ecole",
        section: t("Scolarité"),
        keywords: t("ecole invitations classes liaisons elever revoquer"),
        icon: GraduationCap,
      },
    ];
  }

  if (role === "professeur") {
    return [
      {
        id: "nav-classe",
        label: t("Mes classes"),
        description: t("Vue d’ensemble des classes et suivi pédagogique"),
        href: "/classe",
        section: t("Navigation"),
        keywords: t("classe professeur accueil"),
        icon: Users,
      },
      {
        id: "nav-ecole",
        label: t("Inviter des élèves"),
        description: t("Envoyer des invitations et suivre le consentement"),
        href: "/ecole",
        section: t("Scolarité"),
        keywords: t("ecole invitations liaisons classes"),
        icon: GraduationCap,
      },
    ];
  }

  if (role === "parent") {
    return [
      {
        id: "nav-suivi",
        label: t("Suivi de mon enfant"),
        description: t("Tableau de bord parent"),
        href: "/suivi",
        section: t("Navigation"),
        keywords: t("parent suivi enfant resultats"),
        icon: Users,
      },
    ];
  }

  return [
    {
      id: "nav-admin-sys",
      label: t("Administration système"),
      description: t("Supervision globale de la plateforme"),
      href: "/admin",
      section: t("Système"),
      keywords: t("admin systeme supervision"),
      icon: ShieldCheck,
    },
  ];
}

export function CommandPalette({ role }: { role: UserRole }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => itemsForRole(t, role), [role, t]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    const pages = items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q),
    );
    if (role !== "eleve" || q.length < 2) return pages;
    const texte = query.trim().slice(0, 100);
    return [
      ...pages,
      {
        id: "recherche-partout",
        label: t("Chercher « {0} »", texte),
        description: t("Dans vos cours et les ressources"),
        href: `/dashboard/ressources?${new URLSearchParams({ q: texte })}`,
        section: t("Navigation"),
        keywords: "",
        icon: Search,
      },
    ];
  }, [items, query, role, t]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      const frame = requestAnimationFrame(() => inputRef.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [open]);

  function navigateTo(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("Ouvrir la recherche rapide")}
        title={t("Recherche rapide (Ctrl + K)")}
        className="grid h-11 w-11 place-items-center rounded-xl text-slate-700 transition-colors hover:bg-indigo-50 hover:text-indigo-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        <Search className="h-5 w-5" aria-hidden="true" />
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 p-4 pt-16 backdrop-blur-sm sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label={t("Palette de commandes")}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-lg animate-fade-in overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setOpen(false);
                  } else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSelectedIndex((i) =>
                      filtered.length === 0 ? 0 : (i + 1) % filtered.length,
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSelectedIndex((i) =>
                      filtered.length === 0
                        ? 0
                        : (i - 1 + filtered.length) % filtered.length,
                    );
                  } else if (e.key === "Enter" && filtered[selectedIndex]) {
                    e.preventDefault();
                    navigateTo(filtered[selectedIndex].href);
                  }
                }}
                placeholder={role === "eleve" ? t("Une page, un cours, un thème…") : t("Aller à une page ou fonctionnalité…")}
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={t("Fermer la recherche rapide")}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-slate-500">
                  {t("Aucun résultat pour « {0} ».", query)}
                </p>
              ) : (
                <ul className="space-y-1">
                  {filtered.map((item, idx) => {
                    const Icon = item.icon;
                    const active = idx === selectedIndex;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => navigateTo(item.href)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            active
                              ? "bg-indigo-50 text-indigo-950"
                              : "text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                              active
                                ? "border-indigo-200 bg-indigo-600 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-500"
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold">
                              {item.label}
                            </span>
                            <span className="block truncate text-xs text-slate-500">
                              {item.description}
                            </span>
                          </span>
                          <ArrowRight
                            className={`h-4 w-4 shrink-0 transition ${
                              active ? "text-indigo-600 opacity-100" : "opacity-0"
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-500">
              <span>{t("↑↓ Naviguer · Entrée Ouvrir")}</span>
              <span>{t("Échap Fermer")}</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
