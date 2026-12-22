"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarClock,
  Command,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  NotebookPen,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import type { UserRole } from "@/lib/auth";

export type CommandItem = {
  id: string;
  label: string;
  description: string;
  href: string;
  section: string;
  keywords: string;
  icon: typeof BarChart3;
};

function itemsForRole(role: UserRole): CommandItem[] {
  if (role === "eleve") {
    return [
      {
        id: "nav-dashboard",
        label: "Ma progression",
        description: "Vue d’ensemble, graphiques, simulateur et recommandations",
        href: "/dashboard",
        section: "Navigation",
        keywords: "dashboard progression moyenne graphique simulateur ia",
        icon: BarChart3,
      },
      {
        id: "nav-notes",
        label: "Mes notes",
        description: "Consulter, filtrer, saisir et exporter vos évaluations",
        href: "/dashboard/notes",
        section: "Navigation",
        keywords: "notes saisir ajouter csv pdf bulletin",
        icon: FileSpreadsheet,
      },
      {
        id: "nav-planification",
        label: "Planification",
        description: "Disponibilités hebdomadaires, plans d’étude et séances",
        href: "/dashboard/planification",
        section: "Navigation",
        keywords: "planification agenda creneaux seances revisions",
        icon: CalendarClock,
      },
      {
        id: "nav-ressources",
        label: "Ressources extrascolaires",
        description: "Catalogue filtrable par thème et avis utiles",
        href: "/dashboard/ressources",
        section: "Navigation",
        keywords: "ressources cours exercices liens themes",
        icon: BookOpen,
      },
      {
        id: "nav-carnets",
        label: "Mes carnets",
        description: "Cours, liens et PDF par chapitre, recherche dans le texte",
        href: "/dashboard/carnets",
        section: "Navigation",
        keywords: "carnet notebook cours pdf sources recherche notes",
        icon: NotebookPen,
      },
      {
        id: "nav-revisions",
        label: "Révisions du jour",
        description: "Fiches à revoir aujourd’hui dans tous vos carnets",
        href: "/dashboard/revisions",
        section: "Navigation",
        keywords: "revision fiches flashcards memoriser quiz repetition",
        icon: Layers,
      },
      {
        id: "nav-ecole",
        label: "Mon école & consentement",
        description: "Invitations scolaires et liaisons actives",
        href: "/ecole",
        section: "Établissement",
        keywords: "ecole invitation consentement liaison classe",
        icon: GraduationCap,
      },
    ];
  }

  if (role === "admin_etablissement") {
    return [
      {
        id: "nav-admin-etab",
        label: "Administration établissement",
        description: "Examiner les demandes d’accès administrateur",
        href: "/administration",
        section: "Établissement",
        keywords: "administration demandes acces approbation",
        icon: Building2,
      },
      {
        id: "nav-ecole",
        label: "Invitations et liaisons scolaires",
        description: "Inviter des élèves et gérer les liaisons actives",
        href: "/ecole",
        section: "Scolarité",
        keywords: "ecole invitations classes liaisons elever revoquer",
        icon: GraduationCap,
      },
    ];
  }

  if (role === "professeur") {
    return [
      {
        id: "nav-classe",
        label: "Espace professeur",
        description: "Vue d’ensemble des classes et suivi pédagogique",
        href: "/classe",
        section: "Navigation",
        keywords: "classe professeur accueil",
        icon: Users,
      },
      {
        id: "nav-ecole",
        label: "Gestion scolaire",
        description: "Envoyer des invitations et suivre le consentement",
        href: "/ecole",
        section: "Scolarité",
        keywords: "ecole invitations liaisons classes",
        icon: GraduationCap,
      },
    ];
  }

  if (role === "parent") {
    return [
      {
        id: "nav-suivi",
        label: "Suivi de mon enfant",
        description: "Tableau de bord parent",
        href: "/suivi",
        section: "Navigation",
        keywords: "parent suivi enfant resultats",
        icon: Users,
      },
    ];
  }

  return [
    {
      id: "nav-admin-sys",
      label: "Administration système",
      description: "Supervision globale de la plateforme",
      href: "/admin",
      section: "Système",
      keywords: "admin systeme supervision",
      icon: ShieldCheck,
    },
  ];
}

export function CommandPalette({ role }: { role: UserRole }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo(() => itemsForRole(role), [role]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q),
    );
  }, [items, query]);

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
        aria-label="Ouvrir la recherche rapide"
        className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 text-xs font-medium text-slate-500 transition hover:border-slate-300 hover:bg-white hover:text-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        <Search className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        <span className="hidden sm:inline">Accès rapide…</span>
        <kbd className="hidden items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-500 sm:inline-flex">
          <Command className="h-2.5 w-2.5" aria-hidden="true" />K
        </kbd>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/55 p-4 pt-16 backdrop-blur-sm sm:pt-24"
          role="dialog"
          aria-modal="true"
          aria-label="Palette de commandes"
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
                placeholder="Aller à une page ou fonctionnalité…"
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer la recherche rapide"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-slate-500">
                  Aucun résultat pour « {query} ».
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
              <span>↑↓ Naviguer · Entrée Ouvrir</span>
              <span>Échap Fermer</span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
