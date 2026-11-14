-- Les types d'évaluation sont des libellés saisis par l'élève.
alter table public.note
    drop constraint if exists note_type_valide;

alter table public.note
    add constraint note_type_valide check (
        char_length(btrim(type_evaluation)) between 1 and 50
    );
