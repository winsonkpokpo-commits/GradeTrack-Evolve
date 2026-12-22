-- Regression 0033 : public.parent et public.classe ne portent que les
-- politiques des migrations. A executer apres 0033 avec le role par defaut
-- (postgres), sans « Run as ». Lecture seule. Succes : aucune erreur.
do $$
declare
    v_en_trop text;
begin
    select string_agg(tablename || '.' || policyname, ', ' order by tablename, policyname) into v_en_trop
    from pg_policies
    where schemaname = 'public'
      and (
          (tablename = 'parent' and policyname not in ('parent_select'))
          or (tablename = 'classe'
              and policyname not in ('classe_select', 'classe_insert', 'classe_update', 'classe_delete'))
      );
    if v_en_trop is not null then
        raise exception '1: politiques inattendues : %', v_en_trop;
    end if;

    -- 2. Aucune ecriture directe possible sur les liens Parent.
    if exists (
        select 1 from pg_policies
        where schemaname = 'public' and tablename = 'parent' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
    ) then
        raise exception '2: ecriture directe sur parent autorisee';
    end if;
end;
$$;
