-- =============================================================================
-- Carnets d'étude VIRTUELS pour tous les élèves de la démonstration.
--
-- À lancer après creer_ecole_demo.sql. Aucun mot de passe à remplir : copiez, exécutez.
-- Chaque élève reçoit deux carnets de son niveau (maths et SVT) : un cours, des fiches
-- dont certaines à réviser aujourd'hui, un quiz et ses derniers scores.
--
-- Rejouable : seuls les carnets créés par ce script sont remplacés. Un carnet que vous
-- avez créé vous-même reste. Les vrais comptes ne sont jamais touchés.
-- supprimer_ecole_demo.sql enlève aussi ces carnets.
-- =============================================================================
do $demo$
declare
    c_marque constant text := 'Carnet de démonstration';
    v_jour constant date := (now() at time zone 'Africa/Porto-Novo')::date;
    v_eleve record;
    v_cours jsonb;
    v_x jsonb;
    v_matiere uuid;
    v_carnet uuid;
    v_source uuid;
    v_fiche uuid;
    v_passages uuid[];
    v_rang integer;
    v_k integer;
    v_boite integer;
    v_rates integer;
    -- fiches : [passage, question, réponse] ; quiz : [passage, type, énoncé, réponses, choix, explication].
    c_cours constant jsonb := $cours$[
{"niveau":"6e","code":"MAT","titre":"Les fractions","passages":[
 "Écrire une fraction. Dans la fraction 3/4, le nombre du bas est le dénominateur : il dit en combien de parts égales on partage l'unité. Le nombre du haut est le numérateur : il dit combien de parts on prend. Si on coupe un pain en 4 parts égales et qu'on en mange 3, on a mangé 3/4 du pain.",
 "Fractions égales. On ne change pas la valeur d'une fraction quand on multiplie, ou quand on divise, son numérateur et son dénominateur par un même nombre différent de zéro. Ainsi 1/2 = 2/4 = 5/10. Simplifier une fraction, c'est écrire une fraction égale avec des nombres plus petits : 6/8 = 3/4.",
 "Additionner des fractions. Pour additionner deux fractions de même dénominateur, on additionne les numérateurs et on garde le dénominateur : 2/7 + 3/7 = 5/7. Si les dénominateurs sont différents, on écrit d'abord des fractions égales qui ont le même dénominateur : 1/2 + 1/4 = 2/4 + 1/4 = 3/4."],
 "fiches":[[1,"Que dit le dénominateur d'une fraction ?","En combien de parts égales on partage l'unité."],
  [1,"Comment s'appelle le nombre du haut d'une fraction ?","Le numérateur."],
  [2,"Simplifie 6/8.","3/4 : on divise le haut et le bas par 2."],
  [2,"Comment obtenir une fraction égale ?","On multiplie ou on divise le numérateur et le dénominateur par un même nombre différent de zéro."],
  [3,"Combien font 1/2 + 1/4 ?","3/4, car 1/2 = 2/4."]],
 "quiz":[[1,"qcm","Dans 5/9, quel est le dénominateur ?",["9"],["5","9","14","45"],"Le dénominateur est le nombre du bas."],
  [2,"vrai_faux","1/2 et 5/10 sont deux fractions égales.",["vrai"],[],"On multiplie le haut et le bas par 5."],
  [3,"qcm","Combien font 2/7 + 3/7 ?",["5/7"],["5/14","5/7","6/7","6/49"],"Même dénominateur : on additionne seulement les numérateurs."],
  [2,"reponse_courte","Simplifie 6/8.",["3/4"],[],"On divise 6 et 8 par 2."]]},
{"niveau":"6e","code":"SVT","titre":"Les êtres vivants et leur milieu","passages":[
 "Le milieu de vie. Un milieu contient des êtres vivants, comme les plantes et les animaux, et des éléments non vivants, comme l'eau, l'air, la lumière et le sol. Un être vivant naît, se nourrit, grandit, se reproduit et meurt.",
 "Se nourrir. Les plantes vertes fabriquent leur propre matière avec de l'eau, des sels minéraux, du dioxyde de carbone et la lumière : ce sont des producteurs. Les animaux mangent d'autres êtres vivants : ce sont des consommateurs. Un animal qui mange des végétaux est phytophage ; un animal qui mange d'autres animaux est zoophage.",
 "La chaîne alimentaire. Une chaîne alimentaire montre qui est mangé par qui. Exemple : herbe, criquet, margouillat, épervier. Chaque flèche signifie « est mangé par ». Une chaîne commence presque toujours par une plante verte."],
 "fiches":[[1,"Cite trois éléments non vivants d'un milieu.","L'eau, l'air et la lumière (ou le sol)."],
  [2,"Pourquoi dit-on que les plantes vertes sont des producteurs ?","Elles fabriquent leur propre matière avec de l'eau, des sels minéraux, du dioxyde de carbone et la lumière."],
  [2,"Que mange un animal phytophage ?","Des végétaux."],
  [3,"Que signifie la flèche dans une chaîne alimentaire ?","« Est mangé par »."],
  [3,"Par quoi commence presque toujours une chaîne alimentaire ?","Par une plante verte."]],
 "quiz":[[1,"vrai_faux","L'eau est un être vivant.",["faux"],[],"L'eau ne naît pas, ne se nourrit pas et ne se reproduit pas."],
  [2,"qcm","Lequel est un producteur ?",["Le maïs"],["Le criquet","Le maïs","L'épervier","Le margouillat"],"Le maïs est une plante verte."],
  [3,"qcm","Dans « herbe, criquet, margouillat », qui mange le criquet ?",["Le margouillat"],["L'herbe","Le margouillat","Personne"],"Le criquet est mangé par le margouillat."],
  [2,"reponse_courte","Comment appelle-t-on un animal qui mange d'autres animaux ?",["zoophage","un zoophage"],[],"Zoophage : qui mange des animaux."]]},
{"niveau":"3e","code":"MAT","titre":"Le triangle rectangle","passages":[
 "Théorème de Pythagore. Dans un triangle rectangle, le carré de l'hypoténuse est égal à la somme des carrés des deux autres côtés. L'hypoténuse est le côté opposé à l'angle droit : c'est le plus long. Si ABC est rectangle en A, alors BC² = AB² + AC². Exemple : AB = 3 cm et AC = 4 cm donnent BC² = 25, donc BC = 5 cm.",
 "Réciproque. Si, dans un triangle, le carré du plus grand côté est égal à la somme des carrés des deux autres, alors le triangle est rectangle. Un triangle de côtés 6, 8 et 10 est rectangle, car 36 + 64 = 100.",
 "Cosinus, sinus, tangente. Pour un angle aigu d'un triangle rectangle : cosinus = côté adjacent / hypoténuse ; sinus = côté opposé / hypoténuse ; tangente = côté opposé / côté adjacent. Pour tout angle aigu, cos² + sin² = 1."],
 "fiches":[[1,"Énonce le théorème de Pythagore.","Dans un triangle rectangle, le carré de l'hypoténuse est égal à la somme des carrés des deux autres côtés."],
  [1,"Où se trouve l'hypoténuse ?","En face de l'angle droit. C'est le plus long côté."],
  [2,"Un triangle de côtés 6, 8 et 10 est-il rectangle ?","Oui : 36 + 64 = 100."],
  [3,"Donne la formule du cosinus d'un angle aigu.","Côté adjacent / hypoténuse."],
  [3,"Combien vaut cos² + sin² ?","1, pour tout angle aigu."]],
 "quiz":[[1,"qcm","ABC est rectangle en A, AB = 3 et AC = 4. Combien vaut BC ?",["5"],["5","7","12","25"],"BC² = 9 + 16 = 25."],
  [2,"vrai_faux","Un triangle de côtés 5, 6 et 7 est rectangle.",["faux"],[],"25 + 36 = 61, alors que 7² = 49."],
  [3,"qcm","Côté opposé / hypoténuse, c'est…",["le sinus"],["le cosinus","le sinus","la tangente"],"Le cosinus utilise le côté adjacent."],
  [1,"reponse_courte","Comment s'appelle le plus long côté d'un triangle rectangle ?",["hypoténuse","l'hypoténuse","hypotenuse"],[],"Il est en face de l'angle droit."]]},
{"niveau":"3e","code":"SVT","titre":"Les défenses de l'organisme","passages":[
 "Les microbes. Les microbes sont des êtres microscopiques, comme les bactéries et les virus. Tous ne sont pas dangereux. La contamination est l'entrée d'un microbe dans le corps, par une blessure ou par une muqueuse. L'infection est sa multiplication dans l'organisme.",
 "La phagocytose. Quand des microbes entrent, certains globules blancs, les phagocytes, les avalent et les digèrent : c'est la phagocytose. Cette réponse est rapide et agit contre tous les microbes. La rougeur, la chaleur, le gonflement et la douleur sont les signes de la réaction inflammatoire.",
 "Anticorps et vaccination. D'autres globules blancs, les lymphocytes B, produisent des anticorps. Chaque anticorps reconnaît un seul antigène. La vaccination introduit un microbe tué ou affaibli, ou une partie de microbe : le corps garde une mémoire et réagira plus vite et plus fort lors d'un vrai contact."],
 "fiches":[[1,"Quelle différence entre contamination et infection ?","La contamination est l'entrée du microbe ; l'infection est sa multiplication."],
  [2,"Qu'est-ce que la phagocytose ?","L'absorption et la digestion des microbes par des globules blancs, les phagocytes."],
  [2,"Cite les quatre signes de la réaction inflammatoire.","Rougeur, chaleur, gonflement et douleur."],
  [3,"Quelles cellules produisent les anticorps ?","Les lymphocytes B."],
  [3,"Pourquoi se vacciner protège-t-il ?","Le corps garde une mémoire du microbe et réagit plus vite et plus fort."]],
 "quiz":[[1,"qcm","L'entrée d'un microbe dans le corps s'appelle…",["la contamination"],["l'infection","la contamination","la vaccination"],"L'infection vient après : le microbe se multiplie."],
  [1,"vrai_faux","Tous les microbes sont dangereux.",["faux"],[],"Beaucoup sont sans danger, certains sont utiles."],
  [3,"vrai_faux","Un anticorps reconnaît n'importe quel antigène.",["faux"],[],"Chaque anticorps est spécifique d'un antigène."],
  [2,"reponse_courte","Comment s'appelle la digestion des microbes par les globules blancs ?",["phagocytose","la phagocytose"],[],"Elle est faite par les phagocytes."]]},
{"niveau":"Tle","code":"MAT","titre":"Le logarithme népérien","passages":[
 "Définition. La fonction logarithme népérien, notée ln, est définie sur l'intervalle ]0 ; +∞[. C'est la primitive de la fonction x ↦ 1/x qui s'annule en 1 : ln(1) = 0. Le nombre e, environ égal à 2,718, est tel que ln(e) = 1.",
 "Propriétés de calcul. Pour a et b strictement positifs : ln(ab) = ln(a) + ln(b) ; ln(a/b) = ln(a) − ln(b) ; ln(aⁿ) = n ln(a) pour tout entier relatif n. Exemple : ln(8) = ln(2³) = 3 ln(2).",
 "Étude de la fonction. Sur ]0 ; +∞[, la dérivée de ln est 1/x, qui est positive : ln est strictement croissante. Sa limite en 0 à droite est −∞, et sa limite en +∞ est +∞. Donc ln(x) est négatif si 0 < x < 1, et positif si x > 1."],
 "fiches":[[1,"Quel est l'ensemble de définition de ln ?","]0 ; +∞["],
  [1,"Que valent ln(1) et ln(e) ?","ln(1) = 0 et ln(e) = 1."],
  [2,"Transforme ln(ab), pour a et b strictement positifs.","ln(a) + ln(b)"],
  [3,"Quelle est la dérivée de ln ?","1/x, sur ]0 ; +∞["],
  [3,"Quel est le signe de ln(x) si 0 < x < 1 ?","Négatif."]],
 "quiz":[[1,"vrai_faux","ln(0) = 1.",["faux"],[],"ln n'est pas définie en 0."],
  [2,"qcm","ln(8) est égal à…",["3 ln(2)"],["3 ln(2)","ln(2) + 3","8 ln(1)","4 ln(2)"],"8 = 2³."],
  [3,"qcm","La limite de ln en 0 à droite est…",["−∞"],["0","1","−∞","+∞"],"La courbe descend sans fin près de l'axe des ordonnées."],
  [1,"reponse_courte","Combien vaut ln(1) ?",["0","zéro","zero"],[],"Par définition."]]},
{"niveau":"Tle","code":"SVT","titre":"Le message nerveux","passages":[
 "Le neurone. Le neurone est la cellule du système nerveux. Il comprend un corps cellulaire, des dendrites, qui reçoivent les messages, et un axone, qui les conduit vers d'autres cellules.",
 "Potentiel de repos et potentiel d'action. Au repos, l'intérieur de la fibre nerveuse est négatif par rapport à l'extérieur : le potentiel de repos vaut environ −70 mV. Une stimulation suffisante, qui atteint le seuil, provoque un potentiel d'action. Son amplitude est constante : c'est la loi du tout ou rien. L'intensité du message est codée par la fréquence des potentiels d'action.",
 "La synapse. La synapse chimique relie deux neurones, ou un neurone et un muscle. L'arrivée du message provoque la libération d'un neurotransmetteur dans la fente synaptique. Il se fixe sur les récepteurs de la cellule suivante. Le message ne passe que dans un sens."],
 "fiches":[[1,"Quel est le rôle de l'axone ?","Conduire le message nerveux vers d'autres cellules."],
  [2,"Quelle est la valeur du potentiel de repos ?","Environ −70 mV."],
  [2,"Que dit la loi du tout ou rien ?","Sous le seuil, rien ; à partir du seuil, un potentiel d'action d'amplitude constante."],
  [2,"Comment l'intensité d'un message nerveux est-elle codée ?","Par la fréquence des potentiels d'action."],
  [3,"Qu'est-ce qu'un neurotransmetteur ?","Une substance libérée dans la fente synaptique, qui transmet le message à la cellule suivante."]],
 "quiz":[[1,"qcm","Quelle partie du neurone reçoit les messages ?",["Les dendrites"],["L'axone","Les dendrites","La fente synaptique"],"L'axone, lui, les conduit."],
  [2,"vrai_faux","Un stimulus plus fort donne un potentiel d'action plus grand.",["faux"],[],"L'amplitude est constante ; c'est la fréquence qui augmente."],
  [3,"vrai_faux","À la synapse chimique, le message passe dans les deux sens.",["faux"],[],"Les récepteurs sont seulement sur la cellule suivante."],
  [3,"reponse_courte","Comment s'appelle la zone de contact entre deux neurones ?",["synapse","la synapse"],[],"Le message y passe grâce à un neurotransmetteur."]]}
]$cours$;
begin
    if not exists (select 1 from public.utilisateur u where u.email like '%@demo.gradetrack.test') then
        raise exception 'Aucun élève de démonstration. Lancez d''abord creer_ecole_demo.sql.';
    end if;

    delete from public.carnet c using public.eleve e, public.utilisateur u
     where e.id = c.eleve_id and u.id = e.utilisateur_id
       and u.email like '%@demo.gradetrack.test' and c.description = c_marque;

    for v_eleve in
        select e.id, (row_number() over (order by u.email))::integer as n,
               -- Sans classe : le niveau 3e.
               coalesce((select c.niveau from public.liaison_eleve_etablissement l
                           join public.inscription_eleve_classe i on i.liaison_id = l.id and i.statut = 'actif'
                           join public.classe c on c.id = i.classe_id and c.niveau in ('6e', '3e', 'Tle')
                          where l.eleve_id = e.id limit 1), '3e') as niveau
          from public.eleve e join public.utilisateur u on u.id = e.utilisateur_id
         where u.email like '%@demo.gradetrack.test'
    loop
        for v_cours in select x from jsonb_array_elements(c_cours) x where x->>'niveau' = v_eleve.niveau loop
            select m.id into v_matiere from public.matiere m
             where m.code = v_cours->>'code' and m.eleve_id is null order by m.created_at, m.id limit 1;
            insert into public.carnet (eleve_id, titre, matiere_id, description, created_at)
            values (v_eleve.id, v_cours->>'titre', v_matiere, c_marque, now() - interval '12 days') returning id into v_carnet;
            insert into public.carnet_source (carnet_id, eleve_id, type, titre, nb_caracteres, created_at)
            values (v_carnet, v_eleve.id, 'texte', 'Cours : ' || (v_cours->>'titre'),
                    (select sum(char_length(p)) from jsonb_array_elements_text(v_cours->'passages') p),
                    now() - interval '12 days') returning id into v_source;
            with crees as (
                insert into public.carnet_passage (source_id, eleve_id, ordre, texte)
                select v_source, v_eleve.id, p.rang, p.texte
                  from jsonb_array_elements_text(v_cours->'passages') with ordinality p (texte, rang)
                returning id, ordre)
            select array_agg(c.id order by c.ordre) into v_passages from crees c;

            for v_x, v_rang in select x, r from jsonb_array_elements(v_cours->'fiches') with ordinality f (x, r) loop
                -- Des fiches neuves, bien sues ou ratées, différentes d'un élève à l'autre.
                v_k := (v_eleve.n + v_rang) % 5;
                v_rates := case when v_k = 0 then 2 else 0 end;
                v_boite := case when v_k = 0 then 1 else v_k end;
                insert into public.fiche (carnet_id, eleve_id, recto, verso, passage_id, origine, boite, prochaine_revision,
                                          nb_revisions, nb_reussites, derniere_revision, created_at)
                values (v_carnet, v_eleve.id, v_x->>1, v_x->>2, v_passages[(v_x->>0)::integer], 'ia', v_boite,
                        case when v_k <= 2 then v_jour else v_jour + v_k end,
                        v_rates + v_boite - 1, v_boite - 1,
                        case when v_rates + v_boite > 1 then now() - interval '1 day' end,
                        now() - interval '12 days' + v_rang * interval '1 minute')
                returning id into v_fiche;
                insert into public.revision_fiche (fiche_id, eleve_id, resultat, boite_avant, created_at)
                select v_fiche, v_eleve.id, case when v_rates > 0 then 'rate' else 'su' end,
                       case when v_rates > 0 then 1 else s end,
                       now() - interval '1 day' - (v_rates + v_boite - 1 - s) * interval '2 days'
                  from generate_series(1, v_rates + v_boite - 1) s;
            end loop;

            insert into public.question_quiz (carnet_id, eleve_id, type, enonce, reponses_acceptees, choix, explication,
                                              passage_id, origine, created_at)
            select v_carnet, v_eleve.id, q.x->>1, q.x->>2,
                   array(select jsonb_array_elements_text(q.x->3)), array(select jsonb_array_elements_text(q.x->4)),
                   q.x->>5, v_passages[(q.x->>0)::integer], 'ia', now() - interval '12 days' + q.rang * interval '1 minute'
              from jsonb_array_elements(v_cours->'quiz') with ordinality q (x, rang);
            -- Trois essais, de mieux en mieux.
            insert into public.tentative_quiz (carnet_id, eleve_id, nb_questions, nb_correctes, created_at)
            select v_carnet, v_eleve.id, 4, s + v_eleve.n % 2, now() - (13 - 4 * s) * interval '1 day'
              from generate_series(1, 3) s;
        end loop;
    end loop;
end;
$demo$;

-- Un compte par ligne : à ouvrir avec le mot de passe de la démonstration.
select u.email as compte, count(distinct c.id) as carnets, count(f.id) as fiches,
       count(f.id) filter (where f.prochaine_revision <= public.date_benin()) as a_reviser_aujourd_hui
  from public.utilisateur u
  join public.eleve e on e.utilisateur_id = u.id
  join public.carnet c on c.eleve_id = e.id
  join public.fiche f on f.carnet_id = c.id
 where u.email like '%@demo.gradetrack.test'
 group by u.email order by u.email desc;
