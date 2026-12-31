# Cartes interactives

**Explorer une carte, puis la retrouver de mémoire.**

Une application web de géographie pour la classe : 47 pays d'Europe, 26 cantons suisses et 96 départements français.

**[Essayer le site](https://cartes-interactives.lecagibi.ch/)**

![Carte d'Europe : l'Italie est choisie, sa fiche donne la capitale, la population et les pays voisins](.github/images/europe.webp)

<p align="center">
  <img src=".github/images/quiz.webp" width="70%" alt="Quiz des départements : les réponses justes en vert, celles du deuxième essai en pointillé, les erreurs en hachures rouges">
  <img src=".github/images/telephone.webp" width="20%" alt="Carte de Suisse sur un téléphone, avec la fiche du Valais">
</p>

## Ce qu'on y fait

- **Explorer** : zoomer, chercher un nom, ouvrir la fiche d'une région, passer chez le voisin.
- **Se tester** : retrouver les noms, les capitales, les drapeaux ou les numéros sur une carte muette, puis rejouer ses
  erreurs.
- **Sur tous les écrans** : tableau interactif, ordinateur, tablette, téléphone ; à la souris, au doigt ou au clavier.
- **Sans compte, sans publicité, sans suivi.**

## Lancer le site

Télécharger le projet et ouvrir `index.html` dans un navigateur. Il n'y a rien à installer : c'est du HTML, du CSS et du
JavaScript, sans dépendance.

## S'y retrouver dans le code

| Dossier | Contenu |
|---|---|
| `index.html` | l'accueil, avec `assets/js/home.js` |
| `maps/` | un dossier par carte : la page et ses données (`data.js`) |
| `assets/js/core/` | ce que tout le reste utilise : icônes, petites fonctions, sons, panneau des listes et des fiches |
| `assets/js/map/` | la carte : caméra, noms, gestes, clavier |
| `assets/js/explore/` | le mode Explorer : recherche, liste, fiches |
| `assets/js/quiz/` | le mode Quiz : réglages, partie, bilan |
| `assets/js/app/` | la page d'une carte : adresse, boutons, assemblage |
| `assets/css/` | une feuille de style par partie du site |
| `tools/cartes/` | fabrique les fonds de carte à partir de données ouvertes |
| `tools/tests/` | les tests |

Le code et ses commentaires sont en anglais, les textes affichés en français. Pour modifier le code ou ajouter une carte,
suivre le [guide](.github/CONTRIBUTING.md).

## Licence

[MIT](LICENSE) : chacun peut utiliser, modifier, partager et même vendre ce projet, à condition de garder la notice de
licence.

Ce qui vient d'ailleurs garde ses propres conditions :

- **Polices** : IM Fell (Igino Marini) et Manrope, licence SIL Open Font.
- **Drapeaux des pays** : [flag-icons](https://github.com/lipis/flag-icons), licence MIT.
- **Drapeaux des cantons** : domaine public, par [Wikimedia Commons](maps/suisse/drapeaux/SOURCES.md).
- **Gravures** : Bowen, Münster et Ortelius, domaine public, par Wikimedia Commons.
- **Fonds de carte** : Natural Earth (domaine public), IGN (Licence Ouverte), OFS et swisstopo.
- **Chiffres** : Banque mondiale, Eurostat, OFS, Insee.
- **Logo du Cagibi** : hors licence MIT.

Conçu par [Thomas Wünsche](https://www.thomaswunsche.com), développé avec l'aide d'outils d'IA et propulsé par
[Le Cagibi](https://www.lecagibi.ch).

## In English

Interactive maps to explore, then find again from memory: European countries, Swiss cantons, French departments. Plain
HTML, CSS and JavaScript, with nothing to install: open `index.html`. The interface is in French; the code and its
comments are in English. MIT licence.
