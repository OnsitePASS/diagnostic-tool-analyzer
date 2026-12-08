/* ===== Ford IDS Session Analyzer engine: pure functions, no DOM, no eval and no Function constructor. Shared verbatim by the page and the Node verification test. ===== */
(function (root) {
  'use strict';
  var DESC_LEN = 428, TAIL_LEN = 264, SERIES_FILL = 0x8f8f8f8f, MAX_PIDS = 4096;

  /* ---------- binary reader ---------- */
  function Reader(buf) { this.dv = new DataView(buf); this.b = new Uint8Array(buf); this.p = 0; this.n = buf.byteLength; }
  Reader.prototype.need = function (k, what) { if (this.p + k > this.n) throw new Error('Truncated .ddl: needed ' + k + ' byte(s) for ' + what + ' at offset 0x' + this.p.toString(16) + ' (file is ' + this.n + ' bytes)'); };
  Reader.prototype.u8 = function (w) { this.need(1, w || 'u8'); return this.b[this.p++]; };
  Reader.prototype.u32 = function (w) { this.need(4, w || 'u32'); var v = this.dv.getUint32(this.p, true); this.p += 4; return v; };
  Reader.prototype.i32 = function (w) { this.need(4, w || 'i32'); var v = this.dv.getInt32(this.p, true); this.p += 4; return v; };
  Reader.prototype.str = function (w) { var n = this.u8(w); this.need(n, w || 'string'); var s = ''; for (var i = 0; i < n; i++) s += String.fromCharCode(this.b[this.p + i]); this.p += n; return s; };
  Reader.prototype.skip = function (k, w) { this.need(k, w || 'block'); this.p += k; };

  function looksSeries(r, p) { return p + 48 <= r.n && r.dv.getUint32(p, true) === 1 && r.dv.getInt32(p + 12, true) === -1 && r.dv.getInt32(p + 16, true) === -1 && r.dv.getUint32(p + 36, true) === SERIES_FILL; }
  function readSeries(r, label) {
    var h = { kind: r.u32(), bufMs: r.u32(), z0: r.u32(), m1: r.i32(), m2: r.i32(), n1: r.u32(), z1: r.u32(), cap: r.u32(), cap2: r.u32(), fill: r.u32(), ver: r.u32(), n: r.u32(label + ' sample count') };
    var n = h.n; if (n !== h.n1) throw new Error(label + ': sample count mismatch (' + h.n1 + ' vs ' + n + ')');
    r.need(n * 12 + 16, label + ' samples');
    var tick = new Uint32Array(n), v = new Float64Array(n), dv = r.dv, p = r.p;
    for (var i = 0; i < n; i++, p += 12) { tick[i] = dv.getUint32(p, true); v[i] = dv.getInt32(p + 8, true) * 4294967296 + dv.getUint32(p + 4, true); } // int64 LE value
    r.p = p;
    h.trailer = [r.u32(), r.u32(), r.u32(), r.i32()];
    return { h: h, tick: tick, v: v };
  }

  /* ---------- conversions (raw integer -> engineering value) ---------- */
  var UNIT_BY_CAT = { PER: '%', PRESS: 'kPa', TEMP: '°C', SPD: 'km/h', FLOW: 'g/s', ANGL: '°', RPM: 'rpm', VOLT: 'V', CUR: 'mA', TIME: 's', RATIO: 'λ', NUM: '', MODE: '', FAULT: '' };
  var FUELSYS = { 1: 'OL (not ready)', 2: 'CL', 4: 'OL (drive/decel)', 8: 'OL (fault)', 16: 'CL (fault)' };
  var VCTSYS = { 0: 'off', 1: 'CL (enabled)', 2: 'OL', 3: 'fault' };
  var CONV = {
    CV_TEMP: { f: function (r) { return r - 40; }, unit: '°C', note: 'raw − 40' },
    CV_EQRATIO: { f: function (r) { return r / 32768; }, unit: 'λ', note: 'raw / 32768 (IDS displays λ × 14.64 as A/F)', verifyMul: [1, 14.64] },
    CV_ETC_ANGLE: { f: function (r) { return r / 512; }, unit: '°', note: 'raw / 512' },
    SBDS_CONV_69: { f: function (r) { return (r - 128) * 100 / 128; }, unit: '%', note: '(raw − 128) × 100 / 128' },
    SBDS_CONV_392: { f: function (r) { return r / 100; }, unit: 'g/s', note: 'raw / 100' },
    SBDS_CONV_383: { f: function (r) { return r / 16; }, unit: '°', note: 'raw / 16' },
    SBDS_CONV_446: { f: function (r) { return r / 4; }, unit: '°', note: 'raw / 4' },
    SBDS_CONV_29: { f: function (r) { return r * 0.005; }, unit: 'V', note: 'raw × 0.005' },
    CV_SM_CURR_1_256_128: { f: function (r) { return (r - 32768) / 256; }, unit: 'mA', note: '(raw − 32768) / 256' },
    CV_INT_1_FUELSTAT: { f: function (r) { return r; }, unit: '', note: 'state code', enumMap: FUELSYS },
    CV_VCTSYS: { f: function (r) { return r; }, unit: '', note: 'state code', enumMap: VCTSYS }
  };
  function patternConv(name) {
    var m;
    if ((m = /_DIV_(\d+)$/.exec(name))) { var d = +m[1]; return { f: function (r) { return r / d; }, note: 'raw / ' + d }; }
    if ((m = /_(\d+)_(\d+)_(-?\d+)$/.exec(name))) { var a = +m[1], b = +m[2], c = +m[3]; return { f: function (r) { return (r - c) * a / b; }, note: (c ? '(raw − ' + c + ')' : 'raw') + ' × ' + a + ' / ' + b }; }
    if ((m = /^CV_(?:PERCENT|PERCENTAGE|EUC_GEN|EUC|GEN)_(\d+)_(\d+)$/.exec(name))) { var a2 = +m[1], b2 = +m[2]; return { f: function (r) { return r * a2 / b2; }, note: 'raw × ' + a2 + ' / ' + b2 }; }
    return null;
  }
  function verifySnapshot(f, d, muls) {
    if (!(d.snapRaw || d.snapEng)) return null; // nothing to check against
    var e = f(d.snapRaw), sc = [1000, 1, 100000, 100, 10, 10000]; muls = muls || [1];
    for (var k = 0; k < muls.length; k++) for (var i = 0; i < sc.length; i++) { var got = d.snapEng / sc[i], want = e * muls[k]; if (Math.abs(got - want) <= 1 / sc[i] + 1e-6 * Math.abs(want) && (want !== 0 || got === 0)) return { scale: sc[i], mul: muls[k], raw: d.snapRaw, eng: e }; }
    return false;
  }
  function conversionFor(conv, unitCat, d) {
    var c = CONV[conv], src = 'table';
    if (!c) { c = patternConv(conv); src = 'pattern'; }
    if (!c && d.rawMax > 0) { // descriptor two-point line (raw 0 -> eng@0, raw max -> eng@max, stored ×1000); only trusted if the snapshot agrees
      var e0 = d.engAtRaw0 / 1000, e1 = d.engAtRawMax / 1000, rm = d.rawMax, f2 = function (r) { return e0 + (e1 - e0) * r / rm; };
      if (verifySnapshot(f2, d)) { c = { f: f2, note: 'descriptor line ' + e0 + '…' + e1 + ' over raw 0…' + rm }; src = 'descriptor'; }
    }
    if (!c) { c = { f: function (r) { return r; }, note: 'raw (no known conversion)' }; src = 'raw'; }
    var unit = c.unit !== undefined ? c.unit : (src === 'raw' ? '' : (UNIT_BY_CAT[unitCat] !== undefined ? UNIT_BY_CAT[unitCat] : unitCat.toLowerCase()));
    return { f: c.f, unit: unit, note: c.note, source: src, enumMap: c.enumMap || null, verified: verifySnapshot(c.f, d, c.verifyMul) };
  }
  var US = { '°C': { unit: '°F', f: function (x) { return x * 9 / 5 + 32; }, g: 9 / 5 }, kPa: { unit: 'psi', f: function (x) { return x * 0.1450377; }, g: 0.1450377 }, 'km/h': { unit: 'mph', f: function (x) { return x * 0.6213712; }, g: 0.6213712 }, 'g/s': { unit: 'lb/min', f: function (x) { return x * 0.1322774; }, g: 0.1322774 } };
  function unitFor(unit, sys) { var u = sys === 'us' && US[unit]; return u ? u : { unit: unit, f: null, g: 1 }; }

  /* 2.5.1: IDS description strings carry format tokens such as "%%h(O2S11)" (a glossary link in IDS). Keep the text inside, drop the token. */
  function fmtTok(x) { return String(x == null ? '' : x).replace(/%%[A-Za-z]\(([^)]*)\)/g, '$1').replace(/%%[A-Za-z]?/g, '').replace(/\s{2,}/g, ' ').trim(); }
  /* 2.5.1: short recording names. Ford IDS names a datalogger file
       #<n>#######<vehicle id>~<n>~<calibration>~<engine size>~FILE_<number>~<n>~<RECORDING NAME>~<index>.ddl
     Rule: show only the RECORDING NAME text (what the tech or IDS typed). If there is no such text (empty, or only ID characters:
     digits, hex, #, ~, _), show "Recording #n" (n = its place in the loaded list). Two recordings with the same text get " #<IDS index + 1>".
     The full file name stays in the tooltip. */
  function recordingText(fileName) {
    var b = String(fileName || '').replace(/^.*[\\/]/, '').replace(/\.ddl$/i, ''), m = /~FILE_\d+~\d+~(.*)~(\d+)$/i.exec(b), txt, idx = null;
    if (m) { txt = m[1]; idx = +m[2]; } else if (/^#\d+#/.test(b) || /~FILE_\d+/i.test(b)) txt = ''; else txt = b;
    txt = txt.replace(/[_~]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!/[A-Za-z]/.test(txt) || /^[#0-9A-Fa-f\s.\-]+$/.test(txt)) txt = '';
    return { text: txt, idx: idx };
  }
  function recordingNames(list) {
    var info = list.map(function (s) { return recordingText(s.fileName); }), cnt = {};
    info.forEach(function (r) { if (r.text) cnt[r.text.toUpperCase()] = (cnt[r.text.toUpperCase()] || 0) + 1; });
    return info.map(function (r, i) { if (!r.text) return 'Recording #' + (i + 1); return cnt[r.text.toUpperCase()] > 1 ? r.text + ' #' + (r.idx != null ? r.idx + 1 : i + 1) : r.text; });
  }
  function safeId(s, used) {
    var id = String(s).replace(/#/g, ' ').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toUpperCase() || 'PID';
    if (!/^[A-Z]/.test(id)) id = 'P_' + id;
    var base = id, k = 2; while (used[id]) id = base + '_' + (k++); used[id] = 1; return id;
  }

  /* ---------- .ddl parser ---------- */
  function parseDDL(buf, fileName) {
    var tStart = Date.now(), r = new Reader(buf), warn = [];
    var module = r.str('module name');
    if (!module || !/^[\x20-\x7e]+$/.test(module)) throw new Error('Not a Ford IDS datalogger (.ddl) file: no module name at offset 0');
    var hdr = { module: module, index: r.u32('recording index'), triggerTick: r.u32('trigger tick'), preMs: r.u32('pre-trigger ms'), postMs: r.u32('post-trigger ms'), hdrA: r.i32(), hdrB: r.u32() };
    var npid = r.u32('PID count');
    if (npid < 1 || npid > MAX_PIDS) throw new Error('Not a Ford IDS .ddl (PID count ' + npid + ' out of range)');
    var pids = [], used = {}, fmtFallback = 0;
    for (var k = 0; k < npid; k++) {
      var off = r.p, pname = r.str('PID ' + (k + 1) + ' name'); if (!pname) throw new Error('PID ' + (k + 1) + ': empty name at 0x' + off.toString(16));
      r.need(DESC_LEN, 'PID descriptor'); var q = r.p, dv = r.dv;
      var d = { byteSize: dv.getInt32(q + 28, true), signed: dv.getInt32(q + 36, true) !== 0, lastTick: dv.getUint32(q + 48, true), did: dv.getUint32(q + 148, true), dispType: dv.getInt32(q + 212, true), dispScale: dv.getInt32(q + 216, true),
        usMax: dv.getInt32(q + 252, true) / 100, usMin: dv.getInt32(q + 260, true) / 100, rawMax: dv.getUint32(q + 284, true), engAtRawMax: dv.getInt32(q + 300, true), engAtRaw0: dv.getInt32(q + 308, true), snapRaw: dv.getInt32(q + 340, true), snapEng: dv.getInt32(q + 356, true), metMax: dv.getInt32(q + 412, true), metMin: dv.getInt32(q + 420, true) };
      r.p += DESC_LEN;
      var nstr = r.u32('string count'); if (nstr > 64) throw new Error('PID ' + pname + ': implausible string count ' + nstr);
      var s = []; for (var j = 0; j < nstr; j++) s.push(r.str('PID string'));
      var nfl = r.u32('flag count'); if (nfl > 65536) throw new Error('PID ' + pname + ': implausible flag count ' + nfl);
      r.skip(nfl * 4, 'flag table'); r.skip(TAIL_LEN, 'PID tail');
      if (!(r.p < r.n && r.b[r.p] > 0 && r.b[r.p + 1] === 0x25)) { // '%' format string expected; scan forward as a fallback
        var z = r.p, lim = Math.min(r.n - 2, r.p + 8192); for (; z < lim; z++) if (r.b[z] > 0 && r.b[z] < 16 && r.b[z + 1] === 0x25) break;
        if (z >= lim) throw new Error('PID ' + pname + ': display-format string not found'); r.p = z; fmtFallback++;
      }
      var fmt = r.str('format');
      var series = []; while (series.length < 8 && looksSeries(r, r.p)) series.push(readSeries(r, 'PID ' + pname + ' series ' + (series.length + 1)));
      if (!series.length) throw new Error('PID ' + pname + ': no sample series found at 0x' + r.p.toString(16));
      var S0 = series[0], S1 = series[1] || null, n = S0.tick.length, mn = s[9] || pname;
      var conv = conversionFor(s[4] || '', s[6] || '', d); if (!conv.unit && /^EQ_?RAT/i.test(mn)) conv.unit = 'λ'; // lambda PIDs stored with a generic EUC conversion
      var eng = new Float64Array(n), t = new Float64Array(n), mono = true, dups = 0;
      for (var i = 0; i < n; i++) { eng[i] = conv.f(S0.v[i]); t[i] = (S0.tick[i] - hdr.triggerTick) / 1000; if (i && S0.tick[i] < S0.tick[i - 1]) mono = false; if (i && S0.tick[i] === S0.tick[i - 1]) dups++; }
      if (!mono) warn.push(pname + ': timestamps not monotonic');
      var sc = {}; if (S1) for (i = 0; i < S1.v.length; i++) sc[S1.v[i]] = (sc[S1.v[i]] || 0) + 1;
      var ut = uniqueTimes(t), dtMed = medianDiff(ut);
      pids.push({ idx: k, name: pname, mnemonic: mn.replace(/\s*#\s*$/, ''), flagged: /#\s*$/.test(mn), id: safeId(mn, used), longName: fmtTok(s[8]) || fmtTok(pname) || pname, helpDesc: fmtTok(s[0]), moduleId: s[1] || '', paramId: s[2] || '', conversion: s[4] || '', unitName: s[5] || '', unitCat: s[6] || '', protocol: s[7] || '', strings: s, fmt: fmt, desc: d,
        n: n, tick: S0.tick, raw: S0.v, t: t, eng: eng, unit: conv.unit, conv: conv, status: S1 ? S1.v : null, statusCounts: sc, monotonic: mono, dupTicks: dups, uniqueN: ut.length, dtMedian: dtMed, pollHz: dtMed > 0 ? 1 / dtMed : NaN,
        tFirst: n ? t[0] : NaN, tLast: n ? t[n - 1] : NaN, seriesCount: series.length, offset: off, bufMs: S0.h.bufMs, cap: S0.h.cap });
    }
    if (r.p !== r.n) warn.push((r.n - r.p) + ' trailing byte(s) after the last PID were ignored');
    var tf = Infinity, tl = -Infinity; pids.forEach(function (p) { if (p.n) { tf = Math.min(tf, p.tFirst); tl = Math.max(tl, p.tLast); } });
    return { fileName: fileName || '', kind: /OBD/i.test(module) ? 'generic' : 'enhanced', module: module, index: hdr.index, triggerTick: hdr.triggerTick, preMs: hdr.preMs, postMs: hdr.postMs, header: hdr, pidCount: npid, pids: pids, tFirst: tf, tLast: tl, bytes: r.n, parsedBytes: r.p, fmtFallback: fmtFallback, warnings: warn, parseMs: Date.now() - tStart };
  }
  function uniqueTimes(t) { var o = []; for (var i = 0; i < t.length; i++) if (!i || t[i] !== t[i - 1]) o.push(t[i]); return o; }
  function median(a) { if (!a.length) return NaN; var s = Array.prototype.slice.call(a).sort(function (x, y) { return x - y; }), h = s.length >> 1; return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2; }
  function medianDiff(t) { var d = []; for (var i = 1; i < t.length; i++) d.push(t[i] - t[i - 1]); return median(d); }

  /* ---------- duplicate timestamps (IDS tick resolution ≈ 15.6 ms) ---------- */
  function dedupe(t, v, mode) {
    var n = t.length, ot = [], ov = [], i = 0;
    while (i < n) { var j = i, s = 0, c = 0; while (j < n && t[j] === t[i]) { if (isFinite(v[j])) { s += v[j]; c++; } j++; } ot.push(t[i]); ov.push(mode === 'last' ? v[j - 1] : (c ? s / c : NaN)); i = j; }
    return { t: Float64Array.from(ot), v: Float64Array.from(ov) };
  }

  /* ---------- common time base ---------- */
  var NICE = [0.001, 0.002, 0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10];
  function niceDt(x) { if (!(x > 0)) return 0.05; var best = NICE[0]; NICE.forEach(function (c) { if (Math.abs(Math.log(c / x)) < Math.abs(Math.log(best / x))) best = c; }); return best; }
  function autoDt(pids) { return niceDt(median(pids.map(function (p) { return p.dtMedian; }).filter(function (x) { return x > 0; }))); }
  function makeGrid(tStart, tEnd, dt) { var t0 = Math.ceil(tStart / dt - 1e-9) * dt, n = Math.max(0, Math.floor((tEnd - t0) / dt + 1e-9) + 1); return { t0: t0, dt: dt, n: n }; }
  function gridTime(g, i) { return g.t0 + i * g.dt; }
  /* resample (t, v) (t non-decreasing, unique after dedupe) onto grid. mode 'linear' | 'zoh'. NaN outside the sampled span and across gaps > maxGap. */
  function resample(t, v, g, mode, maxGap) {
    var n = g.n, out = new Float64Array(n), m = t.length, j = 0; maxGap = maxGap > 0 ? maxGap : Infinity;
    for (var i = 0; i < n; i++) {
      var tg = g.t0 + i * g.dt;
      if (!m || tg < t[0] - 1e-9 || tg > t[m - 1] + 1e-9) { out[i] = NaN; continue; }
      while (j + 1 < m && t[j + 1] <= tg + 1e-12) j++;
      if (Math.abs(tg - t[j]) <= 1e-9 || j + 1 >= m) { out[i] = v[j]; continue; }
      var gap = t[j + 1] - t[j];
      if (mode === 'zoh') { out[i] = (tg - t[j]) <= maxGap ? v[j] : NaN; continue; }
      if (gap > maxGap) { out[i] = NaN; continue; }
      out[i] = v[j] + (v[j + 1] - v[j]) * (tg - t[j]) / gap;
    }
    return out;
  }

  /* ---------- filters (uniform grid, applied per finite run so NaN gaps never smear) ---------- */
  function runs(x) { var r = [], i = 0, n = x.length; while (i < n) { while (i < n && !isFinite(x[i])) i++; var a = i; while (i < n && isFinite(x[i])) i++; if (i > a) r.push([a, i]); } return r; }
  function perRun(x, fn) { var out = new Float64Array(x.length).fill(NaN); runs(x).forEach(function (ab) { var seg = x.subarray ? x.subarray(ab[0], ab[1]) : x.slice(ab[0], ab[1]), y = fn(Float64Array.from(seg)); out.set(y, ab[0]); }); return out; }
  function movavg(x, w) { w = Math.max(1, Math.round(w)); var h = w >> 1, n = x.length, o = new Float64Array(n), c = new Float64Array(n + 1); for (var i = 0; i < n; i++) c[i + 1] = c[i] + x[i]; for (i = 0; i < n; i++) { var a = Math.max(0, i - h), b = Math.min(n, i + h + 1); o[i] = (c[b] - c[a]) / (b - a); } return o; }
  function solveSmall(A, b) { var n = b.length, M = A.map(function (r, i) { return r.concat([b[i]]); }); for (var c = 0; c < n; c++) { var p = c; for (var r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; var tmp = M[c]; M[c] = M[p]; M[p] = tmp; if (Math.abs(M[c][c]) < 1e-14) return null; for (r = 0; r < n; r++) if (r !== c) { var f = M[r][c] / M[c][c]; for (var k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } } return M.map(function (r, i) { return r[n] / r[i]; }); }
  function polyEvalFit(xs, ys, order, at) { var m = order + 1, A = [], b = []; for (var i = 0; i < m; i++) { A.push(new Array(m).fill(0)); b.push(0); } for (var k = 0; k < xs.length; k++) { var pw = []; for (i = 0; i < 2 * m; i++) pw.push(Math.pow(xs[k], i)); for (i = 0; i < m; i++) { b[i] += ys[k] * pw[i]; for (var j = 0; j < m; j++) A[i][j] += pw[i + j]; } } var c = solveSmall(A, b); if (!c) return ys[Math.min(ys.length - 1, Math.max(0, Math.round(at)))]; var s = 0; for (i = 0; i < m; i++) s += c[i] * Math.pow(at, i); return s; }
  function savgolCoeffs(h, order) { var xs = [], out = []; for (var i = -h; i <= h; i++) xs.push(i); for (var k = 0; k < xs.length; k++) { var e = xs.map(function (_, j) { return j === k ? 1 : 0; }); out.push(polyEvalFit(xs, e, order, 0)); } return out; }
  function savgol(x, w, order) {
    var n = x.length; w = Math.max(3, Math.round(w)); if (w % 2 === 0) w++; order = Math.max(1, Math.min(order || 2, w - 2));
    if (n < w) return Float64Array.from(x);
    var h = w >> 1, c = savgolCoeffs(h, order), o = new Float64Array(n), i, k;
    for (i = h; i < n - h; i++) { var s = 0; for (k = -h; k <= h; k++) s += c[k + h] * x[i + k]; o[i] = s; }
    var xs = []; for (k = 0; k < w; k++) xs.push(k);
    var head = Array.prototype.slice.call(x, 0, w), tail = Array.prototype.slice.call(x, n - w);
    for (i = 0; i < h; i++) { o[i] = polyEvalFit(xs, head, order, i); o[n - h + i] = polyEvalFit(xs, tail, order, w - h + i); }
    return o;
  }
  function butter2(fc, fs, type) { var K = Math.tan(Math.PI * Math.min(fc, fs * 0.499) / fs), q = Math.SQRT2, n = 1 / (1 + q * K + K * K), b; if (type === 'low') b = [K * K * n, 2 * K * K * n, K * K * n]; else b = [n, -2 * n, n]; return { b: b, a: [1, 2 * (K * K - 1) * n, (1 - q * K + K * K) * n] }; }
  function lfilter(c, x, x0) { var b0 = c.b[0], b1 = c.b[1], b2 = c.b[2], a1 = c.a[1], a2 = c.a[2], G = (b0 + b1 + b2) / (1 + a1 + a2), z2 = (b2 - a2 * G) * x0, z1 = (b1 - a1 * G) * x0 + z2, n = x.length, y = new Float64Array(n); for (var i = 0; i < n; i++) { var xi = x[i], yi = b0 * xi + z1; z1 = b1 * xi - a1 * yi + z2; z2 = b2 * xi - a2 * yi; y[i] = yi; } return y; }
  function filtfilt(c, x, padlen) { var n = x.length; if (n < 4) return Float64Array.from(x); var p = Math.max(1, Math.min(n - 1, padlen)), m = n + 2 * p, e = new Float64Array(m), i; for (i = 0; i < p; i++) e[i] = 2 * x[0] - x[p - i]; for (i = 0; i < n; i++) e[p + i] = x[i]; for (i = 0; i < p; i++) e[p + n + i] = 2 * x[n - 1] - x[n - 2 - i]; var y = lfilter(c, e, e[0]); y.reverse(); y = lfilter(c, y, y[0]); y.reverse(); return y.slice(p, p + n); }
  function ema(x, alpha) { var n = x.length, o = new Float64Array(n); if (!n) return o; o[0] = x[0]; for (var i = 1; i < n; i++) o[i] = o[i - 1] + alpha * (x[i] - o[i - 1]); return o; }
  /* spec: {type:'none'|'movavg'|'savgol'|'butterlp'|'butterhp'|'ema', win (s), order, fc (Hz), tau (s)} */
  function applyFilter(x, dt, spec) {
    if (!spec || !spec.type || spec.type === 'none') return x;
    var fs = 1 / dt;
    switch (spec.type) {
      case 'movavg': return perRun(x, function (s) { return movavg(s, Math.max(1, Math.round((spec.win || 0.5) / dt))); });
      case 'savgol': return perRun(x, function (s) { return savgol(s, Math.max(3, Math.round((spec.win || 0.5) / dt)), spec.order || 2); });
      case 'butterlp': if (!(spec.fc > 0) || spec.fc >= fs / 2) return x; return perRun(x, function (s) { return filtfilt(butter2(spec.fc, fs, 'low'), s, Math.max(9, Math.round(3 * fs / spec.fc))); });
      case 'butterhp': if (!(spec.fc > 0) || spec.fc >= fs / 2) return x; return perRun(x, function (s) { return filtfilt(butter2(spec.fc, fs, 'high'), s, Math.max(9, Math.round(3 * fs / spec.fc))); });
      case 'ema': return perRun(x, function (s) { return ema(s, 1 - Math.exp(-dt / Math.max(1e-6, spec.tau || 0.2))); });
    }
    return x;
  }
  function butterMag2(f, fc, fs) { var r = Math.tan(Math.PI * f / fs) / Math.tan(Math.PI * fc / fs); return 1 / (1 + Math.pow(r, 4)); }

  /* ---------- phase / time shift: y(t) = x(t − s), fractional (linear) on the grid. s > 0 delays (moves right). ---------- */
  function shift(x, dt, s) {
    if (!s) return x; var n = x.length, o = new Float64Array(n), k = s / dt;
    for (var i = 0; i < n; i++) { var p = i - k, a = Math.floor(p), f = p - a; if (a < 0 || a >= n || (f > 1e-9 && a + 1 >= n)) { o[i] = NaN; continue; } o[i] = f > 1e-9 ? x[a] + (x[a + 1] - x[a]) * f : x[a]; }
    return o;
  }
  function gainOffset(x, g, b) { if ((g === 1 || g === undefined) && !b) return x; var o = new Float64Array(x.length); for (var i = 0; i < x.length; i++) o[i] = x[i] * g + (b || 0); return o; }
  function mapUnit(x, f) { if (!f) return x; var o = new Float64Array(x.length); for (var i = 0; i < x.length; i++) o[i] = f(x[i]); return o; }

  /* ---------- math channels ---------- */
  var BIN = { '+': function (a, b) { return a + b; }, '-': function (a, b) { return a - b; }, '*': function (a, b) { return a * b; }, '/': function (a, b) { return b === 0 ? NaN : a / b; }, absdiff: function (a, b) { return Math.abs(a - b); } };
  function binary(a, b, op) { var f = BIN[op]; if (!f) throw new Error('Unknown operation ' + op); var n = Math.min(a.length, b.length), o = new Float64Array(n); for (var i = 0; i < n; i++) o[i] = f(a[i], b[i]); return o; }
  function deriv(x, dt) { var n = x.length, o = new Float64Array(n).fill(NaN); for (var i = 0; i < n; i++) { var l = i > 0 && isFinite(x[i - 1]) ? i - 1 : i, r = i < n - 1 && isFinite(x[i + 1]) ? i + 1 : i; if (r > l && isFinite(x[l]) && isFinite(x[r])) o[i] = (x[r] - x[l]) / ((r - l) * dt); } return o; }
  function stats(x, i0, i1) { i0 = Math.max(0, i0 || 0); i1 = Math.min(x.length, i1 === undefined ? x.length : i1); var mn = Infinity, mx = -Infinity, s = 0, c = 0; for (var i = i0; i < i1; i++) { var v = x[i]; if (!isFinite(v)) continue; if (v < mn) mn = v; if (v > mx) mx = v; s += v; c++; } return c ? { min: mn, max: mx, avg: s / c, n: c } : { min: NaN, max: NaN, avg: NaN, n: 0 }; }
  function pearson(a, b, lag) { lag = lag || 0; var sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, c = 0, n = Math.min(a.length, b.length); for (var i = 0; i < n; i++) { var j = i + lag; if (j < 0 || j >= n) continue; var x = a[i], y = b[j]; if (!isFinite(x) || !isFinite(y)) continue; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; c++; } if (c < 3) return NaN; var cv = sxy - sx * sy / c, vx = sxx - sx * sx / c, vy = syy - sy * sy / c; return vx > 0 && vy > 0 ? cv / Math.sqrt(vx * vy) : NaN; }
  /* best lag (samples) of b relative to a: r(a[i], b[i+lag]); lag > 0 means b responds later than a */
  function crossCorr(a, b, maxLag) { var best = { lag: 0, r: pearson(a, b, 0) }, r0 = best.r; for (var L = -maxLag; L <= maxLag; L++) { var r = pearson(a, b, L); if (isFinite(r) && (!isFinite(best.r) || Math.abs(r) > Math.abs(best.r))) best = { lag: L, r: r }; } return { r0: r0, lag: best.lag, r: best.r }; }
  function rollingCorr(a, b, w) { var n = Math.min(a.length, b.length), h = Math.max(1, w >> 1), o = new Float64Array(n).fill(NaN); for (var i = 0; i < n; i++) { var lo = Math.max(0, i - h), hi = Math.min(n, i + h + 1), sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, c = 0; for (var k = lo; k < hi; k++) { var x = a[k], y = b[k]; if (!isFinite(x) || !isFinite(y)) continue; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; c++; } if (c >= 3) { var cv = sxy - sx * sy / c, vx = sxx - sx * sx / c, vy = syy - sy * sy / c; o[i] = vx > 1e-12 && vy > 1e-12 ? cv / Math.sqrt(vx * vy) : NaN; } } return o; }
  function zscore(x) { var s = stats(x), v = 0, c = 0, i; for (i = 0; i < x.length; i++) if (isFinite(x[i])) { v += (x[i] - s.avg) * (x[i] - s.avg); c++; } var sd = c > 1 ? Math.sqrt(v / (c - 1)) : NaN, o = new Float64Array(x.length); for (i = 0; i < x.length; i++) o[i] = sd > 0 ? (x[i] - s.avg) / sd : NaN; return o; }

  /* ---------- PID groups and math presets ---------- */
  var GROUPS = [
    { key: 'key', label: 'Key PIDs', ids: ['RPM', 'MAF', 'SHRTFT1|SFT1', 'SHRTFT2|SFT2', 'EQ_RAT11', 'VCT_INT_ACT1|LOAD'] },
    { key: 'vct', label: 'VCT', re: /^VCT/ },
    { key: 'fuel', label: 'Fuel Trims & Lambda', re: /FT\d$|^SFT|^LFT|EQ_?RAT|O2S|FUELSYS/ },
    { key: 'cyl', label: 'Cylinder Balance', re: /^CYL_\d+_ACCL$/ },
    { key: 'air', label: 'Airflow & Throttle', re: /^(MAF|LOAD|ALV|BARO|APP|APP_E|ETC|ETC_.*|TP\d|TAC_PCT|ETC_TAC_PCT)$/ },
    { key: 'ign', label: 'Ignition & Engine', re: /^(RPM|SPARKADV|KNOCK_\d|CHT|ECT|RUNTM|VSS|VS|VPWR|FF_INF)$/ }
  ];
  function resolveId(ids, alt) { var opts = alt.split('|'); for (var i = 0; i < opts.length; i++) if (ids.indexOf(opts[i]) >= 0) return opts[i]; return null; }
  function groupIds(group, ids) { if (group.re) return ids.filter(function (id) { return group.re.test(id); }); return group.ids.map(function (a) { return resolveId(ids, a); }).filter(Boolean).filter(function (v, i, a) { return a.indexOf(v) === i; }); }
  var MATH_PRESETS = [
    { name: 'TFT1', label: 'Total Fuel Trim Bank 1 (STFT1 + LTFT1)', def: { type: 'bin', op: '+', a: 'SHRTFT1|SFT1', b: 'LONGFT1|LFT1' } },
    { name: 'TFT2', label: 'Total Fuel Trim Bank 2 (STFT2 + LTFT2)', def: { type: 'bin', op: '+', a: 'SHRTFT2|SFT2', b: 'LONGFT2|LFT2' } },
    { name: 'FT_B1_B2', label: 'Bank 1 vs Bank 2 Fuel Trim Diff ((S+L)1 − (S+L)2)', def: { type: 'expr', expr: '({SHRTFT1|SFT1} + {LONGFT1|LFT1}) - ({SHRTFT2|SFT2} + {LONGFT2|LFT2})' } },
    { name: 'STFT_B1_B2', label: 'STFT Bank 1 − Bank 2', def: { type: 'bin', op: '-', a: 'SHRTFT1|SFT1', b: 'SHRTFT2|SFT2' } },
    { name: 'VCT_INT_ERR1', label: 'VCT Intake Error B1 (Desired − Actual)', def: { type: 'bin', op: '-', a: 'VCT_INTK_DSD', b: 'VCT_INT_ACT1' } },
    { name: 'VCT_INT_ERR2', label: 'VCT Intake Error B2 (Desired − Actual)', def: { type: 'bin', op: '-', a: 'VCT_INTK_DSD', b: 'VCT_INT_ACT2' } },
    { name: 'VCT_EXH_ERR1', label: 'VCT Exhaust Error B1 (Desired − Actual)', def: { type: 'bin', op: '-', a: 'VCT_EXH_DSD', b: 'VCT_EXH_ACT1' } },
    { name: 'VCT_EXH_ERR2', label: 'VCT Exhaust Error B2 (Desired − Actual)', def: { type: 'bin', op: '-', a: 'VCT_EXH_DSD', b: 'VCT_EXH_ACT2' } },
    { name: 'VCT_FT1_CORR', label: 'VCT vs Fuel Trim B1: rolling correlation (VCT_INT_ACT1 vs STFT1, 5 s)', def: { type: 'corr', a: 'VCT_INT_ACT1', b: 'SHRTFT1|SFT1', win: 5 } },
    { name: 'VCT_FT1_ZDIFF', label: 'VCT vs Fuel Trim B1: z-score difference (VCT_INT_ACT1 − STFT1)', def: { type: 'zdiff', a: 'VCT_INT_ACT1', b: 'SHRTFT1|SFT1' } },
    { name: 'LAM_ERR1', label: 'Lambda Error B1 (Desired − Actual)', def: { type: 'bin', op: '-', a: 'EQRAT11_DSD|EQ_RAT', b: 'EQ_RAT11' } },
    { name: 'LAM_ERR2', label: 'Lambda Error B2 (Desired − Actual)', def: { type: 'bin', op: '-', a: 'EQRAT_DSD21|EQ_RAT', b: 'EQ_RAT21' } },
    { name: 'ETC_ERR', label: 'Throttle Error (ETC Desired − Actual)', def: { type: 'bin', op: '-', a: 'ETC_DSD', b: 'ETC_ACT' } },
    { name: 'TP_SPLIT', label: 'TP1 vs TP2 |difference|', def: { type: 'bin', op: 'absdiff', a: 'TP1', b: 'TP2' } },
    { name: 'CYL_SPREAD', label: 'Cylinder Accel Spread (max − min of CYL_1…8)', def: { type: 'expr', expr: 'max({CYL_1_ACCL},{CYL_2_ACCL},{CYL_3_ACCL},{CYL_4_ACCL},{CYL_5_ACCL},{CYL_6_ACCL},{CYL_7_ACCL},{CYL_8_ACCL}) - min({CYL_1_ACCL},{CYL_2_ACCL},{CYL_3_ACCL},{CYL_4_ACCL},{CYL_5_ACCL},{CYL_6_ACCL},{CYL_7_ACCL},{CYL_8_ACCL})' } },
    { name: 'MAF_PER_KRPM', label: 'Airflow per 1000 RPM (MAF / RPM × 1000)', def: { type: 'expr', expr: '{MAF} / {RPM} * 1000' } },
    { name: 'DRPM', label: 'dRPM/dt', def: { type: 'deriv', a: 'RPM' } },
    { name: 'DTP1', label: 'dTP1/dt (throttle rate)', def: { type: 'deriv', a: 'TP1|TAC_PCT|ETC_TAC_PCT' } }
  ];
  /* resolve a preset against available ids -> concrete def or null */
  function resolvePreset(p, ids) {
    var d = p.def, o = {}, k; for (k in d) o[k] = d[k];
    if (d.a) { o.a = resolveId(ids, d.a); if (!o.a) return null; }
    if (d.b) { o.b = resolveId(ids, d.b); if (!o.b) return null; }
    if (d.expr) { var bad = false; o.expr = d.expr.replace(/\{([^}]+)\}/g, function (_, alt) { var r = resolveId(ids, alt); if (!r) bad = true; return r || 'X'; }); if (bad) return null; }
    return o;
  }
  function mathUnit(def, units) { var ua = units[def.a] || '', ub = units[def.b] || ''; if (def.type === 'bin') return (def.op === '+' || def.op === '-' || def.op === 'absdiff') ? (ua === ub ? ua : '') : ''; if (def.type === 'deriv') return (ua || 'u') + '/s'; if (def.type === 'corr') return 'r'; if (def.type === 'zdiff') return 'σ'; return ''; }
  /* evaluate a math def on processed arrays (vars: id -> Float64Array on the grid). WS = Scope Analyzer expression engine (CSP-safe parser) for type 'expr'. */
  function evalMath(def, vars, g, WS) {
    function V(id) { var v = vars[id]; if (!v) throw new Error('Unknown channel "' + id + '"'); return v; }
    switch (def.type) {
      case 'bin': return binary(V(def.a), V(def.b), def.op);
      case 'deriv': return deriv(V(def.a), g.dt);
      case 'corr': return rollingCorr(V(def.a), V(def.b), Math.max(3, Math.round((def.win || 5) / g.dt)));
      case 'zdiff': return binary(zscore(V(def.a)), zscore(V(def.b)), '-');
      case 'expr': {
        if (!WS) throw new Error('Expression engine not loaded');
        var ast = WS.parse(def.expr), used = WS.idents(ast), vv = {}, k;
        for (k in used) { if (vars[k]) vv[k] = Float32Array.from(vars[k]); else if (vars[k.toUpperCase()]) vv[k] = Float32Array.from(vars[k.toUpperCase()]); }
        var r = WS.evaluate(ast, { n: g.n, dt: g.dt, t0: g.t0, vars: vv }); return Float64Array.from(r);
      }
    }
    throw new Error('Unknown math type ' + def.type);
  }


  /* ---------- live vs Normal Values reference ---------- */
  function matchSessions(live, ref) {
    var rm = {}, out = { matched: [], liveOnly: [], refOnly: [] };
    ref.pids.forEach(function (p) { rm[p.id] = p; });
    live.pids.forEach(function (p) { if (rm[p.id]) { out.matched.push({ id: p.id, live: p, ref: rm[p.id] }); delete rm[p.id]; } else out.liveOnly.push(p.id); });
    for (var k in rm) out.refOnly.push(k);
    return out;
  }
  /* channel (t, eng) -> common grid: dedupe (mean for linear, last for ZOH), unit map, resample. offset (s) shifts the source in time (reference alignment). */
  function toGrid(p, g, mode, gapFactor, offset, unitF) {
    var t = p.t, v = p.eng, n = t.length, tt = new Float64Array(n), vv = new Float64Array(n), off = offset || 0;
    for (var i = 0; i < n; i++) { tt[i] = t[i] + off; vv[i] = unitF ? unitF(v[i]) : v[i]; }
    var d = dedupe(tt, vv, mode === 'zoh' ? 'last' : 'mean'), mg = gapFactor > 0 && p.dtMedian > 0 ? Math.max(gapFactor * p.dtMedian, 0.25) : Infinity;
    return resample(d.t, d.v, g, mode, mg);
  }
  function deltaStats(a, b, i0, i1) { i0 = Math.max(0, i0 || 0); i1 = Math.min(a.length, b.length, i1 === undefined ? Infinity : i1); var s = 0, ss = 0, c = 0, mx = 0; for (var i = i0; i < i1; i++) { var d = a[i] - b[i]; if (!isFinite(d)) continue; s += d; ss += d * d; c++; if (Math.abs(d) > Math.abs(mx)) mx = d; } return c ? { mean: s / c, rms: Math.sqrt(ss / c), maxAbs: mx, n: c } : { mean: NaN, rms: NaN, maxAbs: NaN, n: 0 }; }

  /* ---------- CSV ---------- */
  function fmtNum(v) { if (!isFinite(v)) return ''; var a = Math.abs(v); return a !== 0 && (a < 1e-4 || a >= 1e7) ? v.toExponential(6) : String(+v.toPrecision(7)); }
  function toCSV(g, cols, meta) {
    var L = []; if (meta) meta.forEach(function (m) { L.push('# ' + String(m).replace(/[\r\n]+/g, ' ')); });
    var q = function (s) { s = String(s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    L.push(['t_s'].concat(cols.map(function (c) { return q(c.name + (c.unit ? ' [' + c.unit + ']' : '')); })).join(','));
    for (var i = 0; i < g.n; i++) { var row = [fmtNum(+(g.t0 + i * g.dt).toFixed(6))]; for (var k = 0; k < cols.length; k++) row.push(fmtNum(cols[k].data[i])); L.push(row.join(',')); }
    return L.join('\n') + '\n';
  }

  /* ---------- ZIP (store / deflate via the browser's built-in DecompressionStream; no libraries) ---------- */
  function readZipEntries(buf) {
    var dv = new DataView(buf), n = buf.byteLength, e = -1;
    for (var p = n - 22; p >= Math.max(0, n - 65557); p--) if (dv.getUint32(p, true) === 0x06054b50) { e = p; break; }
    if (e < 0) throw new Error('Not a ZIP file (no end-of-central-directory record)');
    var cnt = dv.getUint16(e + 10, true), cd = dv.getUint32(e + 16, true), out = [], b = new Uint8Array(buf);
    for (var i = 0; i < cnt; i++) {
      if (dv.getUint32(cd, true) !== 0x02014b50) throw new Error('Corrupt ZIP central directory');
      var flags = dv.getUint16(cd + 8, true), method = dv.getUint16(cd + 10, true), csz = dv.getUint32(cd + 20, true), usz = dv.getUint32(cd + 24, true), fnl = dv.getUint16(cd + 28, true), exl = dv.getUint16(cd + 30, true), cml = dv.getUint16(cd + 32, true), lho = dv.getUint32(cd + 42, true), name = '';
      for (var k = 0; k < fnl; k++) name += String.fromCharCode(b[cd + 46 + k]);
      var lfn = dv.getUint16(lho + 26, true), lex = dv.getUint16(lho + 28, true), start = lho + 30 + lfn + lex;
      out.push({ name: name, method: method, encrypted: !!(flags & 1), csize: csz, usize: usz, start: start });
      cd += 46 + fnl + exl + cml;
    }
    return out;
  }
  function inflateEntry(buf, ent) {
    var data = new Uint8Array(buf, ent.start, ent.csize);
    if (ent.encrypted) return Promise.reject(new Error(ent.name + ': encrypted ZIP entries are not supported'));
    if (ent.method === 0) return Promise.resolve(data.slice().buffer);
    if (ent.method !== 8) return Promise.reject(new Error(ent.name + ': unsupported ZIP compression method ' + ent.method));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('This browser cannot unzip (no DecompressionStream). Extract the .ddl files first.'));
    var ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(data); w.close();
    var rd = ds.readable.getReader(), parts = [], len = 0;
    function pump() { return rd.read().then(function (r) { if (r.done) { var o = new Uint8Array(len), q = 0; parts.forEach(function (c) { o.set(c, q); q += c.length; }); return o.buffer; } parts.push(r.value); len += r.value.length; return pump(); }); }
    return pump();
  }
  function unzipDDL(buf) {
    var ents = readZipEntries(buf).filter(function (e) { return /\.ddl$/i.test(e.name); });
    return Promise.all(ents.map(function (e) { return inflateEntry(buf, e).then(function (ab) { return { name: e.name.split('/').pop(), buffer: ab }; }); }));
  }

  root.IDS = { parseDDL: parseDDL, CONV: CONV, patternConv: patternConv, conversionFor: conversionFor, verifySnapshot: verifySnapshot, UNIT_BY_CAT: UNIT_BY_CAT, US: US, unitFor: unitFor, FUELSYS: FUELSYS, VCTSYS: VCTSYS,
    dedupe: dedupe, median: median, medianDiff: medianDiff, niceDt: niceDt, autoDt: autoDt, makeGrid: makeGrid, gridTime: gridTime, resample: resample,
    runs: runs, movavg: movavg, savgol: savgol, savgolCoeffs: savgolCoeffs, butter2: butter2, filtfilt: filtfilt, butterMag2: butterMag2, ema: ema, applyFilter: applyFilter, shift: shift, gainOffset: gainOffset, mapUnit: mapUnit,
    binary: binary, deriv: deriv, stats: stats, pearson: pearson, crossCorr: crossCorr, rollingCorr: rollingCorr, zscore: zscore, GROUPS: GROUPS, groupIds: groupIds, resolveId: resolveId, MATH_PRESETS: MATH_PRESETS, resolvePreset: resolvePreset, mathUnit: mathUnit, evalMath: evalMath,
    matchSessions: matchSessions, toGrid: toGrid, deltaStats: deltaStats, toCSV: toCSV, fmtNum: fmtNum, readZipEntries: readZipEntries, inflateEntry: inflateEntry, unzipDDL: unzipDDL, safeId: safeId, fmtTok: fmtTok, recordingText: recordingText, recordingNames: recordingNames };
})(typeof window !== 'undefined' ? window : globalThis);
