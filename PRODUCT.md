# Product

<!-- impeccable:product-schema 1 -->

> À qui s'adresse l'application, à quoi elle sert et ce qu'elle doit garder. Le style visuel est décrit dans
> [DESIGN.md](DESIGN.md).

## Platform

web

## Users

- **Élèves de 9 à 15 ans** (primaire et secondaire, Suisse romande et France) qui révisent la géographie : en classe
  sur le TBI projeté, ou seuls sur ordinateur, tablette ou téléphone.
- **Enseignants** qui projettent la carte au TBI, la montrent avec ou sans les noms, puis lancent un quiz pour la
  classe.
- **Écoles, éditeurs et porteurs de projets éducatifs** qui découvrent l'application et veulent voir vite ce qu'elle
  apporte.

## Product Purpose

Remplacer la liste de pays ou de cantons à mémoriser par une carte qui se joue : on explore un territoire (nom, chef-lieu,
drapeau, chiffres clés), puis on se teste en retrouvant chaque région sur la carte, avec une correction immédiate qui
montre où était la bonne réponse. Réussir, c'est situer sans hésiter les pays d'Europe, les cantons suisses et les
départements français.

## Positioning

Une même mécanique de jeu pour toutes les cartes : navigation fluide dans la carte (zoom, déplacement, recentrage),
mode exploration, quiz chronométré avec correction sur la carte et reprise des erreurs. Gratuit, sans compte, sans
publicité, conçu par un enseignant pour la classe et le TBI.

## Operating Context

- Projection au TBI dans une salle éclairée : grands caractères, contrastes forts, cibles larges, plein écran utile.
- Usage individuel sur Chromebook, iPad ou téléphone : tactile, pincement pour zoomer, une main.
- Démonstration sur ordinateur portable : la première impression compte.

## Capabilities and Constraints

- Site statique HTML, CSS et JavaScript, sans build ni dépendance : un simple serveur de fichiers suffit.
- Cartes en SVG (chemins identifiés par code) ; une carte = un dossier dans `maps/`.
- Cartes : Europe (pays), Suisse (26 cantons), France (96 départements de métropole). La carte du monde viendra plus
  tard ; le moteur de navigation doit déjà la supporter.
- Données en français, langue unique de l'interface.
- Les scores restent dans le navigateur (`localStorage`) ; aucune donnée personnelle n'est collectée.

## Brand Commitments

- Nom : « Cartes interactives », domaine `cartes-interactives.lecagibi.ch`.
- Signature « Conçu et propulsé par Le Cagibi » avec le logo existant (`assets/img/logo-le-cagibi.png`), et la mention
  « code libre, licence MIT », avec un lien vers le code.
- Navigation : on choisit son niveau de zoom et on se déplace de région en région, sans à-coups. L'interface reste
  moderne, épurée et claire.
- Monde visuel : un carnet d'explorateur au temps des grandes découvertes, ludique et fait pour apprendre. Ses images
  signature viennent de la première version : la carte ancienne sur parchemin en tête et en pied de page, la carte du
  monde pixelisée en fond de page, l'encre bleu marine et le doré. D'autres images d'exploration peuvent s'y ajouter
  (gravures du domaine public).
- Bandeaux de carte ancienne courts, en tête et en pied de page. L'accueil se limite à un message de bienvenue et sa
  description, suivis des cartes (ni carte jouable, ni mention de nouveauté).

## Evidence on Hand

- Données réelles : pays d'Europe (`maps/europe`), cantons suisses (`maps/suisse`), 96 départements (`maps/france`),
  avec sources dans chaque `data.js`.
- Images de la première version : la carte ancienne sur parchemin (`assets/img/carte-ancienne*.webp`) et la carte du
  monde pixelisée (`assets/img/fond-carte-pixel.webp`).
- Aucun témoignage, chiffre d'usage ou résultat pédagogique mesuré : ne pas en inventer.

## Product Principles

1. La carte est l'interface : tout se fait sur elle, le reste s'efface.
2. Chaque clic reçoit une réponse visible, et chaque erreur montre la bonne réponse sur la carte.
3. Lisible au fond de la classe comme sur un téléphone.
4. Un seul système pour toutes les cartes : ce qu'on apprend sur l'Europe sert en Suisse, en France et demain dans le
   monde.
5. Ludique et chaleureux, dans le monde de l'explorateur, sans jamais gêner la lecture de la carte ni la correction.

## Accessibility & Inclusion

- WCAG 2.2 AA visé : contrastes, focus visible, cibles d'au moins 44 px, `prefers-reduced-motion` respecté.
- Correction jamais portée par la couleur seule (icône, texte, motif hachuré).
- Clavier : recherche des régions, boutons de navigation nommés, zoom et déplacement au clavier quand la carte a le
  focus.
