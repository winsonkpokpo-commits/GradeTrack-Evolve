"use client";

import { useEffect, useState } from "react";
import { Bell, X } from "lucide-react";

import { emettreMiseAJourNotes } from "@/lib/api/notes";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/langue/contexte";

type SchoolRealtimeListenerProps = {
  enabled: boolean;
  onInvitationUpdate?: () => void;
};

export function SchoolRealtimeListener({
  enabled,
  onInvitationUpdate,
}: SchoolRealtimeListenerProps) {
  const t = useT();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let supabase: ReturnType<typeof createClient>;
    try {
      supabase = createClient();
    } catch {
      return;
    }

    if (typeof (supabase as { channel?: unknown }).channel !== "function") {
      return;
    }

    const channel = supabase
      .channel("gradetrack-phase7-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "note" },
        () => {
          emettreMiseAJourNotes();
          setToast(t("Vos notes ont été actualisées en temps réel."));
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "emploi_du_temps" },
        () => {
          setToast(t("L’emploi du temps scolaire officiel a été mis à jour."));
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "invitation_eleve_etablissement",
        },
        () => {
          onInvitationUpdate?.();
          setToast(t("Nouvelle mise à jour concernant vos invitations scolaires."));
        },
      )
      .subscribe();

    return () => {
      if (typeof (supabase as { removeChannel?: unknown }).removeChannel === "function") {
        void supabase.removeChannel(channel);
      }
    };
  }, [enabled, onInvitationUpdate, t]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-2xl border border-cyan-500/30 bg-slate-950 px-4 py-3 text-xs font-medium text-white shadow-2xl"
    >
      <Bell className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden="true" />
      <span className="flex-1">{toast}</span>
      <button
        type="button"
        onClick={() => setToast(null)}
        aria-label={t("Fermer la notification")}
        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
