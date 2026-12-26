import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { LeconPanel } from "@/components/carnet/lecon-panel";
import type { LeconCours } from "@/lib/api/etude";

const etape = (titre: string) => ({
  titre, rappel: `Idée ${titre}`, exemple: "6 = 2 × 3", enonce: `Question ${titre}`, choix: ["7", "12"], bonne: 2, explication: "Trois fois quatre.",
});
const lecon: LeconCours = { source_id: "s1", etapes: [etape("A"), etape("B")], partiel: false, bonnes: null };
const clic = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(cleanup);

it("propose de préparer la leçon", () => {
  const onPreparer = vi.fn();
  render(<LeconPanel lecon={undefined} occupe={false} onFaite={vi.fn()} onPreparer={onPreparer} titre="Ohm" />);
  clic("Préparer la leçon");
  expect(onPreparer).toHaveBeenCalledOnce();
});

it("avance étape par étape, compte les premiers essais et survit à une coupure", async () => {
  const onFaite = vi.fn().mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue(undefined);
  render(<LeconPanel lecon={lecon} occupe={false} onFaite={onFaite} onPreparer={vi.fn()} titre="Ohm" />);
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
  clic("Commencer la leçon");
  expect(screen.getByRole("heading", { name: /Étape 1 sur 2\s*A/ })).toHaveFocus();
  clic("7");
  expect(screen.getByText(/Pas encore/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Continuer" })).toBeNull();
  clic("12");
  expect(screen.getByText("Trois fois quatre.")).toBeInTheDocument();
  clic("Continuer");
  clic("12");
  clic("Terminer");
  expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
  clic("Terminer");
  expect(await screen.findByText("Leçon terminée : 1 sur 2 du premier coup.")).toHaveFocus();
  expect(onFaite).toHaveBeenLastCalledWith(1);
});
