-- =============================================================================
-- Enlève l'école de démonstration et tous ses comptes (@demo.gradetrack.test).
--
-- Un vrai compte qui a rejoint cette école reste : seuls son lien avec elle et
-- les notes reçues là-bas partent. Rejouable ; en cas d'erreur, rien ne change.
-- =============================================================================
do $demo$
declare
    c_ecole constant uuid := 'de000000-0000-4000-8000-000000000001';
    v_comptes uuid[];
    v_eleves uuid[];
    v_classes uuid[];
begin
    select coalesce(array_agg(x.id), '{}') into v_comptes from (
        select u.id from auth.users u where u.email like '%@demo.gradetrack.test'
        union
        select u.id from public.utilisateur u where u.email like '%@demo.gradetrack.test') x;
    select coalesce(array_agg(e.id), '{}') into v_eleves from public.eleve e where e.utilisateur_id = any (v_comptes);
    select coalesce(array_agg(c.id), '{}') into v_classes from public.classe c where c.etablissement_id = c_ecole;

    -- 1. L'école. Une année ou une période close bloquerait la suite.
    update public.classe c set annee_close = false where c.id = any (v_classes) and c.annee_close;
    delete from public.bulletin_periode b using public.trimestre t where t.id = b.trimestre_id and t.classe_id = any (v_classes);
    delete from public.note n using public.inscription_eleve_classe i where i.id = n.inscription_id and i.etablissement_id = c_ecole;
    delete from public.evaluation v where v.classe_id = any (v_classes);
    delete from public.emploi_du_temps t where t.classe_id = any (v_classes);
    delete from public.invitation_professeur i where i.etablissement_id = c_ecole;
    delete from public.invitation_eleve_etablissement i where i.etablissement_id = c_ecole;
    delete from public.inscription_eleve_classe i where i.etablissement_id = c_ecole;
    delete from public.liaison_eleve_etablissement l where l.etablissement_id = c_ecole;
    delete from public.maquette_pedagogique m where m.etablissement_id = c_ecole or m.classe_id = any (v_classes);
    delete from public.professeur p where p.etablissement_id = c_ecole;
    update public.eleve e set classe_id = null where e.classe_id = any (v_classes);
    delete from public.trimestre t where t.classe_id = any (v_classes);
    delete from public.classe c where c.id = any (v_classes);
    delete from public.etablissement e where e.id = c_ecole;

    -- 2. Ce que les comptes de démonstration ont pu laisser ailleurs.
    delete from public.recommandation_ia r where r.eleve_id = any (v_eleves);
    delete from public.plan_etude p where p.eleve_id = any (v_eleves);
    delete from public.note n where n.eleve_id = any (v_eleves);
    delete from public.emploi_du_temps t where t.eleve_id = any (v_eleves);
    delete from public.inscription_eleve_classe i using public.liaison_eleve_etablissement l
     where l.id = i.liaison_id and l.eleve_id = any (v_eleves);
    delete from public.liaison_eleve_etablissement l where l.eleve_id = any (v_eleves);
    delete from public.parent p where p.eleve_id = any (v_eleves) or p.utilisateur_id = any (v_comptes);
    delete from public.eleve e where e.id = any (v_eleves);
    delete from public.professeur p where p.utilisateur_id = any (v_comptes);
    delete from public.notification n where n.utilisateur_id = any (v_comptes);
    delete from public.invitation_professeur i
     where i.cree_par_utilisateur_id = any (v_comptes) or i.acceptee_par_utilisateur_id = any (v_comptes);
    delete from public.invitation_eleve_etablissement i
     where i.cree_par_utilisateur_id = any (v_comptes) or i.acceptee_par_utilisateur_id = any (v_comptes);
    delete from public.demande_admin_etablissement d where d.decidee_par_utilisateur_id = any (v_comptes);
    update public.admin_etablissement_membre m set approuve_par_utilisateur_id = null where m.approuve_par_utilisateur_id = any (v_comptes);
    update public.etablissement e set admin_utilisateur_id = null where e.admin_utilisateur_id = any (v_comptes);
    update public.note n set saisie_par_utilisateur_id = null where n.saisie_par_utilisateur_id = any (v_comptes);

    -- 3. Les comptes.
    delete from public.utilisateur u where u.id = any (v_comptes);
    delete from auth.users u where u.id = any (v_comptes);
end;
$demo$;

-- Doit afficher 0 et 0.
select (select count(*) from auth.users where email like '%@demo.gradetrack.test') as comptes_restants,
       (select count(*) from public.etablissement where id = 'de000000-0000-4000-8000-000000000001') as ecoles_restantes;
