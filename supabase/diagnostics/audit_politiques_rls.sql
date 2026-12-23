-- Diagnostic en lecture seule : compare les politiques RLS de la base en ligne
-- a celles creees par les migrations 0001-0053. Fichier genere par
-- « npm run sql:audit » (ne pas modifier a la main) ; la CI verifie qu'il est a jour.
-- Resultat attendu : aucune ligne. Chaque ligne est un ecart :
--   EN TROP        politique absente des migrations (souvent a retirer)
--   MANQUANTE      politique des migrations absente en ligne (migration non jouee ?)
--   COMMANDE       meme nom mais autre commande (SELECT, INSERT...)
--   RLS COUPEE     table des migrations dont la RLS est desactivee
--   TABLE EN TROP  table publique inconnue des migrations
with attendu (table_nom, politique, commande) as (values
    ('carnet', 'carnet_delete', 'DELETE'),
    ('carnet', 'carnet_insert', 'INSERT'),
    ('carnet', 'carnet_select', 'SELECT'),
    ('carnet', 'carnet_update', 'UPDATE'),
    ('carnet_passage', 'carnet_passage_select', 'SELECT'),
    ('carnet_source', 'carnet_source_delete', 'DELETE'),
    ('carnet_source', 'carnet_source_select', 'SELECT'),
    ('carnet_source', 'carnet_source_update', 'UPDATE'),
    ('classe', 'classe_delete', 'DELETE'),
    ('classe', 'classe_insert', 'INSERT'),
    ('classe', 'classe_select', 'SELECT'),
    ('classe', 'classe_update', 'UPDATE'),
    ('disponibilite_eleve', 'disponibilite_eleve_delete', 'DELETE'),
    ('disponibilite_eleve', 'disponibilite_eleve_insert', 'INSERT'),
    ('disponibilite_eleve', 'disponibilite_eleve_select', 'SELECT'),
    ('disponibilite_eleve', 'disponibilite_eleve_update', 'UPDATE'),
    ('eleve', 'eleve_select', 'SELECT'),
    ('eleve', 'eleve_update', 'UPDATE'),
    ('emploi_du_temps', 'edt_delete', 'DELETE'),
    ('emploi_du_temps', 'edt_insert', 'INSERT'),
    ('emploi_du_temps', 'edt_select', 'SELECT'),
    ('emploi_du_temps', 'edt_update', 'UPDATE'),
    ('etablissement', 'etablissement_delete', 'DELETE'),
    ('etablissement', 'etablissement_insert', 'INSERT'),
    ('etablissement', 'etablissement_select', 'SELECT'),
    ('etablissement', 'etablissement_update', 'UPDATE'),
    ('feedback_ressource', 'feedback_ressource_delete', 'DELETE'),
    ('feedback_ressource', 'feedback_ressource_insert', 'INSERT'),
    ('feedback_ressource', 'feedback_ressource_select', 'SELECT'),
    ('feedback_ressource', 'feedback_ressource_update', 'UPDATE'),
    ('fiche', 'fiche_delete', 'DELETE'),
    ('fiche', 'fiche_insert', 'INSERT'),
    ('fiche', 'fiche_select', 'SELECT'),
    ('fiche', 'fiche_update', 'UPDATE'),
    ('inscription_eleve_classe', 'inscription_eleve_select', 'SELECT'),
    ('invitation_eleve_etablissement', 'invitation_eleve_insert', 'INSERT'),
    ('invitation_eleve_etablissement', 'invitation_eleve_select', 'SELECT'),
    ('liaison_eleve_etablissement', 'liaison_select', 'SELECT'),
    ('maquette_pedagogique', 'maquette_delete', 'DELETE'),
    ('maquette_pedagogique', 'maquette_insert', 'INSERT'),
    ('maquette_pedagogique', 'maquette_select', 'SELECT'),
    ('maquette_pedagogique', 'maquette_update', 'UPDATE'),
    ('matiere', 'matiere_personal_delete', 'DELETE'),
    ('matiere', 'matiere_personal_insert', 'INSERT'),
    ('matiere', 'matiere_personal_update', 'UPDATE'),
    ('matiere', 'matiere_select', 'SELECT'),
    ('matiere', 'matiere_write', 'ALL'),
    ('note', 'note_delete', 'DELETE'),
    ('note', 'note_insert', 'INSERT'),
    ('note', 'note_select', 'SELECT'),
    ('note', 'note_update', 'UPDATE'),
    ('notification', 'notification_delete', 'DELETE'),
    ('notification', 'notification_insert', 'INSERT'),
    ('notification', 'notification_select', 'SELECT'),
    ('notification', 'notification_update', 'UPDATE'),
    ('objectif_matiere', 'objectif_matiere_delete', 'DELETE'),
    ('objectif_matiere', 'objectif_matiere_insert', 'INSERT'),
    ('objectif_matiere', 'objectif_matiere_select', 'SELECT'),
    ('objectif_matiere', 'objectif_matiere_update', 'UPDATE'),
    ('parent', 'parent_select', 'SELECT'),
    ('plan_etude', 'plan_etude_delete', 'DELETE'),
    ('plan_etude', 'plan_etude_insert', 'INSERT'),
    ('plan_etude', 'plan_etude_select', 'SELECT'),
    ('plan_etude', 'plan_etude_update', 'UPDATE'),
    ('professeur', 'professeur_delete', 'DELETE'),
    ('professeur', 'professeur_select', 'SELECT'),
    ('professeur_classe', 'professeur_classe_delete', 'DELETE'),
    ('professeur_classe', 'professeur_classe_insert', 'INSERT'),
    ('professeur_classe', 'professeur_classe_select', 'SELECT'),
    ('professeur_classe', 'professeur_classe_update', 'UPDATE'),
    ('question_quiz', 'question_quiz_delete', 'DELETE'),
    ('question_quiz', 'question_quiz_insert', 'INSERT'),
    ('question_quiz', 'question_quiz_select', 'SELECT'),
    ('question_quiz', 'question_quiz_update', 'UPDATE'),
    ('recommandation_ia', 'recommandation_delete', 'DELETE'),
    ('recommandation_ia', 'recommandation_insert', 'INSERT'),
    ('recommandation_ia', 'recommandation_select', 'SELECT'),
    ('recommandation_ia', 'recommandation_update', 'UPDATE'),
    ('ressource', 'ressource_select', 'SELECT'),
    ('ressource', 'ressource_write', 'ALL'),
    ('revision_fiche', 'revision_fiche_select', 'SELECT'),
    ('seance_etude', 'seance_etude_delete', 'DELETE'),
    ('seance_etude', 'seance_etude_insert', 'INSERT'),
    ('seance_etude', 'seance_etude_select', 'SELECT'),
    ('seance_etude', 'seance_etude_update', 'UPDATE'),
    ('tentative_quiz', 'tentative_quiz_delete', 'DELETE'),
    ('tentative_quiz', 'tentative_quiz_insert', 'INSERT'),
    ('tentative_quiz', 'tentative_quiz_select', 'SELECT'),
    ('trimestre', 'trimestre_delete', 'DELETE'),
    ('trimestre', 'trimestre_insert', 'INSERT'),
    ('trimestre', 'trimestre_select', 'SELECT'),
    ('trimestre', 'trimestre_update', 'UPDATE'),
    ('type_evaluation_classe', 'type_evaluation_classe_delete', 'DELETE'),
    ('type_evaluation_classe', 'type_evaluation_classe_insert', 'INSERT'),
    ('type_evaluation_classe', 'type_evaluation_classe_select', 'SELECT'),
    ('type_evaluation_classe', 'type_evaluation_classe_update', 'UPDATE'),
    ('usage_ia', 'usage_ia_select', 'SELECT'),
    ('utilisateur', 'utilisateur_select', 'SELECT'),
    ('utilisateur', 'utilisateur_update', 'UPDATE')
),
tables_attendues (table_nom) as (values
    ('admin_etablissement_membre'),
    ('admin_etablissement_onboarding'),
    ('annee_periode'),
    ('annee_scolaire'),
    ('annonce'),
    ('appel'),
    ('appel_absence'),
    ('bulletin'),
    ('bulletin_appreciation'),
    ('bulletin_conseil'),
    ('bulletin_periode'),
    ('cahier_texte'),
    ('carnet'),
    ('carnet_passage'),
    ('carnet_source'),
    ('classe'),
    ('code_classe'),
    ('conversation_ecole'),
    ('demande_admin_etablissement'),
    ('demande_classe'),
    ('disponibilite_eleve'),
    ('document_classe'),
    ('eleve'),
    ('emploi_du_temps'),
    ('etablissement'),
    ('evaluation'),
    ('evaluation_note'),
    ('feedback_ressource'),
    ('fiche'),
    ('inscription_eleve_classe'),
    ('invitation_eleve_etablissement'),
    ('invitation_parent'),
    ('invitation_professeur'),
    ('journal_bulletin'),
    ('journal_export'),
    ('journal_note'),
    ('liaison_eleve_etablissement'),
    ('liste_eleve'),
    ('logo_etablissement'),
    ('maquette_pedagogique'),
    ('matiere'),
    ('message_ecole'),
    ('note'),
    ('notification'),
    ('nouveaute_lue'),
    ('objectif_matiere'),
    ('parent'),
    ('photo_eleve'),
    ('plan_etude'),
    ('professeur'),
    ('professeur_classe'),
    ('professeur_matiere'),
    ('question_quiz'),
    ('quiz_classe'),
    ('quiz_classe_copie'),
    ('quiz_classe_question'),
    ('quiz_classe_reponse'),
    ('recommandation_ia'),
    ('ressource'),
    ('revision_fiche'),
    ('seance_etude'),
    ('tentative_quiz'),
    ('travail_fait'),
    ('trimestre'),
    ('type_evaluation_classe'),
    ('usage_ia'),
    ('usage_ia_professeur'),
    ('utilisateur')
),
en_ligne as (
    select tablename::text as table_nom, policyname::text as politique, cmd::text as commande
    from pg_policies where schemaname = 'public'
),
tables_en_ligne as (
    select c.relname::text as table_nom, c.relrowsecurity as rls
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
)
select 'EN TROP' as ecart, l.table_nom, l.politique, l.commande as detail
from en_ligne l
where not exists (select 1 from attendu a where a.table_nom = l.table_nom and a.politique = l.politique)
union all
select 'MANQUANTE', a.table_nom, a.politique, a.commande
from attendu a
where not exists (select 1 from en_ligne l where l.table_nom = a.table_nom and l.politique = a.politique)
union all
select 'COMMANDE', a.table_nom, a.politique, 'attendu ' || a.commande || ', en ligne ' || l.commande
from attendu a join en_ligne l on l.table_nom = a.table_nom and l.politique = a.politique
where l.commande <> a.commande
union all
select 'RLS COUPEE', t.table_nom, null, null
from tables_en_ligne t
where not t.rls and exists (select 1 from tables_attendues a where a.table_nom = t.table_nom)
union all
select 'TABLE EN TROP', t.table_nom, null, case when t.rls then 'RLS active' else 'RLS DESACTIVEE' end
from tables_en_ligne t
where not exists (select 1 from tables_attendues a where a.table_nom = t.table_nom)
order by 1, 2, 3;
