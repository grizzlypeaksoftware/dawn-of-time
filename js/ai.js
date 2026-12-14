/* Dawn of Time — rival kings and raiders. */
(function (D) {
  'use strict';
  var W = D.MAP_W, H = D.MAP_H;

  // ------------------------------------------------------------ research
  var TECH_WEIGHT = {
    pottery: 8, copper: 9, ceremonial: 8, archery: 7, masonry: 7, animal: 6, irrigation: 9, writing: 9, bronze: 10, wheel: 7, horses: 6,
    sailing: 4, mysticism: 5, mathematics: 5, codelaws: 6, chariotry: 8, fortification: 4, kingship: 7, astronomy: 3, trade: 8,
    monumental: 4, compbow: 8, military: 8, literature: 4, seafaring: 3, diplomacy: 3, iron: 9
  };
  D.aiPickTech = function (civ, av) {
    var ai = D.civDef(civ).ai || {}, best = av[0], bs = -1e9;
    var noMetal = civ.techs.bronze && !D.hasNeed(civ, 'bronze'); // knows how to cast bronze but lacks the ore: open the caravan roads
    av.forEach(function (t) {
      var s = (TECH_WEIGHT[t] || 5) - D.TECHS[t].tier * 1.2 + D.rand() * 3;
      if (ai.aggression > 0.6 && /bronze|chariotry|compbow|military|iron|archery/.test(t)) s += 2.5;
      if (ai.wonder > 0.6 && /masonry|mysticism|monumental|mathematics/.test(t)) s += 2.5;
      if ((civ.key === 'minoa' || civ.key === 'canaan' || civ.key === 'mycenae') && /sailing|seafaring|trade/.test(t)) s += 3;
      if (noMetal && /^(sailing|pottery|writing|codelaws|trade)$/.test(t)) s += 5;
      if (s > bs) { bs = s; best = t; }
    });
    return best;
  };

  // ------------------------------------------------------------ city sites
  function siteScore(civ, x, y) {
    var G = D.G, m = G.map, s = 0, i0 = y * W + x, t0 = m.t[i0];
    if (t0 === 'marsh') return -1;
    for (var k = 0; k < D.CITY_TILES.length; k++) {
      var xx = x + D.CITY_TILES[k][0], yy = y + D.CITY_TILES[k][1];
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      var i = yy * W + xx;
      if (D.rt.owner[i] !== -1 && D.rt.owner[i] !== civ.id) { s -= 1; continue; }
      var yl = D.tileYield(i, civ, null);
      s += yl.f * 2 + yl.p * 1.2 + yl.t * 0.5;
      if (m.res[i]) s += m.res[i] === 'tin' ? 16 : D.RES[m.res[i]].kind === 'strategic' ? 8 : 2.5; // kings go a long way for metal
    }
    if (m.river[i0]) s += 6;
    if (D.isCoastal(x, y)) s += 3;
    if (t0 === 'hills') s += 2;
    if (t0 === 'desert') s -= 4;
    return s;
  }
  function findSite(civ, from, taken) {
    var G = D.G, cs = D.citiesOf(civ.id), best = null, bs = 26, seen = {};
    var anchors = cs.length ? cs : [from];
    anchors.forEach(function (c) {
      for (var dy = -7; dy <= 7; dy++) for (var dx = -7; dx <= 7; dx++) {
        var x = c.x + dx, y = c.y + dy;
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        var i = y * W + x;
        if (seen[i]) continue; seen[i] = 1;
        if (!D.canFoundAt(civ.id, x, y)) continue;
        if (civ.badSites && civ.badSites[i]) continue;
        if (taken && taken.some(function (p) { return D.dist(p.x, p.y, x, y) < 3; })) continue;
        var us = D.unitsAt(x, y); if (us.length && us[0].owner !== civ.id) continue;
        var s = siteScore(civ, x, y) - D.dist(x, y, from.x, from.y) * 1.3;
        if (s > bs) { bs = s; best = { x: x, y: y }; }
      }
    });
    return best;
  }

  // ------------------------------------------------------------ production
  function militaryAt(city) {
    var n = 0, us = D.unitsAt(city.x, city.y);
    for (var k = 0; k < us.length; k++) if (us[k].owner === city.owner && D.UNITS[us[k].type].a > 0 && !D.UNITS[us[k].type].naval) n++;
    return n;
  }
  function atRealWar(civ) { for (var k in civ.war) if (civ.war[k]) return true; return false; }
  function garrisonNeed(civ, city) {
    var G = D.G, n = 1;
    if (city.pop >= 5 || city.id === civ.capital) n = 2;
    if (atRealWar(civ)) n++;
    if (G.year <= 1300 && !G.after && D.isCoastal(city.x, city.y)) n++;
    if (G.year <= 1230) n++;
    return n;
  }
  function count(civ) {
    var c = { settler: 0, worker: 0, mil: 0, naval: 0 };
    D.unitsOf(civ.id).forEach(function (u) {
      var d = D.UNITS[u.type];
      if (d.settle) c.settler++; else if (d.work) c.worker++; else if (d.naval) c.naval++; else if (d.a > 0) c.mil++;
    });
    return c;
  }

  // What a governor builds for the player. Unlike a rival king he is not planning conquests: one defender,
  // then whatever makes the city grow and prosper, in a sensible order, and soldiers only when they are needed.
  D.governorPick = function (civ, city) {
    var G = D.G, cs = D.citiesOf(civ.id), cnt = count(civ), calc = D.rt.calc[city.id] || D.cityCalc(city, false);
    var U = function (id) { return { kind: 'unit', id: id }; }, B = function (id) { return { kind: 'bldg', id: id }; };
    var has = function (b) { return city.bld.indexOf(b) >= 0; };
    var can = function (b) { var d = D.BUILDINGS[b]; return d && !has(b) && D.canBuildItem(city, B(b)); };
    var making = function (pred) { return cs.some(function (c) { return c.id !== city.id && c.prod && pred(c.prod); }); };
    var defU = D.bestUnit(civ, 'd'), attU = D.bestUnit(civ, 'a', false, true);
    var garrison = militaryAt(city), war = atRealWar(civ), late = G.year <= 1300 && !G.after, rich = civ.income > 2;
    if (garrison < 1) return U(defU);
    if (war && garrison < 2) return U(defU);
    if ((war || late) && can('walls')) return B('walls');
    if (calc.unhappy > 0 && can('temple')) return B('temple');
    if (cnt.worker < Math.min(cs.length, 4) && !making(function (p) { return p.kind === 'unit' && D.UNITS[p.id].work; }) && D.canBuildItem(city, U('worker'))) return U('worker');
    if (can('granary')) return B('granary');
    // a new city, when this one can spare the people and there is somewhere worth going
    if (!late && !war && city.pop >= 3 && cs.length < 8 && cnt.settler < 1 && !making(function (p) { return p.kind === 'unit' && D.UNITS[p.id].settle; }) && D.canBuildItem(city, U('settler')) && findSite(civ, city)) return U('settler');
    if (can('temple')) return B('temple');
    if (garrison < 2 && city.pop >= 5) return U(defU);
    var order = ['school', 'market', 'courthouse', 'harbor', 'walls', 'barracks'];
    for (var k = 0; k < order.length; k++) if (can(order[k]) && (rich || !D.BUILDINGS[order[k]].upkeep) && (order[k] !== 'barracks' || war)) return B(order[k]);
    if (calc.shields >= 4 && !making(function (p) { return p.kind === 'wonder'; })) { // a wonder, in a city strong enough to finish it
      var best = null;
      for (var wk in D.WONDERS) { var w = { kind: 'wonder', id: wk }; if (!G.wonders[wk] && D.canBuildItem(city, w) && (!best || D.WONDERS[wk].cost < D.WONDERS[best].cost)) best = wk; }
      if (best) return { kind: 'wonder', id: best };
    }
    if (war && cnt.mil < cs.length * 3 + 2 && civ.income >= 0) return U(attU);
    for (k = 0; k < order.length; k++) if (can(order[k])) return B(order[k]);
    return { kind: 'wealth', id: 'wealth' };
  };

  D.aiPickProd = function (civ, city) {
    var G = D.G, ai = D.civDef(civ).ai || {}, cs = D.citiesOf(civ.id), cnt = count(civ), calc = D.rt.calc[city.id] || D.cityCalc(city, false);
    var U = function (id) { return { kind: 'unit', id: id }; }, B = function (id) { return { kind: 'bldg', id: id }; };
    var has = function (b) { return city.bld.indexOf(b) >= 0; };
    var can = function (b) { var d = D.BUILDINGS[b]; return !has(b) && (!d.tech || civ.techs[d.tech]) && (!d.coastal || D.isCoastal(city.x, city.y)); };
    var defU = D.bestUnit(civ, 'd'), attU = D.bestUnit(civ, 'a', false, true);
    var garrison = militaryAt(city), need = garrisonNeed(civ, city), war = atRealWar(civ), late = G.year <= 1300 && !G.after;

    if (garrison < 1) return U(defU);
    // expansion
    var maxCities = Math.round(3 + (ai.expand || 0.5) * 8);
    var building = 0; cs.forEach(function (c) { if (c.prod && c.prod.kind === 'unit' && D.UNITS[c.prod.id].settle) building++; });
    if (!late && cs.length + cnt.settler + building < maxCities && city.pop >= 2 && cnt.settler + building < 2 && findSite(civ, city)) return U('settler');
    if (cnt.worker < Math.ceil(cs.length * 0.6) && cs.every(function (c) { return !(c.prod && c.prod.kind === 'unit' && c.prod.id === 'worker'); })) return U('worker');
    if (garrison < need) return U(defU);
    if (late && can('walls')) return B('walls');
    // field army (never more soldiers than the treasury can feed)
    var broke = (civ.income < 1 && cnt.mil + cnt.worker + cnt.settler > cs.length * 3 + 2) || cnt.mil > cs.length * (late ? 5 : 4) + 3;
    var wantArmy = cs.length * (0.6 + (ai.aggression || 0.3) * 1.6) + (war ? cs.length : 0) + (late ? cs.length * 0.5 : 0);
    var fieldArmy = cnt.mil - cs.length;
    if (!broke && war && fieldArmy < wantArmy && D.rand() < 0.7) return U(D.rand() < 0.75 ? attU : defU);
    // essentials
    if (can('temple') && calc.unhappy > 0) return B('temple');
    if (can('granary') && city.pop >= 3 && !has('granary') && D.rand() < 0.5) return B('granary');
    // wonders in a strong city
    if (calc.shields >= 5 && D.rand() < (ai.wonder || 0.3) && !cs.some(function (c) { return c.prod && c.prod.kind === 'wonder'; })) {
      var best = null;
      for (var wk in D.WONDERS) if (!G.wonders[wk] && civ.techs[D.WONDERS[wk].tech]) { if (!best || D.WONDERS[wk].cost < D.WONDERS[best].cost) best = wk; }
      if (best) return { kind: 'wonder', id: best };
    }
    if (!broke && fieldArmy < wantArmy && D.rand() < 0.55) return U(D.rand() < 0.65 ? attU : defU);
    var order = ['temple', 'walls', 'school', 'granary', 'barracks', 'courthouse', 'market', 'harbor'];
    if ((ai.aggression || 0) > 0.6) order = ['barracks', 'temple', 'walls', 'granary', 'school', 'courthouse', 'market', 'harbor'];
    for (var k = 0; k < order.length; k++) if (can(order[k]) && (civ.income > 2 || !D.BUILDINGS[order[k]].upkeep || order[k] === 'temple')) return B(order[k]);
    if (D.isCoastal(city.x, city.y) && cnt.naval < 2 && civ.techs.sailing && D.rand() < 0.2) {
      var ship = D.unitAvailable(civ, 'warship') ? 'warship' : (['minoan_galley', 'byblos_ship', 'galley'].filter(function (s) { return D.unitAvailable(civ, s); })[0]);
      if (ship) return U(ship);
    }
    if (broke) { for (var k2 = 0; k2 < order.length; k2++) if (can(order[k2])) return B(order[k2]); return { kind: 'wealth', id: 'wealth' }; }
    return U(D.rand() < 0.6 ? attU : defU);
  };

  // ------------------------------------------------------------ diplomacy
  function nearestCityDist(a, b) {
    var ca = D.citiesOf(a), cb = D.citiesOf(b), m = 99;
    ca.forEach(function (x) { cb.forEach(function (y) { var d = D.dist(x.x, x.y, y.x, y.y); if (d < m) m = d; }); });
    return m;
  }
  function aiDiplomacy(civ) {
    var G = D.G, ai = D.civDef(civ).ai || {}, wars = 0, k, mine = D.strength(civ.id) + 1;
    for (k in civ.war) if (civ.war[k]) wars++;
    // consider ending wars
    for (k in civ.war) {
      if (!civ.war[k]) continue;
      var o = G.civs[k], turns = G.turn - (civ.warSince[k] || 0);
      if (turns < 8) continue;
      var theirs = D.strength(o.id) + 1, p = 0.05 + (theirs > mine * 1.3 ? 0.12 : 0) + (turns > 20 ? 0.08 : 0) + (G.year <= 1250 ? 0.15 : 0);
      if (D.rand() < p) {
        if (o.human) { if (!G.diplo.some(function (d) { return d.from === civ.id; })) G.diplo.push({ type: 'peace', from: civ.id }); }
        else D.makePeace(civ.id, o.id);
      }
    }
    if (wars >= 1 || G.year <= 1240 || civ.landless) return;
    if (D.citiesOf(civ.id).length < 2) return;
    // consider starting one
    G.civs.forEach(function (o) {
      if (wars || o.id === civ.id || !o.alive || o.raider || !civ.contact[o.id] || civ.war[o.id]) return;
      if (civ.peaceTurn && civ.peaceTurn[o.id] !== undefined && G.turn - civ.peaceTurn[o.id] < 10) return;
      if (D.pactWith(civ.id, o.id)) return; // sworn peace holds
      if (o.human) { // a much stronger neighbour may ask for gold before reaching for the sword
        var dfq = D.DIFFICULTY[G.difficulty], sq = D.strength(o.id) + 1;
        if (G.turn >= dfq.grace && mine > sq * 1.6 && o.gold >= 25 && (civ.att[o.id] || 0) < 1.5 && nearestCityDist(civ.id, o.id) <= 14 && !G.diplo.length &&
            !(civ.lastAskGold > G.turn - 15) && D.rand() < 0.05 * dfq.warOnYou + 0.01) {
          civ.lastAskGold = G.turn;
          G.diplo.push({ type: 'demand', from: civ.id, amt: Math.min(Math.floor(o.gold), 20 + D.citiesOf(o.id).length * 10) });
          return;
        }
      }
      var d = nearestCityDist(civ.id, o.id);
      if (d > 14) return;
      var theirs = D.strength(o.id) + 1, ratio = mine / theirs;
      var pr = (ai.aggression || 0.3) * 0.035 * (ratio > 1.3 ? 1.8 : ratio > 0.9 ? 0.7 : 0.15) * (d <= 6 ? 1.6 : 1);
      var att = civ.att[o.id] || 0;
      pr *= att <= -2 ? 1.6 : att >= 3 ? 0.25 : att >= 1.5 ? 0.6 : 1;
      if (o.techs.diplomacy) pr *= 0.6;
      if (o.human) {
        var df = D.DIFFICULTY[G.difficulty];
        if (G.turn < df.grace) pr = 0; else pr *= df.warOnYou;
        // kings do not pile onto a player who is already fighting, except on the hardest setting
        if (df.warOnYou < 1 && G.civs.some(function (q) { return q.id !== o.id && !q.raider && q.alive && q.war[o.id]; })) pr = 0;
      }
      if (D.rand() < pr) { D.declareWar(civ.id, o.id); wars++; }
    });
  }

  // ------------------------------------------------------------ units
  function nearestEnemyTarget(civ, u, range) {
    var G = D.G, best = null, bd = range + 1, k;
    for (k in G.cities) {
      var c = G.cities[k];
      if (c.owner === civ.id || !D.atWar(civ.id, c.owner)) continue;
      var d = D.dist(c.x, c.y, u.x, u.y);
      if (G.civs[c.owner].raider) d += 2;
      if (d < bd) { bd = d; best = { x: c.x, y: c.y, city: c }; }
    }
    return best;
  }
  function adjacentEnemies(u) {
    var out = [];
    for (var k = 0; k < 8; k++) {
      var x = u.x + D.NEIGH[k][0], y = u.y + D.NEIGH[k][1];
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      var e = D.enterInfo(u, x, y);
      if (e === 'capture') out.push({ x: x, y: y, p: 1, capture: true });
      else if (e === 'attack') {
        var d = D.bestDefender(x, y, u.owner);
        out.push({ x: x, y: y, p: d ? D.winChance(u, d, x, y) : 1, city: !!D.cityAt(x, y), def: d });
      }
    }
    return out;
  }
  function tryAttack(u, minP) {
    var adj = adjacentEnemies(u), best = null;
    adj.forEach(function (a) { var v = a.p + (a.capture ? 1 : 0) + (a.city ? 0.08 : 0); if (a.p >= minP && (!best || v > best.v)) best = { a: a, v: v }; });
    if (!best) return false;
    D.moveUnit(u, best.a.x, best.a.y);
    return true;
  }
  function threatNear(civ, x, y, r) {
    for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
      var xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      var us = D.unitsAt(xx, yy);
      if (us.length && D.atWar(civ.id, us[0].owner) && D.isMilitary(us[0])) return { x: xx, y: yy };
    }
    return null;
  }

  function aiSettler(civ, u, ctx) {
    if (!u.site || !D.canFoundAt(civ.id, u.site.x, u.site.y)) u.site = findSite(civ, u, ctx.sites);
    if (!u.site) {
      u.idle = (u.idle || 0) + 1;
      if (D.canFoundAt(civ.id, u.x, u.y) && u.idle > 2) { D.foundCity(civ.id, u.x, u.y); D.killUnit(u, true); return; }
      if (u.idle > 12) { var c = D.cityAt(u.x, u.y); if (c && c.owner === civ.id) { c.pop++; D.killUnit(u, true); } }
      return;
    }
    ctx.sites.push(u.site);
    if (u.x === u.site.x && u.y === u.site.y) { D.foundCity(civ.id, u.x, u.y); D.killUnit(u, true); return; }
    var r = D.advance(u, u.site.x, u.site.y, false, 2500);
    if (r === 'arrived' && D.canFoundAt(civ.id, u.x, u.y)) { D.foundCity(civ.id, u.x, u.y); D.killUnit(u, true); }
    else if (r === 'blocked') {
      u.stuck = (u.stuck || 0) + 1;
      if (u.stuck > 2) { civ.badSites = civ.badSites || {}; civ.badSites[u.site.y * W + u.site.x] = 1; u.site = null; u.stuck = 0; }
    }
  }

  function aiMilitary(civ, u, ctx) {
    var G = D.G, def = D.UNITS[u.type], city = D.cityAt(u.x, u.y);
    var hurt = u.hp < u.max && u.hp <= 2;
    // defenders hold the walls
    if (city && city.owner === civ.id) {
      var here = militaryAt(city), need = garrisonNeed(civ, city);
      var isBestDefHere = here <= need;
      if (isBestDefHere || hurt) {
        // sally only against a clearly beatable foe
        if (!hurt && here > 1) tryAttack(u, 0.72);
        if (!u.dead) u.fort = true;
        return;
      }
    }
    if (tryAttack(u, hurt ? 0.8 : 0.5)) { if (u.dead || u.mv <= 0) return; }
    if (hurt) {
      var home = nearestOwnCity(civ, u);
      if (home) D.advance(u, home.x, home.y, false, 1500);
      return;
    }
    // respond to nearby threats at home
    var th = threatNear(civ, u.x, u.y, 3);
    if (th && D.rt.owner[th.y * W + th.x] === civ.id) {
      var d0 = D.bestDefender(th.x, th.y, civ.id);
      if (d0 && D.winChance(u, d0, th.x, th.y) > 0.5) { D.advance(u, th.x, th.y, true, 800); return; }
    }
    // march on the enemy
    if (ctx.war || civ.landless) {
      var t = nearestEnemyTarget(civ, u, civ.landless ? 30 : 16);
      if (t) {
        if (D.dist(u.x, u.y, t.x, t.y) <= 1) {
          // adjacent to target but odds were poor: wait for friends, or gamble if many are gathered
          var friends = 0;
          for (var k = 0; k < 8; k++) { var us = D.unitsAt(t.x + D.NEIGH[k][0], t.y + D.NEIGH[k][1]); if (us.length && us[0].owner === civ.id) friends += us.length; }
          if (friends >= 3 || civ.landless) tryAttack(u, 0.25);
          return;
        }
        var r = D.advance(u, t.x, t.y, false, 2500);
        if (r === 'blocked' && !u.dead) tryAttack(u, 0.4);
        return;
      }
    }
    // otherwise garrison whichever city is short
    var want = null, bd = 99;
    D.citiesOf(civ.id).forEach(function (c) {
      var short = garrisonNeed(civ, c) - militaryAt(c) - (ctx.assigned[c.id] || 0);
      if (short <= 0) return;
      var d = D.dist(c.x, c.y, u.x, u.y);
      if (d < bd) { bd = d; want = c; }
    });
    if (want) {
      ctx.assigned[want.id] = (ctx.assigned[want.id] || 0) + 1;
      var r2 = D.advance(u, want.x, want.y, false, 2000);
      if (r2 === 'arrived') u.fort = true;
      return;
    }
    if (!city) { var h2 = nearestOwnCity(civ, u); if (h2 && D.dist(h2.x, h2.y, u.x, u.y) > 2) D.advance(u, h2.x, h2.y, false, 1500); }
    u.fort = true;
  }
  function nearestOwnCity(civ, u) {
    var best = null, bd = 99;
    D.citiesOf(civ.id).forEach(function (c) { var d = D.dist(c.x, c.y, u.x, u.y); if (d < bd) { bd = d; best = c; } });
    return best;
  }
  function aiNaval(civ, u) {
    if (tryAttack(u, 0.55)) return;
    if (D.cityAt(u.x, u.y) && D.rand() < 0.6) return;
    // drift along the home coast
    var opts = [];
    for (var k = 0; k < 8; k++) {
      var x = u.x + D.NEIGH[k][0], y = u.y + D.NEIGH[k][1];
      if (D.enterInfo(u, x, y) === 'move' && (D.rt.owner[y * W + x] === civ.id || D.rand() < 0.2)) opts.push([x, y]);
    }
    if (opts.length) { var o = D.pick(opts); D.moveUnit(u, o[0], o[1]); }
  }

  D.aiTurn = function (civ) {
    var G = D.G, cs = D.citiesOf(civ.id);
    if (!civ.research) { var av = D.availableTechs(civ); if (av.length) civ.research = D.aiPickTech(civ, av); }
    civ.sciRate = civ.gold < 30 ? 0.4 : (civ.gold > 250 ? 0.8 : 0.6);
    aiDiplomacy(civ);
    cs.forEach(function (c) {
      if (!c.prod || !D.canBuildItem(c, c.prod)) c.prod = D.aiPickProd(civ, c);
      // garrison emergencies and rich treasuries buy things outright
      var cost = D.buyCost(c);
      if (cost > 0 && civ.gold > cost + 60 && (militaryAt(c) < 1 || civ.gold > 300)) D.buy(c);
    });
    var ctx = { war: atRealWar(civ) || G.year <= 1250, sites: [], assigned: {} };
    var us = D.unitsOf(civ.id);
    for (var k = 0; k < us.length; k++) {
      var u = us[k];
      if (u.dead || u.mv <= 0) continue;
      var d = D.UNITS[u.type];
      try {
        if (d.settle) aiSettler(civ, u, ctx);
        else if (d.work) D.autoWork(u);
        else if (d.naval) aiNaval(civ, u);
        else if (d.a > 0) aiMilitary(civ, u, ctx);
      } catch (e) { if (typeof console !== 'undefined') console.error('AI unit error', civ.key, u.type, e); }
    }
  };

  // ------------------------------------------------------------ raiders & the Sea Peoples
  D.raiderTurn = function (civ) {
    var G = D.G, us = D.unitsOf(civ.id), sea = civ.key === 'sea';
    for (var k = 0; k < us.length; k++) {
      var u = us[k];
      if (u.dead) continue;
      if (u.garrison) { u.fort = true; continue; }
      try {
        // strike anything adjacent that looks beatable; the Sea Peoples are less choosy
        var guard = 0;
        while (u.mv > 0 && !u.dead && guard++ < 3) {
          if (!tryAttack(u, sea ? 0.3 : 0.42)) break;
        }
        if (u.dead || u.mv <= 0) continue;
        var t = u.target ? G.cities[u.target] : null;
        if (!t || G.civs[t.owner].raider) {
          t = null; var bd = 1e9;
          for (var ck in G.cities) {
            var c = G.cities[ck];
            if (G.civs[c.owner].raider) continue;
            var dd = D.dist(c.x, c.y, u.x, u.y);
            if (dd < bd) { bd = dd; t = c; }
          }
          u.target = t ? t.id : 0;
          if (!sea && t && bd > 14) t = null;
        }
        if (!t) { u.fort = true; continue; }
        if (D.dist(u.x, u.y, t.x, t.y) <= 1) { tryAttack(u, sea ? 0.12 : 0.3); continue; }
        var r = D.advance(u, t.x, t.y, false, sea ? 6000 : 2500);
        if (!u.dead && u.mv > 0) tryAttack(u, sea ? 0.25 : 0.4);
        if (r === 'blocked' && !u.dead) { u.blocked = (u.blocked || 0) + 1; if (u.blocked > 2) { u.target = 0; u.blocked = 0; } }
      } catch (e) { if (typeof console !== 'undefined') console.error('Raider error', u.type, e); }
    }
  };
})(typeof window !== 'undefined' ? (window.DOT = window.DOT || {}) : (globalThis.DOT = globalThis.DOT || {}));
