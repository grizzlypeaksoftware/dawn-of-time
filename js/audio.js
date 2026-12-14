/* Dawn of Time — sound. Everything is synthesised with the Web Audio API: no audio files.
   A generative score (lyre, reed pipe, frame drum, drone) whose mode and pace follow the age,
   and short effects hooked onto game events. */
(function () {
  'use strict';
  var D = window.DOT, A = D.audio = {};
  var KEY = 'dawn-of-time-audio', S = { music: 0.55, sfx: 0.7, mute: false };
  try { var sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv) { S.music = +sv.music; S.sfx = +sv.sfx; S.mute = !!sv.mute; } } catch (e) {}
  if (!(S.music >= 0 && S.music <= 1)) S.music = 0.55;
  if (!(S.sfx >= 0 && S.sfx <= 1)) S.sfx = 0.7;
  var ctx = null, master, musicBus, sfxBus, verbIn, noiseBuf, meter;
  function rnd() { return Math.random(); }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }

  // ------------------------------------------------------------ engine
  function init() {
    if (ctx) return true;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { ctx = new AC(); } catch (e) { ctx = null; return false; }
    var comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(ctx.destination);
    master = ctx.createGain(); master.connect(comp);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter);
    musicBus = ctx.createGain(); musicBus.connect(master);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    // a stone hall: generated impulse response
    var len = Math.floor(ctx.sampleRate * 2.8), ir = ctx.createBuffer(2, len, ctx.sampleRate), c, i;
    for (c = 0; c < 2; c++) { var d = ir.getChannelData(c), prev = 0; for (i = 0; i < len; i++) { var v = (rnd() * 2 - 1) * Math.pow(1 - i / len, 3.2); prev = prev * 0.55 + v * 0.45; d[i] = prev; } }
    var verb = ctx.createConvolver(); verb.buffer = ir;
    verbIn = ctx.createGain(); verbIn.connect(verb);
    var wet = ctx.createGain(); wet.gain.value = 0.9; verb.connect(wet); wet.connect(master);
    var ms = ctx.createGain(); ms.gain.value = 0.34; musicBus.connect(ms); ms.connect(verbIn);
    var ss = ctx.createGain(); ss.gain.value = 0.16; sfxBus.connect(ss); ss.connect(verbIn);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    var nd = noiseBuf.getChannelData(0); for (i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;
    applyVol();
    M.next = ctx.currentTime + 0.25;
    setInterval(tick, 120);
    return true;
  }
  function applyVol() {
    if (!ctx) return;
    var t = ctx.currentTime;
    musicBus.gain.setTargetAtTime(S.mute ? 0 : S.music * 0.9, t, 0.15);
    sfxBus.gain.setTargetAtTime(S.mute ? 0 : S.sfx, t, 0.05);
  }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} applyVol(); syncButton(); }
  function env(g, t, a, peak, dec) { // quick rise, exponential fall
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }
  function osc(type, f, t, stopAt, dest) { var o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.connect(dest); o.start(t); o.stop(stopAt); return o; }
  function noise(t, dur, dest) { var n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.connect(dest); n.start(t, rnd() * 1.5); n.stop(t + dur); return n; }
  function filt(type, f, q, dest) { var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q || 0.7; b.connect(dest); return b; }
  function gain(v, dest) { var g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; }
  function pan(p, dest) { if (!ctx.createStereoPanner) return dest; var n = ctx.createStereoPanner(); n.pan.value = p; n.connect(dest); return n; }

  // ------------------------------------------------------------ instruments
  function lyre(t, f, vel, dest, p) { // plucked gut string
    var dur = Math.min(3.2, 1.1 + 180 / f), out = pan(p === undefined ? (rnd() - 0.5) * 0.5 : p, dest || musicBus);
    var g = gain(0, out), lp = filt('lowpass', f * 7, 0.8, g);
    lp.frequency.setValueAtTime(Math.min(9000, f * 7), t); lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.8), t + 0.5);
    env(g, t, 0.004, vel, dur);
    osc('triangle', f, t, t + dur + 0.1, lp);
    osc('sine', f * 2.003, t, t + dur + 0.1, gain(0.32, lp));
    osc('sine', f * 3.01, t, t + dur + 0.1, gain(0.11, lp));
    var ng = gain(0, out); env(ng, t, 0.001, vel * 0.25, 0.025); noise(t, 0.05, filt('bandpass', f * 4, 1.5, ng)); // finger on the string
  }
  function pipe(t, f, dur, vel, dest) { // double reed pipe
    var g = gain(0, pan(-0.15, dest || musicBus)), end = t + dur + 0.3;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.11); g.gain.setTargetAtTime(vel * 0.78, t + 0.11, 0.3);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.09);
    var lp = filt('lowpass', Math.min(5200, f * 5), 0.9, g);
    var o1 = osc('triangle', f, t, end, lp), o2 = osc('sawtooth', f, t, end, gain(0.16, lp)), o3 = osc('sine', f * 2, t, end, gain(0.2, lp));
    var lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 4.6 + rnd(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.007, t + Math.min(0.7, dur));
    lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency); lg.connect(o3.frequency); lfo.start(t); lfo.stop(end);
    o1.frequency.setValueAtTime(f * 0.985, t); o1.frequency.linearRampToValueAtTime(f, t + 0.07); // scoop into the note
    var bg = gain(0, g); bg.gain.value = 0.05; noise(t, dur + 0.3, filt('bandpass', f * 2.5, 1.2, bg)); // breath
  }
  function drone(t, f, dur, vel) {
    var g = gain(0, musicBus), end = t + dur + 4;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 1.8); g.gain.setTargetAtTime(0.0001, t + dur, 1.1);
    var lp = filt('lowpass', 300, 0.6, g);
    lp.frequency.setValueAtTime(240, t); lp.frequency.linearRampToValueAtTime(420, t + dur * 0.5); lp.frequency.linearRampToValueAtTime(240, t + dur);
    var a = osc('sawtooth', f, t, end, lp), b = osc('sawtooth', f, t, end, lp); a.detune.value = -5; b.detune.value = 6;
    osc('sine', f / 2, t, end, gain(0.9, lp));
    osc('sine', f * 1.5, t, end, gain(0.22, lp));
  }
  function drum(t, vel, low, dest) { // frame drum: centre stroke or edge stroke
    var out = dest || musicBus, g = gain(0, out), f0 = low ? 118 : 205;
    env(g, t, 0.002, vel, low ? 0.42 : 0.2);
    var o = osc('sine', f0, t, t + 0.6, g); o.frequency.exponentialRampToValueAtTime(low ? 58 : 128, t + (low ? 0.16 : 0.08));
    var ng = gain(0, out); env(ng, t, 0.001, vel * (low ? 0.3 : 0.5), low ? 0.05 : 0.07); noise(t, 0.12, filt('lowpass', low ? 900 : 2600, 0.8, ng));
  }
  function shaker(t, vel, dest) { var g = gain(0, pan(0.3, dest || musicBus)); env(g, t, 0.002, vel, 0.05); noise(t, 0.09, filt('highpass', 5200, 0.7, g)); }
  function horn(t, f, dur, vel, dest) { // ram's horn / war trumpet
    var g = gain(0, dest || sfxBus), end = t + dur + 0.5;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vel, t + 0.09); g.gain.setTargetAtTime(vel * 0.85, t + 0.09, 0.2); g.gain.setTargetAtTime(0.0001, t + dur, 0.12);
    var lp = filt('lowpass', 500, 1.2, g);
    lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(Math.min(2400, f * 9), t + 0.12); lp.frequency.setTargetAtTime(Math.min(1500, f * 5), t + 0.12, 0.3);
    var a = osc('sawtooth', f, t, end, lp), b = osc('sawtooth', f, t, end, gain(0.7, lp)); b.detune.value = 9;
    a.frequency.setValueAtTime(f * 0.96, t); a.frequency.linearRampToValueAtTime(f, t + 0.08);
  }
  function bell(t, f, vel, dur, dest) { // struck bronze
    [[1, 1], [2.76, 0.5], [5.4, 0.25], [8.93, 0.12]].forEach(function (p) {
      var g = gain(0, dest || sfxBus); env(g, t, 0.002, vel * p[1], dur / Math.sqrt(p[0])); osc('sine', f * p[0], t, t + dur + 0.1, g);
    });
  }

  // ------------------------------------------------------------ the score
  // Modes as semitones above the root. Early ages are open and bright; later ones narrow and darken.
  var MOODS = {
    dawn:   { root: 146.83, scale: [0, 2, 4, 7, 9],         bpm: 58, drum: 0,    pipe: 0.45, dens: 0.5,  dr: 0.075 },
    bronze: { root: 146.83, scale: [0, 2, 3, 5, 7, 9, 10],  bpm: 64, drum: 0.5,  pipe: 0.55, dens: 0.6,  dr: 0.07 },
    empire: { root: 130.81, scale: [0, 1, 4, 5, 7, 8, 10],  bpm: 70, drum: 0.85, pipe: 0.6,  dens: 0.68, dr: 0.07 },
    doom:   { root: 110.0,  scale: [0, 1, 3, 5, 6, 8, 10],  bpm: 52, drum: 1,    pipe: 0.4,  dens: 0.4,  dr: 0.1 },
    elegy:  { root: 123.47, scale: [0, 2, 3, 7, 8],         bpm: 44, drum: 0,    pipe: 1,    dens: 0.28, dr: 0.08 }
  };
  var M = { next: 0, bar: 0, mood: null, name: '', A: null, B: null, deg: 0, pipeOn: false, drumOn: false };
  function moodName() {
    var G = D.G, st = document.getElementById('start');
    if (!G || (st && !st.classList.contains('hidden'))) return 'dawn';
    if (G.over) return 'elegy';
    if (G.after) return 'dawn';
    return G.year > 2000 ? 'dawn' : G.year > 1500 ? 'bronze' : G.year > D.SEA_PEOPLES_YEAR ? 'empire' : 'doom';
  }
  function atWar() {
    var G = D.G; if (!G || G.human < 0) return false;
    var w = G.civs[G.human].war || {};
    for (var k in w) if (w[k] && G.civs[k] && !G.civs[k].raider && G.civs[k].alive) return true;
    return false;
  }
  function freq(m, deg) { var n = m.scale.length, o = Math.floor(deg / n), i = ((deg % n) + n) % n; return m.root * Math.pow(2, o + m.scale[i] / 12); }
  function motif(m, from) { // eight steps to the bar; a wandering line that favours small moves
    var n = m.scale.length, d = from, out = [], k;
    for (k = 0; k < 8; k++) {
      var p = k === 0 ? 0.95 : k === 4 ? 0.8 : (k % 2 === 0 ? m.dens : m.dens * 0.45);
      if (rnd() < p) { d += pick([-2, -1, -1, -1, 0, 1, 1, 1, 2]); if (d < n - 1) d += 2; if (d > n * 2 + 2) d -= 3; out.push(d); } else out.push(null);
    }
    return out;
  }
  function vary(m, a) { var b = a.slice(), k = 5 + Math.floor(rnd() * 3); b[k] = b[k] === null ? (lastDeg(a) + pick([-1, 1])) : b[k] + pick([-1, 1, 2]); if (rnd() < 0.5) b[3] = null; return b; }
  function lastDeg(a) { for (var k = a.length - 1; k >= 0; k--) if (a[k] !== null) return a[k]; return 0; }
  function newSection(name) {
    var m = MOODS[name], n = m.scale.length;
    M.name = name; M.mood = m; M.bar = 0;
    M.A = motif(m, n + Math.floor(rnd() * 3)); M.B = motif(m, lastDeg(M.A) + 2);
    M.pipeOn = rnd() < m.pipe;
    M.drumOn = m.drum > 0 && (rnd() < m.drum || (atWar() && name !== 'dawn'));
  }
  function scheduleBar(t0) {
    var name = moodName();
    if (!M.mood || M.bar >= 8 || (name !== M.name && (name === 'elegy' || M.bar >= 4))) newSection(name);
    var m = M.mood, n = m.scale.length, step = 60 / m.bpm / 2, bar = M.bar, k, t;
    function at(k) { return t0 + k * step + (rnd() - 0.5) * 0.02; }
    if (bar % 2 === 0) drone(t0, m.root / 2, step * 16, m.dr);
    var line = bar === 0 || bar === 3 ? M.A : bar === 1 ? vary(m, M.A) : bar === 2 ? M.B : bar === 4 ? vary(m, M.B) : bar === 5 ? M.A.slice() : null;
    if (bar === 5) { for (k = 7; k >= 4; k--) line[k] = null; line[4] = n; } // come home to the root
    var fifth = m.scale.indexOf(7) >= 0 ? m.scale.indexOf(7) : Math.floor(n / 2);
    if (line) {
      if (M.pipeOn && bar >= 2) { // the pipe sings the line in long notes; the lyre keeps time under it
        var notes = []; for (k = 0; k < 8; k += 2) { var dg = line[k] !== null ? line[k] : line[k + 1]; if (dg !== null) notes.push([k, dg]); }
        notes.forEach(function (nt, j) { var endK = j + 1 < notes.length ? notes[j + 1][0] : 8; pipe(at(nt[0]), freq(m, nt[1]), (endK - nt[0]) * step * 0.92, 0.1 + rnd() * 0.03); });
        for (k = 0; k < 8; k += 2) lyre(at(k), freq(m, k % 4 === 0 ? 0 : fifth) * (k === 6 ? 2 : 1), 0.1 + rnd() * 0.04);
      } else {
        for (k = 0; k < 8; k++) if (line[k] !== null) lyre(at(k), freq(m, line[k]), (k % 4 === 0 ? 0.2 : 0.14) + rnd() * 0.05);
        lyre(at(0), freq(m, 0), 0.15, null, -0.25);
        if (rnd() < 0.6) lyre(at(4), freq(m, fifth), 0.11, null, -0.25);
      }
    } else { // two bars of breath: a slow rising arpeggio over the drone
      var arp = bar === 6 ? [0, fifth, n, n + fifth] : [n, fifth, 0];
      arp.forEach(function (dg, j) { lyre(t0 + j * step * (bar === 6 ? 1.5 : 2) + rnd() * 0.02, freq(m, dg), 0.13 - j * 0.015); });
      if (M.name === 'doom' && bar === 7) lyre(at(6), freq(m, 1), 0.1); // the flat second: something is wrong
    }
    if (M.drumOn && bar < 7) {
      var heavy = M.name === 'doom', v = heavy ? 0.5 : 0.34;
      drum(at(0), v, true);
      if (heavy) { drum(at(3), v * 0.6, true); drum(at(4), v * 0.8, true); if (bar % 2) drum(at(7), v * 0.5, false); }
      else { drum(at(3), v * 0.55, false); if (rnd() < 0.8) drum(at(4), v * 0.75, true); drum(at(6), v * 0.5, false); if (bar % 2 && rnd() < 0.6) drum(at(7), v * 0.4, false); }
      if (m.drum > 0.6 && !heavy) for (k = 1; k < 8; k += 2) shaker(at(k), 0.035 + rnd() * 0.02);
    }
    M.bar++;
    return step * 8;
  }
  function tick() {
    if (!ctx || ctx.state !== 'running') return;
    var now = ctx.currentTime;
    if (S.mute || S.music <= 0) { M.next = now + 0.3; return; }
    if (M.next < now) M.next = now + 0.1;
    var guard = 0;
    while (M.next < now + 1.3 && guard++ < 4) { try { M.next += scheduleBar(M.next); } catch (e) { console.error(e); M.next = now + 2; } }
  }

  // ------------------------------------------------------------ effects
  var FX = {
    click: function (t) { var g = gain(0, sfxBus); env(g, t, 0.001, 0.22, 0.03); noise(t, 0.05, filt('bandpass', 1900, 2, g)); var g2 = gain(0, sfxBus); env(g2, t, 0.001, 0.1, 0.04); osc('sine', 720, t, t + 0.08, g2); },
    select: function (t) { lyre(t, 587.3, 0.1, sfxBus, 0); },
    turn: function (t) { drum(t, 0.6, true, sfxBus); drum(t + 0.16, 0.3, false, sfxBus); },
    clash: function (t) {
      for (var i = 0; i < 3; i++) {
        var tt = t + i * (0.08 + rnd() * 0.04), g = gain(0, pan((rnd() - 0.5) * 0.6, sfxBus)), bp = filt('bandpass', 2600 + rnd() * 1800, 3, g);
        env(g, tt, 0.001, 0.2, 0.13);
        osc('square', 1900 + rnd() * 900, tt, tt + 0.2, bp); osc('square', 3100 + rnd() * 1300, tt, tt + 0.2, bp);
        var ng = gain(0, sfxBus); env(ng, tt, 0.001, 0.16, 0.04); noise(tt, 0.07, filt('highpass', 3200, 0.7, ng));
      }
      drum(t + 0.02, 0.45, true, sfxBus);
    },
    hit: function (t) { // one blow: bronze on bronze, and the thud behind it
      var g = gain(0, pan((rnd() - 0.5) * 0.6, sfxBus)), bp = filt('bandpass', 2600 + rnd() * 1800, 3, g);
      env(g, t, 0.001, 0.24, 0.15);
      osc('square', 1900 + rnd() * 900, t, t + 0.22, bp); osc('square', 3100 + rnd() * 1300, t, t + 0.22, bp);
      var ng = gain(0, sfxBus); env(ng, t, 0.001, 0.18, 0.045); noise(t, 0.07, filt('highpass', 3200, 0.7, ng));
      drum(t, 0.3, true, sfxBus);
    },
    win: function (t) { [293.66, 440, 587.33].forEach(function (f, i) { lyre(t + 0.05 + i * 0.09, f, 0.3, sfxBus, 0); }); },
    lose: function (t) { drum(t + 0.02, 0.6, true, sfxBus); lyre(t + 0.04, 174.61, 0.24, sfxBus, 0); lyre(t + 0.22, 146.83, 0.24, sfxBus, 0); },
    burn: function (t) {
      var g = gain(0, sfxBus), lp = filt('lowpass', 500, 0.7, g);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42, t + 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
      lp.frequency.setValueAtTime(700, t); lp.frequency.exponentialRampToValueAtTime(140, t + 1.6); noise(t, 1.9, lp);
      for (var i = 0; i < 10; i++) { var tt = t + 0.1 + rnd() * 1.3, cg = gain(0, sfxBus); env(cg, tt, 0.001, 0.12 + rnd() * 0.1, 0.02); noise(tt, 0.04, filt('highpass', 2500, 0.7, cg)); }
    },
    found: function (t) { [146.83, 220, 293.66, 369.99, 440].forEach(function (f, i) { lyre(t + i * 0.085, f, 0.28, sfxBus, (i - 2) * 0.15); }); drum(t, 0.4, true, sfxBus); shaker(t + 0.43, 0.08, sfxBus); },
    build: function (t) { drum(t, 0.3, false, sfxBus); lyre(t + 0.05, 293.66, 0.22, sfxBus, 0); lyre(t + 0.16, 440, 0.2, sfxBus, 0); },
    chime: function (t) { bell(t, 880, 0.14, 1.3); bell(t + 0.16, 1174.66, 0.12, 1.6); },
    wonder: function (t) {
      horn(t, 146.83, 0.3, 0.2); horn(t + 0.38, 220, 0.3, 0.2); horn(t + 0.76, 293.66, 1.3, 0.24); horn(t + 0.76, 220, 1.3, 0.12);
      [293.66, 329.63, 369.99, 440, 493.88, 587.33, 739.99, 880].forEach(function (f, i) { lyre(t + 0.85 + i * 0.06, f, 0.16, sfxBus, (i - 4) * 0.1); });
      drum(t + 0.76, 0.55, true, sfxBus); bell(t + 1.3, 1174.66, 0.08, 2);
    },
    gong: function (t) { [[1, 1], [1.48, 0.6], [2.02, 0.45], [2.74, 0.3], [3.9, 0.18], [5.1, 0.1]].forEach(function (p) { var g = gain(0, sfxBus); env(g, t, 0.006, 0.17 * p[1], 3.6 / Math.sqrt(p[0])); var o = osc('sine', 98 * p[0], t, t + 4, g); o.frequency.linearRampToValueAtTime(98 * p[0] * 0.992, t + 2.5); }); },
    warhorn: function (t) { horn(t, 73.42, 2.1, 0.3); horn(t + 0.25, 110, 1.85, 0.2); drum(t + 2.3, 0.6, true, sfxBus); drum(t + 2.65, 0.6, true, sfxBus); },
    bad: function (t) { drum(t, 0.5, true, sfxBus); drum(t + 0.22, 0.4, true, sfxBus); },
    capture: function (t) { horn(t, 220, 0.25, 0.18); horn(t + 0.3, 293.66, 0.8, 0.22); drum(t, 0.5, true, sfxBus); drum(t + 0.3, 0.5, true, sfxBus); },
    fall: function (t) { horn(t, 116.54, 0.7, 0.24); horn(t + 0.75, 98, 1.5, 0.26); drum(t, 0.6, true, sfxBus); drum(t + 0.75, 0.6, true, sfxBus); }
  };
  var GAP = { hit: 0.08, click: 0.05, clash: 0.3, burn: 0.9, win: 0.5, lose: 0.5, bad: 0.8, chime: 0.6, build: 0.5, found: 0.6, gong: 1.5, wonder: 3, warhorn: 4, capture: 1.2, fall: 1.5, turn: 0.2, select: 0.06 };
  var last = {};
  A.sfx = function (name, delay) {
    if (!ctx || ctx.state !== 'running' || S.mute || S.sfx <= 0 || !FX[name]) return;
    var now = ctx.currentTime, t = Math.max(now + 0.01 + (delay || 0), (last[name] || 0) + (GAP[name] || 0.1));
    if (t - now > 1.6 + (delay || 0)) return; // a whole turn's worth of battles at once: let the rest go by
    last[name] = t;
    try { FX[name](t); } catch (e) { console.error(e); }
  };

  // ------------------------------------------------------------ game hooks
  function wrap(name, after) { var f = D[name]; if (typeof f !== 'function') return; D[name] = function () { var r = f.apply(this, arguments); try { after.apply(this, [r].concat([].slice.call(arguments))); } catch (e) {} return r; }; }
  wrap('fx', function (r, o) {
    var G = D.G; if (!G || !o) return;
    if (o.type === 'burn' && G.explored && G.explored[o.y * G.map.W + o.x]) A.sfx('burn');
  });
  wrap('log', function (r, text, kind) { if (kind === 'science') A.sfx('chime'); else if (kind === 'build') A.sfx('build'); else if (kind === 'wonder') A.sfx('gong'); });
  wrap('foundCity', function (r, civId) { if (D.G && civId === D.G.human) A.sfx('found'); });
  var capWas = D.captureCity;
  if (typeof capWas === 'function') D.captureCity = function (city, newOwner) {
    var G = D.G, old = city ? city.owner : -1, r = capWas.apply(this, arguments);
    try { if (G && newOwner === G.human) A.sfx('capture', 0.5); else if (G && old === G.human) A.sfx('fall', 0.5); } catch (e) {}
    return r;
  };
  wrap('endTurn', function () { A.sfx('turn'); });
  // called by the interface when a story page or the ending opens
  A.story = function (s) {
    var txt = ((s && s.title) || '') + ' ' + ((s && s.art) || '');
    A.sfx(s && s.art === 'wonder' ? 'wonder' : /sea people|collapse|raider|invasion|horde|sack/i.test(txt) ? 'warhorn' : 'gong');
  };

  // for testing: engine state, current mood and output level (0 = silence)
  A.status = function () {
    if (!ctx) return { state: 'off' };
    var b = new Float32Array(meter.fftSize), q = 0; meter.getFloatTimeDomainData(b); for (var i = 0; i < b.length; i++) q += b[i] * b[i];
    return { state: ctx.state, mood: M.name, bar: M.bar, level: Math.sqrt(q / b.length), mute: S.mute };
  };

  // ------------------------------------------------------------ controls
  function syncButton() { var b = document.getElementById('tb-sound'); if (b) { b.textContent = S.mute ? '♪̸' : '♪'; b.classList.toggle('off', S.mute); b.title = S.mute ? 'Sound is off — click to turn on' : 'Sound is on — click to mute (volume is in the Menu)'; } }
  A.toggleMute = function () { S.mute = !S.mute; init(); if (ctx && ctx.state === 'suspended') ctx.resume(); store(); };
  A.controls = function () { // a block for the menu
    var box = document.createElement('div'); box.className = 'audiobox';
    function row(label, key) {
      var r = document.createElement('label'), sp = document.createElement('span'), inp = document.createElement('input');
      sp.textContent = label; inp.type = 'range'; inp.min = 0; inp.max = 100; inp.step = 5; inp.value = Math.round(S[key] * 100);
      inp.addEventListener('input', function () { S[key] = inp.value / 100; if (S.mute && inp.value > 0) S.mute = false; store(); mute.textContent = S.mute ? 'Turn sound on' : 'Mute all sound'; });
      inp.addEventListener('change', function () { if (key === 'sfx') A.sfx('select'); });
      r.appendChild(sp); r.appendChild(inp); box.appendChild(r);
    }
    row('Music', 'music'); row('Sound effects', 'sfx');
    var mute = document.createElement('button'); mute.className = 'btn'; mute.textContent = S.mute ? 'Turn sound on' : 'Mute all sound';
    mute.onclick = function () { A.toggleMute(); mute.textContent = S.mute ? 'Turn sound on' : 'Mute all sound'; };
    box.appendChild(mute);
    return box;
  };

  // browsers only allow sound after the player has clicked or pressed a key
  function wake() { if (init() && ctx.state === 'suspended') ctx.resume(); }
  window.addEventListener('pointerdown', wake, true);
  window.addEventListener('keydown', wake, true);
  document.addEventListener('visibilitychange', function () { if (!ctx) return; if (document.hidden) ctx.suspend(); else ctx.resume(); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('button, .btn, .civcard, .tcard, [data-cmd], [data-act]') : null;
    if (!b) return;
    if (b.id === 'tb-sound') { A.toggleMute(); return; }
    if (b.id !== 'endturn') A.sfx('click');
  }, true);
  syncButton();
})();
