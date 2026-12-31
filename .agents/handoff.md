# Note de reprise

**Objectif** : une app plus simple et plus claire, sans changer les options ni le style, puis la correction de tous les
défauts relevés par l'audit du 2026-12-30 (code, interface, fonctionnement).

**Branche** : aucun travail en cours. `dev` et `main` portent la version 2.2 depuis le 2026-12-31 ; Thomas a demandé le
passage dans `main` et la mise en ligne. Version précédente : `f065073` (2.0).

**État** : terminé. Ce qui a changé est dans les messages de commit ; le fonctionnement et l'organisation du code dans
`README.md` ; les règles de design dans `DESIGN.md`. Version des pages : `?v=2.2`.

**Vérifié** : `cd tools/tests && npm test` dans Chrome, 97 tests sur 97, relancés le 2026-12-31 sur cette version ;
lettres deux fois plus grandes dans Chrome et Firefox ; `build.mjs` redonne les mêmes tracés et `sources.mjs`
retélécharge les mêmes fichiers. Le 2026-12-30, la même suite lancée à la main dans les navigateurs de test de
Playwright : Firefox 91 sur 97, WebKit 89 sur 97. Aucun de ces échecs n'est un défaut du site : ces tests se servent
d'outils propres à Chrome ou de réglages qui n'existent pas dans WebKit.

**Non vérifié** : un vrai iPad, un vrai téléphone (clavier à l'écran), un vrai TBI, un vrai lecteur d'écran ; le pincement
et le tirage du carnet ailleurs que dans Chrome.

**À trancher par Thomas** : l'origine des 26 armoiries cantonales (`maps/suisse/drapeaux/`), qui n'ont ni source ni licence
dans le dépôt.

**Prochaine action** : essayer le site sur de vrais appareils. Une nouvelle tâche part d'une branche tirée de
`origin/dev`. À chaque changement de script ou de style, changer le numéro `?v=` des pages (README, « Avant une mise en
ligne »).
