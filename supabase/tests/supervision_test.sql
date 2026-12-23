-- 0052 : supervision. Données fictives, rien n'est conservé.
begin;

-- 1 administrateur système, 2 directeur, 3 professeur, 4 et 5 élèves, 6 parent.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d5200000-0000-4000-8000-00000000000' || n)::uuid, 't52-' || n || '@test.local', now(),
       '{"nom":"NOMSECRET","prenom":"Personne"}'
  from generate_series(1, 6) n;
update public.utilisateur set role = 'admin_systeme' where id = 'd5200000-0000-4000-8000-000000000001';
update public.utilisateur set role = 'admin_etablissement' where id = 'd5200000-0000-4000-8000-000000000002';
update public.utilisateur set role = 'professeur' where id = 'd5200000-0000-4000-8000-000000000003';
update public.utilisateur set role = 'parent' where id = 'd5200000-0000-4000-8000-000000000006';
-- Un compte d'il y a une semaine, un autre trop ancien pour le graphique.
update public.utilisateur set created_at = now() - interval '7 days' where id = 'd5200000-0000-4000-8000-000000000004';
update public.utilisateur set created_at = now() - interval '300 days' where id = 'd5200000-0000-4000-8000-000000000005';

insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d5210000-0000-4000-8000-000000000001', 'Ecole T52', 'Ville', 'ceg', 'd5200000-0000-4000-8000-000000000002');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d5220000-0000-4000-8000-000000000001', 'd5210000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d5220000-0000-4000-8000-000000000002', 'd5210000-0000-4000-8000-000000000001', '6e close', '6e');
insert into public.professeur (utilisateur_id, etablissement_id) values
    ('d5200000-0000-4000-8000-000000000003', 'd5210000-0000-4000-8000-000000000001');
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d5230000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd5210000-0000-4000-8000-000000000001', 'actif'
  from generate_series(4, 5) n
  join public.eleve e on e.utilisateur_id = ('d5200000-0000-4000-8000-00000000000' || n)::uuid;
-- L'élève 4 est dans la classe ouverte, l'élève 5 dans la classe de l'année close.
insert into public.inscription_eleve_classe (liaison_id, classe_id, etablissement_id, statut)
select ('d5230000-0000-4000-8000-00000000000' || n)::uuid, ('d5220000-0000-4000-8000-00000000000' || (n - 3))::uuid,
       'd5210000-0000-4000-8000-000000000001', 'actif' from generate_series(4, 5) n;
update public.classe set annee_close = true where id = 'd5220000-0000-4000-8000-000000000002';
insert into public.demande_admin_etablissement (etablissement_id, utilisateur_id, created_at) values
    ('d5210000-0000-4000-8000-000000000001', 'd5200000-0000-4000-8000-000000000006', now() - interval '3 days');
-- L'usage déjà présent dans la base, jour par jour : le test ne compte que ce qu'il ajoute.
select set_config('t52.avant', (
    select jsonb_agg(coalesce((select sum(a.nb_generations) from public.usage_ia a where a.jour = public.aujourdhui_ecole() - n), 0)
                     + coalesce((select sum(b.nb) from public.usage_ia_professeur b where b.jour = public.aujourdhui_ecole() - n), 0)
                     order by n desc)::text
      from generate_series(0, 13) n), true);
insert into public.usage_ia (eleve_id, jour, nb_generations)
select e.id, public.aujourdhui_ecole() - d.n, d.nb from public.eleve e, (values (0, 3), (13, 2), (14, 9)) d (n, nb)
 where e.utilisateur_id = 'd5200000-0000-4000-8000-000000000004';
insert into public.usage_ia_professeur (utilisateur_id, jour, nb) values
    ('d5200000-0000-4000-8000-000000000003', public.aujourdhui_ecole(), 4);

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d5200000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;

set local role authenticated;
do $$
declare
    r jsonb; e jsonb; n integer; v_detail text;
    v_avant jsonb := current_setting('t52.avant')::jsonb;
begin
    -- 1 : personne d'autre que l'administrateur système.
    foreach n in array array[2, 3, 4, 6] loop
        perform pg_temp.compte(n);
        v_detail := null;
        begin
            perform public.supervision_systeme();
        exception when others then
            get stacked diagnostics v_detail = pg_exception_detail;
        end;
        if v_detail is distinct from 'supervision_reservee' then raise exception '1 : compte % (%)', n, v_detail; end if;
    end loop;

    perform pg_temp.compte(1);
    r := public.supervision_systeme();

    -- 2 : l'école : la classe close et son élève ne comptent pas.
    select x into e from jsonb_array_elements(r->'ecoles') x where x->>'id' = 'd5210000-0000-4000-8000-000000000001';
    if e->>'classes' <> '1' or e->>'professeurs' <> '1' or e->>'eleves' <> '1' then raise exception '2 : %', e; end if;

    -- 3 : semaines et jours, vides compris, du plus ancien au plus récent.
    if jsonb_array_length(r->'semaines') <> 8 or jsonb_array_length(r->'ia') <> 14
       or (r->'semaines'->7->>'comptes')::integer < 4 or (r->'semaines'->6->>'comptes')::integer < 1
       or extract(isodow from (r->'semaines'->7->>'debut')::date) <> 1 then raise exception '3 : %', r->'semaines'; end if;
    -- 3 élève + 4 professeur aujourd'hui ; 2 le premier jour ; le 15e jour est hors du graphique.
    for n in 0..13 loop
        if (r->'ia'->n->>'demandes')::integer <> (v_avant->>n)::integer + (case n when 13 then 7 when 0 then 2 else 0 end) then
            raise exception '3 ia, jour % : % (avant : %)', n, r->'ia', v_avant;
        end if;
    end loop;

    -- 4 : demandes et comptes.
    select x into e from jsonb_array_elements(r->'demandes') x where x->>'ecole' = 'Ecole T52';
    if e->>'nb' <> '1' or (e->>'depuis')::timestamptz > now() - interval '2 days' then raise exception '4 : %', e; end if;
    if (r->'comptes'->>'eleves')::integer < 2 or (r->'comptes'->>'parents')::integer < 1 then raise exception '4 comptes : %', r->'comptes'; end if;

    -- 5 : aucun nom de personne, aucune adresse.
    if r::text ~* 'NOMSECRET|@test\.local' then raise exception '5 : nom ou adresse visible'; end if;
end;
$$;
reset role;

do $$
begin
    if has_function_privilege('anon', 'public.supervision_systeme()', 'execute') then
        raise exception '6 : ouvert aux visiteurs.';
    end if;
end;
$$;
rollback;
