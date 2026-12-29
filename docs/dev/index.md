# Acls

## Scopes et routes natives (26/11/2026)

Back et BO uniquement. Les interfaces d’administration sont exclusivement dans le BO.

Les anciennes pages de sondage `Page acls` dans App et Front ont été retirées. Tooling retire automatiquement leurs relais et sources générés à la prochaine synchronisation, si leurs empreintes sont intactes. Les endpoints PHP de ping et les contrôles métier restent inchangés.

## Expérimentation migrations Schema (10/11/2026)

La source `Migration/001_acls.php` définit désormais la structure de table avec l'API `Doctrine\\DBAL\\Schema\\Schema` (colonnes, clé primaire, index unique), sans SQL PostgreSQL pour le DDL. Il s'agit d'une **expérience contrôlée**, pas encore du contrat de production.

**Limitation connue avant CT :** le compilateur actuel de `symsvel-tooling` extrait les corps `up()/down()` et les insère dans une migration Doctrine. Il ne génère pas de SQL à partir des mutations de `Schema`. En particulier, les changements de structure risquent de ne pas être exécutés sur la base. Aucun résultat PostgreSQL/MySQL n'est encore validé.

Les opérations de création/suppression de table sont uniquement déclaratives ; elles ne produisent pas encore de SQL via le compilateur actuel.

À vérifier sur un **XT réinitialisé**, sans aucune réparation locale : compilation, exécution, tables réellement présentes, index, rôles système, état du Setup et diagnostic/rollback en cas d'échec. Toute correction devra se faire dans le framework et être documentée avec tests et CI.

## Cohérence ORM et migrations Doctrine (novembre 2026)

Les métadonnées ORM déclarent explicitement `uniq_symsvel_acl_rule` sur `(resource, action, role_code)` et `allowed DEFAULT false`, conformément à la migration Schema initiale immuable. Cette cohérence évite que `make:migration` propose de supprimer les contraintes ou valeurs par défaut des modules natifs dans les projets utilisateurs. Ne pas réécrire la migration initiale déjà publiée. Validation attendue : CI, puis `make:migration` sur une installation XT avec les modules migrés, en vérifiant l'absence de SQL parasite sur leurs tables.

### Visibilité des tests ignorés

La CI affiche les raisons des tests PHPUnit ignorés avec `--display-skipped` (directement ou via le script Composer QA). Un test ignoré ne devient pas bloquant pour autant : les motifs sont examinés pour distinguer prérequis absents et couverture manquante.

## Contrôle d'accès opérationnel par rôle (16/11/2026)

`AclAuthorizer::allows(roleCode, resource, action, technical = false)` lit les autorisations explicitement déclarées dans `symsvel_acl_rules`, sur la connexion DBAL du projet. **Absence de règle = refus**. La clé existante `(resource, action, role_code)` et les migrations initiales restent inchangées ; aucune permission n'est accordée automatiquement.

Conformément aux décisions XCore/SymSvel : `ROLE_DEV` contourne tous les ACL ; `ROLE_SUPER_ADMIN` a accès aux opérations **fonctionnelles** mais pas automatiquement aux opérations marquées `technical = true` ; les autres rôles dépendent uniquement de leurs autorisations explicites. Le type d'opération est fourni par le module appelant, sans introduire de flag persistant ni redéfinir l'architecture existante. L'auteur de la requête doit d'abord être authentifié : **ce service ne réalise pas l'authentification**.

Contrôles unitaires SQLite : privilèges natifs, exceptions techniques, refus par défaut, règles autorisées et refus explicites. CI et crash-tests du projet assemblé à confirmer.

## Contrat de contrôle d'accès BO pour les modules (16/11/2026)

Le contrat \`Access\BoAccessGate\` reçoit la requête, la ressource et l'action d'un endpoint BO, puis rend une \`BoAccessDecision\` : 200 avec l'identifiant/rôle de l'acteur authentifié, 401 si la session BO est invalide, 403 si l'ACL refuse. Les comptes, tokens et vérifications de session restent la responsabilité d'Admins/Auth. Le contrat ne dépend donc d'aucun module d'identité, évitant tout cycle Composer entre Settings, Auth, Admins et Users.

L'implémentation concrète est enregistrée par le module Admins obligatoire et utilise les mécanismes existants \`AuthenticatedTokenResolver\`, \`AdminRepository\` et \`AclAuthorizer\`. Aucun bypass : un module consommateur doit systématiquement appeler \`check()\` avant lecture ou mutation et retourner une réponse sans cache. Il n'y a pas de rôle implicite supplémentaire. Tests du contrat et des contrôles réalisés côté propriétaire Admins, CI et CT à valider.



## Catalogue des permissions et gestion BO (16/11/2026)

`PermissionProviderInterface` permet à **chaque module** de déclarer ses
opérations réelles (`resource`, `action`, libellé, caractère technique).
`PermissionCatalog` agrège les providers tagués
`symsvel.acls.permission_provider`, refuse les doublons et ne scanne pas
les routes. Le code d'affichage d'un droit est `resource.action` ;
l'autorisation runtime reste basée sur `AclAuthorizer` et sur la table
immuable `symsvel_acl_rules`. Les codes et les libellés par défaut
appartiennent aux providers ; les administrateurs autorisés peuvent
personnaliser les libellés affichés grâce à une surcharge distincte,
sans modifier la définition technique du module.

Routes BO, toutes protégées par `BoAccessGate` :

- `GET /apibo/acls` : catalogue déclaré, exige `acls:list`.
- `GET /apibo/acls/roles/{ROLE_CODE}` : sélections explicites et droits
  natifs hérités, exige `acls:list`.
- `PUT /apibo/acls/roles/{ROLE_CODE}` avec `{ "permissions": ["admins.list", …] }` :
  remplace atomiquement les permissions explicites du rôle, exige
  `acls:manage` **technique**. `ROLE_DEV`, `ROLE_SUPER_ADMIN` et
  `ROLE_USER` ne peuvent pas être réécrits via cette route.

Une permission non déclarée est rejetée. Une permission absente n'est
jamais accordée. Le développeur conserve tous les droits et le super-admin
ses droits fonctionnels, mais ne contourne pas la protection technique
des mutations ACL. On ne réécrit aucune migration déjà distribuée.
Validation prévue par PHPUnit/CI, assemblage BO puis CT XT.


### Métadonnées de l'écran ACLs (16/11/2026)

La réponse du catalogue comprend `can_manage`, calculé en backend avec
`acls:manage` **technique**. L'interface le présente comme indication UX
mais les requêtes PUT sont revérifiées indépendamment. Les actions
`assign:ROLE_*` acceptent les majuscules propres aux codes de rôle ;
une définition malformée reste rejetée à la construction du catalogue.


### Préservation des droits d'un module absent et anti-escalade (16/11/2026)

Un remplacement ne modifie que les permissions déclarées dans le catalogue
actuellement disponible. Les règles d'un module désinstallé/temporairement
absent restent en base, sans perte silencieuse. Le rôle de l'acteur ne peut
pas être réécrit par lui-même via l'API ACLs (sauf développeur), même si
`acls:manage` lui a été explicitement accordé. L'API valide ces règles
avant toute modification des droits. Aucun nouveau schéma SQL.


### QA BO assemblée (16/11/2026)

La CI possède un job indépendant `bo-integration`, qui importe les
routes Svelte et les fichiers du module dans le BO hôte `dev` selon
la structure de synchronisation Tooling. Les validations TypeScript,
Svelte, Prettier, ESLint, build statique et Vitest s'exécutent sur
l'assemblage, pas uniquement sur un fichier isolé. Le crash-test XT
reste nécessaire pour les API, les ACL et la navigation réelle.


### Libellés ACL personnalisables (16/11/2026)

Le comportement XCore de modification du seul libellé est repris sans
transformer les codes techniques déclarés par les modules en données
mutables. La migration **additive Schema** `Version20261116000201` crée
`symsvel_acl_labels(resource, action, label)`, clé primaire composite.
Le catalogue renvoie `label` (éventuelle surcharge) et
`default_label` (déclaration du module).

`PATCH /apibo/acls/labels/{resource}/{action}` avec
`{ "label": "Libellé local" }` exige `acls:manage` technique. Une valeur
`null` rétablit le libellé par défaut. Une permission inconnue est refusée ;
il n'existe aucun moyen de renommer son code. Les migrations initiales
restent immuables ; le compilateur de migrations du Tooling doit intégrer
cette nouvelle migration sur les projets existants.


### Tests et interface de personnalisation des libellés (16/11/2026)

La matrice ACLs possède une action `Modifier le libellé` qui ouvre la
modale native du BO. Le code reste en lecture seule ; l'API PATCH stocke
la surcharge et la liste se met à jour sans perdre la sélection de droits
en cours. `Libellé par défaut` supprime la surcharge. Les tests SQLite
vérifient l'aller-retour de la surcharge et le refus d'une permission
inconnue ; les modifications de droits restent soumises à la protection
technique indépendante.


Correctif de syntaxe du test de surcharge : référence de classe
`\\DomainException` corrigée vers le type PHP global attendu.


### Ownership de la table des libellés (16/11/2026)

Le manifeste `module.json` déclare maintenant aussi
`symsvel_acl_labels` comme table appartenant à ACLs, pour que les
inventaires/sauvegardes et la désinstallation du module tiennent compte
de la migration additive. L'entité `AclLabelOverride` déclare les métadonnées
ORM équivalentes à la table Schema (clé composite `resource/action`, sans
identifiant inventé) afin de limiter les diffs `make:migration` parasites.
Les mutations métier continuent à passer par le manager DBAL du module.


### Validation des payloads JSON (16/11/2026)

L'API rejette les permissions non textuelles (objets/tableaux JSON), les
doublons et les codes non déclarés **avant** d'effectuer la moindre écriture.
Le gestionnaire n'applique pas `array_unique` à des entrées hétérogènes :
il retourne une erreur de validation plutôt qu'une exception PHP inattendue.
Test d'intégration de payload non scalaire ajouté.


### Correctif de test des métadonnées ORM (16/11/2026)

La lecture des attributs de `AclLabelOverride` dans PHPUnit passe désormais
par un vrai `EntityManager` SQLite en mémoire, afin d'initialiser correctement
la réflexion de `ClassMetadata` sous Doctrine ORM 3. Aucun accès à XT.

## Fallback français des libellés d'interface (17/11/2026)

Les libellés intégrés de l'interface sont sélectionnés à partir de la langue d'interface (code ISO du navigateur ou du compte). Lorsque la locale n'a pas de dictionnaire intégré, les libellés français sont utilisés ; l'anglais reste disponible explicitement pour `en`. Le fallback ne modifie ni la langue ISO du site ni celle du compte et n'impose pas l'existence de traductions avant l'installation. Le repli doit être réalisé à la clé lors de l'introduction des dictionnaires dynamiques ; l'éditeur BO des traductions et le chargement fichier/BDD ne sont pas fournis par cette seule correction.

Vérifications : tests de sélection FR/EN/autres locales et tests de build/CI. La validation finale nécessite les crash-tests locaux sur le parcours Setup, BO et App.


## Dictionnaires BO (18/11/2026)

Le module ACLs fournit `bo/src/lib/translations/fr.ts` et `en.ts`. Tooling les copie sous `bo/src/lib/translations/acls/<lang>.ts` et enregistre les clés `bo.acls.<clé>` dans Languages après les migrations. Les surcharges de l'administrateur ont priorité. Validation CI et CT XT nécessaire.

## Branding et sécurité

Les écrans du module lisent le nom public via `getProjectBrand()` du BO et affichent `$brandName`. Le layout effectue la requête ; le module ne crée ni état ni requête indépendante. L'intégration est vérifiée par la QA ; le CT doit vérifier les titres avec un nom de projet personnalisé. La QA PHP exécute également `composer audit --locked` après installation, sans exclusion d'avis.

## English interface fallback (2026-11-29)

Native French and English copy follows the requested normalized language, with English for unsupported locales. Module-owned dictionary keys and generated project overrides keep their existing priority. No account preference, API error code, permission or database value changes. Local CT is required.
The unsupported-locale regression assertions now expect English rather than the historical French fallback.

## Design System BO (2026-12-29)

FR : L'écran ACLs réutilise le panneau, l'en-tête, les groupes d'actions et les espacements natifs ; le champ de libellé adopte les jetons de saisie. La CI d'assemblage utilise désormais le BO dev, comme indiqué par son nom de job. Aucun changement d'API, d'autorisations ni de libellés. Utiliser le BO natif mis à jour avant la synchronisation du module (`symsvel update bo`, puis `symsvel update`). CT visuel clair/sombre et responsive requis.

EN: The ACL screen reuses native panels, headings, action groups and spacing; its label input adopts form tokens. Assembly CI now uses BO dev as indicated by its job name. No API, permission or UI text changes. Update the native BO before synchronizing the module (`symsvel update bo`, then `symsvel update`). Light/dark and responsive visual crash tests are required.

## Design System BO — formulaires / forms (29/12/2026)

FR : L’édition du libellé ACL adopte `bo-form`, `bo-label` et `bo-control`. Les contrôles d’accès ne changent pas. Les styles génériques sont fournis par le BO `dev`. API, validation métier et traductions FR/EN inchangées.

EN: ACL label editing adopts `bo-form`, `bo-label` and `bo-control`. Access controls are unchanged. The generic styles are supplied by the BO `dev` host. APIs, business validation and FR/EN dictionaries are unchanged.

## Design System BO — hiérarchie des pages / page hierarchy (29/12/2026)

FR : Les pages BO utilisent `bo-page`, `bo-page-heading`, `bo-page-title` et `bo-page-description` du BO natif. Les contrôles et la disposition métier restent inchangés. Mettre à jour le BO `dev` avant la synchronisation du module. Aucun changement de chaînes FR/EN, d’API ou d’ACL. CT visuel clair/sombre et responsive requis.

EN: BO pages use native BO `bo-page`, `bo-page-heading`, `bo-page-title` and `bo-page-description`. Business controls and layout are unchanged. Update the BO `dev` host before synchronizing the module. No FR/EN copy, API or ACL changes. Light/dark and responsive visual crash tests are required.
