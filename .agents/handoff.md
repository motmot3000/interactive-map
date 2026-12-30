# Note de reprise

**Objectif** : corriger tous les défauts relevés par l'audit du 2026-12-30 (code, interface, fonctionnement).

**Branche** : `fix/audit-bugs`, partie de `feat/clearer-interactions` (`e8f4077`), dans son propre dossier de travail
(`~/orca/workspaces/interactive-map/audit-bugs`). Rien n'est poussé ni fusionné : Thomas s'en charge.

**État** : terminé. Ce qui a changé est dans les messages de commit ; le fonctionnement dans `README.md` ; les règles de
design ajoutées (grandes lettres, 44 px sous le doigt, focus) dans `DESIGN.md`. Version des pages : `?v=2.2`.

**Vérifié** : `cd tools/tests && npm test` dans Chrome, 97 tests sur 97, plusieurs fois et sur une machine saturée ; lettres
deux fois plus grandes dans Chrome et Firefox ; `build.mjs` redonne les mêmes tracés et `sources.mjs` retélécharge les
mêmes fichiers. La même suite, lancée à la main dans les navigateurs de test de Playwright : Firefox 91 sur 97, WebKit 89
sur 97. Aucun de ces échecs n'est un défaut du site : six tests se servent d'outils propres à Chrome (pincement, tirage du
carnet, taille des lettres) ; dans WebKit s'ajoutent le contraste élevé de Windows, qui n'y existe pas, et un test qui
quitte la recherche en touchant un texte, ce qui n'y retire pas le curseur du champ.

**Non vérifié** : un vrai iPad, un vrai téléphone (clavier à l'écran), un vrai TBI, un vrai lecteur d'écran ; le pincement
et le tirage du carnet ailleurs que dans Chrome.

**À trancher par Thomas** : l'origine des 26 armoiries cantonales (`maps/suisse/drapeaux/`), qui n'ont ni source ni licence
dans le dépôt.

**Prochaine action** : Thomas fusionne `fix/audit-bugs`, essaie, puis la branche va dans `dev`, puis `dev` dans `main`
(Thomas seul). À chaque changement de script ou de style, changer le numéro `?v=` des pages (README, « Avant une mise en
ligne »).
