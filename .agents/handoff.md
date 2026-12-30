# Note de reprise

**Objectif** : rendre l'app plus simple et plus claire (interactions, fonctionnement), sans changer les options ni le
style, puis nettoyer le code avec des commentaires en anglais.

**Branche** : `feat/clearer-interactions`, partie de `origin/dev` (`f065073`). Rien n'est poussé ni fusionné.

**État** : terminé. Ce qui a changé est dans les messages de commit ; l'organisation du code et la façon d'ajouter une carte
sont dans `README.md` ; les règles de design ajoutées (pied fixe, nom entier, bandeau du quiz) dans `DESIGN.md`.

**Vérifié** : `cd tools/tests && npm test` (Chrome, souris et doigt) ; parcours complet dans Firefox et WebKit de test ;
ouverture directe des fichiers sans serveur ; Lighthouse accessibilité à 100 sur les cartes ; `build.mjs` redonne des
cartes identiques.

**Non vérifié** : un vrai iPad, un vrai téléphone (clavier à l'écran) et un vrai TBI.

**Prochaine action** : Thomas essaie, puis la branche va dans `dev`, puis `dev` dans `main` (Thomas seul). À chaque
changement de script ou de style, changer le numéro `?v=` des pages (README, « Avant une mise en ligne »).
