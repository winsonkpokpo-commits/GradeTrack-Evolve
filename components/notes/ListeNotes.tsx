"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  LayoutGrid,
  Printer,
  Search,
  Table2,
  Trash2,
} from "lucide-react";

import { boutonErreur } from "@/components/ui/boutons";
import {
  fetchMatieres,
  fetchNotes,
  fetchTrimestres,
  supprimerNote,
  souscrireAuxMisesAJourNotes,
  type FiltresNotes,
  type MatiereOption,
  type NoteDetail,
  type TrimestreOption,
} from "@/lib/api/notes";
import { fetchLiaisonsScolaires } from "@/lib/api/ecole";
import { fetchNotesProvenance } from "@/lib/api/provenance";
import { construireCsvNotes } from "@/lib/notes/exports";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";

const formatDate = parLocale((locale) => new Intl.DateTimeFormat(locale, {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
}));

const formatNombre = parLocale((locale) => new Intl.NumberFormat(locale, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}));

type TriNotes = "date_desc" | "note_desc" | "note_asc" | "matiere_asc";

function badgeNoteColor(valeur: number): string {
  if (valeur >= 16) return "bg-sauge text-sauge-fonce";
  if (valeur >= 12) return "bg-indigo-100 text-indigo-900";
  if (valeur >= 10) return "bg-slate-100 text-slate-700 ring-1 ring-slate-200";
  return "bg-sable text-indigo-900";
}

/**
 * Liste des notes de l'élève connecté, avec recherche, tri, vue groupée et exports.
 */
export function ListeNotes() {
  const t = useT();
  const [matieres, setMatieres] = useState<MatiereOption[]>([]);
  const [trimestres, setTrimestres] = useState<TrimestreOption[]>([]);
  const [notes, setNotes] = useState<NoteDetail[]>([]);
  const [provenances, setProvenances] = useState<Record<string, string>>({});
  const [liaisonScolaireActive, setLiaisonScolaireActive] = useState(false);

  const [filtreMatiereId, setFiltreMatiereId] = useState("");
  const [filtreTrimestreId, setFiltreTrimestreId] = useState("");
  const [rechercheTexte, setRechercheTexte] = useState("");
  const [tri, setTri] = useState<TriNotes>("date_desc");
  const [vue, setVue] = useState<"tableau" | "matieres">("tableau");

  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [noteASupprimer, setNoteASupprimer] = useState<NoteDetail | null>(null);
  const [suppressionEnCours, setSuppressionEnCours] = useState(false);
  const [erreurSuppression, setErreurSuppression] = useState<string | null>(
    null,
  );
  const dialogueSuppression = useRef<HTMLDialogElement>(null);

  const chargerMenus = useCallback(async () => {
    try {
      const [matieresChargees, trimestresCharges, liaisons] = await Promise.all([
        fetchMatieres(),
        fetchTrimestres(),
        fetchLiaisonsScolaires(),
      ]);
      setMatieres(matieresChargees);
      setTrimestres(trimestresCharges);
      // Après un passage trimestres / semestres, la période filtrée n'existe plus.
      setFiltreTrimestreId((id) => (trimestresCharges.some((p) => p.id === id) ? id : ""));
      setLiaisonScolaireActive(
        liaisons.some((liaison) => liaison.statut === "actif"),
      );
    } catch (erreurMenus) {
      console.error("Menus de filtre indisponibles :", erreurMenus);
    }
  }, []);

  const chargerNotes = useCallback(async (filtres: FiltresNotes) => {
    setChargement(true);
    setErreur(null);
    try {
      const notesChargees = await fetchNotes(filtres);
      setNotes(notesChargees);
      void fetchNotesProvenance().then((prov) => setProvenances(prov));
    } catch (erreurChargement) {
      setErreur(
        erreurChargement instanceof Error
          ? erreurChargement.message
          : t("Erreur inconnue."),
      );
    } finally {
      setChargement(false);
    }
  }, [t]);

  useEffect(() => {
    void chargerMenus();
  }, [chargerMenus]);

  useEffect(() => {
    void chargerNotes({
      matiereId: filtreMatiereId || undefined,
      trimestreId: filtreTrimestreId || undefined,
    });
  }, [chargerNotes, filtreMatiereId, filtreTrimestreId]);

  useEffect(() => {
    return souscrireAuxMisesAJourNotes(() => {
      void chargerMenus();
      void chargerNotes({
        matiereId: filtreMatiereId || undefined,
        trimestreId: filtreTrimestreId || undefined,
      });
    });
  }, [chargerMenus, chargerNotes, filtreMatiereId, filtreTrimestreId]);

  const nomMatiere = useCallback(
    (id: string) => matieres.find((m) => m.id === id)?.nom ?? "—",
    [matieres],
  );

  const nomTrimestre = useCallback(
    (id: string | null) =>
      id === null
        ? null
        : (trimestres.find((t) => t.id === id)?.nom ?? "—"),
    [trimestres],
  );

  const notesAffichees = useMemo(() => {
    const terme = rechercheTexte.trim().toLowerCase();
    const filtrees = !terme
      ? notes
      : notes.filter((n) => {
          const nom = nomMatiere(n.matiereId);
          const matiere = `${nom} ${t(nom)}`.toLowerCase();
          const type = n.typeEvaluation.toLowerCase();
          const comm = (n.commentaire ?? "").toLowerCase();
          return (
            matiere.includes(terme) ||
            type.includes(terme) ||
            comm.includes(terme)
          );
        });

    return [...filtrees].sort((a, b) => {
      switch (tri) {
        case "note_desc":
          return b.valeur - a.valeur;
        case "note_asc":
          return a.valeur - b.valeur;
        case "matiere_asc":
          return nomMatiere(a.matiereId).localeCompare(
            nomMatiere(b.matiereId),
            "fr",
          );
        default:
          return b.dateEvaluation.localeCompare(a.dateEvaluation);
      }
    });
  }, [nomMatiere, notes, rechercheTexte, t, tri]);

  const stats = useMemo(() => {
    const totalCoef = notesAffichees.reduce((acc, n) => acc + n.coefficient, 0);
    const moyenne =
      totalCoef > 0
        ? notesAffichees.reduce(
            (acc, n) => acc + n.valeur * n.coefficient,
            0,
          ) / totalCoef
        : null;
    const min =
      notesAffichees.length > 0
        ? Math.min(...notesAffichees.map((n) => n.valeur))
        : null;
    const max =
      notesAffichees.length > 0
        ? Math.max(...notesAffichees.map((n) => n.valeur))
        : null;
    return { moyenne, min, max };
  }, [notesAffichees]);

  const notesGroupees = useMemo(() => {
    const map = new Map<string, NoteDetail[]>();
    for (const note of notesAffichees) {
      const list = map.get(note.matiereId) ?? [];
      list.push(note);
      map.set(note.matiereId, list);
    }
    return Array.from(map.entries())
      .map(([matiereId, list]) => {
        const coef = list.reduce((a, n) => a + n.coefficient, 0);
        const avg =
          coef > 0
            ? list.reduce((a, n) => a + n.valeur * n.coefficient, 0) / coef
            : null;
        return { matiereId, nom: nomMatiere(matiereId), list, avg };
      })
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }, [nomMatiere, notesAffichees]);

  const ouvrirConfirmationSuppression = useCallback((note: NoteDetail) => {
    setErreurSuppression(null);
    setNoteASupprimer(note);
    if (!dialogueSuppression.current?.open) {
      dialogueSuppression.current?.showModal();
    }
  }, []);

  const confirmerSuppression = useCallback(async () => {
    if (!noteASupprimer || suppressionEnCours) return;

    setSuppressionEnCours(true);
    setErreurSuppression(null);
    try {
      await supprimerNote(noteASupprimer.id);
      setNotes((actuelles) =>
        actuelles.filter((note) => note.id !== noteASupprimer.id),
      );
      dialogueSuppression.current?.close();
    } catch (erreurSuppression) {
      setErreurSuppression(
        erreurSuppression instanceof Error
          ? erreurSuppression.message
          : t("Impossible de supprimer cette note."),
      );
    } finally {
      setSuppressionEnCours(false);
    }
  }, [noteASupprimer, suppressionEnCours, t]);

  const telechargerCsv = useCallback(() => {
    const lignes = notesAffichees.map((note) => ({
      note,
      matiere: nomMatiere(note.matiereId),
      trimestre: nomTrimestre(note.trimestreId) ?? "—",
    }));
    const fichier = new Blob([construireCsvNotes(lignes)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(fichier);
    const lien = document.createElement("a");
    const maintenant = new Date();
    const dateFichier = [
      maintenant.getFullYear(),
      String(maintenant.getMonth() + 1).padStart(2, "0"),
      String(maintenant.getDate()).padStart(2, "0"),
    ].join("-");

    lien.href = url;
    lien.download = `notes-${dateFichier}.csv`;
    document.body.append(lien);
    lien.click();
    lien.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }, [notesAffichees, nomMatiere, nomTrimestre]);

  const exportDesactive =
    chargement || erreur !== null || notesAffichees.length === 0;

  return (
    <section className="space-y-4">
      {/* Header + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold">{t("Toutes mes notes")}</h2>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              aria-pressed={vue === "tableau"}
              onClick={() => setVue("tableau")}
              className={`inline-flex items-center gap-1.5 rounded-lg min-h-10 px-3 text-sm font-semibold transition ${
                vue === "tableau"
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t("Toutes")}
            </button>
            <button
              type="button"
              aria-pressed={vue === "matieres"}
              onClick={() => setVue("matieres")}
              className={`inline-flex items-center gap-1.5 rounded-lg min-h-10 px-3 text-sm font-semibold transition ${
                vue === "matieres"
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-slate-700 hover:text-slate-900"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              {t("Par matière")}
            </button>
          </div>

          <button
            type="button"
            onClick={telechargerCsv}
            disabled={exportDesactive}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 min-h-11 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t("Exporter CSV")}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={exportDesactive}
            aria-label={t("Imprimer ou enregistrer les notes en PDF")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-900 px-3 min-h-11 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            {t("Imprimer / PDF")}
          </button>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="grid grid-cols-2 gap-3 rounded-3xl bg-indigo-50 p-4 sm:p-5 lg:grid-cols-[2fr_1fr_1fr_1fr] lg:items-end">
        <div className="relative col-span-2 lg:col-span-1">
          <label htmlFor="recherche-notes" className="sr-only">
            {t("Rechercher dans les notes")}
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600"
            aria-hidden="true"
          />
          <input
            id="recherche-notes"
            type="search"
            value={rechercheTexte}
            onChange={(e) => setRechercheTexte(e.target.value)}
            placeholder={t("Rechercher matière, type…")}
            className="min-h-11 w-full rounded-lg border border-slate-400 bg-white py-2 pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-500 focus:border-indigo-600 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="filtre-matiere"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            {t("Matière")}
          </label>
          <select
            id="filtre-matiere"
            value={filtreMatiereId}
            onChange={(event) => setFiltreMatiereId(event.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2.5 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none"
          >
            <option value="">{t("Toutes")}</option>
            {matieres.map((matiere) => (
              <option key={matiere.id} value={matiere.id}>
                {t(matiere.nom)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filtre-trimestre"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            {t("Période")}
          </label>
          <select
            id="filtre-trimestre"
            value={filtreTrimestreId}
            onChange={(event) => setFiltreTrimestreId(event.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2.5 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none"
          >
            <option value="">{t("Toutes")}</option>
            {trimestres.map((trimestre) => (
              <option key={trimestre.id} value={trimestre.id}>
                {t(trimestre.nom)}
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-2 lg:col-span-1">
          <label
            htmlFor="tri-notes"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            {t("Trier par")}
          </label>
          <select
            id="tri-notes"
            value={tri}
            onChange={(e) => setTri(e.target.value as TriNotes)}
            className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-2.5 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none"
          >
            <option value="date_desc">{t("Plus récentes")}</option>
            <option value="note_desc">{t("Note décroissante")}</option>
            <option value="note_asc">{t("Note croissante")}</option>
            <option value="matiere_asc">{t("Matière (A→Z)")}</option>
          </select>
        </div>
      </div>

      {/* Live filtered KPI strip */}
      {!chargement && !erreur && notesAffichees.length > 0 ? (
        <div className="flex flex-wrap items-end gap-x-12 gap-y-4 rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
          <div>
            <p className="font-semibold">{t("Moyenne de ces notes")}</p>
            <p className="font-titre text-5xl font-bold tabular-nums">
              {stats.moyenne === null
                ? "—"
                : `${formatNombre(t).format(stats.moyenne)} / 20`}
            </p>
          </div>
          <div>
            <p className="text-indigo-100">{t("Évaluations")}</p>
            <p className="text-2xl font-bold tabular-nums">
              {notesAffichees.length}
            </p>
          </div>
          <div>
            <p className="text-indigo-100">{t("De la plus basse à la plus haute")}</p>
            <p className="text-2xl font-bold tabular-nums">
              {stats.min !== null && stats.max !== null
                ? `${formatNombre(t).format(stats.min)} – ${formatNombre(t).format(stats.max)}`
                : "—"}
            </p>
          </div>
        </div>
      ) : null}

      <p className="text-sm text-slate-700">
        {t("Le bouton PDF ouvre la boîte d’impression du navigateur, où vous pouvez choisir « Enregistrer au format PDF ».")}
      </p>

      {erreur ? (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <p>{t(erreur)}</p>
          <button
            type="button"
            disabled={chargement}
            onClick={() =>
              void chargerNotes({
                matiereId: filtreMatiereId || undefined,
                trimestreId: filtreTrimestreId || undefined,
              })
            }
            className={`mt-3 ${boutonErreur}`}
          >
            {t("Réessayer")}
          </button>
        </div>
      ) : null}

      {chargement ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-700">{t("Chargement des notes…")}</p>
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : erreur !== null ? null : notesAffichees.length === 0 ? (
        <p className="rounded-xl border border-slate-200/80 bg-slate-50 p-6 text-center text-sm text-slate-700">
          {t("Aucune note pour le moment avec ces filtres.")}
        </p>
      ) : vue === "matieres" ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {notesGroupees.map(({ matiereId, nom, list, avg }) => (
            <div
              key={matiereId}
              className="overflow-hidden rounded-3xl bg-indigo-50 p-4"
            >
              <div className="flex items-center justify-between pb-3">
                <div className="flex min-w-0 items-center gap-2">
                  <PastilleMatiere nom={nom} />
                  <h3 className="text-lg font-bold">{nom}</h3>
                  <span className="text-sm text-slate-700">
                    ({list.length})
                  </span>
                </div>
                <span className="whitespace-nowrap font-titre text-2xl font-bold tabular-nums">
                  {avg === null ? "—" : `${formatNombre(t).format(avg)} / 20`}
                </span>
              </div>
              <ul className="divide-y divide-slate-200 rounded-2xl bg-white">
                {list.map((note) => (
                  <li
                    key={note.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium capitalize text-slate-900">
                          {t(note.typeEvaluation)}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            provenances[note.id]
                              ? "bg-sauge text-sauge-fonce"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {provenances[note.id] ? t("Officielle") : t("Personnelle")}
                        </span>
                      </div>
                      <span className="text-sm text-slate-700">
                        {t("{0}, coef. {1}{2}", formatDate(t).format(new Date(note.dateEvaluation)), note.coefficient.toLocaleString(t.locale), nomTrimestre(note.trimestreId)
                          ? `, ${t(nomTrimestre(note.trimestreId) ?? "")}`
                          : "")}
                      </span>
                      {note.commentaire ? (
                        <p className="text-sm text-slate-700">
                          {note.commentaire}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-lg px-2 py-0.5 text-xs font-bold tabular-nums ${badgeNoteColor(note.valeur)}`}
                      >
                        {formatNombre(t).format(note.valeur)} / 20
                      </span>
                      {!liaisonScolaireActive && !provenances[note.id] ? (
                        <button
                          type="button"
                          aria-label={t("Supprimer la note de {0} du {1}", nom, formatDate(t).format(new Date(note.dateEvaluation)))}
                          onClick={() => ouvrirConfirmationSuppression(note)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("Supprimer")}</span>
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <div
          id="notes-print-report"
          className="tableau-notes"
        >
          <header className="hidden print-only">
            <h1 className="text-xl font-semibold text-slate-900">
              {t("GradeTrack Evolve — Mes notes")}
            </h1>
            <p className="mt-2 text-sm text-slate-700">
              {t("Matière : {0} · Période : {1}", filtreMatiereId ? t(nomMatiere(filtreMatiereId)) : t("Toutes"), filtreTrimestreId ? t(nomTrimestre(filtreTrimestreId) ?? "") : t("Toutes"))}
            </p>
          </header>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-sm text-slate-700">
              <tr>
                <th className="px-4 py-2.5 font-semibold">{t("Matière")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("Période")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("Valeur")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("Coefficient")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("Type")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("Source")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("Date")}</th>
                <th className="px-4 py-2.5 font-semibold">{t("Commentaire")}</th>
                {!liaisonScolaireActive ? (
                  <th className="px-4 py-2.5 font-semibold print:hidden">
                    {t("Actions")}
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="bg-white">
              {notesAffichees.map((note) => (
                <tr key={note.id} className="transition hover:bg-slate-50/70">
                  <td className="case-matiere px-4 py-2.5 font-semibold text-slate-900">
                    <span className="flex items-center gap-2.5">
                      <span className="contents print:hidden">
                        <PastilleMatiere nom={nomMatiere(note.matiereId)} petite />
                      </span>
                      {t(nomMatiere(note.matiereId))}
                    </span>
                  </td>
                  <td
                    className="px-4 py-2.5 text-slate-700"
                    data-vide={nomTrimestre(note.trimestreId) ? undefined : ""}
                  >
                    {t(nomTrimestre(note.trimestreId) ?? "—")}
                  </td>
                  <td className="case-valeur px-4 py-2.5 tabular-nums">
                    <span
                      className={`inline-flex whitespace-nowrap rounded-lg px-2 py-0.5 text-sm font-bold ${badgeNoteColor(note.valeur)}`}
                    >
                      {note.valeur.toLocaleString(t.locale, {
                        minimumFractionDigits: 2,
                      })}{" "}
                      / 20
                    </span>
                  </td>
                  <td className="case-coefficient px-4 py-2.5 tabular-nums text-slate-700">
                    {note.coefficient.toLocaleString(t.locale)}
                  </td>
                  <td className="case-type px-4 py-2.5 capitalize text-slate-700">
                    {t(note.typeEvaluation)}
                  </td>
                  <td className="px-4 py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${
                        provenances[note.id]
                          ? "bg-sauge text-sauge-fonce"
                          : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {provenances[note.id] ? t("Officielle") : t("Personnelle")}
                    </span>
                  </td>
                  <td className="case-date px-4 py-2.5 tabular-nums text-slate-700">
                    {formatDate(t).format(new Date(note.dateEvaluation))}
                  </td>
                  <td
                    className="case-commentaire px-4 py-2.5 text-slate-700"
                    data-vide={note.commentaire ? undefined : ""}
                  >
                    {note.commentaire ?? "—"}
                  </td>
                  {!liaisonScolaireActive ? (
                    <td className="case-actions px-4 py-2.5 print:hidden">
                      {!provenances[note.id] ? (
                        <button
                          type="button"
                          aria-label={t("Supprimer la note de {0} du {1}", t(nomMatiere(note.matiereId)), formatDate(t).format(new Date(note.dateEvaluation)))}
                          onClick={() => ouvrirConfirmationSuppression(note)}
                          className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 hover:text-red-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("Supprimer")}</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-600">{t("Verrouillée")}</span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <dialog
        ref={dialogueSuppression}
        aria-labelledby="titre-confirmation-suppression-note"
        className="notes-delete-dialog m-auto max-h-[calc(100vh-2rem)] w-[min(32rem,calc(100%-2rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
        onCancel={(event) => {
          if (suppressionEnCours) {
            event.preventDefault();
            setErreurSuppression(
              t("Suppression en cours. Veuillez patienter avant de fermer."),
            );
          }
        }}
        onClose={() => {
          setNoteASupprimer(null);
          setErreurSuppression(null);
        }}
      >
        <h2
          className="text-lg font-bold"
          id="titre-confirmation-suppression-note"
        >
          {t("Supprimer cette note ?")}
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          {noteASupprimer
            ? t("La note de {0} sera supprimée définitivement.", t(nomMatiere(noteASupprimer.matiereId)))
            : t("Cette note sera supprimée définitivement.")}
        </p>
        {erreurSuppression && (
          <p
            className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900"
            id="erreur-suppression-note"
            role="alert"
          >
            {erreurSuppression}
          </p>
        )}
        <div className="mt-6 flex justify-end gap-3">
          <button
            autoFocus
            className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
            disabled={suppressionEnCours}
            onClick={() => dialogueSuppression.current?.close()}
            type="button"
          >
            {t("Annuler")}
          </button>
          <button
            aria-describedby={
              erreurSuppression ? "erreur-suppression-note" : undefined
            }
            className="min-h-11 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60"
            disabled={suppressionEnCours}
            onClick={() => void confirmerSuppression()}
            type="button"
          >
            {suppressionEnCours ? t("Suppression…") : t("Supprimer la note")}
          </button>
        </div>
      </dialog>
    </section>
  );
}
