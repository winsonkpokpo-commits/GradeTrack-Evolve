// Prepare le compte eleve de TEST utilise par « npm run charge », sans que
// personne n'ait a choisir ou retenir de mot de passe.
//
//   npm run charge:preparer
//
// 1. Tire au hasard une adresse sur le domaine reserve .test (aucun e-mail
//    n'est jamais envoye) et un mot de passe, ecrits dans .env.charge.local
//    (ignore par Git). Le mot de passe n'est jamais affiche.
// 2. Ecrit scripts/charge/compte_charge.local.sql (ignore par Git) : il cree
//    le compte confirme et le remplit de donnees fictives (matieres, notes,
//    objectifs, carnets, fiches). Il ne contient que l'empreinte bcrypt du
//    mot de passe, calculee ici, jamais le mot de passe lui-meme.
// A executer ensuite une fois dans l'editeur SQL de Supabase (role postgres).
// Si .env.charge.local existe deja, le meme compte est reutilise.
import crypto from "node:crypto";
import fs from "node:fs";

import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const FICHIER_ENV = ".env.charge.local";
const FICHIER_SQL = "scripts/charge/compte_charge.local.sql";

if (fs.existsSync(FICHIER_ENV)) process.loadEnvFile(FICHIER_ENV);

let { GT_EMAIL: email, GT_PASSWORD: motDePasse, GT_USER_ID: id } = process.env;
if (!email || !motDePasse || !id) {
  id = crypto.randomUUID();
  email = `charge-${crypto.randomBytes(4).toString("hex")}@gradetrack.test`;
  motDePasse = crypto.randomBytes(24).toString("base64url");
  fs.writeFileSync(
    FICHIER_ENV,
    [
      "# Compte eleve de TEST pour « npm run charge » (donnees fictives). Ne pas committer.",
      "# Supprime par « npm run charge:nettoyer ».",
      `GT_EMAIL=${email}`,
      `GT_PASSWORD=${motDePasse}`,
      `GT_USER_ID=${id}`,
      "",
    ].join("\n"),
  );
  console.log(`Compte de test tire au hasard : ${email} (mot de passe dans ${FICHIER_ENV}).`);
} else {
  console.log(`Compte de test existant reutilise : ${email}.`);
}

// Empreinte bcrypt (cout 10, comme Supabase Auth), calculee sur cette machine.
const db = new PGlite({ extensions: { pgcrypto } });
await db.exec("create extension if not exists pgcrypto;");
const empreinte = (await db.query("select crypt($1, gen_salt('bf', 10)) as h", [motDePasse])).rows[0].h;
await db.close();

const texte = (s) => `'${String(s).replace(/'/g, "''")}'`;

const sql = `-- Compte eleve de TEST pour « npm run charge » : donnees fictives uniquement.
-- Fichier genere par « npm run charge:preparer » et ignore par Git. Il ne contient
-- que l'empreinte bcrypt du mot de passe ; le mot de passe reste dans
-- .env.charge.local, sur l'ordinateur qui a lance le script.
-- A executer une fois dans l'editeur SQL de Supabase (role postgres, sans « Run as »).
-- Rejouable : ne recree ni le compte ni les donnees s'ils existent deja.
-- Adresse sur le domaine reserve .test : aucun e-mail n'est envoye.
begin;

insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
) values (
    '00000000-0000-0000-0000-000000000000', ${texte(id)}, 'authenticated', 'authenticated',
    ${texte(email)}, ${texte(empreinte)}, now(),
    '{"provider":"email","providers":["email"]}', '{"nom":"Charge","prenom":"Test"}', now(), now(),
    '', '', '', ''
) on conflict (id) do nothing;

insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select ${texte(id)}, ${texte(id)}::uuid,
       jsonb_build_object('sub', ${texte(id)}, 'email', ${texte(email)}, 'email_verified', true),
       'email', now(), now(), now()
where not exists (
    select 1 from auth.identities where user_id = ${texte(id)}::uuid and provider = 'email'
);

-- Donnees fictives d'un eleve type : 6 matieres, 30 notes, 6 objectifs,
-- 2 carnets avec 5 passages et 20 fiches chacun, 1 score de quiz.
do $$
declare
    v_eleve uuid;
    v_matiere uuid;
    v_carnet uuid;
    v_source uuid;
    v_noms text[] := array['Mathematiques', 'PCT', 'SVT', 'Francais', 'Anglais', 'Histoire-Geographie'];
begin
    select e.id into v_eleve from public.eleve e where e.utilisateur_id = ${texte(id)}::uuid;
    if v_eleve is null then
        raise exception 'Profil eleve absent : le compte de test n''a pas ete cree.';
    end if;
    if exists (select 1 from public.note n where n.eleve_id = v_eleve) then
        return; -- deja rempli
    end if;
    for i in 1..6 loop
        insert into public.matiere (nom, eleve_id)
        values (v_noms[i] || ' (test de charge)', v_eleve)
        returning id into v_matiere;
        for j in 1..5 loop
            insert into public.note (eleve_id, matiere_id, valeur, coefficient, date_evaluation, type_evaluation)
            values (v_eleve, v_matiere, 6 + ((i * 7 + j * 3) % 13), 1 + (j % 3), current_date - j * 9, 'devoir');
        end loop;
        insert into public.objectif_matiere (eleve_id, matiere_id, moyenne_visee) values (v_eleve, v_matiere, 12);
        if i <= 2 then
            insert into public.carnet (eleve_id, titre, matiere_id)
            values (v_eleve, v_noms[i] || ' - revisions', v_matiere)
            returning id into v_carnet;
            insert into public.carnet_source (carnet_id, eleve_id, type, titre)
            values (v_carnet, v_eleve, 'texte', 'Cours fictif')
            returning id into v_source;
            for j in 1..5 loop
                insert into public.carnet_passage (source_id, eleve_id, ordre, texte)
                values (v_source, v_eleve, j, 'Passage fictif ' || j || ' du cours de ' || v_noms[i] || '.');
            end loop;
            for j in 1..20 loop
                insert into public.fiche (carnet_id, eleve_id, recto, verso)
                values (v_carnet, v_eleve, 'Question fictive ' || j, 'Reponse fictive ' || j);
            end loop;
            insert into public.tentative_quiz (carnet_id, eleve_id, nb_questions, nb_correctes)
            values (v_carnet, v_eleve, 5, 3);
        end if;
    end loop;
end;
$$;

commit;
`;
fs.writeFileSync(FICHIER_SQL, sql);
console.log(`Fichier a executer dans Supabase : ${FICHIER_SQL}`);
console.log("Ensuite : npm run charge");
