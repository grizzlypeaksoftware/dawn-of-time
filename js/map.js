/* Dawn of Time — the world: a stylised historical map of the Bronze Age
   Near East and eastern Mediterranean, rasterised from lon/lat outlines. */
(function (D) {
  'use strict';

  var W = 125, H = 81, LON0 = 16, LAT0 = 44, STEP = 0.32; // 40 x 26 degrees
  D.MAP_W = W; D.MAP_H = H; D.MAP_GEO = { lon0: LON0, lat0: LAT0, step: STEP };

  D.lonToX = function (lon) { return (lon - LON0) / STEP; };
  D.latToY = function (lat) { return (LAT0 - lat) / STEP; };
  D.geoToTile = function (lon, lat) {
    return { x: Math.max(0, Math.min(W - 1, Math.floor(D.lonToX(lon)))), y: Math.max(0, Math.min(H - 1, Math.floor(D.latToY(lat)))) };
  };
  D.idx = function (x, y) { return y * W + x; };
  D.inMap = function (x, y) { return x >= 0 && y >= 0 && x < W && y < H; };

  // ---- seeded RNG (mulberry32)
  D.makeRng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  };

  // ---- outlines (lon, lat)
  var SEAS = [
    // Mediterranean + Aegean + Ionian + southern Adriatic
    [[16, 31.0], [17, 30.8], [18, 30.4], [19, 30.4], [20, 31.0], [20.1, 32.2], [21, 32.9], [22.5, 32.9], [23.2, 32.3], [25, 31.7],
     [27, 31.3], [29, 30.9], [30, 31.4], [31, 31.6], [32.3, 31.3], [34.2, 31.3], [34.6, 31.8], [34.9, 32.6], [35.1, 33.2], [35.5, 34.0],
     [35.8, 34.8], [35.9, 35.6], [36.0, 36.2], [35.7, 36.8], [34.6, 36.8], [33.6, 36.2], [32.5, 36.1], [31.0, 36.8], [30.5, 36.4],
     [29.5, 36.2], [28.3, 36.7], [27.3, 37.0], [27.2, 37.9], [26.3, 38.3], [26.8, 38.8], [26.6, 39.4], [26.0, 39.6], [26.1, 40.2],
     [25.5, 40.8], [24.5, 40.9], [23.8, 40.6], [23.0, 40.6], [22.6, 40.3], [22.9, 39.5], [23.3, 39.0], [24.1, 38.3], [24.0, 37.7],
     [23.4, 37.6], [23.2, 37.3], [23.0, 36.9], [23.2, 36.4], [22.4, 36.4], [21.7, 36.8], [21.2, 37.6], [21.4, 38.2], [21.0, 38.7], [20.7, 39.2],
     [20.1, 39.7], [19.4, 40.4], [19.5, 41.6], [18.5, 42.4], [17.0, 43.0], [16, 43.5], [16, 41.9], [17.0, 41.1], [18.0, 40.6],
     [18.5, 40.1], [18.3, 39.8], [17.2, 40.4], [16.6, 40.0], [16.7, 39.6], [17.1, 39.0], [16.6, 38.4], [16.1, 37.9], [15, 37.9], [15, 31]],
    // Black Sea
    [[28.0, 41.6], [29.0, 41.25], [30, 41.2], [31.5, 41.3], [33, 41.9], [35, 42.0], [36, 41.7], [37, 41.1], [38.5, 40.95], [40, 41.0],
     [41.5, 41.5], [41.7, 42.5], [40.5, 43.1], [39, 44], [38, 44.6], [37.5, 46], [28.6, 46], [28.6, 43.8], [28.0, 43.0]],
    // Red Sea with the gulfs of Suez and Aqaba
    [[32.5, 29.9], [32.6, 29.4], [33.2, 28.4], [33.6, 27.6], [34.0, 26.5], [35.0, 24.5], [35.6, 23.5], [36.6, 22.0], [37.2, 21], [37.3, 19.5],
     [38, 17], [39.4, 17], [39.2, 20.5], [38.9, 22], [38, 24], [37.2, 25], [36.5, 26.2], [35.6, 27.4], [35.1, 28.0], [35.1, 29.5],
     [34.7, 29.4], [34.5, 28.2], [34.2, 27.8], [33.8, 28.2], [33.0, 29.3], [32.75, 29.9]],
    // Persian Gulf (the ancient shoreline reached almost to Ur)
    [[47.6, 30.9], [48.6, 30.4], [49.2, 30.1], [50.2, 29.3], [50.7, 28.8], [51.4, 27.9], [52.5, 27.4], [54, 26.7], [55.5, 26.6], [56.3, 27.0],
     [57, 26.6], [57, 26.0], [56.2, 26.1], [55.9, 25.5], [55.0, 25.0], [54.3, 24.3], [53, 24.1], [52, 24.0], [51.6, 24.5], [51.6, 25.3],
     [51.2, 26.1], [50.8, 25.5], [50.6, 24.8], [50.3, 25.6], [50.0, 26.3], [49.6, 26.9], [48.9, 27.6], [48.4, 28.4], [48.0, 29.3],
     [47.7, 29.9], [47.5, 30.5]],
    // Caspian
    [[47.4, 44.6], [47.5, 43.0], [48.3, 42.0], [49.2, 41.2], [49.9, 40.4], [49.2, 39.4], [48.9, 38.5], [49.5, 37.5], [51, 36.8], [52.5, 36.7],
     [53.9, 36.9], [53.9, 37.6], [53.1, 39.0], [53.2, 40.0], [52.8, 41.0], [52.6, 42.0], [51.3, 43.2], [51.0, 44.6]],
    // Gulf of Oman corner
    [[56.6, 25.6], [57, 25.6], [57, 22], [56.9, 23.5], [56.5, 24.6]]
  ];
  var LAKES = [
    [[42.4, 38.4], [43.5, 38.3], [43.6, 39.0], [42.6, 38.95]],            // Van
    [[45.1, 37.2], [45.9, 37.2], [45.9, 38.2], [45.1, 38.2]]              // Urmia
  ];
  var ISLANDS = [
    [[23.4, 35.15], [23.6, 35.65], [24.2, 35.68], [25.0, 35.6], [25.8, 35.5], [26.4, 35.4], [26.4, 34.95], [25.0, 34.85], [24.0, 34.95]], // Crete
    [[32.2, 34.6], [32.2, 35.25], [33.0, 35.5], [34.0, 35.6], [34.7, 35.8], [34.2, 35.1], [34.0, 34.8], [33.0, 34.5]],              // Cyprus
    [[23.3, 38.2], [23.3, 38.7], [24.3, 38.3], [24.3, 37.9]]                                                                     // Attica / Euboea
  ];
  // small islands as [lon, lat]
  var ISLETS = [[25.4, 36.4], [25.5, 37.1], [24.4, 36.7], [28.0, 36.2], [26.3, 39.2], [26.0, 38.4], [27.0, 36.9], [25.2, 37.5],
                [24.9, 37.8], [20.6, 38.2], [19.9, 39.6], [50.55, 26.05], [25.9, 40.2], [24.6, 40.2], [26.9, 35.9]];

  var RIVERS = [
    { name: 'Nile', pts: [[32.0, 18.0], [31.6, 18.4], [30.9, 18.9], [30.4, 19.6], [30.5, 20.2], [30.4, 21.0], [31.0, 21.5], [31.6, 22.0], [32.6, 23.0], [32.9, 24.1], [32.9, 25.0], [32.7, 25.7], [32.3, 26.0], [31.8, 26.2], [31.2, 27.2], [30.8, 27.6], [30.9, 28.5], [31.2, 29.5], [31.2, 30.1]] },
    { name: 'Nile', pts: [[31.2, 30.1], [30.8, 30.8], [30.4, 31.4]] },
    { name: 'Nile', pts: [[31.2, 30.1], [31.5, 30.8], [31.8, 31.5]] },
    { name: 'Euphrates', pts: [[40.0, 39.6], [38.8, 38.7], [38.3, 37.5], [38.0, 36.8], [38.3, 36.0], [39.0, 35.9], [40.1, 35.3], [40.7, 34.5], [41.3, 34.4], [42.0, 34.0], [43.0, 33.4], [43.8, 33.0], [44.4, 32.5], [45.0, 31.8], [45.6, 31.3], [46.1, 31.0], [46.8, 30.9], [47.6, 30.8]] },
    { name: 'Tigris', pts: [[39.9, 38.3], [40.2, 37.9], [41.4, 37.5], [42.2, 37.3], [42.7, 36.6], [43.2, 36.3], [43.3, 35.5], [43.8, 34.8], [44.2, 34.0], [44.5, 33.3], [45.2, 32.6], [46.3, 31.9], [47.0, 31.3], [47.6, 30.9]] },
    { name: 'Karun', pts: [[49.8, 32.8], [49.0, 32.3], [48.6, 31.6], [48.3, 30.8]] },
    { name: 'Khabur', pts: [[40.0, 37.1], [40.6, 36.6], [40.7, 35.9], [40.4, 35.2]] },
    { name: 'Orontes', pts: [[36.3, 34.3], [36.6, 35.1], [36.4, 35.9], [36.1, 36.2]] },
    { name: 'Jordan', pts: [[35.6, 33.2], [35.55, 32.3], [35.5, 31.5]] },
    { name: 'Halys', pts: [[38.0, 39.8], [36.8, 39.4], [35.2, 39.1], [34.0, 39.5], [33.8, 40.4], [34.7, 41.2], [35.9, 41.7]] },
    { name: 'Maeander', pts: [[29.8, 38.0], [28.6, 37.8], [27.4, 37.6]] },
    { name: 'Diyala', pts: [[46.0, 35.0], [45.2, 34.2], [44.6, 33.4]] }
  ];
  D.RIVERS = RIVERS;

  // mountain ridges: pts + half-width in degrees
  var RIDGES = [
    { w: 0.35, pts: [[29.5, 37.2], [31.5, 37.3], [33, 37.0], [34.5, 37.35], [36, 37.7], [37.5, 38.0], [39, 38.5]] },   // Taurus
    { w: 0.45, pts: [[39, 38.9], [41, 39.2], [43, 39.7], [44.6, 39.8]] },                                             // Armenian highland
    { w: 0.25, pts: [[36.5, 40.7], [38.5, 40.4], [40.5, 40.6], [41.6, 41.0]] },                                       // Pontic
    { w: 0.5,  pts: [[43.8, 37.5], [45.6, 36.0], [46.9, 34.8], [47.9, 33.8], [49.2, 33.0], [50.6, 31.7], [52.0, 30.3], [53.4, 29.1], [55, 28.2], [56, 27.8]] }, // Zagros
    { w: 0.3,  pts: [[48.6, 37.1], [50, 36.4], [52, 35.95], [54, 36.4], [56, 36.9]] },                                // Elburz
    { w: 0.4,  pts: [[39.5, 43.6], [42, 43.0], [44.5, 42.6], [46.5, 41.8], [48.4, 41.1]] },                           // Caucasus
    { w: 0.18, pts: [[35.9, 33.5], [36.15, 34.3], [36.3, 34.8]] },                                                    // Lebanon
    { w: 0.25, pts: [[20.6, 40.9], [21.1, 39.8], [21.7, 38.9]] },                                                     // Pindus
    { w: 0.25, pts: [[22.5, 43.0], [24.5, 42.8], [26.8, 42.7]] },                                                     // Haemus
    { w: 0.2,  pts: [[23.4, 41.7], [25.4, 41.5]] },                                                                   // Rhodope
    { w: 0.22, pts: [[33.3, 27.8], [34.1, 26.3], [35.0, 24.4], [36.0, 22.6]] },                                       // Red Sea hills
    { w: 0.3,  pts: [[35.6, 28.4], [36.8, 26.6], [38.2, 24.6], [39.6, 22.6], [40.4, 20], [41, 18]] },                 // Hejaz
    { w: 0.2,  pts: [[33.8, 28.5], [34.1, 28.9]] },                                                                   // Sinai
    { w: 0.2,  pts: [[55.6, 25.6], [56.1, 24.4], [56.4, 23]] },                                                       // Hajar
    { w: 0.2,  pts: [[18.5, 43.2], [20, 42.2], [20.5, 41.4]] }                                                        // Dinaric
  ];

  // metal found beside each people's first city (see step 7 of the generator)
  var HOME_METAL = {
    egypt: ['copper'], elam: ['tin', 'copper'], minoa: ['copper'], troy: ['tin'], canaan: ['copper'], kerma: ['copper'],
    assyria: ['tin'], hatti: ['copper'], mycenae: ['copper'], mitanni: ['copper']
  };

  // hand-placed resources [res, lon, lat]
  var RES_SITES = [
    ['copper', 33.0, 35.0], ['copper', 33.7, 35.2], ['copper', 35.0, 29.9], ['copper', 33.5, 29.1], ['copper', 39.8, 38.2],
    ['copper', 55.7, 24.6], ['copper', 22.0, 43.4], ['copper', 44.6, 41.0], ['copper', 52.2, 31.2], ['copper', 31.0, 38.9], ['copper', 46.6, 33.6],
    ['tin', 34.8, 37.6], ['tin', 55.4, 33.4], ['tin', 43.2, 42.3], ['tin', 16.9, 40.9], ['tin', 34.4, 25.6], ['tin', 51.6, 34.4], ['tin', 21.6, 41.6],
    ['horses', 36.0, 39.2], ['horses', 32.4, 39.4], ['horses', 48.0, 36.2], ['horses', 50.2, 35.2], ['horses', 46.0, 43.4],
    ['horses', 41.2, 37.2], ['horses', 24.6, 42.0], ['horses', 37.4, 36.4], ['horses', 22.4, 39.6], ['horses', 45.4, 36.6],
    ['gold', 33.4, 21.0], ['gold', 31.6, 19.6], ['gold', 34.0, 22.6], ['gold', 33.6, 25.8], ['gold', 28.2, 38.5], ['gold', 24.4, 41.2], ['gold', 42.4, 41.4],
    ['cedar', 36.0, 34.2], ['cedar', 36.2, 34.7], ['cedar', 35.0, 37.0],
    ['lapis', 55.6, 35.6], ['lapis', 54.6, 34.6],
    ['incense', 37.6, 25.4], ['incense', 42.2, 24.2], ['incense', 46.2, 22.2],
    ['purple', 35.0, 33.3],
    ['wine', 22.4, 38.0], ['wine', 25.0, 35.2], ['wine', 35.1, 32.6], ['wine', 27.6, 38.4], ['wine', 46.8, 35.4], ['wine', 30.2, 30.6],
    ['olive', 24.4, 35.4], ['olive', 22.0, 37.2], ['olive', 23.7, 38.0], ['olive', 35.3, 31.9], ['olive', 33.3, 35.2], ['olive', 26.6, 39.8],
    ['ivory', 31.2, 18.8], ['ivory', 36.6, 35.6],
    ['dates', 46.0, 31.5], ['dates', 45.0, 32.2], ['dates', 50.55, 26.05], ['dates', 25.6, 29.2], ['dates', 30.6, 25.4], ['dates', 29.0, 25.6],
    ['dates', 47.8, 31.6], ['dates', 39.6, 24.4],
    ['wheat', 31.2, 29.0], ['wheat', 32.8, 25.8], ['wheat', 45.6, 31.8], ['wheat', 44.4, 33.0], ['wheat', 30.6, 19.8], ['wheat', 48.6, 31.9],
    ['fish', 25.4, 35.0], ['fish', 26.0, 39.8], ['fish', 35.3, 34.2], ['fish', 47.8, 30.4], ['fish', 22.9, 37.3], ['fish', 31.0, 31.8]
  ];
  // desert oases become flood plain
  var OASES = [[25.6, 29.2], [30.6, 25.4], [29.0, 25.6], [30.7, 29.3], [38.3, 34.5], [39.6, 24.4], [46.7, 24.7]];

  function inPoly(pts, x, y) {
    var c = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
    }
    return c;
  }
  function distSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    var t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    var qx = ax + t * dx - px, qy = ay + t * dy - py;
    return Math.sqrt(qx * qx + qy * qy);
  }
  function distLine(pts, x, y) {
    var m = 1e9;
    for (var i = 0; i < pts.length - 1; i++) m = Math.min(m, distSeg(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]));
    return m;
  }

  // 0 = lush, 1 = barren
  function aridity(lon, lat) {
    if (lon < 34.4 && lat < 31.0) {                         // North Africa
      return 1;
    }
    if (lon < 30 && lat >= 31.0 && lat < 34) return (lon > 20.3 && lon < 23.4 && lat > 32.0) ? 0.3 : 0.7; // Libyan coast, Cyrenaica
    if (lon < 35.6 && lat < 31.2) return lat < 30.6 ? 1 : 0.8;   // Sinai, Negev
    if (lon >= 34 && lon < 36.4 && lat < 37 && lat >= 29.6) return lat < 31.6 ? 0.55 : 0.25; // Levant coast
    if (lat < 30) return 1;                                  // Arabia
    if (lon > 50.6 && lat < 36.2 && lat > 27) return 0.85;   // Iranian plateau
    if (lon > 53 && lat >= 37) return 0.9;                   // Karakum
    if (lon >= 36.4 && lon < 47.6 && lat < 34.3) return 0.95; // Syrian & Arabian desert
    if (lon >= 36.4 && lon < 44 && lat < 35.8) return 0.62;  // steppe of the Jazira
    if (lon >= 47.4 && lon < 50.6 && lat < 33.2) return 0.5; // Khuzestan
    if (lat > 42.6 && lon > 44) return 0.55;                 // Caspian steppe
    if (lon > 47.5 && lat > 36.4 && lat < 38.5) return 0.05; // Hyrcanian coast
    if (lon >= 26 && lon < 44 && lat >= 36.3 && lat < 42.2) {            // Anatolia
      if (lat > 40.7) return 0.05;
      if (lon > 31 && lon < 37.5 && lat > 37.6 && lat < 40.2) return 0.42;
      return 0.3;
    }
    if (lon < 29 && lat > 41) return 0.1;                    // Thrace and the Balkans
    if (lon < 27) return 0.25;                               // Greece
    if (lat > 40.4) return 0.2;                              // Caucasus lands
    return 0.4;
  }

  // Builds { W, H, t:[], river:[], res:[], imp:[], road:[] } — tile arrays indexed y*W+x.
  D.generateMap = function (seed) {
    var rng = D.makeRng(seed || 1177);
    var n = W * H, i, x, y;
    var t = new Array(n), river = new Array(n).fill(0), res = new Array(n).fill(null);

    // smooth value noise
    function noiseGrid(cell) {
      var gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2, g = [];
      for (var k = 0; k < gw * gh; k++) g.push(rng());
      return function (px, py) {
        var fx = px / cell, fy = py / cell, x0 = Math.floor(fx), y0 = Math.floor(fy);
        var tx = fx - x0, ty = fy - y0;
        tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
        var xa = x0 % gw, xb = (x0 + 1) % gw, ya = y0 % gh, yb = (y0 + 1) % gh;
        var a = g[ya * gw + xa], b = g[ya * gw + xb], c = g[yb * gw + xa], d = g[yb * gw + xb];
        return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      };
    }
    var n1 = noiseGrid(3), n2 = noiseGrid(2), n3 = noiseGrid(5);

    // 1. land / water
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var lon = LON0 + (x + 0.5) * STEP, lat = LAT0 - (y + 0.5) * STEP, land = true, lake = false, k;
      for (k = 0; k < SEAS.length; k++) if (inPoly(SEAS[k], lon, lat)) { land = false; break; }
      if (!land) for (k = 0; k < ISLANDS.length; k++) if (inPoly(ISLANDS[k], lon, lat)) { land = true; break; }
      if (land) for (k = 0; k < LAKES.length; k++) if (inPoly(LAKES[k], lon, lat)) { land = false; lake = true; break; }
      t[D.idx(x, y)] = land ? 'land' : (lake ? 'lake' : 'sea');
    }
    ISLETS.forEach(function (p) { var q = D.geoToTile(p[0], p[1]); if (t[D.idx(q.x, q.y)] === 'sea') t[D.idx(q.x, q.y)] = 'land'; });

    // 2. rivers
    RIVERS.forEach(function (r) {
      for (var s = 0; s < r.pts.length - 1; s++) {
        var a = r.pts[s], b = r.pts[s + 1], steps = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 0.08);
        for (var q = 0; q <= steps; q++) {
          var p = D.geoToTile(a[0] + (b[0] - a[0]) * q / steps, a[1] + (b[1] - a[1]) * q / steps);
          if (t[D.idx(p.x, p.y)] === 'land') river[D.idx(p.x, p.y)] = 1;
        }
      }
    });

    // 3. terrain
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = D.idx(x, y);
      if (t[i] !== 'land') continue;
      lon = LON0 + (x + 0.5) * STEP; lat = LAT0 - (y + 0.5) * STEP;
      var a1 = n1(x, y), a2 = n2(x + 40, y + 17), a3 = n3(x + 9, y + 71);
      var ar = aridity(lon, lat) + (a3 - 0.5) * 0.25, ter;
      if (ar > 0.78) ter = 'desert';
      else if (ar > 0.56) ter = a1 > 0.55 ? 'desert' : 'plains';
      else if (ar > 0.36) ter = a1 > 0.62 ? 'grass' : 'plains';
      else if (ar > 0.16) ter = a2 > 0.6 ? 'forest' : (a1 > 0.45 ? 'grass' : 'plains');
      else ter = a2 > 0.4 ? 'forest' : 'grass';

      // rough country: hills scattered through uplands
      var upland = (lon < 27 && lat > 36) || (lon >= 26 && lon < 45 && lat > 36.4) || (lon > 44 && lat > 31 && lon > 47.8) ||
        (lon > 34.9 && lon < 36.6 && lat > 31 && lat < 37) || (lat < 36 && lat > 34.8 && lon < 27) || (lon > 32 && lon < 35 && lat > 34.5 && lat < 36);
      if (upland && a2 > 0.66 && ter !== 'desert') ter = 'hills';
      if (!upland && a2 > 0.86) ter = 'hills';

      var best = 9, bw = 1;
      for (var r2 = 0; r2 < RIDGES.length; r2++) {
        var dd = distLine(RIDGES[r2].pts, lon, lat) / RIDGES[r2].w;
        if (dd < best) { best = dd; bw = RIDGES[r2].w; }
      }
      if (best < 1.0 + (a1 - 0.5) * 0.5) ter = 'mount';
      else if (best < 2.0 + (a2 - 0.5) * 0.8) ter = (ter === 'forest' && a1 > 0.5) ? 'forest' : 'hills';

      if (river[i]) {
        if (ter === 'mount') ter = 'hills';
        else if (ter === 'desert' || ter === 'plains' || ter === 'grass') ter = (ar > 0.45 || a1 > 0.5) ? 'flood' : 'grass';
      }
      // Nile delta
      if (lat > 30.1 && lat < 31.7 && lon > 29.9 && lon < 32.4 && Math.abs(lon - 31.15) < (lat - 30.0) * 0.95) ter = (lat > 31.15 && a1 > 0.5) ? 'marsh' : 'flood';
      // the land between the rivers
      if (lat < 33.6 && lat > 30.4 && lon > 43.6 && lon < 47.9) {
        var dE = distLine(RIVERS[3].pts, lon, lat), dT = distLine(RIVERS[4].pts, lon, lat);
        if (dE < 0.45 || dT < 0.45 || (dE + dT < 1.9)) ter = (lon > 46.4 && lat < 31.3 && a1 > 0.35) ? 'marsh' : ((dE < 0.3 || dT < 0.3 || a1 > 0.4) ? 'flood' : 'plains');
      }
      t[i] = ter;
    }
    OASES.forEach(function (p) { var q = D.geoToTile(p[0], p[1]), j = D.idx(q.x, q.y); if (t[j] === 'desert' || t[j] === 'plains') t[j] = 'flood'; });

    // 4. coast vs open sea
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = D.idx(x, y);
      if (t[i] !== 'sea') continue;
      var near = false;
      for (var dy = -1; dy <= 1 && !near; dy++) for (var dx = -1; dx <= 1; dx++) {
        var xx = x + dx, yy = y + dy;
        if (D.inMap(xx, yy)) { var tt = t[D.idx(xx, yy)]; if (tt !== 'sea' && tt !== 'coast' && tt !== 'lake') { near = true; break; } }
      }
      if (near) t[i] = 'coast';
    }
    // narrow gulfs are all coastal water
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = D.idx(x, y); lon = LON0 + (x + 0.5) * STEP; lat = LAT0 - (y + 0.5) * STEP;
      if (t[i] === 'sea' && ((lon > 47 && lat < 31 && lat > 23) || (lon > 32 && lon < 40 && lat < 30))) t[i] = 'coast';
    }

    // 5. resources
    function nearestLand(lon, lat, wantWater) {
      var p = D.geoToTile(lon, lat), bestI = -1, bd = 99;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var xx = p.x + dx, yy = p.y + dy; if (!D.inMap(xx, yy)) continue;
        var j = D.idx(xx, yy), isW = !!D.TERRAIN[t[j]].water;
        if (isW !== !!wantWater || res[j]) continue;
        if (wantWater && t[j] !== 'coast') continue;
        var d = dx * dx + dy * dy; if (d < bd) { bd = d; bestI = j; }
      }
      return bestI;
    }
    RES_SITES.forEach(function (s) {
      var j = nearestLand(s[1], s[2], s[0] === 'fish');
      if (j < 0) return;
      res[j] = s[0];
      if (s[0] === 'wheat' && t[j] !== 'flood' && t[j] !== 'grass') t[j] = 'grass';
      if (s[0] === 'horses' && (t[j] === 'mount' || t[j] === 'forest' || t[j] === 'desert')) t[j] = 'plains';
      if (s[0] === 'cedar') t[j] = 'forest';
      if ((s[0] === 'copper' || s[0] === 'tin' || s[0] === 'gold') && t[j] !== 'mount') t[j] = 'hills';
      if ((s[0] === 'wine' || s[0] === 'olive') && (t[j] === 'mount' || t[j] === 'desert')) t[j] = 'hills';
      if (s[0] === 'dates') t[j] = 'flood';
    });
    for (i = 0; i < n; i++) {
      if (res[i]) continue;
      var r = rng();
      if (t[i] === 'flood' && r < 0.10) res[i] = 'wheat';
      else if (t[i] === 'grass' && r < 0.05) res[i] = r < 0.025 ? 'wheat' : 'cattle';
      else if (t[i] === 'plains' && r < 0.04) res[i] = 'cattle';
      else if (t[i] === 'coast' && r < 0.07) res[i] = 'fish';
    }

    // 6. home tiles of every civilization must be decent land
    D.CIVS.forEach(function (c) {
      var p = D.geoToTile(c.capital[0], c.capital[1]), j = D.idx(p.x, p.y);
      if (D.TERRAIN[t[j]].water || t[j] === 'mount' || t[j] === 'marsh' || t[j] === 'desert' || t[j] === 'hills') t[j] = river[j] ? 'flood' : 'plains';
      // make sure a capital is never a one-tile rock
      var landN = 0, cand = [];
      for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; var xx = p.x + dx, yy = p.y + dy; if (!D.inMap(xx, yy)) continue;
        if (!D.TERRAIN[t[D.idx(xx, yy)]].water) landN++; else if (dx === 0 || dy === 0) cand.push(D.idx(xx, yy));
      }
      while (landN < 3 && cand.length) { var cj = cand.pop(); t[cj] = 'grass'; res[cj] = null; landN++; }
    });

    // 7. home metals: the ore each people was known for lies within reach of its first city.
    //    The river-plain kingdoms (Sumer, Akkad, Babylon) get none and must trade for it.
    D.CIVS.forEach(function (c) {
      var want = HOME_METAL[c.key]; if (!want) return;
      var p = D.geoToTile(c.capital[0], c.capital[1]);
      want.forEach(function (metal) {
        var best = -1, bs = -1e9;
        for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
          var ring = Math.max(Math.abs(dx), Math.abs(dy)); if (!ring) continue;
          var xx = p.x + dx, yy = p.y + dy; if (!D.inMap(xx, yy)) continue;
          var j = D.idx(xx, yy), tj = t[j];
          if (D.TERRAIN[tj].water) continue;
          if (res[j] === metal) { best = -2; bs = 1e9; continue; }            // already there
          if (res[j] === 'copper' || res[j] === 'tin' || res[j] === 'horses') continue;
          var sc = (tj === 'hills' ? 6 : tj === 'mount' ? 5 : tj === 'desert' ? 4 : tj === 'plains' || tj === 'forest' ? 3 : tj === 'grass' ? 2 : 0) +
            (ring === 2 ? 1.5 : 0) - (res[j] ? 2 : 0) - (river[j] ? 1 : 0) + ((xx * 7 + yy * 13) % 5) * 0.1;
          if (sc > bs) { bs = sc; best = j; }
        }
        if (best >= 0) { res[best] = metal; if (t[best] !== 'mount') t[best] = 'hills'; }
      });
    });

    return { W: W, H: H, t: t, river: river, res: res, irr: new Array(n).fill(0), mine: new Array(n).fill(0), road: new Array(n).fill(0) };
  };

  D.NEIGH = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  D.dist = function (x1, y1, x2, y2) { return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); };
})(typeof window !== 'undefined' ? (window.DOT = window.DOT || {}) : (globalThis.DOT = globalThis.DOT || {}));
