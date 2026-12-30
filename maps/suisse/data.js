/*
 * Map of Switzerland: 26 cantons (2026 boundaries, Moutier in Jura). The meaning of each setting is explained in
 * README.md ("Ajouter une carte").
 *
 * Population: FSO, STATPOP, on 2025-12-31 (final results of 2026-08-20).
 * Area: FSO, land use statistics (2026 regions). Collected on 2026-11-24.
 */
window.ATLAS_MAP = {
  id: 'suisse',
  title: 'Suisse',
  noun: { one: 'canton', many: 'cantons', search: 'Canton ou chef-lieu', neighbors: 'Cantons voisins' },
  labels: { short: 'code' },
  sort: 'name',
  maxZoom: 10,
  flags: 'drapeaux/',
  questions: [
    { id: 'canton', label: 'Cantons', lead: 'Trouve', prompt: 'name' },
    { id: 'chef-lieu', label: 'Chefs-lieux', lead: 'Canton du chef-lieu', prompt: 'capital', recall: 'chef-lieu' },
    { id: 'drapeau', label: 'Drapeaux', lead: 'Canton de ce drapeau', prompt: 'flag' },
  ],
  facts: [
    { key: 'capital', label: 'Chef-lieu' },
    { key: 'joined', label: 'Dans la Confédération' },
    { key: 'population', label: 'Population', format: 'population' },
    { key: 'area', label: 'Superficie', format: 'area' },
    { key: 'languages', label: 'Langues officielles', wide: true },
  ],
  sources: 'Sources&nbsp;: Office fédéral de la statistique (population au 31.12.2025, superficie). Fond de carte&nbsp;: OFS et swisstopo (limites généralisées 2026), Natural Earth.',
  regions: {
    "AR": { name: "Appenzell Rhodes-Extérieures", official: "Canton d'Appenzell Rhodes-Extérieures", capital: "Herisau", population: 57221, populationYear: 2025, area: 243, languages: "Allemand", joined: 1513, flag: "ar.webp", square: true, note: "1513 : entrée d'Appenzell, divisé en 1597 en Rhodes-Extérieures et Rhodes-Intérieures. La Constitution cantonale ne fixe pas de chef-lieu : Herisau est le siège du gouvernement et du parlement, Trogen celui du Tribunal supérieur." },
    "AI": { name: "Appenzell Rhodes-Intérieures", official: "Canton d'Appenzell Rhodes-Intérieures", capital: "Appenzell", population: 16890, populationYear: 2025, area: 172, languages: "Allemand", joined: 1513, flag: "ai.webp", square: true, note: "1513 : entrée d'Appenzell, divisé en 1597 en Rhodes-Extérieures et Rhodes-Intérieures." },
    "AG": { name: "Argovie", official: "Canton d'Argovie", capital: "Aarau", population: 743768, populationYear: 2025, area: 1404, languages: "Allemand", joined: 1803, flag: "ag.webp", square: true },
    "BL": { name: "Bâle-Campagne", official: "Canton de Bâle-Campagne", capital: "Liestal", population: 303872, populationYear: 2025, area: 518, languages: "Allemand", joined: 1501, flag: "bl.webp", square: true, note: "1501 : entrée de Bâle ; le canton a été divisé en Bâle-Ville et Bâle-Campagne en 1833." },
    "BS": { name: "Bâle-Ville", official: "Canton de Bâle-Ville", capital: "Bâle", population: 204157, populationYear: 2025, area: 37, languages: "Allemand", joined: 1501, flag: "bs.webp", square: true, note: "1501 : entrée de Bâle ; le canton a été divisé en Bâle-Ville et Bâle-Campagne en 1833." },
    "BE": { name: "Berne", official: "Canton de Berne", capital: "Berne", population: 1069074, populationYear: 2025, area: 5939, languages: "Allemand, français", joined: 1353, flag: "be.webp", square: true, note: "Depuis le 1er janvier 2026, Moutier fait partie du Jura : population au 31.12.2025 et superficie données dans les limites de 2026, Moutier exclue. Chiffres OFS dans les limites de 2025 : 1 076 127 hab. et 5 958 km²." },
    "FR": { name: "Fribourg", official: "Canton de Fribourg", capital: "Fribourg", population: 350918, populationYear: 2025, area: 1672, languages: "Français, allemand", joined: 1481, flag: "fr.webp", square: true },
    "GE": { name: "Genève", official: "République et canton de Genève", capital: "Genève", population: 537084, populationYear: 2025, area: 282, languages: "Français", joined: 1815, flag: "ge.webp", square: true },
    "GL": { name: "Glaris", official: "Canton de Glaris", capital: "Glaris", population: 42451, populationYear: 2025, area: 685, languages: "Allemand", joined: 1352, flag: "gl.webp", square: true },
    "GR": { name: "Grisons", official: "Canton des Grisons", capital: "Coire", population: 207400, populationYear: 2025, area: 7105, languages: "Allemand, romanche, italien", joined: 1803, flag: "gr.webp", square: true },
    "JU": { name: "Jura", official: "République et Canton du Jura", capital: "Delémont", population: 82231, populationYear: 2025, area: 858, languages: "Français", joined: 1979, flag: "ju.webp", square: true, note: "Canton créé le 1er janvier 1979 (séparé du canton de Berne). Moutier l'a rejoint le 1er janvier 2026 : population au 31.12.2025 et superficie données dans les limites de 2026, Moutier comprise (7 053 hab.). Chiffres OFS dans les limites de 2025 : 75 178 hab. et 839 km²." },
    "LU": { name: "Lucerne", official: "Canton de Lucerne", capital: "Lucerne", population: 441500, populationYear: 2025, area: 1493, languages: "Allemand", joined: 1332, flag: "lu.webp", square: true },
    "NE": { name: "Neuchâtel", official: "République et Canton de Neuchâtel", capital: "Neuchâtel", population: 180365, populationYear: 2025, area: 802, languages: "Français", joined: 1815, flag: "ne.webp", square: true, note: "Canton suisse depuis 1815, mais principauté du roi de Prusse jusqu'à la révolution de 1848 (renonciation de la Prusse en 1857)." },
    "NW": { name: "Nidwald", official: "Canton de Nidwald", capital: "Stans", population: 45664, populationYear: 2025, area: 276, languages: "Allemand", joined: 1291, flag: "nw.webp", square: true, note: "Canton fondateur : entré en 1291 avec Obwald sous le nom d'Unterwald." },
    "OW": { name: "Obwald", official: "Canton d'Obwald", capital: "Sarnen", population: 39879, populationYear: 2025, area: 491, languages: "Allemand", joined: 1291, flag: "ow.webp", square: true, note: "Canton fondateur : entré en 1291 avec Nidwald sous le nom d'Unterwald." },
    "SG": { name: "Saint-Gall", official: "Canton de Saint-Gall", capital: "Saint-Gall", population: 544040, populationYear: 2025, area: 2028, languages: "Allemand", joined: 1803, flag: "sg.webp", square: true },
    "SH": { name: "Schaffhouse", official: "Canton de Schaffhouse", capital: "Schaffhouse", population: 90087, populationYear: 2025, area: 298, languages: "Allemand", joined: 1501, flag: "sh.webp", square: true },
    "SZ": { name: "Schwytz", official: "Canton de Schwyz", capital: "Schwytz", population: 170072, populationYear: 2025, area: 908, languages: "Allemand", joined: 1291, flag: "sz.webp", square: true, note: "Canton fondateur (pacte de 1291). La Constitution fédérale écrit « Schwyz » ; « Schwytz » est la forme française traditionnelle." },
    "SO": { name: "Soleure", official: "Canton de Soleure", capital: "Soleure", population: 291583, populationYear: 2025, area: 790, languages: "Allemand", joined: 1481, flag: "so.webp", square: true },
    "TI": { name: "Tessin", official: "République et Canton du Tessin", capital: "Bellinzone", population: 359783, populationYear: 2025, area: 2812, languages: "Italien", joined: 1803, flag: "ti.webp", square: true },
    "TG": { name: "Thurgovie", official: "Canton de Thurgovie", capital: "Frauenfeld", population: 302806, populationYear: 2025, area: 994, languages: "Allemand", joined: 1803, flag: "tg.webp", square: true },
    "UR": { name: "Uri", official: "Canton d'Uri", capital: "Altdorf", population: 38581, populationYear: 2025, area: 1076, languages: "Allemand", joined: 1291, flag: "ur.webp", square: true, note: "Canton fondateur (pacte de 1291)." },
    "VS": { name: "Valais", official: "Canton du Valais", capital: "Sion", population: 376113, populationYear: 2025, area: 5225, languages: "Français, allemand", joined: 1815, flag: "vs.webp", square: true },
    "VD": { name: "Vaud", official: "Canton de Vaud", capital: "Lausanne", population: 863650, populationYear: 2025, area: 3212, languages: "Français", joined: 1803, flag: "vd.webp", square: true },
    "ZG": { name: "Zoug", official: "Canton de Zoug", capital: "Zoug", population: 135018, populationYear: 2025, area: 239, languages: "Allemand", joined: 1352, flag: "zg.webp", square: true },
    "ZH": { name: "Zurich", official: "Canton de Zurich", capital: "Zurich", population: 1632918, populationYear: 2025, area: 1729, languages: "Allemand", joined: 1351, flag: "zh.webp", square: true },
  },
};
