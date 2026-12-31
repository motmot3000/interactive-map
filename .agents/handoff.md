# Note de reprise

**Objectif** : un code rangé et facile à lire, un GitHub court et clair, une licence ouverte (demande de Thomas,
2026-12-31).

**Branches** : `main` (version en ligne) et `dev`, au même commit. Aucun travail en cours. Version des pages : `?v=2.4`.

**Ce qui a changé** :
- 2.3 : scripts et styles rangés par rôle (`README.md`, « S'y retrouver dans le code »), données des cartes lisibles, outil
  des fonds découpé en petits fichiers, licence MIT à la place de PolyForm Noncommercial.
- 2.4 : les 26 drapeaux des cantons, d'origine inconnue, remplacés par ceux de Wikimedia Commons, dans le domaine public
  (`maps/suisse/drapeaux/SOURCES.md`). Seul le logo du Cagibi reste hors licence MIT.

**Vérifié le 2026-12-31** : 97 tests sur 97 dans Chrome (`cd tools/tests && npm test`) ; nouveaux drapeaux comparés un par un
aux anciens, et affichés dans Chrome, Firefox et WebKit (le moteur de Safari).

**Non vérifié** : un vrai iPad, un vrai téléphone (clavier à l'écran), un vrai TBI, un vrai lecteur d'écran.

**Prochaine action** : essayer le site sur de vrais appareils. Une nouvelle tâche part d'une branche tirée de `origin/dev`.
