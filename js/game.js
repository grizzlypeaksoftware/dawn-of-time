/* Dawn of Time — core rules: state, cities, units, movement, combat, turns.
   No DOM access. The UI reads D.G and calls the functions exported here. */
(function (D) {
  'use strict';

  var W = D.MAP_W, H = D.MAP_H, N = W * H, EMPTY = [];
  var R = D.rt = { ug: [], cityGrid: null, owner: null, ownerDist: null, workedBy: null, visible: null, calc: {}, fx: [] };

  D.rand = Math.random;
  D.ri = function (n) { return Math.floor(D.rand() * n); };
  D.pick = function (a) { return a[D.ri(a.length)]; };

  D.CIV_BY_KEY = {};
  D.CIVS.forEach(function (c) { D.CIV_BY_KEY[c.key] = c; });
  var REPLACED = {};
  Object.keys(D.UNITS).forEach(function (k) {
    var u = D.UNITS[k];
    if (u.civ && u.replaces) { (REPLACED[u.civ] = REPLACED[u.civ] || {})[u.replaces] = k; }
  });

  var CROSS = [];
  (function () {
    for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
      if (!dx && !dy) continue;
      if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue;
      CROSS.push([dx, dy]);
    }
  })();
  D.CITY_TILES = CROSS;

  var FOCUS = { balanced: { f: 3, p: 2, t: 1 }, food: { f: 5, p: 1, t: 1 }, prod: { f: 2, p: 4, t: 1 }, trade: { f: 2, p: 1, t: 3 } };
  var FLAT = { grass: 1, plains: 1, flood: 1, desert: 1 };

  // ------------------------------------------------------------ accessors
  D.civ = function (id) { return D.G.civs[id]; };
  D.civDef = function (c) { return D.CIV_BY_KEY[c.key] || D.RAIDER_CIVS[c.key]; };
  D.isWater = function (i) { return !!D.TERRAIN[D.G.map.t[i]].water; };
  D.cityAt = function (x, y) { var id = R.cityGrid[y * W + x]; return id ? D.G.cities[id] : null; };
  D.unitsAt = function (x, y) { return R.ug[y * W + x] || EMPTY; };
  D.unitsOf = function (cid) { var o = [], us = D.G.units; for (var k in us) if (us[k].owner === cid) o.push(us[k]); return o; };
  D.citiesOf = function (cid) { var o = [], cs = D.G.cities; for (var k in cs) if (cs[k].owner === cid) o.push(cs[k]); return o; };
  D.isMilitary = function (u) { var d = D.UNITS[u.type]; return d.a > 0 || !!d.naval; };
  D.humanCiv = function () { var G = D.G; return G.human >= 0 ? G.civs[G.human] : null; };
  D.yearLabel = function (y) { return y + ' BCE'; };

  D.atWar = function (a, b) {
    if (a === b) return false;
    var ca = D.G.civs[a], cb = D.G.civs[b];
    if (ca.raider || cb.raider) return !(ca.raider && cb.raider);
    return !!ca.war[b];
  };

  // ------------------------------------------------------------ log / story / fx
  D.log = function (text, kind, x, y, civIds) {
    var G = D.G;
    if (civIds && G.human >= 0) {
      var h = G.civs[G.human], known = false;
      for (var k = 0; k < civIds.length; k++) if (civIds[k] === G.human || h.contact[civIds[k]]) known = true;
      if (!known) return;
    }
    G.log.push({ y: G.year, t: text, k: kind || 'info', x: x, yy: y });
    if (G.log.length > 250) G.log.splice(0, G.log.length - 250);
  };
  // the player's own deeds, kept for the retelling at the end
  D.mark = function (kind, text) { var G = D.G; (G.marks || (G.marks = [])).push({ y: G.year, k: kind, t: text }); };
  D.tally = function (key) { var G = D.G, st = G.stats || (G.stats = {}); st[key] = (st[key] || 0) + 1; };
  D.story = function (s) {
    var G = D.G;
    s.year = s.year || G.year;
    G.stories.push(s);
    if (G.human < 0 && G.stories.length > 40) G.stories.shift();
    G.chronicle.push({ y: s.year, title: s.title, text: s.text });
  };
  D.fx = function (o) { R.fx.push(o); if (R.fx.length > 60) R.fx.shift(); };

  // ------------------------------------------------------------ new game
  function makeCiv(id, def, raider) {
    var techs = { agriculture: 1 };
    (def.techs || []).forEach(function (t) { techs[t] = 1; });
    return {
      id: id, key: def.key, name: def.name, adj: def.adj, leader: def.leader, title: def.title || '', color: def.color, ink: def.ink,
      raider: !!raider, alive: false, emerged: false, human: false, landless: false, gold: 25, sciRate: 0.6, research: null, sci: 0,
      techs: techs, war: {}, contact: {}, att: {}, warSince: {}, lastTrade: {}, culture: 0, wondersBuilt: 0, nameIdx: 0, capital: 0,
      res: {}, lux: 0, income: 0, sciIncome: 0, citiesLost: 0, citiesTaken: 0, fallYear: 0
    };
  }

  D.newGame = function (opts) {
    opts = opts || {};
    var seed = opts.seed || (Math.floor(Math.random() * 1e9) + 1);
    var G = D.G = {
      v: 1, seed: seed, turn: 0, year: D.START_YEAR, difficulty: opts.difficulty || 'governor', human: -1,
      map: D.generateMap(seed), civs: [], cities: {}, units: {}, nextId: 1, log: [], stories: [], chronicle: [], seen: {},
      wonders: {}, explored: new Array(N).fill(0), drought: 0, tradeBroken: false, prompts: [], diplo: [], over: false, seaWave: 0
    };
    D.CIVS.forEach(function (c, i) { G.civs.push(makeCiv(i, c, false)); });
    G.barb = G.civs.length; G.civs.push(makeCiv(G.barb, D.RAIDER_CIVS.barb, true));
    G.sea = G.civs.length; G.civs.push(makeCiv(G.sea, D.RAIDER_CIVS.sea, true));
    G.civs[G.barb].alive = G.civs[G.sea].alive = true;
    if (opts.civKey) {
      G.civs.forEach(function (c) { if (c.key === opts.civKey) { c.human = true; G.human = c.id; } });
    }
    D.rebuildRuntime();
    G.civs.forEach(function (c) { if (!c.raider && D.civDef(c).start >= D.START_YEAR) D.emerge(c, true); });
    D.updateTerritory();
    D.refreshUnits();
    D.startHumanTurn();
    return G;
  };

  D.rebuildRuntime = function () {
    var G = D.G, k;
    R.ug = new Array(N).fill(null);
    R.cityGrid = new Int32Array(N);
    R.owner = new Int16Array(N).fill(-1);
    R.ownerDist = new Uint8Array(N);
    R.workedBy = new Int32Array(N);
    R.visible = new Uint8Array(N);
    R.calc = {}; R.fx = []; R.routes = null;
    for (k in G.units) { var u = G.units[k], i = u.y * W + u.x; (R.ug[i] || (R.ug[i] = [])).push(u); }
    for (k in G.cities) {
      var c = G.cities[k]; R.cityGrid[c.y * W + c.x] = c.id;
      c.worked.forEach(function (j) { R.workedBy[j] = c.id; });
    }
    D.updateTerritory();
    D.updateVisibility();
  };

  // ------------------------------------------------------------ territory & resources
  D.cityRadius = function (c) { return c.culture < 10 ? 1 : (c.culture < 120 ? 2 : 3); };

  D.updateTerritory = function () {
    var G = D.G, k, own = R.owner, od = R.ownerDist, cul = new Int32Array(N);
    own.fill(-1); od.fill(99);
    for (k in G.cities) {
      var c = G.cities[k], r = D.cityRadius(c);
      for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
        var x = c.x + dx, y = c.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        if (r >= 2 && Math.abs(dx) === r && Math.abs(dy) === r) continue;
        var d = Math.max(Math.abs(dx), Math.abs(dy)), i = y * W + x;
        if (d < od[i] || (d === od[i] && c.culture > cul[i])) { own[i] = c.owner; od[i] = d; cul[i] = c.culture; }
      }
    }
    G.civs.forEach(function (cv) { cv.res = {}; cv.lux = 0; });
    var res = G.map.res;
    for (var i2 = 0; i2 < N; i2++) {
      if (res[i2] && own[i2] >= 0) { var cv = G.civs[own[i2]]; cv.res[res[i2]] = (cv.res[res[i2]] || 0) + 1; }
    }
    G.civs.forEach(function (cv) { for (var r2 in cv.res) if (D.RES[r2].kind === 'luxury') cv.lux++; });
  };

  // ------------------------------------------------------------ trade routes
  // Every city with Trade sends out caravans (or ships) to foreign cities it knows and is at peace with:
  // one route, plus one each for a Marketplace and a Harbor. A route pays trade to both ends and is the
  // only way metals and horses cross a border: goods pass from hand to hand, so a kingdom can buy whatever
  // any kingdom on its web of open roads holds. An enemy or raider standing on a road plunders it.
  D.ROUTE_LAND = 15; D.ROUTE_SEA = 30;
  D.markRoutes = function () { R.routes = null; };
  function routeRaider(a, b) { // the owner (+1) of a hostile unit sitting on the road, or 0
    var G = D.G, dx = b.x - a.x, dy = b.y - a.y, n = Math.max(Math.abs(dx), Math.abs(dy));
    for (var q = 1; q < n; q++) {
      var us = R.ug[Math.round(a.y + dy * q / n) * W + Math.round(a.x + dx * q / n)];
      if (!us) continue;
      for (var k = 0; k < us.length; k++) {
        var u = us[k], uc = G.civs[u.owner];
        if (D.UNITS[u.type].a > 0 && (uc.raider || uc.war[a.owner] || uc.war[b.owner])) return u.owner + 1;
      }
    }
    return 0;
  }
  function buildRoutes() {
    var G = D.G, by = {}, into = {}, link = {}, list = [], cities = [], k;
    R.routes = { by: by, into: into, link: link, list: list };
    if (G.tradeBroken) return;
    for (k in G.cities) cities.push(G.cities[k]);
    cities.forEach(function (a) {
      var ca = G.civs[a.owner];
      if (ca.raider || !ca.techs.trade) return;
      var slots = 1 + (a.bld.indexOf('market') >= 0 ? 1 : 0) + (a.bld.indexOf('harbor') >= 0 ? 1 : 0), cand = [], coast = ca.techs.sailing && D.isCoastal(a.x, a.y);
      var wants = ['copper', 'tin', 'horses'].filter(function (r) { return !ca.res[r]; });
      cities.forEach(function (b) {
        var cb = G.civs[b.owner];
        if (b.owner === a.owner || cb.raider || !ca.contact[b.owner] || ca.war[b.owner]) return;
        var d = D.dist(a.x, a.y, b.x, b.y), sea = false;
        if (d > D.ROUTE_LAND) { if (d <= D.ROUTE_SEA && coast && D.isCoastal(b.x, b.y)) sea = true; else return; }
        var val = 1 + Math.floor((a.pop + b.pop) / 5) + Math.floor(d / 7) + (sea ? 1 : 0);
        cand.push({ from: a.id, to: b.id, owner: a.owner, civ: b.owner, d: d, sea: sea, val: val, pri: val + (wants.some(function (r) { return cb.res[r]; }) ? 4 : 0) });
      });
      cand.sort(function (p1, p2) { return p2.pri - p1.pri || p1.d - p2.d || p1.to - p2.to; });
      var chosen = [], seen = {};
      // a city hosts only so many visiting caravans, and two cities share one road rather than running one each way
      function open(c) {
        var t = G.cities[c.to], cap = 2 + (t.bld.indexOf('market') >= 0 ? 1 : 0) + (t.bld.indexOf('harbor') >= 0 ? 1 : 0);
        if ((into[c.to] || []).length >= cap) return false;
        return !(by[c.to] || []).some(function (r) { return r.to === a.id; });
      }
      cand.forEach(function (c) { if (chosen.length < slots && !seen[c.civ] && open(c)) { seen[c.civ] = 1; chosen.push(c); } }); // spread across kingdoms first
      cand.forEach(function (c) { if (chosen.length < slots && chosen.indexOf(c) < 0 && open(c)) chosen.push(c); });
      chosen.forEach(function (rt) {
        rt.raided = routeRaider(a, G.cities[rt.to]);
        list.push(rt); (by[a.id] || (by[a.id] = [])).push(rt); (into[rt.to] || (into[rt.to] = [])).push(rt);
        if (!rt.raided) { (link[a.owner] || (link[a.owner] = {}))[rt.civ] = 1; (link[rt.civ] || (link[rt.civ] = {}))[a.owner] = 1; }
      });
    });
  }
  D.routes = function () { if (!R.routes) buildRoutes(); return R.routes; };
  // every kingdom this one can reach along unbroken roads (not counting itself)
  D.tradeNet = function (civId) {
    var rs = D.routes(), nets = rs.nets || (rs.nets = {});
    if (nets[civId]) return nets[civId];
    var seen = {}, queue = [civId], out = []; seen[civId] = 1;
    while (queue.length) { var L = rs.link[queue.shift()]; for (var k in L) if (!seen[k]) { seen[k] = 1; out.push(+k); queue.push(+k); } }
    return (nets[civId] = out);
  };
  D.routeTrade = function (city) { // trade this city earns from caravans: its own routes in full, visiting ones at half
    var rs = D.routes(), t = 0, a = rs.by[city.id], b = rs.into[city.id], k;
    if (a) for (k = 0; k < a.length; k++) if (!a[k].raided) t += a[k].val;
    if (b) for (k = 0; k < b.length; k++) if (!b[k].raided) t += Math.ceil(b[k].val / 2);
    return t;
  };
  // once a turn: whoever sits on a caravan road takes its goods
  D.routeTurn = function () {
    var G = D.G; D.markRoutes();
    var list = D.routes().list, told = G.raidTold || (G.raidTold = {});
    list.forEach(function (rt) {
      if (!rt.raided) return;
      var rc = G.civs[rt.raided - 1], a = G.cities[rt.from], b = G.cities[rt.to], key = rt.from + '-' + rt.to, loot = rt.val * 2;
      if (!rc.raider) rc.gold += loot;
      if (rc.human) D.log('Your soldiers plunder a caravan on the ' + a.name + '–' + b.name + ' road: +' + loot + ' gold.', 'good', a.x, a.y);
      else if ((rt.owner === G.human || rt.civ === G.human) && !(told[key] > G.turn - 6)) { told[key] = G.turn; D.log(rc.name + ' are plundering your caravans between ' + a.name + ' and ' + b.name + '. Drive them off the road.', 'bad', Math.round((a.x + b.x) / 2), Math.round((a.y + b.y) / 2)); }
    });
  };
  D.tradePartnerHas = function (civ, r) {
    var G = D.G;
    if (!civ.techs.trade || G.tradeBroken) return false;
    var net = D.tradeNet(civ.id);
    for (var k = 0; k < net.length; k++) { var o = G.civs[net[k]]; if (o.alive && !civ.war[o.id] && o.res[r]) return true; }
    return false;
  };
  D.hasRes = function (civ, r) {
    var G = D.G;
    if (civ.raider) return true;
    if (r === 'horses' && civ.key === 'mitanni') return true;
    if (civ.res[r]) return true;
    if ((r === 'copper' || r === 'tin') && G.wonders.ugarit && G.wonders.ugarit.civ === civ.id) return true;
    return D.tradePartnerHas(civ, r);
  };
  D.hasNeed = function (civ, need) {
    if (!need) return true;
    if (need === 'bronze') return D.hasRes(civ, 'copper') && D.hasRes(civ, 'tin');
    return D.hasRes(civ, need);
  };
  D.ownsWonder = function (civ, w) { var G = D.G; return !!(G.wonders[w] && G.wonders[w].civ === civ.id); };

  // ------------------------------------------------------------ yields
  D.tileYield = function (i, civ, city) {
    var m = D.G.map, tk = m.t[i], ter = D.TERRAIN[tk], f = ter.food, p = ter.prod, t = ter.trade, r = m.res[i];
    if (r) { var rd = D.RES[r]; if (!rd.reveal || (civ && civ.techs[rd.reveal])) { f += rd.food; p += rd.prod; t += rd.trade; } }
    if (m.river[i]) t += 1;
    if (m.irr[i]) f += 1;
    if (m.mine[i]) p += 2;
    if (m.road[i] && FLAT[tk]) t += 1;
    if (civ) {
      if (civ.key === 'elam' && (tk === 'hills' || tk === 'mount')) p += 1;
      if (ter.water) {
        if (civ.key === 'minoa') t += 1;
        if (D.ownsWonder(civ, 'knossos')) t += 1;
        if (city && city.bld.indexOf('harbor') >= 0) f += 1;
      }
    }
    return { f: f, p: p, t: t };
  };

  D.isCoastal = function (x, y) {
    var t = D.G.map.t;
    for (var k = 0; k < 8; k++) {
      var xx = x + D.NEIGH[k][0], yy = y + D.NEIGH[k][1];
      if (xx >= 0 && yy >= 0 && xx < W && yy < H) { var tt = t[yy * W + xx]; if (tt === 'coast' || tt === 'sea') return true; }
    }
    return false;
  };

  D.contentCap = function (city, civ) {
    var G = D.G, b = city.bld, c = civ.human ? D.DIFFICULTY[G.difficulty].content : 4;
    c += civ.lux;
    if (b.indexOf('temple') >= 0) c += 2;
    if (b.indexOf('courthouse') >= 0) c += 1;
    if (b.indexOf('market') >= 0) c += 1;
    if (civ.techs.kingship) c += 1;
    if (D.ownsWonder(civ, 'sphinx')) c += 1;
    if (civ.key === 'babylon') c += 1;
    if (G.wonders.karnak && G.wonders.karnak.city === city.id) c += 3;
    var us = R.ug[city.y * W + city.x];
    if (us) for (var k = 0; k < us.length; k++) if (us[k].owner === city.owner && D.isMilitary(us[k])) { c += 1; break; }
    return c;
  };

  // Chooses worked tiles and computes everything a city makes each turn.
  D.cityCalc = function (city, assign) {
    var G = D.G, civ = G.civs[city.owner], ci = city.y * W + city.x, k;
    var content = D.contentCap(city, civ), workers = Math.min(city.pop, content);
    if (assign !== false) {
      for (k = 0; k < city.worked.length; k++) if (R.workedBy[city.worked[k]] === city.id) R.workedBy[city.worked[k]] = 0;
      var cand = [];
      for (k = 0; k < CROSS.length; k++) {
        var x = city.x + CROSS[k][0], y = city.y + CROSS[k][1];
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        var i = y * W + x;
        if (R.owner[i] !== -1 && R.owner[i] !== city.owner) continue;
        if (R.workedBy[i] || R.cityGrid[i]) continue;
        var us = R.ug[i];
        if (us && D.atWar(us[0].owner, city.owner)) continue;
        var yl = D.tileYield(i, civ, city);
        cand.push({ i: i, f: yl.f, p: yl.p, t: yl.t });
      }
      var w = FOCUS[city.focus] || FOCUS.balanced, chosen = [], foodSoFar = 0;
      var cy0 = D.tileYield(ci, civ, city);
      foodSoFar = cy0.f + 1;
      for (var n = 0; n < workers && cand.length; n++) {
        var sur = foodSoFar - city.pop * 2, wf = sur < 2 ? w.f + 3 : (sur > 4 ? Math.max(0.5, w.f - 2) : w.f), bi = 0, bs = -1;
        for (k = 0; k < cand.length; k++) {
          var s = cand[k].f * wf + cand[k].p * w.p + cand[k].t * w.t;
          if (s > bs) { bs = s; bi = k; }
        }
        foodSoFar += cand[bi].f; chosen.push(cand[bi].i); cand.splice(bi, 1);
      }
      city.worked = chosen;
      for (k = 0; k < chosen.length; k++) R.workedBy[chosen[k]] = city.id;
    }
    var cy = D.tileYield(ci, civ, city), food = cy.f, sh = Math.max(1, cy.p) + 1, tr = cy.t + 2;
    if (FLAT[G.map.t[ci]] && !G.map.irr[ci]) food += 1;
    for (k = 0; k < city.worked.length; k++) { var yy = D.tileYield(city.worked[k], civ, city); food += yy.f; sh += yy.p; tr += yy.t; }
    if (D.ownsWonder(civ, 'gardens')) food += 1;
    if (G.drought > 0) food -= 2;
    var b = city.bld, isCap = b.indexOf('palace') >= 0;
    var caravans = D.routeTrade(city); tr += caravans;
    if (G.tradeBroken) tr = Math.floor(tr * 0.7);
    var cap = civ.capital ? G.cities[civ.capital] : null;
    var dcap = isCap ? 0 : (cap ? D.dist(city.x, city.y, cap.x, cap.y) : 14);
    var rate = Math.min(0.6, dcap * 0.03);
    if (b.indexOf('courthouse') >= 0 || D.ownsWonder(civ, 'hammurabi')) rate /= 2;
    var lost = Math.floor(tr * rate); tr -= lost;
    if (G.wonders.pyramids && G.wonders.pyramids.city === city.id) sh = Math.round(sh * 1.25);
    if (!civ.human) sh = Math.round(sh * D.DIFFICULTY[G.difficulty].aiProd);
    var sci = Math.round(tr * civ.sciRate), gold = tr - sci;
    var sm = 1 + (b.indexOf('school') >= 0 ? 0.5 : 0) + (civ.key === 'sumer' ? 0.25 : 0);
    sci = Math.round(sci * sm);
    if (isCap) sci += 3;
    if (G.wonders.ziggurat && G.wonders.ziggurat.city === city.id) sci += 3;
    if (D.ownsWonder(civ, 'gilgamesh')) sci += 2;
    var gm = 1 + (b.indexOf('market') >= 0 ? 0.5 : 0) + (civ.key === 'canaan' ? 0.25 : 0) + ((G.wonders.ugarit && G.wonders.ugarit.city === city.id) ? 0.5 : 0);
    gold = Math.round(gold * gm);
    if (civ.key === 'kerma') gold += 2;
    var cul = 0, up = 0;
    for (k = 0; k < b.length; k++) { var bd = D.BUILDINGS[b[k]]; cul += bd.culture || 0; up += bd.upkeep || 0; }
    for (var wk in G.wonders) if (G.wonders[wk].city === city.id) cul += 3;
    if (G.wonders.ziggurat && G.wonders.ziggurat.city === city.id) cul += 3;
    if (G.wonders.karnak && G.wonders.karnak.city === city.id) cul += 3;
    if (D.ownsWonder(civ, 'abusimbel')) cul += 2;
    var out = {
      food: food, shields: sh, trade: tr, caravans: caravans, corruption: lost, sci: sci, gold: gold, culture: cul, upkeep: up,
      content: content, workers: workers, unhappy: city.pop - workers, surplus: food - city.pop * 2, box: 16 + city.pop * 8
    };
    R.calc[city.id] = out;
    return out;
  };

  // ------------------------------------------------------------ production
  D.unitAvailable = function (civ, type) {
    var d = D.UNITS[type];
    if (!d || d.raider) return false;
    if (d.civ && d.civ !== civ.key) return false;
    if (!d.civ && REPLACED[civ.key] && REPLACED[civ.key][type]) return false;
    if (d.tech && !civ.techs[d.tech]) return false;
    return true;
  };
  D.itemName = function (it) {
    if (!it) return '—';
    if (it.kind === 'wealth') return 'Tribute';
    return it.kind === 'unit' ? D.UNITS[it.id].name : (it.kind === 'bldg' ? D.BUILDINGS[it.id].name : D.WONDERS[it.id].name);
  };
  D.itemCost = function (city, it) {
    var civ = D.G.civs[city.owner];
    if (it.kind === 'wealth') return 1e9;
    if (it.kind === 'unit') return D.UNITS[it.id].cost;
    if (it.kind === 'bldg') { var c = D.BUILDINGS[it.id].cost; if (it.id === 'walls' && civ.key === 'troy') c = Math.round(c / 2); return c; }
    var wc = D.WONDERS[it.id].cost; if (civ.key === 'egypt') wc = Math.round(wc * 0.8); return wc;
  };
  D.buildOptions = function (city) {
    var G = D.G, civ = G.civs[city.owner], out = [], k, coastal = D.isCoastal(city.x, city.y);
    for (k in D.UNITS) {
      var d = D.UNITS[k];
      if (!D.unitAvailable(civ, k)) continue;
      if (d.naval && !coastal) continue;
      var ok = D.hasNeed(civ, d.needs);
      out.push({ kind: 'unit', id: k, cost: d.cost, ok: ok, why: ok ? '' : (d.needs === 'bronze' ? 'Needs Copper and Tin' : 'Needs Horses') });
    }
    for (k in D.BUILDINGS) {
      var b = D.BUILDINGS[k];
      if (city.bld.indexOf(k) >= 0) continue;
      if (k === 'palace') { if (civ.capital && G.cities[civ.capital]) continue; }
      else if (b.tech && !civ.techs[b.tech]) continue;
      if (b.coastal && !coastal) continue;
      out.push({ kind: 'bldg', id: k, cost: D.itemCost(city, { kind: 'bldg', id: k }), ok: true });
    }
    for (k in D.WONDERS) {
      if (G.wonders[k] || !civ.techs[D.WONDERS[k].tech]) continue;
      var elsewhere = false;
      for (var ck in G.cities) { var oc = G.cities[ck]; if (oc.owner === civ.id && oc.id !== city.id && oc.prod && oc.prod.kind === 'wonder' && oc.prod.id === k) elsewhere = true; }
      if (elsewhere) continue;
      out.push({ kind: 'wonder', id: k, cost: D.itemCost(city, { kind: 'wonder', id: k }), ok: true });
    }
    out.push({ kind: 'wealth', id: 'wealth', cost: 0, ok: true });
    return out;
  };
  D.canBuildItem = function (city, it) {
    var o = D.buildOptions(city);
    for (var k = 0; k < o.length; k++) if (o[k].kind === it.kind && o[k].id === it.id) return o[k].ok;
    return false;
  };
  D.buyCost = function (city) {
    if (!city.prod || city.prod.kind === 'wonder' || city.prod.kind === 'wealth') return -1;
    var rem = D.itemCost(city, city.prod) - city.shields;
    if (rem <= 0) return 0;
    var c = rem * 2 + Math.floor(rem * rem / 20);
    if (city.shields === 0) c *= 2;
    return c;
  };
  D.buy = function (city) {
    var civ = D.G.civs[city.owner], c = D.buyCost(city);
    if (c <= 0 || civ.gold < c) return false;
    civ.gold -= c; city.shields = D.itemCost(city, city.prod);
    return true;
  };

  function newUnitVet(city, civ, def) {
    if (def.a <= 0) return false;
    if (civ.key === 'akkad') return true;
    if (def.naval) return false;
    return city.bld.indexOf('barracks') >= 0 || D.ownsWonder(civ, 'liongate');
  }

  function completeProduction(city) {
    var G = D.G, civ = G.civs[city.owner], it = city.prod;
    if (it && !D.canBuildItem(city, it)) { it = city.prod = null; }
    if (!it) { needOrders(city); return; }
    if (it.kind === 'wealth') { civ.gold += city.shields; city.shields = 0; if (!civ.human && D.rand() < 0.2) { city.prod = null; needOrders(city); } return; }
    var cost = D.itemCost(city, it);
    if (city.shields < cost) return;
    if (it.kind === 'unit') {
      var d = D.UNITS[it.id];
      if (d.pop && city.pop <= d.pop) return;
      city.shields -= cost;
      if (d.pop) city.pop -= d.pop;
      D.createUnit(it.id, city.owner, city.x, city.y, newUnitVet(city, civ, d));
      done(city, d.name, 'unit'); if (civ.human) D.log(city.name + ' trains ' + (/s$/.test(d.name) ? '' : 'a ') + d.name + '.', 'build', city.x, city.y);
      if (d.settle || d.work || !civ.human) { city.prod = null; needOrders(city); }
    } else if (it.kind === 'bldg') {
      city.shields -= cost; city.bld.push(it.id);
      if (it.id === 'palace') civ.capital = city.id;
      done(city, D.BUILDINGS[it.id].name, 'bldg'); if (civ.human) D.log(city.name + ' completes ' + D.BUILDINGS[it.id].name + '.', 'build', city.x, city.y);
      city.prod = null; needOrders(city);
    } else {
      city.shields -= cost;
      G.wonders[it.id] = { civ: civ.id, city: city.id, year: G.year };
      civ.wondersBuilt++;
      var wd = D.WONDERS[it.id];
      done(city, wd.name, 'wonder'); if (civ.human) D.mark('wonder', wd.name + ', in ' + city.name);
      if (civ.human) D.story({ title: wd.name, art: 'wonder', text: 'In ' + city.name + ', the work of generations is finished. ' + wd.lore + '\n\n' + wd.desc + '\n\nWhatever becomes of your people, this will be remembered.' });
      else D.log('The ' + civ.adj + 's complete the ' + wd.name + ' in ' + city.name + '.', 'wonder', city.x, city.y, [civ.id]);
      city.prod = null; needOrders(city);
    }
  }
  // what the player's cities finished this turn, for the notice shown when the turn comes round
  function done(city, name, kind) { var G = D.G; if (!G.civs[city.owner].human) return; city.last = { n: name, t: G.turn + 1 }; (G.done || (G.done = [])).push({ c: city.id, city: city.name, n: name, k: kind, x: city.x, y: city.y }); }
  function needOrders(city) {
    var G = D.G, civ = G.civs[city.owner];
    if (civ.human) { if (!G.prompts.some(function (p) { return p.type === 'city' && p.id === city.id; })) G.prompts.push({ type: 'city', id: city.id }); }
    else if (D.aiPickProd) city.prod = D.aiPickProd(civ, city);
  }
  D.setProduction = function (city, it) {
    var same = city.prod && city.prod.kind === it.kind && city.prod.id === it.id;
    if (!same && city.prod && city.prod.kind !== it.kind && (city.prod.kind === 'wonder' || it.kind === 'wonder')) city.shields = Math.floor(city.shields * 0.5);
    city.prod = { kind: it.kind, id: it.id };
  };

  // ------------------------------------------------------------ cities
  D.canFoundAt = function (civId, x, y) {
    var G = D.G, i = y * W + x, t = G.map.t[i];
    if (D.TERRAIN[t].water || t === 'mount') return false;
    if (R.owner[i] !== -1 && R.owner[i] !== civId) return false;
    for (var k in G.cities) { var c = G.cities[k]; if (D.dist(c.x, c.y, x, y) < 3) return false; }
    return true;
  };

  D.nextCityName = function (civ) {
    var def = D.civDef(civ), names = def.cities || [], G = D.G;
    while (civ.nameIdx < names.length) {
      var nm = names[civ.nameIdx++], used = false;
      for (var k in G.cities) if (G.cities[k].name === nm) used = true;
      if (!used) return nm;
    }
    civ.nameIdx++;
    return 'New ' + (names[(civ.nameIdx - 1) % Math.max(1, names.length)] || civ.name);
  };

  D.foundCity = function (civId, x, y, name) {
    var G = D.G, civ = G.civs[civId], i = y * W + x;
    var c = { id: G.nextId++, name: name || D.nextCityName(civ), owner: civId, x: x, y: y, pop: 1, food: 0, shields: 0, prod: null, bld: [],
      culture: 0, worked: [], focus: 'balanced', founded: G.year, orig: civId };
    G.cities[c.id] = c; R.cityGrid[i] = c.id; D.markRoutes();
    if (civ.human) { D.tally('founded'); D.mark('found', c.name); }
    G.map.road[i] = 1; G.map.mine[i] = 0;
    if (!civ.capital || !G.cities[civ.capital]) { c.bld.push('palace'); civ.capital = c.id; }
    civ.landless = false;
    D.updateTerritory();
    D.cityCalc(c);
    if (civ.human) { D.updateVisibility(); c.prod = { kind: 'unit', id: 'warrior' }; G.prompts.push({ type: 'city', id: c.id }); }
    else if (D.aiPickProd) c.prod = D.aiPickProd(civ, c);
    return c;
  };

  D.destroyCity = function (city) {
    var G = D.G;
    for (var k = 0; k < city.worked.length; k++) if (R.workedBy[city.worked[k]] === city.id) R.workedBy[city.worked[k]] = 0;
    R.cityGrid[city.y * W + city.x] = 0;
    for (var wk in G.wonders) if (G.wonders[wk].city === city.id) G.wonders[wk].city = 0, G.wonders[wk].lost = true;
    delete G.cities[city.id];
    var civ = G.civs[city.owner];
    if (civ.capital === city.id) movePalace(civ);
    D.updateTerritory();
  };

  function movePalace(civ) {
    var cs = D.citiesOf(civ.id), best = null;
    cs.forEach(function (c) { if (!best || c.pop > best.pop) best = c; });
    civ.capital = 0;
    if (best) { best.bld.push('palace'); civ.capital = best.id; }
  }

  D.captureCity = function (city, newOwner, unit) {
    var G = D.G, old = G.civs[city.owner], nw = G.civs[newOwner], wasCap = old.capital === city.id;
    D.markRoutes();
    if (nw.human) { D.tally('taken'); D.mark('take', city.name + ', from the ' + old.adj + 's'); }
    else if (old.human && nw.key === 'barb') D.mark('raid', city.name); // raiders loot and leave: the city is not lost
    else if (old.human) { D.tally('sacked'); D.mark('lose', city.name + ', to the ' + nw.adj + 's'); }
    if (nw.key === 'barb' && !old.raider) {
      // raiders from the hills do not stay: they loot, burn and go home
      var loot = Math.min(old.gold, 15 + city.pop * 5);
      old.gold -= loot;
      D.unitsAt(city.x, city.y).slice().forEach(function (u) { if (u.owner === city.owner) D.killUnit(u, true); });
      if (city.pop > 1) city.pop--;
      var bl = city.bld.filter(function (b) { return b !== 'palace'; });
      if (bl.length) { var lostB = D.pick(bl); city.bld.splice(city.bld.indexOf(lostB), 1); }
      city.shields = 0;
      D.fx({ type: 'burn', x: city.x, y: city.y });
      D.log(city.name + ' is sacked by raiders, who carry off ' + loot + ' gold.', old.human ? 'bad' : 'war', city.x, city.y, [old.id]);
      if (unit) { var hx = unit.x, hy = unit.y; D.killUnit(unit, true); void hx; void hy; }
      return 'sacked';
    }
    var plunder = Math.min(old.gold, 10 + city.pop * 6);
    if (nw.key === 'mycenae') plunder = Math.min(old.gold, plunder * 2);
    old.gold -= plunder; nw.gold += plunder;
    old.citiesLost++; nw.citiesTaken++;
    // garrison remnants are lost
    D.unitsAt(city.x, city.y).slice().forEach(function (u) { if (u.owner === city.owner) D.killUnit(u, true); });
    var raze = false;
    if (nw.raider) raze = city.pop <= 3 || (nw.key === 'barb' && city.pop <= 4);
    var human = G.human >= 0 && (old.human || nw.human);
    var txt = nw.raider ? (raze ? city.name + ' is sacked and burned by the ' + nw.name + '.' : city.name + ' falls to the ' + nw.name + '.')
      : 'The ' + nw.adj + 's capture ' + city.name + ' from the ' + old.adj + 's.';
    D.log(txt, old.human ? 'bad' : (nw.human ? 'good' : 'war'), city.x, city.y, [old.id, nw.raider ? old.id : nw.id]);
    D.fx({ type: 'burn', x: city.x, y: city.y });
    if (old.human && wasCap) D.story({ title: 'The Capital Has Fallen', art: 'war', text: city.name + ', the seat of your throne, has been taken by the ' + nw.name + '. The king lists will record a break here. Your court flees to rule from what remains.' });
    if (raze) {
      D.destroyCity(city);
    } else {
      for (var k = 0; k < city.worked.length; k++) if (R.workedBy[city.worked[k]] === city.id) R.workedBy[city.worked[k]] = 0;
      city.worked = [];
      city.owner = newOwner;
      city.pop = Math.max(1, nw.raider ? Math.ceil(city.pop / 2) : city.pop - 1);
      city.bld = city.bld.filter(function (b) { return b !== 'palace' && D.rand() > 0.4; });
      city.prod = null; city.shields = 0; city.food = 0;
      for (var wk in G.wonders) if (G.wonders[wk].city === city.id) G.wonders[wk].civ = newOwner;
      if (wasCap) movePalace(old);
      if (!nw.raider && (!nw.capital || !G.cities[nw.capital])) { city.bld.push('palace'); nw.capital = city.id; nw.landless = false; }
      D.updateTerritory();
      D.cityCalc(city);
      if (nw.human) G.prompts.push({ type: 'city', id: city.id });
      else if (!nw.raider && D.aiPickProd) city.prod = D.aiPickProd(nw, city);
    }
    D.checkElimination(old);
    if (human) D.updateVisibility();
  };

  D.checkElimination = function (civ) {
    var G = D.G;
    if (civ.raider || !civ.alive) return;
    if (D.citiesOf(civ.id).length) return;
    var us = D.unitsOf(civ.id);
    if (us.some(function (u) { return D.UNITS[u.type].settle; })) return;
    if (civ.landless && us.some(D.isMilitary)) return;
    us.forEach(function (u) { D.killUnit(u, true); });
    civ.alive = false; civ.fallYear = G.year;
    G.civs.forEach(function (o) { delete o.war[civ.id]; });
    civ.war = {};
    D.log('The ' + civ.adj + ' kingdom is no more.', 'war', undefined, undefined, [civ.id]);
    if (civ.human) { G.over = true; G.defeat = true; }
    else if (G.human >= 0 && G.civs[G.human].contact[civ.id]) {
      D.story({ title: 'The Fall of ' + civ.name, art: 'ruin', text: 'Word comes by caravan and by rumour: ' + civ.name + ' is gone. Its last city has fallen, its king lists end mid-line, and its gods have been carried off to other temples.\n\nIn ' + D.yearLabel(G.year) + ', one fewer voice answers when the Great Kings write to one another.' });
    }
  };

  // ------------------------------------------------------------ units
  D.createUnit = function (type, owner, x, y, vet) {
    var G = D.G, d = D.UNITS[type], civ = G.civs[owner];
    var hp = 3 + (vet ? 1 : 0) + (civ.key === 'sea' ? 1 : 0);
    var u = { id: G.nextId++, type: type, owner: owner, x: x, y: y, hp: hp, max: hp, mv: d.mv * 3, vet: !!vet, fort: false, sleep: false, go: null, auto: null, work: null };
    G.units[u.id] = u;
    var i = y * W + x; (R.ug[i] || (R.ug[i] = [])).push(u);
    return u;
  };
  D.killUnit = function (u, quiet) {
    var G = D.G, i = u.y * W + u.x, a = R.ug[i];
    if (a) { var k = a.indexOf(u); if (k >= 0) a.splice(k, 1); if (!a.length) R.ug[i] = null; }
    delete G.units[u.id];
    u.dead = true;
    if (!quiet) D.checkElimination(G.civs[u.owner]);
  };
  function setPos(u, x, y) {
    var i = u.y * W + u.x, a = R.ug[i];
    if (a) { var k = a.indexOf(u); if (k >= 0) a.splice(k, 1); if (!a.length) R.ug[i] = null; }
    u.x = x; u.y = y; i = y * W + x; (R.ug[i] || (R.ug[i] = [])).push(u);
  }
  D.embarked = function (u) {
    var d = D.UNITS[u.type];
    return !d.naval && !d.amphibious && D.isWater(u.y * W + u.x) && !R.cityGrid[u.y * W + u.x];
  };

  // What happens if unit u steps from (fx,fy) to (tx,ty): 'move' | 'attack' | 'capture' | null
  D.enterFrom = function (u, fx, fy, tx, ty) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return null;
    var G = D.G, def = D.UNITS[u.type], civ = G.civs[u.owner], i = ty * W + tx, ter = G.map.t[i], water = !!D.TERRAIN[ter].water;
    var cid = R.cityGrid[i], city = cid ? G.cities[cid] : null;
    var fi = fy * W + fx, fromWater = D.isWater(fi) && !R.cityGrid[fi];
    if (def.naval) {
      if (!water) { if (!(city && city.owner === u.owner)) return null; }
      else if (ter === 'sea' && !def.ocean && !civ.techs.seafaring) return null;
    } else if (water) {
      if (!def.amphibious) {
        if (civ.raider || !civ.techs.sailing) return null;
        if (ter === 'sea' && !civ.techs.seafaring) return null;
      }
    }
    var us = R.ug[i], enemy = false, foreign = false;
    if (us) for (var k = 0; k < us.length; k++) if (us[k].owner !== u.owner) { foreign = true; if (D.atWar(u.owner, us[k].owner)) enemy = true; }
    if (city && city.owner !== u.owner) {
      if (!D.atWar(u.owner, city.owner) || def.naval) return null;
      if (!enemy) {
        if (def.a <= 0) return null;
        if (fromWater && !def.amphibious) return null;
        return 'capture';
      }
    }
    if (enemy) {
      if (def.a <= 0) return null;
      if (def.naval) return water ? 'attack' : null;
      if ((water || fromWater) && !def.amphibious) return null;
      return 'attack';
    }
    if (foreign) return null;
    return 'move';
  };
  D.enterInfo = function (u, tx, ty) { return D.enterFrom(u, u.x, u.y, tx, ty); };

  D.moveCost = function (u, fx, fy, tx, ty, forPath) {
    var G = D.G, def = D.UNITS[u.type], m = G.map, fi = fy * W + fx, ti = ty * W + tx;
    if (def.naval) return 3;
    var w0 = D.isWater(fi) && !R.cityGrid[fi], w1 = D.isWater(ti);
    if (def.amphibious) return w1 ? 2 : D.TERRAIN[m.t[ti]].move * 3;
    if (w0 && w1) return 1;
    if (w0 || w1) {
      var civ = G.civs[u.owner];
      if (civ.key === 'minoa' || D.ownsWonder(civ, 'knossos')) return 3;
      return forPath ? 6 : Math.max(3, u.mv);
    }
    if (def.explore) return 3;
    if (m.road[fi] && m.road[ti]) return 1;
    return D.TERRAIN[m.t[ti]].move * 3;
  };

  // tx, ty: the tile being attacked (optional)
  D.attStr = function (u, tx, ty) {
    var a = D.UNITS[u.type].a, civ = D.G.civs[u.owner];
    if (civ.key === 'assyria') a *= 1.15;
    if (civ.human && tx !== undefined && R.owner[ty * W + tx] === u.owner) a *= D.DIFFICULTY[D.G.difficulty].homeAtt || 1; // driving invaders off your own land
    return a * (0.5 + 0.5 * Math.min(1, u.hp / 3));
  };
  D.defStr = function (d, x, y) {
    var G = D.G, def = D.UNITS[d.type], i = y * W + x, civ = G.civs[d.owner];
    if (D.embarked(d)) return 0.8;
    var s = Math.max(0.5, def.d);
    if (def.naval) return s;
    s *= 1 + D.TERRAIN[G.map.t[i]].def;
    var cid = R.cityGrid[i];
    if (cid) {
      var c = G.cities[cid];
      s *= 1.25;
      if (c.bld.indexOf('walls') >= 0 || D.ownsWonder(civ, 'troywalls')) s *= 2;
      else if (c.pop > 6) s *= 1.25;
      if (civ.key === 'troy') s *= 1.25;
      if (civ.human) s *= D.DIFFICULTY[G.difficulty].homeDef || 1; // your own people fight hardest for their homes
    } else if (d.fort) s *= 1.25;
    if (G.map.river[i]) s *= 1.15;
    return s;
  };
  D.bestDefender = function (x, y, vsOwner) {
    var us = D.unitsAt(x, y), best = null, bs = -1;
    for (var k = 0; k < us.length; k++) {
      if (!D.atWar(vsOwner, us[k].owner) || !D.isMilitary(us[k])) continue;
      var s = D.defStr(us[k], x, y) * us[k].hp;
      if (s > bs) { bs = s; best = us[k]; }
    }
    return best;
  };
  // A beaten attacker is not wiped out: it falls back with 1 health left. Raiders, and units already down to 1, fight to the death.
  D.breaksOff = function (u) { return !D.G.civs[u.owner].raider && u.hp > 1; };
  // probability the attacker destroys the defender
  D.winChance = function (u, d, x, y) {
    var A = D.attStr(u, x, y), B = D.defStr(d, x, y), p = A / (A + B), ha = u.hp, hd = d.hp;
    var f = []; // f[a][b] = P(attacker wins | attacker a hp, defender b hp)
    for (var a = 0; a <= ha; a++) { f.push([]); for (var b = 0; b <= hd; b++) f[a].push(a === 0 ? 0 : (b === 0 ? 1 : p * f[a][b - 1] + (1 - p) * f[a - 1][b])); }
    return f[ha][hd];
  };

  D.attack = function (u, tx, ty) {
    var G = D.G, civ = G.civs[u.owner], here = D.unitsAt(tx, ty).filter(function (o) { return D.atWar(u.owner, o.owner); });
    if (!here.length) return { ok: false, why: 'blocked' };
    var d = D.bestDefender(tx, ty, u.owner);
    if (!d) {
      // undefended civilians: seize or scatter them
      here.forEach(function (o) {
        var od = D.UNITS[o.type];
        if ((od.work || od.settle) && !civ.raider) {
          D.killUnit(o, true); D.createUnit('worker', u.owner, tx, ty, false).mv = 0;
          D.log('The ' + civ.adj + 's capture ' + G.civs[o.owner].adj + ' ' + od.name + '.', 'war', tx, ty, [u.owner, o.owner]);
        } else D.killUnit(o, true);
        D.checkElimination(G.civs[o.owner]);
      });
      var r2 = D.enterInfo(u, tx, ty);
      if (r2 === 'move' || r2 === 'capture') return D.moveUnit(u, tx, ty);
      u.mv = Math.max(0, u.mv - 3);
      return { ok: true, kind: 'attack', win: true };
    }
    var dciv = G.civs[d.owner];
    var A = D.attStr(u, tx, ty), B = D.defStr(d, tx, ty), p = A / (A + B), spared = D.breaksOff(u);
    var ah0 = u.hp, dh0 = d.hp, rounds = []; // 1 = the attacker lands a blow, 0 = the defender does
    while (u.hp > 0 && d.hp > 0) { if (D.rand() < p) { d.hp--; rounds.push(1); } else { u.hp--; rounds.push(0); } }
    if (u.hp <= 0 && spared) u.hp = 1;
    u.mv = Math.max(0, u.mv - 3); u.fort = false; u.sleep = false; u.work = null;
    var win = d.hp <= 0, an = D.UNITS[u.type].name, dn = D.UNITS[d.type].name;
    D.fx({ type: 'combat', x: tx, y: ty, fx: u.x, fy: u.y, win: win, a: u.owner, d: d.owner, aid: u.id, did: d.id, at: u.type, dt: d.type,
      ah: ah0, dh: dh0, am: u.max, dm: d.max, rounds: rounds, back: !win && u.hp > 0 });
    if (civ.human) D.tally(win ? 'won' : 'lost'); else if (dciv.human) D.tally(win ? 'lost' : 'won');
    var involved = (civ.human || dciv.human);
    if (win) {
      if (involved) D.log(civ.human ? 'Your ' + an + ' destroys a ' + dciv.adj + ' ' + dn + '.' : dciv.adj === 'Raider' ? 'Raiders are beaten off.' : 'A ' + civ.adj + ' ' + an + ' destroys your ' + dn + '.', civ.human ? 'good' : 'bad', tx, ty);
      D.killUnit(d, true);
      if (!u.vet && D.rand() < 0.5) { u.vet = true; u.max++; u.hp++; }
      D.checkElimination(dciv);
      var r = D.enterInfo(u, tx, ty);
      if (r === 'capture') { setPos(u, tx, ty); D.captureCity(D.cityAt(tx, ty), u.owner, u); u.mv = 0; }
    } else {
      var back = u.hp > 0;
      if (involved) D.log(civ.human ? 'Your ' + an + (back ? ' is beaten back by a ' : ' is lost attacking a ') + dciv.adj + ' ' + dn + '.' : 'Your ' + dn + (back ? ' beats back a ' : ' defeats a ') + civ.adj + ' ' + an + '.', civ.human ? 'bad' : 'good', tx, ty);
      if (!d.vet && D.rand() < 0.5) { d.vet = true; d.max++; }
      if (back) u.mv = 0; else D.killUnit(u);
    }
    return { ok: true, kind: 'attack', win: win, back: !win && u.hp > 0, rounds: rounds.length };
  };

  D.moveUnit = function (u, tx, ty) {
    if (u.mv <= 0) return { ok: false, why: 'nomoves' };
    var kind = D.enterInfo(u, tx, ty);
    if (!kind) return { ok: false, why: 'blocked' };
    if (kind === 'attack') return D.attack(u, tx, ty);
    var cost = D.moveCost(u, u.x, u.y, tx, ty);
    var fx = u.x, fy = u.y;
    setPos(u, tx, ty);
    u.mv = Math.max(0, u.mv - cost); u.fort = false; u.sleep = false; u.work = null;
    if (kind === 'capture') { D.captureCity(D.cityAt(tx, ty), u.owner, u); u.mv = 0; }
    if (u.owner === D.G.human && !u.dead) D.revealAround(u);
    return { ok: true, kind: kind, fx: fx, fy: fy };
  };

  // ------------------------------------------------------------ pathfinding (A*)
  function Heap() { this.a = []; }
  Heap.prototype.push = function (v, p) {
    var a = this.a, i = a.length; a.push([v, p]);
    while (i > 0) { var j = (i - 1) >> 1; if (a[j][1] <= a[i][1]) break; var t = a[j]; a[j] = a[i]; a[i] = t; i = j; }
  };
  Heap.prototype.pop = function () {
    var a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last; var i = 0;
      for (;;) {
        var l = i * 2 + 1, r = l + 1, m = i;
        if (l < a.length && a[l][1] < a[m][1]) m = l;
        if (r < a.length && a[r][1] < a[m][1]) m = r;
        if (m === i) break;
        var t = a[m]; a[m] = a[i]; a[i] = t; i = m;
      }
    }
    return top[0];
  };

  D.findPath = function (u, tx, ty, max) {
    var start = u.y * W + u.x, goal = ty * W + tx;
    if (start === goal) return [];
    var g = new Map(), came = new Map(), open = new Heap(), n = 0, NE = D.NEIGH;
    max = max || 5000;
    g.set(start, 0); open.push(start, 0);
    while (open.a.length) {
      var cur = open.pop();
      if (cur === goal) break;
      if (++n > max) return null;
      var cx = cur % W, cy = (cur - cx) / W, gc = g.get(cur);
      for (var k = 0; k < 8; k++) {
        var nx = cx + NE[k][0], ny = cy + NE[k][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        var ni = ny * W + nx, e = D.enterFrom(u, cx, cy, nx, ny);
        if (!e || (e !== 'move' && ni !== goal)) continue;
        var ng = gc + D.moveCost(u, cx, cy, nx, ny, true);
        if (!g.has(ni) || ng < g.get(ni)) { g.set(ni, ng); came.set(ni, cur); open.push(ni, ng + D.dist(nx, ny, tx, ty) * 1.5); }
      }
    }
    if (!came.has(goal)) return null;
    var path = [], c = goal;
    while (c !== start) { path.push({ x: c % W, y: (c - c % W) / W }); c = came.get(c); }
    path.reverse();
    return path;
  };

  // Walk along a path toward (tx,ty) while moves remain. attackOk: allow the final blow.
  // Returns 'arrived' | 'moving' | 'blocked' | 'fought' | 'dead'
  D.advance = function (u, tx, ty, attackOk, max) {
    if (u.x === tx && u.y === ty) return 'arrived';
    var path = D.findPath(u, tx, ty, max);
    if (!path || !path.length) return 'blocked';
    for (var k = 0; k < path.length && u.mv > 0 && !u.dead; k++) {
      var e = D.enterInfo(u, path[k].x, path[k].y);
      if (!e) return 'blocked';
      if (e !== 'move' && !attackOk) return 'blocked';
      D.moveUnit(u, path[k].x, path[k].y);
      if (u.dead) return 'dead';
      if (e !== 'move') return 'fought';
    }
    return (u.x === tx && u.y === ty) ? 'arrived' : 'moving';
  };

  // ------------------------------------------------------------ worker jobs
  D.canWork = function (u, kind) {
    var G = D.G, civ = G.civs[u.owner], i = u.y * W + u.x, m = G.map, t = m.t[i];
    if (D.TERRAIN[t].water || R.cityGrid[i]) return { ok: false, why: 'Not here' };
    if (kind === 'road') {
      if (!civ.techs.wheel) return { ok: false, why: 'Needs The Wheel' };
      if (m.road[i]) return { ok: false, why: 'Already a road' };
      return { ok: true, turns: D.TERRAIN[t].move + 1 };
    }
    if (kind === 'irrigate') {
      if (!civ.techs.irrigation) return { ok: false, why: 'Needs Irrigation' };
      if (!FLAT[t]) return { ok: false, why: 'Only flat land' };
      if (m.irr[i]) return { ok: false, why: 'Already irrigated' };
      var wet = !!m.river[i];
      for (var k = 0; k < 8 && !wet; k++) {
        var x = u.x + D.NEIGH[k][0], y = u.y + D.NEIGH[k][1];
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        var j = y * W + x;
        if (D.TERRAIN[m.t[j]].water || m.river[j] || m.irr[j]) wet = true;
      }
      if (!wet) return { ok: false, why: 'No water nearby' };
      return { ok: true, turns: 4 };
    }
    if (kind === 'mine') {
      if (!civ.techs.copper) return { ok: false, why: 'Needs Copper Working' };
      if (t !== 'hills' && t !== 'mount') return { ok: false, why: 'Only hills or mountains' };
      if (m.mine[i]) return { ok: false, why: 'Already mined' };
      return { ok: true, turns: 5 };
    }
    return { ok: false, why: '?' };
  };
  D.startWork = function (u, kind) {
    var c = D.canWork(u, kind);
    if (!c.ok) return c;
    u.work = { kind: kind, left: c.turns }; u.mv = 0; u.fort = false; u.sleep = false;
    return c;
  };
  function tickWork(u) {
    if (!u.work) return;
    u.work.left--;
    if (u.work.left <= 0) {
      var m = D.G.map, i = u.y * W + u.x;
      if (u.work.kind === 'road') m.road[i] = 1;
      else if (u.work.kind === 'irrigate') { m.irr[i] = 1; m.mine[i] = 0; }
      else if (u.work.kind === 'mine') { m.mine[i] = 1; m.irr[i] = 0; }
      u.work = null;
    } else u.mv = 0;
  }

  // Shared worker automation (player "automate" and AI).
  D.autoWork = function (u) {
    if (u.work || u.mv <= 0) return;
    var G = D.G, civ = G.civs[u.owner], m = G.map, best = null, bs = 0, cs = D.citiesOf(u.owner);
    for (var c = 0; c < cs.length; c++) {
      var city = cs[c];
      if (D.dist(city.x, city.y, u.x, u.y) > 9) continue;
      for (var k = 0; k < CROSS.length; k++) {
        var x = city.x + CROSS[k][0], y = city.y + CROSS[k][1];
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        var i = y * W + x, t = m.t[i];
        if (D.TERRAIN[t].water || R.cityGrid[i] || (R.owner[i] !== u.owner && R.owner[i] !== -1)) continue;
        var us = R.ug[i];
        if (us && us[0].owner !== u.owner) continue;
        if (us && us.some(function (o) { return o !== u && o.work; })) continue;
        var worked = R.workedBy[i] ? 2 : 1, job = null, val = 0;
        if (civ.techs.irrigation && FLAT[t] && !m.irr[i] && (m.river[i] || hasWater(x, y))) { job = 'irrigate'; val = 6 * worked; }
        else if (civ.techs.copper && (t === 'hills' || t === 'mount') && !m.mine[i] && (t === 'hills' || m.res[i])) { job = 'mine'; val = 5 * worked; }
        else if (civ.techs.wheel && !m.road[i] && FLAT[t]) { job = 'road'; val = 2.5 * worked; }
        if (!job) continue;
        if (m.res[i]) val += 2;
        var s = val / (1 + D.dist(u.x, u.y, x, y) * 0.6);
        if (s > bs) { bs = s; best = { x: x, y: y, job: job }; }
      }
    }
    if (!best) { u.sleep = true; return; }
    if (best.x === u.x && best.y === u.y) { D.startWork(u, best.job); return; }
    var r = D.advance(u, best.x, best.y, false, 1500);
    if (r === 'arrived' && u.mv > 0) D.startWork(u, best.job);
    else if (r === 'blocked') u.mv = 0;
  };
  function hasWater(x, y) {
    var m = D.G.map;
    for (var k = 0; k < 8; k++) {
      var xx = x + D.NEIGH[k][0], yy = y + D.NEIGH[k][1];
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      var j = yy * W + xx;
      if (D.TERRAIN[m.t[j]].water || m.river[j] || m.irr[j]) return true;
    }
    return false;
  }

  // ------------------------------------------------------------ visibility & contact
  function sightOf(u) {
    var d = D.UNITS[u.type], t = D.G.map.t[u.y * W + u.x];
    return (d.explore || d.naval || t === 'hills' || t === 'mount') ? 2 : 1;
  }
  function reveal(x0, y0, r) {
    var G = D.G, ex = G.explored, vis = R.visible, h = G.civs[G.human];
    for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
      var x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      var i = y * W + x;
      vis[i] = 1; ex[i] = 1;
      var cid = R.cityGrid[i];
      if (cid && G.cities[cid].owner !== G.human) D.meet(h, G.civs[G.cities[cid].owner]);
      var us = R.ug[i];
      if (us && us[0].owner !== G.human) D.meet(h, G.civs[us[0].owner]);
    }
  }
  D.revealAround = function (u) { if (D.G.human >= 0) reveal(u.x, u.y, sightOf(u)); };
  D.updateVisibility = function () {
    var G = D.G;
    if (G.human < 0) return;
    R.visible.fill(0);
    var k, own = R.owner, vis = R.visible, ex = G.explored, h = G.human;
    for (var i = 0; i < N; i++) if (own[i] === h) { vis[i] = 1; ex[i] = 1; }
    for (k in G.cities) { var c = G.cities[k]; if (c.owner === h) reveal(c.x, c.y, D.cityRadius(c) + (c.id === G.civs[h].capital ? 2 : 1)); }
    for (k in G.units) { var u = G.units[k]; if (u.owner === h) reveal(u.x, u.y, sightOf(u)); }
    // foreign things standing inside what we see
    for (i = 0; i < N; i++) if (vis[i]) {
      if (own[i] >= 0 && own[i] !== h) D.meet(G.civs[h], G.civs[own[i]]);
      var us = R.ug[i]; if (us && us[0].owner !== h) D.meet(G.civs[h], G.civs[us[0].owner]);
    }
  };

  D.meet = function (a, b) {
    if (a.id === b.id || a.raider || b.raider || a.contact[b.id]) return;
    if (!a.alive || !b.alive) return;
    a.contact[b.id] = 1; b.contact[a.id] = 1;
    if (a.att[b.id] === undefined) a.att[b.id] = 0;
    if (b.att[a.id] === undefined) b.att[a.id] = 0;
    var G = D.G, o = a.human ? b : (b.human ? a : null);
    if (o) {
      var def = D.civDef(o);
      D.log('You have made contact with ' + o.name + '.', 'good');
      D.story({ title: 'First Contact: ' + o.name, art: 'contact', civ: o.id,
        text: 'Your people have met the ' + o.adj + 's, ruled by ' + o.leader + ', ' + o.title + '.\n\n' +
          'They are known for: ' + def.trait + ' — ' + def.traitDesc +
          '\n\nEnvoys exchange gifts and careful words. You may now treat with them in the Great Kings\' council.' });
    }
  };

  D.checkContacts = function () {
    var G = D.G, k;
    for (k in G.units) {
      var u = G.units[k], ca = G.civs[u.owner];
      if (ca.raider) continue;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var x = u.x + dx, y = u.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        var i = y * W + x;
        if (R.owner[i] >= 0 && R.owner[i] !== u.owner) D.meet(ca, G.civs[R.owner[i]]);
        var us = R.ug[i]; if (us && us[0].owner !== u.owner) D.meet(ca, G.civs[us[0].owner]);
      }
    }
    var cs = Object.keys(G.cities).map(function (id) { return G.cities[id]; });
    for (var a = 0; a < cs.length; a++) for (var b = a + 1; b < cs.length; b++) {
      if (cs[a].owner === cs[b].owner) continue;
      // word travels between rival courts: by road, and further by ship once either side sails. The player must still explore.
      var ca2 = G.civs[cs[a].owner], cb2 = G.civs[cs[b].owner], dab = D.dist(cs[a].x, cs[a].y, cs[b].x, cs[b].y), reach = 6;
      if (ca2.id !== G.human && cb2.id !== G.human) reach = (ca2.techs.sailing || cb2.techs.sailing) && dab <= 24 && D.isCoastal(cs[a].x, cs[a].y) && D.isCoastal(cs[b].x, cs[b].y) ? 24 : 12;
      if (dab <= reach) D.meet(ca2, cb2);
    }
  };

  // ------------------------------------------------------------ diplomacy
  D.strength = function (civId) {
    var us = D.G.units, s = 0;
    for (var k in us) { var u = us[k]; if (u.owner === civId) { var d = D.UNITS[u.type]; if (d.a > 0) s += (d.a + d.d) * u.hp / 3; } }
    return s;
  };
  D.declareWar = function (a, b, reason) {
    var G = D.G, ca = G.civs[a], cb = G.civs[b];
    if (ca.raider || cb.raider || ca.war[b]) return;
    if (ca.human && D.pactWith(b, a)) { // an oath broken is remembered by every court
      G.civs.forEach(function (o) { if (!o.raider && o.alive && o.id !== a) o.att[a] = (o.att[a] || 0) - 1.5; });
      D.log('You break your sworn peace with ' + cb.name + '. Every court hears of it.', 'bad');
    }
    if (ca.pact) delete ca.pact[b]; if (cb.pact) delete cb.pact[a];
    ca.war[b] = 1; cb.war[a] = 1; ca.warSince[b] = cb.warSince[a] = G.turn; D.markRoutes();
    if (ca.human || cb.human) D.mark('war', (ca.human ? cb : ca).name);
    ca.contact[b] = cb.contact[a] = 1;
    ca.att[b] = (ca.att[b] || 0) - 2; cb.att[a] = (cb.att[a] || 0) - 3;
    D.log(ca.name + ' declares war on ' + cb.name + '.', 'war', undefined, undefined, [a, b]);
    if (cb.human) D.story({ title: 'War with ' + ca.name, art: 'war', civ: a,
      text: (reason || ('A messenger from ' + ca.leader + ' stands in your hall and breaks a clay tablet on the floor.')) +
        '\n\n"' + D.pick(['Your border stones stand in my fields.', 'The gods have given your land into my hand.', 'You sent no gold, and no greeting. Now I send you my chariots.', 'My father was your father\'s brother. I am not yours.']) +
        '"\n\n' + ca.name + ' is now at war with you.' });
  };
  D.makePeace = function (a, b) {
    var G = D.G, ca = G.civs[a], cb = G.civs[b];
    if (!ca.war[b]) return;
    delete ca.war[b]; delete cb.war[a]; D.markRoutes();
    ca.peaceTurn = ca.peaceTurn || {}; cb.peaceTurn = cb.peaceTurn || {};
    ca.peaceTurn[b] = cb.peaceTurn[a] = G.turn;
    D.log(ca.name + ' and ' + cb.name + ' make peace.', 'info', undefined, undefined, [a, b]);
  };
  D.attitudeLabel = function (v) { return v <= -4 ? 'Hostile' : v <= -1.5 ? 'Wary' : v < 1.5 ? 'Neutral' : v < 4 ? 'Cordial' : 'Brotherly'; };

  // ---- sworn peace, tribute, marriage, allies
  D.pactWith = function (a, b) { var c = D.G.civs[a]; return !!(c.pact && c.pact[b] > D.G.turn); };
  function swear(a, b, turns) { var G = D.G, ca = G.civs[a], cb = G.civs[b]; ca.pact = ca.pact || {}; cb.pact = cb.pact || {}; ca.pact[b] = cb.pact[a] = Math.max(ca.pact[b] || 0, G.turn + turns); }
  D.swear = swear;
  D.tributeAmount = function (aiId) { var ai = D.G.civs[aiId]; return Math.floor(Math.min(ai.gold, 30 + D.citiesOf(aiId).length * 10)); };
  D.tributeBlock = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human];
    if (ai.war[h.id]) return 'you are at war';
    if (D.pactWith(aiId, h.id)) return 'you have sworn peace';
    if (ai.lastDemand && ai.lastDemand[h.id] !== undefined && G.turn - ai.lastDemand[h.id] < 10) return 'asked too recently';
    return null;
  };
  D.demandTribute = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human], blk = D.tributeBlock(aiId);
    if (blk) return { ok: false, text: 'Not now: ' + blk + '.' };
    ai.lastDemand = ai.lastDemand || {}; ai.lastDemand[h.id] = G.turn;
    var sa = D.strength(aiId) + 1, sh = D.strength(h.id) + 1, amt = D.tributeAmount(aiId);
    if (sh > sa * 1.5 && amt >= 10) {
      ai.gold -= amt; h.gold += amt; ai.att[h.id] = (ai.att[h.id] || 0) - 2;
      return { ok: true, text: '"Take it. The gods see what you do." The ' + ai.adj + 's send ' + amt + ' gold in tribute.' };
    }
    ai.att[h.id] = (ai.att[h.id] || 0) - 1.5;
    if (sa > sh * 1.2 && D.rand() < 0.3) { D.declareWar(aiId, h.id, 'Your demand for tribute was read aloud in the court of ' + ai.leader + '. Then the tablet was broken.'); return { ok: false, text: '"You ask for gold? I will send you bronze." ' + ai.name + ' declares war.' }; }
    return { ok: false, text: '"Come and take it."' };
  };
  D.marriageBlock = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human];
    if (ai.war[h.id]) return 'you are at war';
    if (ai.married && ai.married[h.id]) return 'your houses are already joined';
    if ((ai.att[h.id] || 0) < -1.5) return 'they mistrust you — a gift may help';
    if (h.gold < D.MARRIAGE_COST) return 'the bride-price is ' + D.MARRIAGE_COST + ' gold';
    return null;
  };
  D.MARRIAGE_COST = 80; D.MARRIAGE_PEACE = 20;
  D.royalMarriage = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human], blk = D.marriageBlock(aiId);
    if (blk) return { ok: false, text: 'Not now: ' + blk + '.' };
    h.gold -= D.MARRIAGE_COST; ai.gold += D.MARRIAGE_COST;
    ai.married = ai.married || {}; ai.married[h.id] = G.turn;
    ai.att[h.id] = (ai.att[h.id] || 0) + 3; h.culture += 15;
    swear(aiId, h.id, D.MARRIAGE_PEACE);
    D.mark('pact', ai.name); D.log('A royal marriage joins your house to that of ' + ai.leader + ' of ' + ai.name + '.', 'good');
    return { ok: true, text: '"My daughter comes to you with chariots, lapis and a hundred attendants. Let our houses be one." Peace is sworn for ' + D.MARRIAGE_PEACE + ' turns.' };
  };
  // asking a king to join your war on a third: null if impossible, else { price } or { why }
  D.allyTerms = function (aiId, targetId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human], t = G.civs[targetId], att = ai.att[h.id] || 0;
    if (ai.war[h.id] || ai.war[targetId] || !t.alive || t.raider || !ai.contact[targetId]) return null;
    if (ai.lastCall && ai.lastCall[h.id] !== undefined && G.turn - ai.lastCall[h.id] < 8) return { why: 'asked too recently' };
    if (D.pactWith(aiId, targetId)) return { why: 'they have sworn peace with ' + t.name };
    if (att < -1.5) return { why: 'they mistrust you' };
    if (D.strength(aiId) + 1 < (D.strength(targetId) + 1) * 0.5) return { why: 'they fear ' + t.name };
    return { price: att >= 1.5 ? 0 : 60 };
  };
  D.callToArms = function (aiId, targetId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human], t = G.civs[targetId], terms = D.allyTerms(aiId, targetId);
    if (!terms || terms.why) return { ok: false, text: terms ? 'Not now: ' + terms.why + '.' : 'They will not hear of it.' };
    if (h.gold < terms.price) return { ok: false, text: '"Armies eat gold. Send ' + terms.price + ' and we will march."' };
    h.gold -= terms.price; ai.gold += terms.price;
    ai.lastCall = ai.lastCall || {}; ai.lastCall[h.id] = G.turn;
    ai.att[h.id] = (ai.att[h.id] || 0) + 0.5; t.att[h.id] = (t.att[h.id] || 0) - 1;
    D.declareWar(aiId, targetId);
    return { ok: true, text: '"Your enemy is my enemy." ' + ai.name + ' marches against ' + t.name + '.' };
  };
  // a stronger king demands gold of the player (queued by the AI, answered in the interface)
  D.answerDemand = function (aiId, amt, pay) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human];
    if (pay) { amt = Math.min(amt, Math.floor(h.gold)); h.gold -= amt; ai.gold += amt; ai.att[h.id] = (ai.att[h.id] || 0) + 1; swear(aiId, h.id, 10); return { war: false }; }
    ai.att[h.id] = (ai.att[h.id] || 0) - 2;
    if (D.rand() < 0.5 * D.DIFFICULTY[G.difficulty].warOnYou + 0.1) { D.declareWar(aiId, h.id, 'Your refusal was carried back to ' + ai.leader + '. The answer came with an army.'); return { war: true }; }
    return { war: false };
  };

  // human asks an AI for peace
  D.proposePeace = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human];
    var turns = G.turn - (ai.warSince[h.id] || 0), sa = D.strength(aiId), sh = D.strength(h.id);
    var willing = turns >= 4 && (sa < sh * 1.4 || turns >= 12 || D.rand() < 0.3);
    if (ai.lastAsk && ai.lastAsk[h.id] === G.turn) return { ok: false, text: '"I have given my answer."' };
    ai.lastAsk = ai.lastAsk || {}; ai.lastAsk[h.id] = G.turn;
    if (!willing) return { ok: false, text: '"' + D.pick(['My soldiers have not yet eaten their fill.', 'Speak to me again when your walls are lower.', 'The omens do not favour peace.']) + '"' };
    D.makePeace(aiId, h.id);
    return { ok: true, text: '"Let there be brotherhood between us, and let the roads be open." Peace is made with ' + ai.name + '.' };
  };
  D.giftGold = function (aiId, amt) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human];
    if (h.gold < amt) return false;
    h.gold -= amt; ai.gold += amt; ai.att[h.id] = (ai.att[h.id] || 0) + amt / 25;
    return true;
  };
  D.techSwapOffer = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human];
    function give(from, to) {
      var best = null;
      D.TECH_ORDER.forEach(function (t) {
        if (from.techs[t] && !to.techs[t] && D.TECHS[t].req.every(function (r) { return to.techs[r]; })) { if (!best || D.TECHS[t].tier > D.TECHS[best].tier) best = t; }
      });
      return best;
    }
    return { get: give(ai, h), give: give(h, ai) };
  };
  // why an exchange cannot happen right now (null when it can); short = label for the Kings screen
  D.techSwapBlock = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human], o = D.techSwapOffer(aiId);
    if (ai.war[h.id]) return { text: 'You are at war.', short: 'at war' };
    if (!h.techs.writing) return { text: 'Your scribes must first learn Writing.', short: 'you need Writing' };
    if (!ai.techs.writing) return { text: '"We keep no tablets. What we know, we remember."', short: 'they have no Writing yet' };
    if (!o.get) return { text: '"We have nothing more to teach you."', short: 'they know nothing you can use yet' };
    if (!o.give) return { text: '"You have nothing to teach us."', short: 'you know nothing they can use yet' };
    if ((ai.att[h.id] || 0) < -1.5) return { text: '"We do not share our secrets with those we mistrust."', short: 'they mistrust you — a gift may help' };
    if (ai.lastTrade[h.id] !== undefined && G.turn - ai.lastTrade[h.id] < 5) { var w = 5 - (G.turn - ai.lastTrade[h.id]); return { text: '"Our scribes are still copying your last tablets. Ask again in a few seasons."', short: 'again in ' + w + (w === 1 ? ' turn' : ' turns') }; }
    return null;
  };
  D.techSwap = function (aiId) {
    var G = D.G, ai = G.civs[aiId], h = G.civs[G.human], o = D.techSwapOffer(aiId), blk = D.techSwapBlock(aiId);
    if (blk) return { ok: false, text: blk.text };
    ai.lastTrade[h.id] = G.turn;
    D.learnTech(h, o.get); D.learnTech(ai, o.give);
    ai.att[h.id] = (ai.att[h.id] || 0) + 0.5;
    return { ok: true, text: 'Scribes exchange tablets. You learn ' + D.TECHS[o.get].name + '; the ' + ai.adj + 's learn ' + D.TECHS[o.give].name + '.' };
  };

  // ------------------------------------------------------------ research
  D.techCostFor = function (civ, t) {
    var G = D.G, c = D.techCost(t), n = 0;
    for (var k = 0; k < G.civs.length; k++) { var o = G.civs[k]; if (o.id !== civ.id && o.alive && !o.raider && civ.contact[o.id] && o.techs[t]) n++; }
    c *= 1 - Math.min(0.45, 0.12 * n);
    if (t === 'iron' && civ.key === 'hatti') c *= 0.5;
    return Math.max(5, Math.round(c));
  };
  D.availableTechs = function (civ) {
    return D.TECH_ORDER.filter(function (t) { return !civ.techs[t] && D.TECHS[t].req.every(function (r) { return civ.techs[r]; }); });
  };
  D.learnTech = function (civ, t) {
    if (civ.techs[t]) return;
    civ.techs[t] = 1;
    if (civ.research === t) { civ.research = null; }
    if (civ.human) D.log('Your sages master ' + D.TECHS[t].name + '.', 'science');
  };
  function doResearch(civ, sci) {
    var G = D.G;
    civ.sci += sci;
    for (var guard = 0; guard < 4; guard++) {
      if (!civ.research || civ.techs[civ.research]) {
        civ.research = null;
        var av = D.availableTechs(civ);
        if (!av.length) return;
        if (civ.human) { if (!G.prompts.some(function (p) { return p.type === 'tech'; })) G.prompts.push({ type: 'tech' }); return; }
        civ.research = D.aiPickTech ? D.aiPickTech(civ, av) : av[0];
      }
      var cost = D.techCostFor(civ, civ.research);
      if (civ.sci < cost) return;
      civ.sci -= cost;
      var t = civ.research;
      D.learnTech(civ, t);
      if (civ.human) {
        G.prompts.push({ type: 'learned', tech: t });
      }
    }
  }

  // ------------------------------------------------------------ turn processing
  D.civUpkeep = function (civ) {
    if (civ.raider || !civ.alive) return;
    var G = D.G, cs = D.citiesOf(civ.id), gold = 0, sci = 0, k;
    for (k = 0; k < cs.length; k++) {
      var city = cs[k], c = D.cityCalc(city, true);
      city.food += c.surplus;
      if (c.surplus > 0 && city.food >= c.box) {
        city.pop++; city.food = city.bld.indexOf('granary') >= 0 ? Math.floor(c.box / 2) : 0;
      } else if (city.food < 0) {
        if (city.pop > 1) { city.pop--; if (civ.human) D.log('Famine in ' + city.name + '. The city shrinks.', 'bad', city.x, city.y); }
        city.food = 0;
      }
      city.shields += c.shields;
      completeProduction(city);
      city.culture += c.culture + 1; civ.culture += c.culture + 1;
      gold += c.gold - c.upkeep; sci += c.sci;
    }
    var units = D.unitsOf(civ.id), support = Math.max(0, units.length - cs.length * 3 - 2);
    gold -= support;
    civ.income = gold; civ.sciIncome = sci;
    civ.gold += gold;
    if (civ.gold < 0) {
      civ.gold = 0;
      // the treasury is empty: soldiers desert
      var mil = units.filter(function (u) { return D.isMilitary(u) && !D.cityAt(u.x, u.y); });
      if (!mil.length) mil = units.filter(D.isMilitary);
      if (mil.length && support > 0) { var gone = D.pick(mil); if (civ.human) D.log('Unpaid, your ' + D.UNITS[gone.type].name + ' deserts.', 'bad', gone.x, gone.y); D.killUnit(gone, true); }
    }
    doResearch(civ, sci);
    if (civ.landless && !cs.length) { civ.landlessTurns = (civ.landlessTurns || 0) + 1; if (civ.landlessTurns > 14) { civ.landless = false; D.checkElimination(civ); } }
  };

  D.refreshUnits = function () {
    var G = D.G;
    for (var k in G.units) {
      var u = G.units[k], d = D.UNITS[u.type], full = d.mv * 3;
      if (u.hp < u.max && u.mv >= full) {
        var cid = R.cityGrid[u.y * W + u.x], c = cid ? G.cities[cid] : null;
        if (c && c.owner === u.owner) u.hp = c.bld.indexOf('barracks') >= 0 ? u.max : Math.min(u.max, u.hp + 2);
        else u.hp = Math.min(u.max, u.hp + 1);
      }
      u.mv = full;
      tickWork(u);
    }
  };

  D.legacy = function (civ) {
    var cs = D.citiesOf(civ.id), pop = 0, tech = 0;
    cs.forEach(function (c) { pop += c.pop; });
    for (var t in civ.techs) tech++;
    return Math.round(civ.culture * 0.5 + tech * 8 + civ.wondersBuilt * 40 + pop * 4 + cs.length * 10);
  };

  // The age has ended and the reckoning is made; a ruler whose cities still stand may go on into the Iron Age.
  // Nothing more is scripted: the Sea Peoples stop coming, the roads slowly reopen, and there is no second ending
  // unless the last city falls.
  D.canContinue = function () { var G = D.G, h = D.humanCiv(); return !!(G && G.over && !G.defeat && h && h.alive && D.citiesOf(h.id).length); };
  D.continueAfter = function () {
    var G = D.G, h = D.humanCiv();
    if (!D.canContinue()) return false;
    G.over = false; G.after = G.turn; G.drought = 0; G.stories = []; G.prompts = G.prompts || [];
    D.story({ title: 'After the Storm', art: 'ruin', text: 'The great palaces are ash, and the kings who called each other brother are names on broken tablets. But the sun still rises on ' + h.name + '.\n\n' +
      'The world that comes next will be smaller and poorer, and then, slowly, something new: smiths who work iron where no tin can be had, merchants who write with two dozen simple letters instead of a thousand signs, cities that answer to no Great King.\n\n' +
      'No more is foretold. The reckoning of your legacy was made in 1177 BCE and stands in the Hall of Kings. Rule on for as long as you wish.' });
    D.mark('after', 'You rule on into the Iron Age.');
    D.startHumanTurn();
    return true;
  };

  D.endTurn = function () {
    var G = D.G, k;
    if (G.over) return;
    R.fx = []; G.done = [];
    for (k = 0; k < G.civs.length; k++) { var c = G.civs[k]; if (c.alive && !c.human && !c.raider) D.aiTurn(c); }
    for (k = 0; k < G.civs.length; k++) { c = G.civs[k]; if (c.alive && c.raider) D.raiderTurn(c); }
    D.routeTurn();
    for (k = 0; k < G.civs.length; k++) D.civUpkeep(G.civs[k]);
    // one row a turn for the graph at the end: the year, then every people's legacy (0 while unborn or fallen)
    if (!G.after) (G.hist || (G.hist = [])).push([G.year].concat(G.civs.map(function (c2) { return !c2.raider && c2.emerged && c2.alive ? D.legacy(c2) : 0; })));
    var prev = G.year;
    G.turn++; G.year = D.nextYear(G.year);
    if (G.drought > 0) G.drought--;
    D.updateTerritory();
    D.runEvents(prev, G.year);
    D.checkContacts();
    D.refreshUnits();
    if (G.year <= D.END_YEAR && !G.over && !G.after) { G.over = true; }
    if (G.over) D.finish();
    D.startHumanTurn();
  };

  // Runs the human's standing orders at the start of their turn.
  D.startHumanTurn = function () {
    var G = D.G;
    if (G.human < 0) return;
    D.updateVisibility();
    if (G.over) return;
    var us = D.unitsOf(G.human);
    us.forEach(function (u) {
      if (u.dead || u.mv <= 0 || u.work) return;
      if (u.go) D.stepGoto(u);
      else if (u.auto === 'work') D.autoWork(u);
      else if (u.auto === 'explore') D.autoExplore(u);
    });
    var civ = G.civs[G.human];
    D.citiesOf(G.human).forEach(function (c) { if (!c.prod && !G.prompts.some(function (p) { return p.type === 'city' && p.id === c.id; })) G.prompts.push({ type: 'city', id: c.id }); });
    if (!civ.research && D.availableTechs(civ).length && !G.prompts.some(function (p) { return p.type === 'tech'; })) G.prompts.push({ type: 'tech' });
  };

  D.stepGoto = function (u) {
    if (!u.go) return;
    var r = D.advance(u, u.go.x, u.go.y, false, 6000);
    if (r === 'arrived' || r === 'blocked') u.go = null;
    return r;
  };

  D.autoExplore = function (u) {
    var G = D.G, ex = G.explored, NE = D.NEIGH;
    for (var guard = 0; guard < 4 && u.mv > 0 && !u.dead; guard++) {
      // breadth-first search for the nearest tile that borders the unknown
      var start = u.y * W + u.x, seen = new Set([start]), q = [start], target = -1, depth = new Map([[start, 0]]);
      while (q.length && target < 0) {
        var cur = q.shift(), cx = cur % W, cy = (cur - cx) / W, dcur = depth.get(cur);
        if (dcur > 26) break;
        for (var k = 0; k < 8; k++) {
          var nx = cx + NE[k][0], ny = cy + NE[k][1];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var ni = ny * W + nx;
          if (seen.has(ni)) continue;
          seen.add(ni);
          if (D.enterFrom(u, cx, cy, nx, ny) !== 'move') continue;
          var unknown = false;
          for (var j = 0; j < 8; j++) { var ax = nx + NE[j][0], ay = ny + NE[j][1]; if (ax >= 0 && ay >= 0 && ax < W && ay < H && !ex[ay * W + ax]) { unknown = true; break; } }
          if (unknown) { target = ni; break; }
          depth.set(ni, dcur + 1); q.push(ni);
        }
      }
      if (target < 0) { u.auto = null; u.sleep = true; D.log('Your ' + D.UNITS[u.type].name + ' has nothing left to explore nearby.', 'info', u.x, u.y); return; }
      var r = D.advance(u, target % W, (target - target % W) / W, false, 3000);
      if (r === 'blocked' || r === 'dead') return;
    }
  };

  // ------------------------------------------------------------ save / load
  D.serialize = function () { return JSON.stringify(D.G); };
  D.deserialize = function (s) {
    var G = JSON.parse(s);
    if (!G || G.v !== 1) throw new Error('Incompatible save');
    D.G = G;
    D.rebuildRuntime();
    for (var k in G.cities) D.cityCalc(G.cities[k], false);
    return G;
  };
})(typeof window !== 'undefined' ? (window.DOT = window.DOT || {}) : (globalThis.DOT = globalThis.DOT || {}));
