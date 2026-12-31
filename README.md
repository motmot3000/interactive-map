# Cartes interactives

**Explorer une carte, puis la retrouver de mémoire.**

Une application web de géographie pour la classe : 47 pays d'Europe, 26 cantons suisses et 96 départements français, dans
l'univers d'un carnet d'explorateur.

**[Essayer le site](https://cartes-interactives.lecagibi.ch/)** · [Comment c'est fait](#comment-cest-fait) ·
[Reprendre le code](#reprendre-le-code) · [Contribuer](.github/CONTRIBUTING.md) · [Licence](#licence)

![Carte d'Europe : l'Italie est choisie, sa fiche donne la capitale, la population et les pays voisins](.github/images/europe.webp)

<p align="center">
  <img src=".github/images/quiz.webp" width="70%" alt="Quiz des départements : les réponses justes en vert, celles du deuxième essai en pointillé, les erreurs en hachures rouges">
  <img src=".github/images/telephone.webp" width="20%" alt="Carte de Suisse sur un téléphone, avec la fiche du Valais">
</p>

> **In English:** interactive maps to explore, then find again from memory: European countries, Swiss cantons, French
> departments. Plain HTML, CSS and JavaScript, with no framework, no build step and no dependency in the browser. The
> interface is in French; the code and its comments are in English.

## Ce qu'on y fait

- **Explorer** : zoomer, glisser d'une région à l'autre, chercher un nom même mal orthographié, ouvrir une fiche et passer
  chez le voisin.
- **Se tester** : retrouver les noms, les capitales, les drapeaux ou les numéros sur une carte muette, voir ses erreurs
  corrigées sur la carte, puis rejouer seulement celles-ci.
- **Au tableau interactif, sur ordinateur, tablette ou téléphone**, à la souris, au doigt ou au clavier.
- **Sans compte, sans publicité, sans suivi** : les records restent dans le navigateur.

<details>
<summary>Le fonctionnement en détail</summary>

- **Explorer** : la carte remplit tout l'écran, mer et pays voisins compris, sans bord visible ; atlas politique en
  couleurs pastel (deux régions voisines n'ont jamais la même teinte), méridiens et parallèles, rose des vents ; zoom à
  la molette, au pincement ou aux boutons ; glisser avec inertie ; double-clic pour zoomer (le premier clic ouvre aussitôt
  la fiche, sans attendre le second) ; noms qui apparaissent selon la place disponible (numéros de départements, codes des
  cantons) ; échelle graphique en km ; mini-carte dès qu'on zoome ; plein écran pour le TBI.
- **Chercher** : par nom, capitale, numéro, code ou région ; le meilleur résultat est toujours le premier, et une faute de
  frappe (« portugual ») propose le bon nom.
- **Fiches** : capitale ou chef-lieu, population, superficie, langues, monnaie ou entrée dans la Confédération, région, et
  voisins cliquables ; les pays voisins qui ne sont pas sur la carte sont nommés aussi. En fermant une fiche, on retrouve
  sa place dans la liste ou dans les résultats de sa recherche.
- **Quiz** : trois types de questions par carte (noms, capitales ou chefs-lieux ou préfectures, drapeaux ou numéros), 10,
  20 ou toutes les questions, trois essais par question, sur une carte muette. Après le troisième, la carte montre la
  bonne réponse et attend « Suivant » : le chrono s'arrête pendant la correction. Dès la première réponse, toute façon de
  quitter la partie demande une confirmation : onglet « Explorer », croix, « Toutes les cartes », bouton Retour, et aussi
  recharger la page ou fermer l'onglet (là, c'est le navigateur qui demande ; Safari sur iPhone et iPad ne sait pas le
  faire). Un double-clic ne presse qu'un bouton et ne compte qu'une erreur. À la fin, le bilan s'ouvre à la place de la
  fiche : jusqu'à trois étoiles, score, record (à partir d'une bonne réponse), erreurs à revoir sur la carte, puis une
  partie avec les seules erreurs. Le meilleur résultat de chaque carte s'affiche en étoiles sur l'accueil.
- **Téléphone** : le carnet se tire du doigt (replié, à mi-hauteur, plein écran) ; il monte tout seul pendant une
  recherche, pour que les résultats restent visibles au-dessus du clavier. Le bouton Retour ferme la fiche au lieu de
  quitter la carte ; si la fiche a été ouverte par un lien direct (`…/europe/index.html#FR`), il ramène à la page d'où
  l'on vient.
- **Accessibilité** : clavier (recherche, flèches pour se déplacer, Entrée pour parcourir les régions) ; correction jamais
  portée par la couleur seule (motifs hachuré et pointillé) ; lettres jusqu'à deux fois plus grandes sans rien couper, dès
  320 px de large ; 44 px sous le doigt ; focus visible partout, même en contraste élevé sous Windows ;
  `prefers-reduced-motion` respecté. Pendant le quiz, un lecteur d'écran dit où l'on est sur la carte (« pays sans nom, au
  nord-est, 4 voisins ») et ce qu'on a choisi, jamais la réponse.

</details>

## Comment c'est fait

- **Rien à installer** : HTML, CSS et JavaScript, sans framework ni build ni dépendance dans le navigateur. Ouvrir
  `index.html` suffit.
- **Un moteur de carte propre au projet** (`assets/js/atlas-map.js`) : caméra, inertie, pincement, noms placés selon la
  place disponible, mini-carte. Le même sert aux trois cartes.
- **Des fonds de carte reproductibles** : ils sont générés à partir de données ouvertes (Natural Earth, IGN, OFS et
  swisstopo), et chaque fichier téléchargé est vérifié par une somme de contrôle.
- **Accessible** : clavier, lecteur d'écran, lettres deux fois plus grandes, correction jamais portée par la couleur seule.
- **Testé** : une centaine de tests de bout en bout dans Chrome, à la souris et au doigt, jusqu'aux contrastes et à la
  taille des boutons.

Conçu par [Thomas Wünsche](https://www.thomaswunsche.com) et développé avec l'aide d'outils d'IA. La suite de tests passe
avant chaque mise en ligne.

## Lancer en local

Site statique, sans build ni dépendance côté navigateur :

```sh
python3 -m http.server 8790
# puis ouvrir http://127.0.0.1:8790/
```

Ouvrir `index.html` directement dans le navigateur fonctionne aussi : les scripts ne sont pas des modules et les cartes
sont intégrées aux pages.

## Organisation

```
index.html                 accueil (message de bienvenue, cartes, fonctionnement)
maps/<carte>/index.html    page de la carte ; le SVG entre <!-- map:start --> et <!-- map:end --> est généré
maps/<carte>/data.js       réglages, questions et fiches de la carte : window.ATLAS_MAP
maps/<carte>/drapeaux/     drapeaux (Europe : flag-icons, licence MIT ; Suisse : armoiries cantonales)
assets/js/                 scripts, voir « Reprendre le code »
assets/css/                base.css (couleurs, polices, composants communs), home.css et torn-edges.css (accueil),
                           map.css (carte), sheet.css (carnet), quiz.css (bandeau du quiz)
assets/fonts/              IM Fell DW Pica, IM Fell English SC et Manrope (SIL OFL, voir OFL.txt)
assets/img/                carte ancienne et carte pixelisée de la v1, gravures du domaine public, vignettes des cartes
                           (chaque image porte son origine dans un fichier .json voisin)
tools/cartes/              génération des fonds de carte à partir de données ouvertes
tools/tests/               tests de bout en bout
```

## Reprendre le code

Le code et ses commentaires sont en anglais ; les textes affichés, en français. Chaque fichier commence par un résumé de
son rôle. Les scripts ajoutent tous à un seul objet global, `Atlas`, dans l'ordre des balises `<script>` :

| Fichier (`assets/js/`) | Rôle |
|---|---|
| `icons.js` | les pictogrammes SVG |
| `atlas-utils.js` | petites fonctions communes : textes, nombres à la française, stockage, étoiles |
| `atlas-sound.js` | les sons du quiz |
| `atlas-map.js` | le moteur de carte : caméra, gestes, noms, épingles, mini-carte. Il ne sait rien des fiches ni du quiz |
| `atlas-sheet.js` | le carnet : colonne à droite, ou feuille à tirer sur téléphone |
| `atlas-explore.js` | mode Explorer : recherche, liste, fiches |
| `atlas-quiz.js` | mode Quiz : réglages, partie, bandeau, bilan |
| `atlas-app.js` | l'assemblage : modes, barre du haut, adresse et bouton Retour |
| `home.js` | l'accueil |

Pour s'y retrouver :

- **Une partie de quiz** passe d'une phase à l'autre (`question`, `found`, `shown`) ; le bandeau est toujours redessiné à
  partir de la phase (`renderHud`), jamais retouché à la main.
- **Un appui sur la carte** arrive du moteur (`activate`) avec toutes les régions possibles sous le doigt ;
  `atlas-app.js` le donne au mode affiché.
- **L'état d'une région** (`hit`, `miss`, `selected`…) est une classe CSS `is-…`, réglée par `map.setState()`.
- **Dans la console du navigateur**, `Atlas.app` donne accès à tout : `Atlas.app.map.flyTo('FR')`,
  `Atlas.app.quiz.game`…
- **L'adresse suit l'écran** : la liste, une fiche et le quiz sont trois étapes de l'historique. `address`, dans
  `atlas-app.js`, note où le navigateur doit arriver et corrige jusqu'à ce qu'il y soit, même si l'on presse Retour deux
  fois de suite.
- **Les largeurs** où la mise en page change sont comptées en `em` (accueil) ou en `rem` (`@container`, pages de carte) :
  une page aux lettres agrandies prend la disposition d'un écran plus petit.
- **Les records des élèves** sont enregistrés sous `cartes:record:<carte>:<question>:<nombre>:<petites régions>` : changer
  l'`id` d'une carte ou d'une question les ferait disparaître.

### Avant une mise en ligne

Les navigateurs gardent les scripts et les styles en mémoire plusieurs jours. Chaque page les appelle donc avec un numéro
de version (`atlas-app.js?v=2.2`) : le changer partout dès qu'un fichier de `assets/js/`, de `assets/css/` ou un `data.js`
a bougé, sinon un visiteur peut recevoir une page neuve avec d'anciens scripts.

```sh
sed -i 's/?v=[0-9.]*/?v=2.3/' index.html maps/*/index.html
```

## Fonds de carte

Les SVG sont générés par `tools/cartes/build.mjs` (mapshaper) puis injectés dans les pages :

```sh
cd tools/cartes
npm install
npm run sources   # télécharge Natural Earth et les départements IGN dans .sources/, et les vérifie
npm run build     # ou : node build.mjs europe
```

Les sources sont figées : `sources.mjs` contient la somme de contrôle de chaque fichier. Les mêmes commandes redonnent les
mêmes cartes, et une nouvelle édition d'un fond ne peut pas s'y glisser sans qu'on le sache.

| Carte | Projection | Sources |
|---|---|---|
| Europe | Lambert azimutale équivalente (centre 52° N, 10° E) | Natural Earth 1:10m, vue officielle de la France |
| Suisse | MN95 (EPSG:2056) | OFS et swisstopo, limites généralisées 2026 (paquet `swiss-maps`) ; Natural Earth pour les voisins |
| France | Lambert-93 (EPSG:2154) | IGN Admin Express COG (via `france-geojson`, Licence Ouverte) ; Natural Earth pour les voisins |

Chaque fond dépasse largement le pays (jusqu'à l'Arctique et l'Afrique pour l'Europe) pour remplir tous les écrans,
du téléphone au TBI ; le pays de départ et son cadrage sont inscrits dans le SVG (`data-home`, `data-km`). Le contexte
garde tout son détail près du pays et s'allège au loin, et les tracés sont écrits en coordonnées relatives : les pages
pèsent de 110 à 180 Ko.

## Ajouter une carte

1. **Le fond** : écrire une fonction dans `tools/cartes/build.mjs` sur le modèle des autres (projection, cadre, régions,
   voisins, noms des mers), l'ajouter à `builds`, puis la lancer. Si les régions et les pays voisins viennent de deux
   sources, compléter aussi `BORDERS`. Ce que la page attend du SVG est décrit en tête du fichier.
2. **La page** : copier un dossier de `maps/`, changer les textes de `index.html` et écrire `data.js`.
3. **L'accueil** : ajouter une planche dans `index.html` (`data-record` = l'`id` de la carte) et un lien en pied de page.
4. **Les tests** : ajouter la carte à `specs/home.mjs` et, dans `specs/layout.mjs`, à `MAPS` et à `visitAll`.

Réglages de `data.js` :

| Réglage | Rôle |
|---|---|
| `id` | nom du dossier et clé des records : à ne plus changer ensuite |
| `title` | nom de la carte dans le bilan |
| `noun` | les mots de l'interface : `one`, `many`, `search` (champ de recherche), `neighbors` |
| `labels` | `caps: true` pour des noms en capitales ; `short: 'code'` pour écrire le code quand le nom ne tient pas |
| `sort` | ordre de la liste : `'name'` ou `'code'` |
| `maxZoom` | zoom maximal, en nombre de fois la vue de départ |
| `small`, `smallLabel` | codes des très petites régions (repère rond) et texte de l'option qui les retire du quiz |
| `flags` | dossier des drapeaux, si les régions en ont (`flag`, et `square: true` pour un drapeau carré) |
| `questions` | `id` (clé des records), `label` (bouton), `lead` (début de la question), `prompt` (ce qu'on montre : `'name'`, `'code'`, `'flag'` ou un champ de la fiche), `recall` (mot rappelé avec la réponse : « Pologne, capitale Varsovie ») |
| `facts` | les cases de la fiche : `key`, `label`, `format` (`population`, `area`, `eu`), `wide` pour toute la largeur |
| `sources` | sources affichées sous la liste et les fiches |
| `regions` | une entrée par code du SVG : `name`, `capital`, `population`, `populationYear`, `area` ; au besoin `official`, `region`, `note`, et `aliases` (autres noms compris par la recherche : « Hollande ») |

## Tests

Tests de bout en bout dans le Google Chrome installé (aucun navigateur à télécharger), souris et doigt compris :

```sh
cd tools/tests
npm install
npm test              # tout
npm test -- quiz      # seulement les tests dont le nom contient « quiz »
```

| Fichier (`tools/tests/`) | Ce qui est vérifié |
|---|---|
| `specs/home.mjs` | l'accueil, les étoiles des records, et la cohérence des trois cartes (régions, fiches, drapeaux, voisins) |
| `specs/layout.mjs` | sur chaque taille d'écran : fond sans bord, pays entier, aucun texte coupé, bouton suivant toujours visible ; lettres agrandies, 44 px sous le doigt, contrastes |
| `specs/explore.mjs` | carte, recherche, liste, fiches, bouton Retour, clavier |
| `specs/quiz.mjs` | partie complète, correction, chrono, réglages, confirmation avant de quitter, record, doubles clics, annonces aux lecteurs d'écran |
| `specs/phone.mjs` | carnet à tirer, recherche au-dessus du clavier, petits pays au doigt, trois doigts sur l'écran |
| `harness.mjs` | l'outil : serveur, navigateur, gestes communs |

## Données

- Europe : Banque mondiale (population 2024), Eurostat et offices statistiques nationaux (superficie), Journal officiel
  (noms et capitales).
- Suisse : Office fédéral de la statistique (population au 31.12.2025, superficie, limites 2026 avec Moutier dans le
  Jura).
- France : Insee, Code officiel géographique et populations de référence 2023 (en vigueur au 1er janvier 2026), via
  geo.api.gouv.fr.

Chaque fichier `data.js` rappelle ses sources en tête et dans la fiche affichée.

## Crédits

- Images de la v1 (carte ancienne sur parchemin, carte du monde pixelisée) : Thomas Wünsche.
- Gravures du domaine public, via Wikimedia Commons : rose des vents d'Emanuel Bowen (1748), monstre marin de Sebastian
  Münster (*Cosmographia*), le navire *Victoria* de Magellan sur la carte *Maris Pacifici* d'Abraham Ortelius (1589).
- Polices : IM Fell DW Pica et IM Fell English SC (caractères de Peter de Walpergen et John Fell, XVIIe siècle,
  numérisés par Igino Marini) et Manrope, sous SIL Open Font License.
- Drapeaux des pays : [flag-icons](https://github.com/lipis/flag-icons) (MIT).

Conçu et propulsé par [Le Cagibi](https://www.lecagibi.ch).

## Licence

© 2026 Thomas Wünsche. Le projet est publié sous [PolyForm Noncommercial 1.0.0](LICENSE.md) :

- **on peut** l'utiliser, le modifier et le partager : en classe, dans une association ou pour soi ;
- **on ne peut pas** le vendre, ni s'en servir dans un but commercial ;
- **quand on le partage**, on joint la licence et sa ligne `Required Notice`.

Ce résumé ne remplace pas le texte de la licence. Pour un usage commercial, passer par
[thomaswunsche.com](https://www.thomaswunsche.com).

La licence ne couvre pas ce qui vient d'ailleurs et garde ses propres conditions : les polices (SIL OFL), les drapeaux des
pays (MIT), les gravures (domaine public), les données et les fonds de carte (sources citées plus haut), les armoiries des
cantons (emblèmes officiels, provenance des fichiers à préciser) et le logo du Cagibi.
