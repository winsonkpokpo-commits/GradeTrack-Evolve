-- 0034 : suppression de son propre compte (eleve ou parent).
--
-- Decisions produit du 22 decembre 2026 :
--   * reservee aux comptes eleve et parent ; un compte professeur ou admin
--     d'etablissement passera par l'etablissement (ses lignes sont citees par
--     des notes et des invitations) ;
--   * tout est supprime, y compris les notes saisies par un professeur ;
--   * suppression immediate apres avoir tape SUPPRIMER.
--
-- public.utilisateur n'a pas de cle etrangere vers auth.users : la fonction
-- supprime donc elle-meme le profil puis l'identifiant de connexion.
-- Plusieurs tables pointent vers eleve sans cascade (notes, plans, liaisons...) :
-- elles sont videes d'abord, dans l'ordre de leurs dependances. Si une ligne
-- inattendue bloque encore, toute la suppression est annulee.
--
-- Rejouable : create or replace.
begin;

create or replace function public.supprimer_mon_compte(p_confirmation text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_uid uuid := auth.uid();
    v_role text;
    v_email text;
    v_eleve uuid;
begin
    if v_uid is null then
        raise exception 'Connexion requise.' using errcode = 'PT401';
    end if;
    if p_confirmation is distinct from 'SUPPRIMER' then
        raise exception 'Tapez SUPPRIMER pour confirmer.'
            using errcode = 'PT422', detail = 'account_deletion_confirmation_invalid';
    end if;

    select u.role into v_role from public.utilisateur u where u.id = v_uid;
    if v_role is null or v_role not in ('eleve', 'parent') then
        raise exception 'Seuls les comptes eleve et parent peuvent etre supprimes ici.'
            using errcode = 'PT403', detail = 'account_deletion_role_forbidden';
    end if;

    select lower(a.email) into v_email from auth.users a where a.id = v_uid;
    select e.id into v_eleve from public.eleve e where e.utilisateur_id = v_uid;

    if v_eleve is not null then
        -- Tables liees a l'eleve sans suppression en cascade.
        delete from public.recommandation_ia where eleve_id = v_eleve;
        delete from public.plan_etude where eleve_id = v_eleve;          -- seances en cascade
        delete from public.note where eleve_id = v_eleve;
        delete from public.emploi_du_temps where eleve_id = v_eleve;
        delete from public.inscription_eleve_classe
         where liaison_id in (select l.id from public.liaison_eleve_etablissement l where l.eleve_id = v_eleve);
        delete from public.liaison_eleve_etablissement where eleve_id = v_eleve;
        delete from public.parent where eleve_id = v_eleve;
        -- Le reste (carnets, fiches, quiz, objectifs, matieres et periodes
        -- personnelles, disponibilites, invitations parent...) suit en cascade.
        delete from public.eleve where id = v_eleve;
    end if;

    -- Invitations scolaires acceptees par ce compte ou adressees a son e-mail.
    delete from public.invitation_eleve_etablissement
     where acceptee_par_utilisateur_id = v_uid
        or (v_email is not null and email_invite = v_email);

    -- Liens et invitations du parent.
    delete from public.parent where utilisateur_id = v_uid;
    if v_email is not null then
        delete from public.invitation_parent where lower(email_parent) = v_email;
    end if;

    delete from public.notification where utilisateur_id = v_uid;
    delete from public.utilisateur where id = v_uid;
    delete from auth.users where id = v_uid;
end;
$$;

comment on function public.supprimer_mon_compte(text) is
    'Supprime definitivement le compte eleve ou parent connecte et toutes ses donnees. Confirmation : SUPPRIMER.';

revoke all on function public.supprimer_mon_compte(text) from public, anon;
grant execute on function public.supprimer_mon_compte(text) to authenticated;

commit;
