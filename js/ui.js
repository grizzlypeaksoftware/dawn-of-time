/* Dawn of Time — interface: start screen, HUD, input, and every dialog. */
(function (D) {
  'use strict';
  var V = D.view, W = D.MAP_W, H = D.MAP_H, SAVE_KEY = 'dawn-of-time-save-v2';
  var ui = D.ui = { modal: null, endShown: false, lastHover: -1, miniT: 0 };
  function $(s, e) { return (e || document).querySelector(s); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function human() { return D.humanCiv(); }

  // ------------------------------------------------------------ toasts & modals
  function toast(t) { var e = el('div', 'toast', esc(t)); $('#toasts').appendChild(e); setTimeout(function () { e.remove(); }, 3300); }
  ui.toast = toast;

  // the player's standing preferences (kept across games)
  var OPT_KEY = 'dawn-of-time-opts', FAME_KEY = 'dawn-of-time-fame', optCache = null;
  function opts() { if (!optCache) { try { optCache = JSON.parse(localStorage.getItem(OPT_KEY)) || {}; } catch (e) { optCache = {}; } if (optCache.tips === undefined) optCache.tips = true; } return optCache; }
  function setOpt(k, v) { opts()[k] = v; try { localStorage.setItem(OPT_KEY, JSON.stringify(optCache)); } catch (e) {} }
  function fame() { try { return JSON.parse(localStorage.getItem(FAME_KEY)) || []; } catch (e) { return []; } }
  // enter the finished reign in the hall of kings; returns its place (1 = best) or 0
  function recordFame() {
    var G = D.G, h = human(), f = G.final;
    if (!h || !f) return 0;
    var me = (f.rows || []).filter(function (r) { return r.human; })[0]; if (!me) return 0;
    var id = G.seed + ':' + h.key + ':' + G.turn + ':' + me.legacy, list = fame();
    var at = list.map(function (e) { return e.id; }).indexOf(id);
    if (at < 0) {
      list.push({ id: id, civ: h.name, color: h.color, leader: h.leader, fate: f.title || '', rank: f.rank, of: f.rows.length, legacy: me.legacy, cities: me.cities, wonders: me.wonders,
        diff: D.DIFFICULTY[G.difficulty].name, year: G.year, when: new Date().toISOString().slice(0, 10) });
      list.sort(function (a, b) { return b.legacy - a.legacy; });
      list = list.slice(0, 12);
      try { localStorage.setItem(FAME_KEY, JSON.stringify(list)); } catch (e) {}
      at = list.map(function (e) { return e.id; }).indexOf(id);
    }
    return at + 1;
  }
  function fameTable(markId) {
    var list = fame();
    if (!list.length) return '<p class="sub" style="font-size:15px">No reign has been recorded yet. Play a game through to its end and it will be written here.</p>';
    return '<table class="rank fame"><tr><th>#</th><th>People</th><th>Fate</th><th>Ended</th><th>Among peers</th><th>Difficulty</th><th>Legacy</th></tr>' + list.map(function (e, i) {
      return '<tr class="' + (e.id === markId ? 'me' : '') + '"><td>' + (i + 1) + '</td><td><span class="sw" style="background:' + esc(e.color) + '"></span>' + esc(e.civ) + '</td><td>' + esc(e.fate) + '</td><td>' + D.yearLabel(e.year) +
        '</td><td>' + D.ordinal(e.rank) + ' of ' + e.of + '</td><td>' + esc(e.diff) + '</td><td><b>' + e.legacy + '</b></td></tr>';
    }).join('') + '</table>';
  }
  function showFameEnd() { // from the ending: come back to the page it was opened from
    var n = el('div', '', '<h2>The Hall of Kings</h2><div class="sub">Your twelve greatest reigns, by the legacy they left.</div>' + fameTable(fame()[ui.famePlace - 1] && fame()[ui.famePlace - 1].id));
    n.appendChild(foot([{ label: 'Back', cls: 'primary', fn: function () { showEnd(ui.afterFame); } }]));
    openModal('famebox', n, { locked: true });
  }
  function showFame() {
    var n = el('div', '', '<h2>The Hall of Kings</h2><div class="sub">Your twelve greatest reigns, by the legacy they left.</div>' + fameTable());
    n.appendChild(foot([{ label: 'Close', cls: 'primary', fn: closeModal }]));
    openModal('famebox', n, { onEnter: closeModal });
  }

  // ------------------------------------------------------------ the advisor: one short hint at a time for a new ruler
  function selUnit() { var G = D.G; return V.sel ? G.units[V.sel] : null; }
  var TIPS = [
    { id: 'city', when: function (G, h) { return D.citiesOf(h.id).some(function (c) { return !c.prod; }); },
      text: '<b>Your city is idle.</b> Click it on the map and pick something to build. Warriors to guard it are a sound first choice, then Settlers for a second city.' },
    { id: 'research', when: function (G, h) { return !h.research && D.availableTechs(h).length > 0; },
      text: '<b>Your sages have nothing to study.</b> Click the research bar at the top (or press <kbd>T</kbd>) and choose an advance. Pottery, Copper Working and Writing are good early picks.' },
    { id: 'settle', when: function (G, h, u) { return u && /^settler/.test(u.type); },
      text: '<b>Settlers found new cities.</b> Right-click to walk them three or four tiles from your capital — rivers, coasts and resource icons make good sites — then press <kbd>B</kbd>.' },
    { id: 'worker', when: function (G, h, u) { return u && D.UNITS[u.type].work; },
      text: '<b>Workers improve the land.</b> Press <kbd>A</kbd> and they will irrigate, mine and build roads on their own. Or do it by hand with <kbd>I</kbd>, <kbd>M</kbd> and <kbd>R</kbd>.' },
    { id: 'scout', when: function (G, h, u) { return u && D.UNITS[u.type].explore; },
      text: '<b>The map is dark.</b> Press <kbd>X</kbd> and this Scout will explore by itself, uncovering land, resources and other peoples.' },
    { id: 'guard', when: function (G, h, u) { return u && D.UNITS[u.type].a > 0 && D.rt.cityGrid[u.y * G.map.W + u.x]; },
      text: '<b>Keep a garrison.</b> A city with no soldiers falls to the first raider. Press <kbd>F</kbd> to fortify this unit inside the walls; it defends better and stops asking for orders.' },
    { id: 'endturn', when: function (G, h) { return G.turn < 6 && !D.unitsOf(h.id).some(needsOrders) && !D.citiesOf(h.id).some(function (c) { return !c.prod; }); },
      text: '<b>Nothing more to do this turn.</b> Press <kbd>Enter</kbd> or click End Turn. Each turn is about fifteen years; the age ends in 1177 BCE.' },
    { id: 'unhappy', when: function (G, h) { return D.citiesOf(h.id).some(function (c) { var k = D.rt.calc[c.id]; return k && k.unhappy > 0; }); },
      text: '<b>A city has discontented citizens</b> (the red dots on its screen). They do no work. A Temple, a luxury resource inside your borders, or a garrison keeps more of them content.' },
    { id: 'contact', when: function (G, h) { for (var k in h.contact) return true; return false; },
      text: '<b>You have met another people.</b> Open <b>Kings</b> (<kbd>D</kbd>) to trade knowledge, send gifts, arrange a marriage or declare war. Peaceful neighbours make cheap learning and rich caravans.' },
    { id: 'gold', when: function (G, h) { return h.gold >= 120 && D.citiesOf(h.id).length > 0; },
      text: '<b>Your treasury is full.</b> Open a city and use <b>Hurry production</b> to finish what it is building next turn. The Science slider at the top turns less gold into more learning.' },
    { id: 'metal', when: function (G, h) { return h.techs.bronze && !D.hasNeed(h, 'bronze'); },
      text: '<b>You know bronze but lack the ore.</b> Bronze needs Copper and Tin inside your borders — or learn <b>Trade</b>, and caravans will carry it to you from any kingdom on the web of roads.' },
    { id: 'war', when: function (G, h) { return G.civs.some(function (c) { return !c.raider && h.war[c.id] && c.alive; }); },
      text: '<b>You are at war.</b> Point at an enemy next to your selected unit to see the odds before you attack. Units inside a city or on hills defend far better; attacking from your own land helps.' },
    { id: 'sea', when: function (G) { return G.year <= 1300 && G.year > 1250; },
      text: '<b>The Sea Peoples come in 1250 BCE.</b> Walls and veteran defenders in your coastal cities are the best preparation. Culture and wonders count toward your Legacy even if the cities fall.' }
  ];
  function updateAdvisor() {
    var box = $('#advisor'), G = D.G, h = human();
    if (!box) { box = el('div'); box.id = 'advisor'; box.className = 'hidden'; $('#hud').appendChild(box); }
    if (!G || !h || !opts().tips || G.over || ui.modal) { box.classList.add('hidden'); return; }
    var seen = G.tips || (G.tips = {}), u = selUnit(), tip = null;
    if (u && (u.owner !== h.id || !needsOrders(u))) u = null;
    for (var k = 0; k < TIPS.length; k++) { if (seen[TIPS[k].id]) continue; var ok = false; try { ok = TIPS[k].when(G, h, u); } catch (e) {} if (ok) { tip = TIPS[k]; break; } }
    if (ui.tipId && (!tip || tip.id !== ui.tipId) && ui.tipTurn !== G.turn) seen[ui.tipId] = 1; // it was shown and the moment has passed
    if (!tip) { ui.tipId = null; box.classList.add('hidden'); return; }
    if (ui.tipId === tip.id && !box.classList.contains('hidden')) return;
    ui.tipId = tip.id; ui.tipTurn = G.turn;
    box.innerHTML = '<div class="ah">Advisor</div><div class="at">' + tip.text + '</div>';
    var row = el('div', 'ab'), ok2 = el('button', 'btn small', 'Got it'), off = el('button', 'btn small', 'No more tips');
    ok2.onclick = function () { seen[tip.id] = 1; ui.tipId = null; updateAdvisor(); };
    off.onclick = function () { setOpt('tips', false); updateAdvisor(); toast('Advisor tips are off. Turn them back on in the Menu.'); };
    row.appendChild(ok2); row.appendChild(off); box.appendChild(row);
    box.classList.remove('hidden');
  }

  function openModal(kind, node, opts) { hideTip();
    opts = opts || {};
    if (ui.modal) { var old = ui.modal; ui.modal = null; old.back.remove(); }
    var back = el('div', 'backdrop'), box = el('div', 'modal ' + kind);
    var frame = el('div', 'mframe'); frame.appendChild(el('div', 'mslab'));
    ['b1', 'b2', 'b3', 'b4'].forEach(function (b) { frame.appendChild(el('div', 'boss ' + b)); });
    box.appendChild(node); frame.appendChild(box); back.appendChild(frame); $('#modal-root').appendChild(back);
    ui.modal = { kind: kind, back: back, box: box, onClose: opts.onClose, locked: !!opts.locked, onEnter: opts.onEnter };
    if (!opts.locked) back.addEventListener('mousedown', function (e) { if (e.target === back) closeModal(); });
    return box;
  }
  function closeModal() {
    if (!ui.modal) return;
    var m = ui.modal; ui.modal = null; m.back.remove();
    if (m.onClose) m.onClose();
    refresh(); processQueue();
  }
  function foot(buttons) {
    var f = el('div', 'modal-foot');
    buttons.forEach(function (b) { var x = el('button', 'btn ' + (b.cls || ''), b.label); x.onclick = b.fn; f.appendChild(x); });
    return f;
  }

  // ------------------------------------------------------------ the queue of things the player must see
  function processQueue() {
    var G = D.G;
    if (!G || ui.modal || G.human < 0) return;
    if (G.stories.length) { showStory(G.stories.shift()); return; }
    if (G.over) { if (!ui.endShown) { ui.endShown = true; showEnd(); } return; }
    if (G.diplo.length) { var dq = G.diplo.shift(); if (dq.type === 'demand') showDemand(dq); else showPeaceOffer(dq); return; }
    var learned = [], i, wantTech = false, h = human();
    for (i = G.prompts.length - 1; i >= 0; i--) {
      if (G.prompts[i].type === 'learned') { learned.unshift(G.prompts[i].tech); G.prompts.splice(i, 1); }
      else if (G.prompts[i].type === 'tech') { wantTech = true; G.prompts.splice(i, 1); }
    }
    var av = D.availableTechs(h);
    if (opts().autoTech && (learned.length || wantTech)) { // the sages choose for themselves
      if (!h.research && av.length) h.research = D.aiPickTech(h, av);
      if (learned.length) toast('Your sages have mastered ' + learned.map(function (t) { return D.TECHS[t].name; }).join(' and ') + '.' + (h.research ? ' They turn to ' + D.TECHS[h.research].name + '.' : ''));
      else if (h.research) toast('Your sages turn to ' + D.TECHS[h.research].name + '.');
    } else if (learned.length || (wantTech && !h.research && av.length)) { showTech(learned, true); return; }
    D.citiesOf(h.id).forEach(function (gc) { // a governor with nothing left to build collects tribute, and looks again each turn
      if ((opts().autoBuild || gc.auto) && gc.prod && gc.prod.kind === 'wealth' && gc.govTurn !== G.turn) { gc.govTurn = G.turn; gc.prod = D.governorPick(h, gc); }
    });
    while (G.prompts.length) {
      var p = G.prompts.shift();
      if (p.type === 'city') {
        var c = G.cities[p.id];
        if (!c || c.owner !== G.human) continue;
        if (opts().autoBuild || c.auto) { if (!(c.last && c.last.t === G.turn) && c.prod && D.canBuildItem(c, c.prod)) continue; { c.prod = D.governorPick(h, c); D.log(c.name + '\'s governor orders ' + D.itemName(c.prod) + '.', '', c.x, c.y); } continue; }
        showCity(c, true); return;
      }
    }
    if (opts().autoUnits) D.unitsOf(h.id).forEach(function (au) { // workers and scouts get on with it
      if (!needsOrders(au)) return;
      var ad = D.UNITS[au.type];
      if (ad.work) { au.auto = 'work'; au.go = null; D.autoWork(au); } else if (ad.explore) { au.auto = 'explore'; au.go = null; D.autoExplore(au); }
    });
    var su = V.sel ? G.units[V.sel] : null;
    if (!su || !needsOrders(su)) nextUnit(false);
    refresh();
  }

  // ------------------------------------------------------------ story
  function showStory(s) {
    if (D.audio) D.audio.story(s);
    var G = D.G, n = el('div'), cv = el('canvas'); cv.width = 600; cv.height = 190;
    var col = s.civ !== undefined ? G.civs[s.civ].color : (human() ? human().color : '#c33');
    D.drawArt(cv, s.art || 'era', col);
    n.appendChild(cv);
    var b = el('div', 'body', '<div class="yr">' + D.yearLabel(s.year) + '</div><h2>' + esc(s.title) + '</h2><p>' + esc(s.text) + '</p>');
    if (s.pick) { // a dilemma: the story waits for a decision, then tells what came of it
      var opts = el('div', 'choices');
      D.dilemmaChoices(s).forEach(function (c, i) {
        var bt = el('button', 'choice', '<b>' + esc(c.label) + '</b><span>' + esc(c.off ? 'Not possible: ' + c.off + '.' : c.hint) + '</span>');
        bt.disabled = !!c.off;
        bt.onclick = function () {
          var r = D.resolveDilemma(s, i);
          if (D.audio) D.audio.sfx('chime');
          b.querySelector('p').textContent = r.text; b.querySelector('p').className = 'outcome';
          b.querySelector('.yr').textContent = D.yearLabel(s.year) + ' · ' + r.label;
          opts.remove(); ask.remove();
          b.appendChild(foot([{ label: 'Continue', cls: 'primary', fn: closeModal }]));
          ui.modal.onEnter = closeModal; ui.modal.locked = false; V.miniDirty = true; refresh();
        };
        opts.appendChild(bt);
      });
      var ask = el('div', 'ask', 'What is your decision?'); b.appendChild(ask);
      b.appendChild(opts); n.appendChild(b);
      openModal('story pick', n, { locked: true });
      return;
    }
    b.appendChild(foot([{ label: 'Continue', cls: 'primary', fn: closeModal }]));
    n.appendChild(b);
    openModal('story', n, { onEnter: closeModal });
  }

  function standingsTable(rows, showAll) {
    var h = human(), max = Math.max.apply(null, rows.map(function (r) { return r.legacy; }).concat([1]));
    var t = '<table class="rank"><tr><th>#</th><th>People</th><th>Cities</th><th>Souls</th><th>Wonders</th><th>Legacy</th></tr>';
    rows.forEach(function (r, i) {
      var known = showAll || r.human || (h && h.contact[r.id]);
      t += '<tr class="' + (r.human ? 'me ' : '') + (r.alive ? '' : 'dead') + '"><td>' + (i + 1) + '</td><td>' +
        (known ? '<span class="sw" style="background:' + r.color + '"></span>' + esc(r.name) + (r.alive ? '' : ' — fell ' + r.fallYear + ' BCE') : '<span class="sw" style="background:#555"></span><i>An unknown people</i>') +
        '</td><td>' + (known ? r.cities : '?') + '</td><td>' + (known ? r.pop : '?') + '</td><td>' + (known ? r.wonders : '?') +
        '</td><td><span class="lb" style="width:' + Math.round(110 * r.legacy / max) + 'px"></span>' + r.legacy + '</td></tr>';
    });
    return t + '</table>';
  }

  // ------------------------------------------------------------ the ending: four pages
  function sagaRows(h, f) {
    var G = D.G, marks = G.marks || [], out = [], founds = 0, wars = 0, raids = 0, moreF = 0, moreW = 0, moreR = 0;
    marks.forEach(function (m) {
      if (m.k === 'found') { founds++; if (founds > 4) { moreF++; return; } out.push([m.y, '▲', founds === 1 ? m.t + ' is founded. The story of ' + h.name + ' begins.' : m.t + ' is founded.', '']); }
      else if (m.k === 'take') out.push([m.y, '⚔', 'Your armies take ' + m.t + '.', 'good']);
      else if (m.k === 'raid') { raids++; if (raids > 3) { moreR++; return; } out.push([m.y, '✖', 'Raiders sack ' + m.t + ' and carry off its gold.', 'bad']); }
      else if (m.k === 'lose') out.push([m.y, '✖', 'You lose ' + m.t + '.', 'bad']);
      else if (m.k === 'wonder') out.push([m.y, '★', 'Raised for all time: ' + m.t + '.', 'gold']);
      else if (m.k === 'choice') out.push([m.y, '❖', m.t, '']);
      else if (m.k === 'after') out.push([m.y, '☼', m.t, 'good']);
      else if (m.k === 'pact') out.push([m.y, '⚭', 'A royal marriage joins your house to ' + m.t + '.', '']);
      else if (m.k === 'war') { wars++; if (wars > 4) { moreW++; return; } out.push([m.y, '⚑', 'War with ' + m.t + '.', '']); }
    });
    if (!marks.length) G.chronicle.slice(-12).forEach(function (c) { out.push([c.y, '◆', c.title, '']); }); // games saved before deeds were recorded
    (f.rows || []).forEach(function (r) { if (!r.alive && !r.human && r.fallYear) out.push([r.fallYear, '†', r.name + ' falls.', 'dim']); });
    if (h.alive) out.push([G.year, '☀', 'The storm passes. ' + h.name + ' still stands.', 'gold']);
    else out.push([h.fallYear || G.year, '†', 'The last city of ' + h.name + ' falls.', 'bad']);
    out.sort(function (a, b) { return b[0] - a[0]; }); // years count down
    if (out.length > 22) out = out.slice(0, 9).concat([[null, '…', (out.length - 20) + ' more deeds, lost to time', 'dim']], out.slice(-11));
    var extra = [];
    if (moreF) extra.push(moreF + ' more ' + (moreF === 1 ? 'city' : 'cities') + ' founded');
    if (moreW) extra.push(moreW + ' more ' + (moreW === 1 ? 'war' : 'wars') + ' fought');
    if (moreR) extra.push(moreR + ' more ' + (moreR === 1 ? 'raid' : 'raids') + ' endured');
    return { rows: out, extra: extra.join(' · ') };
  }
  function drawEndGraph(cv, prog) {
    var G = D.G, g = cv.getContext('2d'), w = cv.width, hh = cv.height, hist = G.hist, L = 96, Rm = 330, T = 56, B = 78, pw = w - L - Rm, ph = hh - T - B;
    var ya = 3000, yb = D.END_YEAR, max = 1, i, j;
    hist.forEach(function (row) { for (i = 1; i < row.length; i++) if (row[i] > max) max = row[i]; });
    max *= 1.08;
    function X(year) { return L + (ya - year) / (ya - yb) * pw; }
    function Y(v) { return T + ph - v / max * ph; }
    var bg = g.createLinearGradient(0, 0, 0, hh); bg.addColorStop(0, '#261b10'); bg.addColorStop(1, '#130e08');
    g.fillStyle = bg; g.fillRect(0, 0, w, hh);
    g.textBaseline = 'middle';
    [[3000, 2000, 'Early Bronze Age'], [2000, 1500, 'Middle Bronze Age'], [1500, yb, 'Late Bronze Age']].forEach(function (a, k) {
      if (k % 2 === 0) { g.fillStyle = 'rgba(255,215,140,.045)'; g.fillRect(X(a[0]), T, X(a[1]) - X(a[0]), ph); }
      g.fillStyle = 'rgba(232,205,150,.5)'; g.font = 'italic 27px Georgia'; g.textAlign = 'center'; g.fillText(a[2], (X(a[0]) + X(a[1])) / 2, T - 26);
    });
    g.strokeStyle = 'rgba(232,205,150,.13)'; g.lineWidth = 1; g.fillStyle = 'rgba(232,205,150,.6)'; g.font = '23px Georgia'; g.textAlign = 'right';
    var stepV = max > 1600 ? 500 : max > 800 ? 250 : max > 300 ? 100 : 50;
    for (j = 0; j <= max; j += stepV) { g.beginPath(); g.moveTo(L, Y(j)); g.lineTo(L + pw, Y(j)); g.stroke(); g.fillText(j, L - 10, Y(j)); }
    g.textAlign = 'center';
    for (j = 3000; j > yb; j -= 250) { g.beginPath(); g.moveTo(X(j), T + ph); g.lineTo(X(j), T + ph + 7); g.strokeStyle = 'rgba(232,205,150,.5)'; g.stroke(); g.fillText(j, X(j), T + ph + 28); }
    g.fillText('years BCE', L + pw / 2, hh - 16);
    g.save(); g.translate(26, T + ph / 2); g.rotate(-Math.PI / 2); g.fillText('Legacy', 0, 0); g.restore();
    var sx = X(D.SEA_PEOPLES_YEAR); // the storm
    g.strokeStyle = 'rgba(214,70,40,.8)'; g.setLineDash([7, 6]); g.lineWidth = 2; g.beginPath(); g.moveTo(sx, T); g.lineTo(sx, T + ph); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(214,70,40,.13)'; g.fillRect(sx, T, L + pw - sx, ph);
    g.save(); g.translate(sx - 9, T + 8); g.rotate(-Math.PI / 2); g.textAlign = 'right'; g.fillStyle = 'rgba(240,120,90,.95)'; g.font = 'bold 21px Georgia'; g.fillText('THE SEA PEOPLES', 0, 0); g.restore();
    // the lines, drawn in from the left
    var labels = [];
    g.save(); g.beginPath(); g.rect(L, 0, pw * prog + 2, hh); g.clip();
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (var pass = 0; pass < 2; pass++) G.civs.forEach(function (c, ci) {
      if (c.raider || (pass === 1) !== !!c.human) return; // the player's line goes on top
      var first = -1, lastI = -1;
      for (j = 0; j < hist.length; j++) if (hist[j][ci + 1] > 0) { if (first < 0) first = j; lastI = j; }
      if (first < 0) return;
      g.strokeStyle = c.color; g.lineWidth = c.human ? 5.5 : 2.6; g.globalAlpha = c.human ? 1 : 0.9;
      if (c.human) { g.shadowColor = 'rgba(255,225,140,.9)'; g.shadowBlur = 16; }
      g.beginPath();
      for (j = first; j <= lastI; j++) { var px = X(hist[j][0]), py = Y(hist[j][ci + 1]); if (j === first) g.moveTo(px, py); else g.lineTo(px, py); }
      g.stroke(); g.shadowBlur = 0; g.globalAlpha = 1;
      var ex = X(hist[lastI][0]), ey = Y(hist[lastI][ci + 1]), fell = lastI < hist.length - 1 || !c.alive;
      if (fell) { g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ex - 6, ey - 6); g.lineTo(ex + 6, ey + 6); g.moveTo(ex + 6, ey - 6); g.lineTo(ex - 6, ey + 6); g.stroke(); }
      else { g.fillStyle = c.color; g.beginPath(); g.arc(ex, ey, c.human ? 7 : 4.5, 0, 6.3); g.fill(); }
      labels.push({ c: c, y: ey, fell: fell, yr: c.fallYear || hist[lastI][0], v: hist[lastI][ci + 1] });
    });
    g.restore();
    // names down the right-hand side, kept from overlapping
    var la = Math.max(0, Math.min(1, (prog - 0.8) / 0.2));
    if (la > 0) {
      labels.sort(function (a, b) { return (a.fell ? 1 : 0) - (b.fell ? 1 : 0) || a.y - b.y; });
      var ly = T + 10, lx = L + pw + 30;
      g.globalAlpha = la; g.textAlign = 'left';
      labels.forEach(function (lb, k) {
        var y = lb.fell ? ly : Math.max(ly, Math.min(lb.y, T + ph - (labels.length - k - 1) * 33));
        ly = y + 33;
        if (!lb.fell) { g.strokeStyle = lb.c.color; g.globalAlpha = la * 0.5; g.lineWidth = 1.2; g.beginPath(); g.moveTo(L + pw + 6, lb.y); g.lineTo(lx - 4, y); g.stroke(); g.globalAlpha = la; }
        g.fillStyle = lb.c.color; g.fillRect(lx, y - 10, 20, 20); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.strokeRect(lx + 0.5, y - 9.5, 19, 19);
        g.font = (lb.c.human ? 'bold ' : '') + '24px Georgia'; g.fillStyle = lb.fell ? 'rgba(232,205,150,.55)' : '#f3e2b6';
        g.fillText(lb.c.name + (lb.fell ? '  † ' + lb.yr : ''), lx + 30, y + 1);
      });
      g.globalAlpha = 1;
    }
  }
  function showEnd(page) {
    var G = D.G, f = G.final || { rows: D.standings() }, h = human(), n = el('div'), cv, b;
    page = page || 0;
    if (!page && D.audio) D.audio.sfx('gong');
    if (h && ui.famePlace === undefined) { try { ui.famePlace = recordFame(); } catch (e) { ui.famePlace = 0; } }
    var pages = ['fall'];
    if (h) pages.push('saga');
    if (G.hist && G.hist.length > 4) pages.push('graph');
    pages.push('ranks');
    var kind = pages[Math.min(page, pages.length - 1)];
    if (kind === 'fall') {
      cv = el('canvas'); cv.width = 600; cv.height = 190; D.drawArt(cv, 'end'); n.appendChild(cv);
      b = el('div', 'body', '<div class="yr">' + D.yearLabel(G.year) + ' — the end of the Bronze Age</div><h2>' + esc(f.title || 'The End') + '</h2><p>' + esc(f.text || '') + '</p>');
    } else if (kind === 'saga') {
      cv = el('canvas'); cv.width = 600; cv.height = 190; D.drawArt(cv, h.alive ? 'era' : 'ruin', h.color); n.appendChild(cv);
      var st = G.stats || {}, me = (f.rows || []).filter(function (r) { return r.human; })[0] || {}, tech = 0, sg = sagaRows(h, f); for (var tk in h.techs) tech++;
      var tiles = [['Cities founded', st.founded || 0], ['Cities taken', st.taken || 0], ['Cities lost', st.sacked || 0], ['Battles won', st.won || 0], ['Battles lost', st.lost || 0], ['Wonders', h.wondersBuilt || 0], ['Arts mastered', tech], ['Most cities held', me.peak || 0]];
      var html = '<div class="yr">3000 – ' + (h.alive ? D.END_YEAR : (h.fallYear || G.year)) + ' BCE</div><h2>The Story of ' + esc(h.name) + '</h2><div class="tally">' +
        tiles.map(function (t) { return '<div><b>' + t[1] + '</b><span>' + t[0] + '</span></div>'; }).join('') + '</div><div class="saga">' +
        sg.rows.map(function (r) { return '<div class="' + r[3] + '"><span class="sy">' + (r[0] === null ? '' : r[0] + ' BCE') + '</span><span class="sg">' + r[1] + '</span><span>' + esc(r[2]) + '</span></div>'; }).join('') + '</div>' +
        (sg.extra ? '<div class="sagax">' + esc(sg.extra) + '</div>' : '');
      b = el('div', 'body', html);
    } else if (kind === 'graph') {
      b = el('div', 'body', '<div class="yr">Eighteen centuries</div><h2>The Rise and Fall of Kingdoms</h2>');
      cv = el('canvas', 'endgraph'); cv.width = 1600; cv.height = 760; b.appendChild(cv);
      b.appendChild(el('div', 'sagax', 'Each line is one people\'s legacy through the age. A white cross marks where a kingdom fell.' + (h ? ' The bright line is ' + esc(h.name) + '.' : '')));
      var t0 = performance.now();
      (function step(now) { var p = Math.min(1, (now - t0) / 3800); try { drawEndGraph(cv, p); } catch (e) { console.error(e); return; } if (p < 1 && (cv.isConnected || now - t0 < 300)) requestAnimationFrame(step); })(t0);
    } else {
      b = el('div', 'body', '<div class="yr">What was left behind</div><h2>The Legacies of the Age</h2>' + standingsTable(f.rows, true) +
        (f.rank ? '<p class="rankline">The legacy of ' + esc(h ? h.name : 'your people') + ' ranks <b>' + f.rank + '</b> of ' + f.rows.length + '.</p>' : '') +
        (ui.famePlace ? '<p class="rankline">Among your own reigns it stands <b>' + D.ordinal(ui.famePlace) + '</b> in the Hall of Kings.</p>' : ''));
      if (ui.famePlace) { var hb = el('button', 'btn small', 'Open the Hall of Kings'); hb.style.margin = '0 auto'; hb.style.display = 'block'; hb.onclick = function () { ui.afterFame = page; showFameEnd(); }; b.appendChild(hb); }
    }
    var btns = [];
    if (page > 0) btns.push({ label: 'Back', fn: function () { showEnd(page - 1); } });
    if (page < pages.length - 1) btns.push({ label: 'Continue', cls: 'primary', fn: function () { showEnd(page + 1); } });
    else {
      btns.push({ label: 'Survey the world', fn: function () { V.reveal = true; V.miniDirty = true; closeModal(); } });
      if (D.canContinue()) btns.push({ label: 'Rule on into the Iron Age', fn: function () {
        if (!D.continueAfter()) return;
        ui.endShown = false; ui.famePlace = undefined; V.reveal = false; V.miniDirty = true;
        closeModal(); save(); refresh(); processQueue();
      } });
      btns.push({ label: 'New game', cls: 'primary', fn: function () { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} location.reload(); } });
    }
    var ft = foot(btns);
    ft.insertBefore(el('span', 'pagedots', pages.map(function (p, k) { return '<i class="' + (k === page ? 'on' : '') + '"></i>'; }).join('')), ft.firstChild);
    b.appendChild(ft); n.appendChild(b);
    openModal('story end', n, { locked: true, onEnter: page < pages.length - 1 ? function () { showEnd(page + 1); } : null });
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
  }

  function showDemand(d) {
    var G = D.G, ai = G.civs[d.from], h = human(), amt = Math.min(d.amt, Math.floor(h.gold));
    if (!ai.alive || ai.war[h.id] || amt < 5) { processQueue(); return; }
    if (D.audio) D.audio.sfx('warhorn');
    var n = el('div', '', '<h2>A demand from ' + esc(ai.name) + '</h2><p style="font-size:15px;line-height:1.5;max-width:520px">An envoy of ' + esc(ai.leader) + ', ' + esc(ai.title) +
      ', does not bow.<br><br><i>"My master has counted your spearmen, and he has counted his own. Send ' + amt + ' gold, and he will call you brother. Send nothing, and he will come and count your granaries himself."</i></p>' +
      '<p class="sub">Paying buys their goodwill and ten turns of sworn peace. Refusing angers them and may mean war.</p>');
    n.appendChild(foot([
      { label: 'Refuse', fn: function () { var r = D.answerDemand(ai.id, amt, false); closeModal(); if (!r.war) toast('The envoy leaves without a word. ' + ai.name + ' will remember this.'); } },
      { label: 'Pay ' + amt + ' gold', cls: 'primary', fn: function () { D.answerDemand(ai.id, amt, true); closeModal(); toast('The gold is sent. ' + ai.name + ' swears peace for ten turns.'); } }
    ]));
    openModal('offer', n, { locked: true });
  }
  function showPeaceOffer(d) {
    var G = D.G, ai = G.civs[d.from], h = human();
    if (!ai.alive || !ai.war[h.id]) { processQueue(); return; }
    var n = el('div', '', '<h2>An envoy from ' + esc(ai.name) + '</h2><p style="font-size:15px;line-height:1.5;max-width:520px">' + esc(ai.leader) + ', ' + esc(ai.title) +
      ', sends a tablet wrapped in fine linen:<br><br><i>"Enough blood has watered the fields. Let my brother send his messenger, and let there be peace between our houses."</i></p>');
    n.appendChild(foot([
      { label: 'Refuse', fn: function () { ai.att[h.id] = (ai.att[h.id] || 0) - 1; closeModal(); } },
      { label: 'Make peace', cls: 'primary', fn: function () { D.makePeace(ai.id, h.id); closeModal(); } }
    ]));
    openModal('offer', n, { locked: true });
  }

  // ------------------------------------------------------------ technology
  function unlocks(t, civ) {
    var out = [], k;
    for (k in D.UNITS) if (D.UNITS[k].tech === t && !D.UNITS[k].raider && (!D.UNITS[k].civ || D.UNITS[k].civ === civ.key)) out.push(D.UNITS[k].name);
    for (k in D.BUILDINGS) if (D.BUILDINGS[k].tech === t) out.push(D.BUILDINGS[k].name);
    for (k in D.WONDERS) if (D.WONDERS[k].tech === t) out.push('★ ' + D.WONDERS[k].name);
    var extra = { irrigation: 'Irrigate', wheel: 'Roads', copper: 'Mines, reveals Copper', bronze: 'reveals Tin', horses: 'reveals Horses', sailing: 'Embark on coasts', seafaring: 'Cross open sea',
      kingship: '+1 content', trade: 'Trade for metals', diplomacy: 'Fewer wars', mathematics: '', astronomy: '' }[t];
    if (extra) out.push(extra);
    return out.join(', ');
  }
  function showTech(learned, prompted) {
    var G = D.G, civ = human(), n = el('div');
    var head = '<h2>Knowledge</h2>';
    if (learned && learned.length) head = '<h2>' + learned.map(function (t) { return esc(D.TECHS[t].name); }).join(' & ') + '</h2><div class="sub" style="font-size:15px;max-width:900px">' +
      learned.map(function (t) { return esc(D.TECHS[t].desc); }).join(' ') + '</div>';
    head += '<div class="sub" style="margin-top:4px">' + (civ.research ? 'Now studying <b>' + D.TECHS[civ.research].name + '</b>. ' : '<b>Choose what your sages should study next.</b> ') +
      'Knowledge held by peoples you have met is cheaper to learn. Your scribes produce ' + civ.sciIncome + ' science each turn.</div>';
    n.innerHTML = head;
    var tree = el('div', 'tree'), cards = {};
    for (var tier = 1; tier <= 6; tier++) {
      var col = el('div', 'tcol');
      D.TECH_ORDER.forEach(function (t) {
        var td = D.TECHS[t];
        if (td.tier !== tier) return;
        var known = !!civ.techs[t], avail = !known && td.req.every(function (r) { return civ.techs[r]; });
        var cost = D.techCostFor(civ, t), turns = civ.sciIncome > 0 ? Math.ceil(Math.max(0, cost - (civ.research === t || !civ.research ? civ.sci : 0)) / civ.sciIncome) : '∞';
        var c = el('div', 'tcard ' + (known ? 'known' : civ.research === t ? 'now avail' : avail ? 'avail' : 'locked'),
          '<div class="n"><span>' + esc(td.name) + '</span><span>' + (known ? '✓' : turns + 't') + '</span></div>' + (civ.research === t ? '<div class="studying">◆ Studying now</div>' : '') + '<div class="u">' + esc(unlocks(t, civ)) + '</div>' +
          (known || avail ? '' : '<div class="need">Needs ' + esc(td.req.filter(function (r) { return !civ.techs[r]; }).map(function (r) { return D.TECHS[r].name; }).join(', ')) + '</div>'));
        c.title = td.desc + (known ? '' : '\nCost: ' + cost + ' science');
        if (avail) c.onclick = function () { civ.research = t; if (prompted) closeModal(); else showTech(null, false); };
        cards[t] = c; col.appendChild(c);
      });
      tree.appendChild(col);
    }
    n.appendChild(el('div', 'legend', '<span><i class="lk known"></i>Known</span><span><i class="lk now"></i>Studying now</span><span><i class="lk avail"></i>Can study next — click to choose</span><span><i class="lk locked"></i>Locked: needs earlier advances</span><span class="lt"><b>7t</b> = turns to learn</span>'));
    n.appendChild(tree);
    n.appendChild(el('div', 'sub treehint', 'Point at any advance to trace what it requires (solid lines) and what it leads to (dashed).'));
    n.appendChild(foot([{ label: civ.research || !D.availableTechs(civ).length ? 'Close' : 'Decide later', fn: closeModal }]));
    openModal('tech', n, { onEnter: function () { if (civ.research) closeModal(); } });
    // prerequisite lines: hidden until a card is hovered, then only that card's own chain is drawn
    var svgNS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(svgNS, 'svg'), tr = tree.getBoundingClientRect(), paths = [];
    D.TECH_ORDER.forEach(function (t) {
      D.TECHS[t].req.forEach(function (r) {
        if (!cards[r] || !cards[t]) return;
        var a = cards[r].getBoundingClientRect(), b = cards[t].getBoundingClientRect();
        var x1 = a.right - tr.left, y1 = a.top + a.height / 2 - tr.top, x2 = b.left - tr.left, y2 = b.top + b.height / 2 - tr.top, bend = Math.min(60, (x2 - x1) / 2);
        var p = document.createElementNS(svgNS, 'path');
        p.setAttribute('d', 'M' + x1 + ' ' + y1 + ' C' + (x1 + bend) + ' ' + y1 + ',' + (x2 - bend) + ' ' + y2 + ',' + x2 + ' ' + y2);
        p.setAttribute('fill', 'none'); p.style.display = 'none';
        svg.appendChild(p); paths.push({ from: r, to: t, el: p });
      });
    });
    function chainOf(t, set) { D.TECHS[t].req.forEach(function (r) { if (cards[r] && !set[r]) { set[r] = 1; chainOf(r, set); } }); return set; }
    function focus(t) {
      var back = t ? chainOf(t, {}) : {}, fwd = {};
      if (t) D.TECH_ORDER.forEach(function (o) { if (D.TECHS[o].req.indexOf(t) >= 0) fwd[o] = 1; });
      tree.classList.toggle('focus', !!t);
      for (var k in cards) { cards[k].classList.toggle('hl', !!t && (k === t || !!back[k])); cards[k].classList.toggle('next', !!t && !!fwd[k]); }
      paths.forEach(function (p) {
        var isBack = t && (p.to === t || back[p.to]) && back[p.from], isFwd = t && p.from === t;
        p.el.style.display = isBack || isFwd ? '' : 'none';
        p.el.setAttribute('stroke', isBack ? '#7a4a12' : '#a08a5c');
        p.el.setAttribute('stroke-width', isBack ? 2.4 : 1.6);
        p.el.setAttribute('stroke-dasharray', isBack ? '' : '5 4');
      });
    }
    Object.keys(cards).forEach(function (t) {
      cards[t].addEventListener('mouseenter', function () { focus(t); });
      cards[t].addEventListener('mouseleave', function () { focus(null); });
    });
    tree.insertBefore(svg, tree.firstChild);
  }

  // ------------------------------------------------------------ city screen
  function drawCityMap(cv, city) {
    var G = D.G, g = cv.getContext('2d'), ts = cv.width / 5, R = D.rt, civ = G.civs[city.owner], m = G.map, BR = D.BR, dx, dy, x, y, sx, sy, i;
    function each(fn) { for (dy = -2; dy <= 2; dy++) for (dx = -2; dx <= 2; dx++) { x = city.x + dx; y = city.y + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; i = y * W + x; sx = (dx + 2) * ts; sy = (dy + 2) * ts; fn(); } }
    function rr(x0, y0, w, h, r) { g.beginPath(); g.moveTo(x0 + r, y0); g.arcTo(x0 + w, y0, x0 + w, y0 + h, r); g.arcTo(x0 + w, y0 + h, x0, y0 + h, r); g.arcTo(x0, y0 + h, x0, y0, r); g.arcTo(x0, y0, x0 + w, y0, r); g.closePath(); }
    g.fillStyle = '#17120d'; g.fillRect(0, 0, cv.width, cv.height);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    // the same painted ground as the main map
    var bx = (city.x - 2) * BR, by = (city.y - 2) * BR, cx0 = Math.max(0, bx), cy0 = Math.max(0, by), cx1 = Math.min(W * BR, bx + 5 * BR), cy1 = Math.min(H * BR, by + 5 * BR), sc = ts / BR;
    g.drawImage(D.baseMapOf(m), cx0, cy0, cx1 - cx0, cy1 - cy0, (cx0 - bx) * sc, (cy0 - by) * sc, (cx1 - cx0) * sc, (cy1 - cy0) * sc);
    D.drawRivers(g, city.x - 2, city.y - 2, ts, cv.width, cv.height);
    each(function () {
      if (!G.explored[i] || (!dx && !dy)) return;
      var t = m.t[i], hv = D.hashTile(x, y), f = t === 'hills' ? D.spr.f_hills : t === 'mount' ? D.spr.f_mount : t === 'forest' ? D.spr.f_forest : (t === 'flood' && (hv >> 4) % 5 === 0) ? D.spr.f_palm : null;
      if (f) { var fo = ts * 0.12; g.drawImage(f[(hv >>> 2) % 6], sx - fo, sy - ts * 0.5 - fo * 1.5, ts + fo * 2, (ts + fo * 2) * 1.5); }
      if (m.irr[i]) { g.strokeStyle = 'rgba(120,200,230,.8)'; g.lineWidth = 1.3; g.beginPath(); for (var k = 1; k <= 3; k++) { g.moveTo(sx + ts * 0.12, sy + ts * k / 4); g.lineTo(sx + ts * 0.88, sy + ts * k / 4); } g.stroke(); }
      if (m.mine[i]) { g.fillStyle = '#2a2018'; g.beginPath(); g.ellipse(sx + ts * 0.7, sy + ts * 0.6, ts * 0.13, ts * 0.11, 0, Math.PI, 0); g.fill(); }
    });
    D.drawCityArt(g, city, 2 * ts, 2 * ts - ts * 0.06, ts, civ);
    each(function () {
      var corner = Math.abs(dx) === 2 && Math.abs(dy) === 2, worked = city.worked.indexOf(i) >= 0, center = !dx && !dy;
      var foreign = R.owner[i] !== -1 && R.owner[i] !== city.owner;
      if (!G.explored[i]) { g.fillStyle = '#17120d'; g.fillRect(sx, sy, ts + 1, ts + 1); return; }
      if (corner || foreign) { g.fillStyle = 'rgba(15,10,5,.62)'; g.fillRect(sx, sy, ts + 1, ts + 1); }
      if (m.res[i] && (!D.RES[m.res[i]].reveal || civ.techs[D.RES[m.res[i]].reveal])) g.drawImage(D.resIcon(m.res[i]), sx + 2, sy + 2, ts * 0.4, ts * 0.4);
      if (worked || center) {
        var yl = D.tileYield(i, civ, city), ph = Math.max(13, ts * 0.27), fsz = Math.round(ph * 0.82);
        g.strokeStyle = 'rgba(20,12,4,.7)'; g.lineWidth = 4; rr(sx + 3, sy + 3, ts - 6, ts - 6, ts * 0.2); g.stroke();
        g.strokeStyle = center ? '#fff6da' : '#ffd85a'; g.lineWidth = 2; g.stroke();
        g.fillStyle = 'rgba(18,11,4,.82)'; rr(sx + 5, sy + ts - ph - 4, ts - 10, ph, ph / 2); g.fill();
        g.font = 'bold ' + fsz + 'px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#8fe07a'; g.fillText(yl.f, sx + ts * 0.27, sy + ts - ph / 2 - 3.5);
        g.fillStyle = '#f0a05a'; g.fillText(yl.p, sx + ts * 0.5, sy + ts - ph / 2 - 3.5);
        g.fillStyle = '#f4dc6a'; g.fillText(yl.t, sx + ts * 0.73, sy + ts - ph / 2 - 3.5);
      }
    });
  }

  function showCity(city, prompted) {
    var G = D.G, civ = G.civs[city.owner], c = D.cityCalc(city, true), n = el('div');
    var isCap = city.bld.indexOf('palace') >= 0;
    var head = el('div', 'city-head', '<span class="pop" style="background:' + civ.color + ';color:' + civ.ink + '">' + city.pop + '</span><div><input value="' + esc(city.name) + '" maxlength="22"><div class="sub">Founded ' +
      city.founded + ' BCE' + (isCap ? ' · Capital' : '') + (D.isCoastal(city.x, city.y) ? ' · Coastal' : '') + (prompted ? ' — <b>awaiting your orders</b>' : '') + '</div>' +
      (city.last && city.last.t === G.turn ? '<div class="donebar">✓ Just completed: <b>' + esc(city.last.n) + '</b></div>' : '') + '</div>');
    $('input', head).onchange = function () { if (this.value.trim()) city.name = this.value.trim(); };
    n.appendChild(head);
    var body = el('div', 'city-body');

    // left: land
    var left = el('div'), cv = el('canvas'); cv.width = cv.height = 500; cv.style.width = cv.style.height = '250px'; left.appendChild(cv); drawCityMap(cv, city);
    var seg = el('div', 'seg');
    [['balanced', 'Balanced'], ['food', 'Food'], ['prod', 'Labour'], ['trade', 'Trade']].forEach(function (f) {
      var b = el('button', (city.focus || 'balanced') === f[0] ? 'on' : '', f[1]);
      b.onclick = function () { city.focus = f[0]; showCity(city, prompted); };
      seg.appendChild(b);
    });
    left.appendChild(el('h3', '', 'Governor'));
    left.appendChild(seg);
    var cit = ''; for (var i = 0; i < city.pop; i++) cit += i < c.workers ? '●' : '<span class="u">●</span>';
    left.appendChild(el('h3', '', 'Citizens'));
    left.appendChild(el('div', 'cit', cit));
    left.appendChild(el('div', 'sub', c.workers + ' at work' + (c.unhappy ? ', ' + c.unhappy + ' discontent and idle. Temples, luxuries and a garrison keep more citizens content (limit ' + c.content + ').' : '. Up to ' + c.content + ' can be kept content.')));
    body.appendChild(left);

    // middle: yields
    var mid = el('div'), growT = c.surplus > 0 ? Math.ceil((c.box - city.food) / c.surplus) : 0;
    var cost = city.prod && city.prod.kind !== 'wealth' ? D.itemCost(city, city.prod) : 0;
    var prodT = cost ? Math.max(1, Math.ceil((cost - city.shields) / Math.max(1, c.shields))) : 0;
    mid.innerHTML =
      '<h3>Harvest &amp; labour</h3>' +
      '<div class="statrow"><span>Food</span><div class="bar"><i class="f" style="width:' + Math.min(100, 100 * city.food / c.box) + '%"></i></div><b>' + (c.surplus >= 0 ? '+' : '') + c.surplus + '</b></div>' +
      '<div class="sub">' + c.food + ' grown, ' + city.pop * 2 + ' eaten. ' + (c.surplus > 0 ? 'Grows in ' + growT + ' turn' + (growT === 1 ? '' : 's') + '.' : c.surplus < 0 ? '<b style="color:#a8301c">Starving!</b>' : 'No growth.') + (G.drought > 0 ? ' <b style="color:#a8301c">Drought: −2 food.</b>' : '') + '</div>' +
      '<div class="statrow"><span>Production</span><div class="bar"><i class="p" style="width:' + (cost ? Math.min(100, 100 * city.shields / cost) : 0) + '%"></i></div><b>+' + c.shields + '</b></div>' +
      '<div class="sub">' + (city.prod ? '<b>' + esc(D.itemName(city.prod)) + '</b>' + (cost ? ' — ' + city.shields + '/' + cost + ', ' + prodT + ' turn' + (prodT === 1 ? '' : 's') : ' — labour becomes gold') : '<b>Nothing chosen</b>') + '</div>' +
      '<div class="statrow"><span>Trade</span><div></div><b>' + c.trade + '</b></div>' +
      (c.caravans ? '<div class="sub">Includes ' + c.caravans + ' from caravans.</div>' : '') +
      '<div class="sub">→ ' + c.sci + ' science, ' + c.gold + ' gold' + (c.upkeep ? ' (−' + c.upkeep + ' upkeep)' : '') + (c.corruption ? '. ' + c.corruption + ' lost to distance from the capital.' : '.') + '</div>' +
      '<div class="statrow"><span>Culture</span><div class="bar"><i class="c" style="width:' + Math.min(100, city.culture < 10 ? city.culture * 10 : city.culture < 120 ? city.culture / 1.2 : 100) + '%"></i></div><b>+' + (c.culture + 1) + '</b></div>' +
      '<div class="sub">' + city.culture + ' accumulated. Culture pushes your borders outward and builds your legacy.</div>';
    mid.appendChild(el('h3', '', 'Buildings'));
    var chips = el('div', 'chips');
    city.bld.forEach(function (b) { var ch = el('span', 'chip', esc(D.BUILDINGS[b].name)); ch.title = D.BUILDINGS[b].desc; chips.appendChild(ch); });
    for (var wk in G.wonders) if (G.wonders[wk].city === city.id) { var wc = el('span', 'chip w', '★ ' + esc(D.WONDERS[wk].name)); wc.title = D.WONDERS[wk].desc; chips.appendChild(wc); }
    if (!chips.children.length) chips.appendChild(el('span', 'sub', 'None yet.'));
    mid.appendChild(chips);
    mid.appendChild(el('h3', '', 'Caravan routes'));
    var rts = D.routes(), mineR = rts.by[city.id] || [], inR = rts.into[city.id] || [], rbox = el('div', 'routes');
    mineR.forEach(function (rt) { var o = G.cities[rt.to]; rbox.appendChild(el('div', rt.raided ? 'bad' : '', (rt.sea ? '⛵ ' : '🐪 ') + 'to <b>' + esc(o.name) + '</b> (' + esc(G.civs[rt.civ].name) + ') — ' + (rt.raided ? 'plundered by ' + esc(G.civs[rt.raided - 1].name) : '+' + rt.val + ' trade'))); });
    inR.forEach(function (rt) { var o = G.cities[rt.from]; rbox.appendChild(el('div', rt.raided ? 'bad' : '', (rt.sea ? '⛵ ' : '🐪 ') + 'from <b>' + esc(o.name) + '</b> (' + esc(G.civs[rt.owner].name) + ') — ' + (rt.raided ? 'plundered by ' + esc(G.civs[rt.raided - 1].name) : '+' + Math.ceil(rt.val / 2) + ' trade'))); });
    if (!mineR.length && !inR.length) rbox.appendChild(el('span', 'sub', G.tradeBroken ? 'The trade roads are dead.' : !civ.techs.trade ? 'Your people have not yet learned Trade.' : 'No foreign city at peace within reach (' + D.ROUTE_LAND + ' tiles by land, ' + D.ROUTE_SEA + ' by sea from a coastal city with Sailing).'));
    else if (civ.techs.trade) rbox.appendChild(el('span', 'sub', 'A Marketplace and a Harbor each let this city send one more caravan and host one more.'));
    mid.appendChild(rbox);
    mid.appendChild(el('h3', '', 'Garrison'));
    var gar = el('div', 'chips');
    D.unitsAt(city.x, city.y).forEach(function (u) {
      if (u.owner !== city.owner) return;
      var ch = el('span', 'chip unit', esc(D.UNITS[u.type].name) + (u.fort ? ' (fortified)' : ''));
      ch.onclick = function () { u.fort = false; u.sleep = false; selectUnit(u, false); closeModal(); };
      gar.appendChild(ch);
    });
    if (!gar.children.length) gar.appendChild(el('span', 'sub', '<b style="color:#a8301c">Undefended.</b>'));
    mid.appendChild(gar);
    body.appendChild(mid);

    // right: production
    var right = el('div');
    right.appendChild(el('h3', '', 'Build'));
    var list = el('div', 'prodlist'), opts = D.buildOptions(city), groups = { unit: 'Units', bldg: 'Buildings', wonder: 'Wonders', wealth: 'Other' }, last = '';
    opts.forEach(function (o) {
      if (o.kind !== last) { list.appendChild(el('div', 'grp', groups[o.kind])); last = o.kind; }
      var name = D.itemName(o), desc = '', turns = '';
      if (o.kind === 'unit') { var d = D.UNITS[o.id]; desc = (d.a || d.d > 1 || d.naval ? 'Attack ' + d.a + ' · Defence ' + d.d + ' · Moves ' + d.mv : '') + (d.desc ? (d.a || d.naval ? ' — ' : '') + d.desc : '') + (d.civ ? ' ◆ unique' : ''); }
      else if (o.kind === 'bldg') desc = D.BUILDINGS[o.id].desc;
      else if (o.kind === 'wonder') desc = D.WONDERS[o.id].desc;
      else desc = 'Turn this city\'s labour into gold.';
      if (!o.ok) desc = o.why + '. ' + desc;
      if (o.kind !== 'wealth') { var same = city.prod && city.prod.kind === o.kind && city.prod.id === o.id; turns = o.cost + ' ⚒ · ' + Math.max(1, Math.ceil((o.cost - (same ? city.shields : Math.min(city.shields, o.cost - 1))) / Math.max(1, c.shields))) + 't'; }
      var on = city.prod && city.prod.kind === o.kind && city.prod.id === o.id;
      var it = el('div', 'it' + (on ? ' on' : '') + (o.ok ? '' : ' off'), '<span class="n">' + esc(name) + '</span><span class="c">' + turns + '</span><span class="d">' + esc(desc) + '</span>');
      if (o.ok) it.onclick = function () { D.setProduction(city, o); if (prompted) closeModal(); else showCity(city, false); };
      list.appendChild(it);
    });
    right.appendChild(list);
    var bc = D.buyCost(city), buy = el('button', 'btn', bc > 0 ? 'Hurry production: ' + bc + ' gold' : 'Hurry production');
    buy.style.marginTop = '8px'; buy.style.width = '100%';
    buy.disabled = !(bc > 0 && civ.gold >= bc);
    buy.onclick = function () { if (D.buy(city)) { toast(D.itemName(city.prod) + ' will be ready next turn.'); showCity(city, prompted); } };
    right.appendChild(buy);
    var gov = el('button', 'btn small govbtn' + (city.auto ? ' on' : ''), city.auto ? '✓ The governor chooses what to build' : 'Let the governor choose what to build');
    gov.title = 'When this city finishes something, its governor picks the next thing without asking you. You can still change it here at any time.';
    gov.onclick = function () { city.auto = !city.auto; if (city.auto && !city.prod) city.prod = D.governorPick(civ, city); showCity(city, prompted); };
    right.appendChild(gov);
    body.appendChild(right);
    n.appendChild(body);
    n.appendChild(foot([
      { label: 'Show on map', fn: function () { D.centerOn(city.x, city.y); closeModal(); } },
      { label: 'Done', cls: 'primary', fn: closeModal }
    ]));
    openModal('city', n, { onEnter: function () { if (city.prod) closeModal(); } });
  }
  ui.showCity = showCity;

  // ------------------------------------------------------------ diplomacy
  function showKings(reply) {
    var G = D.G, h = human(), n = el('div', '', '<h2>The Council of Kings</h2><div class="sub">Peoples you have met. Explore to find the rest. Caravans run between cities at peace and carry metals along the whole web of open roads.</div>');
    var any = false, unmet = 0, mine = D.strength(h.id) + 1;
    G.civs.forEach(function (c) {
      if (c.raider || !c.emerged || c.id === h.id || !c.alive) return;
      if (!h.contact[c.id]) { unmet++; return; }
      any = true;
      var war = !!h.war[c.id], cs = D.citiesOf(c.id).length, st = D.strength(c.id) + 1, rel = st > mine * 1.5 ? 'stronger than you' : st < mine * 0.67 ? 'weaker than you' : 'your equal in arms';
      var rl = D.routes().list.filter(function (rt) { return (rt.owner === h.id && rt.civ === c.id) || (rt.owner === c.id && rt.civ === h.id); }), nr = rl.length, nraid = rl.filter(function (rt) { return rt.raided; }).length, pact = D.pactWith(c.id, h.id);
      var has = ['copper', 'tin', 'horses'].filter(function (r) { return c.res[r] && h.techs[D.RES[r].reveal]; }).map(function (r) { return D.RES[r].name; });
      var row = el('div', 'king', '<div class="ban" style="background:' + c.color + '"></div><div><div class="nm">' + esc(c.name) + '<span class="tag ' + (war ? 'war">At war' : 'peace">At peace') + '</span></div>' +
        '<div class="inf">' + esc(c.leader) + ', ' + esc(c.title) + ' · ' + cs + (cs === 1 ? ' city' : ' cities') + ' · ' + rel + ' · ' + D.attitudeLabel(c.att[h.id] || 0) + (has.length ? ' · holds ' + has.join(', ') : '') + '</div>' +
        '<div class="inf">' + (nr ? nr + (nr === 1 ? ' caravan route' : ' caravan routes') + ' between you' + (nraid ? ' (' + nraid + ' plundered)' : '') : (h.techs.trade ? 'No caravan route — too far, or no open road' : 'No caravans yet — you need Trade')) +
        (pact ? ' · <b>sworn peace for ' + (c.pact[h.id] - G.turn) + ' more turns</b>' : '') + (c.married && c.married[h.id] ? ' · joined by marriage' : '') + '</div>' +
        (reply && reply.id === c.id ? '<div class="reply">' + esc(reply.text) + '</div>' : '') + '</div>');
      var acts = el('div', 'acts'), note = '';
      function btn(label, fn, cls, dis) { var b = el('button', 'btn small ' + (cls || ''), label); b.onclick = fn; b.disabled = !!dis; acts.appendChild(b); return b; }
      if (war) btn('Propose peace', function () { var r = D.proposePeace(c.id); showKings({ id: c.id, text: r.text }); });
      else {
        var off = D.techSwapOffer(c.id), blk = D.techSwapBlock(c.id);
        btn('Exchange knowledge', function () { var r = D.techSwap(c.id); showKings({ id: c.id, text: r.text }); }, '', !!blk);
        note = blk ? 'Exchange knowledge: ' + blk.short + '.' : 'Exchange: you learn ' + D.TECHS[off.get].name + ', they learn ' + D.TECHS[off.give].name + '.';
        btn('Send 50 gold', function () { if (D.giftGold(c.id, 50)) showKings({ id: c.id, text: '"My brother is generous. His messengers will always find my gate open."' }); }, '', h.gold < 50);
        var tb = D.tributeBlock(c.id), mb = D.marriageBlock(c.id), tamt = D.tributeAmount(c.id);
        btn('Demand tribute', function () { var r = D.demandTribute(c.id); showKings({ id: c.id, text: r.text }); }, '', !!tb).title = tb ? 'Not now: ' + tb : 'Demand about ' + tamt + ' gold. They pay only if your army is much stronger than theirs; otherwise they are insulted, and may attack.';
        btn('Royal marriage · ' + D.MARRIAGE_COST + ' gold', function () { var r = D.royalMarriage(c.id); showKings({ id: c.id, text: r.text }); }, '', !!mb).title = mb ? 'Not now: ' + mb : 'Join your houses: they come to like you much more, and neither side may make war for ' + D.MARRIAGE_PEACE + ' turns.';
        G.civs.forEach(function (en) { // ask them into a war you are already fighting
          if (!h.war[en.id] || en.raider || !en.alive) return;
          var tm = D.allyTerms(c.id, en.id); if (!tm) return;
          btn('Ask to fight ' + en.name + (tm.price ? ' · ' + tm.price + ' gold' : ''), function () { var r = D.callToArms(c.id, en.id); showKings({ id: c.id, text: r.text }); }, '', !!tm.why || h.gold < (tm.price || 0)).title = tm.why ? 'Not now: ' + tm.why : tm.price ? 'They will march for ' + tm.price + ' gold. Friendlier kings march for nothing.' : 'They think well of you and will march for nothing.';
        });
        btn('Declare war', function () { if (ui.confirmWar === c.id) { ui.confirmWar = 0; D.declareWar(h.id, c.id); showKings({ id: c.id, text: '"So be it. Let the gods judge between us."' }); } else { ui.confirmWar = c.id; showKings({ id: c.id, text: 'Press again to break the peace with ' + c.name + '.' }); } }, 'danger');
      }
      if (note) acts.appendChild(el('div', 'actnote', esc(note)));
      row.appendChild(acts); n.appendChild(row);
    });
    if (!any) n.appendChild(el('p', '', '<i>You have met no other people. The world beyond your borders is still dark — send out scouts.</i>'));
    if (unmet) n.appendChild(el('p', 'sub', 'Rumour speaks of ' + unmet + ' other ' + (unmet === 1 ? 'kingdom' : 'kingdoms') + ' you have not yet found.'));
    n.appendChild(foot([{ label: 'Close', fn: closeModal }]));
    openModal('kings', n);
  }

  function showLegacy() {
    var n = el('div', '', '<h2>Legacy</h2><div class="sub" style="max-width:640px">Every kingdom of this age will fall. What matters is what it leaves behind: culture, knowledge, wonders, and whatever is still standing in 1177 BCE.</div><br>' + standingsTable(D.standings(), false));
    n.appendChild(foot([{ label: 'Close', fn: closeModal }]));
    openModal('kings', n);
  }
  function showChronicle() {
    var G = D.G, n = el('div', '', '<h2>Chronicle</h2>');
    if (!G.chronicle.length) n.appendChild(el('p', '', '<i>Nothing has yet been written.</i>'));
    G.chronicle.slice().reverse().forEach(function (s) { n.appendChild(el('details', '', '<summary><span>' + s.y + ' BCE</span>' + esc(s.title) + '</summary><p>' + esc(s.text) + '</p>')); });
    n.appendChild(el('h3', '', 'Recent events'));
    G.log.slice(-40).reverse().forEach(function (l) { n.appendChild(el('div', 'sub', '<b>' + l.y + '</b> — ' + esc(l.t))); });
    n.appendChild(foot([{ label: 'Close', fn: closeModal }]));
    openModal('chron', n);
  }
  function showEmpire() {
    var G = D.G, h = human(), n = el('div', '', '<h2>The Cities of ' + esc(h.name) + '</h2>');
    var t = '<table class="rank"><tr><th>City</th><th>Size</th><th>Food</th><th>Labour</th><th>Science</th><th>Gold</th><th>Building</th></tr>';
    var cs = D.citiesOf(h.id);
    cs.forEach(function (c) {
      var k = D.rt.calc[c.id] || D.cityCalc(c, false);
      t += '<tr data-id="' + c.id + '" style="cursor:pointer"><td>' + esc(c.name) + (c.bld.indexOf('palace') >= 0 ? ' ♛' : '') + '</td><td>' + c.pop + (k.unhappy ? ' <span style="color:#a8301c">(' + k.unhappy + ' idle)</span>' : '') + '</td><td>' + (k.surplus >= 0 ? '+' : '') + k.surplus +
        '</td><td>' + k.shields + '</td><td>' + k.sci + '</td><td>' + (k.gold - k.upkeep) + '</td><td>' + esc(D.itemName(c.prod)) + '</td></tr>';
    });
    n.innerHTML += t + '</table>';
    var lux = []; for (var r in h.res) lux.push(D.RES[r].name + (h.res[r] > 1 ? ' ×' + h.res[r] : ''));
    n.appendChild(el('p', 'sub', '<b>Resources within your borders:</b> ' + (lux.length ? lux.join(', ') : 'none') + '.<br><b>Army:</b> ' + D.unitsOf(h.id).length + ' units (' + (cs.length * 3 + 2) + ' supported free; each beyond costs 1 gold).'));
    n.addEventListener('click', function (e) { var trEl = e.target.closest('tr[data-id]'); if (trEl) showCity(G.cities[trEl.getAttribute('data-id')], false); });
    n.appendChild(foot([{ label: 'Close', fn: closeModal }]));
    openModal('kings', n);
  }
  function showHelp() {
    var n = el('div', '', '<h2>How to rule</h2>' +
      '<p>Explore the dark map, found cities, and outgrow your rivals. Bronze weapons need <b>Copper and Tin</b> — tin is rare, so find it, or learn <b>Trade</b> and stay at peace with someone who has it. From <b>1250 BCE</b> the Sea Peoples arrive and the world begins to come apart. The game ends in <b>1177 BCE</b>; your <b>Legacy</b> is what you built, and what is still standing.</p>' +
      '<p>Once you know <b>Trade</b>, caravans run by themselves between your cities and foreign cities at peace within reach — the dashed roads on the map. They bring trade income and carry metals along the whole web of connected kingdoms. War and raiders standing on the road cut them. In <b>Kings</b> you can demand tribute, arrange a royal marriage, or ask a king to join your war.</p>' +
      '<table>' +
      '<tr><td>Left-click</td><td>Select a unit · open your city</td></tr>' +
      '<tr><td>Right-click / double-click</td><td>Move the selected unit there (attacks if an enemy is adjacent)</td></tr>' +
      '<tr><td>Arrow keys / numpad</td><td>Move the selected unit (numpad for diagonals); with nothing selected, scroll</td></tr>' +
      '<tr><td>Drag · wheel · minimap</td><td>Scroll and zoom the map</td></tr>' +
      '<tr><td>Enter</td><td>Next unit awaiting orders, then end turn (Shift+Enter ends at once)</td></tr>' +
      '<tr><td>Space · W</td><td>Skip this unit for the turn · come back to it later</td></tr>' +
      '<tr><td>F · S</td><td>Fortify (defence bonus) · sleep</td></tr>' +
      '<tr><td>B</td><td>Settlers: found a city</td></tr>' +
      '<tr><td>I · M · R · A</td><td>Workers: irrigate · mine · road · automate</td></tr>' +
      '<tr><td>X</td><td>Explore automatically</td></tr>' +
      '<tr><td>T · D · E · L · H</td><td>Knowledge · Kings · Cities · Legacy · Chronicle</td></tr>' +
      '<tr><td>C · G · Y</td><td>Centre on unit · toggle grid · toggle tile yields</td></tr>' +
      '</table>' +
      '<p class="sub">Tile yields read <span style="color:#3d7a2a">food</span> / <span style="color:#b55a1a">labour</span> / <span style="color:#a8861a">trade</span>. Citizens beyond the content limit stop working: build Temples, hold luxuries, keep a garrison. Once you know Sailing, land units can embark along coasts (they are nearly helpless at sea).</p>');
    n.appendChild(foot([{ label: 'Close', cls: 'primary', fn: closeModal }]));
    openModal('help', n);
  }
  function showMenu() {
    var n = el('div', 'menu', '<h2 style="text-align:center">Dawn of Time</h2>');
    function b(label, fn, cls) { var x = el('button', 'btn ' + (cls || ''), label); x.onclick = fn; n.appendChild(x); }
    b('Return to the map', closeModal, 'primary');
    b('Save game', function () { toast(save() ? 'Game saved.' : 'Could not save.'); closeModal(); });
    b('How to rule', showHelp);
    if (D.G && D.G.after && D.G.final) b('Read the reckoning of 1177 BCE again', function () { showEnd(0); });
    if (D.audio) n.appendChild(D.audio.controls());
    function tog(key, label) { b((opts()[key] ? '✓ ' : '') + label, function () { setOpt(key, !opts()[key]); showMenu(); }, opts()[key] ? 'on' : ''); }
    n.appendChild(el('div', 'menuhd', 'Let others decide'));
    tog('autoTech', 'Sages choose what to study');
    tog('autoBuild', 'Governors choose what cities build');
    tog('autoUnits', 'Workers and Scouts act on their own');
    tog('tips', 'Advisor tips');
    n.appendChild(el('div', 'menuhd', 'Display'));
    b(D.livingMap() ? 'Still map (no moving water, clouds or smoke)' : 'Living map (moving water, clouds and smoke)', function () { D.livingMap(!D.livingMap()); closeModal(); });
    b(V.showGrid ? 'Hide grid' : 'Show grid', function () { V.showGrid = !V.showGrid; closeModal(); });
    b(V.showYields ? 'Hide tile yields' : 'Show tile yields', function () { V.showYields = !V.showYields; closeModal(); });
    b('Abandon and start anew', function () { if (ui.confirmQuit) { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} location.reload(); } else { ui.confirmQuit = true; this.textContent = 'Press again to abandon this game'; } }, 'danger');
    ui.confirmQuit = false;
    openModal('menu-m', n);
  }

  // ------------------------------------------------------------ units
  function needsOrders(u) {
    return u && !u.dead && u.owner === D.G.human && u.mv > 0 && !u.fort && !u.sleep && !u.work && !u.auto && !u.go && u.skip !== D.G.turn;
  }
  function waiting() { return D.unitsOf(D.G.human).filter(needsOrders); }
  function selectUnit(u, center) {
    V.sel = u ? u.id : 0; V.path = null;
    if (u && center && !D.tileOnScreen(u.x, u.y)) D.centerOn(u.x, u.y);
    refresh();
  }
  function nextUnit(center) {
    var G = D.G, list = waiting(), cur = V.sel ? G.units[V.sel] : null;
    list = list.filter(function (u) { return u !== cur; });
    if (!list.length) { if (cur && needsOrders(cur)) return; V.sel = 0; V.path = null; refresh(); return; }
    var ref = cur || { x: Math.floor((V.x + V.w / V.z / 2) / D.TS), y: Math.floor((V.y + V.h / V.z / 2) / D.TS) };
    list.sort(function (a, b) { return (a.wait || 0) - (b.wait || 0) || D.dist(a.x, a.y, ref.x, ref.y) - D.dist(b.x, b.y, ref.x, ref.y); });
    selectUnit(list[0], center !== false);
  }
  function afterAction(u, hold) { // hold: wait for a battle to play out before moving on
    V.path = null; V.miniDirty = true;
    if (!u || u.dead || !needsOrders(u)) setTimeout(function () { if (!ui.modal) { nextUnit(true); } }, hold || 160);
    refresh(); processQueue();
  }
  function blockedReason(u, tx, ty) {
    var G = D.G, us = D.unitsAt(tx, ty), c = D.cityAt(tx, ty), o = us.length ? us[0].owner : (c ? c.owner : -1), d = D.UNITS[u.type], i = ty * W + tx, t = G.map.t[i];
    if (o >= 0 && o !== u.owner && !D.atWar(u.owner, o)) return 'You are at peace with ' + G.civs[o].name + '. Declare war in the council first.';
    if (o >= 0 && o !== u.owner && d.a <= 0) return D.UNITS[u.type].name + ' cannot attack.';
    if (D.TERRAIN[t].water && !d.naval) { if (!human().techs.sailing) return 'Your people have not learned Sailing.'; if (t === 'sea' && !human().techs.seafaring) return 'Open sea: your people have not learned Seafaring.'; if (o >= 0) return 'Land units cannot attack onto water.'; }
    if (d.naval && !D.TERRAIN[t].water) return 'Ships can only enter your own coastal cities.';
    if (d.naval && t === 'sea') return 'This ship cannot leave the coast.';
    if (o >= 0 && D.embarked(u)) return 'Embarked troops cannot attack. Land them first.';
    return 'Cannot move there.';
  }
  function moveSel(tx, ty) {
    var G = D.G, u = V.sel ? G.units[V.sel] : null;
    if (!u || u.owner !== G.human) return;
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return;
    if (u.mv <= 0) { toast('That unit has no moves left this turn.'); return; }
    if (D.dist(u.x, u.y, tx, ty) === 1) {
      var e = D.enterInfo(u, tx, ty);
      if (!e) { toast(blockedReason(u, tx, ty)); return; }
      if (e === 'attack') { // warn once before a bad fight; the same order again goes ahead
        var foe = D.bestDefender(tx, ty, u.owner), key = u.id + ':' + tx + ',' + ty;
        if (foe && V.warned !== key) {
          var odds = D.winChance(u, foe, tx, ty);
          if (odds < 0.4) {
            V.warned = key;
            var ud = D.UNITS[u.type], fd = D.UNITS[foe.type];
            toast('Poor odds: ' + Math.round(odds * 100) + '% to win. Your ' + ud.name + ' attacks at ' + ud.a + ', the ' + fd.name + ' defends at ' + (Math.round(D.defStr(foe, tx, ty) * 10) / 10) + ' here. Order it again to attack anyway.');
            return;
          }
        }
        V.warned = null;
      }
      var fx = u.x, fy = u.y, r = D.moveUnit(u, tx, ty);
      u.go = null; u.auto = null;
      var hold = 0;
      if (r.ok && r.kind === 'attack' && r.rounds) { // let the fight be seen before the result is announced
        hold = 260 + r.rounds * 230 + 420;
        var msg = r.win ? 'Victory!' : 'Your ' + D.UNITS[u.type].name + (r.back ? ' is beaten back, badly hurt.' : ' is destroyed.');
        setTimeout(function () { toast(msg); }, hold - 250);
      } else if (r.ok && !u.dead) D.animateMove(u, fx, fy);
      afterAction(u, hold);
      return;
    }
    var path = D.findPath(u, tx, ty, 8000);
    if (!path) { toast('No route there.'); return; }
    var last = D.enterFrom(u, path.length > 1 ? path[path.length - 2].x : u.x, path.length > 1 ? path[path.length - 2].y : u.y, tx, ty);
    u.go = { x: tx, y: ty }; u.auto = null; u.fort = false; u.sleep = false;
    if (last && last !== 'move') { // march up to the enemy, do not blunder into the fight
      if (path.length < 2) { u.go = null; return; }
      u.go = { x: path[path.length - 2].x, y: path[path.length - 2].y };
    }
    var ox = u.x, oy = u.y;
    D.stepGoto(u);
    if (!u.dead && (u.x !== ox || u.y !== oy)) D.animateMove(u, ox, oy);
    afterAction(u);
  }
  function cmd(c) {
    var G = D.G, u = V.sel ? G.units[V.sel] : null;
    if (!u || u.owner !== G.human) return;
    var d = D.UNITS[u.type], r;
    switch (c) {
      case 'skip': u.skip = G.turn; break;
      case 'wait': u.wait = (ui.waitN = (ui.waitN || 0) + 1); V.sel = 0; nextUnit(true); return;
      case 'fort': u.fort = true; u.go = null; u.auto = null; break;
      case 'sleep': u.sleep = true; u.go = null; u.auto = null; break;
      case 'found':
        if (!d.settle) return;
        if (!D.canFoundAt(u.owner, u.x, u.y)) { toast(G.map.t[u.y * W + u.x] === 'mount' ? 'Cities cannot be founded on mountains.' : 'Too close to another city, or inside foreign borders.'); return; }
        var x = u.x, y = u.y; D.killUnit(u, true); var city = D.foundCity(G.human, x, y);
        D.log('You found the city of ' + city.name + '.', 'good', x, y); V.sel = 0;
        if (D.citiesOf(G.human).length === 2 && !G.seen.second) { G.seen.second = 1; }
        break;
      case 'road': case 'irrigate': case 'mine':
        if (!d.work) return;
        r = D.startWork(u, c); if (!r.ok) { toast(r.why + '.'); return; }
        u.auto = null; break;
      case 'auto': if (!d.work) return; u.auto = 'work'; u.go = null; D.autoWork(u); break;
      case 'explore': u.auto = 'explore'; u.go = null; D.autoExplore(u); break;
      case 'disband': if (ui.confirmDisband === u.id) { D.killUnit(u, true); V.sel = 0; } else { ui.confirmDisband = u.id; toast('Press Delete again to disband this unit.'); return; } break;
      case 'center': D.centerOn(u.x, u.y); return;
      default: return;
    }
    afterAction(u.dead ? null : u);
  }

  // ------------------------------------------------------------ HUD
  function refresh() {
    var G = D.G, h = human();
    if (!G || !h) return;
    updateAdvisor();
    $('#tb-badge').style.background = h.color;
    $('#tb-name').textContent = h.name; $('#tb-leader').textContent = h.leader + ', ' + h.title;
    $('#tb-year').textContent = D.yearLabel(G.year);
    $('#tb-era').textContent = D.eraOf(G.year).name + ' · turn ' + (G.turn + 1);
    $('#tb-gold').textContent = Math.floor(h.gold);
    var inc = 0, sci = 0; D.citiesOf(h.id).forEach(function (c) { var k = D.rt.calc[c.id]; if (k) { inc += k.gold - k.upkeep; sci += k.sci; } });
    inc -= Math.max(0, D.unitsOf(h.id).length - D.citiesOf(h.id).length * 3 - 2);
    h.sciIncome = sci;
    $('#tb-income').textContent = (inc >= 0 ? '+' : '') + inc; $('#tb-income').style.color = inc < 0 ? 'var(--bad)' : '';
    if (h.research) {
      var cost = D.techCostFor(h, h.research);
      $('#tb-tech').textContent = D.TECHS[h.research].name;
      $('#tb-turns').textContent = sci > 0 ? Math.max(1, Math.ceil((cost - h.sci) / sci)) + ' turns' : '—';
      $('#tb-bar').style.width = Math.min(100, 100 * h.sci / cost) + '%';
    } else { $('#tb-tech').textContent = D.availableTechs(h).length ? 'Choose research…' : 'All is known'; $('#tb-turns').textContent = ''; $('#tb-bar').style.width = '0'; }
    $('#tb-sci').value = Math.round(h.sciRate * 100); $('#tb-rate').textContent = Math.round(h.sciRate * 100) + '%';
    var rs = '';
    ['copper', 'tin', 'horses'].forEach(function (r) {
      var rd = D.RES[r]; if (!h.techs[rd.reveal]) return;
      var st = h.res[r] ? 'own' : (D.hasRes(h, r) ? 'trade' : 'none');
      rs += '<span class="' + st + '" style="background:' + rd.color + '" title="' + rd.name + ': ' + (st === 'own' ? 'within your borders' : st === 'trade' ? 'obtained by trade' : 'none — find a source, or trade for it') + '">' + rd.name + '</span>';
    });
    $('#tb-res').innerHTML = rs;
    var doom = $('#doom');
    if (G.year <= 1300 && !G.over && !G.after) {
      doom.classList.remove('hidden');
      doom.textContent = G.year > D.SEA_PEOPLES_YEAR ? 'Rumours of raiders in the western sea…' : 'THE SEA PEOPLES — ' + (G.year - D.END_YEAR) + ' years remain' + (G.drought > 0 ? ' · FAMINE' : '') + (G.tradeBroken ? ' · TRADE HAS COLLAPSED' : '');
    } else if (G.drought > 0 && !G.over) { doom.classList.remove('hidden'); doom.textContent = 'DROUGHT — ' + G.drought + ' more turns'; }
    else doom.classList.add('hidden');

    // unit panel
    var u = V.sel ? G.units[V.sel] : null, up = $('#unitpanel');
    if (u && u.owner === G.human) {
      var d = D.UNITS[u.type], pips = ''; for (var i = 0; i < u.max; i++) pips += i < u.hp ? '●' : '○';
      var i0 = u.y * W + u.x, status = u.work ? 'Working: ' + u.work.kind + ' (' + u.work.left + ')' : u.fort ? 'Fortified' : u.sleep ? 'Asleep' : u.go ? 'Marching' : u.auto ? 'Automated' : D.embarked(u) ? 'Embarked' : '';
      var html = '<canvas class="portrait" width="128" height="128"></canvas><h3>' + esc(d.name) + (u.vet ? ' <small>veteran</small>' : '') + '</h3><div class="stats">Attack ' + d.a + ' · Defence ' + d.d + ' · Moves ' + (Math.round(u.mv / 3 * 10) / 10) + '/' + d.mv +
        ' &nbsp;<span class="pips">' + pips + '</span><br><span style="color:var(--muted)">' + D.TERRAIN[G.map.t[i0]].name + (status ? ' · ' + status : '') + '</span></div><div class="acts">';
      function b(k, label, key, dis) { html += '<button class="btn" data-cmd="' + k + '"' + (dis ? ' disabled' : '') + ' title="' + key + '">' + label + '</button>'; }
      if (d.settle) b('found', 'Found city', 'B');
      if (d.work) { b('irrigate', 'Irrigate', 'I', !D.canWork(u, 'irrigate').ok); b('mine', 'Mine', 'M', !D.canWork(u, 'mine').ok); b('road', 'Road', 'R', !D.canWork(u, 'road').ok); b('auto', 'Automate', 'A'); }
      if (!d.work && !d.settle) b('fort', 'Fortify', 'F');
      b('explore', 'Explore', 'X'); b('sleep', 'Sleep', 'S'); b('skip', 'Skip', 'Space'); b('wait', 'Wait', 'W');
      html += '</div>';
      up.innerHTML = html; up.title = 'Click to centre the map on this unit';
      var pc = $('.portrait', up).getContext('2d'); pc.drawImage(D.unitFigure(d.icon, G.civs[u.owner]), 0, 0, 128, 128);
    } else {
      var n = waiting().length;
      up.title = ''; up.innerHTML = '<div class="hint">' + (n ? '<b>' + n + '</b> unit' + (n === 1 ? ' awaits' : 's await') + ' orders. Press <b>Enter</b> for the next.' : 'All units have their orders. <b>End the turn</b> when ready.') +
        '<br>Right-click the map to move a selected unit. Click a city to manage it.</div>';
    }
    $('#endturn').classList.toggle('ready', !waiting().length && !ui.modal);

    // log
    var lg = $('#log'); lg.innerHTML = '';
    G.log.slice(-6).forEach(function (l) {
      var e = el('div', l.k, '<span class="y">' + l.y + '</span>' + esc(l.t));
      if (l.x !== undefined) e.onclick = function () { D.centerOn(l.x, l.yy); };
      lg.appendChild(e);
    });
    V.miniDirty = true;
  }
  ui.refresh = refresh;

  function tileInfo(x, y) {
    var G = D.G, ti = $('#tileinfo');
    if (x < 0 || y < 0 || x >= W || y >= H) { ti.innerHTML = ''; return; }
    var i = y * W + x, h = human();
    if (!G.explored[i] && !V.reveal) { ti.innerHTML = '<span class="muted">Unexplored</span>'; return; }
    var m = G.map, t = D.TERRAIN[m.t[i]], yl = D.tileYield(i, h, null), parts = [t.name];
    if (m.river[i]) parts.push('River');
    var r = m.res[i]; if (r && (!D.RES[r].reveal || h.techs[D.RES[r].reveal])) parts.push('<b>' + D.RES[r].name + '</b>');
    if (m.irr[i]) parts.push('irrigated'); if (m.mine[i]) parts.push('mine'); if (m.road[i] && !D.rt.cityGrid[i]) parts.push('road');
    var s = parts.join(' · ') + ' &nbsp; <span class="y-f">' + yl.f + '</span>/<span class="y-p">' + yl.p + '</span>/<span class="y-t">' + yl.t + '</span>';
    if (t.def) s += ' <span class="muted">+' + Math.round(t.def * 100) + '% def</span>';
    var line2 = [], o = D.rt.owner[i], c = D.cityAt(x, y);
    if (c) line2.push('<b>' + esc(c.name) + '</b> (' + G.civs[c.owner].adj + ', size ' + c.pop + ')');
    else if (o >= 0) line2.push(G.civs[o].name);
    if (D.rt.visible[i] || V.reveal) {
      var us = D.unitsAt(x, y);
      if (us.length) line2.push(us.slice(0, 3).map(function (u) { return (u.owner === G.human ? '' : G.civs[u.owner].adj + ' ') + D.UNITS[u.type].name; }).join(', ') + (us.length > 3 ? ' +' + (us.length - 3) : ''));
    }
    ti.innerHTML = s + (line2.length ? '<br><span class="muted">' + line2.join(' · ') + '</span>' : '');
  }

  // tooltip that follows the mouse: who and what is on the tile under the cursor
  var tipTimer = 0;
  function hideTip() { clearTimeout(tipTimer); var tp = $('#tip'); if (tp) tp.style.display = 'none'; }
  function tipHTML(x, y) {
    var G = D.G; if (!G || x < 0 || y < 0 || x >= W || y >= H) return null;
    var i = y * W + x, h = human(), m = G.map;
    if (!G.explored[i] && !V.reveal) return { html: '<div class="tt">Unexplored</div>', rich: false };
    var out = [], rich = false, c = D.cityAt(x, y), seen = D.rt.visible[i] || V.reveal;
    function chip(civ) { return '<i class="chip" style="background:' + civ.color + '"></i>'; }
    if (c) { var cc = G.civs[c.owner]; rich = true; out.push('<div class="th">' + chip(cc) + esc(c.name) + '</div><div class="ts">' + (c.owner === G.human ? 'Your city' : esc(cc.adj) + ' city') + ' · size ' + c.pop + '</div>'); }
    if (seen) {
      var us = D.unitsAt(x, y);
      us.slice(0, 5).forEach(function (u) {
        var d = D.UNITS[u.type], uc = G.civs[u.owner], mine = u.owner === G.human;
        var rel = mine ? 'Yours' : uc.raider ? 'Raiders' : h.war[u.owner] ? 'At war with you' : 'At peace';
        var state = u.work ? 'working' : u.fort ? 'fortified' : u.sleep ? 'resting' : '';
        rich = true;
        out.push('<div class="th">' + chip(uc) + esc((mine ? '' : uc.adj + ' ') + d.name) + (u.vet ? ' <span class="vet">veteran</span>' : '') + '</div>' +
          '<div class="ts">' + (d.a || d.d ? 'Attack ' + d.a + ' · Defence ' + d.d + ' · ' : '') + 'Moves ' + d.mv + ' · Health ' + u.hp + '/' + u.max + '</div>' +
          '<div class="ts ' + (mine ? '' : uc.raider || h.war[u.owner] ? 'foe' : 'friend') + '">' + rel + (state ? ' · ' + state : '') + '</div>');
      });
      if (us.length > 5) out.push('<div class="ts">+' + (us.length - 5) + ' more</div>');
      var sel = V.sel ? G.units[V.sel] : null;
      if (sel && sel.owner === G.human && us.length && us[0].owner !== G.human && (G.civs[us[0].owner].raider || h.war[us[0].owner]) && D.UNITS[sel.type].a) {
        var def = D.bestDefender(x, y, G.human);
        if (def) out.push('<div class="odds">Your ' + esc(D.UNITS[sel.type].name) + ' would win ' + Math.round(D.winChance(sel, def, x, y) * 100) + '% of the time</div>');
      }
    }
    var t = D.TERRAIN[m.t[i]], yl = D.tileYield(i, h, null), parts = [t.name];
    if (m.river[i]) parts.push('River');
    var r = m.res[i]; if (r && (!D.RES[r].reveal || h.techs[D.RES[r].reveal])) parts.push(D.RES[r].name);
    var o = D.rt.owner[i];
    out.push('<div class="tt">' + parts.join(' · ') + ' · <span class="y-f">' + yl.f + '</span>/<span class="y-p">' + yl.p + '</span>/<span class="y-t">' + yl.t + '</span>' + (!c && o >= 0 ? ' · ' + esc(G.civs[o].name) : '') + '</div>');
    return { html: out.join(''), rich: rich };
  }
  function placeTip(cx, cy) {
    var tp = $('#tip'), w = tp.offsetWidth, hh = tp.offsetHeight, x = cx + 18, y = cy + 20;
    if (x + w > innerWidth - 8) x = cx - w - 14;
    if (y + hh > innerHeight - 8) y = cy - hh - 12;
    tp.style.left = Math.max(4, x) + 'px'; tp.style.top = Math.max(4, y) + 'px';
  }
  function showTip(x, y, cx, cy) {
    clearTimeout(tipTimer);
    var tp = $('#tip'), info = ui.modal ? null : tipHTML(x, y);
    if (!info) { tp.style.display = 'none'; return; }
    function show() { tp.innerHTML = info.html; tp.style.display = 'block'; placeTip(ui.mx, ui.my); }
    // units and cities appear at once; bare ground only after the mouse rests a moment
    if (info.rich) show(); else { tp.style.display = 'none'; tipTimer = setTimeout(show, 550); }
  }

  // ------------------------------------------------------------ turns, saving
  function save() { try { localStorage.setItem(SAVE_KEY, D.serialize()); return true; } catch (e) { return false; } }
  // what your cities finished while the years passed
  function showDone() {
    var G = D.G, list = G.done || [];
    if (!list.length || G.over) return;
    var e = el('div', 'toast done', '<div class="dh">Completed this turn</div>' + list.slice(0, 8).map(function (d, i) {
      return '<div class="dr" data-i="' + i + '"><span class="dk">' + (d.k === 'unit' ? '⚔' : d.k === 'wonder' ? '★' : '⌂') + '</span><b>' + esc(d.n) + '</b> <span class="dc">in ' + esc(d.city) + '</span></div>';
    }).join('') + (list.length > 8 ? '<div class="dc">…and ' + (list.length - 8) + ' more</div>' : ''));
    e.addEventListener('click', function (ev) { var r = ev.target.closest('.dr'); if (r) { var d = list[+r.getAttribute('data-i')]; D.centerOn(d.x, d.y); } e.remove(); });
    $('#toasts').appendChild(e);
    setTimeout(function () { e.remove(); }, 9000);
    G.done = [];
  }
  function endTurn() {
    var G = D.G;
    if (!G || G.over || ui.modal || ui.busy) return;
    ui.busy = true;
    $('#endturn').textContent = 'The years pass…';
    setTimeout(function () {
      try { D.endTurn(); } catch (e) { console.error(e); toast('Something went wrong ending the turn: ' + e.message); }
      ui.busy = false; ui.waitN = 0;
      $('#endturn').innerHTML = 'End Turn <kbd>Enter</kbd>';
      var su = V.sel ? G.units[V.sel] : null; if (!su) V.sel = 0;
      if (!G.over) save();
      V.miniDirty = true;
      refresh(); processQueue();
      showDone();
    }, 20);
  }

  // ------------------------------------------------------------ input
  function bindInput() {
    var cv = $('#map'), drag = null;
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('pointerdown', function (e) {
      if (e.button === 2) { var t = D.screenToTile(e.offsetX, e.offsetY); moveSel(t.x, t.y); return; }
      drag = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', function (e) {
      if (drag) {
        var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (drag.moved || Math.abs(dx) + Math.abs(dy) > 6) { drag.moved = true; hideTip(); ui.lastHover = -1; D.pan(-dx, -dy); drag.x = e.clientX; drag.y = e.clientY; cv.style.cursor = 'grabbing'; }
        return;
      }
      var t = D.screenToTile(e.offsetX, e.offsetY), key = t.y * W + t.x;
      V.hover = t;
      ui.mx = e.clientX; ui.my = e.clientY; if ($('#tip').style.display === 'block') placeTip(e.clientX, e.clientY);
      if (key !== ui.lastHover) {
        ui.lastHover = key; tileInfo(t.x, t.y); ui.mx = e.clientX; ui.my = e.clientY; showTip(t.x, t.y, e.clientX, e.clientY);
        var G = D.G, u = V.sel && G ? G.units[V.sel] : null;
        V.path = null;
        if (u && u.owner === G.human && t.x >= 0 && t.y >= 0 && t.x < W && t.y < H && (G.explored[key] || V.reveal) && !(t.x === u.x && t.y === u.y)) V.path = D.findPath(u, t.x, t.y, 2500);
      }
    });
    cv.addEventListener('pointerup', function (e) {
      var d = drag; drag = null; cv.style.cursor = 'default';
      if (!d || d.moved || e.button !== 0) return;
      var t = D.screenToTile(e.offsetX, e.offsetY); clickTile(t.x, t.y);
    });
    cv.addEventListener('dblclick', function (e) { var t = D.screenToTile(e.offsetX, e.offsetY), G = D.G, u = V.sel ? G.units[V.sel] : null; if (u && !(u.x === t.x && u.y === t.y)) moveSel(t.x, t.y); });
    cv.addEventListener('pointerleave', function () { V.hover = null; ui.lastHover = -1; hideTip(); });
    cv.addEventListener('pointerdown', function () { hideTip(); ui.lastHover = -1; });
    cv.addEventListener('wheel', function (e) { e.preventDefault(); D.zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.offsetX, e.offsetY); }, { passive: false });
    var mini = $('#mini'), mdown = false;
    function miniGo(e) { var r = mini.getBoundingClientRect(); D.centerOn(Math.floor((e.clientX - r.left) / r.width * W), Math.floor((e.clientY - r.top) / r.height * H)); }
    mini.addEventListener('pointerdown', function (e) { mdown = true; miniGo(e); mini.setPointerCapture(e.pointerId); });
    mini.addEventListener('pointermove', function (e) { if (mdown) miniGo(e); });
    mini.addEventListener('pointerup', function () { mdown = false; });
    window.addEventListener('resize', function () { D.resizeView(); });
    $('#endturn').onclick = endTurn;
    $('#tb-research').onclick = function () { showTech(null, false); };
    $('#tb-sci').oninput = function () { human().sciRate = this.value / 100; D.citiesOf(D.G.human).forEach(function (c) { D.cityCalc(c, false); }); refresh(); };
    $('#topbar').addEventListener('click', function (e) { var a = e.target.getAttribute && e.target.getAttribute('data-act'); if (a) act(a); });
    $('#unitpanel').addEventListener('click', function (e) { var c = e.target.getAttribute && e.target.getAttribute('data-cmd'); if (c) { cmd(c); return; }
      var su = V.sel && D.G ? D.G.units[V.sel] : null; if (su) D.centerOn(su.x, su.y); // clicking the panel finds the unit
    });
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', function () { if (D.G && !D.G.over && D.G.human >= 0) save(); });
  }
  function act(a) {
    if (!D.G || D.G.human < 0) return;
    ({ tech: function () { showTech(null, false); }, diplo: function () { showKings(); }, empire: showEmpire, legacy: showLegacy, chronicle: showChronicle, menu: showMenu, help: showHelp })[a]();
  }
  function clickTile(x, y) {
    var G = D.G;
    if (!G || x < 0 || y < 0 || x >= W || y >= H) return;
    var c = D.cityAt(x, y), us = D.unitsAt(x, y).filter(function (u) { return u.owner === G.human; });
    if (c && c.owner === G.human) { showCity(c, false); return; }
    if (us.length) {
      var cur = V.sel ? G.units[V.sel] : null, idx = us.indexOf(cur);
      var u = us[(idx + 1) % us.length];
      u.sleep = false; if (us.length === 1 || idx >= 0) u.fort = u.fort && !needsOrders(u) ? u.fort : false;
      selectUnit(u, false); return;
    }
    V.sel = 0; V.path = null; refresh();
  }
  var DIRS = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Numpad8: [0, -1], Numpad2: [0, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad7: [-1, -1], Numpad9: [1, -1], Numpad1: [-1, 1], Numpad3: [1, 1],
    Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1] };
  function onKey(e) {
    var G = D.G;
    if (!G || G.human < 0 || !$('#start').classList.contains('hidden')) return;
    if (e.target && e.target.tagName === 'INPUT' && e.target.type !== 'range') { if (e.key === 'Enter') e.target.blur(); return; }
    if (ui.modal) {
      if (e.key === 'Escape' && !ui.modal.locked) { closeModal(); e.preventDefault(); }
      else if ((e.key === 'Enter' || e.key === ' ') && ui.modal.onEnter) { ui.modal.onEnter(); e.preventDefault(); }
      return;
    }
    var u = V.sel ? G.units[V.sel] : null, dir = DIRS[e.code] || DIRS[e.key];
    if (dir) {
      e.preventDefault();
      if (u && u.owner === G.human && !e.shiftKey) moveSel(u.x + dir[0], u.y + dir[1]);
      else D.pan(dir[0] * 160, dir[1] * 160);
      return;
    }
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    switch (k) {
      case 'Enter': e.preventDefault(); if (!e.shiftKey && waiting().length) { var cur = u; if (cur && needsOrders(cur)) cur.skip = G.turn; V.sel = 0; nextUnit(true); if (!V.sel) endTurn(); } else endTurn(); break;
      case ' ': e.preventDefault(); cmd('skip'); break;
      case 'w': cmd('wait'); break;
      case 'f': cmd('fort'); break;
      case 's': cmd('sleep'); break;
      case 'b': cmd('found'); break;
      case 'r': cmd('road'); break;
      case 'i': cmd('irrigate'); break;
      case 'm': cmd('mine'); break;
      case 'a': cmd('auto'); break;
      case 'x': cmd('explore'); break;
      case 'c': cmd('center'); break;
      case 'Delete': cmd('disband'); break;
      case 't': act('tech'); break;
      case 'd': act('diplo'); break;
      case 'e': act('empire'); break;
      case 'l': act('legacy'); break;
      case 'h': act('chronicle'); break;
      case '?': case 'F1': e.preventDefault(); showHelp(); break;
      case 'g': V.showGrid = !V.showGrid; break;
      case 'y': V.showYields = !V.showYields; break;
      case '+': case '=': D.zoomAt(1.15, V.w / 2, V.h / 2); break;
      case '-': D.zoomAt(1 / 1.15, V.w / 2, V.h / 2); break;
      case 'Escape': if (V.sel) { V.sel = 0; V.path = null; refresh(); } else showMenu(); break;
    }
  }

  // ------------------------------------------------------------ start screen & boot
  function startScreen() {
    var s = $('#start'), sel = 'sumer', diff = 'governor', hasSave = false;
    try { hasSave = !!localStorage.getItem(SAVE_KEY); } catch (e) {}
    s.classList.remove('hidden');
    s.innerHTML = '<div class="tagline">The Bronze Age · 3000 – 1177 BCE</div><h1>DAWN OF TIME</h1>' +
      '<div class="lede">Lead one of the first civilizations out of the river mud. Explore an unknown world, find the tin that makes bronze, raise wonders, and outshine every rival king — knowing that in the end the Sea Peoples will come, and every kingdom of this age will fall. What will yours leave behind?</div>' +
      '<div class="civgrid"></div><div class="startpanel"><div class="blurb"></div><div class="opts"></div></div>';
    var grid = $('.civgrid', s), blurb = $('.blurb', s), optBox = $('.opts', s);
    function draw() {
      grid.innerHTML = '';
      D.CIVS.filter(function (c) { return c.playable; }).forEach(function (c) {
        var card = el('div', 'civcard' + (c.key === sel ? ' on' : ''), '<div class="ban" style="background:' + c.color + '"></div><div class="nm">' + esc(c.name) + '</div><div class="ld">' + esc(c.leader) + ' · ' + esc(c.cities[0]) + '</div><div class="tr">' + esc(c.trait) + '</div><div class="td">' + esc(c.traitDesc) + '</div>');
        card.onclick = function () { sel = c.key; draw(); };
        grid.appendChild(card);
      });
      var d = D.CIV_BY_KEY[sel];
      blurb.innerHTML = '<h2>' + esc(d.name) + '</h2><div style="color:#d9b98a;margin-bottom:8px">' + esc(d.leader) + ', ' + esc(d.title) + '</div>' + esc(d.blurb) +
        '<div style="margin-top:10px;color:#b9a57c;font-size:13px">Six more peoples will rise during the game — Akkad, Assyria, Babylon, the Hittites, Mycenae and Mitanni — each in its historical century.</div>';
      optBox.innerHTML = '';
      Object.keys(D.DIFFICULTY).forEach(function (k) {
        var l = el('label', k === diff ? 'on' : '', '<b>' + D.DIFFICULTY[k].name + '</b> — ' + D.DIFFICULTY[k].desc);
        l.onclick = function () { diff = k; draw(); };
        optBox.appendChild(l);
      });
      var go = el('button', 'btn primary', 'Begin as ' + esc(d.name));
      go.onclick = function () { begin(sel, diff); };
      optBox.appendChild(go);
      if (hasSave) { var cont = el('button', 'btn', 'Continue saved game'); cont.onclick = load; optBox.appendChild(cont); }
      var row = el('div', 'startrow'), hall = el('button', 'btn small', 'Hall of Kings' + (fame().length ? ' (' + fame().length + ')' : '')), tp = el('button', 'btn small', (opts().tips ? '✓ ' : '') + 'Advisor tips');
      tp.title = 'Short hints for a new ruler, one at a time, as situations come up.';
      hall.onclick = showFame; tp.onclick = function () { setOpt('tips', !opts().tips); draw(); };
      row.appendChild(hall); row.appendChild(tp); optBox.appendChild(row);
    }
    draw();
    var sky = el('canvas'); sky.id = 'skyline'; s.appendChild(sky);
    function paintSky() { if (sky.isConnected && !s.classList.contains('hidden')) D.drawSkyline(sky); }
    paintSky();
    if (!ui.skyHook) { ui.skyHook = true; window.addEventListener('resize', function () { var c = $('#skyline'); if (c && !$('#start').classList.contains('hidden')) D.drawSkyline(c); }); }
  }
  function enterGame() {
    var G = D.G, h = human();
    $('#start').classList.add('hidden'); $('#hud').classList.remove('hidden');
    ui.endShown = false; ui.famePlace = undefined; ui.tipId = null; V.sel = 0; V.reveal = false; V.z = 1;
    D.resizeView();
    var cap = h.capital ? G.cities[h.capital] : D.citiesOf(h.id)[0], u0 = D.unitsOf(h.id)[0];
    if (cap) D.centerOn(cap.x, cap.y); else if (u0) D.centerOn(u0.x, u0.y);
    refresh();
  }
  function begin(key, diff) {
    var G = D.newGame({ civKey: key, difficulty: diff }), h = human(), d = D.civDef(h);
    G.prompts = G.prompts.filter(function (p) { return p.type !== 'city'; });
    G.stories.unshift({ title: h.name + ', ' + D.yearLabel(G.year), art: 'era', year: G.year,
      text: d.blurb + '\n\nYou are ' + h.leader + ', ' + h.title + '. Your first city, ' + d.cities[0] + ', stands. Beside it wait Settlers to found a second, Workers to tend the fields, a band of Warriors, and a Scout to walk into the dark.\n\n' +
        'Choose what your city builds and what your sages study. Then explore: the map is unknown, other peoples are out there, and the metals you will need are not all close to home.\n\nYou have until ' + D.yearLabel(D.END_YEAR) + '. (Press ? at any time for the controls.)' });
    G.chronicle.push({ y: G.year, title: 'The Founding of ' + d.cities[0], text: d.blurb });
    G.prompts.push({ type: 'tech' });
    var cap = G.cities[h.capital]; if (cap) { cap.prod = null; G.prompts.push({ type: 'city', id: cap.id }); }
    enterGame();
    processQueue();
  }
  function load() {
    try { D.deserialize(localStorage.getItem(SAVE_KEY)); } catch (e) { console.error(e); alertBad(); return; }
    enterGame(); D.startHumanTurn(); refresh(); processQueue();
  }
  function alertBad() { toast('The saved game could not be read.'); try { localStorage.removeItem(SAVE_KEY); } catch (e) {} startScreen(); }

  function loop(now) {
    if (D.G && $('#start').classList.contains('hidden')) {
      D.render();
      if (V.miniDirty || now - ui.miniT > 500) { D.renderMinimap($('#mini')); V.miniDirty = false; ui.miniT = now; }
    }
    requestAnimationFrame(loop);
  }

  window.addEventListener('DOMContentLoaded', function () {
    D.initView($('#map'));
    bindInput();
    startScreen();
    requestAnimationFrame(loop);
  });
})(window.DOT = window.DOT || {});
