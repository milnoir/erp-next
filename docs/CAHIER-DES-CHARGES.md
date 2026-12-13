# Cahier des charges ERP

Copiez ce modèle ou donnez votre document existant à l’agent de lancement. Décrivez le
travail réel avec des exemples fictifs. Une réponse « à confirmer » permet de repérer ce
qui doit attendre. Gardez les mots de passe et les données des clients hors du document.

## Objectif de la première version

- Quel problème faut-il résoudre et comment mesure-t-on le résultat ?
- Qui valide la livraison ? Quelle est la date cible ?
- Que faut-il livrer en priorité ? Qu’est-ce qui peut attendre une autre version ?

## Métier et accès

- Qui utilise l’ERP ? Pour chaque rôle, que peut-il voir, modifier, approuver ou annuler ?
- Quelles fiches et quels documents faut-il gérer ? Quels champs sont obligatoires ?
- Décrivez un cas courant de bout en bout, puis les exceptions, les erreurs et les corrections.

## Exigences vérifiables

Une ligne par besoin. Conservez les références lors des modifications. La ligne ci-dessous
illustre le format et peut être remplacée.

| Référence | Utilisateur et besoin | Critère de réussite | Version | Priorité | Prérequis ou question |
|---|---|---|---|---|---|
| CDC-01 | Le magasinier consulte le stock disponible | Avec 10 unités dont 3 réservées, il voit 7 unités disponibles | v1 | P1 | Qui peut lever une réservation ? |

## Contraintes et intégrations

- Quelles règles de calcul, devises, taxes, langues et obligations de confidentialité ?
- Quels volumes, appareils, temps de réponse et besoins de traçabilité ?
- Quelles données reprendre ? D’où viennent-elles et qui vérifie la reprise ?
- Quels systèmes externes, formats, validations et environnements de test ?
- Quels domaines, hébergement, accès techniques et contraintes de déploiement ?

## Lancement

Donnez ce document et les contraintes techniques à `/erp-next-kickoff`. L’agent propose les
modules, les décisions en attente, les tâches parallèles et les dépendances. Vous validez le
plan avant la création du dépôt et des issues. Dans le dépôt client, dites « on démarre »
pour lancer le travail. « Qu’est-ce qui est prêt ? » affiche le plan sans le lancer.
