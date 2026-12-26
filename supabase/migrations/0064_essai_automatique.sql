-- 0064 — Premier essai des migrations automatiques (GitHub vers Supabase).
-- Ajoute seulement une description a deux tables : aucune donnee ni aucun droit ne change.
-- Sans begin/commit : Supabase execute deja chaque fichier dans une transaction. Rejouable.
comment on table public.exercice_classe is 'Exercices de classe en trois niveaux (0063). Acces par fonctions seulement.';
comment on table public.exercice_classe_bilan is 'Ce que l''eleve dit de chaque niveau fait (0063). Jamais compte dans la moyenne.';
