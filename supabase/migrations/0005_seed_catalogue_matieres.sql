-- Referentiel scolaire general : ajoute les matieres de base sans remplacer
-- une definition existante ni les personnalisations ulterieures.
insert into public.matiere (nom, code, description)
values
    ('Mathématiques', 'MAT', 'Matière générale'),
    ('Français', 'FRA', 'Matière générale'),
    ('Anglais', 'ANG', 'Langue vivante'),
    ('Langue vivante 2', 'LV2', 'Langue vivante à personnaliser'),
    ('Histoire-Géographie', 'HGE', 'Matière générale'),
    ('Physique-Chimie', 'PHC', 'Matière générale'),
    ('Sciences de la Vie et de la Terre', 'SVT', 'Matière générale'),
    ('Informatique', 'INF', 'Matière générale'),
    ('Philosophie', 'PHI', 'Matière générale'),
    ('Sciences économiques et sociales', 'SES', 'Matière générale'),
    ('Éducation physique et sportive', 'EPS', 'Matière générale'),
    ('Arts', 'ART', 'Matière générale'),
    ('Technologie', 'TEC', 'Matière générale')
on conflict (code) do nothing;
