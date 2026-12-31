# Contribuer

Une erreur dans une fiche, un bug, une idée : [ouvrir une issue](https://github.com/motmot3000/interactive-map/issues)
suffit.

Pour proposer un changement :

1. Créer un fork, puis une branche à partir de `dev` (`main` est la version en ligne).
2. Modifier le code, puis lancer les [tests](#tests) : ils doivent tous passer.
3. Ouvrir une pull request vers `dev`, avec un titre en anglais : `fix(quiz): keep the clock after a reload`.

Pour une image, un drapeau ou des chiffres, indiquer la source et la licence. Tout changement proposé est publié sous la
[licence MIT](../LICENSE) du projet.

## Comprendre le code

Chaque fichier commence par un résumé de son rôle. Le site doit marcher en ouvrant `index.html` depuis le disque, où les
navigateurs refusent les modules : les scripts sont donc de simples `<script>`, qui ajoutent tous à un seul objet global,
`Atlas`. Les pages les chargent dans l'ordre `core`, `map`, `explore`, `quiz`, `app`.

- **La carte ne sait rien des fiches ni du quiz.** Elle dit ce qui a été touché (`map.on('activate', …)`) et dessine
  l'état qu'on lui donne (`map.setState('FR', 'hit')`). `app/app.js` relie les deux.
- **Une partie de quiz** passe d'une phase à l'autre : `question`, `found` (trouvé), `shown` (réponse montrée). Le bandeau
  est toujours redessiné à partir de la partie en cours (`quiz/hud.js`).
- **Le bouton Retour** : la liste, une fiche et le quiz sont trois étapes de l'historique (`app/address-bar.js`).
- **Les records des élèves** sont gardés dans leur navigateur, avec l'`id` de la carte et celui de la question dans la
  clé : changer un de ces `id` les ferait disparaître.
- **Dans la console du navigateur**, `Atlas.app` donne accès à tout : `Atlas.app.map.flyTo('FR')`.

## Ajouter une carte

1. **Le fond** : copier un fichier de `tools/cartes/maps/`, l'adapter, l'ajouter à `tools/cartes/build.mjs`.
2. **La page** : copier un dossier de `maps/`, changer les textes de `index.html` et écrire `data.js`.
3. **Fabriquer le fond** : il s'écrit dans la page (commandes ci-dessous).
4. **L'accueil** : ajouter une carte dans `index.html` (`data-record` est l'`id` de la carte) et un lien en pied de page.
5. **Les tests** : ajouter la carte à `specs/home.mjs` et à `specs/layout.mjs`.

```sh
cd tools/cartes
npm install
npm run sources          # télécharge les données et vérifie que ce sont les bonnes
node build.mjs europe    # ou : npm run build, pour toutes les cartes
```

Réglages de `data.js` :

| Réglage | Rôle |
|---|---|
| `id` | nom du dossier, présent dans la clé des records |
| `title` | nom de la carte dans le bilan |
| `noun` | mots de l'interface : `one`, `many`, `search` (champ de recherche), `neighbors` |
| `labels` | `caps: true` : noms en capitales ; `short: 'code'` : le code quand le nom ne tient pas |
| `sort` | ordre de la liste : `'name'` ou `'code'` |
| `maxZoom` | zoom maximal, en nombre de fois la vue de départ |
| `small`, `smallLabel` | très petites régions (repère rond) et texte de l'option qui les retire du quiz |
| `flags` | dossier des drapeaux, s'il y en a |
| `questions` | types de quiz : `id`, `label` (bouton), `lead` (début de la question), `prompt` (ce qu'on montre : `'name'`, `'code'`, `'flag'` ou un champ de la fiche), `recall` (mot rappelé avec la réponse) |
| `populationYear` | année des chiffres de population |
| `facts` | cases de la fiche : `key`, `label`, `format` (`population`, `area`, `eu`), `wide` (toute la largeur) |
| `sources` | sources affichées sous la liste et les fiches |
| `regions` | une entrée par région du fond : `name`, `capital` et les champs de `facts` ; au besoin `official`, `aliases` (autres noms trouvés par la recherche), `flag`, `square` (drapeau carré), `note` |

## Tests

Ils pilotent le Google Chrome installé, à la souris, au doigt et au clavier.

```sh
cd tools/tests
npm install
npm test              # tout
npm test -- quiz      # seulement les tests dont le nom contient « quiz »
```

## Avant une mise en ligne

Les navigateurs gardent les scripts et les styles plusieurs jours. Dès qu'un script, un style ou un `data.js` a changé,
changer le numéro de version dans toutes les pages (ici `X.Y`) :

```sh
sed -i 's/?v=[0-9.]*/?v=X.Y/' index.html maps/*/index.html
```
