-- Diagnostic en lecture seule : indique, pour chaque migration 0001-0065,
-- si un objet qu'elle cree (ou un changement qu'elle apporte) est present.
-- Ne modifie rien. Une ligne « MANQUANTE » = migration a (re)jouer.
-- 0003 et 0004 sont entierement remplacees par 0020/0022/0023 : rien a verifier.
select migration,
       case when present then 'OK' else 'MANQUANTE' end as etat,
       verifie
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
    ('0063', to_regclass('public.exercice_classe') is not null and to_regprocedure('public.noter_exercice_classe(uuid, text, text)') is not null, 'exercices de classe en trois niveaux'),
    ('0064', obj_description(to_regclass('public.exercice_classe'), 'pg_class') is not null, 'premier essai automatique'),
    ('0065', to_regclass('public.rattrapage_classe') is not null and to_regprocedure('public.rendre_rattrapage(uuid, jsonb)') is not null, 'seance de rattrapage'),
    ('0066', to_regprocedure('public.mes_travaux_a_faire()') is not null and to_regprocedure('public.fil_nouveautes()') is not null, 'travail a faire signale a l''eleve'),
    ('0067', to_regclass('public.carnet_lecon') is not null, 'lecon pas a pas'),
    ('0068', to_regprocedure('public.bilan_eleve(uuid, uuid)') is not null, 'bilan d''un eleve'),
    ('0069', to_regclass('public.entraide_message') is not null and to_regprocedure('public.lire_entraide(uuid)') is not null, 'entraide de la classe')
) as v(migration, present, verifie)
order by migration;
