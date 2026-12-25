-- Regression 0061 : une seule recherche dans tous les carnets et les cours partages.
-- A executer apres 0061 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

-- 1 directeur, 2 censeur, 3 surveillant, 4 prof de maths et principal, 5 prof de conduite,
-- 6 et 7 eleves, 8 parent de 6.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
select ('d6100000-0000-4000-8000-00000000000' || n)::uuid, 't61-' || n || '@test.local', now(), '{}'
  from generate_series(1, 8) n;
update public.utilisateur set role = 'admin_etablissement'
 where id in ('d6100000-0000-4000-8000-000000000001', 'd6100000-0000-4000-8000-000000000002', 'd6100000-0000-4000-8000-000000000003');
update public.utilisateur set role = 'professeur', nom = 'TEST', prenom = 'Prof'
 where id in ('d6100000-0000-4000-8000-000000000004', 'd6100000-0000-4000-8000-000000000005');
insert into public.etablissement (id, nom, ville, type_etablissement, admin_utilisateur_id) values
    ('d6110000-0000-4000-8000-000000000001', 'Ecole T61', 'Ville', 'ceg', 'd6100000-0000-4000-8000-000000000001');
insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction) values
    ('d6110000-0000-4000-8000-000000000001', 'd6100000-0000-4000-8000-000000000002', 'd6100000-0000-4000-8000-000000000001', 'censeur'),
    ('d6110000-0000-4000-8000-000000000001', 'd6100000-0000-4000-8000-000000000003', 'd6100000-0000-4000-8000-000000000001', 'surveillant');
insert into public.classe (id, etablissement_id, nom, niveau) values
    ('d6120000-0000-4000-8000-000000000001', 'd6110000-0000-4000-8000-000000000001', '6e A', '6e'),
    ('d6120000-0000-4000-8000-000000000002', 'd6110000-0000-4000-8000-000000000001', '6e B', '6e');
insert into public.professeur (id, utilisateur_id, etablissement_id) values
    ('d6130000-0000-4000-8000-000000000004', 'd6100000-0000-4000-8000-000000000004', 'd6110000-0000-4000-8000-000000000001'),
    ('d6130000-0000-4000-8000-000000000005', 'd6100000-0000-4000-8000-000000000005', 'd6110000-0000-4000-8000-000000000001');
insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
select p.id, 'd6120000-0000-4000-8000-000000000001', p.etablissement_id, p.id = 'd6130000-0000-4000-8000-000000000004'
  from public.professeur p where p.etablissement_id = 'd6110000-0000-4000-8000-000000000001';
insert into public.matiere (id, nom, code) values ('d6140000-0000-4000-8000-000000000001', 'A Maths T61', 'T61M');
create function pg_temp.conduite() returns uuid language sql stable as $$
    select m.id from public.matiere m where m.code = 'CON' limit 1;
$$;
insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
select 'd6110000-0000-4000-8000-000000000001', 'd6120000-0000-4000-8000-000000000001', x.m, x.c
  from (select 'd6140000-0000-4000-8000-000000000001'::uuid, 4 union all select pg_temp.conduite(), 1) x (m, c);
insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
select 'd6120000-0000-4000-8000-000000000001', x.m, x.p
  from (select 'd6140000-0000-4000-8000-000000000001'::uuid, 'd6130000-0000-4000-8000-000000000004'::uuid
        union all select pg_temp.conduite(), 'd6130000-0000-4000-8000-000000000005') x (m, p);
insert into public.trimestre (id, classe_id, nom, date_debut, date_fin)
select ('d6150000-0000-4000-8000-00000000000' || n)::uuid, 'd6120000-0000-4000-8000-000000000001', 'T' || n,
       current_date - 300 + n * 70, current_date - 235 + n * 70 from generate_series(1, 3) n;
insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut)
select ('d6160000-0000-4000-8000-00000000000' || n)::uuid, e.id, 'd6110000-0000-4000-8000-000000000001', 'actif'
  from generate_series(6, 7) n
  join public.eleve e on e.utilisateur_id = ('d6100000-0000-4000-8000-00000000000' || n)::uuid;
insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut)
select ('d6170000-0000-4000-8000-00000000000' || n)::uuid, ('d6160000-0000-4000-8000-00000000000' || n)::uuid,
       'd6120000-0000-4000-8000-000000000001', 'd6110000-0000-4000-8000-000000000001', 'actif' from generate_series(6, 7) n;
update public.utilisateur set role = 'parent' where id = 'd6100000-0000-4000-8000-000000000008';
insert into public.parent (utilisateur_id, eleve_id, statut, consenti_le)
select 'd6100000-0000-4000-8000-000000000008', e.id, 'actif', now()
  from public.eleve e where e.utilisateur_id = 'd6100000-0000-4000-8000-000000000006';

create function pg_temp.compte(p integer) returns void language sql as $$
    select set_config('request.jwt.claims', format(
        '{"sub":"d6100000-0000-4000-8000-%s","role":"authenticated"}', lpad(p::text, 12, '0')), true);
$$;
create function pg_temp.refus(p_cas text, p_sql text, p_detail text) returns void language plpgsql as $$
declare v_detail text;
begin
    begin
        execute p_sql;
    exception when others then
        get stacked diagnostics v_detail = pg_exception_detail;
        if v_detail is distinct from p_detail then
            raise exception '% : refus inattendu % (%)', p_cas, sqlerrm, v_detail;
        end if;
        return;
    end;
    raise exception '% : accepte', p_cas;
end;
$$;

-- Deux carnets pour l'eleve 6, un pour l'eleve 7, et trois documents de classe.
insert into public.carnet (id, eleve_id, titre)
select ('d6180000-0000-4000-8000-00000000000' || x.n)::uuid, e.id, x.titre
  from (values (1, 6, 'Geometrie'), (2, 6, 'Physique'), (3, 7, 'Carnet secret')) x (n, u, titre)
  join public.eleve e on e.utilisateur_id = ('d6100000-0000-4000-8000-00000000000' || x.u)::uuid;
insert into public.carnet_source (id, carnet_id, eleve_id, type, titre, url)
select ('d6190000-0000-4000-8000-00000000000' || x.n)::uuid, c.id, c.eleve_id, x.type, x.titre, x.url
  from (values (1, 1, 'texte', 'Triangles', null), (2, 2, 'texte', 'La lumiere', null),
               (3, 3, 'texte', 'Thalès de l''autre', null), (4, 2, 'lien', 'Video sur Thalès', 'https://a.b')) x (n, c, type, titre, url)
  join public.carnet c on c.id = ('d6180000-0000-4000-8000-00000000000' || x.c)::uuid;
insert into public.carnet_passage (source_id, eleve_id, ordre, texte)
select s.id, s.eleve_id, x.o, x.texte
  from (values (1, 1, 'Un triangle a trois cotes.'), (1, 2, 'Le théorème de Thalès compare des longueurs.'),
               (1, 3, 'Encore Thalès.'), (2, 1, 'La lumiere va en ligne droite.'), (3, 1, 'Thalès prive.')) x (s, o, texte)
  join public.carnet_source s on s.id = ('d6190000-0000-4000-8000-00000000000' || x.s)::uuid;
insert into public.document_classe (id, classe_id, matiere_id, titre, contenu)
select ('d61a0000-0000-4000-8000-00000000000' || x.n)::uuid, ('d6120000-0000-4000-8000-00000000000' || x.c)::uuid,
       'd6140000-0000-4000-8000-000000000001', x.titre, 'Le cours sur Thalès.'
  from (values (1, 1, 'Lecon partagee'), (2, 1, 'Lecon deja copiee'), (3, 2, 'Lecon autre classe')) x (n, c, titre);
insert into public.cours_recupere (document_id, eleve_id, source_id)
select 'd61a0000-0000-4000-8000-000000000002', s.eleve_id, s.id
  from public.carnet_source s where s.id = 'd6190000-0000-4000-8000-000000000001';

set local role authenticated;
do $$
declare r record; n integer; t text;
begin
    -- 1. Une ligne par cours, sans accent ni article, avec le bon passage et son extrait marque.
    perform pg_temp.compte(6);
    select string_agg(titre, ',' order by titre) into t from public.rechercher_mes_cours('thales');
    if t is distinct from 'Lecon partagee,Triangles,Video sur Thalès' then raise exception '1 liste : %', t; end if;
    select * into r from public.rechercher_mes_cours('thales') where titre = 'Triangles';
    if r.origine <> 'carnet' or r.carnet_titre <> 'Geometrie' or r.passage_id is null or r.extrait not like '%⟦Thalès⟧%' then
        raise exception '1 passage : %', r;
    end if;
    select * into r from public.rechercher_mes_cours('thales') where origine = 'classe';
    if r.matiere <> 'A Maths T61' or r.carnet_id is not null or r.extrait is null then raise exception '1 classe : %', r; end if;
    select * into r from public.rechercher_mes_cours('thales') where titre like 'Video%';
    if r.extrait is not null or r.passage_id is not null then raise exception '1 lien : %', r; end if;

    -- 2. Le titre du carnet suffit ; « or » elargit ; une demande vide ne rend rien ; la limite tient.
    select count(*) into n from public.rechercher_mes_cours('geometrie');
    if n <> 1 then raise exception '2 carnet : %', n; end if;
    select count(*) into n from public.rechercher_mes_cours('triangle or lumiere');
    if n <> 2 then raise exception '2 ou : %', n; end if;
    select count(*) into n from public.rechercher_mes_cours('');
    if n <> 0 then raise exception '2 vide : %', n; end if;
    select count(*) into n from public.rechercher_mes_cours('thales', 1);
    if n <> 1 then raise exception '2 limite : %', n; end if;

    -- 3. L'autre eleve ne voit que les siens et les documents de sa classe ; prof et parent, rien.
    perform pg_temp.compte(7);
    select string_agg(titre, ',' order by titre) into t from public.rechercher_mes_cours('thales');
    if t is distinct from 'Lecon deja copiee,Lecon partagee,Thalès de l''autre' then raise exception '3 autre : %', t; end if;
    perform pg_temp.compte(4);
    select count(*) into n from public.rechercher_mes_cours('thales');
    if n <> 0 then raise exception '3 prof : %', n; end if;
    perform pg_temp.compte(8);
    select count(*) into n from public.rechercher_mes_cours('thales');
    if n <> 0 then raise exception '3 parent : %', n; end if;
end;
$$;

set local role anon;
do $$
begin
    perform public.rechercher_mes_cours('thales');
    raise exception '4 anonyme : accepte';
exception when insufficient_privilege then null;
end;
$$;

rollback;
