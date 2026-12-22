-- 0027 : catalogue de ressources oriente programme beninois (college, lycee).
--
--  A. ressource.matieres : codes du referentiel (MAT, FRA, PHC...) couverts.
--     ressource.niveaux  : niveaux concernes (6e, 5e, 4e, 3e, 2nde, 1ere, Tle).
--     Un tableau vide signifie « toutes matieres » / « tous niveaux ».
--  B. Environ trente ressources gratuites, verifiees le 2026-12-22 (reponse
--     HTTP du site), classees par matiere et niveau. Aucune ne demande de
--     paiement pour l'usage de base ; la langue est indiquee si ce n'est pas
--     le francais.
--
-- Le catalogue reste en lecture publique ; seul l'admin systeme l'ecrit (0001).
-- Rejouable : add column if not exists, contraintes recreees, upsert par id.
begin;

alter table public.ressource
    add column if not exists matieres text[] not null default '{}',
    add column if not exists niveaux text[] not null default '{}';

alter table public.ressource drop constraint if exists ressource_niveaux_valides;
alter table public.ressource
    add constraint ressource_niveaux_valides check (
        niveaux <@ array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']::text[]
    );

alter table public.ressource drop constraint if exists ressource_matieres_valides;
alter table public.ressource
    add constraint ressource_matieres_valides check (
        matieres <@ array[
            'MAT', 'FRA', 'ANG', 'LV2', 'HGE', 'PHC', 'SVT',
            'INF', 'PHI', 'SES', 'EPS', 'ART', 'TEC'
        ]::text[]
    );

create index if not exists ressource_matieres_idx
    on public.ressource using gin (matieres);
create index if not exists ressource_niveaux_idx
    on public.ressource using gin (niveaux);

insert into public.ressource (id, titre, url, categorie, description, tags, matieres, niveaux)
values
    -- Ressources deja presentes (0011), desormais classees.
    ('f1000000-0000-4000-8000-000000000001', 'Lumni — apprendre et réviser',
     'https://www.lumni.fr/', 'Révisions',
     'Vidéos et fiches gratuites pour apprendre et réviser à son rythme, du collège au lycée.',
     array['révisions', 'vidéos', 'culture générale'],
     array['FRA', 'MAT', 'HGE', 'SVT', 'PHC'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000002', 'FUN MOOC — cours en ligne',
     'https://www.fun-mooc.fr/fr/', 'Cours en ligne',
     'Cours en ligne d''universités francophones. Vérifiez les conditions d''accès et les éventuels frais de chaque cours.',
     array['orientation', 'autonomie', 'numérique'],
     array['INF', 'SES'],
     array['1ere', 'Tle']),

    -- Mathématiques
    ('f1000000-0000-4000-8000-000000000003', 'Khan Academy en français',
     'https://fr.khanacademy.org/', 'Cours et exercices',
     'Vidéos et exercices corrigés pas à pas, avec suivi de progression. Gratuit, sans publicité.',
     array['exercices', 'vidéos', 'progression'],
     array['MAT', 'PHC', 'SVT'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000004', 'Maths et tiques (Yvan Monka)',
     'https://www.maths-et-tiques.fr/', 'Cours et exercices',
     'Cours, vidéos courtes et exercices corrigés de mathématiques, classés par chapitre.',
     array['exercices', 'vidéos', 'méthodes'],
     array['MAT'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000005', 'Mathenpoche (Sésamath)',
     'https://mathenpoche.sesamath.net/', 'Cours et exercices',
     'Exercices interactifs de mathématiques avec aide et correction immédiates.',
     array['exercices', 'interactif', 'entraînement'],
     array['MAT'],
     array['6e', '5e', '4e', '3e']),
    ('f1000000-0000-4000-8000-000000000006', 'Manuels Sésamath',
     'https://manuel.sesamath.net/', 'Cours et exercices',
     'Manuels de mathématiques libres et gratuits, consultables en ligne.',
     array['manuel', 'exercices'],
     array['MAT'],
     array['6e', '5e', '4e', '3e', '2nde']),
    ('f1000000-0000-4000-8000-000000000007', 'Alloprof — Mathématiques',
     'https://www.alloprof.qc.ca/fr/eleves/bv/mathematiques', 'Fiches',
     'Fiches de notions claires avec exemples résolus (site québécois, notions communes).',
     array['fiches', 'méthodes'],
     array['MAT'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere']),
    ('f1000000-0000-4000-8000-000000000008', 'GeoGebra',
     'https://www.geogebra.org/?lang=fr', 'Outils',
     'Géométrie dynamique, graphiques de fonctions et calcul : pour visualiser et vérifier ses exercices.',
     array['géométrie', 'fonctions', 'outil'],
     array['MAT'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000009', 'Desmos — calculatrice graphique',
     'https://www.desmos.com/calculator?lang=fr', 'Outils',
     'Tracer des courbes et explorer des fonctions en direct.',
     array['fonctions', 'graphiques', 'outil'],
     array['MAT', 'PHC'],
     array['3e', '2nde', '1ere', 'Tle']),

    -- Physique-Chimie-Technologie (PCT) et SVT
    ('f1000000-0000-4000-8000-000000000010', 'PhET — simulations interactives',
     'https://phet.colorado.edu/fr/', 'Simulations',
     'Simulations gratuites de l''université du Colorado : électricité, forces, chimie, biologie...',
     array['simulations', 'expériences', 'interactif'],
     array['PHC', 'SVT', 'MAT'],
     array['5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000011', 'Alloprof — Sciences',
     'https://www.alloprof.qc.ca/fr/eleves/bv/sciences', 'Fiches',
     'Fiches de physique, chimie et biologie avec schémas et exemples.',
     array['fiches', 'physique', 'chimie', 'biologie'],
     array['PHC', 'SVT'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere']),
    ('f1000000-0000-4000-8000-000000000012', 'Tableau périodique interactif (Ptable)',
     'https://ptable.com/?lang=fr', 'Outils',
     'Propriétés des éléments, configurations électroniques et isotopes.',
     array['chimie', 'éléments', 'outil'],
     array['PHC'],
     array['4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000013', 'Vikidia — encyclopédie des 8-13 ans',
     'https://fr.vikidia.org/', 'Encyclopédie',
     'Encyclopédie collaborative écrite pour les collégiens : sciences, histoire, géographie.',
     array['encyclopédie', 'recherches', 'exposés'],
     array['HGE', 'SVT', 'FRA'],
     array['6e', '5e', '4e', '3e']),

    -- Français
    ('f1000000-0000-4000-8000-000000000014', 'Alloprof — Français',
     'https://www.alloprof.qc.ca/fr/eleves/bv/francais', 'Fiches',
     'Grammaire, orthographe, conjugaison et méthodes de rédaction.',
     array['grammaire', 'orthographe', 'rédaction'],
     array['FRA'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere']),
    ('f1000000-0000-4000-8000-000000000015', 'Le Conjugueur',
     'https://leconjugueur.lefigaro.fr/', 'Outils',
     'Conjugaison de tous les verbes, règles et exercices.',
     array['conjugaison', 'exercices', 'outil'],
     array['FRA'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000016', 'TV5MONDE — Apprendre le français',
     'https://apprendre.tv5monde.com/fr', 'Exercices',
     'Exercices de compréhension et de langue à partir de vidéos, par niveau.',
     array['compréhension', 'vidéos', 'langue'],
     array['FRA'],
     array['6e', '5e', '4e', '3e', '2nde']),
    ('f1000000-0000-4000-8000-000000000017', 'Bibliothèque numérique TV5MONDE',
     'https://bibliothequenumerique.tv5monde.com/', 'Lecture',
     'Œuvres classiques de la littérature francophone à lire gratuitement.',
     array['lecture', 'littérature', 'œuvres'],
     array['FRA'],
     array['3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000018', 'Gallica (Bibliothèque nationale de France)',
     'https://gallica.bnf.fr/', 'Lecture',
     'Livres, cartes, journaux et images d''archives numérisés.',
     array['lecture', 'archives', 'documents'],
     array['FRA', 'HGE'],
     array['2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000019', 'CNRTL — dictionnaire et synonymes',
     'https://www.cnrtl.fr/', 'Outils',
     'Définitions, étymologie, synonymes et antonymes de référence.',
     array['vocabulaire', 'dictionnaire', 'outil'],
     array['FRA', 'PHI'],
     array['3e', '2nde', '1ere', 'Tle']),

    -- Langues vivantes
    ('f1000000-0000-4000-8000-000000000020', 'BBC Learning English',
     'https://www.bbc.co.uk/learningenglish/', 'Langues vivantes',
     'Leçons, vidéos et quiz pour progresser en anglais (site en anglais).',
     array['anglais', 'vidéos', 'quiz'],
     array['ANG'],
     array['4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000021', 'Duolingo',
     'https://www.duolingo.com/', 'Langues vivantes',
     'Courtes leçons quotidiennes d''anglais, d''allemand ou d''espagnol. Version de base gratuite.',
     array['anglais', 'allemand', 'espagnol', 'quotidien'],
     array['ANG', 'LV2'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000022', 'Cambridge Dictionary (anglais-français)',
     'https://dictionary.cambridge.org/fr/', 'Outils',
     'Dictionnaire anglais et bilingue avec prononciation audio.',
     array['anglais', 'vocabulaire', 'prononciation'],
     array['ANG'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000023', 'DW — Apprendre l''allemand',
     'https://learngerman.dw.com/fr', 'Langues vivantes',
     'Cours d''allemand gratuits de la Deutsche Welle, du niveau débutant au niveau avancé.',
     array['allemand', 'cours', 'vidéos'],
     array['LV2'],
     array['4e', '3e', '2nde', '1ere', 'Tle']),

    -- Histoire-Géographie
    ('f1000000-0000-4000-8000-000000000024', 'Google Earth',
     'https://earth.google.com/web/', 'Outils',
     'Explorer le relief, les villes et les paysages du Bénin et du monde.',
     array['géographie', 'cartes', 'outil'],
     array['HGE'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000025', 'UNESCO — patrimoine mondial du Bénin',
     'https://whc.unesco.org/fr/etatsparties/bj', 'Histoire-géographie',
     'Palais royaux d''Abomey, complexe W-Arly-Pendjari : fiches et documents officiels.',
     array['bénin', 'patrimoine', 'histoire'],
     array['HGE'],
     array['6e', '5e', '4e', '3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000026', 'UNESCO — Histoire générale de l''Afrique',
     'https://www.unesco.org/fr/general-history-africa', 'Histoire-géographie',
     'La collection de référence sur l''histoire du continent africain.',
     array['afrique', 'histoire', 'documents'],
     array['HGE'],
     array['2nde', '1ere', 'Tle']),

    -- Philosophie
    ('f1000000-0000-4000-8000-000000000027', 'PhiloLog — cours de philosophie',
     'https://www.philolog.fr/', 'Philosophie',
     'Cours et explications de textes classés par notion.',
     array['notions', 'dissertation', 'textes'],
     array['PHI'],
     array['1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000028', 'Les Chemins de la philosophie (France Culture)',
     'https://www.radiofrance.fr/franceculture/podcasts/les-chemins-de-la-philosophie', 'Philosophie',
     'Émissions audio sur les grands auteurs et les grandes questions.',
     array['podcast', 'auteurs', 'notions'],
     array['PHI'],
     array['1ere', 'Tle']),

    -- Informatique et technologie
    ('f1000000-0000-4000-8000-000000000029', 'Scratch',
     'https://scratch.mit.edu/', 'Programmation',
     'Apprendre la programmation en assemblant des blocs, créer jeux et animations.',
     array['programmation', 'algorithmique', 'projets'],
     array['INF', 'TEC', 'MAT'],
     array['6e', '5e', '4e', '3e']),
    ('f1000000-0000-4000-8000-000000000030', 'Code.org',
     'https://code.org/', 'Programmation',
     'Cours d''initiation à l''informatique, disponibles en français.',
     array['programmation', 'initiation'],
     array['INF', 'TEC'],
     array['6e', '5e', '4e', '3e']),
    ('f1000000-0000-4000-8000-000000000031', 'France-IOI',
     'https://www.france-ioi.org/', 'Programmation',
     'Parcours progressif d''algorithmique et de programmation en Python.',
     array['python', 'algorithmique', 'entraînement'],
     array['INF', 'MAT'],
     array['3e', '2nde', '1ere', 'Tle']),
    ('f1000000-0000-4000-8000-000000000032', 'Python Tutor',
     'https://pythontutor.com/', 'Outils',
     'Visualiser l''exécution d''un programme Python pas à pas (site en anglais).',
     array['python', 'débogage', 'outil'],
     array['INF'],
     array['2nde', '1ere', 'Tle']),

    -- Examens nationaux
    ('f1000000-0000-4000-8000-000000000033', 'Office du Baccalauréat du Bénin',
     'https://www.officedubacbenin.bj/', 'Examens',
     'Site officiel : calendrier, informations et résultats du baccalauréat.',
     array['bac', 'examens', 'bénin'],
     array[]::text[],
     array['Tle'])
on conflict (id) do update set
    titre = excluded.titre,
    url = excluded.url,
    categorie = excluded.categorie,
    description = excluded.description,
    tags = excluded.tags,
    matieres = excluded.matieres,
    niveaux = excluded.niveaux;

commit;
