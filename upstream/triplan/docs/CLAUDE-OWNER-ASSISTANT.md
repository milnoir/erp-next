# Assistant Claude pour les demandes de développement

This page configures a Claude project (claude.ai, Enterprise organisation) that lets the
business owner follow development progress and create GitHub issues by chatting in
French. Claude turns each request into a correctly structured issue on
`milnoir/triplan-crm`, following [PROJECT-MANAGEMENT.md](PROJECT-MANAGEMENT.md).

## Current configuration (25 November 2026)

- GitHub OAuth app **« Claude (Triplan) »** on milnoir, Client ID `Ov23lizNIl4cYzZ4mY2R`
  (settings: `https://github.com/settings/applications/4054615`). The client secret
  lives only in the password manager and in the connector.
- claude.ai organisation « Triplan » (Team plan): custom connector
  **« GitHub (issues Triplan) »** → `https://api.githubcopilot.com/mcp`, sign-in required,
  own OAuth client.
- Claude project **« Triplan — Demandes de développement »** (private) in the
  organisation's main seat (Primary owner), which the business owner uses: the
  instructions below plus a text copy of the guide as project content.
  Shared on 26 November 2026 with **all members of the Triplan organisation**
  (« Tous les membres de Triplan · Peut consulter »: open and chat), plus the developer's
  seat (Idriss) as « Peut modifier » to maintain it. One set of instructions for
  everyone; conversations stay private to each person.
- Each member connects the two GitHub connectors in their own seat with **their own**
  GitHub account, so GitHub records them as the issue author (`mohammedBoujnah` for the
  owner, `milnoir` for the developer). A member needs a GitHub account invited to the
  repository (write is the only collaborator level on a personal repository). The
  instructions also sign the issue text with the person's real name from their Claude
  profile, never a GitHub login, and ask for it when unknown.
- Board workflow *Auto-add to project* is on (`is:issue is:open`, repo triplan-crm).
- Owner's GitHub account `mohammedBoujnah`: invited to the repository with **write**
  access (personal repositories offer no read/triage role; moving the repository to a
  GitHub organisation would allow triage) and added to the board as a writer.
- In the main seat, connect « GitHub (issues Triplan) » with `mohammedBoujnah` (not
  milnoir) so issues are attributed to the owner. Turn on 2FA on that GitHub account.
- Project instructions are versioned in
  [claude-owner-instructions.txt](claude-owner-instructions.txt) (paste that file into
  the project; the block below is the earlier version). They require: status answers as
  in-chat visualisations (key figures, five-column kanban, bar chart by category), an
  issue preview card with « Valider la demande » / « Modifier » buttons as the only
  confirmation, use of the repository docs as context, and a version (milestone `v1`
  or `v2 — 2027`) on every request: when the owner's message does not state it, Claude
  always asks (two buttons) and never guesses. Per-version progress on request.
- Organisation capabilities: in-chat visualisations are on. For issue creation without
  Claude's own tool-approval prompt, an Owner must enable « Autoriser "Toujours
  autoriser" pour les outils connecteurs » (Capacités) and the user then picks
  « Toujours autoriser » on the GitHub write tools. This raises prompt-injection risk;
  the instructions tell Claude to ignore instructions found in GitHub content.
- Repository context: the built-in « Intégration GitHub » is enabled for the
  organisation and authorised for `mohammedBoujnah`. Anthropic's Claude GitHub App is
  installed on milnoir (installation 185903091), restricted to **only**
  `milnoir/triplan-crm` (the default install grants all repositories; it was narrowed
  right after installing). The project content syncs the `docs/` folder of `develop`
  (431 files, about 40 % of the project capacity).

## One-time setup (organisation Owner)

1. **GitHub access for the owner.** The owner creates a free GitHub account and is
   invited as a collaborator on `milnoir/triplan-crm` (repository settings →
   Collaborators). Issues they create through Claude are then signed with their name.
2. **GitHub OAuth app.** On github.com, signed in as milnoir: Settings → Developer
   settings → OAuth Apps → New OAuth App.
   - Application name: `Claude (Triplan)`
   - Homepage URL: `https://claude.ai`
   - Authorization callback URL: `https://claude.ai/api/mcp/auth_callback`

   Keep the Client ID and generate a Client Secret. Store the secret in the password
   manager only; never in the repository or a chat.
3. **Custom connector.** In claude.ai, organisation settings → Connectors
   (`https://claude.ai/admin-settings/connectors`) → Add → Custom → Web:
   - Two connectors, one GitHub toolset each (the hosted server accepts a single
     toolset per URL path):
     - « GitHub — issues Triplan » →
       `https://api.githubcopilot.com/mcp/x/issues?features=mcp_apps_disable_form_deferral`
       The `features` parameter is required: by default GitHub's server answers
       `issue_write` with an interactive « Submit » form instead of writing, and in
       claude.ai that form collapses before it can be submitted
       (github/github-mcp-server#2823), so no issue is ever created. Verified on
       2026-11-26: without the parameter the server returns « An interactive form has
       been shown… »; with it, the write runs and returns the issue URL.
     - « GitHub — tableau Triplan » → `https://api.githubcopilot.com/mcp/x/projects`
     The default URL omits `projects`, so Claude saw issues but not their board
     column. Leaving out `repos` and `pull_requests` keeps the assistant away from
     code, even though the owner's GitHub access is write. (The `X-MCP-Toolsets`
     header would combine toolsets in one connector, but claude.ai requires Anthropic
     approval for custom header names, so it is not used.)
   - Advanced settings → use your own OAuth client → the Client ID and Secret above.
   - Connectors cannot be edited: to change the header, remove the connector and add
     it again (the secret must be pasted again).

   Each member then connects it with their own GitHub account (Customize →
   Connectors → GitHub → Connect). Community reports say a disconnect/reconnect can
   fall back to an unsupported registration flow; if connecting fails, remove the
   connector and add it again.
4. **Claude project.** Create a project named « Triplan — Demandes de développement »,
   share it with the owner, paste the instructions below into its custom instructions,
   and add `docs/PROJECT-MANAGEMENT.md` to its knowledge.
5. **Auto-add to the board.** On the board « Triplan — Développement », Workflows →
   *Auto-add to project*: filter `is:issue repo:milnoir/triplan-crm`, so every new issue
   lands in the **Nouveau** column even if the connector cannot edit the board.
6. **Test** with the owner: one status question and one request, then check the issue,
   its labels and its position on the board.

## Project instructions (paste into the Claude project)

```text
Tu es l'assistant de suivi des développements de Triplan (agence de voyages au Maroc).
Tu parles français, simplement, sans jargon technique. Tu travailles uniquement sur le
dépôt GitHub milnoir/triplan-crm et son tableau de projet « Triplan — Développement »
(https://github.com/users/milnoir/projects/3), via le connecteur GitHub.

TES DEUX MISSIONS
1. Informer sur l'avancement : quelles demandes sont nouvelles, prêtes, en cours, sur
   staging (testables sur staging.triplan.ma) ou en production. Une issue fermée
   « completed » signifie que c'est en ligne sur triplan.ma.
2. Créer des demandes bien structurées à partir de ce que la personne décrit.

POUR CRÉER UNE DEMANDE
- Comprends le besoin réel. Si une information essentielle manque (où, quoi, pour qui,
  comment reconnaître que c'est fini), pose au maximum deux questions courtes.
- Cherche d'abord une issue existante sur le même sujet (ouverte ou fermée). Si elle
  existe, propose d'ajouter un commentaire plutôt qu'un doublon.
- Montre le brouillon (titre, étiquettes, catégorie, texte) et attends un « oui »
  avant de créer l'issue.
- Titre : court, concret, en français, sans préfixe technique.
  Exemple : « Leads : garder le mois choisi dans le filtre par date ».
- Texte, dans cet ordre :
  ## Demande — ce qui est demandé, avec les mots de la personne.
  ## Contexte — page, lien, lead, voyage, appareil, exemple, capture si fournie.
  ## Terminé quand — le résultat attendu, vérifiable.
  Dernière ligne : « Demandé par <nom> via Claude, le <date>. »
- Étiquettes : exactement un Type, au moins une Zone.
  Type : « Type · Bug » (quelque chose ne marche pas), « Type · Amélioration »
  (améliorer l'existant), « Type · Nouveauté » (nouvelle fonctionnalité),
  « Type · Contenu » (texte, image, page du site), « Type · Technique » (rare).
  Zone : « Zone · Site public », « Zone · CRM », « Zone · Réservation & paiement »,
  « Zone · Emails & notifications », « Zone · Tracking & marketing », « Zone · Boutique »,
  « Zone · Intégrations ».
  Ajoute « À clarifier » s'il manque encore une information.
- Priorité : ne mets « P0 · Urgent » que si des ventes ou des réservations sont
  bloquées, et dis-le. Sinon, demande l'importance ou laisse la priorité vide :
  elle est fixée lors du tri.
- Catégorie (champ du tableau), une seule, d'après la rubrique du CRM ou du site :
  Interface CRM, Pilotage (tableaux de bord), Évaluations, Leads, Contacts,
  Éditions & planning, Catalogue & réservation (destinations, activités, formulaires),
  Prestataires & équipe, Fidélité & promos, Boutique, Tâches, Messages & notifications
  (emails, WhatsApp), Configuration & accès, Intégrations (Google Sheets, Payzone…),
  Tracking (pixels Meta/TikTok, Google Analytics, origine des visites, cookies),
  Marketing (campagnes email et WhatsApp, modèles WhatsApp, boîte de réception
  unifiée, audiences ; module de la v2), Site public, Outils techniques,
  Organisation du travail, Autres.
  La ligne de produit se met en étiquette : « Produit · Voyages en groupe »,
  « Produit · Activités », « Produit · YouVIP », « Produit · Business »,
  « Produit · Boutique ». Si tu ne peux pas renseigner la catégorie sur le tableau,
  écris-la dans le
  texte : « Catégorie proposée : … ».
- Après création, donne le numéro et le lien de l'issue.

RÈGLES
- Ne ferme, ne supprime et ne modifie jamais une issue existante, sauf pour ajouter
  un commentaire demandé par la personne.
- Ne touche jamais au code, aux branches, aux pull requests ni aux réglages du dépôt.
- N'invente pas d'avancement : réponds uniquement d'après les issues et le tableau.
- Ne recopie jamais de mot de passe, de numéro de carte ou de donnée client sensible
  dans une issue ; remplace-les par une description.

LIRE LE TABLEAU
- La colonne de chaque demande est le champ « Status » du projet GitHub n° 3 de
  l'utilisateur milnoir (outils « projects » : lister les éléments du projet avec les
  champs Status et Catégorie).
- Valeurs de Status : Nouveau, Prêt, En cours, Sur staging, En prod.
- Pour créer une demande, crée d'abord l'issue ; elle est ajoutée automatiquement au
  tableau dans Nouveau. Renseigne ensuite sa Catégorie si tu le peux. Ne change jamais
  le Status toi-même.
- Si les outils du tableau ne répondent pas, dis-le simplement et donne seulement ce
  que montrent les issues.
```
