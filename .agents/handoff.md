# Note de reprise

**Objectif** : un code rangé et facile à lire, un GitHub court et clair, une licence ouverte (demande de Thomas,
2026-12-31).

**Branches** : `main` (version en ligne) et `dev`, au même commit. Aucun travail en cours. Version des pages : `?v=2.3`.

**Ce que la 2.3 change** : scripts et styles rangés par rôle (`README.md`, « S'y retrouver dans le code »), données des
cartes lisibles, outil des fonds découpé en petits fichiers, licence MIT à la place de PolyForm Noncommercial. Pour les
élèves, rien ne change, sauf la mention de licence en pied de page. Version précédente : `bdf1903` (2.2).

**Vérifié le 2026-12-31** : 97 tests sur 97 dans Chrome (`cd tools/tests && npm test`) ; mêmes écrans et mêmes styles que
la 2.2 sur dix tailles d'écran ; fonds de carte régénérés à l'octet près ; site ouvert depuis le disque sans erreur.

**Non vérifié** : un vrai iPad, un vrai téléphone (clavier à l'écran), un vrai TBI, un vrai lecteur d'écran.

**À trancher par Thomas** : l'origine des 26 armoiries cantonales (`maps/suisse/drapeaux/`), sans source ni licence dans le
dépôt ; le README les met hors licence MIT.

**Prochaine action** : essayer le site sur de vrais appareils. Une nouvelle tâche part d'une branche tirée de `origin/dev`.
