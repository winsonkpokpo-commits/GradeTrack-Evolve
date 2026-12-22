-- Regression 0028 : carnets prives, sources et recherche.
-- A executer apres 0028, de preference hors production.
-- Toutes les donnees sont fictives et annulees par le rollback final.
-- Succes : le script se termine sans erreur.
-- Executer avec le role par defaut (postgres), sans « Run as » / RLS dans
-- l'editeur : le script change lui-meme d'utilisateur.
begin;

--  01 eleve A (proprietaire), 02 eleve B, 03 admin systeme.
insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d2800000-0000-4000-8000-000000000001', 't28-a@test.local', now(), '{}'),
    ('d2800000-0000-4000-8000-000000000002', 't28-b@test.local', now(), '{}'),
    ('d2800000-0000-4000-8000-000000000003', 't28-admin@test.local', now(), '{}');
update public.utilisateur set role = 'admin_systeme'
 where id = 'd2800000-0000-4000-8000-000000000003';
delete from public.eleve where utilisateur_id = 'd2800000-0000-4000-8000-000000000003';

-- Matiere personnelle de B : A ne doit pas pouvoir l'utiliser.
insert into public.matiere (id, nom, eleve_id)
select 'd2810000-0000-4000-8000-000000000001', 'Matiere perso B t28', e.id
from public.eleve e where e.utilisateur_id = 'd2800000-0000-4000-8000-000000000002';

set local role authenticated;

do $$
declare
    v_carnet uuid;
    v_source uuid;
    v_lien uuid;
    v_nb integer;
    v_extrait text;
    v_refuse boolean;
begin
    -- 1. A cree un carnet et ajoute une source texte en trois passages.
    perform set_config('request.jwt.claims',
        '{"sub":"d2800000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    insert into public.carnet (eleve_id, titre)
    values (public.current_eleve_id(), 'PCT — électricité')
    returning id into v_carnet;
    -- Valeurs transmises aux blocs suivants (reglages de transaction, sans table).
    perform set_config('t28.carnet', v_carnet::text, true);
    perform set_config('t28.eleve_a', public.current_eleve_id()::text, true);

    v_source := public.ajouter_source_carnet(v_carnet, 'texte', 'Cours du 12 novembre', null,
        array[
            'La loi d''Ohm relie la tension, l''intensité et la résistance : U = R × I.',
            '   ',
            'Les résistances en série s''additionnent.',
            'En dérivation, la tension est la même aux bornes de chaque dipôle.'
        ]);
    perform set_config('t28.source', v_source::text, true);

    select count(*) into v_nb from public.carnet_passage where source_id = v_source;
    if v_nb <> 3 then
        raise exception '1: 3 passages attendus (passage vide retire), % trouves', v_nb;
    end if;
    if (select nb_caracteres from public.carnet_source where id = v_source) <= 0 then
        raise exception '1: nb_caracteres non calcule';
    end if;

    -- 2. Recherche insensible aux accents, avec l'extrait surligne.
    select extrait into v_extrait
    from public.rechercher_carnet(v_carnet, 'resistances serie')
    order by rang desc limit 1;
    if v_extrait is null or v_extrait not like '%⟦%⟧%' then
        raise exception '2: la recherche aurait du trouver le passage surligne (%)', v_extrait;
    end if;
    if (select ordre from public.rechercher_carnet(v_carnet, 'résistances série') limit 1) <> 2 then
        raise exception '2: le meilleur passage devrait etre le numero 2';
    end if;
    if exists (select 1 from public.rechercher_carnet(v_carnet, 'photosynthèse')) then
        raise exception '2: aucun resultat attendu pour un terme absent';
    end if;
    if exists (select 1 from public.rechercher_carnet(v_carnet, '')) then
        raise exception '2: une requete vide ne renvoie rien';
    end if;

    -- 3. Un lien sans texte est accepte ; un texte vide ou un lien sans URL non.
    v_lien := public.ajouter_source_carnet(v_carnet, 'lien', 'Simulation PhET',
        'https://phet.colorado.edu/fr/', null);
    if v_lien is null then
        raise exception '3: le lien aurait du etre ajoute';
    end if;
    v_refuse := false;
    begin
        perform public.ajouter_source_carnet(v_carnet, 'texte', 'Vide', null, array['  ']);
    exception when sqlstate 'PT422' then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: une source vide aurait du etre refusee'; end if;
    v_refuse := false;
    begin
        perform public.ajouter_source_carnet(v_carnet, 'lien', 'Sans URL', null, null);
    exception when check_violation then v_refuse := true;
    end;
    if not v_refuse then raise exception '3: un lien sans URL aurait du etre refuse'; end if;

    -- 4. Les sources ne s'ecrivent que par la fonction (pas d'insertion directe).
    v_refuse := false;
    begin
        insert into public.carnet_source (carnet_id, eleve_id, type, titre)
        values (v_carnet, public.current_eleve_id(), 'texte', 'Direct');
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '4: insertion directe de source autorisee'; end if;

    -- 5. Matiere personnelle d'un autre eleve refusee.
    v_refuse := false;
    begin
        update public.carnet set matiere_id = 'd2810000-0000-4000-8000-000000000001'
        where id = v_carnet;
    exception when sqlstate 'PT422' then v_refuse := true;
    end;
    if not v_refuse then raise exception '5: matiere d''un autre eleve acceptee'; end if;
end;
$$;

do $$
declare
    v_carnet uuid := current_setting('t28.carnet')::uuid;
    v_lignes integer;
    v_refuse boolean;
begin
    -- 6. B ne voit rien du carnet de A et ne peut rien y faire.
    perform set_config('request.jwt.claims',
        '{"sub":"d2800000-0000-4000-8000-000000000002","role":"authenticated"}', true);
    if exists (select 1 from public.carnet where id = v_carnet)
       or exists (select 1 from public.carnet_source where carnet_id = v_carnet)
       or exists (select 1 from public.carnet_passage)
       or exists (select 1 from public.rechercher_carnet(v_carnet, 'résistance')) then
        raise exception '6: B voit des donnees du carnet de A';
    end if;
    v_refuse := false;
    begin
        perform public.ajouter_source_carnet(v_carnet, 'texte', 'Intrus', null, array['texte']);
    exception when sqlstate 'PT404' then v_refuse := true;
    end;
    if not v_refuse then raise exception '6: B a ajoute une source au carnet de A'; end if;
    delete from public.carnet where id = v_carnet;
    get diagnostics v_lignes = row_count;
    if v_lignes <> 0 then raise exception '6: B a supprime le carnet de A'; end if;
    update public.carnet set titre = 'pirate' where id = v_carnet;
    get diagnostics v_lignes = row_count;
    if v_lignes <> 0 then raise exception '6: B a modifie le carnet de A'; end if;
    v_refuse := false;
    begin
        insert into public.carnet (eleve_id, titre)
        values (current_setting('t28.eleve_a')::uuid, 'Carnet impose a A');
    exception when insufficient_privilege then v_refuse := true;
    end;
    if not v_refuse then raise exception '6: B a cree un carnet au nom de A'; end if;

    -- 7. Meme l'admin systeme ne lit pas les carnets par l'API.
    perform set_config('request.jwt.claims',
        '{"sub":"d2800000-0000-4000-8000-000000000003","role":"authenticated"}', true);
    if exists (select 1 from public.carnet) or exists (select 1 from public.carnet_passage) then
        raise exception '7: l''admin systeme lit les carnets des eleves';
    end if;
    v_refuse := false;
    begin
        perform public.ajouter_source_carnet(v_carnet, 'texte', 'Admin', null, array['texte']);
    exception when sqlstate 'PT403' then v_refuse := true;
    end;
    if not v_refuse then raise exception '7: un compte sans fiche eleve a ajoute une source'; end if;

    -- 8. A supprime une source puis le carnet : tout part en cascade.
    perform set_config('request.jwt.claims',
        '{"sub":"d2800000-0000-4000-8000-000000000001","role":"authenticated"}', true);
    delete from public.carnet_source where id = current_setting('t28.source')::uuid;
    if exists (select 1 from public.carnet_passage
               where source_id = current_setting('t28.source')::uuid) then
        raise exception '8: passages restants apres suppression de la source';
    end if;
    delete from public.carnet where id = v_carnet;
    if exists (select 1 from public.carnet_source where carnet_id = v_carnet) then
        raise exception '8: sources restantes apres suppression du carnet';
    end if;
end;
$$;

reset role;

do $$
begin
    -- 9. Aucun acces anonyme.
    if has_table_privilege('anon', 'public.carnet', 'select')
       or has_table_privilege('anon', 'public.carnet_passage', 'select')
       or has_function_privilege('anon', 'public.ajouter_source_carnet(uuid, text, text, text, text[])', 'execute')
       or has_function_privilege('anon', 'public.rechercher_carnet(uuid, text, integer)', 'execute') then
        raise exception '9: acces anonyme aux carnets';
    end if;
end;
$$;

-- 10. Limite de 30 carnets par eleve.
do $$
declare
    v_eleve uuid := (select id from public.eleve
                     where utilisateur_id = 'd2800000-0000-4000-8000-000000000002');
    v_refuse boolean := false;
begin
    insert into public.carnet (eleve_id, titre)
    select v_eleve, 'Carnet ' || g from generate_series(1, 30) g;
    begin
        insert into public.carnet (eleve_id, titre) values (v_eleve, 'Carnet 31');
    exception when sqlstate 'PT413' then v_refuse := true;
    end;
    if not v_refuse then raise exception '10: plus de 30 carnets acceptes'; end if;
end;
$$;

rollback;
