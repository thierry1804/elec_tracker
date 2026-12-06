# Relevé mensuel JIRAMA, envoi suivi et fiabilité des prévisions (compteurs postpayés)

Date : 2026-12-06. Statut : réponses de l'utilisateur intégrées, en attente d'approbation.

## Intention et raison d'être

Un abonné postpayé doit communiquer son index à la JIRAMA une fois par mois, entre le 18 et le 22, en le saisissant sur le site de la JIRAMA. Aujourd'hui l'app ne sait ni rappeler cette échéance, ni se souvenir que l'index a été envoyé, ni dire si ses prévisions étaient justes. Le but : que le relevé du mois soit fait à temps, envoyé, et que l'on voie à quel point la prévision d'index tenait la route.

L'app **prépare** l'index (photo ou saisie, copie en un geste, lien vers le site) ; **l'utilisateur envoie lui-même** sur le site de la JIRAMA, puis le marque comme envoyé.

## Objectifs

1. Un rappel dans l'app, chaque mois, pendant la fenêtre d'envoi (18 → 22 par défaut), tant que le relevé du mois n'est pas marqué envoyé.
2. Depuis ce rappel : prendre le compteur en photo ou saisir l'index (flux existant), puis afficher l'index prêt à envoyer avec **Copier** et **Ouvrir le site de la JIRAMA**.
3. Marquer un relevé « envoyé à la JIRAMA » avec sa date. Ce marquage se **synchronise** entre appareils et est **visible sur le graphique « Évolution de l'index »** (marqueur + légende + infobulle + tableau).
4. Pour chaque relevé, comparer **ce qui avait été prévu pour cette date** à l'index réel : écart en kWh et en %, et une fiabilité globale (écart moyen).
5. L'adresse de la page JIRAMA et la fenêtre d'envoi sont réglables dans Paramètres.

## Non-objectifs et anti-objectifs

- Pas d'envoi automatique à la JIRAMA, pas de lien profond inventé : aucune adresse par défaut ; tant qu'elle est vide, l'app invite à la renseigner.
- Pas de conservation de la photo comme preuve : la photo reste jetée après lecture (la politique de confidentialité l'affirme).
- Pas de rappel envoyé par le serveur (e-mail, push) dans cette version.
- Aucun changement pour les compteurs prépayés, y compris leurs graphiques et rappels.
- Échec si : le rappel harcèle après l'envoi, un relevé marqué envoyé n'apparaît pas sur le graphique, ou l'historique existant est modifié.

## Contraintes

- Hors ligne d'abord : marquer « envoyé » hors ligne passe par la file d'attente de synchronisation existante.
- Compatibilité : les anciens clients ignorent les nouveaux champs ; les anciennes données restent valides (champs absents = non envoyé).
- Migration serveur **additive** uniquement (colonnes facultatives). Ordre de déploiement : serveur, puis app.
- Aucun nouveau paquet. Français, nombres au format français, WCAG AA.
- Le « relevé du mois » est un relevé du compteur actif dont la date tombe dans la fenêtre du mois courant.

## Approches étudiées (choix de l'utilisateur : A)

- **A. Marquage synchronisé** (retenue) : nouveau champ facultatif `envoyeJiramaLe` sur le relevé, côté app et serveur. La précision des prévisions est **recalculée** à partir des relevés précédents, sans stockage supplémentaire.
- B. Marquage local : pas de changement serveur, mais perdu en changeant d'appareil. Écartée.
- C. Rappel par e-mail depuis le serveur : autre chantier (planification, désinscription). Hors périmètre.

## Conception

### Données
- Relevé : `envoyeJiramaLe?: string | null` (ISO UTC). Serveur : colonne `sent_to_jirama_at` DATETIME(3) NULL sur `releve`, exposée en lecture/écriture par l'API (migration additive). L'app l'envoie et le relit dans le mapping des relevés. Un relevé avec `fromAchat` n'est pas concerné.
- Paramètres synchronisés (mon choix : synchronisés, comme les autres réglages) : `jiramaUrl` (texte, https uniquement, facultatif), `jiramaJourDebut` (défaut 18), `jiramaJourFin` (défaut 22), entiers 1–28, début ≤ fin.

### Fenêtre et rappel
- Fonction pure `etatFenetreJirama(maintenant, debut, fin, releves)` → `avant` (jours restants avant ouverture) | `ouverte` (jours restants, relevé du mois présent ou non, envoyé ou non) | `passee`.
- Bannière sur le tableau de bord (postpayé uniquement) selon l'état :
  - fenêtre ouverte, pas de relevé dans la fenêtre → « Relevé JIRAMA à faire (jusqu'au 22) » avec **Prendre une photo / Saisir l'index** (ouvre le formulaire de relevé existant) ;
  - relevé présent, non envoyé → panneau « Index à envoyer : 24 311 kWh » avec **Copier**, **Ouvrir le site de la JIRAMA** (nouvel onglet, `rel="noopener noreferrer"`), **J'ai envoyé à la JIRAMA** ;
  - envoyé → confirmation discrète « Envoyé le 20/12 » jusqu'à la fin de la fenêtre ;
  - sinon rien.
- Notification du navigateur (si autorisée, au plus une par jour) pendant la fenêtre tant que non envoyé, via le réglage « Me rappeler » existant. Le rappel générique « jours depuis le dernier relevé » reste inchangé.
- Page Relevés (postpayé) : pastille « Envoyé à la JIRAMA le … » ou action **Marquer comme envoyé** sur chaque relevé ; possibilité de retirer le marquage.
- Paramètres > Alertes : adresse de la JIRAMA et jours de début/fin (avec valeurs par défaut visibles).

### Graphique « Évolution de l'index »
- Les relevés envoyés portent un marqueur distinct (point plein cerclé avec coche) ; légende « Envoyé à la JIRAMA » ; infobulle « Envoyé le … » ; colonne « JIRAMA » dans la vue Tableau.
- Les valeurs prévues à l'époque s'affichent en marqueurs creux sur les relevés pour lesquels une prévision était possible (voir ci-dessous), légende « Prévu à l'époque ».

### Fiabilité des prévisions
- Pour chaque relevé n (n ≥ 3 et assez d'historique) : on calcule, avec **les relevés jusqu'à n−1 seulement**, le taux journalier de prévision (fonction existante), puis `prévu = index(n−1) + taux × jours(n−1 → n)`. `écart = réel − prévu` ; `écart % = écart / consommation prévue`.
- Fonction pure `precisionPrevisions(relevés)` → liste `{date, prevu, reel, ecart, ecartPct}` et synthèse `{ecartMoyenPct, nombre}`.
- Affichage : enregistrement d'un relevé → message « Prévu 24 298 · Réel 24 311 (écart +13 kWh) » ; page Relevés → colonne « Prévu / écart » ; tableau de bord → ligne « Prévisions : écart moyen ±N % sur les K derniers relevés » quand K ≥ 3.
- Interprétation retenue : « la prédiction prévue au moment du relevé » = ce que l'app avait prévu, au relevé précédent, pour la date du relevé actuel. Le recalcul étant rétroactif, l'historique change si l'algorithme de prévision change.

## Précisions issues de la relecture (mes choix, marqués « choix »)

- **Compteur concerné** : « postpayé » et « compteur actif » viennent du type du compteur sélectionné (`useCompteurMode`). Les relevés étant propres à un compteur, le relevé du mois et l'envoi le sont aussi. *Choix* : l'adresse JIRAMA et les jours de la fenêtre sont **globaux** (un seul réglage pour le compte), pas par compteur.
- **Serveur** : les paramètres sont des colonnes typées, il faut donc une **seconde migration additive** (trois colonnes facultatives `jirama_url`, `jirama_jour_debut`, `jirama_jour_fin` sur la table des paramètres), dans le même déploiement que la colonne du relevé. Les clés inconnues sont ignorées par l'API : les anciens clients restent compatibles.
- **Conflits** (*choix*) : dernière écriture gagnée. Retirer le marquage envoie explicitement `null`, l'app envoie toujours le champ. Le marquage reste sur le relevé si on modifie sa date ; il disparaît avec le relevé supprimé.
- **Prévision** : le calcul existant ne dépend que des relevés fournis (pas de la date du jour), donc le recalcul sur un préfixe est fiable. Historique minimal du calcul existant : 2 jours d'écart. La précision n'est affichée qu'à partir du relevé qui dispose d'au moins deux relevés avant lui.
- **Écart %** (*choix*) : écart absolu divisé par la consommation prévue ; les intervalles de moins de 2 jours ou à consommation prévue ≤ 0 sont ignorés ; la synthèse est la moyenne des écarts absolus des relevés retenus.
- **Notifications** : elles ne partent que si l'app est ouverte (aucun service worker) et « au plus une par jour » est mémorisé par appareil. Aucun mécanisme en arrière-plan n'est ajouté.
- **Index à envoyer** (*confirmé par l'utilisateur*) : un **entier, sans décimale**. Le bouton Copier place les chiffres seuls, sans espace ni séparateur ; la décimale est **supprimée** (partie entière : 24 311,7 devient `24311`), jamais arrondie à l'entier supérieur. L'affichage du panneau montre aussi l'entier.
- **Relevé du mois** (*confirmé par l'utilisateur*) : seul un relevé daté **dans la fenêtre** (18 → 22 par défaut) compte. Un relevé pris avant le 18 ne retire pas le rappel : l'app propose d'en faire un nouveau. Plusieurs relevés dans la fenêtre : le **dernier** est celui proposé à l'envoi.

## Tests attendus
Fenêtre (limites 18 et 22, fin de mois, changement de mois) ; précision (cas exact, sur- et sous-estimation, historique insuffisant) ; mapping app ↔ API du nouveau champ ; test serveur du champ (écriture, lecture, absent = null) et non-régression des tests existants ; scénario hors ligne (marquage en file d'attente).

## Laissé au constructeur
Libellés exacts, apparence précise des marqueurs et de la bannière dans le monde visuel existant, seuils de seuil « écart acceptable » pour la synthèse (affichage neutre, pas de jugement), emplacement exact des réglages dans l'onglet Alertes.
