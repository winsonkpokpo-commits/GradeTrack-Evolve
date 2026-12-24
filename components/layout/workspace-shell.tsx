"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { CircleHelp,
  Building2,
  GraduationCap,
  LogOut,
  Menu,
  MessageCircle,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from "lucide-react";

import { InstallerApp } from "@/components/app/installer-app";
import { logout } from "@/lib/actions/auth";
import type { UserRole } from "@/lib/auth";
import {
  fetchInvitationsScolaires,
  fetchLiaisonsScolaires,
  type LiaisonScolaire,
} from "@/lib/api/ecole";
import {
  lienBarre,
  StudentNavigation,
  StudentTabBar,
  type StudentPage,
} from "@/components/dashboard/student-navigation";
import { useNonLus } from "@/components/messagerie/non-lus";
import { Logo } from "@/components/ui/logo";
import { CommandPalette } from "@/components/layout/command-palette";
import { boutonPrincipal } from "@/components/ui/boutons";
import { SchoolRealtimeListener } from "@/components/realtime/school-realtime-listener";

type WorkspaceShellProps = {
  title: string;
  subtitle?: string;
  role: UserRole;
  roleLabel: string;
  userEmail?: string;
  currentStudentPage?: StudentPage;
  hideSidebarNav?: boolean;
  quickActionHref?: string;
  quickActionLabel?: string;
  /** La page montre elle-même son titre, dans une photo d’accueil. */
  sansEntete?: boolean;
  children: ReactNode;
};

type SecondaryNavLink = {
  href: string;
  label: string;
  icon: typeof Building2;
};

function getSecondaryNavLinks(role: UserRole): SecondaryNavLink[] {
  if (role === "admin_etablissement") {
    return [
      { href: "/administration", label: "Mon école", icon: Building2 },
      { href: "/ecole", label: "Inviter des élèves", icon: GraduationCap },
    ];
  }
  if (role === "professeur") {
    return [
      { href: "/classe", label: "Mes classes", icon: Users },
      { href: "/classe/messages", label: "Messages", icon: MessageCircle },
      { href: "/ecole", label: "Inviter des élèves", icon: GraduationCap },
    ];
  }
  if (role === "parent") {
    return [
      { href: "/suivi", label: "Mon enfant", icon: Users },
      { href: "/suivi/messages", label: "Messages", icon: MessageCircle },
    ];
  }
  if (role === "admin_systeme") {
    return [{ href: "/admin", label: "Supervision", icon: ShieldCheck }];
  }
  return [];
}

function getInitials(email?: string): string {
  if (!email) return "GT";
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase() || "GT";
}

export function WorkspaceShell({
  title,
  subtitle,
  role,
  roleLabel,
  userEmail,
  currentStudentPage,
  hideSidebarNav = false,
  quickActionHref,
  quickActionLabel,
  sansEntete = false,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const barreEleve = role === "eleve" && !hideSidebarNav && Boolean(currentStudentPage);
  const menu = useRef<HTMLDialogElement>(null);
  const ouvrirMenu = () => menu.current?.showModal();
  const fermerMenu = () => menu.current?.close();
  const [activeLinks, setActiveLinks] = useState<LiaisonScolaire[]>([]);
  const [pendingInvites, setPendingInvites] = useState(0);

  useEffect(() => {
    menu.current?.close();
  }, [pathname]);

  useEffect(() => {
    if (role !== "eleve" || hideSidebarNav) return;
    let actif = true;
    Promise.all([
      fetchLiaisonsScolaires().catch(() => [] as LiaisonScolaire[]),
      fetchInvitationsScolaires().catch(() => []),
    ]).then(([liaisons, invitations]) => {
      if (!actif) return;
      setActiveLinks(liaisons.filter((l) => l.statut === "actif"));
      setPendingInvites(
        invitations.filter((inv) => inv.statut === "en_attente").length,
      );
    });
    return () => {
      actif = false;
    };
  }, [role, hideSidebarNav]);

  const nonLus = useNonLus((role === "professeur" || role === "parent") && !hideSidebarNav);
  const secondaryLinks = getSecondaryNavLinks(role);
  const isSchoolMode = activeLinks.length > 0;
  const accueil = role === "eleve" && !hideSidebarNav ? "/dashboard" : "/";
  const pastilleNonLus = nonLus ? (
    <span className="rounded-full bg-sable px-2 text-xs font-bold leading-5 text-indigo-900">
      {nonLus} <span className="sr-only">non lu{nonLus > 1 ? "s" : ""}</span>
    </span>
  ) : null;

  return (
    <div className="min-h-screen bg-white text-indigo-900">
      <header className="sticky top-2 z-20 mx-auto mt-2 w-[min(77.5rem,100%-1.5rem)] sm:top-3 sm:mt-3 sm:w-[min(77.5rem,100%-2.5rem)]">
        <div className="flex items-center gap-2 rounded-2xl bg-white py-2 pl-3 pr-2 shadow-[0_12px_32px_-12px_rgb(13_31_60/0.35)] ring-1 ring-indigo-900/5 sm:pl-4">
          <Link
            className="mr-auto rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-700"
            href={accueil}
          >
            <Logo />
          </Link>
          <div className="hidden lg:block">
            {hideSidebarNav ? null : role === "eleve" && currentStudentPage ? (
              <StudentNavigation currentPage={currentStudentPage} pendingInvitationsCount={pendingInvites} variant="barre" />
            ) : secondaryLinks.length > 0 ? (
              <nav aria-label="Navigation principale">
                <ul className="flex gap-1">
                  {secondaryLinks.map(({ href, label }) => (
                    <li key={href}>
                      <Link aria-current={pathname === href ? "page" : undefined} className={lienBarre} href={href}>
                        {label}
                        {href.endsWith("/messages") ? pastilleNonLus : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
          </div>
          <CommandPalette role={role} />
          <button
            aria-haspopup="dialog"
            aria-label="Menu et compte"
            className="inline-flex h-11 min-w-11 items-center justify-center rounded-xl bg-indigo-900 text-sm font-bold text-white transition-colors hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
            onClick={ouvrirMenu}
            type="button"
          >
            <Menu aria-hidden="true" className="h-5 w-5 lg:hidden" />
            <span aria-hidden="true" className="hidden lg:inline">
              {getInitials(userEmail)}
            </span>
          </button>
        </div>
      </header>

      <dialog
        aria-label="Menu et compte"
        className="modern-dialog menu-lateral my-0 ml-auto mr-0 h-dvh max-h-none w-80 max-w-[88vw] overflow-y-auto bg-indigo-950 p-0 text-white shadow-2xl"
        onClick={(e) => {
          if (e.target === e.currentTarget) fermerMenu();
        }}
        ref={menu}
      >
        <div className="flex min-h-full flex-col gap-6 p-4">
          <div className="flex items-center justify-between">
            <Logo clair />
            <button
              aria-label="Fermer le menu"
              className="grid h-11 w-11 place-items-center rounded-xl text-indigo-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              onClick={fermerMenu}
              type="button"
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>

          <div className="rounded-2xl bg-white/10 p-4">
            <p className="font-bold">{roleLabel}</p>
            {role === "eleve" && !hideSidebarNav ? (
              <p className="mt-0.5 text-sm text-indigo-100">
                {isSchoolMode
                  ? `${activeLinks[0].etablissement_nom}${activeLinks[0].classe_nom ? `, ${activeLinks[0].classe_nom}` : ""}`
                  : "Sans école pour l’instant"}
              </p>
            ) : null}
            {pendingInvites > 0 ? (
              <Link
                className="mt-3 flex min-h-11 items-center gap-2 rounded-xl bg-sable px-3 text-sm font-bold text-indigo-900 hover:bg-white"
                href="/ecole"
              >
                <Sparkles aria-hidden="true" className="h-4 w-4 shrink-0" />
                {pendingInvites} invitation{pendingInvites > 1 ? "s" : ""} en attente
              </Link>
            ) : null}
          </div>

          {hideSidebarNav ? null : role === "eleve" && currentStudentPage ? (
            <StudentNavigation
              currentPage={currentStudentPage}
              onNavigate={fermerMenu}
              pendingInvitationsCount={pendingInvites}
              variant="sidebar"
            />
          ) : secondaryLinks.length > 0 ? (
            <nav aria-label="Toutes les pages">
              <ul className="space-y-1">
                {secondaryLinks.map(({ href, label, icon: Icon }) => (
                  <li key={href}>
                    <Link
                      aria-current={pathname === href ? "page" : undefined}
                      className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium text-indigo-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white aria-[current=page]:bg-white aria-[current=page]:font-bold aria-[current=page]:text-indigo-950"
                      href={href}
                      onClick={fermerMenu}
                    >
                      <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                      <span className="flex-1">{label}</span>
                      {href.endsWith("/messages") ? pastilleNonLus : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}

          <div className="mt-auto space-y-2 border-t border-white/15 pt-4">
            <InstallerApp />
            <Link
              className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium text-indigo-100 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              href="/questions"
              onClick={fermerMenu}
            >
              <CircleHelp aria-hidden="true" className="h-5 w-5 shrink-0" />
              Questions fréquentes
            </Link>
            <Link
              className="flex min-h-12 items-center gap-3 rounded-xl p-2 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
              href="/compte"
              onClick={fermerMenu}
            >
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15 text-sm font-bold">
                {getInitials(userEmail)}
              </span>
              <span className="min-w-0">
                <span className="block font-bold">Mon compte</span>
                <span className="block truncate text-sm text-indigo-100">{userEmail ?? "Compte connecté"}</span>
              </span>
            </Link>
            <form action={logout}>
              <button
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/30 font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                type="submit"
              >
                <LogOut aria-hidden="true" className="h-4 w-4" />
                Se déconnecter
              </button>
            </form>
          </div>
        </div>
      </dialog>

      <main
        className={`mx-auto w-[min(77.5rem,100%-1.5rem)] pt-6 sm:w-[min(77.5rem,100%-2.5rem)] ${
          barreEleve ? "pb-28 lg:pb-16" : "pb-16"
        }`}
      >
        {sansEntete ? null : (
          <div className="mb-7 mt-2 flex flex-wrap items-end justify-between gap-4 sm:mt-5">
            <div className="min-w-0">
              <h1 className="text-3xl font-bold leading-tight sm:text-5xl">{title}</h1>
              {subtitle ? <p className="mt-2 max-w-prose text-pretty text-slate-700 sm:text-lg">{subtitle}</p> : null}
            </div>
            {quickActionHref && quickActionLabel && !isSchoolMode ? (
              <Link className={boutonPrincipal} href={quickActionHref}>
                <Plus aria-hidden="true" className="h-4 w-4" />
                {quickActionLabel}
              </Link>
            ) : null}
          </div>
        )}
        {children}
      </main>
      {barreEleve && currentStudentPage ? <StudentTabBar currentPage={currentStudentPage} onMore={ouvrirMenu} /> : null}
      <SchoolRealtimeListener enabled={role === "eleve" && !hideSidebarNav} />
    </div>
  );
}
