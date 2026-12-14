# Suivi des tâches de développement

Les tâches de développement sont suivies dans les **issues GitHub** du dépôt
`{{GITHUB_REPO}}` et sur le tableau de projet **« {{BOARD_TITLE}} »**. Une tâche
terminée est **fermée, jamais supprimée** : son historique (demande, échanges,
code livré, date de mise en production) reste consultable.

## Pour les responsables

### Faire une demande

Trois possibilités, au choix :

1. **Écrire à Claude**, en français, comme à un collègue : « Sur la page des clients,
   le filtre par date ne garde pas le mois choisi. » Claude crée l'issue avec les
   bonnes étiquettes et vous donne son lien.
2. **Utiliser le formulaire GitHub** : bouton *New issue*, puis
   *Signaler un problème* ou *Demander une évolution*.
3. **Écrire directement une issue** libre si aucun formulaire ne convient.

Une bonne demande dit ce qui se passe (ou ce qui manque), où, et à quoi on
reconnaîtra que c'est terminé. Une capture d'écran aide toujours.

### Suivre l'avancement

Le tableau « {{BOARD_TITLE}} » range chaque tâche dans une colonne :

| Colonne | Signification |
|---|---|
| Nouveau | Demande à trier ou en attente d’une décision, d’une dépendance ou d’une version |
| Prêt | Priorisée et suffisamment claire pour commencer |
| En cours | En développement, y compris pendant la relecture du code |
| Sur staging | Testable sur `{{STAGING_HOST}}` |
| En prod | En ligne sur `{{PRODUCTION_HOST}}` ; l'issue est fermée |

Vous pouvez aussi demander à Claude : « Qu'est-ce qui est en cours cette semaine ? »
ou « Où en est la demande sur les emails de rappel ? ».

### Travaux en parallèle

Au lancement, chaque besoin du cahier des charges est relié à une ou plusieurs issues.
Chaque issue décrit le résultat attendu, les tâches, les tests et les prérequis.
« On démarre » lance une session par tâche indépendante selon les places disponibles.
Le coordinateur adapte le modèle et le niveau de raisonnement à la complexité de chaque
tâche. Il attend tous les rapports, puis confie l’ensemble à une session de test distincte.
Il archive les sessions validées et relance les corrections nécessaires, suivies d’un test
complet, jusqu’à réussite. Il résout les problèmes techniques et demande votre avis pour
les décisions fonctionnelles en suspens. Les autorisations habituelles restent en vigueur.
Après validation sur staging, le coordinateur relance les tâches débloquées.
Deux tâches prêtes peuvent attendre leur tour si elles modifient le même fichier.
« Qu’est-ce qui est prêt ? » affiche les possibilités sans démarrer les travaux.

### Catégories

Chaque tâche du tableau a une **Catégorie**, qui suit les rubriques du menu du CRM.

<!-- KICKOFF: one row per category, built from the modules chosen for the project and the
main business areas of the project context. Keep « Organisation du travail » and « Autres ». -->

| Catégorie | Contenu |
|---|---|
| Interface CRM | Socle de l'interface : navigation, espaces de travail, tableaux, accueil |
| Configuration & accès | Menus, utilisateurs, rôles, options |
| Outils techniques | Migrations, historique des fiches, tâches planifiées, documentation technique |
| Organisation du travail | Méthode de travail, suivi des tâches, règles des agents |
| Autres | Tout le reste |

Une vue groupée par catégorie affiche les tâches sous chaque rubrique ; sur le tableau
kanban, on peut filtrer une catégorie (par exemple `catégorie:"Interface CRM"`). Une
nouvelle catégorie s'ajoute dans les réglages du champ. Une grosse fonctionnalité en
plusieurs étapes peut aussi devenir une issue parente, avec ses tâches en sous-issues et
une barre d'avancement.

### Versions (jalons)

Chaque tâche appartient à une version, sous forme de **jalon** GitHub (*milestone*) :

<!-- KICKOFF: the milestones created at kickoff (for example `v1` for the first production
release) and, if the owner keeps a version on staging only, that version. -->

| Jalon | Contenu |
|---|---|
| `v1` | La première version mise en production et ses corrections |

Une tâche n'a qu'une seule version. Chaque jalon affiche sa progression (tâches
fermées / total). Au lancement d'une version, son jalon est fermé : il garde la liste
de ce qui a été livré.

### Étiquettes

- **Priorité** : `P0 · Urgent` (bloque l'activité), `P1 · Haute`, `P2 · Normale`,
  `P3 · Basse`. Elle est fixée ensemble lors du tri.
- **Type** : `Type · Bug`, `Type · Amélioration`, `Type · Nouveauté`,
  `Type · Contenu`, `Type · Technique`.
- **Zone** : `Zone · Site public`, `Zone · CRM`, `Zone · API & intégrations`,
  `Zone · Paiements`, `Zone · Notifications`.
- **Suivi** : `À clarifier` (il manque une information).

### Accès

Chaque responsable a besoin d'un compte GitHub gratuit, invité comme collaborateur
du dépôt privé.

## For developers and agents

Agents apply these rules through the repository skill
[{{PROJECT_SLUG}}-task-followup](../.agents/skills/{{PROJECT_SLUG}}-task-followup/SKILL.md): short requests
such as "status", "what's next" or "work on #12" are enough.

- Follow [the coordinator procedure](ORCHESTRATION.md) for planning, claims, concurrent
  agents and dependency checks. The coordinator assigns each eligible **Prêt** issue and
  moves it to **En cours** before work begins. Create an issue first for unplanned work.
- Every issue carries a milestone. The milestone decides the branch: work for the next
  release uses `feature/*` from `develop`; a fix that must reach production quickly starts
  from `main` as `hotfix/*`, goes to `main` by PR and is then ported to `develop`. If the
  owner keeps a version on staging only, its issues follow
  [a version kept on staging](DEVELOPMENT-WORKFLOW.md#a-version-kept-on-staging).
- Put `Closes #<n>` in the **commit message** of the change that completes the issue.
  GitHub closes issues only when such a commit reaches the default branch (`main`),
  so an issue closes exactly when the work is live in production. A `Closes`
  keyword in the body of a PR that targets `develop` has no effect.
- Keep the card in **En cours** while the PR is open and move it to **Sur staging**
  after independent testing, deployment and staging verification. Check that completed issues move
  to **En prod** and correct the card if automation is unavailable.
- Comment on the issue with what changed, the PR and any staging verification, in
  plain French when the requester is not technical.
- Never delete an issue. Close duplicates or rejected requests with a short reason
  (*Close as not planned*).
- Agents use `gh issue` / `gh project` locally. In cloud sessions the GitHub proxy can
  refuse `gh` GraphQL commands; use the REST API (`gh api repos/{{GITHUB_REPO}}/issues`).
  The project board needs a token with the `project` scope.
- Issue forms live in `.github/ISSUE_TEMPLATE/`. GitHub reads them from the default
  branch, so changes to them appear only after they reach `main`.

The board is the user project « {{BOARD_TITLE}} »
(`https://github.com/users/{{GITHUB_OWNER}}/projects/{{BOARD_NUMBER}}`), linked to this
repository. Verify the built-in workflows at kickoff. Add new issues in **Nouveau** and move
completed issues to **En prod** manually if the automation is unavailable.

### Board IDs

The task-followup skill reads these IDs. The kickoff fills them from
`gh project view {{BOARD_NUMBER}} --owner {{GITHUB_OWNER}} --format json` and
`gh project field-list {{BOARD_NUMBER}} --owner {{GITHUB_OWNER}} --format json`. If an ID is
rejected or a name differs, re-read them instead of guessing and update this table in the
same change.

| Item | ID | Options (ID) |
|---|---|---|
| Project | `<id>` | |
| Status field | `<id>` | Nouveau `<id>`, Prêt `<id>`, En cours `<id>`, Sur staging `<id>`, En prod `<id>` |
| Catégorie field | `<id>` | One `<id>` per category |

| Milestone | Number |
|---|---|
| `v1` | `<number>` |
