# The Living Library

Bibliothèque personnelle, journal de lecture et carnet, synchronisés entre iPhone et ordinateur. Application Web installable (PWA), sans aucun service payant.

- **Interface** : React, TypeScript, Vite, CSS. Aucune 3D.
- **Compte et données** : Firebase Authentication et Cloud Firestore, forfait gratuit Spark, sans carte bancaire.
- **Sur l'appareil** : IndexedDB et service worker. Tout reste utilisable sans réseau.
- **Hébergement** : GitHub Pages.

Le dépôt contient aussi **The Living Cinema** (dossier `cinema/`), son jumeau pour les films et les séries, publié dans le sous-dossier `/cinema/` du site. Voir la partie 6.

Et **The Living Records** (dossier `music/`), pour les albums et les vinyles, publié dans `/music/`. Voir la partie 7.

## 1. Mettre en service

> **Fait le 24 décembre 2026** : les étapes 1 à 9 sont réalisées sur le projet Firebase `the-living-library-e2b27` (forfait Spark, base en `europe-west1`). Il reste les étapes 10 à 12. Les autres servent à refaire l'installation.

Ces étapes demandent votre compte Google : elles ne peuvent pas être faites à votre place. **Aucune ne demande de carte bancaire.** Si un écran propose « Upgrade », « Blaze » ou un compte de facturation, refusez : l'application n'en a pas besoin.

### Dans la console Firebase

1. Ouvrez <https://console.firebase.google.com>, puis **Créer un projet**. Choisissez un nouveau projet, distinct de vos autres applications. Google Analytics est inutile : désactivez-le. Le projet naît sur le forfait **Spark**.
2. **Authentication** > **Commencer** > onglet **Mode de connexion** > **Adresse e-mail/Mot de passe** > activer la première option seulement > Enregistrer.
3. **Firestore Database** > **Créer une base de données** : édition **Standard**, identifiant **(default)**, emplacement européen (par exemple `europe-west1` ou `eur3`), **mode production**. L'emplacement est définitif. Une seule base par projet est gratuite, n'en créez pas d'autre.
4. **Firestore Database** > onglet **Règles** : remplacez tout par le contenu de [`firestore.rules`](firestore.rules), puis **Publier**.
5. **Paramètres du projet** (roue dentée) > **Vos applications** > icône Web `</>` > donnez un nom, laissez « Firebase Hosting » décoché. Copiez le bloc `firebaseConfig` affiché.
6. **Authentication** > **Paramètres** > **Domaines autorisés** > ajoutez `tiephenc.github.io`.

### Sur GitHub

7. Dépôt > **Settings** > **Secrets and variables** > **Actions** > onglet **Variables** > **New repository variable**. Nom : `VITE_FIREBASE_CONFIG`. Valeur : le bloc copié à l'étape 5, tel quel. Ces valeurs sont publiques par nature : ce sont les règles Firestore qui protègent les données.
8. Vérifiez que **Settings > Pages > Source** vaut **GitHub Actions**.
9. Fusionnez la pull request. Le flux « Publier sur GitHub Pages » teste, construit et publie. Tant que la variable de l'étape 7 manque, il s'arrête sans toucher au site en ligne.

### Après la publication

10. Ouvrez <https://tiephenc.github.io/living-library/>, créez votre compte.
11. **Fermez la porte derrière vous.** Dans la console, **Authentication** > **Utilisateurs**, copiez votre UID. Dans les règles Firestore, remplacez `return true;` de la fonction `invited()` par `return request.auth.uid in ['VOTRE_UID'];` et publiez. Sans cela, un inconnu pourrait créer un compte : il ne verrait jamais vos données, mais consommerait votre quota gratuit.
12. Si vous aviez des livres dans la première version, ouvrez **Réglages** sur l'appareil qui les contient : « Les reprendre ici » les importe. L'ancienne base n'est pas effacée.

Avec la CLI, l'étape 4 devient : `npx firebase login`, puis `npx firebase deploy --only firestore` (le projet est indiqué dans `.firebaserc`). Cette commande publie aussi les exemptions d'index de `firestore.indexes.json`, qui économisent un peu d'espace. Elles sont facultatives.

## 2. Vérifier sur un vrai iPhone

Les tests automatiques utilisent Chromium, y compris en format téléphone. Le comportement propre à Safari reste à vérifier à la main, en une dizaine de minutes :

1. Dans Safari, ouvrez l'adresse, puis **Partager** > **Sur l'écran d'accueil**. Lancez l'application depuis l'icône et connectez-vous. L'application installée a son propre stockage : c'est elle qu'il faut utiliser ensuite.
2. Rien ne doit passer sous l'encoche ni sous la barre du bas, et aucun champ ne doit déclencher de zoom.
3. **Ajouter** > **Scanner** : autorisez la caméra, visez le code-barres d'un livre. Essayez aussi « Photographier le code-barres ».
4. Ordinateur ouvert à côté, ajoutez le livre : il doit apparaître à l'écran sans rechargement.
5. Sur l'ordinateur, donnez une note : elle doit apparaître sur le téléphone.
6. **Modifier la fiche** > **Importer une couverture** avec une photo prise en portrait : elle doit être droite, puis arriver sur l'ordinateur.
7. Mode avion : ajoutez un livre et une citation. L'indicateur passe à « Modifications en attente ». Fermez l'application, rouvrez-la : tout est là.
8. Quittez le mode avion, application ouverte : « Synchronisé » revient et l'ordinateur reçoit les ajouts.
9. Mode avion sur les deux appareils, modifiez la même note de lecture des deux côtés, reconnectez. **Réglages** présente les deux versions.
10. **Statistiques** > bilan de l'année > **Exporter en image** : la feuille de partage d'iOS doit s'ouvrir.

iOS suspend une application fermée. Une modification faite sans réseau part donc à la prochaine ouverture, pas en arrière-plan.

## 3. Comment la synchronisation fonctionne

```
geste ──> IndexedDB (affichage immédiat) ──> file d'attente ──> transaction Firestore ──> onSnapshot ──> autres appareils
```

- **Écrire.** Chaque modification est enregistrée sur l'appareil avec une entrée de file (`outbox`), dans une même transaction locale. L'entrée n'est retirée qu'après confirmation du serveur.
- **Envoyer.** À l'écriture, au retour du réseau, à l'ouverture, au retour au premier plan, puis avec une attente croissante en cas d'échec. Chaque entrée a un identifiant : un envoi répété ne s'applique qu'une fois.
- **Fusionner.** Chaque document porte une version `rev`. L'envoi compare la valeur de départ, la mienne et celle du serveur, champ par champ. Des champs différents fusionnent.
- **Signaler.** Le même champ modifié des deux côtés crée un document `conflicts` avec les deux valeurs. La version du serveur reste affichée jusqu'à votre choix dans Réglages. Supprimer d'un côté et modifier de l'autre est aussi un conflit.
- **Recevoir.** Un écouteur par collection, limité à ce qui a changé depuis la dernière visite. La première ouverture lit tout, par pages de 500.
- **Supprimer.** Un document supprimé devient une marque vide, pour que les autres appareils l'apprennent.

Le cache persistant de Firestore est activé, avec repli en mémoire si le navigateur le refuse. La file d'attente de l'application est la seule source des envois.

### Modèle de données

Tout se trouve sous `users/{uid}/` : `books`, `readingSessions`, `reviews`, `notes`, `quotes`, `lists`, `collections`, `preferences/main`, `conflicts`, `coverAssets` (images, 400 Ko au plus) et `coverThumbs` (vignettes, 48 Ko au plus). Les types sont dans [`src/domain/types.ts`](src/domain/types.ts).

### Couvertures

Firebase Storage n'est pas utilisé. Une image importée est redressée, recadrée, réduite et compressée dans le navigateur, puis stockée en `Bytes` dans son propre document. L'ancienne image n'est supprimée qu'après l'enregistrement de la nouvelle. À l'ajout d'un livre, la couverture d'Open Library ou d'Inventaire est copiée dans la bibliothèque. Google ne permet pas cette copie : seules l'adresse de l'image et sa source sont gardées.

## 4. Limites du forfait gratuit

| Quota Spark | Limite | Usage de l'application |
|---|---|---|
| Stockage | 1 Gio | environ 3 000 couvertures personnelles de 300 Ko ; les textes pèsent peu. Jauge dans Réglages. |
| Lectures | 50 000 par jour | une par fiche modifiée depuis la dernière visite. Un nouvel appareil lit tout une fois : environ 3 000 pour 1 000 livres. |
| Écritures | 20 000 par jour | une par modification. Importer 1 000 livres : environ 2 000. |
| Suppressions | 20 000 par jour | deux par couverture remplacée. |
| Transfert sortant | 10 Gio par mois | une couverture est téléchargée une fois par appareil. |

Au-delà, Firestore refuse les demandes, il ne facture pas. L'application l'indique, garde les modifications sur l'appareil et réessaie. Les quotas quotidiens reviennent à minuit, heure du Pacifique, soit 9 h à Paris.

Autres limites :

- Pas de sauvegarde automatique côté Firebase (elle est payante). **Réglages > Exporter la bibliothèque** produit une archive ZIP complète. Faites-le de temps en temps.
- Google refuse les recherches Google Books sans clé. L'application utilise une clé gratuite, limitée à l'API Books et à l'adresse du site (variable Actions `VITE_GOOGLE_BOOKS_KEY`), avec un quota quotidien gratuit. S'il est épuisé, les autres catalogues répondent.
- Les listes et les filtres s'appliquent sur l'appareil. C'est ce qui permet de chercher sans réseau et sans consommer de lectures.

`npm run check:free` échoue si le code importe Storage, Functions, la connexion par SMS, une dépendance payante, ou contient une clé privée.

## 5. Développer

Node 22 ou plus récent, et Java 25 ou plus récent pour les émulateurs.

```bash
npm ci
npm run emulators      # terminal 1 : Authentication et Firestore, en local
npm run dev:emulator   # terminal 2 : l'application, sans projet Firebase
```

Avec un vrai projet : copiez `.env.example` vers `.env.local`, puis `npm run dev`.

| Commande | Ce qu'elle vérifie |
|---|---|
| `npm test` | fusion, conflits, file locale, statistiques, filtres, sauvegardes |
| `npm run test:rules` | règles de sécurité, dans l'émulateur |
| `npm run test:e2e` | parcours complets, synchronisation entre deux appareils simulés, hors connexion, accessibilité, 1 000 livres (arrêter `npm run emulators` avant) |
| `npm run lint`, `npm run typecheck`, `npm run check:free` | qualité du code et gratuité |

```
src/domain/   règles métier pures : types, dimensions, filtres, statistiques, ISBN
src/data/     base locale, synchronisation, fusion, Firebase, catalogues, images, sauvegardes
src/ui/       composants, icônes, plantes dessinées, routage
src/views/    écrans
src/styles/   couleurs, composants, écrans
```

Deux règles à respecter : toute écriture passe par `src/data/actions.ts`, et une version publiée du schéma local (`src/data/db.ts`) ne se modifie jamais, on en ajoute une nouvelle. Un livre « à lire » non possédé est une envie (`isWish`, dans `src/domain/filters.ts`) : il a sa page et ne compte ni sur les étagères ni dans les statistiques. Pour ajouter un catalogue, écrivez un `Provider` dans `src/data/catalog.ts`.

Construire pour un autre chemin : `BASE_PATH=/mon-chemin npm run build`.

## 6. The Living Cinema

Adresse : <https://tiephenc.github.io/living-library/cinema/>. Même compte et même projet Firebase que la bibliothèque, mais une application installable distincte, avec sa propre base locale et ses propres collections. Le moteur de synchronisation, les composants et les styles sont partagés depuis `src/`.

### À faire une fois

1. **Règles Firestore** : republiez le contenu de [`firestore.rules`](firestore.rules) dans la console. Sans cela, le cinéma reste sur l'appareil et signale un refus du serveur.
2. **Clé TMDB** (facultative, gratuite, sans carte) : compte sur <https://www.themoviedb.org>, puis Paramètres > API > usage personnel. À coller dans **Réglages > Catalogue** ; elle suit vos appareils. Sans clé, les séries viennent de TVmaze et les films de Wikidata, avec peu d'affiches de films.
3. **Letterboxd** : dans **Letterboxd et Bingers**, écrivez votre pseudo pour relier le journal, puis importez une fois l'export complet de Letterboxd.

### Ce qu'on y fait

- **Séries** : « À regarder » (à suivre, délaissées depuis un mois, pas commencées), « À venir » (calendrier des diffusions), et une fiche par épisode avec image, résumé, note et critique.
- **Films** : les trois points d'une affiche, ou un appui long, ouvrent les actions rapides : vu, j'aime, à voir, étoiles, consigner, listes.
- **Étagère à DVD** : dans la collection, l'icône d'étagère remplace les affiches par des boîtiers. « Ranger » indique les DVD, Blu-ray et 4K que vous possédez.
- **Profil** : quatre films, chiffres, répartition des notes, temps passé. **Journal** : liste, calendrier d'affiches, critiques.
- **Cinéastes et interprètes** : filmographie avec la part déjà vue. Elle demande la clé TMDB, comme la distribution des films, la note du public et la bande-annonce (un lien vers YouTube).

### Ce qui circule

| Sens | Comment |
|---|---|
| Letterboxd vers le site | Automatique, environ une fois par heure : films consignés, notes, critiques, coups de cœur. Watchlist et listes : par l'export .zip. |
| Le site vers Letterboxd | Un CSV des seules nouveautés, à déposer sur letterboxd.com/import. Letterboxd n'ouvre pas son API aux projets personnels. |
| Bingers vers le site | L'export .zip de Bingers. |
| Le site vers Bingers | Un .zip au format Trakt, à déposer sur bingers.app/import. L'API de Bingers demande un abonnement payant : elle n'est pas utilisée. |

Le champ `known` d'une fiche ou d'un visionnage liste les services qui connaissent déjà l'information. Une modification faite ici le vide : seules les nouveautés sont exportées.

### Le relevé Letterboxd

`.github/workflows/letterboxd.yml` lit chaque heure le flux RSS public et l'écrit sur la branche `donnees-letterboxd`. Le pseudo vient de la variable Actions `LETTERBOXD_USER`, sinon du fichier. Ces données sont déjà publiques sur Letterboxd, et le deviennent aussi dans ce dépôt. GitHub suspend les tâches planifiées après 60 jours sans activité dans le dépôt : onglet **Actions**, puis réactiver.

### Données et développement

Sous `users/{uid}/` : `screenTitles`, `viewings`, `screenLists`, `screenNotes`, `screenPreferences/main`, `screenConflicts`. Types dans [`src/domain/screen.ts`](src/domain/screen.ts). En local : `npm run emulators`, puis `npm run dev:cinema` et l'adresse `/cinema/`.

La note ou la critique d'un épisode est un `viewing` avec `season` et `episode`. Elle reste ici : ni l'export Letterboxd ni l'archive pour Bingers ne la contiennent.

Le logo des applications vient d'un seul tracé, [`src/ui/emblem.mjs`](src/ui/emblem.mjs). Après l'avoir modifié : `node scripts/icons.mjs`.

Un champ ajouté après coup à une fiche va dans `optional` (`cinema/src/data/space.ts`) : vide, il n'est pas envoyé, et des règles pas encore republiées n'ont rien à refuser.

Firestore arrête une règle après 1 000 opérations par écriture. Un test vérifie qu'il reste de la marge : relancez `npm run test:rules` après tout ajout de champ.

Sources : This product uses the TMDB API but is not endorsed or certified by TMDB. Séries : TVmaze (CC BY-SA). Films : Wikidata (CC0). Plateformes : JustWatch.

## 7. The Living Records

Adresse : <https://tiephenc.github.io/living-library/music/>. Troisième application, pour les albums et les vinyles : même compte, même projet Firebase, base locale et cache distincts. Le moteur de synchronisation, les composants et les styles viennent de `src/`.

### À faire une fois

1. Republier `firestore.rules` dans la console Firebase (partie 1). Sans cela, la musique reste sur l'appareil et ne se synchronise pas.
2. Facultatif : dans **Discogs et imports**, saisir son pseudo et un jeton personnel Discogs (gratuit) pour reprendre sa collection. Le jeton ajoute aussi les pressages et les codes-barres de Discogs à la recherche. Sans jeton, l'export CSV de Discogs s'importe tel quel.

### Ce qu'on y fait

- **Albums** : recherche, statut, note par demi-étoile, note de chaque titre, moyenne proposée sans être imposée, titres préférés, listes et tags.
- **Journal** : une écoute a une date, un support, une note et une critique.
- **Vinyles** : pressage, couleur, état, prix, disquaire, rangement, prêts et disques recherchés ; vue en pochettes ou en étagères ; ajout par code-barres.
- **Statistiques** : l'essentiel, au total et par année.
- **Liens** : un album peut être relié à un livre, à un film ou à une série ; la fiche d'en face le montre sous « À écouter ».

### Catalogues

[MusicBrainz](https://musicbrainz.org) et [Cover Art Archive](https://coverartarchive.org), sans clé ni compte. MusicBrainz accepte une requête par seconde : tout appel passe par la file de `music/src/data/catalog.ts`. Discogs interdit de conserver ses images et ses prix : ils ne sont jamais enregistrés. Imports : profil Discogs, fichier CSV Discogs ou Rate Your Music. Une note ou une fiche existante n'est jamais remplacée.

### Données et développement

Sous `users/{uid}/` : `musicAlbums`, `musicListens`, `musicRecords`, `musicLists`, `musicPreferences/main`, `musicConflicts`. Types dans [`src/domain/music.ts`](src/domain/music.ts). En local : `npm run emulators`, puis `npm run dev:music` et l'adresse `/music/`.

## 8. Découvrir : les recommandations

La page « Découvrir » et la rangée « Pour vous » de l'accueil proposent des nouveautés et des œuvres à découvrir dans les trois applications, d'après vos notes, vos coups de cœur, ce que vous terminez, souhaitez ou abandonnez. Chaque idée montre sa couverture ou son affiche, un résumé et la raison pour laquelle elle vous irait ; sans image ou sans résumé, elle n'est pas affichée. Toutes partent de vos entrées : œuvres voisines, mêmes auteurs, ou nouveautés déjà parues dans la veine de ce que vous aimez. Les autres collections comptent aussi, moins que celle où l'on se trouve, les adaptations relient livres et films, et les bandes originales, films et albums.

- `src/domain/taste.ts` : profil de goûts et classement, sans réseau. Une note se lit selon votre moyenne ; au plus deux œuvres par personne et trois par raison.
- `src/data/discover-books.ts` : Open Library, BnF, Google Books si sa clé est là, Wikidata pour les livres à l'origine d'un film.
- `cinema/src/data/discover.ts` : TMDB avec la clé ; sinon TVmaze et Wikidata, moins riches pour les films.
- `music/src/data/discover.ts` : ListenBrainz (artistes voisins, albums les plus écoutés) et MusicBrainz (parutions, bandes originales), sans compte ni clé. Seuls les titres d'albums et d'artistes utiles à la recherche leur sont envoyés.
- `src/data/about.ts` : résumés, du catalogue d'origine sinon de Wikipédia (français, puis anglais), et contrôle des images.
- `src/data/discover.ts` et `src/ui/discover.tsx` : mémoire, page et rangée communes. Une nouvelle application fournit sa recherche et ses gestes d'ajout.

Tout est gratuit et calculé dans le navigateur. Les catalogues sont relus une fois par jour, quand vos œuvres préférées changent, ou à la demande. Rien n'est écrit dans Firestore : « Pas pour moi » vaut pour l'appareil où vous l'avez dit. Si une autre collection n'a jamais été ouverte sur l'appareil, ses 400 premières fiches au plus sont lues dans Firestore, une fois par semaine.
