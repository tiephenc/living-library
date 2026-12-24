# The Living Library

Une bibliothèque personnelle en 3D, dans une maison au cœur de la jungle. Mobile d’abord, hors-ligne, et **toutes les données restent sur votre appareil**.

## Publier sur GitHub Pages

1. Créez un dépôt GitHub et poussez ce dossier sur la branche `main` :
   ```bash
   git init && git add -A && git commit -m "The Living Library"
   git branch -M main
   git remote add origin https://github.com/VOTRE-COMPTE/living-library.git
   git push -u origin main
   ```
2. Sur GitHub : **Settings → Pages → Build and deployment → Source : GitHub Actions**.
3. Onglet **Actions** : le flux « Publier sur GitHub Pages » (`.github/workflows/pages.yml`) teste, construit et publie. S’il a tourné avant l’étape 2, relancez-le.
4. L’adresse est `https://VOTRE-COMPTE.github.io/living-library/`. Le sous-chemin est détecté automatiquement.

Construction manuelle : `BASE_PATH=/living-library node scripts/build-pages.mjs` produit le dossier `out/` (laissez `BASE_PATH` vide pour un domaine racine).

**Sur iPhone** : ouvrez l’adresse dans Safari → Partager → **Sur l’écran d’accueil**. Faites-le *avant* de saisir vos livres : l’application installée a son propre stockage, distinct de celui de Safari.

## Développement

```bash
npm install
npm run dev        # http://localhost:3000
npx vitest run     # tests unitaires (domaine, persistance, sauvegardes)
```

La route `/api/health` et PostgreSQL ne servent qu’au contrôle de santé de l’hébergement de prévisualisation (variable `DATABASE_URL`). Aucune donnée de la bibliothèque n’y est envoyée, et l’export statique les exclut.

Tests de bout en bout (avec Playwright installé quelque part et l’application démarrée) :
```bash
npm run build && npx next start -p 3100 &
PLAYWRIGHT_DIR=/dossier/avec/playwright BASE_URL=http://localhost:3100 node tests/e2e.mjs
```

## Utilisation

| Section | Ce qu’on y fait |
| --- | --- |
| **Maison** | Glisser pour regarder, pincer pour avancer, deux doigts pour se décaler, toucher le sol pour marcher. Toucher un livre le sort de l’étagère ; toucher le fond d’une travée zoome dessus. Le nom de la pièce ouvre le plan. |
| Clavier | ZQSD / WASD / flèches : se déplacer · Q / E : tourner · R / F : lever, baisser les yeux |
| **Collection** | Grille ou liste, recherche sur tous les champs et les notes, filtres, tris. Statistiques et réglages en haut à droite. |
| **+** | Recherche (titre, auteur, ISBN), scan du code-barres, ou saisie manuelle (le titre suffit). |
| **Journal** | Une entrée par lecture, avec ses dates, sa note et ses impressions. |
| **Classements** | Palmarès automatiques, listes manuelles (glisser la poignée) ou dynamiques (filtres). Une liste « exposée » apparaît dans la Galerie. |
| **Carnet** | Notes, citations (avec page), annotations et réflexions, consultables d’un bloc. |

### Comment la maison grandit
- Les livres gardent leurs proportions : épaisseur = pages × épaisseur du papier (selon le format) + couverture. Hauteur et largeur selon le format, modifiables. Seuls les très grands formats sont réduits uniformément pour tenir sous une étagère.
- Les travées s’ajoutent au fil des livres ; au-delà de 3, une mezzanine apparaît ; au-delà de 500 livres, une nouvelle aile s’ouvre.
- Salon (favoris et notes ≥ 4,5), Cabinet (références et livres annotés), Galerie (listes exposées) et Acquisitions s’ouvrent quand ils ont quelque chose à montrer.

## Sauvegarde

- Tout est enregistré automatiquement dans IndexedDB.
- **Il n’y a pas de synchronisation entre appareils**, et effacer les données du navigateur efface la bibliothèque. Exportez régulièrement depuis **Réglages → Exporter** (conservez le fichier dans iCloud Drive, par exemple).
- L’export est un `.zip` versionné : `library.json` (livres, lectures, notes, listes, personnalisations, réglages) et les images des couvertures. La clé API n’y figure pas. Le fichier n’est pas chiffré.
- Import : *fusionner* (par identifiant, la version la plus récente l’emporte, rien n’est supprimé ; doublons par ISBN ou titre + auteur conservés ou réunis) ou *remplacer* (une sauvegarde de l’état présent est téléchargée d’abord).
- La suppression d’un livre passe par une corbeille.
- **Mises à jour** : ne modifiez jamais une version publiée du schéma (`src/lib/store/db.ts`) ; ajoutez `this.version(2)…upgrade()`. Gardez la même adresse : le stockage est lié au domaine.

## Catalogues et vie privée

Open Library et Google Books sont interrogés en parallèle ; l’un peut tomber sans bloquer l’autre. Google limite fortement les requêtes anonymes : vous pouvez créer une clé gratuite (Google Cloud → Books API), la restreindre à votre domaine et la coller dans les réglages. Seuls les termes de recherche quittent l’appareil, jamais vos notes.

## Synchronisation cloud (non implémentée)

`src/lib/sync/types.ts` définit l’interface d’un adaptateur. Pour l’activer il faudrait : un projet Supabase ou Firebase, une authentification, des règles d’accès par utilisateur, le stockage des images, et la propagation des suppressions définitives (journal de « tombstones » à ajouter). Les identifiants UUID et les dates `updatedAt` sont déjà en place.

## Architecture

```
src/lib/types.ts          modèle de données
src/lib/domain/           fonctions pures : dimensions, ISBN, filtres, croissance, statistiques
src/lib/store/            base Dexie et actions métier
src/lib/bibliography.ts   sources bibliographiques
src/lib/backup.ts         export / import
src/lib/images.ts         recadrage et compression
src/three/                maison 3D (architecture, livres, caméra, repli HTML)
src/components/           coque, navigation et vues
```

La navigation utilise des adresses en `#`, compatibles avec GitHub Pages. La 3D et le scanner sont chargés à la demande.
