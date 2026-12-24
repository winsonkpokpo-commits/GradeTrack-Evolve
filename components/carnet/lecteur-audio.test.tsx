import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BarreLecture, BoutonEcouter } from "@/components/carnet/lecteur-audio";
import { taireLecture, useLecture, VITESSE_LENTE, type Morceau } from "@/lib/audio/use-lecture";

class Parole {
  lang = "";
  rate = 1;
  voice: unknown = null;
  onstart?: () => void;
  onend?: () => void;
  onerror?: (e: { error: string }) => void;
  constructor(public text: string) {}
}
let dites: Parole[] = [];
let voix: { lang: string; localService: boolean }[] = [];
const derniere = () => dites.at(-1) as Parole;
const finir = () =>
  act(() => {
    derniere().onstart?.();
    derniere().onend?.();
  });
const passer = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const COURS: Morceau[] = [
  { cle: "a", titre: "En bref", texte: "Une phrase. Deux phrases." },
  { cle: "b", titre: "Point clé 1", texte: "Le point.", silence: 2000 },
];
function Lecteur({ sujet = "s1", morceaux = COURS }: { sujet?: string; morceaux?: Morceau[] }) {
  const lecture = useLecture(morceaux, sujet);
  return (
    <>
      <BoutonEcouter className="" lecture={lecture} sujet={sujet} />
      <BarreLecture lecture={lecture} />
    </>
  );
}
const bouton = (nom: string) => screen.getByRole("button", { name: nom });
const cliquer = (nom: string) => fireEvent.click(bouton(nom));

beforeEach(() => {
  vi.useFakeTimers();
  dites = [];
  voix = [{ lang: "fr-FR", localService: true }];
  vi.stubGlobal("SpeechSynthesisUtterance", Parole);
  vi.stubGlobal("speechSynthesis", { speak: (u: Parole) => dites.push(u), cancel: vi.fn(), getVoices: () => voix });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Écouter le cours", () => {
  it("lit phrase par phrase, laisse un silence, puis se ferme à la fin", () => {
    render(<Lecteur />);
    cliquer("Écouter s1");
    expect(bouton("Pause")).toHaveFocus();
    expect(derniere()).toMatchObject({ text: "Une phrase.", lang: "fr-FR", voice: voix[0] });
    finir();
    expect(derniere().text).toBe("Deux phrases.");
    finir();
    expect(dites).toHaveLength(2);
    passer(400);
    expect(derniere().text).toBe("Le point.");
    expect(screen.getByText("2 sur 2")).toBeInTheDocument();
    finir();
    passer(2000);
    expect(bouton("Écouter s1")).toBeInTheDocument();
  });

  it("reprend la phrase coupée, avance, recule et ralentit", () => {
    render(<Lecteur />);
    cliquer("Écouter s1");
    finir();
    const coupee = derniere();
    cliquer("Pause");
    // La voix coupée prévient trop tard : ignoré.
    act(() => coupee.onend?.());
    expect(dites).toHaveLength(2);
    cliquer("Reprendre");
    expect(derniere().text).toBe("Deux phrases.");
    cliquer("Lire lentement");
    expect(derniere()).toMatchObject({ text: "Deux phrases.", rate: VITESSE_LENTE });
    expect(bouton("Lire lentement")).toHaveAttribute("aria-pressed", "true");
    cliquer("Suivant");
    expect(derniere().text).toBe("Le point.");
    expect(bouton("Suivant")).toBeDisabled();
    cliquer("Précédent");
    expect(derniere().text).toBe("Une phrase.");
    cliquer("Arrêter la lecture");
    passer(10_000);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(bouton("Écouter s1")).toBeInTheDocument();
  });

  it("une seule voix à la fois ; se tait en changeant de cours ou d'onglet", () => {
    const { rerender } = render(<><Lecteur key="1" /><Lecteur key="2" sujet="s2" /></>);
    cliquer("Écouter s1");
    cliquer("Écouter s2");
    expect(screen.getAllByRole("button", { name: "Pause" })).toHaveLength(1);
    expect(bouton("Reprendre")).toBeInTheDocument();
    // Fermer le lecteur en pause ne coupe pas l'autre.
    const coupures = vi.mocked(window.speechSynthesis.cancel).mock.calls.length;
    fireEvent.click(screen.getAllByRole("button", { name: "Arrêter la lecture" })[0]);
    expect(window.speechSynthesis.cancel).toHaveBeenCalledTimes(coupures);
    act(() => taireLecture());
    expect(bouton("Reprendre")).toBeInTheDocument();
    rerender(<><Lecteur key="1" /><Lecteur key="2" sujet="s3" /></>);
    expect(bouton("Écouter s3")).toBeInTheDocument();
  });

  it("explique une voix absente ou muette", () => {
    voix = [{ lang: "en-US", localService: true }];
    render(<Lecteur />);
    cliquer("Écouter s1");
    expect(screen.getByRole("alert")).toHaveTextContent("pas de voix française");
    expect(dites).toHaveLength(0);
    voix = [];
    cliquer("Reprendre");
    expect(screen.queryByRole("alert")).toBeNull();
    passer(7000);
    expect(screen.getByRole("alert")).toHaveTextContent("ne démarre pas");
    cliquer("Reprendre");
    act(() => derniere().onerror?.({ error: "interrupted" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(bouton("Reprendre")).toBeInTheDocument();
  });

  it("n'affiche rien si l'appareil ne sait pas lire", () => {
    vi.unstubAllGlobals();
    render(<Lecteur />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
