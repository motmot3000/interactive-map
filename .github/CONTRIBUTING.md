# Contribuer

Une erreur dans une fiche, un bug, une idée : [ouvrir une issue](https://github.com/motmot3000/interactive-map/issues)
suffit. C'est un projet personnel : les réponses arrivent selon le temps disponible.

Pour proposer un changement :

1. Créer un fork, puis une branche à partir de `dev`. `main` est la version en ligne.
2. Lire « [Reprendre le code](../README.md#reprendre-le-code) ». Le site n'a aucune dépendance dans le navigateur, et cela
   doit rester ainsi.
3. Lancer les [tests](../README.md#tests) : ils doivent tous passer.
4. Si un script, un style ou un `data.js` a changé, changer le numéro `?v=` des pages (« [Avant une mise en
   ligne](../README.md#avant-une-mise-en-ligne) »).
5. Ouvrir une pull request vers `dev`, avec un titre en anglais : `fix(quiz): keep the clock after a reload`.

Pour une image, un drapeau ou des données, indiquer la source et la licence.

Tout changement proposé est publié sous la [licence du projet](../LICENSE.md), qui interdit l'usage commercial.
