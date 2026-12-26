-- A executer UNE fois dans le SQL Editor, avant de connecter Supabase a GitHub.
--
-- Les migrations 0001 a 0063 ont ete executees a la main : Supabase ne les connait pas et
-- voudrait les relancer. Ce script les inscrit dans son historique. Il ne touche a aucune
-- donnee de GradeTrack, et refuse de s'executer si l'une des migrations manque.
--
-- Resultat attendu : 63 migrations inscrites, et « rien a corriger ».
begin;

do $$
declare
    v_manquantes text;
begin
    select string_agg(v.migration, ', ' order by v.migration) into v_manquantes
      from (values
    ('0001', to_regclass('public.utilisateur') is not null, 'table utilisateur'),
    ('0002', exists (select 1 from pg_trigger where tgname = 'on_auth_user_created'
                     and tgrelid = 'auth.users'::regclass), 'trigger on_auth_user_created'),
    ('0005', exists (select 1 from public.matiere where code = 'MAT'), 'matiere MAT du catalogue'),
    ('0006', exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'matiere' and column_name = 'eleve_id'), 'colonne matiere.eleve_id'),
    ('0007', exists (select 1 from pg_constraint where conname = 'note_type_valide'
                     and pg_get_constraintdef(oid) like '%char_length%'), 'types d''evaluation libres'),
    ('0008', exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'trimestre' and column_name = 'eleve_id'), 'colonne trimestre.eleve_id'),
    ('0009', exists (select 1 from pg_policies where schemaname = 'public'
                     and tablename = 'recommandation_ia' and policyname = 'recommandation_select'), 'policy recommandation_select'),
    ('0010', to_regclass('public.seance_etude') is not null, 'table seance_etude'),
    ('0011', to_regclass('public.feedback_ressource') is not null, 'table feedback_ressource'),
    ('0012', to_regclass('public.professeur_classe') is not null, 'table professeur_classe'),
    ('0013', to_regprocedure('public.accept_school_invitation(uuid)') is not null, 'fonction accept_school_invitation'),
    ('0014', to_regprocedure('public.lister_invitations_scolaires()') is not null, 'fonction lister_invitations_scolaires'),
    ('0015', to_regprocedure('public.can_manage_school_link(uuid)') is not null, 'fonction can_manage_school_link'),
    ('0016', to_regclass('public.admin_etablissement_onboarding') is not null, 'table admin_etablissement_onboarding'),
    ('0017', to_regprocedure('public.lister_emploi_du_temps_scolaire_eleve()') is not null, 'fonction lister_emploi_du_temps_scolaire_eleve'),
    ('0018', exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'parent' and column_name = 'statut'), 'colonne parent.statut'),
    ('0019', to_regprocedure('public.activer_lien_parent(uuid,uuid)') is not null
             and to_regprocedure('public.lister_demandes_parent_eleve()') is not null, 'fonctions activer_lien_parent(2 args), lister_demandes_parent_eleve'),
    ('0020', to_regclass('public.invitation_parent') is not null, 'table invitation_parent'),
    ('0021', exists (select 1 from pg_constraint where conname = 'eleve_utilisateur_id_fkey'
                     and confdeltype = 'c'), 'eleve -> utilisateur on delete cascade'),
    ('0022', exists (select 1 from pg_proc where proname = 'handle_new_user'
                     and prosrc like '%utilisateur_email_key%')
             or to_regprocedure('public.provisionner_profil_utilisateur(uuid)') is not null,
             'handle_new_user gere le conflit d''e-mail (remplace par 0026)'),
    ('0023', not exists (select 1 from pg_policies where schemaname = 'public'
                     and tablename = 'professeur' and policyname in ('professeur_insert', 'professeur_update'))
             and not has_column_privilege('authenticated', 'public.utilisateur', 'role', 'UPDATE'), 'role et professeur verrouilles'),
    ('0024', to_regprocedure('public.lister_liaisons_scolaires()') is not null, 'fonction lister_liaisons_scolaires'),
    ('0025', to_regclass('public.invitation_professeur') is not null
             and to_regprocedure('public.accepter_invitation_professeur(uuid)') is not null, 'invitations professeur'),
    ('0026', to_regprocedure('public.provisionner_profil_utilisateur(uuid)') is not null, 'reinscription apres suppression de compte'),
    ('0027', exists (select 1 from information_schema.columns where table_schema = 'public'
                     and table_name = 'ressource' and column_name = 'niveaux'), 'ressources par matiere et niveau'),
    ('0028', to_regclass('public.carnet_passage') is not null
             and to_regprocedure('public.rechercher_carnet(uuid, text, integer)') is not null, 'carnets, sources et recherche'),
    ('0029', to_regclass('public.question_quiz') is not null
             and to_regprocedure('public.reviser_fiche(uuid, text)') is not null, 'fiches, revisions et quiz'),
    ('0030', to_regclass('public.usage_ia') is not null
             and to_regprocedure('public.reserver_generation_ia(integer)') is not null, 'generation IA et quota'),
    ('0031', to_regclass('public.objectif_matiere') is not null, 'objectifs de moyenne par matiere'),
    ('0032', not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'matiere' and policyname = 'matiere_public_read'), 'politiques orphelines de matiere retirees'),
    ('0033', not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'parent' and policyname = 'parent_delete'), 'politiques orphelines de classe et parent retirees'),
    ('0034', to_regprocedure('public.supprimer_mon_compte(text)') is not null, 'suppression de son compte'),
    ('0035', to_regprocedure('public.lister_libelles_suivi(uuid)') is not null, 'noms des matieres pour le suivi parent'),
    ('0036', to_regprocedure('public.modifier_profil_etablissement(uuid, text, text, text, text, text, text)') is not null, 'profil d''etablissement beninois'),
    ('0037', to_regprocedure('public.traiter_demande_classe(uuid, boolean)') is not null, 'code de classe et professeur principal'),
    ('0038', to_regprocedure('public.passer_annee_scolaire(uuid, text, jsonb, jsonb)') is not null, 'annees scolaires et passage de classe'),
    ('0039', to_regprocedure('public.importer_liste_classe(uuid, jsonb)') is not null, 'liste d''eleves d''une classe'),
    ('0040', to_regprocedure('public.lister_equipe_direction(uuid)') is not null, 'fonctions de l''equipe de direction'),
    ('0041', to_regprocedure('public.tableau_bord_etablissement(uuid, integer)') is not null, 'tableau de bord de l''etablissement'),
    ('0042', to_regclass('public.journal_note') is not null and to_regprocedure('public.publier_evaluation(uuid, boolean, boolean)') is not null, 'evaluations et journal des notes'),
    ('0043', to_regclass('public.professeur_matiere') is not null and to_regprocedure('public.attribuer_matieres(uuid, jsonb)') is not null, 'professeur de chaque matiere'),
    ('0044', to_regprocedure('public.moyennes_classe(uuid, integer)') is not null, 'moyennes officielles et rangs'),
    ('0045', to_regclass('public.bulletin') is not null and to_regprocedure('public.mes_bulletins(uuid)') is not null, 'bulletins et conseil de classe'),
    ('0046', to_regclass('public.appel_absence') is not null and to_regprocedure('public.mes_absences(uuid)') is not null, 'appel et absences'),
    ('0047', to_regprocedure('public.mes_nouveautes()') is not null, 'fil de nouveautes'),
    ('0048', to_regclass('public.annonce') is not null and to_regprocedure('public.mon_cahier(uuid)') is not null, 'cahier de texte, documents et annonces'),
    ('0049', to_regclass('public.quiz_classe') is not null and to_regprocedure('public.eleves_a_surveiller(uuid, uuid)') is not null, 'eleves a surveiller et quiz de classe'),
    ('0050', to_regclass('public.message_ecole') is not null and to_regprocedure('public.mes_conversations()') is not null, 'messagerie professeur-parent'),
    ('0051', to_regclass('public.journal_export') is not null and to_regprocedure('public.lister_exports(uuid)') is not null, 'exports et journal des telechargements'),
    ('0052', to_regprocedure('public.supervision_systeme()') is not null, 'supervision du systeme'),
    ('0053', to_regclass('public.photo_eleve') is not null and to_regprocedure('public.lire_fiches_classe(uuid)') is not null, 'logo, photos, matricules et groupes des bulletins'),
    ('0054', to_regclass('public.carnet_guide') is not null, 'essentiel d''un cours prepare par l''IA'),
    ('0055', to_regprocedure('public.nom_et_prenom_inverses(text, text)') is not null, 'nom et prenom dans le bon ordre'),
    ('0056', to_regclass('public.cours_classe') is not null and to_regprocedure('public.recuperer_cours_classe(uuid)') is not null, 'cours partages par le professeur'),
    ('0057', to_regclass('public.carnet_carte') is not null, 'carte mentale d''un cours'),
    ('0058', to_regprocedure('public.choisir_calendrier(text)') is not null, 'trimestres ou semestres au choix'),
    ('0059', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'carnet' and column_name = 'niveau_travail'), 'niveau de travail d''un carnet'),
    ('0060', to_regclass('public.exercice') is not null, 'exercices d''un cours'),
    ('0061', to_regprocedure('public.rechercher_mes_cours(text, integer)') is not null, 'recherche dans tous les cours'),
    ('0062', to_regclass('public.examen_eleve') is not null and to_regprocedure('public.completer_lien_carnet(uuid, text[])') is not null, 'examens, liens des seances et texte des pages'),
    ('0063', to_regclass('public.exercice_classe') is not null and to_regprocedure('public.noter_exercice_classe(uuid, text, text)') is not null, 'exercices de classe en trois niveaux')
      ) as v(migration, present, verifie)
     where not v.present;
    if v_manquantes is not null then
        raise exception 'Rien n''a ete inscrit. Migrations absentes de la base : %.', v_manquantes;
    end if;
end;
$$;

-- Memes table et colonnes que l'outil de Supabase.
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text not null primary key);
alter table supabase_migrations.schema_migrations add column if not exists statements text[];
alter table supabase_migrations.schema_migrations add column if not exists name text;

insert into supabase_migrations.schema_migrations (version, name) values
    ('0001', 'schema_initial'),
    ('0002', 'provisioning_auto'),
    ('0003', 'durcissement_liaisons'),
    ('0004', 'force_public_signup_role_eleve'),
    ('0005', 'seed_catalogue_matieres'),
    ('0006', 'matieres_personnelles'),
    ('0007', 'types_evaluation_libres'),
    ('0008', 'periodes_personnelles'),
    ('0009', 'recommandation_student_access'),
    ('0010', 'planification_eleve'),
    ('0011', 'catalogue_ressources'),
    ('0012', 'mode_scolaire_consentement'),
    ('0013', 'mode_scolaire_rls'),
    ('0014', 'mode_scolaire_contexte_invitation'),
    ('0015', 'fix_liaison_rls_recursion'),
    ('0016', 'admin_etablissement_onboarding'),
    ('0017', 'phase7_professeur_referentiels_notes'),
    ('0018', 'phase8_parent_consentement'),
    ('0019', 'phase8_parent_lien_scoped_rpcs'),
    ('0020', 'phase8_demande_lien_parent'),
    ('0021', 'auth_provisioning_hardening'),
    ('0022', 'auth_provisioning_trigger_conflict'),
    ('0023', 'verrouillage_roles_et_professeurs'),
    ('0024', 'reparations_flux_et_consentement'),
    ('0025', 'invitation_professeur'),
    ('0026', 'profil_orphelin_reinscription'),
    ('0027', 'catalogue_ressources_benin'),
    ('0028', 'carnet_sources_recherche'),
    ('0029', 'carnet_fiches_quiz'),
    ('0030', 'generation_ia'),
    ('0031', 'objectif_matiere'),
    ('0032', 'matiere_politiques_orphelines'),
    ('0033', 'politiques_orphelines_classe_parent'),
    ('0034', 'suppression_compte'),
    ('0035', 'libelles_suivi_parent'),
    ('0036', 'etablissement_benin'),
    ('0037', 'code_classe'),
    ('0038', 'annee_scolaire'),
    ('0039', 'liste_classe'),
    ('0040', 'equipe_direction'),
    ('0041', 'tableau_bord_etablissement'),
    ('0042', 'evaluations'),
    ('0043', 'professeur_matiere'),
    ('0044', 'moyennes_officielles'),
    ('0045', 'bulletins'),
    ('0046', 'appel_absences'),
    ('0047', 'nouveautes'),
    ('0048', 'cahier_annonces'),
    ('0049', 'quiz_signaux'),
    ('0050', 'messagerie'),
    ('0051', 'exports'),
    ('0052', 'supervision'),
    ('0053', 'bulletins_complets'),
    ('0054', 'guide_cours'),
    ('0055', 'prenom_et_nom'),
    ('0056', 'cours_partages'),
    ('0057', 'carte_mentale'),
    ('0058', 'calendrier_eleve'),
    ('0059', 'niveau_travail'),
    ('0060', 'exercices'),
    ('0061', 'recherche'),
    ('0062', 'planning_examens'),
    ('0063', 'exercices_niveaux')
on conflict (version) do nothing;

commit;

-- Une version sans fichier dans le depot bloquerait la connexion a GitHub.
select count(*) filter (where version ~ '^00[0-9]{2}$' and version between '0001' and '0063') as migrations_inscrites,
       coalesce('A CORRIGER, versions inconnues : '
           || string_agg(version, ', ' order by version)
                filter (where version !~ '^00[0-9]{2}$' or version not between '0001' and '0063'),
           'rien a corriger') as bilan
  from supabase_migrations.schema_migrations;
