/* Dawn of Time — history as it happens: emerging civilizations, migrations,
   disasters, the Sea Peoples, and the end of the Bronze Age. */
(function (D) {
  'use strict';
  var W = D.MAP_W, H = D.MAP_H;

  // ------------------------------------------------------------ helpers
  function landOk(x, y) {
    if (!D.inMap(x, y)) return false;
    var t = D.G.map.t[D.idx(x, y)];
    return !D.TERRAIN[t].water && t !== 'mount';
  }
  function cityWithin(x, y, d) {
    var cs = D.G.cities;
    for (var k in cs) if (D.dist(cs[k].x, cs[k].y, x, y) < d) return true;
    return false;
  }
  // nearest tile to (x,y) within radius r satisfying pred
  function spiral(x, y, r, pred) {
    for (var d = 0; d <= r; d++) {
      var found = [];
      for (var dy = -d; dy <= d; dy++) for (var dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d) continue;
        if (D.inMap(x + dx, y + dy) && pred(x + dx, y + dy)) found.push({ x: x + dx, y: y + dy });
      }
      if (found.length) return D.pick(found);
    }
    return null;
  }
  function freeFor(owner, amphibious) {
    return function (x, y) {
      var i = D.idx(x, y), t = D.G.map.t[i];
      if (t === 'mount') return false;
      if (D.TERRAIN[t].water && !amphibious) return false;
      if (D.cityAt(x, y)) return false;
      var us = D.unitsAt(x, y);
      return !us.length || us[0].owner === owner;
    };
  }
  D.bestUnit = function (civ, stat, ignoreNeeds, mobile) {
    var best = null, bs = -1;
    for (var k in D.UNITS) {
      var d = D.UNITS[k];
      if (!D.unitAvailable(civ, k) || d.naval || d.a <= 0) continue;
      if (!ignoreNeeds && !D.hasNeed(civ, d.needs)) continue;
      var s = stat === 'a' ? d.a * 10 + d.d + (mobile ? d.mv * 3 : 0) : d.d * 10 + d.a - d.mv;
      if (s > bs) { bs = s; best = k; }
    }
    return best || 'warrior';
  };

  D.spawnRaiders = function (owner, type, n, x, y, target) {
    var amph = !!D.UNITS[type].amphibious, made = [];
    for (var k = 0; k < n; k++) {
      var p = spiral(x, y, 4, freeFor(owner, amph));
      if (!p) break;
      var u = D.createUnit(type, owner, p.x, p.y, false);
      if (target) u.target = target;
      made.push(u);
    }
    return made;
  };

  function citiesNear(lon, lat, r) {
    var p = D.geoToTile(lon, lat), out = [], cs = D.G.cities;
    for (var k in cs) if (D.dist(cs[k].x, cs[k].y, p.x, p.y) <= r) out.push(cs[k]);
    return out;
  }
  function nearestCity(x, y, pred) {
    var cs = D.G.cities, best = null, bd = 1e9;
    for (var k in cs) { var c = cs[k]; if (pred && !pred(c)) continue; var d = D.dist(c.x, c.y, x, y); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  function civByKey(key) { var cs = D.G.civs; for (var k = 0; k < cs.length; k++) if (cs[k].key === key) return cs[k]; return null; }
  function humanKnows(civ) { var h = D.humanCiv(); return !!h && (h.id === civ.id || !!h.contact[civ.id]); }
  function isReal(c) { return !D.G.civs[c.owner].raider; }

  // ------------------------------------------------------------ emergence
  D.emerge = function (civ, initial) {
    var G = D.G, def = D.civDef(civ), p = D.geoToTile(def.capital[0], def.capital[1]);
    civ.emerged = true; civ.alive = true;
    if (!initial) {
      // a late arrival knows what the world around it knows
      var live = G.civs.filter(function (c) { return c.alive && !c.raider && c.id !== civ.id; });
      D.TECH_ORDER.forEach(function (t) {
        var n = 0; live.forEach(function (c) { if (c.techs[t]) n++; });
        if (live.length && n / live.length >= 0.4) civ.techs[t] = 1;
      });
      var must = ['pottery', 'copper', 'masonry', 'ceremonial', 'archery', 'animal', 'bronze', 'writing'];
      if (G.year <= 1700) must = must.concat(['wheel', 'horses', 'chariotry', 'irrigation', 'codelaws']);
      must.forEach(function (t) { civ.techs[t] = 1; });
      for (var pass = 0; pass < 6; pass++) D.TECH_ORDER.forEach(function (t) { if (civ.techs[t]) D.TECHS[t].req.forEach(function (r) { civ.techs[r] = 1; }); });
      civ.gold = 150;
    }
    var site = spiral(p.x, p.y, initial ? 2 : 5, function (x, y) { return landOk(x, y) && !cityWithin(x, y, 3) && !D.unitsAt(x, y).length; });
    var att = D.bestUnit(civ, 'a', true), dfn = D.bestUnit(civ, 'd', true);
    if (site) {
      var city = D.foundCity(civ.id, site.x, site.y);
      if (initial) {
        D.createUnit('settler', civ.id, site.x, site.y);
        D.createUnit('warrior', civ.id, site.x, site.y);
        D.createUnit('worker', civ.id, site.x, site.y);
        D.createUnit(civ.human ? 'scout' : 'warrior', civ.id, site.x, site.y);
      } else {
        city.pop = 4; city.culture = 40; city.bld.push('walls', 'temple');
        for (var k = 0; k < 3; k++) { D.createUnit(att, civ.id, site.x, site.y, true); D.createUnit(dfn, civ.id, site.x, site.y, true); }
        D.createUnit('settler', civ.id, site.x, site.y); D.createUnit('settler', civ.id, site.x, site.y);
        D.createUnit('worker', civ.id, site.x, site.y); D.createUnit('worker', civ.id, site.x, site.y);
        D.updateTerritory();
        D.log(civ.name + ' rises around ' + city.name + '.', 'info', site.x, site.y);
      }
    } else {
      // no room left: the newcomers rise in arms against whoever holds the land
      var victim = nearestCity(p.x, p.y, isReal);
      civ.landless = true;
      if (victim) {
        var made = [];
        for (var j = 0; j < 7; j++) {
          var q = spiral(victim.x, victim.y, 3, function (x, y) { return landOk(x, y) && !D.cityAt(x, y) && (!D.unitsAt(x, y).length || D.unitsAt(x, y)[0].owner === civ.id); });
          if (q) made.push(D.createUnit(j % 3 === 2 ? dfn : att, civ.id, q.x, q.y, true));
        }
        D.declareWar(civ.id, victim.owner, 'In the countryside around ' + victim.name + ', men who call themselves ' + civ.adj + ' have risen under ' + civ.leader + '. They mean to have a kingdom, and they mean to carve it from yours.');
        D.log(civ.adj + ' rebels rise near ' + victim.name + '.', 'war', victim.x, victim.y);
      }
    }
    if (!initial && def.rise) D.story({ title: 'The Rise of ' + civ.name, art: 'emerge', civ: civ.id, text: def.rise });
  };

  // ------------------------------------------------------------ disasters
  function quake(lon, lat, r, severity) {
    var hit = citiesNear(lon, lat, r), names = [];
    hit.forEach(function (c) {
      var bl = c.bld.filter(function (b) { return b !== 'palace'; });
      if (bl.length && D.rand() < severity) { var b = D.pick(bl); c.bld.splice(c.bld.indexOf(b), 1); }
      var w = c.bld.indexOf('walls'); if (w >= 0 && D.rand() < severity) c.bld.splice(w, 1);
      if (c.pop > 1 && D.rand() < severity) c.pop--;
      if (c.pop > 3 && D.rand() < severity * 0.6) c.pop--;
      D.fx({ type: 'burn', x: c.x, y: c.y });
      if (humanKnows(D.G.civs[c.owner])) names.push(c.name);
    });
    return names;
  }

  // ------------------------------------------------------------ the timeline
  var TIMELINE = [
    { y: 2925, id: 'dawn2', fn: function (G) {
      D.story({ title: 'The Age of Cities', art: 'era', text: 'Along the great rivers, villages are becoming something new. Walls go up. Granaries fill. Men who were farmers become potters, priests, soldiers, scribes.\n\nBeyond your fields the world is dark and unmapped. Somewhere out there are other peoples doing exactly what you are doing — and they will not all be friends. Send scouts. Found cities. Find the copper and, above all, the tin.' });
    } },
    { y: 2550, id: 'meluhha', fn: function (G) {
      var who = [];
      G.civs.forEach(function (c) { if (c.alive && !c.raider && c.techs.sailing) { c.gold += 30; who.push(c); } });
      D.story({ title: 'Ships from Far Meluhha', art: 'trade', text: 'Strange high-prowed ships are tying up in the harbours of the Lower Sea. Their crews come from a land far to the east they call Meluhha. They carry carnelian, ivory, peacocks — and tin.\n\nThe world is larger than anyone knew, and it is beginning to trade.' + ((D.humanCiv() && D.humanCiv().techs.sailing) ? '\n\nYour sailors share in the profit: +30 gold.' : '\n\nPeoples who know Sailing grow richer. Yours does not, yet.') });
    } },
    { y: 2334, id: 'akkad', fn: function (G) { D.emerge(civByKey('akkad')); } },
    { y: 2200, id: 'drought1', fn: function (G) {
      G.drought = 7;
      D.story({ title: 'The Great Drought', art: 'drought', text: 'The rains have failed, and failed again. The Nile floods come thin; in the north the wheat withers standing. Dust blows through the streets of abandoned towns.\n\n"For the first time since cities were built and founded, the great fields produced no grain, the flooded fields produced no fish."\n\nEvery city loses 2 food each turn for the next seven turns. Granaries and irrigated fields will decide who survives.' });
    } },
    { y: 2150, id: 'gutians', fn: function (G) {
      var p = D.geoToTile(46.0, 34.6), t = nearestCity(p.x, p.y, isReal);
      D.spawnRaiders(G.barb, 'horde', Math.round(5 * D.DIFFICULTY[G.difficulty].raid), p.x, p.y, t ? t.id : 0);
      D.story({ title: 'The Gutians Descend', art: 'raid', text: 'Down from the Zagros mountains come the Gutians, highland tribes the scribes of the plain know almost nothing about, and fear accordingly.\n\nThe drought has driven them out of the mountains, and the cities of the river land lie before them.' });
    } },
    { y: 2025, id: 'assyria', fn: function (G) { D.emerge(civByKey('assyria')); } },
    { y: 2000, id: 'mba', fn: function (G) {
      var p = D.geoToTile(39.6, 34.6), t = nearestCity(p.x, p.y, isReal);
      D.spawnRaiders(G.barb, 'amorite', Math.round(5 * D.DIFFICULTY[G.difficulty].raid), p.x, p.y, t ? t.id : 0);
      D.story({ title: 'The Middle Bronze Age', art: 'era', text: 'A thousand years have passed since the first cities. The old kingdoms have learned that they can die.\n\nOut of the western steppe drift the Amorites, herders who live in tents and follow their flocks. Some come as raiders. Some will stay and found dynasties.\n\n' + reignSummary() });
    } },
    { y: 1894, id: 'babylon', fn: function (G) { D.emerge(civByKey('babylon')); } },
    { y: 1700, id: 'cretequake', fn: function (G) {
      var names = quake(25.0, 35.2, 4, 0.7);
      D.story({ title: 'The Earth-Shaker', art: 'quake', text: 'On Crete the ground heaves. Painted halls fold in on themselves; storerooms full of oil jars become rivers of fire.\n\n' + (names.length ? 'Struck: ' + names.join(', ') + '.' : 'The palaces of the island are thrown down.') + '\n\nThe islanders will rebuild, grander than before. They always do. But to the north, the island of Thera has begun to tremble as well.' });
    } },
    { y: 1650, id: 'hatti', fn: function (G) {
      D.emerge(civByKey('hatti'));
      var p = D.geoToTile(32.6, 31.0), t = nearestCity(p.x, p.y, isReal);
      if (t && D.dist(t.x, t.y, p.x, p.y) < 12) {
        D.spawnRaiders(G.barb, 'hyksos', Math.round(6 * D.DIFFICULTY[G.difficulty].raid), p.x, p.y, t.id);
        D.story({ title: 'Rulers of Foreign Lands', art: 'raid', text: 'Out of Canaan and into the eastern Delta come the heqau khasut — the Hyksos, "rulers of foreign lands". They bring something the Nile has never seen: the horse, the chariot, and the composite bow.\n\nWhoever holds the Delta must now hold it against wheels.' });
      }
    } },
    { y: 1600, id: 'mycenae', fn: function (G) {
      D.emerge(civByKey('mycenae'));
      var names = quake(25.4, 36.4, 5, 0.85);
      D.story({ title: 'Thera', art: 'volcano', text: 'The island of Thera is gone.\n\nFor days the sky to the north was black at noon. Then a sound like the end of the world, and a wave as tall as a palace rolled across the sea. Ash is falling on fields hundreds of miles away.\n\n' + (names.length ? 'Devastated: ' + names.join(', ') + '.' : 'The harbours of the southern Aegean are wrecked.') + '\n\nThe sea-kings will never quite recover. And on the mainland, the Mycenaeans are watching.' });
    } },
    { y: 1550, id: 'lba', fn: function (G) {
      D.emerge(civByKey('mitanni'));
      D.story({ title: 'The Late Bronze Age', art: 'era', text: 'This is the high summer of the world. Great Kings write to one another as "brother" and send gold, lapis, horses and daughters across a web of roads and sea lanes that binds every land to every other.\n\nTin from beyond the eastern mountains becomes bronze in an Aegean forge. Grain from the Nile feeds Anatolia. No kingdom now stands alone — and so no kingdom can fall alone.\n\n' + reignSummary() });
    } },
    { y: 1450, id: 'knossos', fn: function (G) {
      var my = civByKey('mycenae'), mi = civByKey('minoa');
      if (my.alive && mi.alive && !my.human) {
        D.declareWar(my.id, mi.id, 'Mainland warlords have been eyeing the unwalled palaces of Crete for a generation. Now black ships are drawn up on your beaches, and ' + my.leader + ' means to sit on the throne at Knossos.');
        var cap = mi.capital ? G.cities[mi.capital] : null;
        if (cap) {
          var a = D.bestUnit(my, 'a', true), made = D.spawnRaiders(my.id, a, 5, cap.x, cap.y + 2, 0);
          made.forEach(function (u) { u.vet = true; });
        }
        if (humanKnows(my) || humanKnows(mi)) D.story({ title: 'Greeks at Knossos', art: 'war', text: 'Mycenaean warriors have landed on Crete. In the palace archives, the scribes are being made to learn a new language. The old sea-empire of the Minoans is being swallowed by its own pupils.' });
      }
    } },
    { y: 1350, id: 'amarna', fn: function (G) {
      G.civs.forEach(function (c) { if (c.alive && !c.raider && c.techs.diplomacy) c.gold += 60; });
      G.civs.forEach(function (c) { if (c.alive && !c.raider && !c.human) for (var o in c.att) c.att[o] += 1.5; });
      var h = D.humanCiv();
      D.story({ title: 'The Brotherhood of Kings', art: 'trade', text: '"Say to my brother: for me all goes well. For you, your household, your wives, your sons, your chariots, your horses, may all go very well. Gold in your country is as dust — send me more of it."\n\nClay letters in Akkadian cross the world by courier. The Great Kings have become a club, with rules, gifts, grudges and marriages.\n\nAll rulers are, for now, more kindly disposed toward one another.' + (h && h.techs.diplomacy ? '\n\nYour envoys profit from the exchange: +60 gold.' : '') });
    } },
    { y: 1275, id: 'kadesh', fn: function (G) {
      var e = civByKey('egypt'), ht = civByKey('hatti');
      if (e.alive && ht.alive && e.contact[ht.id] && !(e.human && ht.human)) {
        if (!e.war[ht.id]) {
          if (e.human) D.declareWar(ht.id, e.id, 'The Great King of Hatti has marched south with thirty-seven hundred chariots — the largest chariot army the world has ever seen. He means to settle who owns Syria.');
          else D.declareWar(e.id, ht.id, 'Pharaoh has marched north into Syria with four divisions, named for his gods. He means to take Kadesh, and you stand in his road.');
        }
        if (humanKnows(e) || humanKnows(ht)) D.story({ title: 'Kadesh', art: 'war', text: 'Egypt and Hatti, the two greatest powers on earth, are at war over Syria. On the plain before the city of Kadesh thousands of chariots wheel in the dust.\n\nBoth kings will go home and carve a victory on their temple walls. Neither will notice what the war has cost — or who has been watching from the sea.' });
      }
    } },
    { y: 1250, id: 'seapeoples', fn: function (G) {
      D.story({ title: 'They Came from the Sea', art: 'sea', text: '"The foreign countries made a conspiracy in their islands. All at once the lands were on the move, scattered in war. No country could stand before their arms."\n\nNo one knows quite who they are. Sherden with horned helmets. Peleset in feathered crowns. Lukka, Shekelesh, Ekwesh, Tjeker. They come with their ships, and their families in ox-carts behind them — they are not raiding. They are moving.\n\nFrom this year the Sea Peoples will strike every coast, harder each season. Wall your cities. Garrison your harbours. You cannot stop what is coming. You can only decide how much of you is left when it has passed.' });
    } },
    { y: 1225, id: 'quakestorm', fn: function (G) {
      D.story({ title: 'The Earthquake Storm', art: 'quake', text: 'The earth itself has turned against the cities. Over the span of a lifetime, fault after fault will slip from Greece to the Levant. Citadel walls crack. Palaces burn where they fall, and those who would have rebuilt them are needed on the ramparts.\n\nFrom now on, earthquakes may strike any city.' });
    } },
    { y: 1210, id: 'drought2', fn: function (G) {
      G.drought = 99;
      D.story({ title: 'Famine', art: 'drought', text: '"There is famine in our house. We will all die of hunger. If you do not quickly arrive here, we ourselves will die of hunger. You will not see a living soul from your land."\n\nThe rains have stopped across the whole of the east. The king of Hatti begs Egypt for grain: "It is a matter of life or death."\n\nEvery city loses 2 food each turn. This drought will not lift.' });
    } },
    { y: 1200, id: 'collapse', fn: function (G) {
      G.tradeBroken = true;
      D.story({ title: 'The Roads Are Closed', art: 'ruin', text: 'The tin ships no longer come. The caravans do not set out. Each kingdom had leaned on all the others, and now the whole web is tearing.\n\nBronze can no longer be obtained by trade — only from mines you hold yourself. Commerce everywhere is reduced. Distant provinces may stop answering to their kings.\n\nThe age of the Great Kings is ending. Smiths who can work iron will inherit what is left.\n\n' + reignSummary() });
    } },
    { y: 1190, id: 'hattusa', fn: function (G) {
      var ht = civByKey('hatti'), cap = ht.alive && ht.capital ? G.cities[ht.capital] : null;
      if (cap) {
        D.spawnRaiders(G.barb, 'horde', Math.round(7 * D.DIFFICULTY[G.difficulty].raid), cap.x, cap.y - 3, cap.id).forEach(function (u) { u.max = u.hp = 4; });
        if (ht.human) D.story({ title: 'The Kaska Are Coming', art: 'raid', text: 'The mountain tribes of the north have always raided your borderlands. Now, with your armies starving and your vassals gone, they are marching on ' + cap.name + ' itself.' });
        else if (humanKnows(ht)) D.story({ title: 'Silence from Hatti', art: 'ruin', text: 'No letters come from the Great King of Hatti. Travellers say the Kaska tribes are marching on ' + cap.name + ', and that the court has already carried the gods out of the city.' });
      }
    } },
    { y: 1185, id: 'ugarit', fn: function (G) {
      var p = D.geoToTile(35.6, 35.4), t = nearestCity(p.x, p.y, isReal);
      if (t) D.spawnRaiders(G.sea, 'sherden', Math.round(6 * D.DIFFICULTY[G.difficulty].raid), p.x - 2, p.y, t.id);
      D.story({ title: 'The Last Letter', art: 'sea', text: 'A tablet, still in the kiln when the city burned:\n\n"My father, behold, the enemy\'s ships came; my cities were burned, and they did evil things in my country. Does not my father know that all my troops and chariots are in the Land of Hatti, and all my ships are in the Land of Lukka? Thus the country is abandoned to itself."\n\nIt was never sent.' });
    } },
    { y: 1180, id: 'troy', fn: function (G) {
      var tr = civByKey('troy'), cap = tr.alive && tr.capital ? G.cities[tr.capital] : null;
      var t = cap || nearestCity(D.geoToTile(26.2, 39.9).x, D.geoToTile(26.2, 39.9).y, isReal);
      if (t) D.spawnRaiders(G.sea, 'peleset', Math.round(6 * D.DIFFICULTY[G.difficulty].raid), t.x - 2, t.y + 1, t.id);
      D.story({ title: 'A City by the Straits', art: 'war', text: 'At the mouth of the Hellespont a great citadel is burning. Later ages will make a poem of it — a stolen queen, a ten-year siege, a wooden horse.\n\nThe truth is plainer. It is ' + D.yearLabel(G.year) + ', and everything is burning.' });
    } }
  ];

  function reignSummary() {
    var h = D.humanCiv();
    if (!h || !h.alive) return '';
    var cs = D.citiesOf(h.id), pop = 0, tech = 0, G = D.G, rank = 1, mine = D.legacy(h);
    cs.forEach(function (c) { pop += c.pop; });
    for (var t in h.techs) tech++;
    G.civs.forEach(function (c) { if (!c.raider && c.emerged && c.id !== h.id && D.legacy(c) > mine) rank++; });
    var met = 0; for (var k in h.contact) met++;
    return 'Your chronicle so far: ' + h.name + ' holds ' + cs.length + (cs.length === 1 ? ' city' : ' cities') + ' and ' + pop + ' thousand souls, has mastered ' + (tech - 1) +
      ' arts, raised ' + h.wondersBuilt + (h.wondersBuilt === 1 ? ' wonder' : ' wonders') + ', and knows ' + met + ' other ' + (met === 1 ? 'people' : 'peoples') + '. Among the legacies of the age, yours stands ' + ordinal(rank) + '.';
  }
  function ordinal(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  D.ordinal = ordinal;

  // ------------------------------------------------------------ recurring troubles
  function wanderingRaiders(G) {
    if (G.turn < 6 || (G.year <= 1250 && !G.after)) return;
    var raid = D.DIFFICULTY[G.difficulty].raid, count = D.unitsOf(G.barb).length;
    if (count > 5 + G.turn / 9 || D.rand() > 0.22 * raid) return;
    for (var tries = 0; tries < 40; tries++) {
      var x = D.ri(W), y = D.ri(H), i = D.idx(x, y);
      if (!landOk(x, y) || D.rt.owner[i] !== -1 || D.rt.visible[i] || D.unitsAt(x, y).length) continue;
      var t = nearestCity(x, y, isReal);
      if (!t) return;
      var d = D.dist(t.x, t.y, x, y);
      if (d < 4 || d > 9) continue;
      var type = G.year > 2200 ? 'warband' : (G.year > 1650 ? 'amorite' : 'horde');
      D.spawnRaiders(G.barb, type, 1 + D.ri(2) + (G.year < 1900 ? 1 : 0), x, y, t.id);
      return;
    }
  }

  function seaPeoples(G) {
    if (G.after) return;
    if (G.year > D.SEA_PEOPLES_YEAR) {
      // forerunners: Lukka pirates out of south-west Anatolia
      if (G.year <= 1400 && D.rand() < 0.3) {
        var lp = D.geoToTile(29.4, 35.8), lt = nearestCity(lp.x, lp.y, function (c) { return isReal(c) && D.isCoastal(c.x, c.y); });
        if (lt && D.dist(lt.x, lt.y, lp.x, lp.y) < 30) D.spawnRaiders(G.sea, 'lukka', 2, lp.x, lp.y, lt.id);
      }
      return;
    }
    G.seaWave++;
    var raid = D.DIFFICULTY[G.difficulty].raid, k = G.seaWave;
    var total = Math.round((2 + k * 0.35) * raid);
    var gates = [[16.3, 36.5], [16.3, 34.0], [16.4, 38.6], [25.0, 40.4], [18.5, 41.2]];
    if (G.year <= 1225) gates.push([29.6, 35.6], [27.6, 35.4]);
    if (G.year <= 1205) gates.push([33.4, 34.0], [31.4, 32.4], [34.6, 33.4]);
    var targets = [];
    for (var ck in G.cities) { var c = G.cities[ck]; if (isReal(c)) targets.push(c); }
    if (!targets.length) return;
    while (total > 0) {
      var g = D.pick(gates), p = D.geoToTile(g[0], g[1]), n = Math.min(total, 2 + D.ri(3));
      total -= n;
      var best = null, bw = -1;
      targets.forEach(function (c) {
        var w = (D.isCoastal(c.x, c.y) ? 3 : 0.6) / (4 + D.dist(c.x, c.y, p.x, p.y)) * (0.5 + D.rand());
        if (G.civs[c.owner].human) w *= 1.4;
        if (w > bw) { bw = w; best = c; }
      });
      var spot = spiral(p.x, p.y, 4, function (x, y) { return D.isWater(D.idx(x, y)) && !D.unitsAt(x, y).length; }) || p;
      for (var j = 0; j < n; j++) D.spawnRaiders(G.sea, D.rand() < 0.6 ? 'sherden' : 'peleset', 1, spot.x, spot.y, best.id);
    }
  }

  function collapseTroubles(G) {
    if (G.year > 1225 || G.after) return;
    // earthquakes
    if (D.rand() < 0.3) {
      var ids = Object.keys(G.cities);
      if (ids.length) {
        var c = G.cities[D.pick(ids)], lon = D.MAP_GEO.lon0 + (c.x + 0.5) * D.MAP_GEO.step, lat = D.MAP_GEO.lat0 - (c.y + 0.5) * D.MAP_GEO.step;
        var names = quake(lon, lat, 2, 0.6);
        if (names.length) D.log('Earthquake! ' + names.join(', ') + (names.length > 1 ? ' are' : ' is') + ' shaken.', 'bad', c.x, c.y);
      }
    }
    if (G.year > 1200) return;
    // provinces fall away
    G.civs.forEach(function (civ) {
      if (!civ.alive || civ.raider) return;
      var cs = D.citiesOf(civ.id);
      if (cs.length < 3 || D.rand() > 0.09) return;
      var cap = civ.capital ? G.cities[civ.capital] : null, far = null, fd = -1;
      cs.forEach(function (c2) {
        if (cap && c2.id === cap.id) return;
        var d = cap ? D.dist(c2.x, c2.y, cap.x, cap.y) : 5;
        var calc = D.rt.calc[c2.id]; if (calc && calc.unhappy > 0) d += 4;
        if (d > fd) { fd = d; far = c2; }
      });
      if (!far) return;
      var nm = far.name, x = far.x, y = far.y;
      D.unitsAt(x, y).slice().forEach(function (u) { if (u.owner === civ.id) D.killUnit(u, true); });
      far.owner = G.barb; far.prod = null; far.worked.forEach(function (j) { if (D.rt.workedBy[j] === far.id) D.rt.workedBy[j] = 0; }); far.worked = [];
      far.bld = far.bld.filter(function (b) { return b !== 'palace'; });
      for (var wk in G.wonders) if (G.wonders[wk].city === far.id) G.wonders[wk].civ = G.barb;
      D.spawnRaiders(G.barb, 'amorite', 2, x, y, 0).forEach(function (u) { u.fort = true; u.garrison = true; });
      civ.citiesLost++;
      D.updateTerritory();
      D.log(nm + ' no longer answers to ' + civ.name + '. Its governor rules for himself.', civ.human ? 'bad' : 'info', x, y, [civ.id]);
      if (civ.human && !G.seen.revolt) {
        G.seen.revolt = 1;
        D.story({ title: 'The Provinces Fall Away', art: 'ruin', text: 'The governor of ' + nm + ' has stopped sending tribute. He has stopped sending anything. Your messengers come back unanswered, or do not come back.\n\nA kingdom is a habit of obedience, and across the world the habit is breaking. Distant and discontented cities will be the first to go.' });
      }
    });
  }

  // ------------------------------------------------------------ dilemmas: stories that ask the player to choose
  // A dilemma is a story with `pick` set. Its text and choices are rebuilt from this table (so a saved game
  // only stores the id and a little data). Each choice: label, hint (what it will cost and bring), an optional
  // `off` (a reason it cannot be chosen) and `run`, which applies the effect and returns what happened.
  function capOf(h) { var G = D.G; return (h.capital && G.cities[h.capital]) || bigCities(h)[0]; }
  function bigCities(h) { return D.citiesOf(h.id).slice().sort(function (a, b) { return b.pop - a.pop || a.id - b.id; }); }
  function pay(h, n) { h.gold = Math.max(0, h.gold - n); }
  function poor(n) { return function (G, h) { return h.gold < n ? 'you need ' + n + ' gold' : null; }; }
  function shrink(c, n) { var lost = Math.min(n || 1, c.pop - 1); c.pop -= lost; return lost; }
  function glory(h, c, n) { h.culture += n; if (c) c.culture += n; }
  function fill(c) { c.food = Math.max(c.food, 16 + c.pop * 8 - 1); }
  function warm(h, o, d) { o.att[h.id] = (o.att[h.id] || 0) + d; }
  function courts(h) { return D.G.civs.filter(function (c) { return c.alive && !c.raider && c.id !== h.id && h.contact[c.id]; }); }
  function peaceful(h) { return courts(h).filter(function (c) { return !h.war[c.id]; }); }
  function strongest(h) { var best = null, bs = -1; peaceful(h).forEach(function (c) { var st = D.strength(c.id); if (st > bs) { bs = st; best = c; } }); return best; }
  function muster(h, c, n, vet) { var t = D.bestUnit(h, 'd'); for (var k = 0; k < n; k++) D.createUnit(t, h.id, c.x, c.y, !!vet); return D.UNITS[t].name; }
  function gift(c, id) { if (!D.BUILDINGS[id] || c.bld.indexOf(id) >= 0) return false; c.bld.push(id); return true; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  var DILEMMAS = [
    { id: 'flood', y0: 2880, y1: 2600, art: 'era', title: 'The River Rises',
      when: function (G, h) { var c = capOf(h); return c ? { c: c.id } : null; },
      text: function (G, h, d) { var c = G.cities[d.c]; return 'The spring flood has come early and it has not stopped. Brown water stands in the lower streets of ' + c.name + ', and the barley fields beyond the wall are a lake.\n\nThe canal-master says the dykes can still be raised, if he has silver for reeds and bitumen tonight. The foreman of works says every hand in the city could do it for nothing, if all other building stops. The old priest says the river has always given back more than it took.'; },
      choices: [
        { label: 'Pay for the dykes', hint: '30 gold. The fields are saved and the granary is filled.', off: poor(30),
          run: function (G, h, d) { var c = G.cities[d.c]; pay(h, 30); fill(c); return 'By torchlight the dykes rise a cubit, then two. The water turns aside. When it falls, the fields behind the wall are black with new silt, and the harvest of ' + c.name + ' is the best in memory.'; } },
        { label: 'Call out every hand', hint: 'Free, but the city loses all work done on what it is building.',
          run: function (G, h, d) { var c = G.cities[d.c]; c.shields = 0; fill(c); return 'Masons, potters and brewers stand in the mud beside the farmers, passing baskets. The dykes hold. Everything else the city was making has stood idle and must be begun again — but the grain is safe.'; } },
        { label: 'Trust the river', hint: 'A gamble: a great harvest and a bigger city, or a drowned quarter.',
          run: function (G, h, d) { var c = G.cities[d.c];
            if (D.rand() < 0.5) { c.pop++; fill(c); return 'The water creeps to the foot of the temple stair, and stops. When it draws back it leaves a hand\'s depth of black earth on every field. Families come in from the dry country to farm it. ' + c.name + ' grows.'; }
            shrink(c); c.food = 0; return 'In the night the old dyke gives way. By morning the lower town of ' + c.name + ' is gone, and the stored grain with it. The river gives; this year, it took.'; } }
      ] },

    { id: 'sage', y0: 2650, y1: 2400, art: 'contact', title: 'A Stranger with Tablets',
      when: function (G, h) { var c = capOf(h); return c ? { c: c.id } : null; },
      text: function (G, h, d) { return 'A traveller has come to ' + G.cities[d.c].name + ' with a donkey-load of clay tablets and a head full of other cities. He can reckon the days of the year, he says, and the weights of metals, and the right mix for a kiln.\n\nHe asks for a house, bread and beer, and pupils. The palace wants him. The guild of craftsmen wants him more.'; },
      choices: [
        { label: 'House him in the palace', hint: '40 gold. A large gain to your current study.', off: poor(40),
          run: function (G, h, d) { pay(h, 40); var n = 50 + Math.round(G.turn * 1.5); h.sci += n; return 'He teaches the king\'s scribes for eleven years, and they teach others. Tablets copied from his are still in use when his name has been forgotten. (+' + n + ' science)'; } },
        { label: 'Give him to the craftsmen', hint: 'Free. A large gain to what the capital is building.',
          run: function (G, h, d) { var c = G.cities[d.c]; c.shields += 45; return 'Within a season the kilns of ' + c.name + ' burn hotter and the bricks come out truer. The builders say the work goes twice as fast. (+45 production)'; } },
        { label: 'Send him on his way', hint: 'Nothing gained, nothing spent.',
          run: function () { return 'He shrugs, loads his donkey, and takes the north road. Some other city will have the use of him.'; } }
      ] },

    { id: 'tomb', y0: 2500, y1: 2300, art: 'wonder', title: 'The King\'s Architect',
      when: function (G, h) { var c = capOf(h); return c ? { c: c.id } : null; },
      text: function (G, h, d) { return 'Your architect has unrolled two plans on the palace floor.\n\nThe first is a tomb: a mountain of dressed stone that will carry your name past the end of the world. The second is a canal, long and dull, that would put water on the dry land east of ' + G.cities[d.c].name + ' and feed a thousand new families.\n\n"There is stone and labour for one," he says, "not both."'; },
      choices: [
        { label: 'Build the tomb', hint: '40 gold. Much culture, which is Legacy.', off: poor(40),
          run: function (G, h, d) { pay(h, 40); glory(h, G.cities[d.c], 70); return 'It takes twenty years. Travellers stop on the road to stare at it. Long after your line has ended, people will point to it and say your name. (+70 culture)'; } },
        { label: 'Dig the canal', hint: '40 gold. The capital grows and its granary is filled.', off: poor(40),
          run: function (G, h, d) { var c = G.cities[d.c]; pay(h, 40); c.pop++; fill(c); return 'Nobody will ever carve the canal on a monument. But the dry land turns green, and ' + c.name + ' has never had so many mouths, nor so much to put in them.'; } },
        { label: 'Keep the silver', hint: 'Nothing gained, nothing spent.',
          run: function () { return 'The architect rolls up both plans without a word. The treasury stays full.'; } }
      ] },

    { id: 'granaries', y0: 2190, y1: 2080, art: 'drought', title: 'The Royal Granaries',
      when: function (G, h) { return G.seen.drought1 && D.citiesOf(h.id).length ? {} : null; },
      text: function (G, h) { return 'The third harvest in a row has failed. In the villages people are eating seed corn. In your storehouses there is still grain — the king\'s grain, kept against exactly such a year, and kept also to feed the army.\n\nThe governors ask you to open the doors. The generals ask you not to.'; },
      choices: [
        { label: 'Open the granaries', hint: 'Costs half your gold (80 at most). Every city is fed, and the people remember.',
          run: function (G, h) { pay(h, Math.min(80, Math.floor(h.gold / 2))); D.citiesOf(h.id).forEach(function (c) { c.food += 12; }); glory(h, capOf(h), 25); return 'The doors are opened and the measures are fair. It empties the treasury to replace what is given. But no city of yours starves, and for generations the songs call you the shepherd of your people. (+25 culture)'; } },
        { label: 'Keep it for the army', hint: 'Your largest city shrinks. Two veteran defenders join you.',
          run: function (G, h) { var c = bigCities(h)[0], nm = muster(h, capOf(h), 2, true); shrink(c); return 'The soldiers eat. The storehouse doors stay shut, with spearmen in front of them. In ' + c.name + ' the poor quarters empty. Hungry men are easy to recruit: two bands of ' + nm + ' swear to you.'; } }
      ] },

    { id: 'newcomers', y0: 2050, y1: 1900, art: 'contact', title: 'Newcomers at the Border',
      when: function (G, h) { var cs = bigCities(h); return cs.length ? { c: cs[cs.length - 1].id } : null; },
      text: function (G, h, d) { return 'A people from the dry steppe has come down to the edge of your farmland near ' + G.cities[d.c].name + ' — herders with their flocks and families, pushed out by the failing rains. Their elders ask for land to settle. Their young men carry spears and know how to use them.\n\nYour council is divided between those who see new farmers, those who see new soldiers, and those who see only danger.'; },
      choices: [
        { label: 'Give them land', hint: 'Free. Your two smallest cities each grow.',
          run: function (G, h) { var cs = bigCities(h).slice(-2); cs.forEach(function (c) { c.pop++; }); return 'They are given fields and a place at the festivals. Within two generations their children speak your language and their gods have houses in your cities. ' + cs.map(function (c) { return c.name; }).join(' and ') + ' grow.'; } },
        { label: 'Take them into the army', hint: '35 gold. Two veteran defenders in the capital.', off: poor(35),
          run: function (G, h) { pay(h, 35); var nm = muster(h, capOf(h), 2, true); return 'Their young men take your silver and your oath. They fight in their own fashion, and they fight well. (Two veteran ' + nm + ' units)'; } },
        { label: 'Turn them away', hint: 'Free. They may not go quietly.',
          run: function (G, h, d) { var c = G.cities[d.c] || capOf(h); D.spawnRaiders(G.barb, 'horde', 2, c.x + 3, c.y - 2, c.id); return 'Your envoys carry the refusal. The elders hear it in silence. That winter, with their flocks dying, their young men come for what was not given.'; } }
      ] },

    { id: 'merchants', y0: 1880, y1: 1760, art: 'trade', title: 'The Merchants\' Quarter',
      when: function (G, h) { var c = capOf(h); return c && courts(h).length ? { c: c.id } : null; },
      text: function (G, h, d) { return 'A company of foreign merchants asks leave to build a quarter of their own outside the walls of ' + G.cities[d.c].name + ': houses, storerooms and a court to settle their own disputes. They trade in tin and fine cloth, keep their accounts on little clay tablets, and pay their debts.\n\nYour treasurer points out that men so rich could simply be taxed.'; },
      choices: [
        { label: 'Grant them their quarter', hint: 'Free. A Marketplace in the capital, and goodwill abroad.',
          run: function (G, h, d) { var c = G.cities[d.c], got = gift(c, 'market'); if (!got) h.gold += 50; peaceful(h).forEach(function (o) { warm(h, o, 1); });
            return 'The quarter fills with donkeys, bales and argument. ' + (got ? c.name + ' gains a Marketplace without laying a brick.' : 'The dues they pay come to 50 gold.') + ' Word goes round the courts that merchants are safe in your land.'; } },
        { label: 'Tax them heavily', hint: '+80 gold now. Other kings think less of you.',
          run: function (G, h) { h.gold += 80; courts(h).forEach(function (o) { warm(h, o, -1); }); return 'The treasurer is delighted. The merchants pay, pack, and leave within the year — and tell the story in every city they pass through. (+80 gold)'; } },
        { label: 'Refuse them', hint: 'Nothing gained, nothing lost.',
          run: function () { return 'The merchants bow, and take their tin to another king.'; } }
      ] },

    { id: 'laws', y0: 1780, y1: 1690, art: 'wonder', title: 'Justice Written in Stone',
      when: function (G, h) { return D.citiesOf(h.id).length ? {} : null; },
      text: function () { return 'Your judges have gathered the rulings of your reign and ask how they should be set down, for they mean to carve them on a stone in the marketplace where anyone may have them read aloud.\n\nOne draft sets a fair price for a day\'s labour and protects the widow and the orphan from the strong. The other protects, above all, the property of the great houses — who have let it be known which draft they would pay to see.'; },
      choices: [
        { label: 'Protect the weak', hint: 'The great houses withhold 30 gold. Much culture.',
          run: function (G, h) { pay(h, 30); glory(h, capOf(h), 50); return '"That the strong might not oppress the weak." The stone stands in the marketplace. The great houses grumble and are slow with their dues, and scribes will be copying your laws as a school exercise a thousand years from now. (+50 culture)'; } },
        { label: 'Protect the great houses', hint: '+70 gold. Your largest city shrinks as the poor leave.',
          run: function (G, h) { var c = bigCities(h)[0]; h.gold += 70; shrink(c); return 'The great houses pay handsomely. Debtors who can no longer hope to clear their debts slip away from ' + c.name + ' by night, to the hills or to other kings. (+70 gold)'; } }
      ] },

    { id: 'omen', y0: 1650, y1: 1480, art: 'eclipse', title: 'The Sun Goes Dark',
      when: function (G, h) { var c = capOf(h); return c ? { c: c.id } : null; },
      text: function (G, h, d) { return 'At midday the sun over ' + G.cities[d.c].name + ' is eaten away to a ring of fire. Birds go to roost. In the streets people stand with their faces covered.\n\nIt passes. But the city is frightened, and looks to the palace to learn what it meant. The priests ask for a festival to set things right. Your sky-watchers, who have kept records for sixty years, ask only for time to work out when it will happen again.'; },
      choices: [
        { label: 'Hold a great festival', hint: '30 gold. Culture, and a calm city.', off: poor(30),
          run: function (G, h, d) { pay(h, 30); glory(h, G.cities[d.c], 30); return 'Seven days of processions, music and free bread. The fear drains out of the city, and the festival is kept every year afterward. (+30 culture)'; } },
        { label: 'Let the sky-watchers work', hint: 'Free. A gain to your current study.',
          run: function (G, h) { var n = 40 + G.turn; h.sci += n; return 'They fill tablet after tablet with numbers. Years later a young scribe finds the pattern in them, and predicts the next darkening to the day. (+' + n + ' science)'; } },
        { label: 'Say nothing', hint: 'A gamble: it may be forgotten, or the city may riot.',
          run: function (G, h, d) { var c = G.cities[d.c]; if (D.rand() < 0.5) return 'The palace says nothing, and within a month the market has something new to talk about.'; c.shields = 0; return 'The palace says nothing, and the silence is taken for guilt. A crowd breaks into the workshops of ' + c.name + ' and the storehouses beside them. The work in hand is lost.'; } }
      ] },

    { id: 'letter', y0: 1365, y1: 1290, art: 'trade', title: 'A Great King Writes',
      when: function (G, h) { var k = strongest(h); return k ? { k: k.id } : null; },
      text: function (G, h, d) { var k = G.civs[d.k]; return 'A tablet has come from ' + k.leader + ' of ' + k.name + ', wrapped in fine linen:\n\n"Say to my brother: for me all goes well. For you may all go well. I am building a new palace. Send me gold, much gold, for in my brother\'s land gold is as plentiful as dust. And whatever my brother desires from my land, let him write to me, and it will be sent."\n\nHis messenger is waiting, and will report everything he sees.'; },
      choices: [
        { label: 'Send gold worthy of a brother', hint: '60 gold. Their friendship, and ten turns of sworn peace.', off: poor(60),
          run: function (G, h, d) { var k = G.civs[d.k]; pay(h, 60); warm(h, k, 3); D.swear(k.id, h.id, 10); return 'The gold goes out under guard. In return come horses, a chariot inlaid with lapis, and a letter that calls you "brother" eleven times. Between your house and ' + k.name + ' there will be peace.'; } },
        { label: 'Send a modest gift', hint: '20 gold. He may be pleased, or insulted.', off: poor(20),
          run: function (G, h, d) { var k = G.civs[d.k]; pay(h, 20); if (D.rand() < 0.5) { warm(h, k, 1); return k.leader + ' writes back warmly enough. The friendship is kept up, at a bargain.'; } warm(h, k, -1); return '"Why has my brother sent me so little? The gold, when it was put in the furnace, was not even the weight he said." ' + k.leader + ' is offended.'; } },
        { label: 'Send the messenger home', hint: 'Free. He will take it badly.',
          run: function (G, h, d) { var k = G.civs[d.k]; warm(h, k, -2); return 'The messenger is kept waiting three months and sent home with nothing. ' + k.leader + ' does not write again.'; } }
      ] },

    { id: 'plague', y0: 1320, y1: 1250, art: 'ruin', title: 'The Sickness',
      when: function (G, h) { return D.citiesOf(h.id).length ? {} : null; },
      text: function (G, h) { return 'A sickness has come up the trade roads. It began among captives brought back from a border war; now it is in the port towns, and people are dying in ' + bigCities(h)[0].name + '.\n\nYour physicians know one thing for certain: it travels with travellers. To stop it you would have to stop them — close the gates, turn the caravans back, and let the markets stand empty.'; },
      choices: [
        { label: 'Close the gates', hint: 'Costs 40% of your gold in lost trade (80 at most). Only one city suffers.',
          run: function (G, h) { var c = bigCities(h)[0]; pay(h, Math.min(80, Math.floor(h.gold * 0.4))); shrink(c); return 'For a year nothing moves on the roads. The merchants are ruined and the treasury is thin. But the sickness burns itself out inside the walls of ' + c.name + ' and goes no further.'; } },
        { label: 'Keep the roads open', hint: 'Free. Every city of size 4 or more shrinks.',
          run: function (G, h) { var n = 0; D.citiesOf(h.id).forEach(function (c) { if (c.pop >= 4) n += shrink(c); }); return 'The caravans keep moving, and the sickness moves with them. It lasts twenty years. ' + (n ? (n === 1 ? 'One city' : n + ' cities') + ' of yours ' + (n === 1 ? 'buries' : 'bury') + ' a part of ' + (n === 1 ? 'its' : 'their') + ' people.' : 'Your towns are small and scattered, and it passes them by.'); } },
        { label: 'Send abroad for physicians', hint: '50 gold. Needs a friendly court. One city suffers.', off: function (G, h) { return h.gold < 50 ? 'you need 50 gold' : peaceful(h).length ? null : 'no court at peace with you'; },
          run: function (G, h) { var c = bigCities(h)[0], k = strongest(h); pay(h, 50); shrink(c); warm(h, k, 1); return k.leader + ' sends his own physician, with a letter and a statue of a healing god on loan. Whether it is the physician or the god, the dying in ' + c.name + ' slows, and stops. You are in ' + k.name + '\'s debt, and both courts know it.'; } }
      ] },

    { id: 'ships', y0: 1240, y1: 1205, art: 'sea', title: 'Ships on the Horizon',
      when: function (G, h) { return D.citiesOf(h.id).length ? {} : null; },
      text: function () { return 'The reports can no longer be doubted. Whole peoples are on the move — by ship along the coasts, by ox-cart overland, with their families — and no kingdom that has stood in their path is standing now.\n\nThey will reach you. There is time to do one thing well.'; },
      choices: [
        { label: 'Wall the cities', hint: '80 gold. City Walls for your two largest unwalled cities.', off: poor(80),
          run: function (G, h) { pay(h, 80); var got = []; bigCities(h).forEach(function (c) { if (got.length < 2 && gift(c, 'walls')) got.push(c.name); }); if (!got.length) { h.gold += 80; return 'Your cities are walled already. The masons are sent home and the silver stays in the treasury.'; } return 'Every mason in the kingdom is set to work. When the sails are sighted, ' + got.join(' and ') + ' stand' + (got.length === 1 ? 's' : '') + ' behind new stone.'; } },
        { label: 'Arm the people', hint: 'Free. Your three largest cities each shrink and each raise a veteran defender.',
          run: function (G, h) { var cs = bigCities(h).slice(0, 3), nm = ''; cs.forEach(function (c) { shrink(c); nm = muster(h, c, 1, true); }); return 'Farmers and potters are given spears and a month of drill. The fields will go short of hands. (' + plural(cs.length, 'veteran ' + nm + ' unit') + ')'; } },
        { label: 'Send the archives inland', hint: 'Free. Much culture: whatever happens, you will be remembered.',
          run: function (G, h) { glory(h, capOf(h), 60); return 'The tablets — the laws, the king lists, the old poems — are packed in straw and carried to a temple in the hills. If the cities burn, the memory of them will not. (+60 culture)'; } }
      ] },

    { id: 'grain', y0: 1200, y1: 1182, art: 'drought', title: 'A Plea for Grain',
      when: function (G, h) { var k = strongest(h); return k && D.citiesOf(h.id).length ? { k: k.id } : null; },
      text: function (G, h, d) { var k = G.civs[d.k]; return 'A letter from ' + k.leader + ' of ' + k.name + ', written in haste:\n\n"There is famine in my land. If there is any goodness in your heart, send whatever grain you have, by the first ship. It is a matter of life and death."\n\nYour own harvest was poor. There is some grain to spare — not much.'; },
      choices: [
        { label: 'Send the grain', hint: 'Every city of yours loses stored food. Their lasting friendship, and culture.',
          run: function (G, h, d) { var k = G.civs[d.k]; D.citiesOf(h.id).forEach(function (c) { c.food = Math.max(0, c.food - 10); }); warm(h, k, 3); glory(h, capOf(h), 30); D.swear(k.id, h.id, 10); return 'The ships sail low in the water. In a dark year it is one of the few things anyone did for anyone else, and it is remembered. (+30 culture)'; } },
        { label: 'Sell it dear', hint: '+70 gold. They will not forgive it.',
          run: function (G, h, d) { var k = G.civs[d.k]; h.gold += 70; warm(h, k, -3); return k.leader + ' pays what you ask, because he must. (+70 gold) He does not write to you as "brother" again.'; } },
        { label: 'Keep it', hint: 'Your cities\' granaries are filled. They think less of you.',
          run: function (G, h, d) { var k = G.civs[d.k]; D.citiesOf(h.id).forEach(function (c) { c.food += 8; }); warm(h, k, -2); return 'The letter goes unanswered. Your people eat this winter. Whether ' + k.name + ' does, you never hear.'; } }
      ] }
  ];
  function dilemmaById(id) { for (var k = 0; k < DILEMMAS.length; k++) if (DILEMMAS[k].id === id) return DILEMMAS[k]; return null; }
  // what the player may choose for a pending dilemma: [{label, hint, off}]
  D.dilemmaChoices = function (s) {
    var G = D.G, h = D.humanCiv(), dl = dilemmaById(s.pick);
    if (!dl || !h) return [];
    var out = dl.choices.map(function (c) { return { label: c.label, hint: c.hint, off: c.off ? c.off(G, h, s.data || {}) : null }; });
    if (out.every(function (c) { return c.off; })) out[out.length - 1].off = null; // never leave the player with no way forward
    return out;
  };
  D.resolveDilemma = function (s, i) {
    var G = D.G, h = D.humanCiv(), dl = dilemmaById(s.pick), ch = dl && dl.choices[i];
    if (!ch || !h) return { text: '' };
    var text = ch.run(G, h, s.data || {});
    D.rt.routes = null;
    G.chronicle.push({ y: s.year, title: s.title + ': ' + ch.label, text: text });
    D.mark('choice', s.title + ' — ' + ch.label.charAt(0).toLowerCase() + ch.label.slice(1) + '.');
    D.log(s.title + ': you chose to ' + ch.label.charAt(0).toLowerCase() + ch.label.slice(1) + '.');
    return { text: text, label: ch.label };
  };
  function dilemmas(G, prev, year) {
    var h = D.humanCiv();
    if (!h || !h.alive || !D.citiesOf(h.id).length) return;
    if (G.lastPick && G.turn - G.lastPick < 3) return;
    for (var k = 0; k < DILEMMAS.length; k++) {
      var dl = DILEMMAS[k];
      if (G.seen['pick_' + dl.id] || year > dl.y0 || year < dl.y1) continue;
      if (D.rand() > 0.45 && year - 30 > dl.y1) continue;      // not always on the first possible turn
      var data = dl.when(G, h);
      if (!data) continue;
      G.seen['pick_' + dl.id] = 1; G.lastPick = G.turn;
      G.stories.push({ title: dl.title, art: dl.art, year: year, pick: dl.id, data: data, text: dl.text(G, h, data) });
      return;
    }
  }

  D.runEvents = function (prev, year) {
    var G = D.G;
    TIMELINE.forEach(function (ev) {
      if (G.seen[ev.id] || ev.y < year || ev.y >= prev) return;
      G.seen[ev.id] = 1;
      ev.fn(G);
    });
    wanderingRaiders(G);
    seaPeoples(G);
    collapseTroubles(G);
    if (G.after) D.unitsOf(G.sea).slice().forEach(function (u) { if (D.rand() < 0.12) D.killUnit(u, true); }); // the raiders settle the coasts they took
    if (G.after && G.tradeBroken && G.turn >= G.after + 8) { // a generation on, ships put out again
      G.tradeBroken = false; D.rt.routes = null;
      D.story({ title: 'The Roads Reopen', art: 'trade', text: 'A ship has come into harbour from a city no one had heard from in forty years. Its master trades in purple cloth, cedar and bars of iron, and keeps his accounts in a new kind of writing a child could learn in a month.\n\nOne ship, then three, then a season of them. The caravans are setting out again.' });
    }
    dilemmas(G, prev, year);
    G.civs.forEach(function (c) { if (c.alive && !c.raider) { var n = D.citiesOf(c.id).length; if (n > (c.peak || 0)) c.peak = n; } });
  };

  // ------------------------------------------------------------ the end
  D.standings = function () {
    var G = D.G, rows = [];
    G.civs.forEach(function (c) {
      if (c.raider || !c.emerged) return;
      var cs = D.citiesOf(c.id), pop = 0; cs.forEach(function (x) { pop += x.pop; });
      rows.push({ id: c.id, name: c.name, color: c.color, ink: c.ink, alive: c.alive, human: c.human, cities: cs.length, peak: c.peak || cs.length, pop: pop,
        wonders: c.wondersBuilt, culture: c.culture, fallYear: c.fallYear, legacy: D.legacy(c) });
    });
    rows.sort(function (a, b) { return b.legacy - a.legacy; });
    return rows;
  };

  D.finish = function () {
    var G = D.G, h = D.humanCiv(), rows = D.standings(), rank = 0, title, text;
    G.final = { rows: rows, year: G.year };
    if (!h) return;
    rows.forEach(function (r, i) { if (r.human) rank = i + 1; });
    var me = rows[rank - 1], survivors = rows.filter(function (r) { return r.alive; }).length;
    if (G.defeat) {
      title = 'Forgotten';
      text = 'In ' + D.yearLabel(G.year) + ' the last city of ' + h.name + ' fell. There was no one left to write it down.\n\nGrass grew over the tells. Shepherds grazed their flocks on mounds they did not know had been palaces. It would be three thousand years before anyone dug down and read your name again.';
    } else if (me.cities >= Math.max(2, Math.ceil(me.peak * 0.6))) {
      title = 'Endured';
      text = 'The storm has passed, and ' + h.name + ' is still standing.\n\nNot unscarred. The tin roads are gone and so are most of the kings you once called brother. But your walls held, your granaries held, and your scribes still know how to write. Like Egypt after the Battle of the Delta, you have won the right to grow old.\n\nOf every people who saw the dawn, only ' + survivors + ' still hold a city.';
    } else if (me.cities >= 1) {
      title = 'Diminished';
      text = h.name + ' survives — barely. ' + me.cities + (me.cities === 1 ? ' city remains' : ' cities remain') + ' of the ' + me.peak + ' you once ruled.\n\nThe palaces are gone, and with them the scribes, the long-distance trade, the monuments. What is left is villages, memory, and iron. In four hundred years, the grandchildren of these survivors will tell stories about an age of heroes, and they will mean you.';
    }
    text += '\n\nThe Bronze Age is over. Every kingdom was always going to fall; what mattered was what it left behind. The legacy of ' + h.name + ' ranks ' + ordinal(rank) + ' of ' + rows.length + '.';
    G.final.title = title; G.final.text = text; G.final.rank = rank;
    if (!G.defeat) D.story({ title: 'The Battle of the Delta', art: 'sea', year: 1177, text: 'Year eight of Ramesses, third of that name. The Sea Peoples have reached the mouths of the Nile.\n\n"Those who reached my boundary, their seed is not. As for those who had assembled before them on the sea, the full flame was in their front, and a stockade of lances surrounded them on the shore."\n\nEgypt wins — and never recovers. Hatti is ash. Ugarit is ash. Mycenae, Pylos, Troy, Hazor: ash. The world that wrote letters to itself in clay has gone silent.\n\nThe Bronze Age has ended.' });
  };
})(typeof window !== 'undefined' ? (window.DOT = window.DOT || {}) : (globalThis.DOT = globalThis.DOT || {}));
