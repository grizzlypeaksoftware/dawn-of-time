/* Dawn of Time — static game data: terrain, resources, technologies, units,
   buildings, wonders, civilizations. No DOM access; loads in browser or node. */
(function (D) {
  'use strict';

  D.START_YEAR = 3000;
  D.END_YEAR = 1177;
  D.SEA_PEOPLES_YEAR = 1250;

  // Years (BCE) count down. Turn length shortens as history accelerates.
  D.nextYear = function (y) {
    if (y > 2000) return y - 25;
    if (y > 1550) return y - 15;
    if (y > 1250) return y - 10;
    if (y <= D.END_YEAR) return y - 5;          // only reached when the player rules on after the end
    return Math.max(D.END_YEAR, y - 3);
  };

  D.eraOf = function (y) {
    if (y > 2000) return { key: 'eba', name: 'Early Bronze Age' };
    if (y > 1550) return { key: 'mba', name: 'Middle Bronze Age' };
    if (y > 1200) return { key: 'lba', name: 'Late Bronze Age' };
    if (y < D.END_YEAR) return { key: 'iron', name: 'The Iron Age' };
    return { key: 'collapse', name: 'The Collapse' };
  };

  // ---------------------------------------------------------------- terrain
  D.TERRAIN = {
    sea:    { name: 'Open Sea',    food: 1, prod: 0, trade: 2, move: 1, def: 0,    water: true },
    coast:  { name: 'Coast',       food: 1, prod: 0, trade: 2, move: 1, def: 0,    water: true },
    lake:   { name: 'Lake',        food: 2, prod: 0, trade: 2, move: 1, def: 0,    water: true },
    grass:  { name: 'Grassland',   food: 2, prod: 1, trade: 0, move: 1, def: 0 },
    plains: { name: 'Plains',      food: 1, prod: 2, trade: 0, move: 1, def: 0 },
    flood:  { name: 'Flood Plain', food: 3, prod: 1, trade: 0, move: 1, def: 0 },
    desert: { name: 'Desert',      food: 0, prod: 1, trade: 0, move: 1, def: 0 },
    hills:  { name: 'Hills',       food: 1, prod: 1, trade: 0, move: 2, def: 0.5 },
    mount:  { name: 'Mountains',   food: 0, prod: 1, trade: 0, move: 3, def: 1.0 },
    forest: { name: 'Forest',      food: 1, prod: 2, trade: 0, move: 2, def: 0.25 },
    marsh:  { name: 'Marsh',       food: 1, prod: 0, trade: 0, move: 2, def: 0 }
  };

  // ---------------------------------------------------------------- resources
  // kind: bonus | strategic | luxury.  reveal: tech needed to see it.
  D.RES = {
    wheat:   { name: 'Wheat',       kind: 'bonus',     food: 2, prod: 0, trade: 0, color: '#e8c94a' },
    fish:    { name: 'Fish',        kind: 'bonus',     food: 2, prod: 0, trade: 0, color: '#bfe6f2' },
    cattle:  { name: 'Cattle',      kind: 'bonus',     food: 1, prod: 1, trade: 0, color: '#b98b5e' },
    dates:   { name: 'Date Palms',  kind: 'bonus',     food: 2, prod: 0, trade: 1, color: '#7fae3c' },
    copper:  { name: 'Copper',      kind: 'strategic', food: 0, prod: 1, trade: 1, color: '#d9793a', reveal: 'copper' },
    tin:     { name: 'Tin',         kind: 'strategic', food: 0, prod: 1, trade: 2, color: '#cfd6dc', reveal: 'bronze' },
    horses:  { name: 'Horses',      kind: 'strategic', food: 0, prod: 1, trade: 0, color: '#8a5a2b', reveal: 'horses' },
    gold:    { name: 'Gold',        kind: 'luxury',    food: 0, prod: 0, trade: 3, color: '#ffd84a' },
    cedar:   { name: 'Cedar',       kind: 'luxury',    food: 0, prod: 2, trade: 1, color: '#2f7d4f' },
    lapis:   { name: 'Lapis Lazuli',kind: 'luxury',    food: 0, prod: 0, trade: 3, color: '#3a5fd9' },
    incense: { name: 'Incense',     kind: 'luxury',    food: 0, prod: 0, trade: 2, color: '#e3b7e8' },
    purple:  { name: 'Purple Dye',  kind: 'luxury',    food: 0, prod: 0, trade: 3, color: '#a23bd1' },
    wine:    { name: 'Wine',        kind: 'luxury',    food: 1, prod: 0, trade: 1, color: '#b0305a' },
    olive:   { name: 'Olive Oil',   kind: 'luxury',    food: 1, prod: 0, trade: 1, color: '#9aa53a' },
    ivory:   { name: 'Ivory',       kind: 'luxury',    food: 0, prod: 1, trade: 2, color: '#f4efe0' }
  };

  // ---------------------------------------------------------------- technologies
  D.TECH_COST_MULT = 1.0;
  D.TECHS = {
    agriculture: { name: 'Agriculture',        tier: 0, req: [], desc: 'The first farmers. Known to all peoples at the dawn of time.' },
    pottery:     { name: 'Pottery',            tier: 1, req: ['agriculture'], desc: 'Fired clay vessels store the harvest. Allows the Granary.' },
    animal:      { name: 'Animal Husbandry',   tier: 1, req: ['agriculture'], desc: 'Herds of sheep, goats and cattle. Leads to the wheel and the horse.' },
    masonry:     { name: 'Masonry',            tier: 1, req: [], desc: 'Dressed stone and mudbrick. Allows City Walls and the Great Pyramid.' },
    copper:      { name: 'Copper Working',     tier: 1, req: [], desc: 'The first metal. Reveals Copper; allows Spearmen, Barracks and mines.' },
    ceremonial:  { name: 'Ceremonial Burial',  tier: 1, req: [], desc: 'The dead are honoured and the gods are housed. Allows the Temple.' },
    archery:     { name: 'Archery',            tier: 1, req: [], desc: 'The self bow. Allows Archers.' },
    irrigation:  { name: 'Irrigation',         tier: 2, req: ['pottery'], desc: 'Canals carry the river to the fields. Workers may irrigate.' },
    writing:     { name: 'Writing',            tier: 2, req: ['pottery'], desc: 'Marks pressed into clay become memory. Allows the Scribal School.' },
    wheel:       { name: 'The Wheel',          tier: 2, req: ['animal'], desc: 'Carts and wagons. Workers may build roads.' },
    sailing:     { name: 'Sailing',            tier: 2, req: ['pottery'], desc: 'Units may embark along the coast. Allows Galleys and the Harbor.' },
    horses:      { name: 'Horse Taming',       tier: 2, req: ['animal'], desc: 'The horse comes down from the steppe. Reveals Horses.' },
    bronze:      { name: 'Bronze Working',     tier: 2, req: ['copper'], desc: 'Copper and tin alloyed. Reveals Tin; allows Axemen (needs Copper and Tin).' },
    mysticism:   { name: 'Mysticism',          tier: 3, req: ['ceremonial', 'writing'], desc: 'Priesthoods and omens. Allows the Great Ziggurat and the Sphinx.' },
    mathematics: { name: 'Mathematics',        tier: 3, req: ['writing', 'masonry'], desc: 'Base sixty, geometry and the measuring rope.' },
    codelaws:    { name: 'Code of Laws',       tier: 3, req: ['writing'], desc: 'Justice is written down. Allows the Courthouse and the Code of Hammurabi.' },
    chariotry:   { name: 'Chariotry',          tier: 3, req: ['wheel', 'horses', 'bronze'], desc: 'The spoked wheel and the war team. Allows Chariots (needs Horses).' },
    fortification:{ name: 'Fortification',     tier: 3, req: ['masonry', 'bronze'], desc: 'Cyclopean walls and gate towers. Allows the Walls of Troy.' },
    kingship:    { name: 'Kingship',           tier: 4, req: ['codelaws', 'ceremonial'], desc: 'Kingship descends from heaven. +1 content citizen in every city.' },
    astronomy:   { name: 'Astronomy',          tier: 4, req: ['mathematics', 'mysticism'], desc: 'The wandering stars are charted. Leads to Seafaring.' },
    trade:       { name: 'Trade',              tier: 4, req: ['codelaws', 'sailing'], desc: 'Merchants and caravans. Allows Markets, and Copper, Tin and Horses may be obtained from partners at peace.' },
    monumental:  { name: 'Monumental Architecture', tier: 4, req: ['mathematics', 'mysticism'], desc: 'Stone raised to the heavens. Allows Karnak, the Hanging Gardens and Abu Simbel.' },
    compbow:     { name: 'Composite Bow',      tier: 4, req: ['archery', 'chariotry'], desc: 'Horn, wood and sinew. Allows Composite Bowmen and Chariot Archers.' },
    military:    { name: 'Military Tradition', tier: 5, req: ['kingship', 'bronze'], desc: 'Standing armies and drilled ranks. Allows Shieldbearers and the Lion Gate.' },
    literature:  { name: 'Literature',         tier: 5, req: ['writing', 'kingship'], desc: 'Epics, hymns and king lists. Allows the Epic of Gilgamesh.' },
    seafaring:   { name: 'Seafaring',          tier: 5, req: ['sailing', 'astronomy'], desc: 'Out of sight of land. Units may cross open sea; allows Warships and the Palace of Knossos.' },
    diplomacy:   { name: 'Diplomacy',          tier: 6, req: ['trade', 'literature'], desc: 'The brotherhood of Great Kings. Rivals are slower to make war on you.' },
    iron:        { name: 'Iron Working',       tier: 6, req: ['military', 'trade'], desc: 'The metal of a new age. Allows Iron Swordsmen, who need no tin.' }
  };
  D.TECH_ORDER = Object.keys(D.TECHS);
  D.techCost = function (id) {
    var t = D.TECHS[id];
    return Math.round(14 * Math.pow(1 + t.tier, 1.65) * D.TECH_COST_MULT);
  };

  // ---------------------------------------------------------------- units
  // a/d/mv; cost in shields; tech (string or array); needs: 'bronze' | 'horses'
  // flags: settle, work, explore, naval, ocean, amphibious, civ (unique to), replaces
  D.UNITS = {
    settler:    { name: 'Settlers',          a: 0, d: 1, mv: 1, cost: 30, pop: 1, settle: true, icon: 'settler', desc: 'Founds a new city. Costs one citizen.' },
    worker:     { name: 'Workers',           a: 0, d: 1, mv: 1, cost: 20, work: true, icon: 'worker', desc: 'Irrigates, mines and builds roads.' },
    scout:      { name: 'Scout',             a: 0, d: 1, mv: 2, cost: 15, explore: true, icon: 'scout', desc: 'Fast explorer. Ignores terrain costs.' },
    warrior:    { name: 'Warrior',           a: 1, d: 1, mv: 1, cost: 10, icon: 'club', desc: 'Men with maces and clubs.' },
    archer:     { name: 'Archer',            a: 2, d: 1, mv: 1, cost: 20, tech: 'archery', icon: 'bow' },
    spearman:   { name: 'Spearman',          a: 1, d: 2, mv: 1, cost: 20, tech: 'copper', icon: 'spear' },
    axeman:     { name: 'Bronze Axeman',     a: 3, d: 2, mv: 1, cost: 30, tech: 'bronze', needs: 'bronze', icon: 'axe' },
    shieldbearer:{ name: 'Shieldbearer',     a: 2, d: 3, mv: 1, cost: 35, tech: 'military', needs: 'bronze', icon: 'shield' },
    chariot:    { name: 'Chariot',           a: 3, d: 1, mv: 2, cost: 30, tech: 'chariotry', needs: 'horses', icon: 'chariot' },
    comp_bowman:{ name: 'Composite Bowman',  a: 4, d: 2, mv: 1, cost: 40, tech: 'compbow', icon: 'bow' },
    chariot_archer: { name: 'Chariot Archer',a: 4, d: 2, mv: 2, cost: 50, tech: 'compbow', needs: 'horses', icon: 'chariot' },
    iron_sword: { name: 'Iron Swordsman',    a: 5, d: 3, mv: 1, cost: 45, tech: 'iron', icon: 'sword' },
    galley:     { name: 'Galley',            a: 1, d: 1, mv: 3, cost: 30, tech: 'sailing', naval: true, icon: 'ship', desc: 'Coastal warship. Preys on embarked troops.' },
    warship:    { name: 'Penteconter',       a: 3, d: 2, mv: 4, cost: 50, tech: 'seafaring', naval: true, ocean: true, icon: 'ship' },

    // unique units
    battle_wagon:    { name: 'Battle Wagon',        a: 2, d: 1, mv: 2, cost: 25, tech: 'wheel', civ: 'sumer', replaces: 'chariot', icon: 'chariot', desc: 'Sumerian onager-drawn war cart. Needs no horses.' },
    egyptian_chariot:{ name: 'Egyptian Chariot',    a: 3, d: 2, mv: 3, cost: 35, tech: 'chariotry', needs: 'horses', civ: 'egypt', replaces: 'chariot', icon: 'chariot' },
    elamite_archer:  { name: 'Elamite Archer',      a: 3, d: 1, mv: 1, cost: 20, tech: 'archery', civ: 'elam', replaces: 'archer', icon: 'bow' },
    minoan_galley:   { name: 'Minoan Galley',       a: 2, d: 2, mv: 4, cost: 30, tech: 'sailing', naval: true, ocean: true, civ: 'minoa', replaces: 'galley', icon: 'ship' },
    trojan_spearman: { name: 'Trojan Spearman',     a: 1, d: 3, mv: 1, cost: 22, tech: 'copper', civ: 'troy', replaces: 'spearman', icon: 'spear' },
    byblos_ship:     { name: 'Byblos Ship',         a: 1, d: 2, mv: 4, cost: 30, tech: 'sailing', naval: true, ocean: true, civ: 'canaan', replaces: 'galley', icon: 'ship' },
    tasety_archer:   { name: 'Ta-Seti Bowman',      a: 3, d: 2, mv: 1, cost: 25, tech: 'archery', civ: 'kerma', replaces: 'archer', icon: 'bow' },
    akkadian_archer: { name: 'Akkadian Bowman',     a: 4, d: 2, mv: 1, cost: 35, tech: 'archery', civ: 'akkad', replaces: 'comp_bowman', icon: 'bow' },
    assyrian_chariot:{ name: 'Assyrian Chariot',    a: 5, d: 2, mv: 2, cost: 50, tech: 'compbow', needs: 'horses', civ: 'assyria', replaces: 'chariot_archer', icon: 'chariot' },
    babylonian_bowman:{ name: 'Babylonian Bowman',  a: 4, d: 3, mv: 1, cost: 40, tech: 'compbow', civ: 'babylon', replaces: 'comp_bowman', icon: 'bow' },
    hittite_chariot: { name: 'Hittite Chariot',     a: 4, d: 3, mv: 2, cost: 40, tech: 'chariotry', needs: 'horses', civ: 'hatti', replaces: 'chariot', icon: 'chariot', desc: 'Heavy three-man chariot.' },
    mycenaean_warrior:{ name: 'Mycenaean Warrior',  a: 3, d: 4, mv: 1, cost: 38, tech: 'military', needs: 'bronze', civ: 'mycenae', replaces: 'shieldbearer', icon: 'shield', desc: 'Boar-tusk helm and tower shield.' },
    maryannu:        { name: 'Maryannu',            a: 5, d: 2, mv: 3, cost: 50, tech: 'compbow', civ: 'mitanni', replaces: 'chariot_archer', icon: 'chariot', desc: 'Noble chariot warriors of Mitanni.' },

    // raiders (never buildable)
    warband:   { name: 'Tribal Warband',   a: 1, d: 1, mv: 1, cost: 0, raider: true, icon: 'club' },
    horde:     { name: 'Gutian Horde',     a: 3, d: 2, mv: 2, cost: 0, raider: true, icon: 'axe' },
    amorite:   { name: 'Amorite Raiders',  a: 3, d: 2, mv: 1, cost: 0, raider: true, icon: 'spear' },
    hyksos:    { name: 'Hyksos Chariot',   a: 4, d: 2, mv: 2, cost: 0, raider: true, icon: 'chariot' },
    lukka:     { name: 'Lukka Pirates',    a: 3, d: 2, mv: 2, cost: 0, raider: true, amphibious: true, icon: 'ship' },
    sherden:   { name: 'Sherden Raiders',  a: 5, d: 3, mv: 2, cost: 0, raider: true, amphibious: true, icon: 'sword' },
    peleset:   { name: 'Peleset Warband',  a: 4, d: 4, mv: 2, cost: 0, raider: true, amphibious: true, icon: 'shield' }
  };

  // ---------------------------------------------------------------- buildings
  D.BUILDINGS = {
    palace:     { name: 'Palace',         cost: 100, upkeep: 0, culture: 2, desc: 'Seat of the king. Removes corruption nearby.' },
    granary:    { name: 'Granary',        cost: 40, upkeep: 1, tech: 'pottery', desc: 'Keeps half the food store when the city grows.' },
    temple:     { name: 'Temple',         cost: 30, upkeep: 1, culture: 1, tech: 'ceremonial', desc: '+2 content citizens. +1 culture.' },
    walls:      { name: 'City Walls',     cost: 40, upkeep: 0, tech: 'masonry', desc: '+100% defence.' },
    barracks:   { name: 'Barracks',       cost: 30, upkeep: 1, tech: 'copper', desc: 'New land units are veterans; units heal fully.' },
    school:     { name: 'Scribal School', cost: 60, upkeep: 1, culture: 1, tech: 'writing', desc: '+50% science. +1 culture. The "tablet house".' },
    harbor:     { name: 'Harbor',         cost: 50, upkeep: 1, tech: 'sailing', coastal: true, desc: '+1 food from water tiles.' },
    courthouse: { name: 'Courthouse',     cost: 50, upkeep: 1, tech: 'codelaws', desc: 'Halves corruption. +1 content citizen.' },
    market:     { name: 'Marketplace',    cost: 60, upkeep: 0, tech: 'trade', desc: '+50% gold. +1 content citizen.' }
  };

  // ---------------------------------------------------------------- wonders
  D.WONDERS = {
    pyramids:  { name: 'Great Pyramid',            cost: 200, tech: 'masonry',    desc: '+25% production in this city.', lore: 'A mountain of stone for a god-king\'s eternity.' },
    ziggurat:  { name: 'Great Ziggurat of Ur',     cost: 160, tech: 'mysticism',  desc: '+3 science and +3 culture in this city.', lore: 'A stairway on which the moon-god may descend.' },
    sphinx:    { name: 'Great Sphinx',             cost: 180, tech: 'mysticism',  desc: '+1 content citizen in every city.', lore: 'The lion with a king\'s face watches the sunrise.' },
    hammurabi: { name: 'Code of Hammurabi',        cost: 220, tech: 'codelaws',   desc: 'Corruption halved in every city.', lore: '"That the strong might not oppress the weak."' },
    troywalls: { name: 'Walls of Troy',            cost: 200, tech: 'fortification', desc: 'Every city defends as if walled.', lore: 'Sloping limestone that no ram has ever breached.' },
    gilgamesh: { name: 'Epic of Gilgamesh',        cost: 220, tech: 'literature', desc: '+2 science in every city.', lore: '"He who saw the Deep, the foundation of the land."' },
    liongate:  { name: 'Lion Gate',                cost: 240, tech: 'military',   desc: 'New land units are veterans.', lore: 'Two lions rear above the road into the citadel.' },
    gardens:   { name: 'Hanging Gardens',          cost: 260, tech: 'monumental', desc: '+1 food in every city.', lore: 'Terraces of green above the dust of the plain.' },
    karnak:    { name: 'Temple of Karnak',         cost: 300, tech: 'monumental', desc: '+3 content citizens and +3 culture in this city.', lore: 'A forest of columns, each as wide as a house.' },
    ugarit:    { name: 'Great Emporium',           cost: 280, tech: 'trade',      desc: 'Bronze is always available. +50% gold in this city.', lore: 'Every tongue of the world is spoken on its quays.' },
    knossos:   { name: 'Palace of Knossos',        cost: 250, tech: 'seafaring',  desc: '+1 trade from worked water tiles. Embarked units move faster.', lore: 'A labyrinth of painted halls with no walls to guard it.' },
    abusimbel: { name: 'Abu Simbel',               cost: 320, tech: 'monumental', desc: '+2 culture in every city.', lore: 'Four seated colossi stare down the southern river.' }
  };

  // ---------------------------------------------------------------- civilizations
  // capital: [lon, lat]. start: year BCE the civ appears. playable: present at 3000 BCE.
  D.CIVS = [
    { key: 'sumer', name: 'Sumer', adj: 'Sumerian', leader: 'Gilgamesh', title: 'Lugal of Uruk', color: '#e0a526', ink: '#3b2500',
      capital: [45.64, 31.32], start: 3000, playable: true, techs: ['pottery'],
      trait: 'Cradle of Writing', traitDesc: '+25% science. Begins with Pottery. Battle Wagons need no horses.',
      blurb: 'Between the Tigris and the Euphrates, the Sumerians built the world\'s first cities and pressed the first writing into clay. Their land is rich in grain but has no metal: tin for their bronze must come from far away.',
      cities: ['Uruk', 'Ur', 'Lagash', 'Eridu', 'Nippur', 'Umma', 'Kish', 'Shuruppak', 'Larsa', 'Isin', 'Adab', 'Girsu', 'Bad-tibira', 'Zabalam', 'Sippar'],
      ai: { aggression: 0.35, expand: 0.7, wonder: 0.6 } },
    { key: 'egypt', name: 'Egypt', adj: 'Egyptian', leader: 'Narmer', title: 'Lord of the Two Lands', color: '#f2e2a0', ink: '#5a3d00',
      capital: [31.25, 29.85], start: 3000, playable: true, techs: ['masonry'],
      trait: 'Gift of the Nile', traitDesc: '+25% production on wonders. Begins with Masonry. Swift Egyptian Chariots.',
      blurb: 'A ribbon of black earth through the red desert. Sheltered, rich, and patient — the kingdom most likely to outlast the storm.',
      cities: ['Memphis', 'Thebes', 'Abydos', 'Heliopolis', 'Nekhen', 'Elephantine', 'Buto', 'Herakleopolis', 'Sais', 'Bubastis', 'Hermopolis', 'Dendera', 'Coptos', 'Avaris', 'Tanis', 'Akhetaten', 'Pi-Ramesses'],
      ai: { aggression: 0.3, expand: 0.6, wonder: 0.9 } },
    { key: 'elam', name: 'Elam', adj: 'Elamite', leader: 'Puzur-Inshushinak', title: 'King of Awan', color: '#c2452d', ink: '#fff2e0',
      capital: [48.25, 32.19], start: 3000, playable: true, techs: ['archery'],
      trait: 'Highland Kingdom', traitDesc: '+1 production from hills and mountains. Begins with Archery. Deadly Elamite Archers.',
      blurb: 'Susa in the lowlands, Anshan in the mountains. Gatekeepers of the tin and lapis roads from the east.',
      cities: ['Susa', 'Anshan', 'Awan', 'Shimashki', 'Madaktu', 'Kabnak', 'Dur-Untash', 'Liyan', 'Huhnur', 'Hidalu', 'Marhashi', 'Bashime'],
      ai: { aggression: 0.5, expand: 0.6, wonder: 0.3 } },
    { key: 'minoa', name: 'Minoan Crete', adj: 'Minoan', leader: 'Minos', title: 'Priest-King of Knossos', color: '#3cc0c9', ink: '#062a30',
      capital: [25.16, 35.30], start: 3000, playable: true, techs: ['pottery', 'sailing'],
      trait: 'Thalassocracy', traitDesc: 'Begins with Sailing. +1 trade from worked water tiles. Ocean-going Minoan Galleys.',
      blurb: 'An island of palaces without walls, ruling the sea lanes. But the earth here shakes, and a mountain smoulders to the north.',
      cities: ['Knossos', 'Phaistos', 'Malia', 'Zakros', 'Kydonia', 'Akrotiri', 'Gournia', 'Palaikastro', 'Kommos', 'Phylakopi', 'Hagia Triada', 'Ialysos', 'Miletos'],
      ai: { aggression: 0.15, expand: 0.7, wonder: 0.6 } },
    { key: 'troy', name: 'Troy', adj: 'Trojan', leader: 'Dardanos', title: 'King of Wilusa', color: '#8e6fd6', ink: '#fff',
      capital: [26.24, 39.96], start: 3000, playable: true, techs: ['masonry'],
      trait: 'Windy Citadel', traitDesc: 'City Walls cost half. Begins with Masonry. Stubborn Trojan Spearmen.',
      blurb: 'A fortress at the mouth of the straits, growing rich on every ship that waits for the wind. Raiders from the west will come first for you.',
      cities: ['Wilusa', 'Dardania', 'Lazpa', 'Thymbra', 'Lyrnessos', 'Chryse', 'Zeleia', 'Larisa', 'Abydos-on-Straits', 'Apasa', 'Seha', 'Millawanda'],
      ai: { aggression: 0.3, expand: 0.6, wonder: 0.4 } },
    { key: 'canaan', name: 'Canaan', adj: 'Canaanite', leader: 'Rib-Hadda', title: 'Prince of Byblos', color: '#b23bc4', ink: '#fff',
      capital: [35.65, 34.12], start: 3000, playable: true, techs: ['pottery'],
      trait: 'Merchant Princes', traitDesc: '+25% gold. Begins with Pottery. Ocean-going Byblos Ships.',
      blurb: 'Cedar, purple and glass. The crossroads between every great power — which makes every great power your neighbour.',
      cities: ['Byblos', 'Sidon', 'Tyre', 'Ugarit', 'Hazor', 'Megiddo', 'Jericho', 'Ashkelon', 'Qatna', 'Kadesh', 'Arwad', 'Damascus', 'Shechem', 'Lachish', 'Gaza'],
      ai: { aggression: 0.2, expand: 0.6, wonder: 0.4 } },
    { key: 'kerma', name: 'Kerma', adj: 'Kushite', leader: 'Nedjeh', title: 'Ruler of Kush', color: '#3f8f3a', ink: '#fff',
      capital: [30.40, 19.60], start: 3000, playable: true, techs: ['archery'],
      trait: 'Land of the Bow', traitDesc: '+2 gold in every city. Begins with Archery. Feared Ta-Seti Bowmen.',
      blurb: 'Up the cataracts, a kingdom of gold, ivory and archers. Far from the sea — and far from the Sea Peoples.',
      cities: ['Kerma', 'Sai', 'Napata', 'Kawa', 'Tombos', 'Soleb', 'Sedeinga', 'Semna', 'Meroe', 'Dokki Gel', 'Sanam', 'Kurru'],
      ai: { aggression: 0.35, expand: 0.5, wonder: 0.3 } },

    // ---- civilizations that emerge later (AI only) ----
    { key: 'akkad', name: 'Akkad', adj: 'Akkadian', leader: 'Sargon', title: 'King of the Four Quarters', color: '#3e63c9', ink: '#fff',
      capital: [44.30, 33.10], start: 2334, techs: [],
      trait: 'First Empire', traitDesc: 'New units are veterans.',
      cities: ['Agade', 'Sippar', 'Kutha', 'Eshnunna', 'Tutub', 'Marad', 'Dilbat', 'Der', 'Gasur', 'Rapiqum'],
      ai: { aggression: 0.9, expand: 0.7, wonder: 0.2 },
      rise: 'A cupbearer of Kish has seized a throne and built a new capital at Agade. They say Sargon had no father, that he was set adrift on the river in a basket of reeds. Now he washes his weapons in the Lower Sea and calls himself King of the Four Quarters. The world has never seen an empire. It is about to.' },
    { key: 'assyria', name: 'Assyria', adj: 'Assyrian', leader: 'Puzur-Ashur', title: 'Vice-regent of Ashur', color: '#7d1f1f', ink: '#ffe9c2',
      capital: [43.26, 35.46], start: 2025, techs: [],
      trait: 'Merchants of Ashur', traitDesc: '+15% attack.',
      cities: ['Assur', 'Nineveh', 'Arbela', 'Kalhu', 'Ekallatum', 'Shubat-Enlil', 'Tarbisu', 'Kar-Tukulti-Ninurta', 'Kilizu', 'Kanesh-Karum'],
      ai: { aggression: 0.75, expand: 0.7, wonder: 0.3 },
      rise: 'On a bluff above the Tigris, the city of Assur has thrown off its overlords. Its donkey caravans carry tin and textiles a thousand miles into Anatolia and come home heavy with silver. For now the Assyrians are merchants. Their god, however, has larger ambitions.' },
    { key: 'babylon', name: 'Babylon', adj: 'Babylonian', leader: 'Hammurabi', title: 'King of Justice', color: '#2a9d8f', ink: '#fff',
      capital: [44.42, 32.54], start: 1894, techs: [],
      trait: 'Lawgivers', traitDesc: '+1 content citizen in every city.',
      cities: ['Babylon', 'Borsippa', 'Dilbat', 'Kazallu', 'Dur-Kurigalzu', 'Kutha', 'Marad', 'Sippar-Amnanum', 'Malgium', 'Mashkan-shapir'],
      ai: { aggression: 0.55, expand: 0.7, wonder: 0.7 },
      rise: 'An Amorite sheikh has made himself king of an obscure river town called Bab-ili, the Gate of the Gods. His descendants will carve their laws in black stone for all to see. A small town, a patient dynasty — and one day, the centre of the world.' },
    { key: 'hatti', name: 'Hatti', adj: 'Hittite', leader: 'Hattusili', title: 'Great King, My Sun', color: '#5a5a5a', ink: '#ffe08a',
      capital: [34.62, 40.02], start: 1650, techs: [],
      trait: 'Land of a Thousand Gods', traitDesc: 'Heavy Hittite Chariots. Iron Working is cheap.',
      cities: ['Hattusa', 'Nesa', 'Kussara', 'Sapinuwa', 'Tarhuntassa', 'Sarissa', 'Samuha', 'Nerik', 'Zippalanda', 'Arinna', 'Tuwanuwa', 'Karkemish'],
      ai: { aggression: 0.8, expand: 0.7, wonder: 0.3 },
      rise: 'On the high plateau of Anatolia, a king has rebuilt the cursed city of Hattusa and taken its name as his own. His people ride to war three to a chariot, and in their mountain forges smiths are beginning to work a stubborn grey metal that falls from the sky.' },
    { key: 'mycenae', name: 'Mycenae', adj: 'Mycenaean', leader: 'Atreus', title: 'Wanax of Mycenae', color: '#d96b2b', ink: '#fff',
      capital: [22.76, 37.73], start: 1600, techs: ['sailing'],
      trait: 'Rich in Gold', traitDesc: 'Plunder from captured cities is doubled.',
      cities: ['Mycenae', 'Tiryns', 'Pylos', 'Argos', 'Athens', 'Orchomenos', 'Kadmeia', 'Iolkos', 'Lakedaimon', 'Midea', 'Gla', 'Thorikos'],
      ai: { aggression: 0.8, expand: 0.6, wonder: 0.4 },
      rise: 'In the hills above the Argive plain, warlords are being buried with gold masks on their faces and more swords than any one man could wield. They have learned palaces from Crete and war from no one. They call their king the wanax, and their ships are already in the water.' },
    { key: 'mitanni', name: 'Mitanni', adj: 'Mitannian', leader: 'Parattarna', title: 'King of the Hurri-warriors', color: '#c9b12e', ink: '#2a2200',
      capital: [40.10, 36.85], start: 1550, techs: [],
      trait: 'Horse Lords', traitDesc: 'Chariots need no horse resource.',
      cities: ['Washukanni', 'Taite', 'Harran', 'Nuzi', 'Arrapha', 'Alalakh', 'Kahat', 'Halab', 'Irridu', 'Nagar'],
      ai: { aggression: 0.7, expand: 0.7, wonder: 0.2 },
      rise: 'Across the plains of the upper Khabur a new kingdom has formed almost overnight, its Hurrian farmers ruled by a chariot-riding nobility, the maryannu. Their horse-trainers write manuals; their kings write to Pharaoh as an equal.' }
  ];

  D.RAIDER_CIVS = {
    barb: { key: 'barb', name: 'Raiders', adj: 'Raider', leader: '—', color: '#3a3a3a', ink: '#fff' },
    sea:  { key: 'sea', name: 'Sea Peoples', adj: 'Sea People', leader: '—', color: '#101820', ink: '#ff5a3c' }
  };

  D.DIFFICULTY = {
    scribe:   { name: 'Scribe',   desc: 'A gentle age. For learning the land.', content: 5, aiProd: 0.7, raid: 0.6, grace: 60, warOnYou: 0.3, homeDef: 1.5, homeAtt: 1.5 },
    governor: { name: 'Governor', desc: 'History as it was.',                  content: 4, aiProd: 0.9, raid: 0.85, grace: 40, warOnYou: 0.6, homeDef: 1.25, homeAtt: 1.25 },
    pharaoh:  { name: 'Great King', desc: 'The gods are not on your side.',    content: 3, aiProd: 1.25, raid: 1.35, grace: 18, warOnYou: 1, homeDef: 1, homeAtt: 1 }
  };
})(typeof window !== 'undefined' ? (window.DOT = window.DOT || {}) : (globalThis.DOT = globalThis.DOT || {}));
