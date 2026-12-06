# Relevé mensuel JIRAMA, envoi suivi et fiabilité des prévisions — Plan de construction

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rappeler le relevé d'index à envoyer à la JIRAMA entre le 18 et le 22, préparer l'index à copier, marquer l'envoi (visible sur le graphique, synchronisé), et mesurer si les prévisions d'index étaient justes.

**Architecture:** Un champ facultatif `envoyeJiramaLe` sur le relevé et trois réglages JIRAMA dans les paramètres, ajoutés côté serveur (Symfony) puis côté app (React). Toute la logique (fenêtre, index à envoyer, précision) vit dans deux modules purs testés (`lib/jirama.ts`, `lib/precision.ts`) ; les composants ne font que les afficher.

**Tech Stack:** App : React 18, TypeScript, Vite, Recharts, Vitest. Serveur : Symfony 7.3, API Platform 4, Doctrine, MariaDB (tests PHPUnit sur SQLite dans Docker).

**Spec:** `docs/superpowers/specs/2026-12-06-releve-jirama-design.md` (dépôt app). Dépôts : app `/media/thr/FCCA9572CA9529C24/projets/elecTracker` (branche `master`), serveur `/media/thr/FCCA9572CA9529C24/projets/elecTrackerBE` (branche `main`).

## Global Constraints

- Compteurs **postpayés uniquement** ; aucun changement pour les prépayés (graphiques, rappels).
- Fenêtre d'envoi par défaut **18 → 22**, entiers 1–28, début ≤ fin, réglable ; seul un relevé **daté dans la fenêtre du mois courant** est « le relevé du mois » ; plusieurs : le **dernier**.
- Index à envoyer : **entier, décimale supprimée** (jamais arrondie), chiffres seuls (`24311,7` → `24311`).
- Adresse JIRAMA : **aucune valeur par défaut**, `https:` uniquement, ouverte avec `target="_blank" rel="noopener noreferrer"`.
- La photo n'est jamais conservée (inchangé).
- Aucun nouveau paquet. Français ; nombres au format français ; texte ≥ 12 px ; cibles tactiles ≥ 32 px ; WCAG AA.
- Migrations serveur **additives** (colonnes facultatives). Ordre de déploiement : **serveur, puis app**.
- Marquage « envoyé » : dernière écriture gagne ; retirer = `null` explicite ; l'app envoie toujours le champ.
- Compatibilité : relevé sans le champ = non envoyé ; anciens clients ignorent les nouveaux champs.
- Commits en français, **sans ligne d'attribution**, un par tâche ; ne pas pousser ni déployer sans demande explicite de l'utilisateur.

## Review Focus

1. Limites de la fenêtre : le 17 à 23 h 59, le 18, le 22 à 23 h 59, le 23 ; mois de 28 à 31 jours ; changement de mois pendant l'utilisation.
2. Marquage hors ligne : posé hors ligne, il part par la file de synchronisation et survit à la resynchronisation ; supprimé puis restauré (annuler), le relevé garde son marquage.
3. Précision avec peu ou mal d'historique : moins de trois relevés, deux relevés le même jour, consommation prévue nulle ou négative, taux indisponible → ni `NaN`, ni division par zéro, ni ligne affichée.
4. Données anciennes et saisies douteuses : relevé sans champ, `null` renvoyé par le serveur, adresse en `http:`/`javascript:`/vide, jours incohérents (fin < début, 0, 40).
5. Index à envoyer : valeurs entières exactes (`24311,0`), grands index, valeurs non finies ; décimale `.9` jamais arrondie vers le haut.

---

### Task 1: Serveur — champ `sentToJiramaAt` sur le relevé

**Files:**
- Modify: `elecTrackerBE/src/Entity/Releve.php` (propriété, accesseurs)
- Create: `elecTrackerBE/migrations/Version20261206000000.php`
- Test: `elecTrackerBE/tests/Api/ContractTest.php` (ou nouveau `tests/Api/ReleveJiramaTest.php`)

**Interfaces:**
- Produces: API `Releve` expose `envoyeJiramaLe` (ISO UTC avec millisecondes, ou `null`), lisible et inscriptible sur POST/PUT/GET.

- [ ] **Step 1: Écrire les tests (échouent)** dans `ReleveJiramaTest` : `testUnReleveSansLeChampRenvoieNull` (POST sans `envoyeJiramaLe` puis GET → `null`) ; `testOnPeutMarquerEtRetirerLEnvoi` (PUT avec `'2026-12-20T09:15:00.000Z'` puis GET → même valeur ; PUT avec `null` → `null`) ; `testUneDateIllisibleEstRefusee` (422) ; `testLeMarquageNEstPasVisibleChezUnAutreUtilisateur` (réutiliser `IsolationTest`).
- [ ] **Step 2: Lancer** `docker run --rm -v "$PWD":/app -w /app php:8.4-cli vendor/bin/phpunit tests/Api/ReleveJiramaTest.php` → FAIL.
- [ ] **Step 3: Implémenter** `Releve::$envoyeJiramaLe` : `?\DateTimeImmutable`, colonne `sent_to_jirama_at` type `utc_datetime_ms` nullable, `getEnvoyeJiramaLe()/setEnvoyeJiramaLe(?\DateTimeImmutable): static` ; migration `ALTER TABLE releve ADD sent_to_jirama_at DATETIME(3) NULL` (même style de garde MySQL que `Version20261201000000`), `down` supprime la colonne.
- [ ] **Step 4: Lancer toute la suite** (`vendor/bin/phpunit`) → PASS, aucune régression (100 tests existants).
- [ ] **Step 5: Vérifier la migration sur MariaDB** (conteneur `mariadb:11.4` jetable, `doctrine:migrations:migrate -n`, comme pour la migration du 1er décembre) → succès.
- [ ] **Step 6: Commit** `git add -A && git commit -m "Relevé : date d'envoi à la JIRAMA (champ facultatif)"`.

### Task 2: Serveur — réglages JIRAMA dans les paramètres

**Files:**
- Modify: `elecTrackerBE/src/Entity/Parametres.php`
- Create: `elecTrackerBE/migrations/Version20261206000001.php`
- Test: `elecTrackerBE/tests/Api/ContractTest.php` (`testParametresPutPuisGet` étendu) ou `ParametresJiramaTest.php`

**Interfaces:**
- Produces: `GET/PUT /parametres/1` exposent `jiramaUrl: string|null`, `jiramaJourDebut: int|null`, `jiramaJourFin: int|null`.

- [ ] **Step 1: Tests (échouent)** : `testLesReglagesJiramaSontNullParDefaut` ; `testJiramaPutPuisGet` (`https://exemple.mg/index`, 18, 22 relus à l'identique ; `null` les efface) ; `testUneAdresseHttpEstRefusee` (422 sur `http://…` et `javascript:alert(1)`) ; `testJoursHorsBornesOuInverses` (422 pour 0, 29, et début 22 / fin 18).
- [ ] **Step 2: Lancer** le fichier de tests → FAIL.
- [ ] **Step 3: Implémenter** trois propriétés (`jirama_url` VARCHAR(255) NULL, `jirama_jour_debut` SMALLINT NULL, `jirama_jour_fin` SMALLINT NULL), contraintes dans `validate()` : URL en `https:` et `filter_var(FILTER_VALIDATE_URL)`, jours 1–28, début ≤ fin quand les deux sont présents ; migration additive (même garde).
- [ ] **Step 4: Suite complète + migration MariaDB jetable** → PASS.
- [ ] **Step 5: Commit** `git commit -m "Paramètres : adresse et fenêtre d'envoi JIRAMA (facultatifs)"`.

### Task 3: App — types et synchronisation des nouveaux champs

**Files:**
- Modify: `src/types.ts` (`Releve`, `AppSettings`), `src/lib/sync/mapping.ts` (`releveBody`, `parametresBody`, `snapshotToCache`)
- Test: `src/lib/sync/__tests__/mapping.test.ts`

**Interfaces:**
- Produces: `Releve.envoyeJiramaLe?: string` (ISO UTC ; absent = non envoyé) ; `AppSettings.jiramaUrl?: string`, `jiramaJourDebut?: number`, `jiramaJourFin?: number`.

- [ ] **Step 1: Tests (échouent)** dans `mapping.test.ts` : `releveBody envoie toujours envoyeJiramaLe (null quand absent)` ; `un relevé marqué produit un upsert à la modification (diffData)` ; `retirer le marquage produit un upsert avec null` ; `snapshotToCache lit envoyeJiramaLe et ignore null` ; `parametresBody inclut jiramaUrl/jiramaJourDebut/jiramaJourFin (null si absents)` ; `snapshotToCache reconstitue les réglages JIRAMA et ignore une adresse non https` ; `un relevé supprimé puis restauré (restoreReleve) garde son envoyeJiramaLe` (Review Focus 2).
- [ ] **Step 2: Lancer** `npx vitest run src/lib/sync` → FAIL.
- [ ] **Step 3: Implémenter** : champs de type ; `releveBody` ajoute `envoyeJiramaLe: r.envoyeJiramaLe ?? null` ; `parametresBody` ajoute les trois clés (`?? null`) ; `snapshotToCache` n'ajoute `envoyeJiramaLe` que si chaîne non vide, et les réglages que s'ils sont valides (`https:`, entiers 1–28).
- [ ] **Step 4: Lancer toute la suite** `npx vitest run` → PASS (146 tests existants intacts).
- [ ] **Step 5: Commit** `git commit -m "Synchronisation : date d'envoi JIRAMA et réglages de la fenêtre"`.

### Task 4: Module pur `lib/jirama.ts`

**Files:**
- Create: `src/lib/jirama.ts`
- Test: `src/lib/__tests__/jirama.test.ts`

**Interfaces:**
- Produces (exports exacts) :
  - `JIRAMA_JOUR_DEBUT_DEFAUT = 18`, `JIRAMA_JOUR_FIN_DEFAUT = 22`
  - `interface FenetreJirama { debut: number; fin: number }`
  - `fenetreJirama(s: Pick<AppSettings, 'jiramaJourDebut' | 'jiramaJourFin'>): FenetreJirama` — valeurs par défaut si absentes ou incohérentes
  - `type EtatJirama = { phase: 'avant'; joursAvantOuverture: number } | { phase: 'ouverte'; joursRestants: number; releve: Releve | null; envoye: boolean } | { phase: 'passee' }`
  - `etatFenetreJirama(maintenant: Date, fenetre: FenetreJirama, releves: Releve[]): EtatJirama` — `joursRestants` = jours jusqu'au dernier jour de la fenêtre inclus ; `releve` = dernier relevé daté dans la fenêtre du mois de `maintenant` ; `envoye` = ce relevé porte `envoyeJiramaLe`
  - `indexAEnvoyer(index: number): string` — `String(Math.floor(index))` ; lève `RangeError` si non fini
  - `urlJiramaValide(url: string): boolean`
  - `appliquerEnvoiJirama(releves: Releve[], id: string, quand: string | null): Releve[]` — retire la clé quand `quand` est `null`

- [ ] **Step 1: Tests (échouent)** : `fenetre par défaut 18-22` ; `fenetre incohérente retombe sur les défauts` (fin<début, 0, 40) ; `le 17 à 23h59 : avant (1 jour)` ; `le 18 : ouverte, 5 jours` ; `le 22 à 23h59 : ouverte, 1 jour` ; `le 23 : passée` ; `février 28 jours` ; `un relevé du 15 ne compte pas` ; `plusieurs relevés dans la fenêtre : le dernier est retenu` ; `envoye vrai seulement si le relevé retenu est marqué` ; `un relevé d'un autre mois est ignoré` ; `indexAEnvoyer(24311.7) === '24311'`, `(24311.9) === '24311'`, `(24311) === '24311'`, `(NaN)` lève ; `urlJiramaValide` accepte `https://…`, refuse `http://`, `javascript:alert(1)`, vide, texte libre ; `appliquerEnvoiJirama pose puis retire sans toucher aux autres relevés`.
- [ ] **Step 2: Lancer** `npx vitest run src/lib/__tests__/jirama.test.ts` → FAIL.
- [ ] **Step 3: Implémenter** le module selon les signatures ; dates lues comme le reste de l'app (`YYYY-MM-DD` = midi local), jour du mois en heure locale.
- [ ] **Step 4: Lancer** le fichier puis `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Fenêtre d'envoi JIRAMA : état, index à envoyer, adresse"`.

### Task 5: Module pur `lib/precision.ts`

**Files:**
- Create: `src/lib/precision.ts`
- Test: `src/lib/__tests__/precision.test.ts`

**Interfaces:**
- Consumes: `getRelevesTries`, `getTauxJournalierPrediction(releves, 'postpaye')` de `lib/calculs.ts`.
- Produces :
  - `interface PrecisionReleve { releveId: string; date: string; prevu: number; reel: number; ecart: number; ecartPct: number }` (`ecart = reel − prevu` en kWh ; `ecartPct` signé = `ecart / (prevu − index précédent) × 100`)
  - `precisionPrevisions(releves: Releve[]): PrecisionReleve[]` — pour chaque relevé n, taux calculé avec les relevés jusqu'à n−1 seulement ; `prevu = index(n−1) + taux × jours(n−1 → n)` ; ignore n si moins de deux relevés avant, intervalle < 2 jours, taux absent, consommation prévue ≤ 0
  - `syntheseEcart(p: PrecisionReleve[], derniers?: number): { ecartMoyenPct: number; nombre: number } | null` — moyenne des écarts **absolus** sur les `derniers` (défaut 6) ; `null` si moins de 3

- [ ] **Step 1: Tests (échouent)** : `relevés réguliers : prévu = réel, écart 0` ; `consommation qui augmente : écart positif` ; `consommation qui baisse : écart négatif` ; `moins de trois relevés : liste vide` ; `deux relevés le même jour : ignoré` ; `taux null : ignoré` ; `consommation prévue nulle : pas de NaN` ; `la prévision d'un relevé n'utilise jamais ce relevé ni les suivants` (ajouter un relevé n'altère pas les lignes précédentes) ; `syntheseEcart : moyenne des valeurs absolues, null sous 3 lignes`.
- [ ] **Step 2: Lancer** → FAIL.
- [ ] **Step 3: Implémenter** selon les signatures.
- [ ] **Step 4: Lancer** `npx vitest run` → PASS.
- [ ] **Step 5: Commit** `git commit -m "Fiabilité des prévisions d'index : écart entre prévu et réel"`.

### Task 6: Marquage dans le hook de données et sur la page Relevés

**Files:**
- Modify: `src/hooks/useAppData.ts` (nouvelle action), `src/context/AppContext.tsx` (exposition), `src/pages/Historique.tsx`
- Test: `src/lib/__tests__/jirama.test.ts` (logique déjà couverte) + test de rendu non nécessaire

**Interfaces:**
- Consumes: `appliquerEnvoiJirama` (Task 4), `precisionPrevisions` (Task 5).
- Produces: `useApp().marquerEnvoiJirama(id: string, quand: string | null): void`.

- [ ] **Step 1: Ajouter l'action** `marquerEnvoiJirama` dans `useAppData` (applique `appliquerEnvoiJirama` sur `data.releves`) et l'exposer dans le contexte.
- [ ] **Step 2: Page Relevés, compteurs postpayés uniquement** : par ligne, pastille « Envoyé à la JIRAMA le JJ/MM/AAAA » (avec bouton « Retirer ») ou bouton « Marquer comme envoyé » (date = maintenant) ; colonne « Prévu / écart » (`prevu` et `ecart` signé en kWh, tiret quand absent), d'après `precisionPrevisions`.
- [ ] **Step 3: Vérifier** `npx tsc -b && npx vitest run` → PASS ; contrôler visuellement la page avec des données d'essai postpayées (relevés dont certains marqués).
- [ ] **Step 4: Commit** `git commit -m "Relevés : marquage envoyé à la JIRAMA et écart de prévision"`.

### Task 7: Réglages (Paramètres > Alertes)

**Files:**
- Modify: `src/hooks/useSettingsPage.ts`, `src/components/settings/SettingsPageContent.tsx`, `src/components/settings/Settings.css`
- Test: `src/lib/__tests__/jirama.test.ts` (validation déjà couverte)

**Interfaces:**
- Consumes: `urlJiramaValide`, `fenetreJirama`, `JIRAMA_JOUR_*_DEFAUT` (Task 4) ; `updateSettings` (contexte réglages).
- Produces: dans le hook, `jiramaUrl: string`, `jiramaJourDebut: string`, `jiramaJourFin: string`, `handleJiramaUrlChange(v: string)`, `handleJiramaJoursChange(debut: string, fin: string)`, `jiramaErreur: string | null`.

- [ ] **Step 1: Carte « Relevé JIRAMA »** (visible quand le compteur actif est postpayé) : champ adresse (aide : « Page où vous saisissez votre index »), deux champs jours (défauts affichés 18 et 22), message d'erreur clair (adresse non `https:`, jours hors 1–28 ou fin avant début). Un réglage invalide n'est pas enregistré.
- [ ] **Step 2: Vérifier** `npx tsc -b && npx vitest run` ; contrôle visuel mobile + ordinateur.
- [ ] **Step 3: Commit** `git commit -m "Paramètres : adresse JIRAMA et fenêtre d'envoi"`.

### Task 8: Bannière de rappel et notification

**Files:**
- Create: `src/components/JiramaReminder.tsx`, `src/components/JiramaReminder.css`
- Modify: `src/pages/Dashboard.tsx` (insertion en tête, postpayé), `src/lib/reminders.ts`, `src/components/ReminderChecker.tsx`
- Test: `src/lib/__tests__/reminders.test.ts` (nouveau)

**Interfaces:**
- Consumes: `etatFenetreJirama`, `indexAEnvoyer`, `urlJiramaValide` (Task 4), `useApp().marquerEnvoiJirama` (Task 6), `useLayout().openReleve`.
- Produces: `tryShowReminderJirama(etat: EtatJirama, now?: Date): boolean` dans `reminders.ts` ; composant `<JiramaReminder />` sans propriété.

- [ ] **Step 1: Tests (échouent)** `reminders.test.ts` : `tryShowReminderJirama ne notifie qu'en fenêtre ouverte, non envoyée, rappel activé et permission accordée` ; `au plus une fois par jour` (clé `electracker_reminder_last_notified_jirama`) ; `rien quand envoyé ni hors fenêtre` (mocker `Notification` et `localStorage`).
- [ ] **Step 2: Lancer** → FAIL.
- [ ] **Step 3: Implémenter** `tryShowReminderJirama` (titre « ElecTracker : relevé JIRAMA », corps « Index à communiquer avant le {fin}. ») et son appel dans `ReminderChecker` pour les compteurs postpayés, en plus du rappel existant.
- [ ] **Step 4: Composant** `JiramaReminder` selon les états de la spec : fenêtre ouverte sans relevé → « Relevé JIRAMA à faire (jusqu'au {fin}) » + bouton « Prendre le relevé » (ouvre le formulaire de relevé existant, où la photo est proposée) ; relevé non envoyé → panneau « Index à envoyer : {entier} » avec « Copier » (retour « Copié »), « Ouvrir le site de la JIRAMA » (désactivé avec invitation « Renseigner l'adresse » vers Paramètres > Alertes si l'adresse est vide ou invalide) et « J'ai envoyé à la JIRAMA » ; envoyé → « Envoyé le JJ/MM » discret ; sinon ne rend rien.
- [ ] **Step 5: Vérifier** `npx tsc -b && npx vitest run` ; contrôle visuel des quatre états.
- [ ] **Step 6: Commit** `git commit -m "Rappel du relevé JIRAMA : bannière, copie de l'index, notification"`.

### Task 9: Marqueurs sur le graphique « Évolution de l'index »

**Files:**
- Modify: `src/components/SoldeChart.tsx`, `src/lib/calculs.ts` (`getDonneesGraphiqueSolde` : conserver `envoyeJiramaLe`), `src/lib/chartDomain.ts` (inclure les valeurs prévues)
- Test: `src/lib/__tests__/calculs.test.ts`, `src/lib/__tests__/chartDomain.test.ts`

**Interfaces:**
- Consumes: `precisionPrevisions` (Task 5).
- Produces: points du graphique avec `envoye?: number` (valeur de l'index quand envoyé) et `prevu?: number`.

- [ ] **Step 1: Tests (échouent)** : `getDonneesGraphiqueSolde renvoie envoyeJiramaLe quand présent` ; `domaineAutour inclut les valeurs prévues`.
- [ ] **Step 2: Lancer** → FAIL.
- [ ] **Step 3: Implémenter** : séries `envoye` (point plein cerclé avec coche) et `prevu` (losange creux), sans ligne, légendes « Envoyé à la JIRAMA » et « Prévu à l'époque », infobulle « Envoyé le … » et « Prévu … · écart … », colonne « JIRAMA » et « Prévu » dans la vue Tableau ; **seulement pour les compteurs postpayés**, le graphique prépayé reste identique.
- [ ] **Step 4: Vérifier** `npx tsc -b && npx vitest run` ; contrôle visuel dans le navigateur avec des données d'essai (plusieurs relevés dont certains envoyés).
- [ ] **Step 5: Commit** `git commit -m "Graphique d'index : relevés envoyés et valeurs prévues à l'époque"`.

### Task 10: Écart de prévision à l'enregistrement et sur le tableau de bord

**Files:**
- Modify: `src/components/ReleveForm.tsx`, `src/pages/Dashboard.tsx` (ou `src/components/DashboardAnalytics.tsx`)
- Test: logique couverte par Task 5

**Interfaces:**
- Consumes: `precisionPrevisions`, `syntheseEcart` (Task 5), `useToast`.

- [ ] **Step 1: À l'enregistrement d'un relevé postpayé**, si une prévision existe pour ce relevé : message « Prévu {prevu} · Réel {réel} (écart {±N} kWh) » dans la notification de confirmation existante.
- [ ] **Step 2: Tableau de bord postpayé** : ligne « Prévisions : écart moyen ±{N} % sur les {K} derniers relevés » quand `syntheseEcart` n'est pas `null`, sans jugement de valeur.
- [ ] **Step 3: Vérifier** `npx tsc -b && npx vitest run` ; contrôle visuel.
- [ ] **Step 4: Commit** `git commit -m "Prévisions d'index : écart à l'enregistrement et écart moyen"`.

### Task 11: Intégration, non-régression et mise en ligne

**Files:**
- Aucun nouveau fichier de production ; documents : `docs/superpowers/specs/…` et ce plan à commiter.

- [ ] **Step 1: Tout lancer** : app `npx tsc -b && npx vitest run && npm run build` ; serveur `vendor/bin/phpunit` dans Docker → tous PASS.
- [ ] **Step 2: Scénario complet dans le navigateur connecté, avec des données d'essai locales (jamais la production)** (compteur postpayé, date simulée dans la fenêtre) : bannière « à faire » → saisir un relevé par le formulaire → panneau « Index à envoyer » → Copier → marquer envoyé → marqueur sur le graphique → écart visible dans Relevés ; puis un compteur **prépayé** : rien ne change.
- [ ] **Step 3: Demander l'accord de l'utilisateur** avant de commiter les documents, de pousser et de déployer.
- [ ] **Step 4: Déploiement (sur demande)** : sauvegarde de la base (`mariadb-dump` comme pour la migration du 1er décembre, relever les empreintes `CHECKSUM TABLE`), déployer le **serveur d'abord** (`rsync` des fichiers, `docker compose build api`, migrations, redémarrage, santé), vérifier les empreintes, puis l'**app** (`dist/` + `docker compose up -d --build web`) ; contrôler en ligne avec le navigateur connecté.
