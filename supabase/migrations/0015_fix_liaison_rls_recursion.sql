-- Casse la recursivite RLS entre liaison_eleve_etablissement et
-- inscription_eleve_classe en isolant la verification dans une fonction
-- SECURITY DEFINER, sans changer les lignes visibles par le personnel.
begin;

create or replace function public.can_manage_school_link(p_liaison_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select exists (
        select 1
        from public.inscription_eleve_classe i
        where i.liaison_id = p_liaison_id
          and i.statut = 'actif'
          and public.can_manage_class(i.classe_id)
    );
$$;

revoke all on function public.can_manage_school_link(uuid) from public, anon;
grant execute on function public.can_manage_school_link(uuid) to authenticated;

drop policy if exists "liaison_select" on public.liaison_eleve_etablissement;
create policy "liaison_select" on public.liaison_eleve_etablissement
    for select to authenticated
    using (
        eleve_id = public.current_eleve_id()
        or public.is_admin_systeme()
        or public.can_manage_school_link(id)
    );

commit;
