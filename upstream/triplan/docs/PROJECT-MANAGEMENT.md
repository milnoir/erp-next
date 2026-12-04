# Suivi des tâches de développement

Depuis le 25 novembre 2026, les tâches de développement sont suivies dans les
**issues GitHub** du dépôt `milnoir/triplan-crm` et sur le tableau de projet
**« Triplan — Développement »**. Elles remplacent le Google Sheet. Une tâche
terminée est **fermée, jamais supprimée** : son historique (demande, échanges,
code livré, date de mise en production) reste consultable.

## Pour les responsables

### Faire une demande

Trois possibilités, au choix :

1. **Écrire à Claude**, en français, comme à un collègue : « Sur la page des leads,
   le filtre par date ne garde pas le mois choisi. » Claude crée l'issue avec les
   bonnes étiquettes et vous donne son lien (projet Claude configuré selon
   [CLAUDE-OWNER-ASSISTANT.md](CLAUDE-OWNER-ASSISTANT.md)).
2. **Utiliser le formulaire GitHub** : bouton *New issue*, puis
   *Signaler un problème* ou *Demander une évolution*.
3. **Écrire directement une issue** libre si aucun formulaire ne convient.

Une bonne demande dit ce qui se passe (ou ce qui manque), où, et à quoi on
reconnaîtra que c'est terminé. Une capture d'écran aide toujours.

### Suivre l'avancement

Le tableau « Triplan — Développement » range chaque tâche dans une colonne :

| Colonne | Signification |
|---|---|
| Nouveau | Nouvelle demande, pas encore priorisée |
| Prêt | Priorisée et suffisamment claire pour commencer |
| En cours | En développement, y compris pendant la relecture du code |
| Sur staging | Testable sur `staging.triplan.ma` |
| En prod | En ligne sur `triplan.ma` ; l'issue est fermée |

Vous pouvez aussi demander à Claude : « Qu'est-ce qui est en cours cette semaine ? »
ou « Où en est la demande sur les emails de rappel ? ».

### Catégories

Chaque tâche du tableau a une **Catégorie**, qui suit les rubriques du menu du CRM
(refonte du 27 novembre 2026) :

| Catégorie | Contenu |
|---|---|
| Interface CRM | Socle de la nouvelle interface : navigation, espaces de travail, tableaux, accueil, lancement v2 |
| Pilotage | Tableaux de bord, coûts et publicités, rapports |
| Évaluations | Évaluations clients et équipe, Mes évaluations, formulaires d'évaluation |
| Leads | Leads de tous les produits, newsletter, demandes de blacklist |
| Contacts | Contacts B2C, B2B et prestataires, doublons, portefeuille |
| Éditions & planning | Éditions, calendrier, équipe, rooming, groupes WhatsApp |
| Catalogue & réservation | Destinations, activités, formulaires de réservation, médiathèque |
| Prestataires & équipe | Prestataires, accompagnateurs, chauffeurs |
| Fidélité & promos | Fidélité, codes promo voyages et activités |
| Boutique | Catalogue, stock, promotions et réglages de la boutique |
| Tâches | Tâches, types de tâches, centre des tâches en arrière-plan |
| Messages & notifications | Emails, WhatsApp, notifications push |
| Configuration & accès | Menus, utilisateurs, rôles, finance, options, cycles de vie |
| Intégrations | Google Sheets, Payzone, clés API, chargeurs GA4 et Meta |
| Tracking | Pixels Meta et TikTok, Google Analytics, Tag Manager, envois serveur (API de conversion), origine des visites, cookies, cartes de chaleur |
| Marketing | Module marketing de la v2 (#957) : campagnes email et WhatsApp, modèles WhatsApp, sous-domaines d'envoi et chauffe, boîte de réception unifiée, audiences et consentements. Les messages automatiques et les écrans actuels restent dans Messages & notifications |
| Site public | Pages du site, contenu du site, SEO |
| Outils techniques | DRY/Recovery, migrations, historique des fiches, tâches planifiées, docs |
| Organisation du travail | Méthode de travail, suivi des tâches, règles des agents |
| Autres | Tout le reste |

La ligne de produit concernée (voyages en groupe, activités, YouVIP, Business,
boutique) n'est plus une catégorie : c'est une étiquette `Produit · …` (voir ci-dessous).
Une vue groupée par catégorie affiche les tâches sous chaque rubrique ; sur le tableau
kanban, on peut filtrer une catégorie (par exemple `catégorie:Contacts`). Une nouvelle
catégorie (par exemple « Dashboard marketing ») s'ajoute dans les réglages du champ.
Une grosse fonctionnalité en plusieurs étapes peut aussi devenir une issue parente,
avec ses tâches en sous-issues et une barre d'avancement.

### Versions (jalons)

Chaque tâche appartient à une version, sous forme de **jalon** GitHub (*milestone*) :

| Jalon | Contenu |
|---|---|
| `v1` | Ce qui est en production aujourd'hui (triplan.ma et CRM actuel) : tout ce qui est déjà livré, plus les corrections et petites améliorations de ce qui est en ligne |
| `v2 — 2027` | La nouvelle interface du CRM et les nouvelles fonctionnalités construites pour elle. Elle reste uniquement sur staging jusqu'à son lancement (prévu en 2027), décidé explicitement par l'utilisateur |

Une tâche n'a qu'une seule version. Chaque jalon affiche sa progression (tâches
fermées / total). Pour choisir : une correction ou une amélioration de ce qui est en
ligne va en `v1` ; ce qui se fait dans la nouvelle interface du CRM, ou une nouvelle
fonctionnalité qu'il vaut mieux construire une seule fois, va en `v2 — 2027`. Au
lancement d'une version, son jalon est fermé : il garde la liste de ce qui a été livré.

### Étiquettes

- **Priorité** : `P0 · Urgent` (bloque des ventes), `P1 · Haute`, `P2 · Normale`,
  `P3 · Basse`. Elle est fixée ensemble lors du tri.
- **Type** : `Type · Bug`, `Type · Amélioration`, `Type · Nouveauté`,
  `Type · Contenu`, `Type · Technique`.
- **Zone** : `Zone · Site public`, `Zone · CRM`, `Zone · Réservation & paiement`,
  `Zone · Emails & notifications`, `Zone · Tracking & marketing`, `Zone · Boutique`,
  `Zone · Intégrations` (Google Sheets, Payzone, Meta, GA4, GREEN-API…).
- **Produit** (facultatif, une ou plusieurs) : `Produit · Voyages en groupe`,
  `Produit · Activités`, `Produit · YouVIP`, `Produit · Business`, `Produit · Boutique`.
- **Suivi** : `À clarifier` (il manque une information), `Importé du Sheet`,
  `Parité v2` (fonction de la production à reconstruire dans la nouvelle interface ;
  ces tâches sont des sous-tâches de #621).

### Accès

Chaque responsable a besoin d'un compte GitHub gratuit, invité comme collaborateur
du dépôt privé. Une invitation ne coûte rien sur l'offre GitHub actuelle.

Le projet Claude « Triplan — Demandes de développement » est partagé avec tous les
membres de l'organisation Triplan. Chacun connecte les deux connecteurs GitHub avec son
propre compte GitHub (Paramètres → Connecteurs) : ses demandes sont alors créées à son
nom et signées de son vrai nom.

## For developers and agents

Agents apply these rules through the repository skill
[triplan-task-followup](../.agents/skills/triplan-task-followup/SKILL.md): short requests
such as "status", "what's next" or "work on #512" are enough.

- Before starting work, pick an issue in **Prêt** (highest priority first), assign
  it and move it to **En cours**. Work without an issue gets one first, so the
  history stays complete.
- Every issue carries a milestone: `v1` (production line) or `v2 — 2027` (the new CRM
  interface on `develop`). The milestone decides the branch: `develop` already contains
  v2, so a **v1** change that must reach production starts from `main` as `hotfix/*`,
  goes to `main` by PR (human merge) and is then ported to `develop`; **v2** work uses
  `feature/*` from `develop` and **stays on staging**: nothing from v2 goes to `main` until
  the user explicitly decides the v2 launch (#622); see
  [v2 stays on staging](DEVELOPMENT-WORKFLOW.md#v2-stays-on-staging). A v1 improvement
  with no production urgency can go to `develop` and wait for that launch.
- Put `Closes #<n>` in the **commit message** of the change that completes the issue.
  GitHub closes issues only when such a commit reaches the default branch (`main`),
  so an issue closes exactly when the work is live in production. A `Closes`
  keyword in the body of a PR that targets `develop` has no effect.
- Keep the card in **En cours** while the PR is open and move it to **Sur staging**
  once the change is deployed to staging. The project's built-in workflow moves closed issues
  to **En prod**.
- Comment on the issue with what changed, the PR and any staging verification, in
  plain French when the requester is not technical.
- Never delete an issue. Close duplicates or rejected requests with a short reason
  (*Close as not planned*).
- Agents use `gh issue` / `gh project` locally. In cloud sessions the GitHub proxy can
  refuse `gh` GraphQL commands; use the REST API (`gh api repos/milnoir/triplan-crm/issues`).
  The project board needs a token with the `project` scope.
- Issue forms live in `.github/ISSUE_TEMPLATE/`. GitHub reads them from the default
  branch, so changes to them appear only after promotion to `main`.

The board is the user project
[« Triplan — Développement »](https://github.com/users/milnoir/projects/3), linked to
this repository. Its built-in workflow moves closed issues to **En prod**.

The old Google Sheet is kept read-only as an archive. On 25 November 2026 its 12 tasks
were imported as issues #511–#522, labelled `Importé du Sheet`, each recording its sheet
row, section, requester and status. The one marked *Completed* (#516) was closed with a
note; the two *In progress* rows start in **En cours**, the others in **Nouveau**.
Rows deleted from the Sheet before the import can still be recovered from its version
history and imported as closed issues.
