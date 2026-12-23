// Vérifie supabase/demo/ sur une copie de la base : la création remplit bien
// l'école, la suppression ne laisse rien et ne touche pas aux autres comptes.
import fs from "node:fs";
import path from "node:path";

import { racine } from "./base.mjs";

const lire = (nom) => fs.readFileSync(path.join(racine, "supabase/demo", nom), "utf8");
const CREER = lire("creer_ecole_demo.sql");
const CARNETS = lire("ajouter_carnets_demo.sql");
const SUPPRIMER = lire("supprimer_ecole_demo.sql");
const ECOLE = "de000000-0000-4000-8000-000000000001";
const VRAI = "aaaaaaaa-0000-4000-8000-000000000001";

function exiger(condition, message) {
  if (!condition) throw new Error(message);
}

export async function verifierDemo(db) {
  const une = async (sql) => (await db.query(sql)).rows[0];
  const compter = async () => {
    const { rows } = await db.query(
      "select schemaname s, tablename t from pg_tables where schemaname in ('public', 'auth') order by 1, 2",
    );
    const nombres = {};
    for (const { s, t } of rows) nombres[`${s}.${t}`] = (await une(`select count(*)::int n from "${s}"."${t}"`)).n;
    return nombres;
  };
  const refuse = async (sql, motif) => {
    try {
      await db.exec(sql);
    } catch (erreur) {
      exiger(erreur.message.includes(motif), `refus inattendu : ${erreur.message}`);
      return;
    }
    throw new Error(`accepté, attendu : ${motif}`);
  };
  const [mdp, supervision] = ["demo-pour-les-tests", "autre-pour-les-tests"];
  const creer = CREER.replace("v_mot_de_passe text := 'À_CHOISIR'", `v_mot_de_passe text := '${mdp}'`);
  const complet = creer.replace(
    "v_mot_de_passe_supervision text := 'À_CHOISIR'",
    `v_mot_de_passe_supervision text := '${supervision}'`,
  );
  exiger(creer !== CREER && complet !== creer, "mot de passe introuvable dans le script");

  // Un vrai élève, avec une note personnelle.
  await db.exec(`insert into auth.users (id, email, email_confirmed_at) values ('${VRAI}', 'vrai@test.local', now());
    insert into note (eleve_id, matiere_id, valeur) select e.id, (select id from matiere where code = 'MAT'), 12
      from eleve e where e.utilisateur_id = '${VRAI}'`);
  const avant = await compter();

  await refuse(CARNETS, "Aucun élève de démonstration");
  await refuse(CREER, "Choisissez d'abord un mot de passe");
  await refuse(complet.replace(supervision, mdp), "différent du premier");
  // Sans deuxième mot de passe, pas de compte de supervision.
  await db.exec(creer);
  exiger((await une("select count(*)::int n from utilisateur where role = 'admin_systeme'")).n === 0, "supervision créée");
  await db.exec(SUPPRIMER);

  const comptes = (await db.exec(complet)).at(-1).rows;
  exiger(comptes.length === 11, `${comptes.length} comptes affichés`);
  await refuse(complet, "existe déjà");
  const mots = await une(`select count(*) filter (where encrypted_password = crypt('${mdp}', encrypted_password))::int demo,
      count(*) filter (where encrypted_password = crypt('${supervision}', encrypted_password))::int sup
    from auth.users where email like '%@demo.gradetrack.test'`);
  exiger(mots.demo === 54 && mots.sup === 1, `mots de passe : ${JSON.stringify(mots)}`);

  // Premier trimestre complet pour tous, moyennes variées.
  const t1 = await une(`select count(*)::int n, count(*) filter (where etat = 'complete')::int c,
      min(moyenne)::float mini, max(moyenne)::float maxi
    from moyennes_officielles(array(select id from classe where etablissement_id = '${ECOLE}'))
    where rang = 1 and matiere_id is null`);
  exiger(t1.n === 36 && t1.c === 36 && t1.mini < 10 && t1.maxi > 14, `trimestre 1 : ${JSON.stringify(t1)}`);
  const vide = Object.entries(
    await une(`select (select count(*)::int from appel_absence) absences, (select count(*)::int from cahier_texte) cahier,
      (select count(*)::int from emploi_du_temps) emploi, (select count(*)::int from message_ecole) messages,
      (select count(*)::int from evaluation where publiee_le is null) a_noter`),
  ).filter(([, n]) => n === 0);
  exiger(vide.length === 0, `vide : ${vide}`);
  // L'élève en baisse et absent est signalé dans chaque classe.
  await db.exec("begin");
  const directeur = (await une("select id from utilisateur where email = 'directeur@demo.gradetrack.test'")).id;
  await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: directeur, role: "authenticated" })]);
  const urgents = (
    await une(`select count(distinct x->>'classe')::int n from jsonb_array_elements(eleves_a_surveiller('${ECOLE}', null)) x
      where (x->>'urgent')::boolean and jsonb_array_length(x->'baisses') > 0`)
  ).n;
  await db.exec("rollback");
  exiger(urgents === 3, `élèves signalés dans ${urgents} classes`);

  // Carnets : deux par élève, rejouables, sans toucher à un carnet créé à la main ni au vrai élève.
  await db.exec(`insert into carnet (eleve_id, titre) select e.id, 'À moi' from eleve e
    join utilisateur u on u.id = e.utilisateur_id where u.email in ('eleve.seul@demo.gradetrack.test', 'vrai@test.local')`);
  for (const passage of [1, 2]) {
    const lignes = (await db.exec(CARNETS)).at(-1).rows;
    const bon = lignes.length === 37 && lignes.every((l) => Number(l.carnets) === 2 && Number(l.fiches) === 10 && Number(l.a_reviser_aujourd_hui) > 0);
    exiger(bon, `carnets, passage ${passage} : ${JSON.stringify(lignes.slice(0, 3))}`);
  }
  const carnets = await une(`select (select count(*)::int from carnet) carnets, (select count(*)::int from question_quiz) questions,
      (select count(*)::int from tentative_quiz) essais, (select count(*)::int from carnet where matiere_id is null) sans_matiere,
      (select count(*)::int from fiche f where f.nb_revisions <> (select count(*) from revision_fiche r where r.fiche_id = f.id)
          or f.nb_reussites <> (select count(*) from revision_fiche r where r.fiche_id = f.id and r.resultat = 'su')) incoherentes,
      (select count(distinct x.titre)::int from carnet x where x.titre <> 'À moi') cours`);
  exiger(JSON.stringify(Object.values(carnets)) === "[76,296,222,2,0,6]", `carnets : ${JSON.stringify(carnets)}`);

  // Pire cas : le vrai élève a rejoint l'école et y a une note, une période et l'année sont closes.
  await db.exec(`
    insert into liaison_eleve_etablissement (id, eleve_id, etablissement_id)
      select 'aaaaaaaa-0000-4000-8000-000000000002', e.id, '${ECOLE}' from eleve e where e.utilisateur_id = '${VRAI}';
    insert into inscription_eleve_classe (id, liaison_id, classe_id, etablissement_id)
      select 'aaaaaaaa-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000002', c.id, '${ECOLE}' from classe c where c.nom = '6e A';
    insert into note (eleve_id, inscription_id, matiere_id, valeur)
      select e.id, 'aaaaaaaa-0000-4000-8000-000000000003', (select id from matiere where code = 'MAT'), 9
        from eleve e where e.utilisateur_id = '${VRAI}';
    insert into bulletin_periode (trimestre_id, clos_le)
      select t.id, now() from trimestre t join classe c on c.id = t.classe_id where c.nom = '6e A' limit 1;
    update classe set annee_close = true where etablissement_id = '${ECOLE}';`);
  await db.exec(SUPPRIMER);
  await db.exec("delete from carnet where titre = 'À moi'");
  const apres = await compter();
  const ecarts = Object.keys(avant).filter((t) => avant[t] !== apres[t]).map((t) => `${t} ${avant[t]} -> ${apres[t]}`);
  exiger(ecarts.length === 0, `restes après suppression : ${ecarts.join(", ")}`);
  await db.exec(SUPPRIMER);
}
