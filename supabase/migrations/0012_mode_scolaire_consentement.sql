-- Fondations du mode scolaire consenti.
-- Les tables restent fermees tant que les policies et le flux d'acceptation
-- n'ont pas ete implementes et verifies dans une tranche suivante.
begin;

alter table public.classe
    add constraint classe_id_etablissement_unique
    unique (id, etablissement_id);

alter table public.professeur
    add constraint professeur_id_etablissement_unique
    unique (id, etablissement_id);

alter table public.liaison_eleve_etablissement
    add constraint liaison_id_etablissement_unique
    unique (id, etablissement_id);

create table public.professeur_classe (
    id uuid primary key default gen_random_uuid(),
    professeur_id uuid not null,
    classe_id uuid not null,
    etablissement_id uuid not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint professeur_classe_professeur_fk
        foreign key (professeur_id, etablissement_id)
        references public.professeur (id, etablissement_id) on delete cascade,
    constraint professeur_classe_classe_fk
        foreign key (classe_id, etablissement_id)
        references public.classe (id, etablissement_id) on delete cascade,
    constraint professeur_classe_unique unique (professeur_id, classe_id)
);
comment on table public.professeur_classe is
    'Classes auxquelles un professeur est explicitement autorise.';

create table public.invitation_eleve_etablissement (
    id uuid primary key default gen_random_uuid(),
    etablissement_id uuid not null,
    classe_id uuid not null,
    email_invite text not null
        check (
            email_invite = lower(btrim(email_invite))
            and char_length(email_invite) between 3 and 320
            and position('@' in email_invite) > 1
        ),
    statut text not null default 'en_attente'
        check (statut in ('en_attente', 'acceptee', 'annulee')),
    expire_le timestamptz not null,
    cree_par_utilisateur_id uuid not null references public.utilisateur (id),
    acceptee_par_utilisateur_id uuid references public.utilisateur (id),
    acceptee_le timestamptz,
    annulee_le timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint invitation_classe_etablissement_fk
        foreign key (classe_id, etablissement_id)
        references public.classe (id, etablissement_id) on delete cascade,
    constraint invitation_expiration_coherente
        check (expire_le > created_at),
    constraint invitation_acceptation_coherente
        check (
            (statut = 'acceptee'
                and acceptee_par_utilisateur_id is not null
                and acceptee_le is not null)
            or
            (statut <> 'acceptee'
                and acceptee_par_utilisateur_id is null
                and acceptee_le is null)
        ),
    constraint invitation_annulation_coherente
        check (
            (statut = 'annulee' and annulee_le is not null)
            or (statut <> 'annulee' and annulee_le is null)
        )
);
comment on table public.invitation_eleve_etablissement is
    'Invitation scolaire en attente de consentement explicite de l''eleve.';

create table public.inscription_eleve_classe (
    id uuid primary key default gen_random_uuid(),
    liaison_id uuid not null,
    classe_id uuid not null,
    etablissement_id uuid not null,
    statut text not null default 'actif'
        check (statut in ('actif', 'inactif', 'ancien')),
    date_debut date not null default current_date,
    date_fin date,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint inscription_liaison_etablissement_fk
        foreign key (liaison_id, etablissement_id)
        references public.liaison_eleve_etablissement (id, etablissement_id)
        on delete restrict,
    constraint inscription_classe_etablissement_fk
        foreign key (classe_id, etablissement_id)
        references public.classe (id, etablissement_id) on delete restrict,
    constraint inscription_dates_coherentes
        check (date_fin is null or date_fin >= date_debut)
);
comment on table public.inscription_eleve_classe is
    'Inscription d''un eleve consenti dans une classe precise.';

create unique index inscription_classe_active_unique
    on public.inscription_eleve_classe (liaison_id, classe_id)
    where statut = 'actif';

create table public.type_evaluation_classe (
    id uuid primary key default gen_random_uuid(),
    classe_id uuid not null references public.classe (id) on delete cascade,
    nom text not null check (char_length(btrim(nom)) between 1 and 50),
    actif boolean not null default true,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);
comment on table public.type_evaluation_classe is
    'Types d''evaluation definis pour le referentiel d''une classe.';

create unique index type_evaluation_classe_nom_unique
    on public.type_evaluation_classe (classe_id, lower(btrim(nom)));

alter table public.note
    add column inscription_id uuid
        references public.inscription_eleve_classe (id) on delete restrict;
comment on column public.note.inscription_id is
    'Inscription source d''une note officielle ; NULL pour une note personnelle.';

create index professeur_classe_classe_idx
    on public.professeur_classe (classe_id, professeur_id);
create index invitation_email_statut_idx
    on public.invitation_eleve_etablissement (email_invite, statut, expire_le);
create index inscription_liaison_idx
    on public.inscription_eleve_classe (liaison_id, statut);
create index inscription_classe_idx
    on public.inscription_eleve_classe (classe_id, statut);
create index note_inscription_idx
    on public.note (inscription_id)
    where inscription_id is not null;

create trigger trg_professeur_classe_updated_at
    before update on public.professeur_classe
    for each row execute function public.set_updated_at();
create trigger trg_invitation_eleve_etablissement_updated_at
    before update on public.invitation_eleve_etablissement
    for each row execute function public.set_updated_at();
create trigger trg_inscription_eleve_classe_updated_at
    before update on public.inscription_eleve_classe
    for each row execute function public.set_updated_at();
create trigger trg_type_evaluation_classe_updated_at
    before update on public.type_evaluation_classe
    for each row execute function public.set_updated_at();

alter table public.professeur_classe enable row level security;
alter table public.invitation_eleve_etablissement enable row level security;
alter table public.inscription_eleve_classe enable row level security;
alter table public.type_evaluation_classe enable row level security;

revoke all on table
    public.professeur_classe,
    public.invitation_eleve_etablissement,
    public.inscription_eleve_classe,
    public.type_evaluation_classe
from public, anon, authenticated;

commit;
