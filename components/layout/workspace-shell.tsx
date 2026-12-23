"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Building2,
  ChevronLeft,
  ChevronRight,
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

import { logout } from "@/lib/actions/auth";
import type { UserRole } from "@/lib/auth";
import {
  fetchInvitationsScolaires,
  fetchLiaisonsScolaires,
  type LiaisonScolaire,
} from "@/lib/api/ecole";
import {
  StudentNavigation,
  StudentTabBar,
  type StudentPage,
} from "@/components/dashboard/student-navigation";
import { useNonLus } from "@/components/messagerie/non-lus";
import { CommandPalette } from "@/components/layout/command-palette";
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
      { href: "/administration", label: "Demandes d’accès", icon: Building2 },
      { href: "/ecole", label: "Invitations & liaisons", icon: GraduationCap },
    ];
  }
  if (role === "professeur") {
    return [
      { href: "/classe", label: "Espace professeur", icon: Users },
      { href: "/classe/messages", label: "Messages", icon: MessageCircle },
      { href: "/ecole", label: "Gestion scolaire", icon: GraduationCap },
    ];
  }
  if (role === "parent") {
    return [
      { href: "/suivi", label: "Suivi enfant", icon: Users },
      { href: "/suivi/messages", label: "Messages", icon: MessageCircle },
    ];
  }
  if (role === "admin_systeme") {
    return [{ href: "/admin", label: "Supervision système", icon: ShieldCheck }];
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
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const barreEleve = role === "eleve" && !hideSidebarNav && Boolean(currentStudentPage);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeLinks, setActiveLinks] = useState<LiaisonScolaire[]>([]);
  const [pendingInvites, setPendingInvites] = useState(0);

  useEffect(() => {
    setMobileOpen(false);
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

  function renderSidebarContent(isMobile: boolean) {
    const isCompact = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col justify-between bg-slate-950 text-slate-200">
        <div className="space-y-6 p-4">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2">
            <Link
              href={role === "eleve" && !hideSidebarNav ? "/dashboard" : "/"}
              className={`flex items-center gap-3 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400 ${
                isCompact ? "mx-auto" : ""
              }`}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-cyan-500 text-xs font-extrabold tracking-tight text-white shadow-md shadow-indigo-950/60">
                GT
              </span>
              {!isCompact ? (
                <span className="min-w-0">
                  <span className="block text-sm font-bold tracking-tight text-white">
                    GradeTrack
                  </span>
                  <span className="block text-xs font-medium text-cyan-300/80">
                    Evolve
                  </span>
                </span>
              ) : null}
            </Link>

            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Fermer le menu"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed((prev) => !prev)}
                aria-label={
                  collapsed
                    ? "Déplier la barre latérale"
                    : "Réduire la barre latérale"
                }
                className="hidden rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white lg:inline-flex"
              >
                {collapsed ? (
                  <ChevronRight className="h-4 w-4" />
                ) : (
                  <ChevronLeft className="h-4 w-4" />
                )}
              </button>
            )}
          </div>

          {/* Role / Mode status pill */}
          {!isCompact ? (
            <div className="rounded-xl border border-slate-800/90 bg-slate-900/75 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {roleLabel}
                </span>
                {role === "eleve" && !hideSidebarNav ? (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
                      isSchoolMode
                        ? "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/30"
                        : "bg-indigo-500/15 text-indigo-200 ring-1 ring-indigo-400/30"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isSchoolMode ? "bg-cyan-400" : "bg-indigo-400"
                      }`}
                    />
                    {isSchoolMode ? "Mode école" : "Autonome"}
                  </span>
                ) : null}
              </div>
              {role === "eleve" && !hideSidebarNav && isSchoolMode ? (
                <p className="mt-1.5 truncate text-xs text-slate-300">
                  {activeLinks[0].etablissement_nom}
                  {activeLinks[0].classe_nom ? ` · ${activeLinks[0].classe_nom}` : ""}
                </p>
              ) : null}
              {role === "eleve" && !hideSidebarNav && pendingInvites > 0 ? (
                <Link
                  href="/ecole"
                  className="mt-2 flex items-center gap-1.5 rounded-lg bg-cyan-500/15 px-2.5 py-1.5 text-xs font-medium text-cyan-200 transition hover:bg-cyan-500/25"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {pendingInvites} invitation{pendingInvites > 1 ? "s" : ""} en attente
                  </span>
                </Link>
              ) : null}
            </div>
          ) : null}

          {/* Navigation */}
          {!hideSidebarNav ? (
            role === "eleve" && currentStudentPage ? (
              <StudentNavigation
                currentPage={currentStudentPage}
                variant="sidebar"
                collapsed={isCompact}
                pendingInvitationsCount={pendingInvites}
                onNavigate={() => setMobileOpen(false)}
              />
            ) : secondaryLinks.length > 0 ? (
              <nav aria-label="Navigation principale">
                <ul className="space-y-1">
                  {secondaryLinks.map(({ href, label, icon: Icon }) => {
                    const current = pathname === href;
                    return (
                      <li key={href}>
                        <Link
                          href={href}
                          onClick={() => setMobileOpen(false)}
                          aria-current={current ? "page" : undefined}
                          title={isCompact ? label : undefined}
                          className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all ${
                            isCompact ? "justify-center px-2" : ""
                          } ${
                            current
                              ? "bg-indigo-600 font-semibold text-white shadow-sm shadow-indigo-950/50"
                              : "font-medium text-slate-300 hover:bg-slate-800/80 hover:text-white"
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              current
                                ? "text-cyan-200"
                                : "text-slate-400 group-hover:text-slate-200"
                            }`}
                            aria-hidden="true"
                          />
                          {!isCompact ? <span className="truncate">{label}</span> : null}
                          {nonLus && href.endsWith("/messages") ? (
                            <span className="ml-auto rounded-full bg-cyan-300 px-2 py-0.5 text-xs font-bold text-slate-950">
                              {nonLus}{" "}
                              <span className="sr-only">non lu{nonLus > 1 ? "s" : ""}</span>
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            ) : null
          ) : null}
        </div>

        {/* Footer User & Logout */}
        <div className="border-t border-slate-800/90 p-4">
          <div
            className={`flex items-center gap-3 ${
              isCompact ? "flex-col justify-center" : "justify-between"
            }`}
          >
            <Link
              href="/compte"
              className="flex min-w-0 items-center gap-2.5 rounded-lg p-1 transition hover:bg-slate-800/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400"
            >
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white ring-2 ring-slate-800"
              >
                {getInitials(userEmail)}
              </span>
              {!isCompact ? (
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-white">
                    {userEmail ?? "Compte connecté"}
                  </span>
                  <span className="block truncate text-xs text-slate-400">{roleLabel} · Mon compte</span>
                </span>
              ) : (
                <span className="sr-only">Mon compte</span>
              )}
            </Link>

            <form action={logout}>
              <button
                type="submit"
                title="Se déconnecter"
                aria-label="Se déconnecter"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-2.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-400"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {!isCompact ? <span className="sr-only">Se déconnecter</span> : null}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100/70">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden border-r border-slate-800 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block transition-all duration-200 ${
          collapsed ? "lg:w-20" : "lg:w-64"
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] shadow-2xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div
        className={`flex min-h-screen flex-col transition-all duration-200 ${
          collapsed ? "lg:pl-20" : "lg:pl-64"
        }`}
      >
        {/* Topbar */}
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Ouvrir le menu de navigation"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-balance text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  {title}
                </h1>
                {subtitle ? (
                  <p className="truncate text-xs text-slate-500">{subtitle}</p>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              <CommandPalette role={role} />
              {quickActionHref && quickActionLabel && !isSchoolMode ? (
                <Link
                  href={quickActionHref}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{quickActionLabel}</span>
                </Link>
              ) : null}
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main
          className={`mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 ${
            barreEleve ? "pb-28 lg:pb-6" : ""
          }`}
        >
          {children}
        </main>
        {barreEleve && currentStudentPage ? (
          <StudentTabBar currentPage={currentStudentPage} onMore={() => setMobileOpen(true)} />
        ) : null}
        <SchoolRealtimeListener enabled={role === "eleve" && !hideSidebarNav} />
      </div>
    </div>
  );
}
