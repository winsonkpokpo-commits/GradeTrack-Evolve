-- Regression 0035 : noms des matieres et trimestres pour le parent d'un enfant.
-- A executer apres 0035 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

--  01 eleve S, 02 parent P de S (actif), 03 parent R de S (en attente),
--  04 eleve O, 05 parent Q de O (actif).
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d3500000-0000-4000-8000-000000000001', 't35-s@test.local', now(), '{}'),
    ('d3500000-0000-4000-8000-000000000002', 't35-p@test.local', now(), '{}'),
    ('d3500000-0000-4000-8000-000000000003', 't35-r@test.local', now(), '{}'),
    ('d3500000-0000-4000-8000-000000000004', 't35-o@test.local', now(), '{}'),
    ('d3500000-0000-4000-8000-000000000005', 't35-q@test.local', now(), '{}');
update public.utilisateur set role = 'parent'
 where id in ('d3500000-0000-4000-8000-000000000002', 'd3500000-0000-4000-8000-000000000003',
              'd3500000-0000-4000-8000-000000000005');

select set_config('t35.eleve_s', (select id::text from public.eleve
                                  where utilisateur_id = 'd3500000-0000-4000-8000-000000000001'), true);
select set_config('t35.eleve_o', (select id::text from public.eleve
                                  where utilisateur_id = 'd3500000-0000-4000-8000-000000000004'), true);

-- S : matiere et trimestre personnels, une note ; une matiere personnelle sans note.
insert into public.matiere (id, nom, eleve_id) values
    ('d3530000-0000-4000-8000-000000000001', 'Perso S', current_setting('t35.eleve_s')::uuid),
    ('d3530000-0000-4000-8000-000000000002', 'Perso S sans note', current_setting('t35.eleve_s')::uuid);
insert into public.trimestre (id, nom, eleve_id, date_debut)
values ('d3540000-0000-4000-8000-000000000001', 'T1 de S', current_setting('t35.eleve_s')::uuid, '2026-09-01');
insert into public.note (eleve_id, matiere_id, valeur, trimestre_id)
values (current_setting('t35.eleve_s')::uuid, 'd3530000-0000-4000-8000-000000000001', 12,
        'd3540000-0000-4000-8000-000000000001');
-- O : une matiere personnelle notee, que P ne doit jamais voir.
insert into public.matiere (id, nom, eleve_id)
values ('d3530000-0000-4000-8000-0000000000aa', 'Perso O', current_setting('t35.eleve_o')::uuid);
insert into public.note (eleve_id, matiere_id, valeur)
values (current_setting('t35.eleve_o')::uuid, 'd3530000-0000-4000-8000-0000000000aa', 8);

insert into public.parent (utilisateur_id, eleve_id, lien, statut, consenti_le) values
    ('d3500000-0000-4000-8000-000000000002', current_setting('t35.eleve_s')::uuid, 'pere', 'actif', now()),
    ('d3500000-0000-4000-8000-000000000005', current_setting('t35.eleve_o')::uuid, 'mere', 'actif', now());
insert into public.parent (utilisateur_id, eleve_id, lien, statut)
values ('d3500000-0000-4000-8000-000000000003', current_setting('t35.eleve_s')::uuid, 'tuteur', 'en_attente');

set local role authenticated;

do $$
declare
    v_noms text;
    v_refuse boolean;
begin
    -- 1. Le parent actif lit les noms references par les notes de S, et seulement eux.
    perform set_config('request.jwt.claims',
        '{"sub":"d3500000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    select string_agg(genre || ':' || nom, ',' order by genre, nom) into v_noms
      from public.lister_libelles_suivi(current_setting('t35.eleve_s')::uuid);
    if v_noms is distinct from 'matiere:Perso S,trimestre:T1 de S' then
        raise exception '1: libelles inattendus : %', v_noms;
    end if;
    -- Sans la fonction, ces noms restent invisibles (RLS inchangee).
    if exists (select 1 from public.matiere where id = 'd3530000-0000-4000-8000-000000000001') then
        raise exception '1: la RLS de matiere a change';
    end if;

    -- 2. Pas d'acces a l'enfant d'un autre parent.
    v_refuse := false;
    begin
        perform public.lister_libelles_suivi(current_setting('t35.eleve_o')::uuid);
    exception when sqlstate 'PT403' then v_refuse := true;
    end;
    if not v_refuse then raise exception '2: libelles d''un autre enfant lus'; end if;

    -- 3. Un lien en attente ne donne rien.
    perform set_config('request.jwt.claims',
        '{"sub":"d3500000-0000-4000-8000-000000000003","role":"authenticated"}', true);
    v_refuse := false;
    begin
        perform public.lister_libelles_suivi(current_setting('t35.eleve_s')::uuid);
    exception when sqlstate 'PT403' then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: lien en attente accepte'; end if;

    -- 4. L'eleve lui-meme n'est pas un parent.
    perform set_config('request.jwt.claims',
        '{"sub":"d3500000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    v_refuse := false;
    begin
        perform public.lister_libelles_suivi(current_setting('t35.eleve_s')::uuid);
    exception when sqlstate 'PT403' then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: un eleve passe pour un parent'; end if;
end;
$$;

-- 5. Pas d'execution anonyme.
reset role;
do $$
begin
    if has_function_privilege('anon', 'public.lister_libelles_suivi(uuid)', 'execute') then
        raise exception '5: execution anonyme possible';
    end if;
end;
$$;

rollback;
