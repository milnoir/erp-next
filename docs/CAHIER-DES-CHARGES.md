# Cahier des charges ERP

Utilisez ce modèle directement ou dites « démarrer un entretien ERP » pour le remplir
au fil de la conversation. Gardez les mots de passe et données personnelles hors du document.
Distinguez les décisions confirmées des hypothèses et des questions encore ouvertes.

## Entreprise et interlocuteurs

- Comment s’appelle l’entreprise ? Que vend-elle ou que fait-elle pour ses clients ?
- Sur quels sites travaille-t-elle ? Qui décide des priorités et valide les livraisons ?

## Objectif de la première version

- Quel problème faut-il résoudre ? Comment mesurera-t-on le résultat ?
- Que faut-il livrer en priorité, pour quelle date et avec quelles contraintes ?
- Qu’est-ce qui vient plus tard ? Qu’est-ce qui est hors périmètre ?

## Identité visuelle et charte graphique

- Avez-vous une charte graphique, quelques éléments visuels ou aucun support pour le moment ?
- Quels logos, couleurs, polices, icônes et exemples font référence ? Quelle version est validée ?
- Comment les utiliser sur fonds clairs et foncés, en petit format et sur mobile ?
  Quels contrastes, marges, tailles minimales et usages interdits faut-il respecter ?
- Quels écrans, sites, courriels ou documents doivent reprendre cette identité ?
- Quels fichiers peut-on intégrer au projet et diffuser sur le Web ? Qui valide les adaptations ?
- Que manque-t-il et quelle apparence provisoire est acceptable ?

## Métier, données et accès

- Qui utilise l’ERP ? Pour chaque rôle, que peut-il voir, modifier, approuver ou annuler ?
- Quelles fiches et quels documents faut-il gérer ? Quels champs et liens sont obligatoires ?
- Décrivez une opération réelle, du déclencheur au résultat. Quels outils, étapes, statuts,
  calculs, contrôles, notifications et rapports faut-il prévoir ?
- Que se passe-t-il en cas d’exception, d’erreur, de refus ou d’annulation ?

## Exigences vérifiables

Une ligne par besoin. Gardez les mêmes références lors des corrections.

| Référence | Utilisateur et besoin | Critère de réussite | Version | Priorité | Prérequis ou question |
|---|---|---|---|---|---|

## Contraintes techniques et intégrations

- Quelles règles de calcul, devises, taxes, langues et obligations de confidentialité ?
- Quels volumes, appareils, temps de réponse, sauvegardes et besoins de traçabilité ?
- Quelles données reprendre ? D’où viennent-elles et qui vérifie la reprise ?
- Quels systèmes externes, formats, validations et environnements de test ?
- Quels domaines, hébergement, accès techniques et contraintes de déploiement ?

## Recette et décisions en attente

- Quels scénarios de bout en bout valident la première version ? Avec quelles données fictives ?
- Pour chaque décision ou fichier en attente, qui répond, quand et quels besoins sont touchés ?

## Lancement

Une fois le document relu, passez au lancement avec `/erp-next-kickoff`. L’agent propose les
modules, les décisions en attente, les tâches parallèles et les dépendances. Vous validez le
plan avant la création du dépôt et des issues. Dans le dépôt client, dites « on démarre »
pour lancer le travail. « Qu’est-ce qui est prêt ? » affiche le plan sans le lancer.
