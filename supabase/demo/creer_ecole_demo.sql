-- =============================================================================
-- École de démonstration : comptes, notes et vie de classe VIRTUELS.
--
-- 1. Copiez ce fichier dans l'éditeur SQL de Supabase.
-- 2. LÀ-BAS (pas dans ce fichier), remplacez À_CHOISIR par votre mot de passe,
--    12 caractères au moins. Il ouvre tous les comptes de démonstration.
-- 3. Pour la page Supervision, choisissez un DEUXIÈME mot de passe, différent :
--    ce compte voit tout le système, ne le donnez à personne. Laissé tel quel,
--    ce compte n'est pas créé.
-- 4. Lancez. Si Supabase demande une confirmation, choisissez « Run without RLS » :
--    les tables créées ici sont provisoires. Le tableau affiché à la fin donne les adresses.
--
-- Les adresses finissent par @demo.gradetrack.test : aucun e-mail n'est envoyé.
-- Tout s'enlève avec supprimer_ecole_demo.sql, sans toucher aux vrais comptes.
-- Tout est créé ensemble : en cas d'erreur, rien ne reste.
-- =============================================================================
do $demo$
declare
    v_mot_de_passe text := 'À_CHOISIR';
    v_mot_de_passe_supervision text := 'À_CHOISIR';

    c_ecole constant uuid := 'de000000-0000-4000-8000-000000000001';
    c_domaine constant text := '@demo.gradetrack.test';
    v_jour constant date := (now() at time zone 'Africa/Porto-Novo')::date;
    v_an constant integer := extract(year from v_jour - interval '7 months')::integer;
    v_annee uuid;
    v_empreinte text;
    v_compte record;
    v_eval record;
    v_id uuid;
    v_manque text;
begin
    if v_mot_de_passe = 'À_CHOISIR' or char_length(v_mot_de_passe) < 12 then
        raise exception 'Choisissez d''abord un mot de passe de 12 caractères au moins, en haut du script (v_mot_de_passe).';
    end if;
    if v_mot_de_passe_supervision <> 'À_CHOISIR'
       and (char_length(v_mot_de_passe_supervision) < 12 or v_mot_de_passe_supervision = v_mot_de_passe) then
        raise exception 'Le mot de passe de supervision doit avoir 12 caractères au moins et être différent du premier.';
    end if;
    if exists (select 1 from public.etablissement e where e.id = c_ecole)
       or exists (select 1 from auth.users u where u.email like '%' || c_domaine) then
        raise exception 'La démonstration existe déjà. Lancez d''abord supprimer_ecole_demo.sql pour repartir de zéro.';
    end if;
    -- crypt() est dans « extensions » chez Supabase.
    perform set_config('search_path', 'public, extensions', true);

    -- 1. Comptes ----------------------------------------------------------------
    create temporary table demo_compte on commit drop as
    select gen_random_uuid() as id, x.cle, x.role, x.nom, x.prenom, x.code
      from (values
        ('directeur', 'admin_etablissement', 'DEMO', 'Directeur', null),
        ('censeur', 'admin_etablissement', 'DEMO', 'Censeur', null),
        ('surveillant', 'admin_etablissement', 'DEMO', 'Surveillant', null),
        ('prof.maths', 'professeur', 'AGBODJI', 'Prosper', 'MAT'),
        ('prof.pct', 'professeur', 'DOSSOU', 'Clarisse', 'PHC'),
        ('prof.svt', 'professeur', 'KOUDJO', 'Bernadin', 'SVT'),
        ('prof.francais', 'professeur', 'ZINSOU', 'Honorine', 'FRA'),
        ('prof.anglais', 'professeur', 'BIO', 'Rachidath', 'ANG'),
        ('prof.histoire', 'professeur', 'AHOUANSOU', 'Gildas', 'HGE'),
        ('prof.philo', 'professeur', 'TOSSOU', 'Edwige', 'PHI'),
        ('prof.eps', 'professeur', 'SABI', 'Moussa', 'EPS'),
        ('eleve.seul', 'eleve', 'DEMO', 'Autonome', null)) x (cle, role, nom, prenom, code)
    union all
    select gen_random_uuid(), 'eleve' || lpad(n::text, 2, '0'), 'eleve',
           (array['ADJOVI','HOUNSOU','GNONLONFOUN','AKPO','KPADONOU','CHABI','SOSSA','DJOSSOU','ALAPINI','OROU','FAGLA','TCHIBOZO'])[(n * 5) % 12 + 1],
           (array['Amour','Bénédicte','Carlos','Diane','Euloge','Fifamè','Gérard','Hermione','Issiaka','Judith','Kévin','Laure',
                  'Mariam','Noël','Olivia','Pascal','Rosine','Sèna','Thierry','Ulrich','Viviane','Wilfried','Yasmine','Zénabou',
                  'Aristide','Belvida','Cyrille','Dorcas','Espoir','Florent','Ghislaine','Hubert','Inès','Joël','Karima','Landry'])[n],
           null
      from generate_series(1, 36) n
    union all
    select gen_random_uuid(), 'parent' || n, 'parent', 'DEMO', 'Parent ' || n, null from generate_series(1, 6) n
    union all
    select gen_random_uuid(), 'supervision', 'admin_systeme', 'DEMO', 'Supervision', null
     where v_mot_de_passe_supervision <> 'À_CHOISIR';

    v_empreinte := crypt(v_mot_de_passe, gen_salt('bf', 10));
    for v_compte in select * from demo_compte loop
        insert into auth.users (
            instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
            confirmation_token, recovery_token, email_change_token_new, email_change
        ) values (
            '00000000-0000-0000-0000-000000000000', v_compte.id, 'authenticated', 'authenticated',
            v_compte.cle || c_domaine,
            case when v_compte.role = 'admin_systeme'
                 then crypt(v_mot_de_passe_supervision, gen_salt('bf', 10)) else v_empreinte end,
            now(), '{"provider":"email","providers":["email"]}',
            jsonb_build_object('nom', v_compte.nom, 'prenom', v_compte.prenom), now(), now(), '', '', '', ''
        );
        insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
        values (v_compte.id::text, v_compte.id,
                jsonb_build_object('sub', v_compte.id, 'email', v_compte.cle || c_domaine, 'email_verified', true),
                'email', now(), now(), now());
    end loop;
    -- Le profil « élève » est créé par l'inscription ; les autres rôles le remplacent.
    delete from public.eleve e using demo_compte d where e.utilisateur_id = d.id and d.role <> 'eleve';
    update public.utilisateur u set role = d.role::public.role_utilisateur from demo_compte d where u.id = d.id;
    if (select count(*) from public.utilisateur u join demo_compte d on d.id = u.id) <> (select count(*) from demo_compte) then
        raise exception 'Des profils manquent : vérifiez que toutes les migrations sont appliquées.';
    end if;

    -- 2. École, année, classes, matières ------------------------------------------
    insert into public.etablissement (id, nom, ville, departement, commune, type_etablissement, calendrier, admin_utilisateur_id)
    select c_ecole, 'École de démonstration', 'Cotonou', 'Littoral', 'Cotonou', 'college_prive', 'trimestre', d.id
      from demo_compte d where d.cle = 'directeur';
    insert into public.admin_etablissement_membre (etablissement_id, utilisateur_id, approuve_par_utilisateur_id, fonction)
    select c_ecole, d.id, x.id, d.cle from demo_compte d, demo_compte x
     where d.cle in ('directeur', 'censeur', 'surveillant') and x.cle = 'directeur'
    on conflict do nothing;
    insert into public.annee_scolaire (etablissement_id, libelle) values (c_ecole, v_an || '-' || (v_an + 1)) returning id into v_annee;
    -- Dates autour d'aujourd'hui : le premier trimestre vient de finir, le deuxième commence.
    insert into public.annee_periode (annee_id, rang, nom, date_debut, date_fin) values
        (v_annee, 1, 'Trimestre 1', v_jour - 95, v_jour - 12),
        (v_annee, 2, 'Trimestre 2', v_jour - 11, v_jour + 75),
        (v_annee, 3, 'Trimestre 3', v_jour + 76, v_jour + 150);

    create temporary table demo_classe on commit drop as
    select gen_random_uuid() as id, x.* from (values
        (1, '6e A', '6e', null), (2, '3e B', '3e', null), (3, 'Tle D1', 'Tle', 'D')) x (n, nom, niveau, serie);
    insert into public.classe (id, etablissement_id, nom, niveau, serie)
    select d.id, c_ecole, d.nom, d.niveau, d.serie from demo_classe d order by d.n;

    create temporary table demo_matiere on commit drop as
    select c.id as classe_id, c.n as classe_n, x.code, x.coef, p.id as prof_compte, m.id as matiere_id,
           (row_number() over (partition by c.n order by x.ordre))::integer as n
      from demo_classe c
     cross join lateral (values
        (1, 'MAT', case when c.n = 3 then 4 else 3 end), (2, 'FRA', case when c.n = 3 then 2 else 3 end),
        (3, 'PHC', case when c.n = 3 then 4 else 2 end), (4, 'SVT', case when c.n = 3 then 5 else 2 end),
        (5, 'ANG', 2), (6, 'HGE', 2), (7, 'PHI', 2), (8, 'EPS', 1), (9, 'CON', 1)) x (ordre, code, coef)
      left join lateral (select y.id from public.matiere y
                          where y.code = x.code and y.eleve_id is null order by y.created_at, y.id limit 1) m on true
      -- La conduite est notée par le professeur principal (maths).
      join demo_compte p on p.code = case when x.code = 'CON' then 'MAT' else x.code end
     where x.code <> 'PHI' or c.n = 3;
    select string_agg(distinct d.code, ', ') into v_manque from demo_matiere d where d.matiere_id is null;
    if v_manque is not null then
        raise exception 'Matières absentes du catalogue : %.', v_manque;
    end if;

    insert into public.maquette_pedagogique (etablissement_id, classe_id, matiere_id, coefficient)
    select c_ecole, d.classe_id, d.matiere_id, d.coef from demo_matiere d;
    insert into public.professeur (utilisateur_id, etablissement_id, specialite)
    select d.id, c_ecole, m.nom from demo_compte d
      join public.matiere m on m.id = (select x.matiere_id from demo_matiere x where x.code = d.code limit 1)
     where d.role = 'professeur';
    insert into public.professeur_classe (professeur_id, classe_id, etablissement_id, est_principal)
    select distinct p.id, d.classe_id, c_ecole, c.code = 'MAT'
      from demo_matiere d join demo_compte c on c.id = d.prof_compte
      join public.professeur p on p.utilisateur_id = c.id and p.etablissement_id = c_ecole;
    insert into public.professeur_matiere (classe_id, matiere_id, professeur_id)
    select d.classe_id, d.matiere_id, p.id from demo_matiere d
      join public.professeur p on p.utilisateur_id = d.prof_compte and p.etablissement_id = c_ecole
    on conflict do nothing;

    -- 3. Élèves (12 par classe) et parents ------------------------------------------
    create temporary table demo_eleve on commit drop as
    select x.n, (x.n - 1) % 12 + 1 as place, c.id as classe_id, c.n as classe_n, e.id as eleve_id, d.id as compte,
           gen_random_uuid() as liaison_id, gen_random_uuid() as inscription_id
      from generate_series(1, 36) x (n)
      join demo_compte d on d.cle = 'eleve' || lpad(x.n::text, 2, '0')
      join public.eleve e on e.utilisateur_id = d.id
      join demo_classe c on c.n = (x.n - 1) / 12 + 1;
    update public.eleve e
       set niveau = c.niveau, date_naissance = make_date(v_an - (array[11, 14, 17])[c.n], d.place, 5 + d.place)
      from demo_eleve d join demo_classe c on c.id = d.classe_id where e.id = d.eleve_id;
    insert into public.liaison_eleve_etablissement (id, eleve_id, etablissement_id, statut, date_debut)
    select d.liaison_id, d.eleve_id, c_ecole, 'actif', v_jour - 95 from demo_eleve d;
    insert into public.inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id, statut, date_debut)
    select d.inscription_id, d.liaison_id, d.classe_id, c_ecole, 'actif', v_jour - 95 from demo_eleve d;
    -- Deux noms de la liste de 6e A n'ont pas encore de compte.
    insert into public.liste_eleve (classe_id, nom, prenom, date_naissance)
    select c.id, x.nom, x.prenom, make_date(v_an - 11, x.mois, 12)
      from demo_classe c, (values ('GBAGUIDI', 'Mireille', 3), ('YAYA', 'Soulé', 8)) x (nom, prenom, mois) where c.n = 1;
    -- Parent 1 suit deux enfants, dans deux classes.
    insert into public.parent (utilisateur_id, eleve_id, lien, statut, consenti_le)
    select p.id, e.eleve_id, x.lien, 'actif', now()
      from (values (1, 1, 'mere'), (1, 13, 'mere'), (2, 2, 'pere'), (3, 3, 'mere'),
                   (4, 15, 'pere'), (5, 25, 'tuteur'), (6, 27, 'mere')) x (p, e, lien)
      join demo_compte p on p.cle = 'parent' || x.p
      join demo_eleve e on e.n = x.e;

    -- 4. Évaluations et notes ---------------------------------------------------------
    create temporary table demo_evaluation on commit drop as
    select gen_random_uuid() as id, d.classe_id, d.classe_n, d.matiere_id, d.code, d.prof_compte, d.n as matiere_n,
           t.id as trimestre_id, x.ordre, x.type, x.titre, v_jour - x.recul - d.n % 5 as jour
      from demo_matiere d
     cross join lateral (values
        (1, 1, 'interrogation', 'Interrogation 1', 82), (1, 2, 'interrogation', 'Interrogation 2', 60),
        (1, 3, 'devoir', 'Devoir surveillé', 38), (1, 4, 'composition', 'Composition', 17),
        (2, 5, 'interrogation', 'Interrogation 1', 2)) x (rang, ordre, type, titre, recul)
      join public.annee_periode ap on ap.annee_id = v_annee and ap.rang = x.rang
      join public.trimestre t on t.classe_id = d.classe_id and t.annee_periode_id = ap.id
     where d.code <> 'CON' or x.ordre = 3;
    insert into public.evaluation (id, classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, bareme, cree_par)
    select d.id, d.classe_id, d.matiere_id, d.trimestre_id, d.type,
           case when d.code = 'CON' then 'Conduite' else d.titre end, d.jour, 20, d.prof_compte
      from demo_evaluation d;
    -- Chaque élève a son niveau, ses points forts et un peu de hasard, toujours les mêmes.
    -- Le 3e de chaque classe baisse nettement en maths et en français.
    insert into public.evaluation_note (evaluation_id, inscription_id, statut, valeur)
    select v.id, e.inscription_id,
           case when z.absent then 'absent' when z.dispense then 'dispense' else 'note' end,
           case when not z.absent and not z.dispense then round(least(19.5, greatest(2,
                case when e.place = 3 and v.code in ('MAT', 'FRA') then case when v.ordre >= 4 then 6 else 14 end
                     when v.code = 'CON' then 14 + e.n % 5
                     else 7.5 + (e.n * 7) % 9 + ((hashtext(e.n || v.code) & 65535) % 5 - 2) end
                + ((hashtext(e.n || v.code || v.ordre) & 65535) % 7 - 3) * 0.5)) * 2) / 2 end
      from demo_evaluation v
      join demo_eleve e on e.classe_id = v.classe_id
     cross join lateral (select e.place = 5 and v.code = 'MAT' and v.ordre = 3 as absent,
                                e.place = 7 and v.code = 'EPS' as dispense) z;
    -- Publication par chaque professeur, comme dans l'application.
    for v_eval in select * from demo_evaluation order by jour, id loop
        perform set_config('request.jwt.claims',
            json_build_object('sub', v_eval.prof_compte, 'role', 'authenticated')::text, true);
        perform public.publier_evaluation(v_eval.id, true, false);
    end loop;
    perform set_config('request.jwt.claims', '', true);
    -- Un devoir de maths par classe reste à noter : pour essayer la saisie rapide.
    insert into public.evaluation (classe_id, matiere_id, trimestre_id, type, titre, date_evaluation, bareme, cree_par)
    select d.classe_id, d.matiere_id, d.trimestre_id, 'devoir', 'Devoir à noter', v_jour, 20, d.prof_compte
      from demo_evaluation d where d.code = 'MAT' and d.ordre = 5;

    -- 5. Emploi du temps, appels, cahier de texte ------------------------------------------
    insert into public.emploi_du_temps (classe_id, matiere_id, jour_semaine, heure_debut, heure_fin, salle)
    select c.id, d.matiere_id, j, h.debut, h.debut + interval '2 hours', 'Salle ' || c.n
      from demo_classe c
     cross join generate_series(1, 5) j
     cross join (values (0, time '08:00'), (1, time '10:00'), (2, time '15:00')) h (k, debut)
      join demo_matiere d on d.classe_id = c.id and d.code <> 'CON'
       and d.n = ((j - 1) * 3 + h.k + c.n) % (case when c.n = 3 then 8 else 7 end) + 1;

    -- Un appel par cours des 14 derniers jours.
    insert into public.appel (classe_id, matiere_id, jour, heure_debut, heure_fin, auteur_id)
    select t.classe_id, t.matiere_id, j::date, t.heure_debut, t.heure_fin, d.prof_compte
      from generate_series(v_jour - 14, v_jour - 1, interval '1 day') j
      join public.emploi_du_temps t on t.jour_semaine = extract(isodow from j)
      join demo_matiere d on d.classe_id = t.classe_id and d.matiere_id = t.matiere_id;
    -- Le 3e de chaque classe manque souvent, sans justification ; le 8e a été malade ; le 10e arrive en retard.
    insert into public.appel_absence (appel_id, inscription_id, statut, justifie, motif, justifie_par)
    select a.id, e.inscription_id, case when e.place = 10 then 'retard' else 'absent' end, e.place = 8,
           case when e.place = 8 then 'Maladie, certificat remis' end, case when e.place = 8 then s.id end
      from public.appel a
      join demo_eleve e on e.classe_id = a.classe_id
      join demo_compte s on s.cle = 'surveillant'
     where (e.place = 3 and extract(isodow from a.jour) = 5)
        or (e.place = 8 and a.jour = (select max(b.jour) from public.appel b where b.classe_id = a.classe_id))
        or (e.place = 10 and extract(isodow from a.jour) = 1 and a.heure_debut = time '08:00');

    insert into public.cahier_texte (classe_id, matiere_id, jour, contenu, travail, a_rendre_le, travail_le, auteur_id)
    select a.classe_id, a.matiere_id, a.jour, x.contenu,
           case when a.recent = 1 then x.travail end, case when a.recent = 1 then v_jour + 1 + d.n % 5 end,
           case when a.recent = 1 then now() end, d.prof_compte
      from (select distinct on (b.classe_id, b.matiere_id, b.jour) b.classe_id, b.matiere_id, b.jour,
                   dense_rank() over (partition by b.classe_id, b.matiere_id order by b.jour desc) as recent
              from public.appel b join demo_classe c on c.id = b.classe_id) a
      join demo_matiere d on d.classe_id = a.classe_id and d.matiere_id = a.matiere_id
      join (values
        ('MAT', 'Fractions : comparer et additionner.', 'Exercices 4 et 5 page 32.'),
        ('FRA', 'Le résumé : dégager les idées essentielles.', 'Résumer le texte étudié en dix lignes.'),
        ('PHC', 'Le circuit électrique : schéma et mesures.', 'Refaire le schéma au propre.'),
        ('SVT', 'La cellule : observation au microscope.', 'Légender le dessin de la cellule.'),
        ('ANG', 'Simple past : regular and irregular verbs.', 'Learn the list of irregular verbs.'),
        ('HGE', 'Les royaumes du Danxomè.', 'Préparer la carte des royaumes.'),
        ('PHI', 'La conscience : introduction.', 'Lire le texte distribué et noter la thèse.'),
        ('EPS', 'Course de relais.', 'Apporter sa tenue de sport.')) x (code, contenu, travail) on x.code = d.code
     where a.recent <= 2;

    -- 6. Annonces et messages ------------------------------------------------------------------
    insert into public.annonce (etablissement_id, classe_id, titre, message, auteur_id)
    select c_ecole, x.classe_id, x.titre, x.message, d.id
      from demo_compte d, (values
        (null::uuid, 'Réunion des parents', 'La réunion des parents d''élèves a lieu samedi à 9 h, dans la cour.'),
        ((select c.id from demo_classe c where c.n = 3), 'Examen blanc', 'L''examen blanc de la Tle D1 dure trois jours. Apportez votre carte scolaire.')) x (classe_id, titre, message)
     where d.cle = 'directeur';
    insert into public.conversation_ecole (etablissement_id, eleve_id, parent_id, professeur_id, parent_lu_le)
    select c_ecole, e.eleve_id, p.id, m.id, now() from demo_eleve e, demo_compte p, demo_compte m
     where e.n = 3 and p.cle = 'parent3' and m.cle = 'prof.maths' returning id into v_id;
    insert into public.message_ecole (conversation_id, du_professeur, texte, created_at) values
        (v_id, true, 'Bonjour, les notes de maths ont beaucoup baissé depuis la composition. Pouvons-nous en parler ?', now() - interval '26 hours'),
        (v_id, false, 'Bonjour, merci de me prévenir. Je peux passer vendredi après les cours.', now() - interval '3 hours');

    -- 7. Un élève sans école, qui saisit lui-même ses notes ---------------------------------------
    select e.id into v_id from public.eleve e join demo_compte d on d.id = e.utilisateur_id where d.cle = 'eleve.seul';
    with matieres as (
        insert into public.matiere (nom, eleve_id)
        select x.nom, v_id from unnest(array['Mathématiques', 'Français', 'Anglais', 'SVT']) x (nom)
        returning id, nom
    ), notes as (
        insert into public.note (eleve_id, matiere_id, valeur, coefficient, date_evaluation, type_evaluation)
        select v_id, m.id, 9 + (hashtext(m.nom || k) & 65535) % 9, 1 + k % 2, v_jour - k * 9,
               (array['interrogation', 'devoir', 'composition'])[k % 3 + 1]
          from matieres m, generate_series(1, 4) k
    )
    insert into public.objectif_matiere (eleve_id, matiere_id, moyenne_visee)
    select v_id, m.id, 14 from matieres m where m.nom in ('Mathématiques', 'Français');
end;
$demo$;

-- Les comptes à essayer.
select u.email as adresse, x.a_voir
  from (values
    (1, 'directeur', 'Tableau de bord, bulletins, équipe, exports'),
    (2, 'censeur', 'Moyennes, bulletins'),
    (3, 'surveillant', 'Appels, absences, justifications'),
    (4, 'prof.maths', 'Professeur principal de 3 classes, un devoir à noter'),
    (5, 'prof.francais', 'Aussi : prof.pct, prof.svt, prof.anglais, prof.histoire, prof.philo, prof.eps'),
    (6, 'eleve01', '6e A. Élèves 01 à 12 en 6e A, 13 à 24 en 3e B, 25 à 36 en Tle D1'),
    (7, 'eleve03', 'Élève en baisse et souvent absent'),
    (8, 'eleve.seul', 'Élève sans école : saisit ses notes, fixe ses objectifs'),
    (9, 'parent1', 'Deux enfants, dans deux classes'),
    (10, 'parent3', 'Un message du professeur de maths'),
    (11, 'supervision', 'Page Supervision du système')) x (n, cle, a_voir)
  join auth.users u on u.email = x.cle || '@demo.gradetrack.test'
 order by x.n;
