-- Regression 0055 : « NOM Prenom » donne le bon prenom a l'inscription.
-- A executer apres 0055 avec le role par defaut (postgres), sans « Run as ».
-- Donnees fictives, rollback final. Succes : le script se termine sans erreur.
begin;

insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values
    ('d5500000-0000-4000-8000-000000000001', 't55-1@test.local', now(), '{"full_name":"DOSSOU Afi"}'),
    ('d5500000-0000-4000-8000-000000000002', 't55-2@test.local', now(), '{"full_name":"Afi DOSSOU"}'),
    ('d5500000-0000-4000-8000-000000000003', 't55-3@test.local', now(), '{"full_name":"Afi Dossou"}'),
    ('d5500000-0000-4000-8000-000000000004', 't55-4@test.local', now(), '{"full_name":"DOSSOU AFI"}'),
    ('d5500000-0000-4000-8000-000000000005', 't55-5@test.local', now(), '{"prenom":"AFI","nom":"Dossou"}'),
    ('d5500000-0000-4000-8000-000000000006', 't55-6@test.local', now(), '{"full_name":"AFI"}');

do $$
declare
    v record;
begin
    for v in
        select u.email, u.prenom, u.nom, a.prenom as p, a.nom as n
        from public.utilisateur u
        join (values
            ('t55-1@test.local', 'Afi', 'DOSSOU'),
            ('t55-2@test.local', 'Afi', 'DOSSOU'),
            ('t55-3@test.local', 'Afi', 'Dossou'),
            ('t55-4@test.local', 'DOSSOU', 'AFI'),
            ('t55-5@test.local', 'AFI', 'Dossou'),
            ('t55-6@test.local', 'AFI', 'Utilisateur')
        ) as a(email, prenom, nom) on a.email = u.email
    loop
        if v.prenom <> v.p or v.nom <> v.n then
            raise exception '1: % donne prenom=% nom=%', v.email, v.prenom, v.nom;
        end if;
    end loop;
    if (select count(*) from public.utilisateur where email like 't55-%@test.local') <> 6 then
        raise exception '1: comptes manquants';
    end if;
    if has_function_privilege('authenticated', 'public.nom_et_prenom_inverses(text, text)', 'execute') then
        raise exception '2: fonction interne exposee';
    end if;
end;
$$;

rollback;
