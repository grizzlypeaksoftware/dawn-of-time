/* Dawn of Time — canvas renderer: terrain, rivers, borders, cities, units, fog. */
(function (D) {
  'use strict';
  var TS = 48, SP = 64, W = D.MAP_W, H = D.MAP_H;
  var V = D.view = { x: 0, y: 0, z: 1, w: 0, h: 0, canvas: null, ctx: null, sel: 0, hover: null, path: null, showGrid: false, showYields: false,
    reveal: false, anims: {}, dpr: 1, miniDirty: true };
  D.TS = TS;
  var spr = D.spr = {}, fxSeen = new WeakMap();

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function hash(x, y) { var h = (x * 73856093) ^ (y * 19349663); h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; }

  // ------------------------------------------------------------ sprite generation
  function ground(base, spots, seed, extra) {
    var c = mk(SP, SP), g = c.getContext('2d'), r = D.makeRng(seed);
    g.fillStyle = base; g.fillRect(0, 0, SP, SP);
    for (var i = 0; i < 80; i++) {
      g.fillStyle = spots[Math.floor(r() * spots.length)];
      g.globalAlpha = 0.10 + r() * 0.16;
      var x = r() * SP, y = r() * SP, s = 2 + r() * 8;
      g.beginPath(); g.ellipse(x, y, s, s * 0.55, r() * 3, 0, 6.3); g.fill();
    }
    g.globalAlpha = 1;
    if (extra) extra(g, r);
    return c;
  }
  function waves(col) {
    return function (g, r) {
      g.strokeStyle = col; g.lineWidth = 1.2; g.globalAlpha = 0.35;
      for (var i = 0; i < 5; i++) {
        var x = 4 + r() * 44, y = 6 + r() * 52;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 4, y - 3, x + 8, y); g.quadraticCurveTo(x + 12, y + 3, x + 16, y); g.stroke();
      }
      g.globalAlpha = 1;
    };
  }
  function featureCanvas(draw, seed) {
    var c = mk(SP * 2, SP * 3), g = c.getContext('2d');
    g.scale(2, 2); g.translate(0, SP * 0.5);
    draw(g, D.makeRng(seed));
    return c;
  }
  // One landform drawn on its own layer and faded out toward its foot, so it grows out of the ground instead of sitting on it.
  function faded(g, yTop, yBot, fn) {
    var c = mk(SP * 2, SP * 3), q = c.getContext('2d');
    q.scale(2, 2); q.translate(0, SP * 0.5);
    fn(q);
    q.globalCompositeOperation = 'destination-in';
    var gr = q.createLinearGradient(0, yTop, 0, yBot); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    q.fillStyle = gr; q.fillRect(-SP, -SP, SP * 3, SP * 3);
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore();
  }
  function jagLine(r, x0, y0, x1, y1, n, amp) {
    var pts = [[x0, y0]], dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L;
    for (var i = 1; i < n; i++) { var t = i / n, o = (r() - 0.5) * 2 * amp; pts.push([x0 + dx * t + nx * o, y0 + dy * t + ny * o]); }
    pts.push([x1, y1]);
    return pts;
  }
  function poly(g, pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); g.closePath(); }
  function hillForm(g, r, x, y, rw, rh) {
    var n = 12, pts = [], pk = 0.3 + r() * 0.3, ph = r() * 6, i, t, u, h, top = 0;
    for (i = 0; i <= n; i++) { // a lopsided hump with flared feet and a lumpy crest
      t = i / n; u = t < pk ? t / pk * 0.5 : 0.5 + (t - pk) / (1 - pk) * 0.5;
      h = Math.pow(Math.sin(Math.PI * u), 1.3) * (1 + 0.17 * Math.sin(t * 9 + ph)) + (i > 0 && i < n ? (r() - 0.5) * 0.07 : 0);
      pts.push([x - rw + 2 * rw * t, y - rh * h]);
      if (pts[i][1] < pts[top][1]) top = i;
    }
    function crest(q) { q.moveTo(pts[0][0], pts[0][1]); for (var j = 1; j < n; j++) q.quadraticCurveTo(pts[j][0], pts[j][1], (pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2); q.lineTo(pts[n][0], pts[n][1]); }
    var sx = pts[top][0], sy = pts[top][1];
    g.fillStyle = 'rgba(30,22,8,.16)'; g.beginPath(); g.ellipse(x + rw * 0.4, y - rh * 0.08, rw * 0.95, rh * 0.3, 0, 0, 6.3); g.fill(); // cast shadow
    faded(g, y - rh * 0.5, y + rh * 0.22, function (q) {
      var gr = q.createLinearGradient(x - rw, 0, x + rw, 0);
      gr.addColorStop(0, 'rgba(255,244,200,.5)'); gr.addColorStop(Math.max(0.05, pk - 0.08), 'rgba(236,220,165,.42)'); gr.addColorStop(Math.min(0.95, pk + 0.12), 'rgba(120,100,55,.38)'); gr.addColorStop(1, 'rgba(48,36,16,.56)');
      q.fillStyle = gr; q.beginPath(); crest(q); q.quadraticCurveTo(x, y + rh * 0.3, pts[0][0], pts[0][1]); q.fill();
      q.save(); q.clip();
      q.fillStyle = 'rgba(40,30,12,.26)'; q.beginPath(); q.moveTo(sx, sy - 1); // the shaded flank, split off by a ridge running down from the top
      q.bezierCurveTo(sx + rw * 0.18, sy + rh * 0.3, sx - rw * 0.05, y - rh * 0.3, sx + rw * 0.22, y + rh * 0.3); q.lineTo(x + rw + 2, y + rh * 0.3); q.lineTo(x + rw + 2, sy - 2); q.closePath(); q.fill();
      q.fillStyle = 'rgba(255,250,220,.22)'; q.beginPath(); q.ellipse(sx - rw * 0.3, sy + rh * 0.42, rw * 0.3, rh * 0.2, -0.5, 0, 6.3); q.fill();
      q.lineWidth = 0.6; q.lineCap = 'round';
      for (i = 0; i < 6; i++) { // slope strokes: dark on the shaded flank, pale on the lit one
        var lit = i > 3, hx = lit ? sx - rw * (0.15 + r() * 0.5) : sx + rw * (0.2 + r() * 0.55), hy = y - rh * (0.25 + r() * 0.4), hl = rh * (0.16 + r() * 0.14);
        q.strokeStyle = lit ? 'rgba(255,248,215,.3)' : 'rgba(46,34,14,.34)';
        q.beginPath(); q.moveTo(hx, hy); q.quadraticCurveTo(hx + (lit ? -hl * 0.5 : hl * 0.5), hy + hl * 0.5, hx + (lit ? -hl * 0.8 : hl * 0.8), hy + hl); q.stroke();
      }
      for (i = 0; i < 5; i++) { q.fillStyle = r() < 0.5 ? 'rgba(62,84,38,.5)' : 'rgba(84,70,40,.4)'; q.beginPath(); q.arc(x + (r() - 0.5) * rw * 1.5, y - rh * (0.1 + r() * 0.35), 0.6 + r() * 0.6, 0, 6.3); q.fill(); } // scrub and stones
      q.restore();
      q.strokeStyle = 'rgba(58,45,20,.34)'; q.lineWidth = 0.7; q.beginPath(); crest(q); q.stroke();
    });
  }
  function drawHills(g, r) { // translucent light and shade only, so the ground colour shows through
    var forms = [[30, 25, 15, 10], [52, 29, 10, 7], [10, 32, 9, 6], [14, 44, 17, 11], [46, 47, 18, 12], [29, 57, 14, 8]];
    forms.forEach(function (b) { b[0] += (r() - 0.5) * 9; b[1] += (r() - 0.5) * 5; b[2] *= 0.8 + r() * 0.45; b[3] *= 0.8 + r() * 0.5; });
    forms.sort(function (a, b) { return a[1] - b[1]; });
    forms.forEach(function (b) { hillForm(g, r, b[0], b[1], b[2], b[3]); });
  }
  function peakForm(g, r, x, base, hw, ht) {
    var tx = x + (r() - 0.5) * hw * 0.25, ty = base - ht, k;
    var L = jagLine(r, x - hw, base, tx, ty, 6, ht * 0.045), Rr = jagLine(r, tx, ty, x + hw, base, 6, ht * 0.045);
    var foot = x + hw * (0.05 + r() * 0.28), ridge = jagLine(r, tx, ty, foot, base, 6, hw * 0.1);
    var lit = L.concat(ridge.slice(1)), dark = ridge.concat(Rr.slice(1).reverse()), all = L.concat(Rr.slice(1));
    g.fillStyle = 'rgba(25,20,12,.22)'; g.beginPath(); g.ellipse(x + hw * 0.35, base - 1, hw * 1.1, ht * 0.09 + 2, 0, 0, 6.3); g.fill();
    faded(g, base - ht * 0.2, base + 1.5, function (q) {
      var gl = q.createLinearGradient(x - hw, ty, x, base); gl.addColorStop(0, '#ddd2b8'); gl.addColorStop(0.55, '#b3a588'); gl.addColorStop(1, '#8d8068');
      q.fillStyle = gl; poly(q, lit); q.fill();
      var gd = q.createLinearGradient(x, ty, x + hw, base); gd.addColorStop(0, '#6c6252'); gd.addColorStop(1, '#40392e');
      q.fillStyle = gd; poly(q, dark); q.fill();
      // secondary faces: a spur on the lit side, a paler buttress in the shade
      q.fillStyle = 'rgba(70,56,36,.2)'; q.save(); poly(q, lit); q.clip(); poly(q, [ridge[2], [foot, base], [x - hw * (0.2 + r() * 0.25), base]]); q.fill(); q.restore();
      q.save(); poly(q, dark); q.clip(); q.fillStyle = 'rgba(255,236,200,.1)'; poly(q, [Rr[2], [x + hw * (0.45 + r() * 0.2), base], [x + hw + 2, base]]); q.fill();
      q.fillStyle = 'rgba(20,16,10,.2)'; poly(q, [ridge[1], ridge[3], [ridge[3][0] + hw * 0.16, ridge[3][1] - ht * 0.02], [ridge[1][0] + hw * 0.07, ridge[1][1]]]); q.fill(); q.restore();
      q.lineCap = 'round'; q.lineWidth = 0.6; // gullies and rock bands
      q.save(); poly(q, lit); q.clip(); q.strokeStyle = 'rgba(64,52,34,.34)';
      for (k = 1; k < 5; k++) { var a = L[k], gl2 = ht * (0.18 + r() * 0.2); q.beginPath(); q.moveTo(a[0] + hw * 0.07, a[1] + ht * 0.04); q.lineTo(a[0] + hw * 0.07 - gl2 * 0.22, a[1] + ht * 0.04 + gl2); q.stroke(); }
      q.strokeStyle = 'rgba(255,248,225,.3)';
      for (k = 2; k < 5; k++) { var b = ridge[k]; q.beginPath(); q.moveTo(b[0] - hw * 0.05, b[1]); q.lineTo(b[0] - hw * (0.2 + r() * 0.12), b[1] + ht * (0.08 + r() * 0.06)); q.stroke(); }
      q.restore();
      q.save(); poly(q, dark); q.clip(); q.strokeStyle = 'rgba(18,14,9,.32)';
      for (k = 1; k < 5; k++) { var c = Rr[k], gl3 = ht * (0.16 + r() * 0.2); q.beginPath(); q.moveTo(c[0] - hw * 0.08, c[1] + ht * 0.05); q.lineTo(c[0] - hw * 0.08 + gl3 * 0.2, c[1] + ht * 0.05 + gl3); q.stroke(); }
      q.restore();
      if (ht > 27) { // snow: ragged lower edge, tongues running down the gullies
        var sl = ty + ht * (0.3 + r() * 0.12), sn = [[x - hw - 2, ty - 4], [x + hw + 2, ty - 4]], m = 9;
        for (k = m; k >= 0; k--) sn.push([x - hw + 2 * hw * k / m, sl + ((k & 1) ? ht * (0.07 + r() * 0.1) : -ht * r() * 0.05)]);
        q.save(); poly(q, lit); q.clip(); q.fillStyle = '#f8f6f0'; poly(q, sn); q.fill(); q.restore();
        q.save(); poly(q, dark); q.clip(); q.fillStyle = '#a9b7c8'; poly(q, sn); q.fill(); q.restore();
      }
      q.strokeStyle = 'rgba(38,30,20,.5)'; q.lineWidth = 0.7; q.lineJoin = 'round'; q.beginPath(); q.moveTo(all[0][0], all[0][1]); for (k = 1; k < all.length; k++) q.lineTo(all[k][0], all[k][1]); q.stroke();
      q.strokeStyle = 'rgba(30,24,16,.3)'; q.lineWidth = 0.5; q.beginPath(); q.moveTo(ridge[0][0], ridge[0][1]); for (k = 1; k < ridge.length; k++) q.lineTo(ridge[k][0], ridge[k][1]); q.stroke();
    });
    for (k = 0; k < 6; k++) { g.fillStyle = r() < 0.5 ? 'rgba(70,62,50,.5)' : 'rgba(170,160,138,.5)'; g.beginPath(); g.ellipse(x + (r() - 0.5) * hw * 2, base + (r() - 0.6) * 3, 0.7 + r() * 0.9, 0.5 + r() * 0.5, 0, 0, 6.3); g.fill(); } // scree
  }
  function drawMount(g, r) {
    var peaks = [[19, 44, 19, 36 + r() * 12], [46, 48, 18, 28 + r() * 12], [32, 58, 15, 19 + r() * 7], [7, 55, 9, 11 + r() * 5], [57, 59, 9, 10 + r() * 5]];
    if (r() < 0.5) { peaks[0][0] = 44; peaks[1][0] = 18; }
    peaks.forEach(function (p) { p[0] += (r() - 0.5) * 6; p[1] += (r() - 0.5) * 3; });
    peaks.sort(function (a, b) { return a[1] - b[1]; });
    peaks.forEach(function (p) { peakForm(g, r, p[0], p[1], p[2], p[3]); });
  }
  function drawForest(g, r) {
    var trees = [], i;
    for (i = 0; i < 15; i++) trees.push([3 + r() * 58, 12 + r() * 48, 5 + r() * 3.2, r() < 0.4, r()]);
    trees.sort(function (a, b) { return a[1] - b[1]; });
    trees.forEach(function (t) {
      var x = t[0], y = t[1], s = t[2], dk = t[4] * 18 | 0;
      g.fillStyle = 'rgba(15,30,12,.33)'; g.beginPath(); g.ellipse(x + 2.5, y + 1.5, s * 1.05, s * 0.4, 0, 0, 6.3); g.fill();
      g.fillStyle = '#4e3820'; g.fillRect(x - 0.9, y - 4, 1.8, 5);
      if (t[3]) { // cypress / cedar
        g.fillStyle = 'rgb(' + (30 + dk) + ',' + (88 + dk) + ',' + (44 + dk) + ')'; g.beginPath(); g.moveTo(x, y - s * 2.7); g.quadraticCurveTo(x + s * 0.95, y - s, x + s * 0.7, y - 3); g.lineTo(x - s * 0.7, y - 3); g.quadraticCurveTo(x - s * 0.95, y - s, x, y - s * 2.7); g.fill();
        g.fillStyle = 'rgba(150,205,120,.35)'; g.beginPath(); g.moveTo(x, y - s * 2.7); g.quadraticCurveTo(x - s * 0.95, y - s, x - s * 0.7, y - 3); g.lineTo(x - s * 0.15, y - 3); g.closePath(); g.fill();
      } else {
        g.fillStyle = 'rgb(' + (36 + dk) + ',' + (98 + dk) + ',' + (46 + dk) + ')'; g.beginPath(); g.arc(x, y - s - 2, s, 0, 6.3); g.arc(x + s * 0.55, y - s * 0.8 - 2, s * 0.6, 0, 6.3); g.fill();
        g.fillStyle = 'rgba(160,215,120,.4)'; g.beginPath(); g.arc(x - s * 0.3, y - s - 4, s * 0.55, 0, 6.3); g.fill();
        g.fillStyle = 'rgba(10,35,15,.25)'; g.beginPath(); g.arc(x + s * 0.35, y - s - 0.5, s * 0.5, 0, 6.3); g.fill();
      }
    });
  }
  function drawPalms(g, r) {
    for (var i = 0; i < 3; i++) {
      var x = 10 + r() * 44, y = 22 + r() * 34;
      g.strokeStyle = '#6b4a25'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 2, y - 6, x + 1, y - 12); g.stroke();
      g.strokeStyle = '#2e7a35'; g.lineWidth = 1.5;
      for (var a = 0; a < 6; a++) { var an = a / 6 * 6.28; g.beginPath(); g.moveTo(x + 1, y - 12); g.quadraticCurveTo(x + 1 + Math.cos(an) * 5, y - 15 + Math.sin(an) * 2, x + 1 + Math.cos(an) * 8, y - 10 + Math.sin(an) * 3); g.stroke(); }
    }
  }

  function buildSprites() {
    var v, i;
    function set(name, fn) { spr[name] = []; for (v = 0; v < 4; v++) spr[name].push(fn(v)); }
    set('sea', function (v) { return ground('#1c4870', ['#24588a', '#163b5e', '#1f5280'], 11 + v, waves('#5d93c2')); });
    set('coast', function (v) { return ground('#3a86a5', ['#4b9bb8', '#317895', '#5aaac2'], 21 + v, waves('#bfe3ee')); });
    spr.lake = spr.coast;
    set('grass', function (v) { return ground('#7da453', ['#8db661', '#6c9147', '#94b060'], 31 + v); });
    set('plains', function (v) { return ground('#b3a55c', ['#c2b46a', '#a2944f', '#9aa055'], 41 + v, function (g, r) {
      g.strokeStyle = '#8c8040'; g.globalAlpha = 0.4; g.lineWidth = 1;
      for (i = 0; i < 14; i++) { var x = r() * 60, y = 4 + r() * 58; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1, y - 4); g.moveTo(x + 2, y); g.lineTo(x + 4, y - 3); g.stroke(); }
      g.globalAlpha = 1;
    }); });
    set('flood', function (v) { return ground('#62a04a', ['#74b356', '#4f8a3c', '#8bbf5a'], 51 + v, function (g, r) {
      g.strokeStyle = '#3f7a34'; g.globalAlpha = 0.35; g.lineWidth = 1;
      for (i = 0; i < 6; i++) { var y = 6 + i * 10 + r() * 3; g.beginPath(); g.moveTo(3, y); g.lineTo(61, y + (r() - 0.5) * 3); g.stroke(); }
      g.globalAlpha = 1;
    }); });
    set('desert', function (v) { return ground('#dcc48b', ['#e6d19c', '#cfb478', '#e9d8a8'], 61 + v, function (g, r) {
      g.strokeStyle = '#b99d62'; g.globalAlpha = 0.45; g.lineWidth = 1.2;
      for (i = 0; i < 4; i++) { var x = r() * 40, y = 8 + r() * 48; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 10, y - 6, x + 22, y); g.stroke(); }
      g.globalAlpha = 1;
    }); });
    set('hills', function (v) { return ground('#a79c63', ['#b6ab70', '#968b54', '#8f9a58'], 71 + v); });
    set('mount', function (v) { return ground('#8f8877', ['#9d9685', '#7d7767', '#a39c84'], 81 + v); });
    set('forest', function (v) { return ground('#6f964c', ['#7ea757', '#5e8440', '#587c3c'], 91 + v); });
    set('marsh', function (v) { return ground('#6d8f6b', ['#5c7f5d', '#7da07a', '#4d7a86'], 101 + v, function (g, r) {
      for (i = 0; i < 5; i++) { g.fillStyle = '#4f8696'; g.globalAlpha = 0.5; g.beginPath(); g.ellipse(r() * 60, r() * 60, 6, 2.5, 0, 0, 6.3); g.fill(); }
      g.globalAlpha = 0.8; g.strokeStyle = '#3d5e2e'; g.lineWidth = 1;
      for (i = 0; i < 16; i++) { var x = r() * 62, y = 6 + r() * 56; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 1, y - 6); g.moveTo(x + 2, y); g.lineTo(x + 3, y - 5); g.stroke(); }
      g.globalAlpha = 1;
    }); });
    set('fog', function (v) { return ground('#1a1510', ['#241c14', '#120e0a', '#2a2118'], 111 + v); });
    spr.f_hills = []; spr.f_mount = []; spr.f_forest = []; spr.f_palm = [];
    for (v = 0; v < 6; v++) {
      spr.f_hills.push(featureCanvas(drawHills, 200 + v));
      spr.f_mount.push(featureCanvas(drawMount, 210 + v));
      spr.f_forest.push(featureCanvas(drawForest, 220 + v));
      spr.f_palm.push(featureCanvas(drawPalms, 230 + v));
    }
  }

  // ------------------------------------------------------------ icons
  D.drawIcon = function (g, icon, cx, cy, s, col) {
    g.save(); g.translate(cx, cy); g.scale(s / 24, s / 24);
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    switch (icon) {
      case 'club': g.moveTo(-7, 8); g.lineTo(4, -3); g.stroke(); g.beginPath(); g.arc(6, -5, 4, 0, 6.3); g.fill(); break;
      case 'spear': g.moveTo(-8, 9); g.lineTo(6, -5); g.stroke(); g.beginPath(); g.moveTo(9, -9); g.lineTo(8, -2); g.lineTo(2, -7); g.closePath(); g.fill(); break;
      case 'bow': g.arc(-3, 0, 9, -1.15, 1.15); g.stroke(); g.lineWidth = 1.2; g.beginPath(); g.moveTo(0.7, -8.2); g.lineTo(0.7, 8.2); g.stroke();
        g.lineWidth = 1.8; g.beginPath(); g.moveTo(-8, 0); g.lineTo(9, 0); g.stroke(); g.beginPath(); g.moveTo(10, 0); g.lineTo(6, -3); g.lineTo(6, 3); g.closePath(); g.fill(); break;
      case 'axe': g.moveTo(-6, 9); g.lineTo(3, -7); g.stroke(); g.beginPath(); g.moveTo(1, -9); g.quadraticCurveTo(10, -9, 10, 0); g.lineTo(4, -3); g.closePath(); g.fill(); break;
      case 'sword': g.moveTo(-7, 8); g.lineTo(7, -8); g.stroke(); g.lineWidth = 2.6; g.beginPath(); g.moveTo(-7, 2); g.lineTo(-1, 8); g.stroke(); break;
      case 'shield': g.arc(0, 0, 8.5, 0, 6.3); g.stroke(); g.beginPath(); g.arc(0, 0, 2.6, 0, 6.3); g.fill(); break;
      case 'chariot': g.arc(-2, 4, 5.5, 0, 6.3); g.stroke(); g.lineWidth = 1.2; g.beginPath(); g.moveTo(-7.5, 4); g.lineTo(3.5, 4); g.moveTo(-2, -1.5); g.lineTo(-2, 9.5); g.stroke();
        g.lineWidth = 2.2; g.beginPath(); g.moveTo(-8, -3); g.lineTo(-1, -3); g.lineTo(10, -7); g.stroke(); g.beginPath(); g.moveTo(-7, -3); g.lineTo(-7, -9); g.stroke(); break;
      case 'ship': g.moveTo(-10, 2); g.quadraticCurveTo(0, 11, 10, 2); g.closePath(); g.fill(); g.beginPath(); g.moveTo(0, 2); g.lineTo(0, -10); g.stroke();
        g.beginPath(); g.moveTo(1.5, -9); g.lineTo(8, -1); g.lineTo(1.5, -1); g.closePath(); g.fill(); break;
      case 'settler': g.moveTo(-9, 8); g.lineTo(0, -8); g.lineTo(9, 8); g.closePath(); g.stroke(); g.beginPath(); g.moveTo(0, 8); g.lineTo(0, 1); g.stroke(); break;
      case 'worker': g.moveTo(-7, 9); g.lineTo(5, -6); g.stroke(); g.beginPath(); g.moveTo(-2, -9); g.quadraticCurveTo(7, -9, 10, 0); g.stroke(); break;
      case 'scout': g.moveTo(-10, 0); g.quadraticCurveTo(0, -9, 10, 0); g.quadraticCurveTo(0, 9, -10, 0); g.stroke(); g.beginPath(); g.arc(0, 0, 3, 0, 6.3); g.fill(); break;
      default: g.arc(0, 0, 5, 0, 6.3); g.fill();
    }
    g.restore();
  };

  var resCache = {};
  function resIcon(rs) {
    var c = resCache[rs]; if (c) return c;
    c = resCache[rs] = mk(96, 96);
    var g = c.getContext('2d'), strat = D.RES[rs].kind === 'strategic', i, a;
    g.scale(1.5, 1.5); g.lineCap = 'round'; g.lineJoin = 'round';
    var gr = g.createRadialGradient(26, 24, 3, 32, 32, 30); gr.addColorStop(0, '#fbf2d6'); gr.addColorStop(1, '#d3bc86');
    g.fillStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.arc(33, 34.5, 29, 0, 6.3); g.fill();
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 28, 0, 6.3); g.fill();
    g.lineWidth = 4.5; g.strokeStyle = strat ? '#b8432c' : '#8a5f22'; g.stroke();
    g.lineWidth = 1.3; g.strokeStyle = strat ? '#ffd9a0' : '#e6c07a'; g.beginPath(); g.arc(32, 32, 28.6, 3.4, 5.2); g.stroke();
    g.lineWidth = 1; g.strokeStyle = '#2a1806'; g.beginPath(); g.arc(32, 32, 30.3, 0, 6.3); g.stroke();
    var INK = '#2a1806';
    function P(pts, fill, close) { g.beginPath(); g.moveTo(pts[0], pts[1]); for (var q = 2; q < pts.length; q += 2) g.lineTo(pts[q], pts[q + 1]); if (close !== false) g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke(); }
    function E(x, y, rx, ry, rot, fill) { g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, 0, 6.3); g.fillStyle = fill; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.1; g.stroke(); }
    function L(x1, y1, x2, y2, col, w) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    switch (rs) {
      case 'wheat': L(32, 50, 32, 22, '#8a6a1c', 2.2); for (i = 0; i < 4; i++) { E(27, 38 - i * 6.5, 3, 5, 0.6, '#e9bf3a'); E(37, 38 - i * 6.5, 3, 5, -0.6, '#e9bf3a'); } E(32, 14, 3, 5.5, 0, '#f3d256'); break;
      case 'fish': P([44, 32, 54, 23, 52, 32, 54, 41], '#5b93b8'); E(30, 32, 16, 8.5, 0, '#7fb6d6'); g.fillStyle = INK; g.beginPath(); g.arc(20, 30, 1.7, 0, 6.3); g.fill(); L(26, 26, 26, 38, 'rgba(42,24,6,.5)', 1); P([28, 24, 36, 18, 38, 25], '#5b93b8'); break;
      case 'cattle': g.strokeStyle = '#f4ecd6'; g.lineWidth = 4.5; g.beginPath(); g.moveTo(22, 26); g.quadraticCurveTo(11, 24, 13, 12); g.moveTo(42, 26); g.quadraticCurveTo(53, 24, 51, 12); g.stroke(); g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(21, 24); g.quadraticCurveTo(13, 22, 15, 13); g.moveTo(43, 24); g.quadraticCurveTo(51, 22, 49, 13); g.stroke();
        P([20, 24, 44, 24, 40, 44, 36, 50, 28, 50, 24, 44], '#a8754a'); E(32, 46, 6.5, 4.5, 0, '#e2c6a4'); g.fillStyle = INK; g.beginPath(); g.arc(26, 32, 1.7, 0, 6.3); g.arc(38, 32, 1.7, 0, 6.3); g.arc(30, 46, 1, 0, 6.3); g.arc(34, 46, 1, 0, 6.3); g.fill(); break;
      case 'dates': L(32, 52, 31, 26, '#7a5326', 3.4); for (i = 0; i < 7; i++) { a = -2.9 + i * 0.45; g.strokeStyle = '#3f8a3a'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(31, 26); g.quadraticCurveTo(31 + Math.cos(a) * 12, 22 + Math.sin(a) * 9, 31 + Math.cos(a) * 20, 28 + Math.sin(a) * 12); g.stroke(); } E(27, 31, 2.4, 3.2, 0, '#b8562a'); E(35, 31, 2.4, 3.2, 0, '#b8562a'); E(31, 34, 2.4, 3.2, 0, '#d9772f'); break;
      case 'copper': g.beginPath(); g.moveTo(14, 18); g.quadraticCurveTo(22, 24, 32, 22); g.quadraticCurveTo(42, 24, 50, 18); g.quadraticCurveTo(45, 32, 50, 46); g.quadraticCurveTo(42, 40, 32, 42); g.quadraticCurveTo(22, 40, 14, 46); g.quadraticCurveTo(19, 32, 14, 18); g.closePath(); g.fillStyle = '#d2743a'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke(); g.strokeStyle = 'rgba(255,220,180,.7)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(21, 26); g.quadraticCurveTo(32, 27, 42, 26); g.stroke(); break;
      case 'tin': P([14, 46, 18, 36, 46, 36, 50, 46], '#aab4bc'); P([20, 35, 24, 25, 40, 25, 44, 35], '#c9d2d9'); L(26, 28, 38, 28, 'rgba(255,255,255,.8)', 1.5); L(20, 39, 44, 39, 'rgba(255,255,255,.6)', 1.5); break;
      case 'horses': P([22, 52, 24, 36, 18, 28, 26, 14, 30, 10, 31, 15, 38, 18, 48, 32, 46, 38, 40, 38, 34, 32, 36, 44, 40, 52], '#7a5230'); L(27, 14, 22, 30, '#2a1806', 3); g.fillStyle = INK; g.beginPath(); g.arc(37, 24, 1.6, 0, 6.3); g.fill(); break;
      case 'gold': E(24, 38, 8, 6.5, 0, '#e9b52c'); E(39, 39, 8.5, 7, 0, '#f3c740'); E(32, 26, 8.5, 7, 0, '#ffd95a'); L(28, 23, 33, 22, 'rgba(255,255,255,.85)', 1.6); L(35, 36, 40, 35, 'rgba(255,255,255,.7)', 1.4); break;
      case 'cedar': L(32, 54, 32, 44, '#6b4526', 4); P([32, 8, 41, 24, 23, 24], '#2f7d4f'); P([32, 17, 45, 35, 19, 35], '#2a7046'); P([32, 27, 49, 47, 15, 47], '#24623c'); break;
      case 'lapis': P([32, 12, 47, 24, 41, 48, 23, 48, 17, 24], '#2c50c4'); P([32, 12, 38, 26, 26, 26], '#6a8cf0'); L(17, 24, 26, 26, INK, 1); L(47, 24, 38, 26, INK, 1); L(26, 26, 23, 48, INK, 1); L(38, 26, 41, 48, INK, 1); g.fillStyle = '#e9c46a'; g.beginPath(); g.arc(33, 36, 1.3, 0, 6.3); g.arc(28, 40, 1, 0, 6.3); g.arc(37, 42, 1, 0, 6.3); g.fill(); break;
      case 'incense': g.strokeStyle = '#9a86a8'; g.lineWidth = 2.6; g.beginPath(); g.moveTo(32, 36); g.bezierCurveTo(22, 30, 42, 24, 32, 16); g.bezierCurveTo(27, 12, 35, 9, 33, 6); g.stroke(); P([18, 38, 46, 38, 41, 49, 23, 49], '#b8762e'); L(26, 52, 38, 52, '#7a4a16', 3); E(32, 38, 14, 3, 0, '#5a2a10'); break;
      case 'purple': g.beginPath(); g.moveTo(14, 40); g.bezierCurveTo(14, 22, 34, 14, 50, 22); g.bezierCurveTo(42, 26, 44, 44, 26, 48); g.closePath(); g.fillStyle = '#8f3ab8'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke(); for (i = 0; i < 4; i++) L(22 + i * 6, 26 - i * 1.5, 20 + i * 7, 17 - i * 1.2, INK, 1.6); g.strokeStyle = '#e3b0f6'; g.lineWidth = 1.4; g.beginPath(); g.arc(28, 36, 7, 3.4, 6.6); g.stroke(); g.beginPath(); g.arc(28, 36, 3, 3.6, 7.2); g.stroke(); break;
      case 'wine': g.strokeStyle = '#8a4a26'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(27, 19); g.quadraticCurveTo(16, 20, 22, 31); g.moveTo(37, 19); g.quadraticCurveTo(48, 20, 42, 31); g.stroke();
        g.beginPath(); g.moveTo(27, 12); g.lineTo(37, 12); g.lineTo(36, 21); g.bezierCurveTo(48, 28, 42, 44, 32, 54); g.bezierCurveTo(22, 44, 16, 28, 28, 21); g.closePath(); g.fillStyle = '#c0683c'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke(); L(25, 12, 39, 12, '#7a3a1c', 3); L(24, 30, 40, 30, '#7a2a3a', 2.4); break;
      case 'olive': g.strokeStyle = '#6b4a26'; g.lineWidth = 2; g.beginPath(); g.moveTo(14, 46); g.quadraticCurveTo(30, 36, 50, 16); g.stroke(); E(22, 34, 7, 2.8, 0.9, '#7f9a3a'); E(31, 26, 7, 2.8, 0.2, '#8fa844'); E(40, 31, 7, 2.8, 1.2, '#7f9a3a'); E(44, 18, 6, 2.6, -0.2, '#8fa844'); E(27, 44, 3.6, 4.4, 0, '#3a3a22'); E(36, 39, 3.6, 4.4, 0, '#4a4a26'); break;
      default: g.beginPath(); g.moveTo(16, 48); g.quadraticCurveTo(20, 20, 48, 12); g.quadraticCurveTo(34, 26, 28, 50); g.closePath(); g.fillStyle = '#f6f0de'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.3; g.stroke(); g.strokeStyle = 'rgba(150,120,70,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(21, 46); g.quadraticCurveTo(25, 26, 42, 16); g.stroke();
    }
    return c;
  }
  D.resIcon = resIcon;
  var RES_ABBR = { wheat: 'Wh', fish: 'Fi', cattle: 'Ox', dates: 'Da', copper: 'Cu', tin: 'Sn', horses: 'Ho', gold: 'Au', cedar: 'Ce', lapis: 'La', incense: 'In', purple: 'Pu', wine: 'Wi', olive: 'Ol', ivory: 'Iv' };
  D.RES_ABBR = RES_ABBR;

  // ------------------------------------------------------------ camera
  D.hashTile = hash;
  D.initView = function (canvas) {
    V.canvas = canvas; V.ctx = canvas.getContext('2d');
    if (!spr.sea) buildSprites();
    D.resizeView();
  };
  D.resizeView = function () {
    var c = V.canvas, dpr = Math.min(2, window.devicePixelRatio || 1);
    V.dpr = dpr; V.w = c.clientWidth; V.h = c.clientHeight;
    c.width = Math.round(V.w * dpr); c.height = Math.round(V.h * dpr);
    clampCam();
  };
  function clampCam() {
    var vw = V.w / V.z, vh = V.h / V.z, m = 200;
    V.x = Math.max(-m, Math.min(W * TS - vw + m, V.x));
    V.y = Math.max(-m, Math.min(H * TS - vh + m, V.y));
  }
  D.pan = function (dx, dy) { V.x += dx / V.z; V.y += dy / V.z; clampCam(); };
  D.zoomAt = function (f, px, py) {
    var wx = V.x + px / V.z, wy = V.y + py / V.z, nz = Math.max(0.3, Math.min(1.75, V.z * f));
    V.z = nz; V.x = wx - px / nz; V.y = wy - py / nz; clampCam();
  };
  D.centerOn = function (x, y) { V.x = (x + 0.5) * TS - V.w / V.z / 2; V.y = (y + 0.5) * TS - V.h / V.z / 2; clampCam(); };
  D.screenToTile = function (px, py) { return { x: Math.floor((V.x + px / V.z) / TS), y: Math.floor((V.y + py / V.z) / TS) }; };
  D.tileOnScreen = function (x, y) { var sx = (x * TS - V.x) * V.z, sy = (y * TS - V.y) * V.z; return sx > 60 && sy > 80 && sx < V.w - 100 && sy < V.h - 120; };
  D.animateMove = function (u, fx, fy) { V.anims[u.id] = { fx: fx, fy: fy, t: performance.now() }; };

  // ------------------------------------------------------------ drawing helpers
  function block(g, x, y, w, h, d, top, front, side) { // a flat-roofed mud-brick box seen from the south-west
    var dy = d * 0.55;
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(50,30,12,.8)';
    g.fillStyle = side; g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w + d, y - dy); g.lineTo(x + w + d, y + h - dy); g.lineTo(x + w, y + h); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = top; g.beginPath(); g.moveTo(x, y); g.lineTo(x + d, y - dy); g.lineTo(x + w + d, y - dy); g.lineTo(x + w, y); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = front; g.fillRect(x, y, w, h); g.strokeRect(x, y, w, h);
  }
  function drawCity(g, c, sx, sy, ts, civ) {
    var u = ts / 48, b = c.bld, walls = b.indexOf('walls') >= 0, cap = b.indexOf('palace') >= 0, k;
    var TOP = '#f1dfb4', FRONT = '#cdae7c', SIDE = '#9a7c50';
    function X(v) { return sx + v * u; } function Y(v) { return sy + v * u; }
    g.fillStyle = 'rgba(30,18,6,.32)'; g.beginPath(); g.ellipse(X(25), Y(39), 25 * u, 9 * u, 0, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(196,170,120,.55)'; g.beginPath(); g.ellipse(X(24), Y(37), 22 * u, 7.5 * u, 0, 0, 6.3); g.fill();
    if (walls) { // far wall
      g.fillStyle = '#b39a70'; g.strokeStyle = 'rgba(50,30,12,.8)'; g.lineWidth = 0.8; g.fillRect(X(5), Y(17), 38 * u, 7 * u); g.strokeRect(X(5), Y(17), 38 * u, 7 * u);
      for (k = 0; k < 7; k++) g.fillRect(X(5 + k * 5.7), Y(14.5), 3.4 * u, 3 * u);
    }
    var n = Math.min(9, 2 + Math.floor(c.pop / 2));
    var pos = [[16, 27, 11, 9], [6, 30, 9, 8], [29, 29, 10, 8], [21, 34, 9, 7], [10, 22, 8, 7], [31, 22, 8, 7], [35, 34, 7, 6], [3, 36, 7, 5], [24, 21, 7, 6]];
    var order = pos.slice(0, n).sort(function (a, b2) { return a[1] - b2[1]; });
    function house(p) {
      block(g, X(p[0]), Y(p[1]), p[2] * u, p[3] * u, 3.2 * u, TOP, FRONT, SIDE);
      g.fillStyle = '#3d2814'; g.fillRect(X(p[0] + p[2] * 0.38), Y(p[1] + p[3] * 0.5), p[2] * 0.24 * u, p[3] * 0.5 * u);
      if (p[2] > 8) g.fillRect(X(p[0] + p[2] * 0.75), Y(p[1] + p[3] * 0.25), 1.4 * u, 1.6 * u);
    }
    order.filter(function (p) { return p[1] < 26; }).forEach(house);
    if (cap) { // stepped temple-tower with a shrine in the owner's colour
      [[14, 24, 20, 5], [17, 19.5, 14, 4.5], [20, 15.5, 8, 4]].forEach(function (t) { block(g, X(t[0]), Y(t[1]), t[2] * u, t[3] * u, 3 * u, '#f6e7c0', '#d9bf8e', '#a88a5c'); });
      block(g, X(22), Y(11.5), 4.6 * u, 4 * u, 2 * u, civ.color, civ.color, '#5a4020');
      g.strokeStyle = 'rgba(70,45,20,.9)'; g.lineWidth = Math.max(1, 1.6 * u); g.beginPath(); g.moveTo(X(24.2), Y(29)); g.lineTo(X(24.2), Y(15.5)); g.stroke();
    }
    order.filter(function (p) { return p[1] >= 26; }).forEach(house);
    if (walls) { // near wall with a gate and towers
      g.fillStyle = '#c4aa7c'; g.strokeStyle = 'rgba(50,30,12,.85)'; g.lineWidth = 0.8; g.fillRect(X(2), Y(39), 44 * u, 6.5 * u); g.strokeRect(X(2), Y(39), 44 * u, 6.5 * u);
      for (k = 0; k < 9; k++) { g.fillRect(X(2 + k * 5.1), Y(36.6), 3 * u, 2.6 * u); g.strokeRect(X(2 + k * 5.1), Y(36.6), 3 * u, 2.6 * u); }
      block(g, X(0.5), Y(34.5), 5 * u, 11 * u, 1.6 * u, TOP, '#cdb283', SIDE); block(g, X(42.5), Y(34.5), 5 * u, 11 * u, 1.6 * u, TOP, '#cdb283', SIDE);
      g.fillStyle = '#2e1c0c'; g.beginPath(); g.moveTo(X(21.5), Y(45.5)); g.lineTo(X(21.5), Y(42)); g.arc(X(24), Y(42), 2.5 * u, Math.PI, 0); g.lineTo(X(26.5), Y(45.5)); g.closePath(); g.fill();
    }
    // banner
    var fx = X(40), fy = Y(7);
    g.strokeStyle = '#2b1c0c'; g.lineWidth = Math.max(1, 1.5 * u); g.beginPath(); g.moveTo(fx, fy + 19 * u); g.lineTo(fx, fy - 2 * u); g.stroke();
    g.fillStyle = civ.color; g.beginPath(); g.moveTo(fx, fy - 2 * u); g.quadraticCurveTo(fx + 6 * u, fy - 3.5 * u, fx + 11 * u, fy - 0.5 * u); g.lineTo(fx + 8.5 * u, fy + 2.4 * u); g.lineTo(fx + 11 * u, fy + 5.4 * u); g.quadraticCurveTo(fx + 6 * u, fy + 3.4 * u, fx, fy + 5.6 * u); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 0.8; g.stroke();
    g.fillStyle = '#f0cf82'; g.beginPath(); g.arc(fx, fy - 2.6 * u, 1.3 * u, 0, 6.3); g.fill();
  }
  D.drawCityArt = drawCity;

  // ---- unit figures: drawn once per (kind, people) into a 64-unit box, feet on y=56, facing right, then cached.
  // Each people has its own dress: kilt, hair, beard and helmet follow STYLE.
  var SKIN = '#c98e62', LINE = '#24160a', WOOD = '#6b4526', BRONZE = '#d19a3c', BRONZE_L = '#f6d98c', HAIR = '#1e140c', CREAM = '#f1ead6', figCache = {};
  var STYLE = {
    sumer:   { kilt: 'fleece', hair: 'bald', beard: 1, bare: true },
    akkad:   { kilt: 'long', hair: 'bun', beard: 2, helm: 'cone' },
    egypt:   { kilt: 'white', hair: 'nemes', collar: true, bare: true },
    elam:    { kilt: 'long', hair: 'cap', beard: 1 },
    minoa:   { kilt: 'short', hair: 'long', bare: true },
    troy:    { kilt: 'tunic', hair: 'short', beard: 1, helm: 'crest' },
    canaan:  { kilt: 'banded', hair: 'band', beard: 1 },
    kerma:   { kilt: 'leather', hair: 'feather', bare: true },
    assyria: { kilt: 'fringe', hair: 'bun', beard: 2, helm: 'cone' },
    babylon: { kilt: 'long', hair: 'cap', beard: 2 },
    hatti:   { kilt: 'tunic', hair: 'pigtail', helm: 'cone', boots: true },
    mycenae: { kilt: 'tunic', hair: 'long', helm: 'tusk' },
    mitanni: { kilt: 'fringe', hair: 'short', beard: 1, helm: 'cone' },
    barb:    { kilt: 'fur', hair: 'wild', beard: 1, bare: true },
    sea:     { kilt: 'banded', hair: 'short' }
  };
  function ln(g, x1, y1, x2, y2, col, w) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
  function disc(g, x, y, r, fill, stroke) { g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 0.9; g.stroke(); } }
  function limb(g, x1, y1, x2, y2, w, col) { ln(g, x1, y1, x2, y2, LINE, w + 1.5); ln(g, x1, y1, x2, y2, col || SKIN, w); }
  function arm(g, sx, sy, hx, hy, bend) { // shoulder to hand, through an elbow pushed sideways by `bend`
    var dx = hx - sx, dy = hy - sy, L = Math.hypot(dx, dy) || 1, ex = (sx + hx) / 2 - dy / L * (bend || 0), ey = (sy + hy) / 2 + dx / L * (bend || 0);
    [[LINE, 4.2], [SKIN, 2.7]].forEach(function (p) { g.strokeStyle = p[0]; g.lineWidth = p[1]; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.lineTo(hx, hy); g.stroke(); });
    disc(g, hx, hy, 1.9, SKIN, LINE);
  }
  function shaft(g, x1, y1, x2, y2, w) { limb(g, x1, y1, x2, y2, w, WOOD); ln(g, x1 - 0.4, y1, x2 - 0.4, y2, 'rgba(255,220,170,.35)', 0.6); }
  function blade(g, pts, col) { g.fillStyle = col || BRONZE; g.strokeStyle = LINE; g.lineWidth = 0.9; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var i = 1; i < pts.length; i++) { if (pts[i].length === 4) g.quadraticCurveTo(pts[i][0], pts[i][1], pts[i][2], pts[i][3]); else g.lineTo(pts[i][0], pts[i][1]); } g.closePath(); g.fill(); g.stroke(); }
  function hair(g, x, fy, kind, col, ink) {
    g.fillStyle = HAIR; g.strokeStyle = LINE; g.lineWidth = 0.8;
    function cap() { g.fillStyle = HAIR; g.beginPath(); g.arc(x, fy - 36, 5.1, Math.PI * 0.92, Math.PI * 2.02); g.closePath(); g.fill(); }
    switch (kind) {
      case 'bald': break;
      case 'bun': cap(); disc(g, x - 5.2, fy - 35.2, 2.3, HAIR); ln(g, x - 5, fy - 37.6, x + 4.8, fy - 37.6, col, 1.2); break;
      case 'nemes': // striped headcloth with a lappet behind
        g.fillStyle = CREAM; g.beginPath(); g.moveTo(x - 5.2, fy - 37); g.lineTo(x - 7.4, fy - 29); g.lineTo(x - 3.6, fy - 30); g.lineTo(x - 3.2, fy - 36); g.closePath(); g.fill(); g.stroke();
        g.beginPath(); g.arc(x, fy - 36.4, 5.5, Math.PI * 0.96, Math.PI * 2.0); g.closePath(); g.fill(); g.stroke();
        g.strokeStyle = col; g.lineWidth = 1; g.beginPath(); g.arc(x, fy - 36.4, 3.2, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); ln(g, x - 5.9, fy - 34, x - 3.5, fy - 34.4, col, 1); ln(g, x - 6.6, fy - 31.2, x - 3.6, fy - 31.8, col, 1);
        ln(g, x - 5.2, fy - 37.2, x + 5.2, fy - 37.2, BRONZE_L, 1.1); break;
      case 'cap': g.fillStyle = col; g.beginPath(); g.arc(x, fy - 36.6, 5.4, Math.PI, 0); g.closePath(); g.fill(); g.stroke(); ln(g, x - 5.2, fy - 37, x + 5.2, fy - 37, ink, 1.3); break;
      case 'long': cap(); g.strokeStyle = HAIR; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x - 4.2, fy - 37); g.quadraticCurveTo(x - 8.5, fy - 32, x - 6.2, fy - 25); g.stroke(); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 3, fy - 33); g.quadraticCurveTo(x - 4.6, fy - 29, x - 3.4, fy - 26.5); g.stroke(); break;
      case 'band': cap(); ln(g, x - 5, fy - 37.4, x + 5, fy - 37.4, col, 1.5); break;
      case 'feather': cap(); ln(g, x - 5, fy - 37.4, x + 5, fy - 37.4, col, 1.4); g.fillStyle = CREAM; g.strokeStyle = LINE; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x - 2.5, fy - 39.5); g.quadraticCurveTo(x - 7.5, fy - 43, x - 5.5, fy - 49); g.quadraticCurveTo(x - 2.5, fy - 44, x - 2.5, fy - 39.5); g.fill(); g.stroke(); break;
      case 'pigtail': cap(); g.strokeStyle = HAIR; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 4.6, fy - 36.5); g.quadraticCurveTo(x - 8, fy - 30, x - 6.6, fy - 23.5); g.stroke(); break;
      case 'wild': cap(); for (var f = 0; f < 7; f++) { var a = Math.PI * (1.02 + f * 0.14); ln(g, x + Math.cos(a) * 4, fy - 36 + Math.sin(a) * 4, x + Math.cos(a) * 7.6, fy - 36 + Math.sin(a) * 7.2, HAIR, 1.7); } break;
      default: cap();
    }
  }
  function helmet(g, x, fy, kind, st) {
    var hs = kind === 'horn' || kind === 'feather' ? kind : (st.helm || kind), tusk = hs === 'tusk', f;
    g.strokeStyle = LINE; g.lineWidth = 0.9;
    if (hs === 'crest') { g.strokeStyle = LINE; g.lineWidth = 4.4; g.beginPath(); g.arc(x - 0.6, fy - 39, 6.2, Math.PI * 0.95, Math.PI * 1.92); g.stroke(); g.strokeStyle = '#c0321e'; g.lineWidth = 3; g.beginPath(); g.arc(x - 0.6, fy - 39, 6.2, Math.PI * 0.95, Math.PI * 1.92); g.stroke(); g.strokeStyle = LINE; g.lineWidth = 0.9; }
    g.fillStyle = tusk ? CREAM : BRONZE; g.beginPath(); g.arc(x, fy - 36.3, 5.5, Math.PI, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = tusk ? CREAM : BRONZE; g.beginPath(); g.rect(x - 5.5, fy - 36.5, 2.4, 3.6); g.fill(); g.stroke(); // cheek and neck guard
    g.strokeStyle = tusk ? 'rgba(120,100,70,.8)' : BRONZE_L; g.lineWidth = 0.8; g.beginPath(); g.arc(x, fy - 36.3, 3.6, Math.PI * 1.15, Math.PI * 1.6); g.stroke();
    if (tusk) { g.beginPath(); g.arc(x, fy - 36.3, 2, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); disc(g, x, fy - 42.4, 1.3, CREAM, LINE); }
    else if (hs === 'cone') { blade(g, [[x - 4.4, fy - 39.4], [x, fy - 46.5], [x + 4.4, fy - 39.4]], BRONZE); disc(g, x, fy - 47, 1.1, BRONZE_L, LINE); ln(g, x - 1.4, fy - 41, x - 0.2, fy - 45, BRONZE_L, 0.7); }
    else if (hs === 'horn') { g.strokeStyle = LINE; g.lineWidth = 3.2; g.beginPath(); g.moveTo(x - 4, fy - 40); g.quadraticCurveTo(x - 9.5, fy - 43, x - 7, fy - 49); g.moveTo(x + 4, fy - 40); g.quadraticCurveTo(x + 9.5, fy - 43, x + 7, fy - 49); g.stroke(); g.strokeStyle = CREAM; g.lineWidth = 1.9; g.beginPath(); g.moveTo(x - 4, fy - 40); g.quadraticCurveTo(x - 9.5, fy - 43, x - 7, fy - 49); g.moveTo(x + 4, fy - 40); g.quadraticCurveTo(x + 9.5, fy - 43, x + 7, fy - 49); g.stroke(); disc(g, x, fy - 42.2, 1.5, BRONZE_L, LINE); }
    else if (hs === 'feather') { for (f = -3; f <= 3; f++) { ln(g, x + f * 1.6, fy - 40.5, x + f * 2.5, fy - 49, LINE, 2.6); ln(g, x + f * 1.6, fy - 40.5, x + f * 2.5, fy - 49, f % 2 ? CREAM : '#c0321e', 1.5); } ln(g, x - 5.4, fy - 40.6, x + 5.4, fy - 40.6, BRONZE_L, 1.3); }
    else if (hs !== 'crest') disc(g, x, fy - 42, 1.2, BRONZE_L, LINE);
  }
  function man(g, x, fy, col, ink, o) {
    o = o || {};
    var st = STYLE[o.key] || {}, kilt = st.kilt || 'tunic', long = kilt === 'long' || kilt === 'fringe', hem = fy - (long ? 6 : 10), bare = !o.armor && (o.bare || st.bare), q, row;
    limb(g, x - 2.6, fy - 14, x - 3.4, fy - 1.5, 3); limb(g, x + 2.6, fy - 14, x + 3.2, fy - 1.5, 3);
    [-3.4, 3.2].forEach(function (f) { // sandals, or upturned boots
      g.fillStyle = st.boots ? '#6a4326' : '#3a2616'; g.strokeStyle = LINE; g.lineWidth = 0.7;
      if (st.boots) { g.beginPath(); g.rect(x + f - 1.7, fy - 6.5, 3.4, 5.5); g.fill(); g.stroke(); }
      g.beginPath(); g.ellipse(x + f + 1.3, fy - 0.6, 3, 1.5, 0, 0, 6.3); g.fill(); g.stroke();
      if (st.boots) ln(g, x + f + 3.8, fy - 1, x + f + 5, fy - 3, LINE, 0.9);
    });
    g.fillStyle = { white: CREAM, fleece: '#e6dcc0', leather: '#8a5a32', fur: '#7a5a3a' }[kilt] || col; g.strokeStyle = LINE; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x - 5, fy - 20); g.lineTo(x + 5, fy - 20); g.lineTo(x + 6.8, hem);
    if (kilt === 'fur') for (q = 3; q >= -3; q--) g.lineTo(x + q * 2.1, hem + (q & 1 ? 2.4 : 0));
    g.lineTo(x - 6.8, hem); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.17)'; g.beginPath(); g.moveTo(x + 1.5, fy - 20); g.lineTo(x + 5, fy - 20); g.lineTo(x + 6.8, hem); g.lineTo(x + 2.2, hem); g.closePath(); g.fill();
    if (kilt === 'white') blade(g, [[x - 1.7, fy - 20], [x + 1.7, fy - 20], [x + 0.3, hem + 1.6]], col);
    else if (kilt === 'fleece') { g.strokeStyle = 'rgba(96,74,40,.75)'; g.lineWidth = 0.7; for (row = 0; row < 3; row++) for (q = -2; q <= 2; q++) { g.beginPath(); g.arc(x + q * 2.5 + (row & 1 ? 1.2 : 0), fy - 17.4 + row * 2.9, 1.25, 0, Math.PI); g.stroke(); } ln(g, x - 4.8, fy - 19.6, x + 4.8, fy - 19.6, col, 1.6); }
    else if (kilt === 'banded') { ln(g, x - 5.4, fy - 16.6, x + 5.4, fy - 16.6, ink, 1.4); ln(g, x - 6, fy - 13.2, x + 6, fy - 13.2, CREAM, 1.2); }
    else if (long) { ln(g, x - 6.4, hem - 1.6, x + 6.4, hem - 1.6, ink, 1.3); if (kilt === 'fringe') for (q = -3; q <= 3; q++) ln(g, x + q * 2, hem, x + q * 2, hem + 2.2, ink, 0.8); }
    else if (kilt === 'leather') ln(g, x - 5.6, fy - 15, x + 5.6, fy - 15, 'rgba(40,24,10,.5)', 0.8);
    else if (kilt !== 'fur') ln(g, x - 6.2, hem - 1.3, x + 6.2, hem - 1.3, ink, 1.2);
    // torso
    g.fillStyle = bare ? SKIN : col; g.strokeStyle = LINE; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x - 6.3, fy - 30.6); g.lineTo(x + 6.3, fy - 30.6); g.lineTo(x + 4.7, fy - 19.6); g.lineTo(x - 4.7, fy - 19.6); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.17)'; g.beginPath(); g.moveTo(x + 2.2, fy - 30.2); g.lineTo(x + 5.9, fy - 30.2); g.lineTo(x + 4.4, fy - 20); g.lineTo(x + 1.6, fy - 20); g.closePath(); g.fill();
    g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.moveTo(x - 5.7, fy - 30.2); g.lineTo(x - 2.6, fy - 30.2); g.lineTo(x - 2.2, fy - 20); g.lineTo(x - 4.3, fy - 20); g.closePath(); g.fill();
    if (bare) {
      g.strokeStyle = 'rgba(110,62,34,.6)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x - 3.8, fy - 26.4); g.quadraticCurveTo(x, fy - 24.8, x + 3.8, fy - 26.4); g.moveTo(x, fy - 25.4); g.lineTo(x, fy - 21); g.stroke();
      if (st.collar) { g.strokeStyle = col; g.lineWidth = 2.2; g.beginPath(); g.arc(x, fy - 31.4, 5, 0.3, Math.PI - 0.3); g.stroke(); g.strokeStyle = BRONZE_L; g.lineWidth = 0.7; g.beginPath(); g.arc(x, fy - 31.4, 5, 0.3, Math.PI - 0.3); g.stroke(); }
      if (kilt === 'fur') { g.strokeStyle = '#7a5a3a'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x - 5.6, fy - 30); g.lineTo(x + 4.4, fy - 20.4); g.stroke(); } // a hide over one shoulder
    } else if (o.armor) { // a corselet of bronze scales
      for (row = 0; row < 4; row++) for (q = -2; q <= 2; q++) { var sx = x + q * 2.2 + (row & 1 ? 1.1 : 0), sy = fy - 28.6 + row * 2.4; if (Math.abs(sx - x) < 5.4 - row * 0.3) disc(g, sx, sy, 0.95, row & 1 ? BRONZE : BRONZE_L); }
      ln(g, x - 6, fy - 30.4, x + 6, fy - 30.4, BRONZE, 1.4);
    } else ln(g, x - 2.6, fy - 30.2, x + 2.6, fy - 30.2, ink, 1.3);
    ln(g, x - 4.8, fy - 19.9, x + 4.8, fy - 19.9, '#3a2616', 1.9); disc(g, x, fy - 19.9, 1, BRONZE_L);
    // neck and head, in profile
    g.fillStyle = SKIN; g.fillRect(x - 1.8, fy - 32.6, 3.6, 2.6);
    disc(g, x, fy - 35.5, 4.9, SKIN, LINE);
    g.fillStyle = SKIN; g.strokeStyle = LINE; g.lineWidth = 0.7; g.beginPath(); g.moveTo(x + 4.3, fy - 36.8); g.lineTo(x + 6.2, fy - 35); g.lineTo(x + 4.4, fy - 34.3); g.fill(); g.stroke();
    disc(g, x + 2.3, fy - 36.3, 0.75, '#1a100a'); ln(g, x + 1.3, fy - 37.7, x + 3.5, fy - 37.9, '#1a100a', 0.7);
    if (st.beard) { var bl = st.beard > 1 ? 27.4 : 30.2; g.fillStyle = HAIR; g.beginPath(); g.moveTo(x - 1.2, fy - 33.4); g.quadraticCurveTo(x + 2, fy - 32.6, x + 4.7, fy - 34.2); g.lineTo(x + 4.1, fy - bl); g.quadraticCurveTo(x + 1.4, fy - bl + 0.6, x - 0.6, fy - 31.6); g.closePath(); g.fill(); }
    if (o.helm) helmet(g, x, fy, o.helm, st); else hair(g, x, fy, st.hair, col, ink);
  }
  function roundShield(g, x, y, r, col, ink) {
    disc(g, x, y, r, col, LINE); g.strokeStyle = ink; g.lineWidth = 1; g.beginPath(); g.arc(x, y, r * 0.72, 0, 6.3); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.22)'; g.beginPath(); g.arc(x, y, r - 0.6, Math.PI * 0.85, Math.PI * 1.6); g.lineTo(x, y); g.closePath(); g.fill();
    disc(g, x, y, r * 0.3, BRONZE, LINE); disc(g, x - r * 0.08, y - r * 0.08, r * 0.11, BRONZE_L);
  }
  function horse(g, x, y, col, ink) { // body centre; harness in the owner's colours
    var H = '#8a5c36', HD = '#5e3c20';
    [[-9, -1, HD], [8, 2, HD], [-6, 1, H], [11, -1, H]].forEach(function (l) { limb(g, x + l[0], y + 3, x + l[0] + l[1], y + 14, 2.3, l[2]); disc(g, x + l[0] + l[1], y + 14.6, 1.5, '#1c120a'); });
    g.strokeStyle = LINE; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x - 11.5, y - 2); g.quadraticCurveTo(x - 17, y + 1, x - 16, y + 9); g.stroke(); g.strokeStyle = '#2a1a0c'; g.lineWidth = 2.1; g.beginPath(); g.moveTo(x - 11.5, y - 2); g.quadraticCurveTo(x - 17, y + 1, x - 16, y + 9); g.stroke();
    g.fillStyle = H; g.strokeStyle = LINE; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x - 12, y - 1); g.quadraticCurveTo(x - 11, y - 7, x - 3, y - 6); g.quadraticCurveTo(x + 5, y - 6.5, x + 8, y - 5); g.lineTo(x + 13, y - 16); g.quadraticCurveTo(x + 15.5, y - 19, x + 18, y - 17); g.lineTo(x + 22.5, y - 12); g.quadraticCurveTo(x + 23, y - 9.6, x + 20.4, y - 9.4); g.lineTo(x + 16.6, y - 10.6); g.quadraticCurveTo(x + 14.5, y - 3, x + 13, y + 2); g.quadraticCurveTo(x + 6, y + 6.5, x - 4, y + 6); g.quadraticCurveTo(x - 12, y + 5.5, x - 12, y - 1); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(0,0,0,.16)'; g.beginPath(); g.ellipse(x, y + 3, 11, 2.8, 0, 0, 6.3); g.fill();
    blade(g, [[x + 15, y - 18.4], [x + 15.6, y - 22.2], [x + 17.4, y - 18.2]], H); // ear
    g.strokeStyle = '#2a1a0c'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(x + 8.4, y - 6); g.lineTo(x + 13.4, y - 17); g.stroke(); // mane
    disc(g, x + 18.4, y - 14.6, 0.8, '#120a06');
    ln(g, x + 20.6, y - 9.6, x + 17, y - 16.4, ink, 0.8); ln(g, x + 16, y - 11.2, x + 21.6, y - 12.6, ink, 0.8); // bridle
    g.strokeStyle = col; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x + 9, y - 6.4); g.quadraticCurveTo(x + 13.2, y - 1, x + 12, y + 3); g.stroke(); // breast band
    g.strokeStyle = BRONZE_L; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x + 9, y - 6.4); g.quadraticCurveTo(x + 13.2, y - 1, x + 12, y + 3); g.stroke();
  }
  function drawFigure(g, icon, civ) {
    var x = 32, fy = 55, col = civ.color, ink = civ.ink, key = civ.key, sea = key === 'sea', i;
    g.lineCap = 'round'; g.lineJoin = 'round';
    if (icon !== 'ship') { // a ground disc in the owner's colour, like a painted game piece
      g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.ellipse(32, 58, 26, 9, 0, 0, 6.3); g.fill();
      g.beginPath(); g.ellipse(32, 56, 24, 8, 0, 0, 6.3); g.fillStyle = col; g.fill();
      g.fillStyle = 'rgba(255,255,255,.24)'; g.beginPath(); g.ellipse(32, 54.4, 19, 4.6, 0, 0, 6.3); g.fill();
      g.strokeStyle = ink; g.lineWidth = 1.6; g.beginPath(); g.ellipse(32, 56, 24, 8, 0, 0, 6.3); g.stroke();
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1; g.beginPath(); g.ellipse(32, 56, 25, 9, 0, 0, 6.3); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 0.7; g.beginPath(); g.ellipse(32, 56, 21.4, 6.5, 0, 0, 6.3); g.stroke();
    }
    function foot(cx, w) { g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(cx, 55.6, w || 9, 2.6, 0, 0, 6.3); g.fill(); }
    function spear(sx, top) { shaft(g, sx, fy - 0.5, sx, fy - top, 1.5); blade(g, [[sx, fy - top - 9.5], [sx + 3.6, fy - top - 4, sx, fy - top + 0.5], [sx - 3.6, fy - top - 4, sx, fy - top - 9.5]]); ln(g, sx, fy - top - 8, sx, fy - top - 1, BRONZE_L, 0.7); }
    switch (icon) {
      case 'club':
        foot(x - 2); man(g, x - 2, fy, col, ink, { bare: true, key: key });
        g.fillStyle = '#b08a5a'; g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.ellipse(x - 10.5, fy - 22, 5.4, 7.6, 0, 0, 6.3); g.fill(); g.stroke(); ln(g, x - 10.5, fy - 28.6, x - 10.5, fy - 15.4, col, 2); // a hide shield
        arm(g, x + 3.6, fy - 29.4, x + 9.6, fy - 37, -2.4);
        shaft(g, x + 8.6, fy - 34, x + 14.6, fy - 47.6, 2); disc(g, x + 15.2, fy - 49.4, 4.1, '#a39d90', LINE); disc(g, x + 14, fy - 50.6, 1.5, '#d9d5ca');
        break;
      case 'spear':
        foot(x); man(g, x, fy, col, ink, { key: key });
        spear(x + 11.5, 45); arm(g, x + 5.6, fy - 29.4, x + 11.5, fy - 25, 1.6);
        g.beginPath(); g.ellipse(x - 8.6, fy - 21, 7.8, 11.6, 0, 0, 6.3); g.fillStyle = col; g.fill(); g.strokeStyle = LINE; g.lineWidth = 1.2; g.stroke();
        g.strokeStyle = ink; g.lineWidth = 0.9; g.beginPath(); g.ellipse(x - 8.6, fy - 21, 5.8, 9.4, 0, 0, 6.3); g.stroke();
        g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.ellipse(x - 10.6, fy - 23.5, 3.2, 7, 0, 0, 6.3); g.fill();
        disc(g, x - 8.6, fy - 21, 2.6, BRONZE, LINE); disc(g, x - 9.2, fy - 21.7, 0.9, BRONZE_L);
        break;
      case 'bow':
        foot(x - 4);
        g.save(); g.translate(x - 10.6, fy - 27); g.rotate(-0.28); g.fillStyle = '#8a5a32'; g.strokeStyle = LINE; g.lineWidth = 0.9; g.beginPath(); g.rect(-2.2, -7, 4.4, 13); g.fill(); g.stroke(); ln(g, -2.2, -3.6, 2.2, -3.6, col, 1.3); for (i = -1; i <= 1; i++) { ln(g, i * 1.3, -7, i * 1.5, -10.6, '#3a2a1a', 0.7); ln(g, i * 1.5 - 0.9, -10.2, i * 1.5 + 0.9, -11.6, CREAM, 1); } g.restore(); // quiver
        man(g, x - 4, fy, col, ink, { bare: true, key: key });
        [[LINE, 3.8], [WOOD, 2.3]].forEach(function (p) { g.strokeStyle = p[0]; g.lineWidth = p[1]; g.beginPath(); g.moveTo(x + 8.6, fy - 41.6); g.quadraticCurveTo(x + 11, fy - 38, x + 17.6, fy - 34); g.quadraticCurveTo(x + 19.4, fy - 27, x + 17.6, fy - 20); g.quadraticCurveTo(x + 11, fy - 16, x + 8.6, fy - 12.4); g.stroke(); });
        ln(g, x + 8.6, fy - 41.6, x + 1.4, fy - 27, CREAM, 0.8); ln(g, x + 8.6, fy - 12.4, x + 1.4, fy - 27, CREAM, 0.8);
        ln(g, x + 1.4, fy - 27, x + 24, fy - 27, '#3a2a1a', 1.3); blade(g, [[x + 27.4, fy - 27], [x + 22.4, fy - 29.6], [x + 22.4, fy - 24.4]]); ln(g, x + 1.4, fy - 27, x + 4, fy - 28.8, CREAM, 1); ln(g, x + 1.4, fy - 27, x + 4, fy - 25.2, CREAM, 1);
        arm(g, x + 1.6, fy - 29.4, x + 18, fy - 27, -0.6); arm(g, x - 9.6, fy - 29.4, x + 1.4, fy - 26.6, 3.4);
        break;
      case 'axe':
        foot(x); man(g, x, fy, col, ink, { helm: 'plain', armor: true, key: key });
        arm(g, x + 5.6, fy - 29.4, x + 11.4, fy - 37, -2.6);
        shaft(g, x + 10.4, fy - 33.4, x + 15, fy - 50.4, 2);
        blade(g, [[x + 14, fy - 52.6], [x + 26.4, fy - 54, x + 25, fy - 40.4], [x + 20, fy - 44.6, x + 15.6, fy - 44.4]]); g.strokeStyle = BRONZE_L; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x + 17, fy - 51.4); g.quadraticCurveTo(x + 23.6, fy - 51, x + 23.6, fy - 44.6); g.stroke();
        roundShield(g, x - 8.4, fy - 22, 7.8, col, ink);
        break;
      case 'sword':
        foot(x); man(g, x, fy, col, ink, { helm: sea ? 'horn' : 'plain', armor: true, key: key });
        arm(g, x + 5.6, fy - 29.4, x + 12, fy - 31, -1.8);
        ln(g, x + 12, fy - 31, x + 22.6, fy - 49.4, LINE, 4.2); ln(g, x + 12, fy - 31, x + 22.6, fy - 49.4, sea ? BRONZE : '#dfe4e8', 2.7); ln(g, x + 12.6, fy - 33.2, x + 21.6, fy - 48.6, sea ? BRONZE_L : '#ffffff', 0.7);
        ln(g, x + 9.4, fy - 33.8, x + 15.2, fy - 30.2, LINE, 2.6); ln(g, x + 9.6, fy - 33.7, x + 15, fy - 30.3, BRONZE, 1.2); disc(g, x + 10.8, fy - 29, 1.3, BRONZE, LINE);
        roundShield(g, x - 8.4, fy - 22, 8.6, sea ? '#8a3a22' : col, ink);
        break;
      case 'shield':
        foot(x + 3); man(g, x + 3, fy, col, ink, { helm: sea ? 'feather' : 'crest', armor: true, key: key });
        spear(x + 14.6, 45); arm(g, x + 8.6, fy - 29.4, x + 14.6, fy - 25, 1.6);
        g.fillStyle = sea ? '#8a3a22' : col; g.strokeStyle = LINE; g.lineWidth = 1.2; g.beginPath();
        if (key === 'mycenae' || key === 'minoa') { g.moveTo(x - 6, fy - 33); g.bezierCurveTo(x + 4, fy - 33, x + 2, fy - 20, x - 2, fy - 18); g.bezierCurveTo(x + 3, fy - 15, x + 3, fy - 2, x - 6, fy - 2); g.bezierCurveTo(x - 15, fy - 2, x - 15, fy - 15, x - 10, fy - 18); g.bezierCurveTo(x - 14, fy - 20, x - 16, fy - 33, x - 6, fy - 33); } // figure-of-eight, in dappled oxhide
        else { g.moveTo(x - 13.4, fy - 27); g.quadraticCurveTo(x - 6, fy - 34.6, x + 1.4, fy - 27); g.lineTo(x + 1.4, fy - 6); g.quadraticCurveTo(x - 6, fy - 0.6, x - 13.4, fy - 6); }
        g.closePath(); g.fill(); g.stroke();
        g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(x - 14, fy - 35, 5, 36);
        if (key === 'mycenae' || key === 'minoa') { g.fillStyle = 'rgba(30,18,8,.55)'; [[-9, -27, 2.6], [-3, -24, 2], [-8, -10, 2.8], [-2, -7, 1.8], [-6, -18, 1.4]].forEach(function (b) { g.beginPath(); g.ellipse(x + b[0], fy + b[1], b[2], b[2] * 0.7, 0.5, 0, 6.3); g.fill(); }); }
        g.restore();
        ln(g, x - 6, fy - 30, x - 6, fy - 4.4, ink, 1.8); disc(g, x - 6, fy - 17.4, 2.7, BRONZE, LINE); disc(g, x - 6.7, fy - 18.1, 0.9, BRONZE_L);
        break;
      case 'chariot':
        foot(18, 12); foot(46, 13);
        horse(g, 43, 40, col, ink);
        ln(g, 24, 39, 38, 40, LINE, 3); ln(g, 24, 39, 38, 40, WOOD, 1.7); // pole
        ln(g, 22, 25, 58, 29, '#3a2a1a', 0.8); ln(g, 22, 26.4, 56, 30.6, '#3a2a1a', 0.8); // reins
        g.save(); g.translate(17, 43); g.scale(0.82, 0.82); man(g, 0, 0, col, ink, { helm: 'plain', armor: true, key: key }); g.restore();
        arm(g, 21, 19.4, 26.4, 25.6, -1);
        g.fillStyle = col; g.strokeStyle = LINE; g.lineWidth = 1.2; g.beginPath(); g.moveTo(8.6, 43); g.lineTo(8.6, 31.6); g.quadraticCurveTo(19, 27.6, 26, 34); g.lineTo(26, 43); g.closePath(); g.fill(); g.stroke(); // the car
        g.strokeStyle = ink; g.lineWidth = 1.1; g.beginPath(); g.moveTo(10, 33.4); g.quadraticCurveTo(19, 30, 24.6, 35.4); g.stroke(); ln(g, 10, 40.6, 24.6, 40.6, ink, 1.1);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(9.4, 33, 4, 9);
        g.save(); g.translate(8, 31); g.rotate(-0.5); g.fillStyle = '#8a5a32'; g.strokeStyle = LINE; g.lineWidth = 0.8; g.beginPath(); g.rect(-2, -7.6, 4, 11); g.fill(); g.stroke(); for (i = -1; i <= 1; i++) ln(g, i * 1.2, -7.6, i * 1.4, -11, CREAM, 0.9); g.restore(); // javelin case
        g.strokeStyle = LINE; g.lineWidth = 3.2; g.beginPath(); g.arc(17, 46.4, 8.8, 0, 6.3); g.stroke(); g.strokeStyle = WOOD; g.lineWidth = 1.7; g.beginPath(); g.arc(17, 46.4, 8.8, 0, 6.3); g.stroke();
        disc(g, 17, 46.4, 7.6, 'rgba(214,186,138,.4)');
        for (i = 0; i < 3; i++) ln(g, 17 - Math.cos(i * 1.047 + 0.3) * 8, 46.4 - Math.sin(i * 1.047 + 0.3) * 8, 17 + Math.cos(i * 1.047 + 0.3) * 8, 46.4 + Math.sin(i * 1.047 + 0.3) * 8, '#3a2412', 1.1);
        disc(g, 17, 46.4, 2, BRONZE, LINE); disc(g, 16.5, 45.9, 0.7, BRONZE_L);
        break;
      case 'ship':
        g.fillStyle = 'rgba(20,50,70,.35)'; g.beginPath(); g.ellipse(32, 54, 28, 5, 0, 0, 6.3); g.fill();
        for (i = 0; i < 6; i++) { ln(g, 16 + i * 6.2, 46, 12 + i * 6.2, 56.4, LINE, 1.9); ln(g, 16 + i * 6.2, 46, 12 + i * 6.2, 56.4, '#8a6a40', 0.9); } // oars
        ln(g, 8, 40, 3, 55, LINE, 2.4); ln(g, 8, 40, 3, 55, WOOD, 1.2); // steering oar
        g.fillStyle = WOOD; g.strokeStyle = LINE; g.lineWidth = 1.2; g.beginPath(); g.moveTo(4.6, 27); g.quadraticCurveTo(3, 24.4, 6, 22.4); g.quadraticCurveTo(7.4, 38, 14, 41.6); g.lineTo(50, 41.6); g.quadraticCurveTo(57.4, 40, 59.4, 27.6); g.lineTo(62.4, 26); g.quadraticCurveTo(58.6, 49, 46, 51); g.lineTo(16, 51); g.quadraticCurveTo(6.6, 48, 4.6, 27); g.closePath(); g.fill(); g.stroke();
        ln(g, 9, 44.6, 55.6, 44.6, col, 2); ln(g, 9.6, 46.2, 55, 46.2, 'rgba(0,0,0,.3)', 1);
        disc(g, 54.6, 38.6, 1.9, CREAM, LINE); disc(g, 55, 38.6, 0.8, '#120a06'); // the eye on the prow
        for (i = 0; i < 5; i++) { disc(g, 17 + i * 7, 39.4, 2, SKIN, LINE); g.fillStyle = sea ? '#c0321e' : HAIR; g.beginPath(); g.arc(17 + i * 7, 38.8, 2.1, Math.PI, 0); g.closePath(); g.fill(); if (sea) for (var f = -1; f <= 1; f++) ln(g, 17 + i * 7 + f, 37, 17 + i * 7 + f * 1.7, 33.8, CREAM, 0.8); roundShield(g, 20.4 + i * 7, 43, 2.5, i % 2 ? col : CREAM, ink); }
        ln(g, 32, 41.6, 32, 6.4, LINE, 3); ln(g, 32, 41.6, 32, 6.4, '#4a3018', 1.7);
        ln(g, 32, 7, 7, 30, '#3a2a1a', 0.6); ln(g, 32, 7, 58.6, 30, '#3a2a1a', 0.6);
        g.fillStyle = col; g.strokeStyle = LINE; g.lineWidth = 1.2; g.beginPath(); g.moveTo(14.6, 10.6); g.lineTo(49.4, 10.6); g.quadraticCurveTo(53, 22, 48.4, 33.6); g.lineTo(16.4, 33.6); g.quadraticCurveTo(21, 22, 14.6, 10.6); g.closePath(); g.fill(); g.stroke();
        g.save(); g.clip(); g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(14, 10, 12, 24); g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(42, 10, 12, 24); for (i = 1; i < 5; i++) ln(g, 14 + i * 7.6, 10.6, 15.6 + i * 7.2, 33.6, 'rgba(0,0,0,.2)', 0.7); g.restore();
        ln(g, 19, 17.6, 49.6, 17.6, ink, 2.2); ln(g, 19.6, 27, 49.4, 27, ink, 2.2); disc(g, 33.6, 22.4, 3.1, ink); disc(g, 33.6, 22.4, 1.5, col);
        ln(g, 12.6, 9.8, 51.4, 9.8, LINE, 3); ln(g, 12.6, 9.8, 51.4, 9.8, '#4a3018', 1.6);
        g.strokeStyle = 'rgba(232,246,250,.85)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(3, 55); g.quadraticCurveTo(9, 51.4, 15, 55); g.quadraticCurveTo(23.6, 59, 32, 55); g.quadraticCurveTo(40.4, 51.4, 49, 55); g.quadraticCurveTo(55, 58, 61, 55); g.stroke();
        break;
      case 'settler':
        foot(17, 8); foot(46, 11);
        g.save(); g.translate(29.4, fy - 0.6); g.scale(0.62, 0.62); man(g, 0, 0, col, ink, { key: key, bare: false }); g.restore(); // a child
        man(g, 17, fy, col, ink, { key: key });
        shaft(g, 25, fy - 0.5, 26.6, fy - 45, 1.4); arm(g, 22.6, fy - 29.4, 26, fy - 27, 1.6);
        g.fillStyle = '#d9c08a'; g.strokeStyle = LINE; g.lineWidth = 0.9; g.beginPath(); g.ellipse(10.4, fy - 27.6, 4.4, 5.6, 0.3, 0, 6.3); g.fill(); g.stroke(); ln(g, 11.6, fy - 30.6, 21, fy - 29.6, '#8a6b3b', 1); // a bundle on the back
        var D0 = '#958a7b', D1 = '#6f665a';
        [[38, 0, D1], [50, 1, D1], [41, 1, D0], [53, 0, D0]].forEach(function (l) { limb(g, l[0], 44, l[0] + l[1], 54.4, 2, l[2]); disc(g, l[0] + l[1], 55, 1.3, '#1c120a'); });
        g.fillStyle = D0; g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.ellipse(45, 41.4, 9.6, 5, 0, 0, 6.3); g.fill(); g.stroke();
        g.beginPath(); g.moveTo(51.4, 38.6); g.lineTo(55.6, 30.4); g.quadraticCurveTo(58.6, 28.6, 61.4, 33); g.lineTo(60.4, 36.4); g.lineTo(56, 36.6); g.lineTo(54.4, 42.6); g.closePath(); g.fill(); g.stroke();
        blade(g, [[55.4, 30.6], [54.6, 24], [57, 29.6]], D0); blade(g, [[57.4, 30], [58, 24.4], [59.4, 30.6]], D1); disc(g, 58.6, 32.6, 0.7, '#120a06');
        ln(g, 36, 40.6, 33.4, 47, '#2a1a0c', 1.6);
        g.fillStyle = '#d9c08a'; g.beginPath(); g.ellipse(44.4, 33.6, 7.6, 5.4, 0, 0, 6.3); g.fill(); g.stroke(); ln(g, 39, 31, 49.6, 35.4, '#8a6b3b', 0.9); ln(g, 49.6, 31, 39, 35.4, '#8a6b3b', 0.9);
        g.fillStyle = col; g.beginPath(); g.rect(38, 36.4, 12.6, 5); g.fill(); g.stroke(); ln(g, 38, 38.9, 50.6, 38.9, ink, 1);
        blade(g, [[47, 30.6], [48.4, 24.6], [51.4, 24.6], [52.4, 30.6]], '#b8703a'); ln(g, 48, 24.6, 51.8, 24.6, LINE, 1.4); // a water jar
        break;
      case 'worker':
        foot(x - 3); man(g, x - 3, fy, col, ink, { bare: true, key: key });
        shaft(g, x + 2.6, fy - 12, x + 15.6, fy - 46, 1.7);
        blade(g, [[x + 14.6, fy - 47.6], [x + 22.6, fy - 47.4, x + 25, fy - 38], [x + 21, fy - 39.6], [x + 19.6, fy - 43.4, x + 15.4, fy - 44]], BRONZE); ln(g, x + 16.6, fy - 46.4, x + 22.6, fy - 42.6, BRONZE_L, 0.7);
        arm(g, x + 2.6, fy - 29.4, x + 9, fy - 28.6, 2.2); arm(g, x - 8.6, fy - 29.4, x + 4.6, fy - 17.4, 3.6);
        g.fillStyle = '#5a3c20'; g.beginPath(); g.ellipse(x - 17.4, fy - 10.6, 5.4, 3, 0, Math.PI, 0); g.fill(); // earth in the basket
        g.fillStyle = '#c9a86a'; g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 23, fy - 10.4); g.lineTo(x - 11.6, fy - 10.4); g.lineTo(x - 13.4, fy - 1); g.lineTo(x - 21.4, fy - 1); g.closePath(); g.fill(); g.stroke();
        for (i = 0; i < 3; i++) ln(g, x - 22.4 + i * 0.5, fy - 8 + i * 2.6, x - 12.2 - i * 0.5, fy - 8 + i * 2.6, '#8a6b3b', 0.8);
        for (i = 0; i < 3; i++) { g.fillStyle = i === 1 ? '#c08a54' : '#b07a48'; g.strokeStyle = LINE; g.lineWidth = 0.7; g.beginPath(); g.rect(x + 9 + (i === 2 ? 2.6 : i * 5.4), fy - 3.4 - (i === 2 ? 3.2 : 0), 5, 3); g.fill(); g.stroke(); } // mud bricks
        break;
      default: // scout
        foot(x);
        g.fillStyle = col; g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(x - 4, fy - 31); g.quadraticCurveTo(x - 12, fy - 24, x - 16.6, fy - 9.4); g.quadraticCurveTo(x - 9, fy - 13.6, x - 3, fy - 12.4); g.closePath(); g.fill(); g.stroke();
        ln(g, x - 6.6, fy - 26, x - 12.6, fy - 12, ink, 0.9); g.fillStyle = 'rgba(0,0,0,.15)'; g.beginPath(); g.moveTo(x - 4, fy - 31); g.lineTo(x - 3, fy - 12.4); g.lineTo(x - 7.6, fy - 12.6); g.closePath(); g.fill();
        man(g, x, fy, col, ink, { bare: true, key: key });
        g.fillStyle = '#8a5a32'; g.strokeStyle = LINE; g.lineWidth = 0.8; g.beginPath(); g.ellipse(x - 5.4, fy - 16.6, 2.6, 3.6, 0.2, 0, 6.3); g.fill(); g.stroke(); // waterskin
        shaft(g, x + 12.6, fy - 0.5, x + 14.6, fy - 45, 1.4); arm(g, x - 5.6, fy - 29.4, x + 13.4, fy - 24, 4.6);
        arm(g, x + 5.6, fy - 29.4, x + 5.4, fy - 38.6, -3.4); // a hand shading the eyes
    }
  }
  function figure(icon, civ) {
    var key = icon + '|' + civ.key + '|' + civ.color + '|' + civ.ink, c = figCache[key];
    if (!c) {
      c = figCache[key] = mk(256, 256);
      var g = c.getContext('2d'); g.scale(4, 4);
      drawFigure(g, icon, civ);
    }
    return c;
  }
  D.unitFigure = figure;

  function drawToken(g, u, cx, cy, s, civ, count, selected, now) {
    var d = D.UNITS[u.type], size = s * 1.85, k = size / 64;
    var left = cx - size / 2, top = cy + s * 0.6 - 56 * k, baseY = top + 56 * k;
    if (selected) {
      var pulse = 0.5 + 0.5 * Math.sin(now / 160);
      g.strokeStyle = 'rgba(255,255,255,' + (0.6 + 0.4 * pulse) + ')'; g.lineWidth = 2.5;
      g.beginPath(); g.ellipse(cx, baseY, (27 + pulse * 3) * k, (10.5 + pulse * 1.5) * k, 0, 0, 6.3); g.stroke();
    }
    var afloat = d.icon !== 'ship' && D.isWater(u.y * W + u.x) && !D.rt.cityGrid[u.y * W + u.x];
    if (afloat) { // troops at sea ride in a boat
      g.fillStyle = '#5a3b1d'; g.strokeStyle = '#24160a'; g.lineWidth = 1; g.beginPath();
      g.moveTo(cx - 30 * k, baseY - 6 * k); g.quadraticCurveTo(cx, baseY + 16 * k, cx + 30 * k, baseY - 6 * k); g.closePath(); g.fill(); g.stroke();
    }
    g.drawImage(figure(d.icon, civ), left, top, size, size);
    // health
    var frac = u.hp / u.max, bw = 30 * k, bx = cx - bw / 2, by = top + 1 * k;
    g.fillStyle = '#1a1208'; g.fillRect(bx - 1, by - 1, bw + 2, 4.5);
    g.fillStyle = frac > 0.67 ? '#58c44a' : frac > 0.34 ? '#e6c229' : '#d9412b'; g.fillRect(bx, by, bw * frac, 2.5);
    var tag = u.work ? u.work.kind[0].toUpperCase() : u.fort ? 'F' : u.sleep ? 'z' : u.go ? '→' : u.auto ? 'A' : '';
    var r = Math.max(5, 7.5 * k);
    if (tag && s > 14) {
      g.font = 'bold ' + Math.round(r * 1.4) + 'px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#1a1208'; g.beginPath(); g.arc(cx + 23 * k, baseY + 1 * k, r, 0, 6.3); g.fill();
      g.fillStyle = '#f5e7c0'; g.fillText(tag, cx + 23 * k, baseY + 1.5 * k);
    }
    if (count > 1 && s > 14) {
      g.font = 'bold ' + Math.round(r * 1.4) + 'px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#f5e7c0'; g.strokeStyle = '#1a1208'; g.lineWidth = 1; g.beginPath(); g.arc(cx - 23 * k, baseY + 1 * k, r, 0, 6.3); g.fill(); g.stroke();
      g.fillStyle = '#1a1208'; g.fillText(count, cx - 23 * k, baseY + 1.5 * k);
    }
    if (u.vet && s > 14) { g.fillStyle = '#ffd84a'; g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.beginPath(); g.arc(bx + bw + 5 * k, by + 1.5, Math.max(2.2, 3 * k), 0, 6.3); g.fill(); g.stroke(); }
  }

  function topUnit(us, selId, x, y) {
    var best = us[0], bs = -1;
    for (var k = 0; k < us.length; k++) {
      if (us[k].id === selId) return us[k];
      var d = D.UNITS[us[k].type], s = d.d * 10 + d.a + us[k].hp;
      if (s > bs) { bs = s; best = us[k]; }
    }
    return best;
  }

  var groundCache = null, groundFor = null;
  function groundOf(m, x, y, i) {
    var t = m.t[i];
    if (t !== 'hills') return t;
    if (groundFor !== m) { groundFor = m; groundCache = {}; }
    if (groundCache[i]) return groundCache[i];
    var n = { desert: 0, grass: 0, plains: 0 };
    for (var k = 0; k < 8; k++) {
      var xx = x + D.NEIGH[k][0], yy = y + D.NEIGH[k][1];
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      var tt = m.t[yy * W + xx];
      if (tt === 'desert') n.desert++; else if (tt === 'grass' || tt === 'flood' || tt === 'forest') n.grass++; else if (tt === 'plains') n.plains++;
    }
    var r = n.desert >= 4 ? 'desert' : (n.grass >= 4 ? 'grass' : 'hills');
    groundCache[i] = r;
    return r;
  }

  // ------------------------------------------------------------ painted base map
  // The whole land is painted once into one big canvas: every pixel blends the colours of the
  // four nearest tiles along a noise-warped boundary, so there are no square edges, then relief
  // shading, shore bands, grain and small scattered details go on top.
  var BR = 32, baseMap = null, baseFor = null, grainPat = null;
  var LANDCOL = { grass: [122, 160, 82], plains: [178, 164, 96], flood: [96, 158, 72], desert: [222, 198, 142], hills: [158, 147, 98], mount: [134, 127, 114], forest: [84, 128, 64], marsh: [98, 136, 104] };
  var WATERCOL = { sea: [22, 62, 102], coast: [50, 126, 160], lake: [62, 138, 168] };
  function noiseRGB(bw, bh, seed) { // three independent smooth noise fields packed in r, g, b
    var c = mk(bw, bh), g = c.getContext('2d'), r = D.makeRng(seed);
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, bw, bh); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    [[150, 1], [56, 0.5], [22, 0.34], [10, 0.2]].forEach(function (o) {
      var sw = Math.ceil(bw / o[0]) + 2, sh = Math.ceil(bh / o[0]) + 2, sc = mk(sw, sh), sg = sc.getContext('2d'), id = sg.createImageData(sw, sh), d = id.data;
      for (var q = 0; q < d.length; q += 4) { d[q] = r() * 256; d[q + 1] = r() * 256; d[q + 2] = r() * 256; d[q + 3] = 255; }
      sg.putImageData(id, 0, 0);
      g.globalAlpha = o[1]; g.drawImage(sc, -o[0] * r(), -o[0] * r(), sw * o[0], sh * o[0]);
    });
    return g.getImageData(0, 0, bw, bh).data;
  }
  function buildBase(m) {
    var bw = W * BR, bh = H * BR, n = W * H, i, k, x, y;
    var tr = new Float32Array(n), tg = new Float32Array(n), tb = new Float32Array(n), land = new Uint8Array(n), ht = new Float32Array(n);
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = y * W + x; var t = m.t[i], wat = D.TERRAIN[t].water, c = wat ? WATERCOL[t] : LANDCOL[t === 'hills' ? groundOf(m, x, y, i) : t];
      var j = ((hash(x, y) >>> 5) % 13 - 6) * (wat ? 0.5 : 1.1); // every tile a slightly different shade
      tr[i] = c[0] + j; tg[i] = c[1] + j; tb[i] = c[2] + j * 0.6; land[i] = wat ? 0 : 1; ht[i] = t === 'mount' ? 1 : t === 'hills' ? 0.5 : t === 'forest' ? 0.08 : 0;
    }
    var N = noiseRGB(bw, bh, (m.seed || 1) + 77);
    var cv = mk(bw, bh), g = cv.getContext('2d'), img = g.createImageData(bw, bh), d = img.data;
    var hgt = new Float32Array(bw * bh), isL = new Uint8Array(bw * bh), rs = 12345;
    function ss(t) { return t * t * (3 - 2 * t); }
    for (var py = 0; py < bh; py++) for (var px = 0; px < bw; px++) {
      var p = py * bw + px, q = p * 4;
      var nr = (N[q] - 128) / 56, ng = (N[q + 1] - 128) / 56, nb = (N[q + 2] - 128) / 56;
      var u = px / BR - 0.5 + nr * 0.36, v = py / BR - 0.5 + ng * 0.36;
      var ux = Math.floor(u), vy = Math.floor(v), fx = u - ux, fy = v - vy;
      var xa = ux < 0 ? 0 : ux >= W ? W - 1 : ux, xb = ux + 1 < 0 ? 0 : ux + 1 >= W ? W - 1 : ux + 1, ya = vy < 0 ? 0 : vy >= H ? H - 1 : vy, yb = vy + 1 < 0 ? 0 : vy + 1 >= H ? H - 1 : vy + 1;
      var i00 = ya * W + xa, i10 = ya * W + xb, i01 = yb * W + xa, i11 = yb * W + xb;
      var sx = ss(fx), sy = ss(fy);
      var L = land[i00] * (1 - sx) * (1 - sy) + land[i10] * sx * (1 - sy) + land[i01] * (1 - sx) * sy + land[i11] * sx * sy;
      var hh = ht[i00] * (1 - sx) * (1 - sy) + ht[i10] * sx * (1 - sy) + ht[i01] * (1 - sx) * sy + ht[i11] * sx * sy;
      // colour weights: a tighter transition band, so each tile keeps a core of its own colour
      var tx = (fx - 0.5) * 1.7 + 0.5, ty = (fy - 0.5) * 1.7 + 0.5; tx = tx < 0 ? 0 : tx > 1 ? 1 : ss(tx); ty = ty < 0 ? 0 : ty > 1 ? 1 : ss(ty);
      var isLand = L > 0.5 ? 1 : 0; if (!isLand) { tx = sx; ty = sy; } // open water blends across the whole tile
      var w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      if (land[i00] !== isLand) w00 = 0; if (land[i10] !== isLand) w10 = 0; if (land[i01] !== isLand) w01 = 0; if (land[i11] !== isLand) w11 = 0;
      var ws = w00 + w10 + w01 + w11, R, Gc, B;
      if (ws < 1e-4) { var near = fx < 0.5 ? (fy < 0.5 ? [i00, i10, i01, i11] : [i01, i11, i00, i10]) : (fy < 0.5 ? [i10, i00, i11, i01] : [i11, i01, i10, i00]), pick = near[0]; for (k = 0; k < 4; k++) if (land[near[k]] === isLand) { pick = near[k]; break; } R = tr[pick]; Gc = tg[pick]; B = tb[pick]; }
      else { R = (tr[i00] * w00 + tr[i10] * w10 + tr[i01] * w01 + tr[i11] * w11) / ws; Gc = (tg[i00] * w00 + tg[i10] * w10 + tg[i01] * w01 + tg[i11] * w11) / ws; B = (tb[i00] * w00 + tb[i10] * w10 + tb[i01] * w01 + tb[i11] * w11) / ws; }
      rs = (rs * 1664525 + 1013904223) >>> 0; var grain = ((rs >>> 24) - 128) / 128;
      if (isLand) {
        var bch = (0.66 - L) / 0.16; // sandy beach just inside the shore
        if (bch > 0) { if (bch > 1) bch = 1; bch *= 0.6; R += (226 - R) * bch; Gc += (208 - Gc) * bch; B += (160 - B) * bch; }
        var lum = 1 + nb * 0.11 + grain * 0.035; R *= lum; Gc *= lum; B *= lum;
        hgt[p] = hh * (0.75 + nb * 0.55 + nr * 0.35) + nb * 0.012;
      } else {
        var sh = (L - 0.22) / 0.28; // shallows brighten towards the shore, with a thin line of surf
        if (sh > 0) { sh = sh * sh * 0.55; R += (120 - R) * sh; Gc += (200 - Gc) * sh; B += (205 - B) * sh; }
        if (L > 0.455) { var fm = (L - 0.455) / 0.045 * 0.6; R += (240 - R) * fm; Gc += (248 - Gc) * fm; B += (244 - B) * fm; }
        var lw = 1 + nb * 0.08 + grain * 0.02; R *= lw; Gc *= lw; B *= lw;
        hgt[p] = 0;
      }
      isL[p] = isLand; d[q] = R; d[q + 1] = Gc; d[q + 2] = B; d[q + 3] = 255;
    }
    // relief: light from the north-west
    for (py = 1; py < bh - 1; py++) for (px = 1; px < bw - 1; px++) {
      p = py * bw + px; if (!isL[p]) continue;
      var sl = (hgt[p - 1 - bw] - hgt[p + 1 + bw]) * 2 + (hgt[p - 1] - hgt[p + 1]) + (hgt[p - bw] - hgt[p + bw]);
      if (sl === 0) continue;
      var f = 1 - sl * 9; f = f < 0.58 ? 0.58 : f > 1.22 ? 1.22 : f; q = p * 4;
      d[q] *= f; d[q + 1] *= f; d[q + 2] *= f * 0.98;
    }
    g.putImageData(img, 0, 0);
    // small scattered details, placed without regard to tile edges
    var r = D.makeRng((m.seed || 1) + 5);
    function onKind(px, py, wantLand) { px |= 0; py |= 0; return px >= 0 && py >= 0 && px < bw && py < bh && isL[py * bw + px] === wantLand; }
    g.lineCap = 'round';
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      var tt = m.t[y * W + x], cnt = tt === 'sea' ? 2 : tt === 'coast' || tt === 'lake' ? 2 : tt === 'desert' ? 3 : tt === 'plains' ? 9 : tt === 'grass' ? 7 : tt === 'flood' ? 8 : tt === 'marsh' ? 10 : tt === 'hills' ? 4 : 0;
      for (k = 0; k < cnt; k++) {
        var ax = (x - 0.25 + r() * 1.5) * BR, ay = (y - 0.25 + r() * 1.5) * BR, wl = D.TERRAIN[tt].water ? 0 : 1;
        if (!onKind(ax, ay, wl)) continue;
        if (!wl) { if (!onKind(ax + 12, ay, 0) || !onKind(ax - 3, ay, 0)) continue; g.strokeStyle = tt === 'sea' ? 'rgba(120,170,215,.22)' : 'rgba(215,240,245,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(ax + 2.5, ay - 2, ax + 5, ay); g.quadraticCurveTo(ax + 7.5, ay + 2, ax + 10, ay); g.stroke(); }
        else if (tt === 'desert') { g.strokeStyle = 'rgba(150,118,66,.3)'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(ax + 7, ay - 4 - r() * 2, ax + 14 + r() * 5, ay); g.stroke(); g.strokeStyle = 'rgba(255,244,210,.3)'; g.beginPath(); g.moveTo(ax, ay - 1.3); g.quadraticCurveTo(ax + 7, ay - 5.5, ax + 14, ay - 1.3); g.stroke(); }
        else if (tt === 'marsh') { if (k < 4) { g.fillStyle = 'rgba(60,120,140,.5)'; g.beginPath(); g.ellipse(ax, ay, 2.5 + r() * 3.5, 1.2 + r() * 1.2, 0, 0, 6.3); g.fill(); } else { g.strokeStyle = 'rgba(40,70,35,.7)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax - 0.8, ay - 3.5); g.moveTo(ax + 1.5, ay); g.lineTo(ax + 2.2, ay - 3); g.stroke(); } }
        else if (tt === 'flood') { g.strokeStyle = r() < 0.5 ? 'rgba(50,105,40,.35)' : 'rgba(170,205,105,.35)'; g.lineWidth = 1; var an = -0.5 + r() * 0.25, ll = 4 + r() * 5; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + Math.cos(an) * ll, ay + Math.sin(an) * ll); g.stroke(); }
        else if (tt === 'hills') { g.fillStyle = 'rgba(70,62,40,.35)'; g.beginPath(); g.ellipse(ax, ay, 1 + r() * 1.3, 0.8, 0, 0, 6.3); g.fill(); }
        else { // grass, plains: tufts and the odd shrub
          if (r() < 0.22) { g.fillStyle = 'rgba(30,60,25,.3)'; g.beginPath(); g.ellipse(ax + 1, ay + 1, 2.2, 1, 0, 0, 6.3); g.fill(); g.fillStyle = tt === 'plains' ? 'rgba(110,125,60,.85)' : 'rgba(70,115,55,.85)'; g.beginPath(); g.arc(ax, ay - 0.8, 1.7, 0, 6.3); g.fill(); }
          else { g.strokeStyle = tt === 'plains' ? 'rgba(120,105,50,.45)' : 'rgba(60,100,45,.4)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax - 0.6, ay - 2.6); g.moveTo(ax + 1.4, ay); g.lineTo(ax + 2, ay - 2.2); g.stroke(); }
        }
      }
    }
    return cv;
  }
  D.BR = BR;
  D.baseMapOf = function (m) { if (baseFor !== m) { baseFor = m; baseMap = buildBase(m); } return baseMap; };
  var rgbCache = {};
  function rgbOf(hex) { var c = rgbCache[hex]; if (!c) { var v = parseInt(hex.slice(1), 16); c = rgbCache[hex] = [v >> 16 & 255, v >> 8 & 255, v & 255]; } return c; }
  // a pixel-per-tile picture of who owns what, stretched smoothly to tint territory
  function ownerMask(all) {
    var G = D.G, own = D.rt.owner, ex = G.explored;
    if (!V.ownC) { V.ownC = mk(W, H); V.ownG = V.ownC.getContext('2d'); V.ownI = V.ownG.createImageData(W, H); }
    var d = V.ownI.data;
    for (var i = 0, k = 0; i < W * H; i++, k += 4) {
      var o = own[i];
      if (o < 0 || (!all && !ex[i])) { d[k + 3] = 0; continue; }
      var c = rgbOf(G.civs[o].color); d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
    }
    V.ownG.putImageData(V.ownI, 0, 0);
    return V.ownC;
  }
  function grainPattern(g) {
    var c = mk(160, 160), cg = c.getContext('2d'), id = cg.createImageData(160, 160), d = id.data, r = D.makeRng(909);
    for (var q = 0; q < d.length; q += 4) { var v = r(); d[q] = d[q + 1] = d[q + 2] = v < 0.5 ? 0 : 255; d[q + 3] = Math.abs(v - 0.5) * 34; }
    cg.putImageData(id, 0, 0);
    return g.createPattern(c, 'repeat');
  }

  // ------------------------------------------------------------ rivers
  // Each river is resampled once into a dense meandering path (tile units) that widens from source to mouth.
  var riverPaths = null;
  function buildRivers() {
    riverPaths = D.RIVERS.map(function (rv, ri) {
      var c = rv.pts.map(function (q) { return [D.lonToX(q[0]), D.latToY(q[1])]; }), raw = [], j, k;
      function seg(a, b, cpt) { var len = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]) + Math.abs(cpt[0] - a[0]), n = Math.max(2, Math.ceil(len / 0.12)); for (k = raw.length ? 1 : 0; k <= n; k++) { var t = k / n, u = 1 - t; raw.push([u * u * a[0] + 2 * u * t * cpt[0] + t * t * b[0], u * u * a[1] + 2 * u * t * cpt[1] + t * t * b[1]]); } }
      var prev = c[0];
      for (j = 1; j < c.length - 1; j++) { var mid = [(c[j][0] + c[j + 1][0]) / 2, (c[j][1] + c[j + 1][1]) / 2]; seg(prev, mid, c[j]); prev = mid; }
      seg(prev, c[c.length - 1], [(prev[0] + c[c.length - 1][0]) / 2, (prev[1] + c[c.length - 1][1]) / 2]);
      var d = [0]; for (j = 1; j < raw.length; j++) d.push(d[j - 1] + Math.hypot(raw[j][0] - raw[j - 1][0], raw[j][1] - raw[j - 1][1]));
      var total = d[d.length - 1] || 1, branch = ri > 0 && D.RIVERS[ri - 1].name === rv.name, big = total > 20, pts = [];
      for (j = 0; j < raw.length; j++) {
        var a = raw[Math.max(0, j - 1)], b = raw[Math.min(raw.length - 1, j + 1)], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, s = d[j], f = s / total;
        var ends = Math.min(1, s / 1.2, (total - s) / 1.2); // no wiggle where rivers begin, join or reach the sea
        var off = (Math.sin(s * 2.1 + ri * 1.7) * 0.13 + Math.sin(s * 4.7 + ri * 3.1) * 0.06 + Math.sin(s * 0.9 + ri) * 0.07) * ends;
        var w = branch ? 0.085 : (big ? 0.06 + 0.075 * Math.sqrt(f) : 0.05 + 0.04 * f) * (1 + 0.16 * Math.sin(s * 1.3 + ri * 2));
        pts.push([raw[j][0] - dy / L * off, raw[j][1] + dx / L * off, w]);
      }
      return pts;
    });
  }
  // screen = (tile - ox|oy) * px; vw/vh are the size of the target for culling
  D.drawRivers = function (g, ox, oy, px, vw, vh, now) {
    if (!riverPaths) buildRivers();
    var layers = [ // [width factor, extra px, colour, dash]
      [3.4, 0, 'rgba(58,104,48,.16)'], [1, 2.2, '#1f4854'], [1, 0, '#3d8fb9'], [0.62, 0, '#62b6d9'], [0.22, 0, 'rgba(214,242,250,.5)', 1]
    ], CH = 5, mg = px * 0.6;
    g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
    layers.forEach(function (ly, li) {
      if (li === 0 && px < 20) return;
      g.strokeStyle = ly[2];
      if (ly[3]) { if (px < 26) return; g.setLineDash([px * 0.16, px * 0.42]); }
      riverPaths.forEach(function (pts) {
        var CHK = li === 0 ? pts.length : CH; // the translucent bank wash goes down in one stroke so joints do not bead
        for (var s = 0; s < pts.length - 1; s += CHK) {
          var e = Math.min(pts.length - 1, s + CHK), x = (pts[s][0] - ox) * px, y = (pts[s][1] - oy) * px;
          if (li > 0 && (x < -mg * 2 || y < -mg * 2 || x > vw + mg * 2 || y > vh + mg * 2)) continue;
          g.lineWidth = Math.max(li === 2 ? 1.2 : 0.6, (pts[s][2] + pts[e][2]) / 2 * px * ly[0] + ly[1] * Math.min(1, px / 48));
          if (ly[3]) g.lineDashOffset = -s * px * 0.12 - (now ? (now * 0.00042 * px) % (px * 0.58) : 0); // glints run downstream
          g.beginPath(); g.moveTo(x, y);
          for (var k = s + 1; k <= e; k++) g.lineTo((pts[k][0] - ox) * px, (pts[k][1] - oy) * px);
          g.stroke();
        }
      });
    });
    g.setLineDash([]); g.restore();
  };

  // ------------------------------------------------------------ battles
  var BT_IN = 260, BT_RD = 230, BT_OUT = 480;
  function pips(g, cx, y, hp, max, k, flash) {
    var r = Math.max(2.2, 3.4 * k), gap = r * 2.5, x0 = cx - (max - 1) * gap / 2;
    for (var i = 0; i < max; i++) {
      g.beginPath(); g.arc(x0 + i * gap, y, r, 0, 6.3);
      g.fillStyle = i < hp ? (hp > 1 ? '#6fd45a' : '#e8553a') : 'rgba(20,14,8,.75)'; g.fill();
      g.strokeStyle = flash && i === hp ? '#fff' : '#1a1208'; g.lineWidth = flash && i === hp ? 2 : 1; g.stroke();
    }
  }
  function drawBattle(g, e, tm, SX, SY, ts, now, human) {
    var G = D.G, sp = e.sp || 1, t = Math.max(0, tm) * sp, n = e.rounds.length, mine = e.a === human || e.d === human;
    var aCity = !!D.rt.cityGrid[e.fy * W + e.fx], dCity = !!D.rt.cityGrid[e.y * W + e.x];
    var ax = SX(e.fx) + ts / 2 - (aCity ? ts * 0.3 : 0), ay = SY(e.fy) + ts / 2 - (aCity ? ts * 0.12 : 0);
    var dx = SX(e.x) + ts / 2 - (dCity ? ts * 0.3 : 0), dy = SY(e.y) + ts / 2 - (dCity ? ts * 0.12 : 0);
    var vx = dx - ax, vy = dy - ay, L = Math.hypot(vx, vy) || 1, ux = vx / L, uy = vy / L;
    var intro = Math.min(1, t / BT_IN), ein = 1 - (1 - intro) * (1 - intro);
    var pax = ax + vx * 0.1 * ein, pay = ay + vy * 0.1 * ein, pdx = dx, pdy = dy;
    var ah = e.ah, dh = e.dh, aHit = 0, dHit = 0, spark = -1, r, k;
    for (r = 0; r < n; r++) {
      var rt = t - BT_IN - r * BT_RD;
      if (rt < 0) break;
      var ph = Math.min(1, rt / BT_RD), bump = Math.sin(Math.PI * ph), landed = rt >= BT_RD * 0.45;
      if (landed) {
        if (e.rounds[r]) dh--; else ah--;
        if (mine && (e.snd || 0) <= r) { e.snd = r + 1; if (D.audio) D.audio.sfx('hit'); }
      }
      if (ph < 1) {
        if (e.rounds[r]) { pax += vx * 0.26 * bump; pay += vy * 0.26 * bump; if (landed) dHit = 1 - (ph - 0.45) / 0.55; }
        else { pdx -= vx * 0.26 * bump; pdy -= vy * 0.26 * bump; if (landed) aHit = 1 - (ph - 0.45) / 0.55; }
        if (landed) spark = (ph - 0.45) / 0.55;
      }
    }
    var out = Math.max(0, Math.min(1, (t - BT_IN - n * BT_RD) / BT_OUT)), aAlpha = 1, dAlpha = 1;
    if (out > 0) {
      if (e.win) { dAlpha = 1 - out; pdy += out * ts * 0.14; }
      else if (e.back) { ah = 1; pax += (ax - pax) * out; pay += (ay - pay) * out; }
      else { aAlpha = 1 - out; pay += out * ts * 0.14; }
      if (mine && !e.done) { e.done = 1; if (D.audio) D.audio.sfx((e.a === human) === !!e.win ? 'win' : 'lose'); }
    }
    if (aHit > 0) { var sa = Math.sin(now / 14) * ts * 0.035 * aHit; pax += -uy * sa; pay += ux * sa; }
    if (dHit > 0) { var sd = Math.sin(now / 14) * ts * 0.035 * dHit; pdx += -uy * sd; pdy += ux * sd; }
    function one(type, owner, x, y, hp, max, tx, ty, inCity, alpha, hit) {
      var size = ts * (inCity ? 0.4 : 0.56), kk = size * 1.85 / 64, top = y + size * 0.6 - 56 * kk;
      g.globalAlpha = alpha * (hit > 0.55 ? 0.55 : 1);
      drawToken(g, { type: type, hp: Math.max(0, hp), max: max, x: tx, y: ty }, x, y, size, G.civs[owner], 1, false, now);
      if (hit > 0) { g.globalAlpha = alpha * hit * 0.5; g.fillStyle = '#ff3a1c'; g.beginPath(); g.ellipse(x, y + size * 0.1, size * 0.5, size * 0.62, 0, 0, 6.3); g.fill(); }
      g.globalAlpha = alpha; pips(g, x, top - 5 * kk, Math.max(0, hp), max, kk, hit > 0);
      g.globalAlpha = 1;
    }
    var first = pay <= pdy; // the one further up the screen is drawn first
    for (k = 0; k < 2; k++) {
      if ((k === 0) === first) one(e.at, e.a, pax, pay, ah, e.am, e.fx, e.fy, aCity, aAlpha, aHit);
      else one(e.dt, e.d, pdx, pdy, dh, e.dm, e.x, e.y, dCity, dAlpha, dHit);
    }
    if (spark >= 0 && spark < 1) { // the blow: a burst of bronze sparks between them
      var mx = (pax + pdx) / 2, my = (pay + pdy) / 2 - ts * 0.12, rr = ts * (0.1 + spark * 0.16);
      g.globalAlpha = 1 - spark; g.fillStyle = '#fff3b0'; g.strokeStyle = '#d9541e'; g.lineWidth = Math.max(1, ts * 0.03); g.beginPath();
      for (k = 0; k < 14; k++) { var rad = (k % 2 ? 0.45 : 1) * rr, ang = k / 14 * 6.283 + spark * 1.5; g.lineTo(mx + Math.cos(ang) * rad, my + Math.sin(ang) * rad); }
      g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = '#ffe9a0'; g.lineWidth = Math.max(1, ts * 0.02); g.beginPath();
      for (k = 0; k < 6; k++) { var a2 = k * 1.05 + e.aid, r0 = rr * 1.1, r1 = rr * (1.5 + spark * 1.6); g.moveTo(mx + Math.cos(a2) * r0, my + Math.sin(a2) * r0); g.lineTo(mx + Math.cos(a2) * r1, my + Math.sin(a2) * r1); }
      g.stroke(); g.globalAlpha = 1;
    }
  }

  // ------------------------------------------------------------ main render
  // ------------------------------------------------------------ the living map
  // Moving water, drifting cloud, hearth smoke and birds. All of it is decoration drawn over the
  // finished map from a few small repeating textures, so it costs little and changes no game state.
  var LIVE_KEY = 'dawn-of-time-living', live = null, maskFor = null, waterMask = null;
  D.livingMap = function (on) {
    if (on === undefined) {
      if (V.living === undefined) {
        var sv = null; try { sv = localStorage.getItem(LIVE_KEY); } catch (e) {}
        V.living = sv !== null ? sv === '1' : !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      }
      return V.living;
    }
    V.living = !!on; try { localStorage.setItem(LIVE_KEY, on ? '1' : '0'); } catch (e) {}
    return V.living;
  };
  function wrapDraw(size, fn) { for (var oy = -1; oy <= 1; oy++) for (var ox = -1; ox <= 1; ox++) fn(ox * size, oy * size); } // so the texture tiles without a seam
  function blobTex(size, n, r0, r1, seed, rgb, a) {
    var c = mk(size, size), g = c.getContext('2d'), r = D.makeRng(seed);
    for (var k = 0; k < n; k++) {
      var cx = r() * size, cy = r() * size, n2 = 2 + Math.floor(r() * 4);
      for (var q = 0; q < n2; q++) { // a few overlapping puffs make one irregular mass
        var bx = cx + (r() - 0.5) * r1 * 1.6, by = cy + (r() - 0.5) * r1 * 0.8, rad = r0 + r() * (r1 - r0);
        wrapDraw(size, function (ox, oy) {
          var gr = g.createRadialGradient(bx + ox, by + oy, 0, bx + ox, by + oy, rad);
          gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(0.55, 'rgba(' + rgb + ',' + a * 0.55 + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
          g.fillStyle = gr; g.fillRect(bx + ox - rad, by + oy - rad, rad * 2, rad * 2);
        });
      }
    }
    return c;
  }
  function waveTex() { // short pale wavelets, the crests the light catches
    var size = 256, c = mk(size, size), g = c.getContext('2d'), r = D.makeRng(4711);
    g.lineCap = 'round';
    for (var k = 0; k < 120; k++) {
      var x = r() * size, y = r() * size, w = 5 + r() * 11, a = 0.35 + r() * 0.6, lw = 0.8 + r() * 0.9;
      wrapDraw(size, function (ox, oy) {
        g.strokeStyle = 'rgba(232,248,255,' + a + ')'; g.lineWidth = lw;
        g.beginPath(); g.moveTo(x + ox - w, y + oy); g.quadraticCurveTo(x + ox - w * 0.4, y + oy - w * 0.28, x + ox, y + oy); g.quadraticCurveTo(x + ox + w * 0.5, y + oy + w * 0.2, x + ox + w, y + oy - 0.5); g.stroke();
      });
    }
    return c;
  }
  function buildLive(g) {
    live = { wave: g.createPattern(waveTex(), 'repeat'), gate: g.createPattern(blobTex(256, 16, 22, 54, 99, '255,255,255', 0.9), 'repeat'),
      shade: g.createPattern(blobTex(512, 6, 44, 105, 2024, '18,22,44', 0.5), 'repeat'), cloud: g.createPattern(blobTex(512, 6, 44, 105, 2024, '255,255,255', 0.6), 'repeat'),
      c: mk(8, 8) };
    live.g = live.c.getContext('2d');
  }
  function buildWaterMask(m) {
    var c = mk(W, H), g = c.getContext('2d'), id = g.createImageData(W, H), d = id.data, t = m.t;
    function wat(x, y) { return x < 0 || y < 0 || x >= W || y >= H || D.TERRAIN[t[y * W + x]].water; }
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var q = (y * W + x) * 4; d[q] = d[q + 1] = d[q + 2] = 255;
      d[q + 3] = !wat(x, y) ? 0 : (wat(x - 1, y) && wat(x + 1, y) && wat(x, y - 1) && wat(x, y + 1)) ? 255 : 64; // keep the shimmer off the beaches
    }
    g.putImageData(id, 0, 0); return c;
  }
  // fill the whole view with a repeating texture pinned to the world: `tiles` = tiles one repeat covers, (dx, dy) = drift in tiles
  function worldFill(g, pat, size, tiles, dx, dy, ts) {
    var sc = ts * tiles / size, ox = (-V.x / TS + dx) * ts, oy = (-V.y / TS + dy) * ts, per = size * sc;
    ox = ((ox % per) + per) % per - per; oy = ((oy % per) + per) % per - per;
    g.save(); g.translate(ox, oy); g.scale(sc, sc); g.fillStyle = pat; g.fillRect(0, 0, (V.w - ox) / sc + 1, (V.h - oy) / sc + 1); g.restore();
  }
  function drawWater(g, m, ts, now, x0, y0, x1, y1) {
    if (ts < 13) return;
    if (maskFor !== m) { maskFor = m; waterMask = buildWaterMask(m); }
    var c = live.c, lg = live.g, t = now / 1000;
    if (c.width !== Math.ceil(V.w) || c.height !== Math.ceil(V.h)) { c.width = Math.ceil(V.w); c.height = Math.ceil(V.h); }
    lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, c.width, c.height);
    worldFill(lg, live.wave, 256, 5.3, t * 0.05, Math.sin(t * 0.21) * 0.07, ts);           // crests slide slowly east
    lg.globalCompositeOperation = 'destination-in';
    worldFill(lg, live.gate, 256, 7.1, -t * 0.16, t * 0.09, ts);                            // patches of light pass over them, so they come and go
    var fx0 = Math.max(0, x0 - 1), fy0 = Math.max(0, y0 - 1), fx1 = Math.min(W, x1 + 2), fy1 = Math.min(H, y1 + 2);
    lg.imageSmoothingEnabled = true; lg.imageSmoothingQuality = 'high';
    lg.drawImage(waterMask, fx0, fy0, fx1 - fx0, fy1 - fy0, (fx0 * TS - V.x) * V.z, (fy0 * TS - V.y) * V.z, (fx1 - fx0) * ts, (fy1 - fy0) * ts);
    // the mask only covers the map; wipe anything outside it
    lg.globalCompositeOperation = 'source-over';
    g.save(); g.beginPath(); g.rect((fx0 * TS - V.x) * V.z, (fy0 * TS - V.y) * V.z, (fx1 - fx0) * ts, (fy1 - fy0) * ts); g.clip();
    g.globalAlpha = Math.min(0.62, 0.25 + ts / 110); g.drawImage(c, 0, 0); g.restore();
  }
  function drawSmoke(g, c, sx, sy, ts, now) {
    if (ts < 20) return;
    var n = 1 + (c.pop >= 6 ? 1 : 0) + (c.pop >= 12 ? 1 : 0), u = ts / 48, hs = hash(c.x * 31 + 7, c.y * 17 + 3);
    var gust = 0.55 + 0.3 * Math.sin(now / 5200 + c.x * 0.3);
    for (var w = 0; w < n; w++) {
      var bx = sx + [17, 30, 24][w] * u, by = sy + [17, 20, 11][w] * u, per = 3600 + ((hs >> (w * 5)) & 15) * 110;
      for (var q = 0; q < 6; q++) {
        var ph = ((now / per) + q / 6 + (hs & 255) / 255 + w * 0.37) % 1;
        var px = bx + ph * ph * ts * 0.62 * gust + Math.sin(ph * 7 + q * 1.7 + w) * ts * 0.035, py = by - ph * ts * 0.95;
        var a = 0.7 * Math.pow(1 - ph, 0.8) * Math.min(1, ph * 7), sh = Math.round(52 + ph * 150); // dark at the hearth, paling as it thins
        g.fillStyle = 'rgba(' + sh + ',' + (sh - 6) + ',' + (sh - 10) + ',' + a.toFixed(3) + ')';
        g.beginPath(); g.arc(px, py, ts * (0.045 + 0.15 * ph), 0, 6.3); g.fill();
      }
    }
  }
  function drawBirds(g, ts, now, seen) {
    if (ts < 18) return;
    for (var f = 0; f < 4; f++) {
      var per = 64000 + f * 17000, cyc = Math.floor(now / per + f * 0.31), ph = (now / per + f * 0.31) % 1, hs = hash(cyc + 11, f * 97 + 5);
      var dir = hs & 1 ? 1 : -1, yy = 6 + (hs >> 3) % (H - 12), tx = dir > 0 ? -4 + ph * (W + 8) : W + 4 - ph * (W + 8), ty = yy + Math.sin(ph * 9 + f) * 2.2 - ph * ((hs >> 9) % 9 - 4);
      var sx = (tx * TS - V.x) * V.z, sy = (ty * TS - V.y) * V.z;
      if (sx < -80 || sy < -80 || sx > V.w + 80 || sy > V.h + 80 || !seen(Math.round(tx), Math.round(ty))) continue;
      var n = 4 + (hs >> 14) % 4, s = Math.max(2.4, ts * 0.085);
      g.lineCap = 'round'; g.lineJoin = 'round';
      for (var b = 0; b < n; b++) {
        var row = Math.ceil(b / 2), side = b % 2 ? 1 : -1, bx = sx - dir * row * s * 2.3, by = sy + side * row * s * 1.5 + Math.sin(now / 900 + b) * s * 0.3;
        var flap = Math.sin(now / 130 + b * 1.3) * s * 0.55;
        g.strokeStyle = 'rgba(20,14,8,.18)'; g.lineWidth = s * 0.34;                         // shadow on the ground
        g.beginPath(); g.moveTo(bx - s + s * 1.2, by - flap * 0.4 + s * 2.6); g.lineTo(bx + s * 1.2, by + s * 2.6); g.lineTo(bx + s + s * 1.2, by - flap * 0.4 + s * 2.6); g.stroke();
        g.strokeStyle = 'rgba(248,244,232,.92)'; g.lineWidth = s * 0.3;
        g.beginPath(); g.moveTo(bx - s, by - flap); g.quadraticCurveTo(bx - s * 0.4, by - s * 0.25, bx, by); g.quadraticCurveTo(bx + s * 0.4, by - s * 0.25, bx + s, by - flap); g.stroke();
      }
    }
  }
  function drawClouds(g, ts, now, rx, ry, rw, rh) {
    var t = now / 1000, dx = t * 0.2, dy = t * 0.045;
    g.save(); g.beginPath(); g.rect(rx, ry, rw, rh); g.clip();
    g.globalAlpha = 0.27; worldFill(g, live.shade, 512, 17, dx, dy, ts);                     // shadow on the land
    var hi = Math.max(0, Math.min(1, (30 - ts) / 14));                                       // seen from high up, the clouds themselves
    if (hi > 0) { g.globalAlpha = 0.5 * hi; worldFill(g, live.cloud, 512, 17, dx - 0.9, dy - 1.3, ts); }
    g.restore();
  }

  D.render = function () {
    var G = D.G, g = V.ctx;
    if (!G || !g) return;
    var R = D.rt, m = G.map, z = V.z, ts = TS * z, now = performance.now();
    var ex = G.explored, vis = R.visible, own = R.owner, human = G.human, hciv = human >= 0 ? G.civs[human] : null, all = V.reveal || human < 0;
    g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    g.fillStyle = '#0f0c08'; g.fillRect(0, 0, V.w, V.h);
    g.imageSmoothingEnabled = true;
    var x0 = Math.max(0, Math.floor(V.x / TS)), y0 = Math.max(0, Math.floor(V.y / TS));
    var x1 = Math.min(W - 1, Math.floor((V.x + V.w / z) / TS)), y1 = Math.min(H - 1, Math.floor((V.y + V.h / z) / TS) + 1);
    var x, y, i, sx, sy, k;
    function SX(tx) { return Math.round((tx * TS - V.x) * z); }
    function SY(ty) { return Math.round((ty * TS - V.y) * z); }

    // 1. ground: one slice of the painted base map, then a fine grain at screen resolution
    if (baseFor !== m) { baseFor = m; baseMap = buildBase(m); }
    var wx0 = Math.max(0, V.x), wy0 = Math.max(0, V.y), wx1 = Math.min(W * TS, V.x + V.w / z), wy1 = Math.min(H * TS, V.y + V.h / z), bs = BR / TS;
    if (wx1 > wx0 && wy1 > wy0) {
      g.imageSmoothingQuality = 'high';
      g.drawImage(baseMap, wx0 * bs, wy0 * bs, (wx1 - wx0) * bs, (wy1 - wy0) * bs, (wx0 - V.x) * z, (wy0 - V.y) * z, (wx1 - wx0) * z, (wy1 - wy0) * z);
      if (z > 0.6) {
        if (!grainPat) grainPat = grainPattern(g);
        var ox = -((V.x * z) % 160), oy = -((V.y * z) % 160);
        g.save(); g.beginPath(); g.rect((wx0 - V.x) * z, (wy0 - V.y) * z, (wx1 - wx0) * z, (wy1 - wy0) * z); g.clip();
        g.translate(ox, oy); g.fillStyle = grainPat; g.fillRect(-ox - 160, -oy - 160, V.w + 480, V.h + 480); g.restore();
      }
    }

    // 2. moving light on open water, then rivers
    var living = D.livingMap();
    if (living && !live) buildLive(g);
    if (living) drawWater(g, m, ts, now, x0, y0, x1, y1);
    D.drawRivers(g, V.x / TS, V.y / TS, ts, V.w, V.h, living ? now : 0);

    // 3. improvements, roads
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      i = y * W + x;
      if (!all && !ex[i]) continue;
      sx = SX(x); sy = SY(y);
      if (m.irr[i]) {
        g.strokeStyle = 'rgba(120,200,230,.75)'; g.lineWidth = Math.max(1, 1.3 * z); g.beginPath();
        for (k = 1; k <= 3; k++) { g.moveTo(sx + ts * 0.1, sy + ts * k / 4); g.lineTo(sx + ts * 0.9, sy + ts * k / 4); }
        g.moveTo(sx + ts * 0.5, sy + ts * 0.25); g.lineTo(sx + ts * 0.5, sy + ts * 0.75); g.stroke();
      }
    }
    g.strokeStyle = '#7a5a36'; g.lineWidth = Math.max(1.5, 3 * z); g.beginPath();
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      i = y * W + x;
      if (!m.road[i] || (!all && !ex[i])) continue;
      var cx0 = SX(x) + ts / 2, cy0 = SY(y) + ts / 2, any = false;
      for (k = 0; k < 8; k++) {
        var nx = x + D.NEIGH[k][0], ny = y + D.NEIGH[k][1];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || !m.road[ny * W + nx]) continue;
        any = true;
        if (ny * W + nx > i) { g.moveTo(cx0, cy0); g.lineTo(SX(nx) + ts / 2, SY(ny) + ts / 2); }
      }
      if (!any && !R.cityGrid[i]) { g.moveTo(cx0 - ts * 0.2, cy0); g.lineTo(cx0 + ts * 0.2, cy0); }
    }
    g.stroke();

    // 3b. caravan routes that touch the player's cities: a dashed road with goods moving along it
    if (z > 0.34) {
      var rlist = D.routes().list;
      g.lineCap = 'round';
      for (k = 0; k < rlist.length; k++) {
        var rt = rlist[k];
        if (!(all || rt.owner === human || rt.civ === human)) continue;
        var ra = G.cities[rt.from], rb = G.cities[rt.to];
        if (!ra || !rb || (!all && (!ex[ra.y * W + ra.x] || !ex[rb.y * W + rb.x]))) continue;
        var r0x = SX(ra.x) + ts / 2, r0y = SY(ra.y) + ts / 2, r1x = SX(rb.x) + ts / 2, r1y = SY(rb.y) + ts / 2;
        if (Math.max(r0x, r1x) < -200 || Math.min(r0x, r1x) > V.w + 200 || Math.max(r0y, r1y) < -200 || Math.min(r0y, r1y) > V.h + 200) continue;
        var rcx = (r0x + r1x) / 2 - (r1y - r0y) * 0.14, rcy = (r0y + r1y) / 2 + (r1x - r0x) * 0.14, rw = Math.max(1.2, 2.1 * z);
        g.setLineDash([]); g.strokeStyle = 'rgba(30,18,6,.4)'; g.lineWidth = rw + 2; g.beginPath(); g.moveTo(r0x, r0y); g.quadraticCurveTo(rcx, rcy, r1x, r1y); g.stroke();
        g.setLineDash([ts * 0.15, ts * 0.17]); g.lineDashOffset = rt.raided ? 0 : -((now * 0.012 * z) % (ts * 0.32));
        g.strokeStyle = rt.raided ? 'rgba(222,70,44,.95)' : rt.sea ? 'rgba(214,238,248,.9)' : 'rgba(244,208,120,.92)'; g.lineWidth = rw;
        g.beginPath(); g.moveTo(r0x, r0y); g.quadraticCurveTo(rcx, rcy, r1x, r1y); g.stroke(); g.setLineDash([]);
        var mr = Math.max(2.5, ts * 0.085);
        if (rt.raided) { var qx = 0.25 * r0x + 0.5 * rcx + 0.25 * r1x, qy = 0.25 * r0y + 0.5 * rcy + 0.25 * r1y; g.strokeStyle = '#1a0a06'; g.lineWidth = mr * 0.9; g.beginPath(); g.moveTo(qx - mr, qy - mr); g.lineTo(qx + mr, qy + mr); g.moveTo(qx + mr, qy - mr); g.lineTo(qx - mr, qy + mr); g.stroke(); g.strokeStyle = '#ff5a3a'; g.lineWidth = mr * 0.45; g.stroke(); }
        else for (var mk2 = 0; mk2 < 2; mk2++) { // one load going each way
          var tt2 = ((now / (4200 + rt.d * 520)) + rt.from * 0.37) % 1; if (mk2) tt2 = 1 - tt2;
          var u1 = 1 - tt2, gx = u1 * u1 * r0x + 2 * u1 * tt2 * rcx + tt2 * tt2 * r1x, gy = u1 * u1 * r0y + 2 * u1 * tt2 * rcy + tt2 * tt2 * r1y;
          if (rt.sea) { g.fillStyle = '#4a3018'; g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(gx - mr * 1.5, gy); g.quadraticCurveTo(gx, gy + mr * 1.3, gx + mr * 1.5, gy); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#f3e7c8'; g.beginPath(); g.moveTo(gx, gy - mr * 2); g.lineTo(gx + mr * 1.1, gy - mr * 0.3); g.lineTo(gx, gy - mr * 0.3); g.closePath(); g.fill(); g.stroke(); }
          else { g.fillStyle = '#8d8375'; g.strokeStyle = '#1a1208'; g.lineWidth = 0.8; g.beginPath(); g.ellipse(gx, gy, mr * 1.3, mr * 0.8, 0, 0, 6.3); g.fill(); g.stroke(); g.fillStyle = '#e2b24a'; g.beginPath(); g.arc(gx, gy - mr * 0.75, mr * 0.8, 0, 6.3); g.fill(); g.stroke(); }
        }
      }
    }

    // 4. features and resources
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      i = y * W + x;
      if (!all && !ex[i]) continue;
      var t = m.t[i], hv = hash(x, y), f = null;
      sx = SX(x); sy = SY(y);
      if (R.cityGrid[i]) f = null;
      else if (t === 'hills') f = spr.f_hills; else if (t === 'mount') f = spr.f_mount; else if (t === 'forest') f = spr.f_forest;
      else if (t === 'flood' && (hv >> 4) % 5 === 0) f = spr.f_palm;
      if (f) { var fo = ts * (0.1 + ((hv >>> 16) % 5) * 0.025), jx = (((hv >>> 9) % 7) - 3) * ts * 0.035, jy = (((hv >>> 12) % 5) - 2) * ts * 0.03; g.drawImage(f[(hv >>> 2) % 6], sx - fo + jx, sy - ts * 0.5 - fo * 1.5 + jy, ts + fo * 2, (ts + fo * 2) * 1.5); }
      if (m.mine[i]) {
        g.fillStyle = '#2a2018'; g.beginPath(); g.ellipse(sx + ts * 0.7, sy + ts * 0.72, ts * 0.13, ts * 0.11, 0, Math.PI, 0); g.fill();
        g.strokeStyle = '#d7c9a0'; g.lineWidth = Math.max(1, 1.5 * z); g.beginPath(); g.moveTo(sx + ts * 0.6, sy + ts * 0.5); g.lineTo(sx + ts * 0.8, sy + ts * 0.5); g.moveTo(sx + ts * 0.7, sy + ts * 0.5); g.lineTo(sx + ts * 0.7, sy + ts * 0.7); g.stroke();
      }
      var rs = m.res[i];
      if (rs && z > 0.45) {
        var rd = D.RES[rs];
        if (!rd.reveal || all || (hciv && hciv.techs[rd.reveal])) { var rr = ts * 0.44; g.drawImage(resIcon(rs), sx + ts * 0.03, sy + ts * 0.04, rr, rr); }
      }
    }

    // 5. borders: a soft wash of the owner's colour, then an outline with rounded corners
    g.imageSmoothingEnabled = true; g.globalAlpha = 0.2;
    var bx0 = Math.max(0, x0 - 1), by0 = Math.max(0, y0 - 1), bx1 = Math.min(W, x1 + 2), by1 = Math.min(H, y1 + 2);
    g.drawImage(ownerMask(all), bx0, by0, bx1 - bx0, by1 - by0, (bx0 * TS - V.x) * z, (by0 * TS - V.y) * z, (bx1 - bx0) * ts, (by1 - by0) * ts);
    g.globalAlpha = 1; g.lineCap = 'round';
    for (var bp = 0; bp < 2; bp++) for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      i = y * W + x;
      var o = own[i];
      if (o < 0 || (!all && !ex[i])) continue;
      var bL = x === 0 || own[i - 1] !== o, bR = x === W - 1 || own[i + 1] !== o, bT = y === 0 || own[i - W] !== o, bB = y === H - 1 || own[i + W] !== o;
      if (!bL && !bR && !bT && !bB) continue;
      sx = SX(x); sy = SY(y); var ex3 = SX(x + 1), ey3 = SY(y + 1), ins = Math.max(1.5, 2.2 * z), rad = ts * 0.3;
      var A = sx + ins, Bx = ex3 - ins, Cy = sy + ins, Dy = ey3 - ins;
      g.beginPath();
      if (bT) { g.moveTo(bL ? A + rad : sx, Cy); g.lineTo(bR ? Bx - rad : ex3, Cy); if (bR) g.arc(Bx - rad, Cy + rad, rad, -1.5708, 0); }
      if (bR) { g.moveTo(Bx, bT ? Cy + rad : sy); g.lineTo(Bx, bB ? Dy - rad : ey3); if (bB) g.arc(Bx - rad, Dy - rad, rad, 0, 1.5708); }
      if (bB) { g.moveTo(bR ? Bx - rad : ex3, Dy); g.lineTo(bL ? A + rad : sx, Dy); if (bL) g.arc(A + rad, Dy - rad, rad, 1.5708, 3.1416); }
      if (bL) { g.moveTo(A, bB ? Dy - rad : ey3); g.lineTo(A, bT ? Cy + rad : sy); if (bT) g.arc(A + rad, Cy + rad, rad, 3.1416, 4.7124); }
      if (bp === 0) { g.strokeStyle = 'rgba(20,12,4,.55)'; g.lineWidth = Math.max(3, 5 * z); }
      else { g.strokeStyle = G.civs[o].color; g.lineWidth = Math.max(1.5, 2.6 * z); }
      g.stroke();
    }
    if (V.showGrid && z > 0.5) {
      g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 1; g.beginPath();
      for (x = x0; x <= x1 + 1; x++) { g.moveTo(SX(x) + 0.5, SY(y0)); g.lineTo(SX(x) + 0.5, SY(y1 + 1)); }
      for (y = y0; y <= y1 + 1; y++) { g.moveTo(SX(x0), SY(y) + 0.5); g.lineTo(SX(x1 + 1), SY(y) + 0.5); }
      g.stroke();
    }
    if (V.showYields && z > 0.75 && hciv) {
      g.font = 'bold ' + Math.round(10 * z) + 'px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
        i = y * W + x;
        if (!ex[i] || R.cityGrid[i]) continue;
        var yl = D.tileYield(i, hciv, null); sx = SX(x); sy = SY(y);
        g.fillStyle = 'rgba(15,10,5,.6)'; g.fillRect(sx + ts * 0.14, sy + ts * 0.74, ts * 0.72, ts * 0.22);
        g.fillStyle = '#8fe07a'; g.fillText(yl.f, sx + ts * 0.28, sy + ts * 0.86);
        g.fillStyle = '#f0a05a'; g.fillText(yl.p, sx + ts * 0.5, sy + ts * 0.86);
        g.fillStyle = '#f4dc6a'; g.fillText(yl.t, sx + ts * 0.72, sy + ts * 0.86);
      }
    }

    // 6. cities
    var labels = [];
    for (k in G.cities) {
      var c = G.cities[k];
      if (c.x < x0 - 1 || c.x > x1 + 1 || c.y < y0 - 1 || c.y > y1 + 1) continue;
      if (!all && !ex[c.y * W + c.x]) continue;
      drawCity(g, c, SX(c.x), SY(c.y), ts, G.civs[c.owner]);
      labels.push(c);
    }

    // 7. units. Battles were decided the moment the order was given; while one is still being
    // played out on screen, the real units are hidden and stand-ins fight in their place.
    var selU = V.sel ? G.units[V.sel] : null, hid = null;
    for (k = 0; k < R.fx.length; k++) {
      var be = R.fx[k];
      if (be.type !== 'combat' || !be.rounds) continue;
      if (!fxSeen.get(be)) {
        var mine = be.a === human || be.d === human, wait = Math.max(0, (V.battleFree || 0) - now);
        be.sp = mine && wait > 3500 ? 2.2 : 1; // a long queue after a big turn plays faster
        be.dur = (BT_IN + be.rounds.length * BT_RD + BT_OUT) / be.sp;
        be.t0 = mine ? now + wait : now + (k % 4) * 90;
        if (mine) V.battleFree = be.t0 + be.dur;
        fxSeen.set(be, be.t0);
      }
      (hid || (hid = {}))[be.aid] = 1; hid[be.did] = 1;
    }
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      i = y * W + x;
      var us = R.ug[i];
      if (!us || (!all && !vis[i])) continue;
      if (hid) { us = us.filter(function (q) { return !hid[q.id]; }); if (!us.length) continue; }
      var u = topUnit(us, V.sel, x, y), inCity = !!R.cityGrid[i];
      var px = SX(x) + ts / 2, py = SY(y) + ts / 2, size = ts * (inCity ? 0.4 : 0.56);
      var an = V.anims[u.id];
      if (an) {
        var tt = (now - an.t) / 140;
        if (tt >= 1) delete V.anims[u.id];
        else { px += (an.fx - x) * ts * (1 - tt); py += (an.fy - y) * ts * (1 - tt); }
      }
      if (inCity) { px -= ts * 0.3; py -= ts * 0.12; }
      drawToken(g, u, px, py, size, G.civs[u.owner], us.length, selU === u, now);
    }

    // 7b. weather and wildlife pass over everything on the ground
    if (living && wx1 > wx0 && wy1 > wy0) {
      for (k = 0; k < labels.length; k++) if (all || vis[labels[k].y * W + labels[k].x]) drawSmoke(g, labels[k], SX(labels[k].x), SY(labels[k].y), ts, now); // above the garrison
      drawBirds(g, ts, now, function (bx, by) { return all || (bx >= 0 && by >= 0 && bx < W && by < H && ex[by * W + bx]); });
      drawClouds(g, ts, now, (wx0 - V.x) * z, (wy0 - V.y) * z, (wx1 - wx0) * z, (wy1 - wy0) * z);
    }

    // 8. fog: one small mask (a pixel per tile) stretched smoothly over the map, so the edge of
    // the known world and of what is in sight fades softly instead of following tile squares
    if (!all) {
      if (!V.fogC) { V.fogC = mk(W, H); V.fogG = V.fogC.getContext('2d'); V.fogI = V.fogG.createImageData(W, H); }
      var fd = V.fogI.data;
      for (i = 0, k = 0; i < W * H; i++, k += 4) {
        var fa = !ex[i] ? 255 : vis[i] ? 0 : 105;
        if (fa < 150 && ex[i]) { x = i % W; if ((x > 0 && !ex[i - 1]) || (x < W - 1 && !ex[i + 1]) || (i >= W && !ex[i - W]) || (i < W * H - W && !ex[i + W])) fa = 150; }
        fd[k] = 17; fd[k + 1] = 13; fd[k + 2] = 9; fd[k + 3] = fa;
      }
      V.fogG.putImageData(V.fogI, 0, 0);
      var fx0 = Math.max(0, x0 - 1), fy0 = Math.max(0, y0 - 1), fx1 = Math.min(W, x1 + 2), fy1 = Math.min(H, y1 + 2);
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(V.fogC, fx0, fy0, fx1 - fx0, fy1 - fy0, (fx0 * TS - V.x) * z, (fy0 * TS - V.y) * z, (fx1 - fx0) * ts, (fy1 - fy0) * ts);
    }

    // 9. selection, path, hover
    if (selU) {
      sx = SX(selU.x); sy = SY(selU.y);
      g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 2; g.strokeRect(sx + 1, sy + 1, ts - 2, ts - 2);
      var goal = V.path && V.path.length ? V.path : null;
      if (goal) {
        g.fillStyle = 'rgba(255,255,255,.9)'; g.strokeStyle = 'rgba(20,14,6,.7)'; g.lineWidth = 1;
        for (k = 0; k < goal.length; k++) {
          g.beginPath(); g.arc(SX(goal[k].x) + ts / 2, SY(goal[k].y) + ts / 2, (k === goal.length - 1 ? 6 : 3.2) * Math.max(0.6, z), 0, 6.3); g.fill(); g.stroke();
        }
      }
    }
    if (V.hover && V.hover.x >= 0 && V.hover.y >= 0 && V.hover.x < W && V.hover.y < H) {
      g.strokeStyle = 'rgba(255,240,190,.5)'; g.lineWidth = 1.5; g.strokeRect(SX(V.hover.x) + 0.5, SY(V.hover.y) + 0.5, ts - 1, ts - 1);
    }

    // 10. effects
    for (k = R.fx.length - 1; k >= 0; k--) {
      var e = R.fx[k], t0 = fxSeen.get(e);
      if (!t0) { t0 = now; fxSeen.set(e, t0); }
      if (e.type === 'combat' && e.rounds) {
        if (now - t0 > e.dur) { R.fx.splice(k, 1); continue; }
        if (all || vis[e.y * W + e.x] || vis[e.fy * W + e.fx]) drawBattle(g, e, now - t0, SX, SY, ts, now, human);
        continue;
      }
      var age = (now - t0) / 1600;
      if (age > 1) { R.fx.splice(k, 1); continue; }
      if (!all && !vis[e.y * W + e.x]) continue;
      var ccx = SX(e.x) + ts / 2, ccy = SY(e.y) + ts / 2;
      g.globalAlpha = 1 - age;
      if (e.type === 'combat') {
        g.fillStyle = '#ffdf6b'; g.strokeStyle = '#b3260f'; g.lineWidth = 2; g.beginPath();
        for (var a = 0; a < 16; a++) { var rad = (a % 2 ? 0.28 : 0.55) * ts * (0.7 + age * 0.6), ang = a / 16 * 6.283 + age; g.lineTo(ccx + Math.cos(ang) * rad, ccy + Math.sin(ang) * rad); }
        g.closePath(); g.fill(); g.stroke();
      } else if (e.type === 'burn') {
        for (var s2 = 0; s2 < 4; s2++) { g.fillStyle = s2 % 2 ? '#3b332c' : '#e2671e'; g.beginPath(); g.arc(ccx + (s2 - 1.5) * ts * 0.14, ccy - age * ts * (0.5 + s2 * 0.2), ts * (0.1 + age * 0.14), 0, 6.3); g.fill(); }
      }
      g.globalAlpha = 1;
    }

    // 11. city labels
    if (z > 0.38) {
      var fs = Math.max(9, Math.round(11 * Math.min(1.25, Math.max(0.85, z))));
      g.textBaseline = 'middle';
      labels.forEach(function (c2) {
        var civ = G.civs[c2.owner], lx = SX(c2.x) + ts / 2, ly = SY(c2.y) + ts + fs * 0.3;
        g.font = 'bold ' + fs + 'px Georgia';
        var name = c2.name, tw = g.measureText(name).width, bw = fs * 1.5, wAll = tw + bw + 12;
        var hh2 = fs * 1.7, lxa = lx - wAll / 2, rc = fs * 1.05;
        g.fillStyle = 'rgba(0,0,0,.35)'; roundRect(g, lxa + 1, ly - hh2 / 2 + 2, wAll + 4, hh2, hh2 / 2); g.fill();
        var lg = g.createLinearGradient(0, ly - hh2 / 2, 0, ly + hh2 / 2); lg.addColorStop(0, 'rgba(58,38,16,.96)'); lg.addColorStop(1, 'rgba(18,11,4,.96)');
        g.fillStyle = lg; roundRect(g, lxa, ly - hh2 / 2, wAll + 4, hh2, hh2 / 2); g.fill();
        g.strokeStyle = '#d9ab58'; g.lineWidth = 1.2; g.stroke();
        g.fillStyle = civ.color; g.beginPath(); g.arc(lxa + bw / 2, ly, rc, 0, 6.3); g.fill();
        g.strokeStyle = '#f3d68a'; g.lineWidth = 1.6; g.stroke(); g.strokeStyle = 'rgba(20,12,4,.9)'; g.lineWidth = 0.8; g.beginPath(); g.arc(lxa + bw / 2, ly, rc + 1.3, 0, 6.3); g.stroke();
        g.fillStyle = civ.ink; g.textAlign = 'center'; g.fillText(c2.pop, lxa + bw / 2, ly + 0.5);
        g.fillStyle = '#f6e7c2'; g.textAlign = 'left'; g.fillText(name, lxa + bw + 7, ly + 0.5);
        if (c2.owner === human && z > 0.7) {
          g.font = Math.round(fs * 0.85) + 'px Georgia'; g.textAlign = 'center';
          var calc = R.calc[c2.id], txt = D.itemName(c2.prod);
          if (c2.prod && calc && c2.prod.kind !== 'wealth') { var left = D.itemCost(c2, c2.prod) - c2.shields; txt += ' (' + Math.max(1, Math.ceil(left / Math.max(1, calc.shields))) + ')'; }
          g.fillStyle = 'rgba(20,14,6,.6)'; var w2 = g.measureText(txt).width + 8; roundRect(g, lx - w2 / 2, ly + fs * 0.9, w2, fs * 1.25, 3); g.fill();
          g.fillStyle = '#d9c9a0'; g.fillText(txt, lx, ly + fs * 1.55);
        }
      });
    }
  };
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }

  // ------------------------------------------------------------ minimap
  var MINI = { sea: '#1c4870', coast: '#3a86a5', lake: '#3a86a5', grass: '#7da453', plains: '#b3a55c', flood: '#5fae48', desert: '#dcc48b', hills: '#9a8f58', mount: '#7b7567', forest: '#4d7f3c', marsh: '#6d8f6b' };
  var miniBase = null, miniFor = null;
  D.renderMinimap = function (canvas) {
    var G = D.G; if (!G) return;
    var g = canvas.getContext('2d'), cw = canvas.width, ch = canvas.height, px = cw / W, py = ch / H, R = D.rt;
    var all = V.reveal || G.human < 0, ex = G.explored, i, k;
    if (miniFor !== G.map || !miniBase || miniBase.width !== cw) {
      miniFor = G.map; miniBase = mk(cw, ch);
      var mg = miniBase.getContext('2d'); mg.imageSmoothingEnabled = true; mg.imageSmoothingQuality = 'high';
      mg.drawImage(D.baseMapOf(G.map), 0, 0, cw, ch);
    }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(miniBase, 0, 0);
    g.globalAlpha = 0.62; g.drawImage(ownerMask(all), 0, 0, cw, ch); g.globalAlpha = 1;
    if (!all) {
      if (!V.mfC) { V.mfC = mk(W, H); V.mfG = V.mfC.getContext('2d'); V.mfI = V.mfG.createImageData(W, H); }
      var d = V.mfI.data;
      for (i = 0, k = 0; i < W * H; i++, k += 4) { d[k] = 15; d[k + 1] = 11; d[k + 2] = 7; d[k + 3] = ex[i] ? (R.visible[i] ? 0 : 70) : 255; }
      V.mfG.putImageData(V.mfI, 0, 0);
      g.drawImage(V.mfC, 0, 0, cw, ch);
    }
    for (k in G.cities) {
      var c = G.cities[k];
      if (!all && !ex[c.y * W + c.x]) continue;
      var cxm = (c.x + 0.5) * px, cym = (c.y + 0.5) * py, rr = Math.max(2.4, px * (0.62 + Math.min(c.pop, 12) * 0.03));
      g.fillStyle = '#140c04'; g.beginPath(); g.arc(cxm, cym, rr + 1.6, 0, 6.3); g.fill();
      g.fillStyle = '#fff6da'; g.beginPath(); g.arc(cxm, cym, rr + 0.7, 0, 6.3); g.fill();
      g.fillStyle = G.civs[c.owner].color; g.beginPath(); g.arc(cxm, cym, rr - 0.5, 0, 6.3); g.fill();
    }
    if (G.human >= 0 || all) for (k in G.units) {
      var u = G.units[k];
      if (!all && !R.visible[u.y * W + u.x]) continue;
      if (G.civs[u.owner].raider) { g.fillStyle = '#ff3b1f'; g.strokeStyle = '#2a0600'; g.lineWidth = 1; g.beginPath(); g.arc((u.x + 0.5) * px, (u.y + 0.5) * py, Math.max(2, px * 0.5), 0, 6.3); g.fill(); g.stroke(); }
    }
    var vx = V.x / TS * px, vy = V.y / TS * py, vw = V.w / V.z / TS * px, vh = V.h / V.z / TS * py;
    g.strokeStyle = 'rgba(15,9,3,.85)'; g.lineWidth = 4; g.strokeRect(vx, vy, vw, vh);
    g.strokeStyle = '#ffe08a'; g.lineWidth = 1.8; g.strokeRect(vx, vy, vw, vh);
  };

  // ------------------------------------------------------------ story art
  // ------------------------------------------------------------ story illustrations
  // Painted in layers at twice the displayed size: sky, sun and cloud, hazy far hills, the scene itself
  // lit from the sun's side, a dark foreground, then vignette and grain.
  // ------------------------------------------------------------ the title screen skyline
  // Three planes against the sunrise: hazy far hills, a middle distance of monuments catching the light
  // on the side that faces the sun, and a dark near bank with palms either side of the bright river.
  D.drawSkyline = function (canvas) {
    var dpr = Math.min(2, window.devicePixelRatio || 1), w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || Math.round(window.innerHeight * 0.36);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    var g = canvas.getContext('2d'), r = D.makeRng(1177), u = h / 320, cx = w / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.lineJoin = 'round'; g.lineCap = 'round';
    var FAR = '#6b3138', MID = '#2b1218', NEAR = '#0c0609', RIM = 'rgba(255,196,120,', hz = h - 92 * u; // hz: where the middle distance stands
    function lit(x) { return x < cx ? 1 : -1; }                      // which side of a thing faces the sun
    function shape(pts, fill) { g.fillStyle = fill; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]); g.closePath(); g.fill(); }
    function rim(pts, a, lw) { g.strokeStyle = RIM + a + ')'; g.lineWidth = (lw || 1.4) * u; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (var k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]); g.stroke(); }

    // far hills and two distant pyramids, soft with haze
    g.globalAlpha = 0.62;
    var hill = [[0, h]], x;
    for (x = 0; x <= w + 40; x += 40) hill.push([x, hz - (26 + 30 * Math.sin(x / (170 * u) + 1.3) + 16 * Math.sin(x / (61 * u)) + r() * 6) * u * (0.55 + 0.45 * Math.min(1, Math.abs(x - cx) / (w * 0.3)))]);
    hill.push([w, h]); shape(hill, FAR);
    [[0.215, 62], [0.262, 44], [0.9, 50]].forEach(function (p) { var px = w * p[0], ph = p[1] * u; shape([[px - ph * 1.15, hz + 4], [px, hz - ph], [px + ph * 1.15, hz + 4]], FAR); });
    g.globalAlpha = 1;
    var hg = g.createLinearGradient(0, hz - 70 * u, 0, hz + 30 * u); hg.addColorStop(0, 'rgba(255,170,90,0)'); hg.addColorStop(1, 'rgba(255,170,90,.22)');
    g.fillStyle = hg; g.fillRect(0, hz - 70 * u, w, 100 * u);

    // ---- the middle distance
    function pyramid(px, ph) {
      var hw = ph * 1.18, d = lit(px), apex = [px, hz - ph], ridge = [px - d * hw * 0.22, hz + 6];
      shape([[px - hw, hz + 6], apex, [px + hw, hz + 6]], MID);
      shape([apex, [px + d * hw, hz + 6], ridge], 'rgba(214,120,62,.34)');                                   // the sunward face
      g.strokeStyle = 'rgba(255,190,120,.10)'; g.lineWidth = u;
      for (var k = 1; k < 7; k++) { var t = k / 7, y = hz - ph + (ph + 6) * t; g.beginPath(); g.moveTo(px + (ridge[0] - px) * t, y); g.lineTo(px + d * hw * t, y); g.stroke(); } // courses of stone
      rim([apex, [px + d * hw, hz + 6]], 0.55);
      g.fillStyle = RIM + '.9)'; g.beginPath(); g.moveTo(px, hz - ph); g.lineTo(px - 2.2 * u, hz - ph + 5 * u); g.lineTo(px + 2.2 * u, hz - ph + 5 * u); g.fill(); // gilded capstone
    }
    function ziggurat(px, bw, tiers) {
      var d = lit(px), y = hz + 6, wv = bw, th = 30 * u, k;
      for (k = 0; k < tiers; k++) {
        var tw = wv, hh = th * (1 - k * 0.1), bat = 5 * u;                                                // each terrace leans inward
        shape([[px - tw / 2, y], [px - tw / 2 + bat, y - hh], [px + tw / 2 - bat, y - hh], [px + tw / 2, y]], MID);
        shape([[px + d * tw * 0.16, y], [px + d * tw * 0.16, y - hh], [px + d * (tw / 2 - bat), y - hh], [px + d * tw / 2, y]], 'rgba(214,120,62,.22)');
        rim([[px - tw / 2 + bat, y - hh], [px + tw / 2 - bat, y - hh]], 0.42);
        g.fillStyle = 'rgba(8,3,6,.42)'; for (var n = -3; n <= 3; n++) if (n && Math.abs(n) * tw * 0.12 < tw / 2 - bat * 2) g.fillRect(px + n * tw * 0.12 - u, y - hh * 0.82, 2 * u, hh * 0.62); // buttress niches
        y -= hh; wv *= 0.7;
      }
      var sw = bw * 0.1; shape([[px - sw, hz + 6], [px - sw * 0.34, y], [px + sw * 0.34, y], [px + sw, hz + 6]], 'rgba(236,150,84,.30)'); // the great stair
      g.strokeStyle = 'rgba(20,8,10,.5)'; g.lineWidth = u; for (k = 1; k < 14; k++) { var ty = hz + 6 - (hz + 6 - y) * k / 14, tw2 = sw * (1 - 0.66 * k / 14); g.beginPath(); g.moveTo(px - tw2, ty); g.lineTo(px + tw2, ty); g.stroke(); }
      var sh = 24 * u, shw = wv * 0.62;                                                                    // the shrine on top
      shape([[px - shw / 2, y], [px - shw / 2, y - sh], [px + shw / 2, y - sh], [px + shw / 2, y]], MID);
      g.fillStyle = 'rgba(255,196,110,.85)'; g.fillRect(px - 2.6 * u, y - sh * 0.72, 5.2 * u, sh * 0.72);    // its lit doorway
      rim([[px - shw / 2, y - sh], [px + shw / 2, y - sh]], 0.6);
    }
    function temple(px, tw, th) {
      var y = hz + 6, n = 7, cw = tw / (n * 2 - 1), k;
      shape([[px - tw / 2 - 8 * u, y], [px - tw / 2 - 8 * u, y - 7 * u], [px + tw / 2 + 8 * u, y - 7 * u], [px + tw / 2 + 8 * u, y]], MID);       // platform
      for (k = 0; k < n; k++) { var kx = px - tw / 2 + k * cw * 2;
        g.fillStyle = MID; g.fillRect(kx, y - 7 * u - th, cw, th);
        g.fillRect(kx - cw * 0.3, y - 7 * u - th, cw * 1.6, 5 * u);                                         // capital
        g.fillStyle = RIM + '.3)'; g.fillRect(lit(px) > 0 ? kx + cw - 1.6 * u : kx, y - 7 * u - th + 5 * u, 1.6 * u, th - 5 * u); }
      shape([[px - tw / 2 - 7 * u, y - 7 * u - th], [px - tw / 2 - 7 * u, y - 7 * u - th - 15 * u], [px + tw / 2 + 7 * u, y - 7 * u - th - 15 * u], [px + tw / 2 + 7 * u, y - 7 * u - th]], MID); // lintel
      shape([[px - tw / 2 - 10 * u, y - 7 * u - th - 15 * u], [px - tw / 2 - 10 * u, y - 7 * u - th - 20 * u], [px + tw / 2 + 10 * u, y - 7 * u - th - 20 * u], [px + tw / 2 + 10 * u, y - 7 * u - th - 15 * u]], MID); // cornice
      rim([[px - tw / 2 - 10 * u, y - 7 * u - th - 20 * u], [px + tw / 2 + 10 * u, y - 7 * u - th - 20 * u]], 0.55);
    }
    function obelisk(px, oh) { var d = lit(px), b = 5 * u, y = hz + 6;
      shape([[px - b, y], [px - b * 0.6, y - oh], [px, y - oh - 9 * u], [px + b * 0.6, y - oh], [px + b, y]], MID);
      shape([[px, y], [px, y - oh - 9 * u], [px + d * b * 0.6, y - oh], [px + d * b, y]], 'rgba(230,140,74,.36)'); }
    function town(x0, x1, seed) {                                                                           // flat roofs stepping up a low mound, a few lamps lit
      var rr = D.makeRng(seed), y = hz + 6, px = x0;
      while (px < x1) {
        var bw = (16 + rr() * 22) * u, mid = 1 - Math.abs((px - x0) / (x1 - x0) - 0.5) * 2, bh = (12 + rr() * 14 + mid * 22) * u;
        shape([[px, y], [px, y - bh], [px + bw, y - bh], [px + bw, y]], MID);
        if (rr() < 0.55) { g.fillStyle = MID; g.fillRect(px + bw * 0.2, y - bh - 5 * u, bw * 0.34, 5 * u); }  // roof hut
        rim([[px, y - bh], [px + bw, y - bh]], 0.3, 1.1);
        if (rr() < 0.6) { g.fillStyle = 'rgba(255,200,110,' + (0.5 + rr() * 0.4) + ')'; g.fillRect(px + bw * (0.25 + rr() * 0.4), y - bh * (0.45 + rr() * 0.3), 2.4 * u, 3.4 * u); }
        px += bw * (0.86 + rr() * 0.1);
      }
    }
    function wall(x0, x1, wh) {
      var y = hz + 6, k, mw = 9 * u;
      shape([[x0, y], [x0, y - wh], [x1, y - wh], [x1, y]], MID);
      g.fillStyle = MID; for (k = x0; k < x1 - mw * 0.5; k += mw * 1.7) g.fillRect(k, y - wh - 6 * u, mw, 6 * u);                                     // merlons
      [x0 + (x1 - x0) * 0.16, x0 + (x1 - x0) * 0.56, x0 + (x1 - x0) * 0.9].forEach(function (tx, i) { var tw = 30 * u, tt = wh + (i === 1 ? 34 : 22) * u;   // towers; the middle one is the gate
        shape([[tx - tw / 2, y], [tx - tw / 2, y - tt], [tx + tw / 2, y - tt], [tx + tw / 2, y]], MID);
        for (k = -1; k <= 1; k++) g.fillRect(tx + k * tw * 0.36 - 4 * u, y - tt - 6 * u, 8 * u, 6 * u);
        g.fillStyle = 'rgba(214,120,62,.24)'; g.fillRect(lit(tx) > 0 ? tx + tw * 0.1 : tx - tw / 2, y - tt, tw * 0.4, tt); g.fillStyle = MID;
        rim([[tx - tw / 2, y - tt], [tx + tw / 2, y - tt]], 0.4, 1.1);
        if (i === 1) { g.fillStyle = 'rgba(255,190,100,.8)'; g.beginPath(); g.moveTo(tx - 7 * u, y); g.lineTo(tx - 7 * u, y - 20 * u); g.arc(tx, y - 20 * u, 7 * u, Math.PI, 0); g.lineTo(tx + 7 * u, y); g.fill(); g.fillStyle = MID; }
      });
      rim([[x0, y - wh], [x1, y - wh]], 0.25, 1);
    }
    wall(w * 0.0, w * 0.2, 46 * u); town(w * 0.2, w * 0.3, 7);
    ziggurat(w * 0.37, Math.min(w * 0.2, 330 * u), 4);
    obelisk(w * 0.555, 96 * u); obelisk(w * 0.58, 84 * u);
    temple(w * 0.645, Math.min(w * 0.085, 150 * u), 62 * u);
    town(w * 0.705, w * 0.77, 23);
    pyramid(w * 0.93, 96 * u); pyramid(w * 0.835, 150 * u);
    g.fillStyle = MID; g.fillRect(0, hz + 5, w, h);

    // ---- the river: the sunrise lying on the water, narrowing to the horizon between the two banks
    var top = hz + 6, rv = g.createLinearGradient(0, top, 0, h); rv.addColorStop(0, '#ffe9ae'); rv.addColorStop(0.3, '#f5b257'); rv.addColorStop(1, '#a54a30');
    function bank(side) { var pts = [[cx + side * w * 0.035, top]], steps = 14; for (var k = 1; k <= steps; k++) { var t = k / steps; pts.push([cx + side * (w * 0.035 + (w * 0.2) * Math.pow(t, 1.5) + Math.sin(t * 7 + side) * 9 * u * t), top + (h - top) * t]); } return pts; }
    var L = bank(-1), Rb = bank(1);
    shape(L.concat(Rb.slice().reverse()), rv);
    g.save(); g.beginPath(); g.moveTo(L[0][0], L[0][1]); L.forEach(function (p) { g.lineTo(p[0], p[1]); }); Rb.slice().reverse().forEach(function (p) { g.lineTo(p[0], p[1]); }); g.closePath(); g.clip();
    for (var k = 0; k < 46; k++) { var t = r(), y = top + (h - top) * t * t, half = (w * 0.03 + w * 0.2 * Math.pow((y - top) / (h - top), 1.5)), rx = cx + (r() - 0.5) * 2 * half, len = (8 + r() * 46) * u * (0.3 + t);
      g.strokeStyle = r() < 0.5 ? 'rgba(120,40,30,' + (0.18 + r() * 0.2) + ')' : 'rgba(255,246,214,' + (0.25 + r() * 0.4) + ')'; g.lineWidth = (0.8 + t * 1.6) * u; g.beginPath(); g.moveTo(rx - len / 2, y); g.lineTo(rx + len / 2, y); g.stroke(); }
    var gl = g.createLinearGradient(cx - 60 * u, 0, cx + 60 * u, 0); gl.addColorStop(0, 'rgba(255,250,224,0)'); gl.addColorStop(0.5, 'rgba(255,250,224,.3)'); gl.addColorStop(1, 'rgba(255,250,224,0)');
    g.fillStyle = gl; g.fillRect(cx - 60 * u, top, 120 * u, h - top);
    g.restore();
    // a river boat crossing the light
    (function () { var bx = cx + w * 0.045, by = top + (h - top) * 0.36, s2 = 1.15 * u;
      g.fillStyle = NEAR; g.beginPath(); g.moveTo(bx - 34 * s2, by - 3 * s2); g.quadraticCurveTo(bx - 30 * s2, by + 6 * s2, bx - 14 * s2, by + 6 * s2); g.lineTo(bx + 16 * s2, by + 6 * s2); g.quadraticCurveTo(bx + 31 * s2, by + 5 * s2, bx + 36 * s2, by - 9 * s2); g.quadraticCurveTo(bx + 26 * s2, by, bx + 14 * s2, by + 1 * s2); g.lineTo(bx - 16 * s2, by + 1 * s2); g.quadraticCurveTo(bx - 27 * s2, by, bx - 34 * s2, by - 3 * s2); g.fill();
      g.fillRect(bx - 1 * s2, by - 34 * s2, 2 * s2, 36 * s2);
      g.beginPath(); g.moveTo(bx - 17 * s2, by - 33 * s2); g.lineTo(bx + 17 * s2, by - 33 * s2); g.quadraticCurveTo(bx + 14 * s2, by - 20 * s2, bx + 16 * s2, by - 8 * s2); g.lineTo(bx - 16 * s2, by - 8 * s2); g.quadraticCurveTo(bx - 14 * s2, by - 20 * s2, bx - 17 * s2, by - 33 * s2); g.fillStyle = 'rgba(40,14,14,.82)'; g.fill();
      g.strokeStyle = NEAR; g.lineWidth = 1.2 * s2; g.beginPath(); g.moveTo(bx + 24 * s2, by - 4 * s2); g.lineTo(bx + 31 * s2, by + 12 * s2); g.stroke();                       // steering oar
      g.fillStyle = NEAR; g.beginPath(); g.arc(bx + 22 * s2, by - 9 * s2, 2.4 * s2, 0, 6.3); g.fill(); g.fillRect(bx + 20.4 * s2, by - 7 * s2, 3.2 * s2, 8 * s2);                 // steersman
      g.fillStyle = 'rgba(60,20,20,.3)'; g.beginPath(); g.ellipse(bx, by + 11 * s2, 36 * s2, 3 * s2, 0, 0, 6.3); g.fill(); })();

    // ---- the near banks
    function palm(px, base, ph, lean) {
      var tx = px + lean * ph * 0.34, ty = base - ph, k;
      g.strokeStyle = NEAR; g.lineWidth = Math.max(2, ph * 0.045); g.beginPath(); g.moveTo(px, base + 6 * u); g.quadraticCurveTo(px + lean * ph * 0.05, base - ph * 0.55, tx, ty); g.stroke();
      for (k = 0; k < 9; k++) {
        var a = -Math.PI * (0.04 + 0.92 * k / 8) + (r() - 0.5) * 0.16, fl = ph * (0.36 + r() * 0.14), ex = tx + Math.cos(a) * fl, ey = ty + Math.sin(a) * fl * 0.62 + fl * 0.42, mx = tx + Math.cos(a) * fl * 0.55, my = ty + Math.sin(a) * fl * 0.75 - fl * 0.06;
        g.lineWidth = Math.max(1.4, ph * 0.02); g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
        g.lineWidth = Math.max(0.8, ph * 0.009);                                                           // leaflets hanging from the rib
        for (var q = 1; q < 9; q++) { var t = q / 9, i1 = 1 - t, lx = i1 * i1 * tx + 2 * i1 * t * mx + t * t * ex, ly = i1 * i1 * ty + 2 * i1 * t * my + t * t * ey, ll = fl * 0.2 * (1 - Math.abs(t - 0.45) * 1.2);
          g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx - Math.cos(a) * ll * 0.25, ly + ll); g.stroke(); }
      }
      g.fillStyle = NEAR; for (k = 0; k < 4; k++) { g.beginPath(); g.arc(tx + (k - 1.5) * ph * 0.025, ty + ph * 0.035, ph * 0.02, 0, 6.3); g.fill(); } // dates
    }
    function nearBank(side) {
      var edge = side < 0 ? L : Rb, pts = [[side < 0 ? 0 : w, h]], k;
      pts.push([side < 0 ? 0 : w, top + 30 * u]);
      for (k = 1; k <= 10; k++) { var t = k / 10, ex = (side < 0 ? 0 : w) + (edge[5][0] - (side < 0 ? 0 : w)) * t; pts.push([ex, top + (30 + 12 * Math.sin(t * 5 + side) + 16 * t) * u]); }
      for (k = 6; k < edge.length; k++) pts.push([edge[k][0] + side * 3 * u, edge[k][1]]);
      shape(pts, NEAR);
      g.strokeStyle = NEAR; g.lineWidth = 1.5 * u;                                                         // reeds along the water
      for (k = 0; k < 46; k++) { var e = edge[7 + Math.floor(r() * (edge.length - 8))], rx = e[0] + side * r() * 26 * u, rh = (16 + r() * 30) * u, bend = (r() - 0.5) * 12 * u;
        g.beginPath(); g.moveTo(rx, e[1] + 6 * u); g.quadraticCurveTo(rx + bend * 0.3, e[1] - rh * 0.5, rx + bend, e[1] - rh); g.stroke();
        if (r() < 0.4) { g.fillStyle = NEAR; g.beginPath(); g.ellipse(rx + bend, e[1] - rh, 1.8 * u, 5 * u, bend * 0.03, 0, 6.3); g.fill(); } }
    }
    nearBank(-1); nearBank(1);
    [[0.045, 150, 1], [0.105, 118, -1], [0.165, 96, 1], [0.275, 78, -1], [0.72, 84, 1], [0.795, 104, -1], [0.955, 136, -1], [0.99, 100, 1]].forEach(function (p) { palm(w * p[0], top + (44 + r() * 14) * u, p[1] * u, p[2]); });
    // a herdsman and two oxen going down to the water on the left bank
    (function () { var bx = w * 0.225, by = top + 52 * u, s2 = u;
      g.fillStyle = NEAR; [0, 30].forEach(function (o) { var ox = bx + o * s2; g.beginPath(); g.ellipse(ox, by - 12 * s2, 12 * s2, 6.5 * s2, 0, 0, 6.3); g.fill(); g.fillRect(ox - 9 * s2, by - 9 * s2, 2.4 * s2, 11 * s2); g.fillRect(ox + 6 * s2, by - 9 * s2, 2.4 * s2, 11 * s2);
        g.beginPath(); g.ellipse(ox + 14 * s2, by - 14 * s2, 4.6 * s2, 3.6 * s2, 0.4, 0, 6.3); g.fill(); g.strokeStyle = NEAR; g.lineWidth = 1.3 * s2; g.beginPath(); g.moveTo(ox + 13 * s2, by - 17 * s2); g.quadraticCurveTo(ox + 14 * s2, by - 24 * s2, ox + 19 * s2, by - 23 * s2); g.stroke(); });
      var hx = bx - 22 * s2; g.beginPath(); g.arc(hx, by - 24 * s2, 2.8 * s2, 0, 6.3); g.fill(); g.fillRect(hx - 2.4 * s2, by - 21 * s2, 4.8 * s2, 13 * s2); g.fillRect(hx - 2.4 * s2, by - 9 * s2, 1.8 * s2, 10 * s2); g.fillRect(hx + 0.6 * s2, by - 9 * s2, 1.8 * s2, 10 * s2);
      g.strokeStyle = NEAR; g.lineWidth = 1.2 * s2; g.beginPath(); g.moveTo(hx + 5 * s2, by - 30 * s2); g.lineTo(hx + 3 * s2, by + 1 * s2); g.stroke(); })();
    // birds going up the river
    g.strokeStyle = 'rgba(30,10,14,.8)'; g.lineWidth = 1.3 * u;
    for (k = 0; k < 9; k++) { var bx2 = cx - w * 0.1 + k * 17 * u + r() * 8 * u, by2 = hz - (96 + Math.abs(k - 3) * 9 + r() * 6) * u, bs = (4 + r() * 2.5) * u; g.beginPath(); g.moveTo(bx2 - bs, by2 - bs * 0.5); g.quadraticCurveTo(bx2 - bs * 0.4, by2 - bs * 0.6, bx2, by2); g.quadraticCurveTo(bx2 + bs * 0.4, by2 - bs * 0.6, bx2 + bs, by2 - bs * 0.5); g.stroke(); }
  };

  D.drawArt = function (canvas, type, color) {
    var w = 600, h = 190;
    if (canvas.width <= 640) { canvas.width = w * 2; canvas.height = h * 2; }
    var g = canvas.getContext('2d'), k0 = canvas.width / w, r = D.makeRng(type.length * 31 + type.charCodeAt(0)), i, j;
    g.setTransform(k0, 0, 0, k0, 0, 0); g.lineCap = 'round'; g.lineJoin = 'round';
    var PAL = { // sky top, middle, low; sun; near silhouette; ground
      era:     ['#1c2750', '#a2564e', '#f9d37e', '#fff2c4', '#170e09', '#3b2513'],
      emerge:  ['#262a56', '#9c5560', '#f4c878', '#fff0c0', '#170e09', '#3a2412'],
      contact: ['#1d4660', '#78a6a2', '#f3e0aa', '#fffbe0', '#1a1410', '#4a3518'],
      trade:   ['#184a6a', '#62aab2', '#f6e4ae', '#fffbe0', '#14100c', '#3c2c16'],
      wonder:  ['#1f4a80', '#de9c58', '#fdeab0', '#ffffe6', '#1c1209', '#6c4a22'],
      war:     ['#300f0c', '#8c341c', '#e6a24a', '#ffd890', '#120807', '#2a150b'],
      raid:    ['#1d0c0e', '#742a1a', '#de8a3a', '#ffc070', '#0e0706', '#24120a'],
      drought: ['#b0602a', '#e0a258', '#f6e2a4', '#fffdf0', '#2a1608', '#84512a'],
      quake:   ['#211e1c', '#665b4e', '#b6a486', '#e8dcc0', '#0e0b09', '#2c251d'],
      volcano: ['#0c0708', '#44181a', '#bc4420', '#ff9a40', '#070505', '#10151d'],
      eclipse: ['#05081a', '#1c2450', '#7a4a52', '#fff4d8', '#070608', '#16110f'],
      sea:     ['#141c2e', '#5e4240', '#dc8a4c', '#ffc890', '#0a0808', '#121c28'],
      ruin:    ['#1c1626', '#56405a', '#cc9c78', '#ffe0c0', '#100b0c', '#1e1612'],
      end:     ['#07060c', '#261c2a', '#7c5038', '#e8dcd0', '#060405', '#120d0c']
    };
    var p = PAL[type] || PAL.era, ink = p[4], hz = h * 0.7;
    function rgb(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
    function mix(a, b, t) { var x = rgb(a), y = rgb(b); return 'rgb(' + Math.round(x[0] + (y[0] - x[0]) * t) + ',' + Math.round(x[1] + (y[1] - x[1]) * t) + ',' + Math.round(x[2] + (y[2] - x[2]) * t) + ')'; }
    function rgba(c, a) { var x = rgb(c); return 'rgba(' + x[0] + ',' + x[1] + ',' + x[2] + ',' + a + ')'; }
    var night = { end: 1, ruin: 1, sea: 1, volcano: 1, quake: 1, raid: 1, eclipse: 1 }[type];
    var sunX = w * ({ era: 0.5, emerge: 0.3, wonder: 0.62, drought: 0.7, end: 0.78, ruin: 0.2 }[type] || 0.78), sunY = hz - (type === 'drought' ? h * 0.42 : type === 'end' || type === 'ruin' ? h * 0.44 : h * 0.05);
    // sky
    var gr = g.createLinearGradient(0, 0, 0, hz + 6); gr.addColorStop(0, p[0]); gr.addColorStop(0.62, p[1]); gr.addColorStop(1, p[2]);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (night) for (i = 0; i < 90; i++) { g.fillStyle = 'rgba(255,245,225,' + (0.15 + r() * 0.6) + ')'; var sr = r() < 0.12 ? 1 : 0.55; g.beginPath(); g.arc(r() * w, r() * hz * 0.7, sr, 0, 6.3); g.fill(); }
    if (type !== 'volcano' && type !== 'quake' && type !== 'eclipse') { // sun or moon, with its glow
      var moon = type === 'end' || type === 'ruin', sr2 = h * (type === 'drought' ? 0.17 : moon ? 0.085 : 0.19);
      var gl = g.createRadialGradient(sunX, sunY, sr2 * 0.4, sunX, sunY, sr2 * (moon ? 5 : 4.6)); gl.addColorStop(0, rgba(p[3], moon ? 0.4 : 0.75)); gl.addColorStop(0.35, rgba(p[3], moon ? 0.12 : 0.28)); gl.addColorStop(1, rgba(p[3], 0));
      g.fillStyle = gl; g.fillRect(0, 0, w, h);
      if (!moon && type !== 'drought') { g.save(); g.translate(sunX, sunY); g.fillStyle = rgba(p[3], 0.07); for (i = 0; i < 18; i++) { g.rotate(6.283 / 18); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, -w * 0.05); g.lineTo(w, w * 0.05); g.closePath(); g.fill(); } g.restore(); }
      g.fillStyle = p[3]; g.beginPath(); g.arc(sunX, sunY, sr2, 0, 6.3); g.fill();
      if (moon) { g.fillStyle = rgba(p[0], 0.35); g.beginPath(); g.arc(sunX - sr2 * 0.3, sunY - sr2 * 0.2, sr2 * 0.22, 0, 6.3); g.arc(sunX + sr2 * 0.3, sunY + sr2 * 0.35, sr2 * 0.15, 0, 6.3); g.fill(); }
    }
    function clouds(n, y0, y1, col, a) { for (i = 0; i < n; i++) { var cx = r() * w, cy = y0 + r() * (y1 - y0), len = 30 + r() * 90; for (j = 0; j < 5; j++) { g.fillStyle = rgba(col, a * (0.5 + r() * 0.5)); g.beginPath(); g.ellipse(cx + (r() - 0.5) * len, cy + (r() - 0.5) * 5, len * (0.25 + r() * 0.4), 1.5 + r() * 3.2, 0, 0, 6.3); g.fill(); } } }
    function ridge(base, amp, col, seed, f) { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (var x = 0; x <= w; x += 4) { var v = Math.sin(x * 0.011 * f + seed) * 0.5 + Math.sin(x * 0.027 * f + seed * 2.3) * 0.3 + Math.sin(x * 0.071 * f + seed * 5.1) * 0.2; g.lineTo(x, base - amp * (0.5 + 0.5 * v)); } g.lineTo(w, h); g.closePath(); g.fill(); }
    function water(y0, top, bot, glint) {
      var wg = g.createLinearGradient(0, y0, 0, h); wg.addColorStop(0, top); wg.addColorStop(1, bot); g.fillStyle = wg; g.fillRect(0, y0, w, h - y0);
      var n = Math.floor((h - y0) / 2.2);
      for (i = 0; i < n; i++) { var len = (5 + r() * 22) * (1 + i * 0.09), x = sunX + (r() - 0.5) * (8 + i * 5); g.fillStyle = rgba(glint, 0.6 - i * 0.012); g.fillRect(x - len / 2, y0 + 1 + i * 2.2, len, 1.1); }
      for (i = 0; i < 70; i++) { g.fillStyle = rgba(glint, 0.07 + r() * 0.1); var yy = y0 + 2 + r() * (h - y0 - 3); g.fillRect(r() * w, yy, 6 + r() * 20 * (yy - y0) / (h - y0) + 4, 0.8); }
    }
    function palm(x, y, s, col) {
      g.strokeStyle = col; g.lineWidth = 2.1 * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 4 * s, y - 14 * s, x + 2 * s, y - 27 * s); g.stroke();
      g.lineWidth = 1.5 * s;
      for (var q = 0; q < 8; q++) { var a = -Math.PI * (0.02 + q / 7 * 0.96), L = (12 + (q % 3) * 2.5) * s; g.beginPath(); g.moveTo(x + 2 * s, y - 27 * s); g.quadraticCurveTo(x + 2 * s + Math.cos(a) * L * 0.6, y - 27 * s + Math.sin(a) * L * 0.75 - 2 * s, x + 2 * s + Math.cos(a) * L, y - 27 * s + Math.sin(a) * L * 0.45 + 5 * s); g.stroke(); }
    }
    function reeds(x0, x1, y, col, n) { g.strokeStyle = col; for (i = 0; i < n; i++) { var x = x0 + r() * (x1 - x0), ht = 8 + r() * 20, ln = (r() - 0.5) * 8; g.lineWidth = 0.8 + r() * 0.9; g.beginPath(); g.moveTo(x, y + 4); g.quadraticCurveTo(x + ln * 0.3, y - ht * 0.6, x + ln, y - ht); g.stroke(); if (r() < 0.3) { g.fillStyle = col; g.beginPath(); g.ellipse(x + ln, y - ht, 1.1, 3, ln * 0.05, 0, 6.3); g.fill(); } } }
    function litFace(x, y, ww, hh, a) { var lg = g.createLinearGradient(x, 0, x + ww, 0), on = sunX < x + ww / 2; lg.addColorStop(on ? 0 : 1, rgba(p[3], a)); lg.addColorStop(on ? 0.7 : 0.3, rgba(p[3], 0)); lg.addColorStop(on ? 1 : 0, rgba(p[3], 0)); g.fillStyle = lg; g.fillRect(x, y, ww, hh); }
    function zig(cx, base, s, col, glow) { // stepped temple-tower with a stair and a shrine
      for (var q = 0; q < 4; q++) {
        var tw = (124 - q * 27) * s, th = 14.5 * s, x = cx - tw / 2, y = base - (q + 1) * th;
        g.fillStyle = col; g.fillRect(x, y, tw, th + 0.6);
        litFace(x, y, tw, th, 0.3); g.fillStyle = rgba(p[3], 0.45); g.fillRect(x, y, tw, Math.max(0.6, 0.9 * s));
        g.fillStyle = 'rgba(0,0,0,.22)'; for (var b = 1; b < 9 - q * 2; b++) g.fillRect(x + tw * b / (9 - q * 2), y + 2 * s, Math.max(0.5, 0.8 * s), th - 2 * s); // buttresses
      }
      g.fillStyle = rgba(p[3], 0.2); g.beginPath(); g.moveTo(cx - 9 * s, base); g.lineTo(cx - 5 * s, base - 43.5 * s); g.lineTo(cx + 5 * s, base - 43.5 * s); g.lineTo(cx + 9 * s, base); g.closePath(); g.fill();
      g.fillStyle = col; g.fillRect(cx - 9 * s, base - 70 * s, 18 * s, 12.5 * s); litFace(cx - 9 * s, base - 70 * s, 18 * s, 12.5 * s, 0.35);
      g.fillStyle = glow ? '#ffcf70' : 'rgba(0,0,0,.5)'; g.fillRect(cx - 2 * s, base - 65 * s, 4 * s, 7.5 * s);
    }
    function pyramid(cx, base, s, col) {
      var left = sunX < cx, ax = cx + (left ? 14 : -14) * s;
      g.fillStyle = col; g.beginPath(); g.moveTo(cx - 72 * s, base); g.lineTo(cx, base - 84 * s); g.lineTo(cx + 72 * s, base); g.closePath(); g.fill();
      g.fillStyle = rgba(p[3], 0.3); g.beginPath(); g.moveTo(left ? cx - 72 * s : cx + 72 * s, base); g.lineTo(cx, base - 84 * s); g.lineTo(ax, base); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 0.5; for (var q = 1; q < 12; q++) { var yy = base - q * 7 * s, hw = 72 * s * (1 - q / 12); g.beginPath(); g.moveTo(cx - hw, yy); g.lineTo(cx + hw, yy); g.stroke(); }
      g.fillStyle = '#fff6c8'; g.beginPath(); g.moveTo(cx - 5 * s, base - 78 * s); g.lineTo(cx, base - 84 * s); g.lineTo(cx + 5 * s, base - 78 * s); g.closePath(); g.fill();
    }
    function houses(x0, x1, base, col, glow) { var x = x0; while (x < x1) { var ww = 7 + r() * 11, hh = 5 + r() * 13; g.fillStyle = col; g.fillRect(x, base - hh, ww, hh + 1); litFace(x, base - hh, ww, hh, 0.22); g.fillStyle = rgba(p[3], 0.3); g.fillRect(x, base - hh, ww, 0.6); if (glow && r() < 0.6) { g.fillStyle = 'rgba(255,205,110,.9)'; g.fillRect(x + 2 + r() * (ww - 5), base - hh + 2 + r() * (hh - 5), 1.4, 1.8); } x += ww - 1 + (r() < 0.25 ? 3 : 0); } }
    function wall(x0, x1, base, ht, col) { g.fillStyle = col; g.fillRect(x0, base - ht, x1 - x0, ht + 1); for (var x = x0; x < x1; x += 4) g.fillRect(x, base - ht - 2, 2.2, 2.2); for (x = x0; x <= x1; x += (x1 - x0) / 4) { g.fillRect(x - 4, base - ht - 7, 8, ht + 8); for (var c = -4; c < 4; c += 3) g.fillRect(x + c, base - ht - 9, 1.8, 2.2); } litFace(x0, base - ht - 7, x1 - x0, ht + 8, 0.16); }
    function ship(cx, cy, s, col, sail, dir, crew) {
      g.save(); g.translate(cx, cy); g.scale(dir * s, s);
      g.fillStyle = col; g.beginPath(); g.moveTo(-36, -7); g.quadraticCurveTo(0, 13, 34, -7); g.quadraticCurveTo(40, -14, 39, -25); g.lineTo(43, -27); g.lineTo(42, -22); g.quadraticCurveTo(43, -8, 30, -4); g.lineTo(-30, -4); g.quadraticCurveTo(-39, -8, -39, -22); g.lineTo(-36, -22); g.closePath(); g.fill();
      g.strokeStyle = col; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, -4); g.lineTo(0, -44); g.stroke();
      g.lineWidth = 0.7; g.beginPath(); g.moveTo(0, -44); g.lineTo(-34, -8); g.moveTo(0, -44); g.lineTo(34, -8); g.stroke();
      if (sail) { g.fillStyle = sail; g.beginPath(); g.moveTo(-23, -42); g.lineTo(23, -42); g.quadraticCurveTo(27, -28, 19, -15); g.lineTo(-19, -15); g.quadraticCurveTo(-13, -28, -23, -42); g.closePath(); g.fill(); g.fillStyle = 'rgba(0,0,0,.2)'; for (var q = -2; q <= 2; q++) g.fillRect(q * 8 - 1.5, -41, 3, 25); g.fillStyle = col; g.fillRect(-24, -43.5, 48, 1.6); }
      g.lineWidth = 0.8; for (q = -3; q <= 3; q++) { g.beginPath(); g.moveTo(q * 8, -3); g.lineTo(q * 8 - 6, 9); g.stroke(); }
      for (q = -3; q <= 3; q++) { g.fillStyle = col; g.beginPath(); g.arc(q * 8 + 3, -8, 2, 0, 6.3); g.fill(); if (crew) { g.lineWidth = 0.6; for (var f = -2; f <= 2; f++) { g.beginPath(); g.moveTo(q * 8 + 3 + f * 0.7, -9.5); g.lineTo(q * 8 + 3 + f * 1.3, -13); g.stroke(); } } }
      g.restore();
      g.save(); g.globalAlpha = 0.22; g.fillStyle = col; g.beginPath(); g.ellipse(cx, cy + 9 * s, 36 * s, 5 * s, 0, 0, 6.3); g.fill(); g.restore();
    }
    function soldier(x, base, s, col, dir, kind, flag) {
      g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 1.5 * s;
      g.beginPath(); g.moveTo(x - 2 * s, base + 2); g.lineTo(x - 1 * s, base - 9 * s); g.moveTo(x + 2.5 * s, base + 2); g.lineTo(x + 1 * s, base - 9 * s); g.stroke();
      g.fillRect(x - 3 * s, base - 19 * s, 6 * s, 11 * s); g.beginPath(); g.arc(x, base - 22 * s, 2.9 * s, 0, 6.3); g.fill();
      g.beginPath(); g.arc(x + dir * 3.5 * s, base - 13.5 * s, 4.6 * s, 0, 6.3); g.fill(); // shield
      g.fillStyle = rgba(p[3], 0.3); g.beginPath(); g.arc(x + dir * 3.5 * s, base - 13.5 * s, 4.6 * s, sunX < x ? 2 : -1.2, sunX < x ? 4.4 : 1.2); g.fill();
      g.lineWidth = 0.9 * s; g.strokeStyle = col; g.beginPath(); g.moveTo(x - dir * 3 * s, base); g.lineTo(x - dir * 3 * s + dir * 5 * s, base - 40 * s); g.stroke();
      g.fillStyle = col; g.beginPath(); g.moveTo(x + dir * 2 * s, base - 40 * s); g.lineTo(x + dir * 3.2 * s, base - 46 * s); g.lineTo(x + dir * 0.6 * s, base - 41 * s); g.closePath(); g.fill();
      if (kind === 'sea') { g.lineWidth = 0.7 * s; for (var f = -3; f <= 3; f++) { g.beginPath(); g.moveTo(x + f * 0.8 * s, base - 24 * s); g.lineTo(x + f * 1.5 * s, base - 29 * s); g.stroke(); } }
      else if (kind === 'horn') { g.lineWidth = 0.8 * s; g.beginPath(); g.moveTo(x - 2.4 * s, base - 24 * s); g.quadraticCurveTo(x - 5 * s, base - 26 * s, x - 4 * s, base - 29 * s); g.moveTo(x + 2.4 * s, base - 24 * s); g.quadraticCurveTo(x + 5 * s, base - 26 * s, x + 4 * s, base - 29 * s); g.stroke(); }
      if (flag) { g.fillStyle = col; g.fillRect(x - dir * 6 * s, base - 54 * s, 1.1 * s, 54 * s); g.fillStyle = flag; g.beginPath(); g.moveTo(x - dir * 5.5 * s, base - 54 * s); g.lineTo(x - dir * 5.5 * s - dir * 15 * s, base - 51 * s); g.lineTo(x - dir * 5.5 * s - dir * 10 * s, base - 47 * s); g.lineTo(x - dir * 5.5 * s - dir * 15 * s, base - 43 * s); g.lineTo(x - dir * 5.5 * s, base - 42 * s); g.closePath(); g.fill(); }
    }
    function army(x0, n, dx, base, s, col, dir, kind, flag) { for (var q = 0; q < n; q++) soldier(x0 + q * dx + (r() - 0.5) * 2, base + (q % 2) * 2.5 + r() * 2, s * (0.92 + r() * 0.16), col, dir, kind, flag && q % 4 === 1 ? flag : null); }
    function column(cx, base, ht, col, broken) {
      g.fillStyle = col; g.beginPath(); g.moveTo(cx - 7, base); g.lineTo(cx - 6, base - ht);
      if (broken) { g.lineTo(cx - 3, base - ht - 4); g.lineTo(cx, base - ht + 2); g.lineTo(cx + 3, base - ht - 5); } else g.lineTo(cx + 6, base - ht);
      g.lineTo(cx + 6, base - ht); g.lineTo(cx + 7, base); g.closePath(); g.fill();
      g.fillRect(cx - 10, base - 3, 20, 4); if (!broken) { g.fillRect(cx - 10, base - ht - 5, 20, 5); g.fillRect(cx - 12, base - ht - 8, 24, 3); }
      litFace(cx - 7, base - ht, 14, ht, 0.3); g.fillStyle = 'rgba(0,0,0,.2)'; for (var q = -1; q <= 1; q++) g.fillRect(cx + q * 3.4 - 0.4, base - ht + 3, 0.8, ht - 6);
      if (broken) { g.fillStyle = col; g.save(); g.translate(cx + 24, base - 2); g.rotate(1.42); g.fillRect(-6, -20, 12, 22); g.restore(); g.beginPath(); g.ellipse(cx + 48, base, 6, 4, 0.3, 0, 6.3); g.fill(); }
    }
    function smoke(x, y, n, col, a) { for (var q = 0; q < n; q++) { g.fillStyle = rgba(col, a * (1 - q / n) * (0.6 + r() * 0.4)); g.beginPath(); g.arc(x + q * 4 + (r() - 0.5) * (8 + q * 2.5), y - q * 9 - r() * 6, 6 + q * 2.6 + r() * 5, 0, 6.3); g.fill(); } }
    function fire(x, y, s) {
      var fg = g.createRadialGradient(x, y - 6 * s, 1, x, y - 6 * s, 46 * s); fg.addColorStop(0, 'rgba(255,170,60,.6)'); fg.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = fg; g.fillRect(x - 50 * s, y - 56 * s, 100 * s, 70 * s);
      [['#c2381a', 1], ['#f07a20', 0.72], ['#ffd45a', 0.42]].forEach(function (c) { g.fillStyle = c[0]; for (var q = -1; q <= 1; q++) { var fx = x + q * 6 * s * c[1], fh = (22 - Math.abs(q) * 7) * s * c[1]; g.beginPath(); g.moveTo(fx - 5 * s * c[1], y); g.quadraticCurveTo(fx - 6 * s * c[1], y - fh * 0.5, fx + 1 * s, y - fh); g.quadraticCurveTo(fx + 6 * s * c[1], y - fh * 0.45, fx + 5 * s * c[1], y); g.closePath(); g.fill(); } });
    }
    function birds(n, x, y, col) { g.strokeStyle = col; g.lineWidth = 0.8; for (var q = 0; q < n; q++) { var bx = x + q * 11 + r() * 8, by = y + (r() - 0.5) * 16 + q * 1.5, bs = 2.4 + r() * 2; g.beginPath(); g.moveTo(bx - bs, by - bs * 0.5); g.quadraticCurveTo(bx - bs * 0.4, by - bs * 0.7, bx, by); g.quadraticCurveTo(bx + bs * 0.4, by - bs * 0.7, bx + bs, by - bs * 0.5); g.stroke(); } }
    function donkey(x, base, s, col) { g.fillStyle = col; g.strokeStyle = col; g.beginPath(); g.ellipse(x, base - 9 * s, 8 * s, 4 * s, 0, 0, 6.3); g.fill(); g.lineWidth = 1.3 * s; g.beginPath(); [-5, -2, 3, 6].forEach(function (q) { g.moveTo(x + q * s, base - 7 * s); g.lineTo(x + q * s, base + 1); }); g.stroke(); g.beginPath(); g.ellipse(x + 10 * s, base - 13 * s, 3.6 * s, 2.2 * s, -0.6, 0, 6.3); g.fill(); g.lineWidth = 0.9 * s; g.beginPath(); g.moveTo(x + 9 * s, base - 15 * s); g.lineTo(x + 8 * s, base - 20 * s); g.moveTo(x + 10.5 * s, base - 15 * s); g.lineTo(x + 10.5 * s, base - 20 * s); g.stroke(); g.fillRect(x - 5 * s, base - 16 * s, 9 * s, 5 * s); g.beginPath(); g.arc(x - 3 * s, base - 16 * s, 2.5 * s, 0, 6.3); g.arc(x + 2 * s, base - 16.5 * s, 2.8 * s, 0, 6.3); g.fill(); }
    function person(x, base, s, col) { g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 1.4 * s; g.beginPath(); g.moveTo(x - 1.6 * s, base + 1); g.lineTo(x - 0.8 * s, base - 8 * s); g.moveTo(x + 2 * s, base + 1); g.lineTo(x + 0.8 * s, base - 8 * s); g.stroke(); g.beginPath(); g.moveTo(x - 3 * s, base - 7 * s); g.lineTo(x - 2.4 * s, base - 18 * s); g.lineTo(x + 2.4 * s, base - 18 * s); g.lineTo(x + 3.4 * s, base - 7 * s); g.closePath(); g.fill(); g.beginPath(); g.arc(x, base - 21 * s, 2.7 * s, 0, 6.3); g.fill(); }
    function land(col, bump) { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); g.lineTo(0, hz); for (var x = 0; x <= w; x += 20) g.lineTo(x, hz + Math.sin(x * 0.021 + 1) * (bump || 2.5)); g.lineTo(w, h); g.closePath(); g.fill(); var lg = g.createLinearGradient(0, hz, 0, h); lg.addColorStop(0, rgba(p[3], 0.2)); lg.addColorStop(0.5, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = lg; g.fillRect(0, hz - 3, w, h - hz + 3); }
    var far = mix(p[1], ink, 0.3), mid = mix(p[1], ink, 0.6), near = mix(p[1], ink, 0.86), warm = '#ffcf70';

    switch (type) {
      case 'sea':
        clouds(7, 20, hz - 28, p[2], 0.2); ridge(hz + 2, 16, far, 2, 1);
        for (i = 0; i < 5; i++) { g.fillStyle = 'rgba(255,150,60,.8)'; g.beginPath(); g.arc(40 + i * 31 + r() * 10, hz - 3 - r() * 5, 1.1, 0, 6.3); g.fill(); } // watch-fires ashore
        water(hz, mix(p[2], p[5], 0.55), p[5], p[3]);
        ship(w * 0.9, hz + 3, 0.34, mid, mix(mid, p[2], 0.3), -1, true); ship(w * 0.72, hz + 6, 0.48, mid, mix(mid, p[2], 0.3), -1, true); ship(w * 0.42, hz + 5, 0.4, mid, mix(mid, p[2], 0.25), -1, true);
        ship(w * 0.58, hz + 17, 0.8, near, mix(near, '#8a3a2a', 0.5), -1, true); ship(w * 0.2, hz + 30, 1.35, ink, mix(ink, '#9a3a26', 0.55), -1, true);
        break;
      case 'trade':
        clouds(6, 14, hz - 40, '#ffffff', 0.3); ridge(hz + 2, 22, far, 4, 1); water(hz, mix(p[1], '#1c5a70', 0.5), '#123c50', p[3]);
        g.fillStyle = near; g.fillRect(w * 0.7, hz - 5, w * 0.3, h); // the quay and the town behind it
        wall(w * 0.74, w, hz - 5, 13, near); zig(w * 0.9, hz - 18, 0.36, near, true); houses(w * 0.72, w * 0.83, hz - 5, mid, true); palm(w * 0.71, hz - 4, 0.8, ink);
        g.fillStyle = ink; g.fillRect(w * 0.56, hz + 9, w * 0.2, 3); for (i = 0; i < 6; i++) g.fillRect(w * 0.57 + i * 22, hz + 9, 2, 20);
        for (i = 0; i < 5; i++) { g.fillStyle = ink; g.beginPath(); g.ellipse(w * 0.6 + i * 9, hz + 5, 2.6, 4.4, 0, 0, 6.3); g.fill(); g.fillRect(w * 0.6 + i * 9 - 1.2, hz - 1.5, 2.4, 3); } // jars on the dock
        person(w * 0.69, hz + 9, 0.62, ink); person(w * 0.725, hz + 9, 0.6, ink);
        ship(w * 0.2, hz + 4, 0.45, mid, mix(p[2], '#ffffff', 0.4), 1); ship(w * 0.36, hz + 22, 1.2, ink, mix('#d8c090', p[2], 0.3), 1);
        birds(5, w * 0.4, 30, rgba(ink, 0.7));
        break;
      case 'war':
        clouds(8, 12, hz - 30, '#2a0c08', 0.4); ridge(hz + 2, 30, far, 1, 1); ridge(hz + 4, 14, mid, 3, 1.6); land(p[5], 3);
        smoke(w * 0.5, hz - 2, 9, '#c8a078', 0.22); smoke(w * 0.42, hz + 2, 7, '#c8a078', 0.18); // dust where the lines will meet
        army(w * 0.03, 11, 13, hz + 6, 0.62, mid, 1, null, null); army(w * 0.6, 11, 13, hz + 6, 0.62, mid, -1, 'horn', null);
        army(w * 0.0, 9, 21, hz + 26, 1, ink, 1, null, color || '#c9a227'); army(w * 0.62, 9, 21, hz + 26, 1, ink, -1, 'horn', '#7a1e16');
        birds(6, w * 0.38, 26, rgba(ink, 0.8));
        break;
      case 'raid':
        clouds(6, 10, hz - 50, '#2a0c08', 0.4); ridge(hz + 2, 26, far, 5, 1); land(p[5], 3);
        wall(w * 0.5, w * 0.98, hz + 2, 16, near); zig(w * 0.78, hz - 12, 0.62, near, false); houses(w * 0.55, w * 0.68, hz + 2, mid, false); houses(w * 0.87, w * 0.97, hz + 2, mid, false);
        smoke(w * 0.62, hz - 16, 12, '#1a1210', 0.5); smoke(w * 0.8, hz - 50, 12, '#1a1210', 0.5); smoke(w * 0.92, hz - 14, 10, '#1a1210', 0.45);
        fire(w * 0.62, hz - 6, 0.8); fire(w * 0.79, hz - 54, 0.9); fire(w * 0.92, hz - 4, 0.7);
        army(w * 0.02, 10, 22, hz + 28, 1.02, ink, 1, 'horn', null);
        for (i = 0; i < 4; i++) { var tx = w * 0.06 + i * 52; g.fillStyle = '#ffb040'; g.beginPath(); g.arc(tx, hz - 14, 2.6, 0, 6.3); g.fill(); g.fillStyle = 'rgba(255,170,60,.25)'; g.beginPath(); g.arc(tx, hz - 14, 9, 0, 6.3); g.fill(); } // torches
        break;
      case 'drought':
        ridge(hz + 2, 18, mix(p[1], '#8a5a30', 0.5), 2, 0.8); land(p[5], 2);
        g.strokeStyle = 'rgba(50,28,10,.6)'; g.lineWidth = 0.9; // cracked mud, widening toward the viewer
        for (i = 0; i < 46; i++) { var cx0 = r() * w, cy0 = hz + 5 + r() * (h - hz - 8), sc = (cy0 - hz) / (h - hz); g.beginPath(); g.moveTo(cx0, cy0); for (j = 0; j < 3; j++) { cx0 += (r() - 0.5) * 34 * (0.4 + sc); cy0 += (r() - 0.3) * 9 * (0.4 + sc); g.lineTo(cx0, cy0); } g.stroke(); }
        g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.moveTo(w * 0.24, hz + 16); g.quadraticCurveTo(w * 0.235, hz - 20, w * 0.25, hz - 44); g.stroke(); // a dead tree
        g.lineWidth = 1.5; [[-22, -62], [18, -70], [-10, -78], [26, -52], [-28, -42]].forEach(function (b) { g.beginPath(); g.moveTo(w * 0.247, hz - 34 - Math.abs(b[0]) * 0.3); g.quadraticCurveTo(w * 0.247 + b[0] * 0.5, hz + b[1] + 10, w * 0.247 + b[0], hz + b[1]); g.stroke(); });
        g.fillStyle = '#e8dcc0'; g.beginPath(); g.ellipse(w * 0.56, hz + 26, 9, 6, -0.2, 0, 6.3); g.fill(); g.strokeStyle = '#e8dcc0'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(w * 0.56 - 7, hz + 22); g.quadraticCurveTo(w * 0.56 - 17, hz + 14, w * 0.56 - 12, hz + 8); g.moveTo(w * 0.56 + 6, hz + 21); g.quadraticCurveTo(w * 0.56 + 17, hz + 14, w * 0.56 + 13, hz + 7); g.stroke(); // ox skull
        g.fillStyle = ink; g.beginPath(); g.arc(w * 0.56 - 3, hz + 25, 1.6, 0, 6.3); g.arc(w * 0.56 + 3, hz + 24, 1.6, 0, 6.3); g.fill();
        houses(w * 0.78, w * 0.95, hz + 3, mix(p[5], ink, 0.5), false); birds(3, w * 0.42, 34, rgba(ink, 0.8));
        break;
      case 'quake':
        clouds(9, 8, hz - 20, '#0e0c0a', 0.4); ridge(hz + 2, 30, far, 3, 1.2); land(p[5], 4);
        g.save(); g.translate(w * 0.8, hz + 2); g.rotate(0.09); zig(0, 0, 0.72, near, false); g.restore();
        column(w * 0.14, hz + 12, 74, near); column(w * 0.27, hz + 14, 44, near, true); column(w * 0.5, hz + 12, 62, near); column(w * 0.6, hz + 16, 28, near, true);
        smoke(w * 0.3, hz + 6, 8, '#b8a888', 0.25); smoke(w * 0.64, hz + 8, 8, '#b8a888', 0.25); smoke(w * 0.84, hz - 30, 7, '#b8a888', 0.2);
        g.strokeStyle = '#050403'; g.lineWidth = 3.2; g.beginPath(); g.moveTo(w * 0.4, hz + 2); [[0.44, 12], [0.41, 20], [0.47, 30], [0.44, 40], [0.5, 57]].forEach(function (c) { g.lineTo(w * c[0], hz + c[1]); }); g.stroke();
        g.lineWidth = 1.2; g.beginPath(); g.moveTo(w * 0.44, hz + 12); g.lineTo(w * 0.52, hz + 16); g.lineTo(w * 0.56, hz + 26); g.moveTo(w * 0.41, hz + 20); g.lineTo(w * 0.33, hz + 27); g.stroke();
        break;
      case 'volcano':
        var vx = w * 0.56, vy = hz - 54; // the crater
        // the glow of the eruption on the sky, then the ash column: dark billows lit orange from beneath, spreading as it rises
        var vg = g.createRadialGradient(vx, vy, 4, vx, vy, 210); vg.addColorStop(0, 'rgba(255,160,60,.85)'); vg.addColorStop(0.35, 'rgba(230,80,30,.35)'); vg.addColorStop(1, 'rgba(255,90,30,0)'); g.fillStyle = vg; g.fillRect(0, 0, w, h);
        for (i = 0; i < 150; i++) {
          var t = Math.pow(r(), 0.8), py = vy - 6 - t * (vy + 14), spread = 10 + t * t * 250, px = vx + (r() - 0.5) * spread + t * t * 46, pr = 6 + t * 17 + r() * 8;
          var shade = 26 + r() * 22 | 0; g.fillStyle = 'rgba(' + (shade + 14) + ',' + shade + ',' + (shade + 4) + ',' + (0.5 + r() * 0.4) + ')'; g.beginPath(); g.arc(px, py, pr, 0, 6.3); g.fill();
          var under = Math.max(0, 0.7 - t * 1.05); if (under > 0.03) { g.fillStyle = 'rgba(255,' + (96 + r() * 70 | 0) + ',40,' + (under * 0.55) + ')'; g.beginPath(); g.arc(px + 1, py + pr * 0.34, pr * 0.74, 0.15, Math.PI - 0.15); g.fill(); }
          else { g.fillStyle = 'rgba(120,92,96,.13)'; g.beginPath(); g.arc(px - pr * 0.22, py - pr * 0.26, pr * 0.62, 0, 6.3); g.fill(); }
        }
        [[0.7, 10, 1], [0.36, 22, -1]].forEach(function (b) { // lightning inside the ash
          var lx = w * b[0], ly = b[1], q; g.strokeStyle = 'rgba(214,226,255,.24)'; g.lineWidth = 3.4; for (var pass = 0; pass < 2; pass++) { var x2 = lx, y2 = ly, rr = D.makeRng(b[1] * 7); g.beginPath(); g.moveTo(x2, y2);
            for (q = 0; q < 7; q++) { x2 += (rr() - 0.4) * 13 * b[2]; y2 += 6 + rr() * 6; g.lineTo(x2, y2); if (q === 3) { g.moveTo(x2, y2); g.lineTo(x2 - 11 * b[2], y2 + 9); g.moveTo(x2, y2); } } g.stroke(); g.strokeStyle = 'rgba(250,250,255,.92)'; g.lineWidth = 0.9; } });
        // fountain of fire and falling bombs
        var fg = g.createLinearGradient(0, vy - 62, 0, vy + 2); fg.addColorStop(0, 'rgba(255,170,50,0)'); fg.addColorStop(0.5, 'rgba(255,190,70,.85)'); fg.addColorStop(1, '#fff3c0');
        g.fillStyle = fg; g.beginPath(); g.moveTo(vx - 17, vy + 2); g.quadraticCurveTo(vx - 13, vy - 30, vx - 24, vy - 60); g.quadraticCurveTo(vx, vy - 76, vx + 26, vy - 58); g.quadraticCurveTo(vx + 13, vy - 30, vx + 17, vy + 2); g.closePath(); g.fill();
        for (i = 0; i < 26; i++) { var dir = r() < 0.5 ? -1 : 1, reach = 16 + r() * 92, top = 26 + r() * 58, ex = vx + dir * reach, ey = vy + 6 + r() * 50, tt = 0.55 + r() * 0.45;
          g.strokeStyle = 'rgba(255,' + (120 + r() * 80 | 0) + ',50,' + (0.14 + r() * 0.2) + ')'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(vx, vy); g.quadraticCurveTo(vx + dir * reach * 0.5, vy - top, ex, ey); g.stroke();
          var i1 = 1 - tt, bx = i1 * i1 * vx + 2 * i1 * tt * (vx + dir * reach * 0.5) + tt * tt * ex, by = i1 * i1 * vy + 2 * i1 * tt * (vy - top) + tt * tt * ey;
          g.fillStyle = 'rgba(255,' + (190 + r() * 60 | 0) + ',110,.95)'; g.beginPath(); g.arc(bx, by, 0.8 + r() * 1.5, 0, 6.3); g.fill(); }
        for (i = 0; i < 60; i++) { g.fillStyle = 'rgba(255,' + (130 + r() * 110 | 0) + ',60,' + (0.4 + r() * 0.6) + ')'; g.beginPath(); g.arc(vx + (r() - 0.5) * 190, vy - 6 - r() * 110, 0.4 + r() * 1.1, 0, 6.3); g.fill(); }
        // the mountain: a broad cone with a broken rim, ribbed flanks faintly lit by the fire
        var cone = [[w * 0.12, hz + 2], [w * 0.26, hz - 12], [w * 0.38, hz - 24], [vx - 44, vy + 24], [vx - 24, vy + 6], [vx - 17, vy - 3], [vx - 8, vy + 3], [vx + 4, vy + 1], [vx + 12, vy + 4], [vx + 19, vy - 2], [vx + 27, vy + 8], [vx + 52, vy + 28], [w * 0.8, hz - 14], [w * 0.92, hz - 6], [w * 1.0, hz + 2]];
        g.fillStyle = '#0c0708'; g.beginPath(); g.moveTo(cone[0][0], cone[0][1]); cone.forEach(function (c) { g.lineTo(c[0], c[1]); }); g.closePath(); g.fill();
        g.save(); g.clip();
        var cg = g.createRadialGradient(vx, vy, 6, vx, vy, 130); cg.addColorStop(0, 'rgba(255,120,50,.5)'); cg.addColorStop(1, 'rgba(255,120,50,0)'); g.fillStyle = cg; g.fillRect(0, 0, w, h);
        for (i = 0; i < 46; i++) { var a2 = (i / 45 - 0.5) * 2.5, len2 = 60 + r() * 150; g.strokeStyle = i % 2 ? 'rgba(0,0,0,.4)' : 'rgba(255,150,90,.07)'; g.lineWidth = 1 + r() * 2.4; g.beginPath(); g.moveTo(vx + Math.sin(a2) * 10, vy + 6); g.quadraticCurveTo(vx + Math.sin(a2) * len2 * 0.5, vy + len2 * 0.3, vx + Math.sin(a2) * len2 * 1.5, vy + len2 * 0.8); g.stroke(); }
        g.restore();
        [[-6, -70, 0.3, -150, 58, 3.2], [9, 40, 0.34, 104, 58, 3.6], [1, -8, 0.5, -34, 58, 2.6], [15, 82, 0.25, 176, 46, 2]].forEach(function (c) { // rivers of lava, each with its glow
          [[c[5] * 3.4, 'rgba(255,90,20,.2)'], [c[5] * 1.5, 'rgba(255,128,36,.75)'], [c[5] * 0.5, '#ffe9a0']].forEach(function (ly) {
            g.strokeStyle = ly[1]; g.lineWidth = ly[0]; g.beginPath(); g.moveTo(vx + c[0], vy + 3); g.bezierCurveTo(vx + c[0] + c[1] * 0.2, vy + 26, vx + c[1], vy + 58 * c[2], vx + c[3], vy + c[4]); g.stroke(); }); });
        g.fillStyle = '#fff3c0'; g.beginPath(); g.ellipse(vx + 1, vy + 3, 15, 3, 0, 0, 6.3); g.fill();
        // a harbour town on the island's near shore, lamps still burning
        (function () { var rr = D.makeRng(31), x = w * 0.15; while (x < w * 0.31) { var ww = 5 + rr() * 8, hh = 4 + rr() * 9, yb = hz + 2 - (x - w * 0.15) * 0.09; g.fillStyle = '#150b0b'; g.fillRect(x, yb - hh, ww, hh + 2); g.fillStyle = 'rgba(255,150,80,.22)'; g.fillRect(x + ww - 1.2, yb - hh, 1.2, hh); if (rr() < 0.6) { g.fillStyle = 'rgba(255,214,130,.95)'; g.fillRect(x + 1.5 + rr() * (ww - 4), yb - hh * 0.6, 1.3, 1.8); } x += ww + rr() * 2; } })();
        sunX = vx; water(hz, '#4a1c12', p[5], '#ff9a48');
        [[-150, 2.6], [104, 3], [-34, 2.2]].forEach(function (c) { smoke(vx + c[0], hz + 2, 4, '#d9c8c0', 0.15); g.fillStyle = 'rgba(255,170,80,.6)'; g.beginPath(); g.ellipse(vx + c[0], hz + 2, 9, 2, 0, 0, 6.3); g.fill(); }); // steam where the fire meets the sea
        ship(w * 0.1, hz + 30, 0.95, ink, mix(ink, '#7a3420', 0.55), -1, true); ship(w * 0.9, hz + 15, 0.5, ink, mix(ink, '#6a2a1a', 0.5), 1);
        break;
      case 'eclipse':
        var ex0 = w * 0.6, ey0 = hz * 0.38, er = 19;
        var eh = g.createLinearGradient(0, hz - 74, 0, hz + 4); eh.addColorStop(0, 'rgba(226,128,60,0)'); eh.addColorStop(1, 'rgba(240,150,70,.62)'); g.fillStyle = eh; g.fillRect(0, hz - 74, w, 78); // twilight all round the horizon
        var eg = g.createRadialGradient(ex0, ey0, er * 0.9, ex0, ey0, er * 7); eg.addColorStop(0, 'rgba(255,246,224,.6)'); eg.addColorStop(0.2, 'rgba(220,214,255,.2)'); eg.addColorStop(1, 'rgba(180,190,255,0)'); g.fillStyle = eg; g.fillRect(0, 0, w, h);
        g.save(); g.translate(ex0, ey0);                                                     // the corona: long pale streamers
        for (i = 0; i < 44; i++) { var ca = i / 44 * 6.283 + r() * 0.1, cl = er * (1.5 + r() * r() * 3.6), cw = 0.05 + r() * 0.07; g.fillStyle = 'rgba(255,248,236,' + (0.1 + r() * 0.2) + ')'; g.beginPath(); g.moveTo(Math.cos(ca - cw) * er * 0.96, Math.sin(ca - cw) * er * 0.96); g.lineTo(Math.cos(ca) * cl, Math.sin(ca) * cl); g.lineTo(Math.cos(ca + cw) * er * 0.96, Math.sin(ca + cw) * er * 0.96); g.closePath(); g.fill(); }
        g.restore();
        g.strokeStyle = 'rgba(255,252,244,.95)'; g.lineWidth = 1.6; g.beginPath(); g.arc(ex0, ey0, er + 0.6, 0, 6.3); g.stroke();
        g.strokeStyle = 'rgba(255,120,90,.8)'; g.lineWidth = 1; g.beginPath(); g.arc(ex0, ey0, er + 1.6, 3.6, 4.3); g.stroke();   // a red flame at the limb
        g.fillStyle = '#04040a'; g.beginPath(); g.arc(ex0, ey0, er, 0, 6.3); g.fill();
        var bdx = ex0 + Math.cos(-0.75) * er, bdy = ey0 + Math.sin(-0.75) * er, bg2 = g.createRadialGradient(bdx, bdy, 0, bdx, bdy, 13); bg2.addColorStop(0, '#ffffff'); bg2.addColorStop(0.2, 'rgba(255,252,236,.9)'); bg2.addColorStop(1, 'rgba(255,250,230,0)');
        g.fillStyle = bg2; g.beginPath(); g.arc(bdx, bdy, 13, 0, 6.3); g.fill();                                              // the last bead of sunlight
        g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(bdx - 20, bdy); g.lineTo(bdx + 20, bdy); g.moveTo(bdx, bdy - 14); g.lineTo(bdx, bdy + 14); g.stroke();
        ridge(hz + 2, 30, far, 3, 1); ridge(hz + 4, 15, mid, 7, 1.8); land(p[5], 3);
        zig(w * 0.2, hz + 4, 0.92, mid, true);
        wall(w * 0.38, w * 0.56, hz + 6, 13, mid); houses(w * 0.4, w * 0.55, hz + 4, mid, true); houses(w * 0.7, w * 0.98, hz + 6, mid, true);
        palm(w * 0.34, hz + 10, 1.25, near); palm(w * 0.64, hz + 12, 1.5, near); palm(w * 0.67, hz + 12, 1.05, near); palm(w * 0.955, hz + 14, 1.7, near);
        birds(7, w * 0.3, hz - 58, 'rgba(8,6,10,.85)'); birds(5, w * 0.76, hz - 40, 'rgba(8,6,10,.8)');
        g.fillStyle = near; g.beginPath(); g.moveTo(0, h); g.lineTo(0, hz + 30); g.quadraticCurveTo(w * 0.3, hz + 20, w * 0.56, hz + 28); g.quadraticCurveTo(w * 0.8, hz + 34, w, hz + 24); g.lineTo(w, h); g.closePath(); g.fill();
        (function () { var rr = D.makeRng(9); for (var q = 0; q < 30; q++) { var px = w * (0.05 + rr() * 0.9), sc = 0.9 + rr() * 0.5, pb = hz + 30 + rr() * 9; person(px, pb, sc, ink);  // a crowd in the open, faces turned up
          if (rr() < 0.6) { g.strokeStyle = ink; g.lineWidth = 1.2 * sc; var toSun = ex0 > px ? 1 : -1; g.beginPath(); g.moveTo(px, pb - 13 * sc); g.lineTo(px + toSun * 5 * sc, pb - 21 * sc); g.stroke(); } } })();
        break;
      case 'ruin': case 'end':
        clouds(6, 16, hz - 36, p[1], 0.35); ridge(hz + 2, 28, far, 6, 1); ridge(hz + 4, 14, mid, 2, 1.7); land(p[5], 4);
        g.save(); g.globalAlpha = 0.9; zig(w * 0.84, hz + 2, 0.5, mid, false); g.restore();
        g.fillStyle = mid; g.beginPath(); g.moveTo(w * 0.72, hz + 2); g.lineTo(w * 0.76, hz - 12); g.lineTo(w * 0.8, hz - 6); g.lineTo(w * 0.83, hz - 14); g.lineTo(w * 0.9, hz + 2); g.closePath(); g.fill(); // slumped brick
        column(w * 0.14, hz + 14, 62, near, true); column(w * 0.36, hz + 12, 70, near); column(w * 0.46, hz + 12, 70, near); g.fillStyle = near; g.fillRect(w * 0.36 - 13, hz - 71, w * 0.1 + 26, 6); column(w * 0.6, hz + 18, 30, near, true);
        g.fillStyle = ink; g.beginPath(); g.ellipse(w * 0.27, hz + 27, 15, 9, 0.25, 0, 6.3); g.fill(); g.fillStyle = rgba(p[3], 0.25); g.beginPath(); g.ellipse(w * 0.262, hz + 24, 9, 4, 0.25, 3.3, 6); g.fill(); // a fallen head
        g.fillStyle = ink; g.fillRect(w * 0.262, hz + 25, 6, 1.2);
        reeds(0, w, h - 3, ink, 90);
        if (type === 'end') birds(5, w * 0.3, 40, rgba('#000000', 0.8)); else birds(3, w * 0.55, 34, rgba(ink, 0.7));
        break;
      case 'wonder':
        clouds(7, 12, hz - 50, '#ffffff', 0.35); ridge(hz + 2, 16, far, 4, 0.8); land(p[5], 2);
        pyramid(w * 0.82, hz + 2, 0.5, mix(p[5], p[2], 0.35)); pyramid(w * 0.36, hz + 4, 1.15, mix(p[5], ink, 0.35));
        g.fillStyle = mix(p[5], ink, 0.5); g.beginPath(); g.moveTo(w * 0.36 + 82, hz + 4); g.lineTo(w * 0.36 + 40, hz - 44); g.lineTo(w * 0.36 + 46, hz - 44); g.lineTo(w * 0.36 + 124, hz + 4); g.closePath(); g.fill(); // the building ramp
        for (i = 0; i < 7; i++) person(w * 0.36 + 62 + i * 8, hz - 18 + i * 3.4, 0.36, ink);
        g.fillStyle = near; g.beginPath(); g.moveTo(w * 0.64, hz + 6); g.lineTo(w * 0.644, hz - 50); g.lineTo(w * 0.652, hz - 58); g.lineTo(w * 0.66, hz - 50); g.lineTo(w * 0.664, hz + 6); g.closePath(); g.fill(); g.fillStyle = '#fff6c8'; g.beginPath(); g.moveTo(w * 0.646, hz - 52); g.lineTo(w * 0.652, hz - 58); g.lineTo(w * 0.658, hz - 52); g.closePath(); g.fill(); // obelisk
        palm(w * 0.06, hz + 20, 1.5, ink); palm(w * 0.12, hz + 24, 1.1, ink); palm(w * 0.95, hz + 22, 1.3, ink);
        for (i = 0; i < 5; i++) person(w * 0.6 + i * 16 + r() * 5, hz + 24 + r() * 6, 0.8, ink);
        birds(5, w * 0.12, 36, rgba(ink, 0.6));
        break;
      case 'contact':
        clouds(6, 12, hz - 44, '#ffffff', 0.4); ridge(hz + 2, 34, far, 1, 0.9); ridge(hz + 4, 16, mid, 4, 1.5); land(p[5], 3);
        [0.1, 0.17].forEach(function (tx, q) { g.fillStyle = near; g.beginPath(); g.moveTo(w * tx - 16, hz + 10); g.lineTo(w * tx, hz - 12 + q * 4); g.lineTo(w * tx + 16, hz + 10); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,205,110,.8)'; g.beginPath(); g.moveTo(w * tx - 3, hz + 10); g.lineTo(w * tx, hz + 1); g.lineTo(w * tx + 3, hz + 10); g.closePath(); g.fill(); }); // tents
        army(w * 0.24, 3, 18, hz + 24, 1, ink, 1, null, '#e8d9b0'); army(w * 0.62, 3, 18, hz + 24, 1, ink, -1, 'horn', color || '#c33');
        person(w * 0.455, hz + 26, 1.05, ink); person(w * 0.535, hz + 26, 1.05, ink); // the envoys
        g.fillStyle = warm; g.beginPath(); g.ellipse(w * 0.495, hz + 14, 3, 4.5, 0, 0, 6.3); g.fill(); g.fillStyle = ink; g.fillRect(w * 0.495 - 1.2, hz + 8, 2.4, 2.6); // a gift between them
        donkey(w * 0.86, hz + 24, 1.25, ink); donkey(w * 0.93, hz + 20, 1.05, near); palm(w * 0.04, hz + 16, 1.2, ink);
        break;
      case 'emerge':
        clouds(6, 14, hz - 50, p[2], 0.3); ridge(hz + 2, 36, far, 5, 0.8); ridge(hz + 6, 20, mid, 1, 1.4); land(p[5], 3);
        g.fillStyle = near; g.beginPath(); g.moveTo(w * 0.3, hz + 8); g.quadraticCurveTo(w * 0.5, hz - 24, w * 0.74, hz + 8); g.closePath(); g.fill(); // the citadel mound
        wall(w * 0.38, w * 0.66, hz - 8, 12, near); houses(w * 0.4, w * 0.64, hz - 8, mid, true); zig(w * 0.52, hz - 18, 0.5, near, true);
        g.fillStyle = ink; g.fillRect(w * 0.52 - 0.8, hz - 86, 1.6, 36); g.fillStyle = color || '#c33'; g.beginPath(); g.moveTo(w * 0.52 + 1, hz - 86); g.lineTo(w * 0.52 + 30, hz - 82); g.lineTo(w * 0.52 + 22, hz - 76); g.lineTo(w * 0.52 + 30, hz - 70); g.lineTo(w * 0.52 + 1, hz - 68); g.closePath(); g.fill();
        army(w * 0.04, 6, 19, hz + 26, 0.95, ink, 1, null, color || '#c33'); army(w * 0.76, 5, 19, hz + 26, 0.95, ink, -1, null, null);
        palm(w * 0.3, hz + 10, 0.9, near); palm(w * 0.72, hz + 12, 1, near);
        break;
      default: // era: dawn over the river and the first cities
        clouds(8, 14, hz - 44, p[2], 0.3); ridge(hz + 2, 34, far, 2, 0.8); ridge(hz + 4, 18, mid, 5, 1.5);
        land(p[5], 2);
        g.save(); g.beginPath(); g.moveTo(w * 0.44, hz + 1); g.quadraticCurveTo(w * 0.52, hz + 16, w * 0.3, hz + 30); g.lineTo(w * 0.1, h); g.lineTo(w * 0.86, h); g.quadraticCurveTo(w * 0.6, hz + 20, w * 0.56, hz + 1); g.closePath(); g.clip(); water(hz, mix(p[2], '#5a7a9a', 0.35), '#24405a', p[3]); g.restore(); // the river running to the sun
        houses(w * 0.04, w * 0.3, hz + 3, near, true); zig(w * 0.2, hz - 4, 0.62, near, true);
        houses(w * 0.64, w * 0.98, hz + 3, near, true); zig(w * 0.8, hz - 2, 0.9, near, true); wall(w * 0.62, w, hz + 4, 7, near);
        palm(w * 0.34, hz + 9, 1, near); palm(w * 0.385, hz + 12, 1.25, ink); palm(w * 0.6, hz + 10, 1.1, near); palm(w * 0.66, hz + 16, 1.4, ink); palm(w * 0.02, hz + 18, 1.5, ink);
        g.fillStyle = ink; g.beginPath(); g.moveTo(w * 0.47, hz + 30); g.quadraticCurveTo(w * 0.5, hz + 37, w * 0.56, hz + 29); g.lineTo(w * 0.57, hz + 25); g.lineTo(w * 0.555, hz + 29.5); g.lineTo(w * 0.48, hz + 30.5); g.lineTo(w * 0.465, hz + 26); g.closePath(); g.fill(); person(w * 0.535, hz + 28, 0.55, ink); // a reed boat
        g.strokeStyle = ink; g.lineWidth = 0.8; g.beginPath(); g.moveTo(w * 0.542, hz + 20); g.lineTo(w * 0.56, hz + 40); g.stroke();
        reeds(0, w * 0.3, h - 2, ink, 60); reeds(w * 0.72, w, h - 2, ink, 60);
        birds(6, w * 0.6, 34, rgba(ink, 0.65));
    }
    // vignette, grain, frame
    var vn = g.createRadialGradient(w / 2, h * 0.5, h * 0.5, w / 2, h * 0.5, w * 0.62); vn.addColorStop(0, 'rgba(0,0,0,0)'); vn.addColorStop(1, 'rgba(8,4,2,.6)'); g.fillStyle = vn; g.fillRect(0, 0, w, h);
    for (i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? 'rgba(255,240,210,.045)' : 'rgba(0,0,0,.06)'; g.fillRect(r() * w, r() * h, 0.7, 0.7); }
    g.strokeStyle = 'rgba(20,12,4,.6)'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
  };
})(window.DOT = window.DOT || {});
