-- 0059 : Niveau de travail choisi par l'eleve pour un carnet.
--
-- Sans choix (null), l'API calcule le niveau d'apres les notes et les quiz.
-- Prive a l'eleve : la RLS et les droits de la table carnet (0028) s'appliquent.
--
-- Rejouable : if not exists, drop ... if exists.
begin;

alter table public.carnet add column if not exists niveau_travail text;
alter table public.carnet drop constraint if exists carnet_niveau_travail_check;
alter table public.carnet add constraint carnet_niveau_travail_check
    check (niveau_travail in ('bases', 'consolider', 'approfondir'));
comment on column public.carnet.niveau_travail is
    'Niveau choisi par l''eleve ; null = calcule d''apres ses notes et ses quiz.';

grant update (niveau_travail) on table public.carnet to authenticated;

commit;

notify pgrst, 'reload schema';
