/* OnsitePASS Scope Analyzer — Ford Power Stroke® engine (Tab 4) + shared CKP/CMP helpers (Tab 2 generic).
   Timing rules from "Volume 1: Diesel Cam Timing" (6.0L / 6.4L / 4.5L). Pure functions; no DOM. */
(function (root) {
  'use strict';
  var ENGINES = [
    { id: '7.3', name: '7.3L Power Stroke®', active: false },
    { id: '6.0', name: '6.0L Power Stroke®', active: true, cyl: 8, teeth: 60, missing: 2, nominal: 11, kgTooth: 11.0, tol: 1, tdcStep: 90,
      firing: [1, 2, 7, 3, 4, 5, 6, 8], seqAfterCmp: [7, 3, 4, 5, 6, 8, 1, 2], pairs: [[1, 4], [2, 5], [7, 6], [3, 8]], cmpTdc: 'TDC #7 / #6',
      where: 'negative half of CKP tooth 11, counted right-to-left from the missing-tooth gap (≈66° before the gap)' },
    { id: '6.4', name: '6.4L Power Stroke®', active: true, cyl: 8, teeth: 60, missing: 2, nominal: 11, kgTooth: 11.25, tol: 1, tdcStep: 90,
      firing: [1, 2, 7, 3, 4, 5, 6, 8], seqAfterCmp: [7, 3, 4, 5, 6, 8, 1, 2], pairs: [[1, 4], [2, 5], [7, 6], [3, 8]], cmpTdc: 'TDC #7 / #6 (same architecture as 6.0L)',
      where: 'tooth 11, slightly further left (earlier) than the 6.0L' },
    { id: '6.7', name: '6.7L Power Stroke®', active: false },
    { id: '4.5', name: '4.5L Power Stroke®', active: true, cyl: 6, teeth: 60, missing: 2, nominal: 21, kgTooth: 21.0, tol: 1, tdcStep: 120,
      firing: [1, 2, 5, 6, 3, 4], seqAfterCmp: [1, 2, 5, 6, 3, 4], pairs: [[1, 6], [2, 3], [5, 4]], cmpTdc: 'TDC #1 / #6 (assumed: dip sequence starts at #1)',
      where: 'middle of CKP tooth 21, counted right-to-left from the missing-tooth gap (≈126° before the gap)' },
    { id: '3.0', name: '3.0L Power Stroke®', active: false },
    { id: '3.3', name: '3.3L Power Stroke®', active: false }
  ];
  function engine(id) { for (var i = 0; i < ENGINES.length; i++) if (ENGINES[i].id === id || ENGINES[i].name === id) return ENGINES[i]; return null; }
  var RUN_RPM = 450;

  /* ---------- small stats ---------- */
  function sub(x, maxN) { var st = Math.max(1, Math.floor(x.length / (maxN || 200000))), a = []; for (var i = 0; i < x.length; i += st) if (isFinite(x[i])) a.push(x[i]); return a; }
  function pct(x, q) { var a = sub(x).sort(function (p, r) { return p - r; }); if (!a.length) return NaN; return a[Math.min(a.length - 1, Math.max(0, Math.floor(q * (a.length - 1))))]; }
  function median(a) { var b = Array.prototype.slice.call(a).filter(function (v) { return isFinite(v); }).sort(function (p, r) { return p - r; }); if (!b.length) return NaN; var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function mean(a) { var s = 0, n = 0; for (var i = 0; i < a.length; i++) if (isFinite(a[i])) { s += a[i]; n++; } return n ? s / n : NaN; }
  function std(a) { var m = mean(a), s = 0, n = 0; for (var i = 0; i < a.length; i++) if (isFinite(a[i])) { s += (a[i] - m) * (a[i] - m); n++; } return n > 1 ? Math.sqrt(s / (n - 1)) : 0; }
  function lowerBound(a, v) { var lo = 0, hi = a.length; while (lo < hi) { var m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo; }
  function interp(x, xs, ys) { var n = xs.length; if (!n || !(x >= xs[0] && x <= xs[n - 1])) return NaN; var k = lowerBound(xs, x); if (k === 0) return ys[0]; var a = xs[k - 1], b = xs[k]; return ys[k - 1] + (ys[k] - ys[k - 1]) * (b > a ? (x - a) / (b - a) : 0); }
  function mod(a, m) { return ((a % m) + m) % m; }

  /* ---------- signal type: analog VR (bipolar AC) vs digital square ---------- */
  function classify(x) {
    var a = sub(x, 100000); if (a.length < 32) return { type: 'flat', flat: true };
    var s = a.slice().sort(function (p, r) { return p - r; }), lo = s[Math.floor(0.002 * (s.length - 1))], hi = s[Math.floor(0.998 * (s.length - 1))], md = s[s.length >> 1], span = hi - lo;
    if (!(span > 1e-6)) return { type: 'flat', flat: true, lo: lo, hi: hi, bias: md };
    var near = 0, mid = 0; for (var i = 0; i < a.length; i++) { var u = (a[i] - lo) / span; if (u < 0.15 || u > 0.85) near++; else if (u > 0.3 && u < 0.7) mid++; }
    // v2.1.1: square wave on the rails, OR an open-collector / pull-up PCM output with finite rise/fall slew (railFrac ~0.65,
    // midFrac ~0.2, median on a rail). Analog VR (CKP or single-peg CMP) sits mid-span with railFrac < 0.15 and midFrac > 0.7.
    var railFrac = near / a.length, midFrac = mid / a.length, m = (md - lo) / span;
    var digital = (railFrac > 0.88 && (m < 0.2 || m > 0.8)) || (railFrac >= 0.55 && midFrac <= 0.35 && (m < 0.08 || m > 0.92));
    // v2.4 change 12: a clipped / range-limited analog VR (e.g. a single-peg CMP whose negative lobe hits the scope range) can sit
    // near one rail most of the time and look "digital". A VR lobe pair swings BOTH above and below its resting level; a Hall /
    // PCM output only leaves its rest rail in ONE direction (edge ringing is a few samples). Bipolar → Analog VR.
    var bip = null;
    if (digital) { var up = 0, dn = 0, e = 0.06 * span; for (i = 0; i < a.length; i++) { if (a[i] > md + e) up++; else if (a[i] < md - e) dn++; }
      var mi = Math.min(up, dn), mj = Math.max(up, dn); bip = { up: up, dn: dn };
      if (mi >= 0.0015 * a.length && mi >= 0.12 * mj) { digital = false; bip.clippedAnalog = true; } }
    return { type: digital ? 'digital' : 'analog', railFrac: railFrac, midFrac: midFrac, medPos: m, lo: lo, hi: hi, bias: digital ? NaN : md, span: span, clipped: !!(bip && bip.clippedAnalog) };
  }
  function edgeRate(x, dt, cl) { // transitions per second (digital) or zero crossings (analog, bias removed)
    cl = cl || classify(x); if (cl.flat) return 0; var c;
    if (cl.type === 'digital') c = digitalEdges(x, cl); else c = vrCrossings(x, cl.bias, 0.12 * Math.max(cl.hi - cl.bias, cl.bias - cl.lo));
    return (c.fall.length + c.rise.length) / (x.length * dt);
  }
  /* ---------- crossings ---------- */
  // zero crossings of (x - bias) with hysteresis h; fractional sample indices (linear interpolation at 0)
  function vrCrossings(x, bias, h) {
    var n = x.length, fall = [], rise = [], st = 0, lastT = 0;
    for (var i = 0; i < n; i++) {
      var v = x[i] - bias;
      if (st >= 0 && v < -h) { if (st > 0) { var j = i - 1; while (j > lastT && !(x[j] - bias >= 0)) j--; var a = x[j] - bias, b = x[j + 1] - bias; fall.push(j + (a - b !== 0 ? a / (a - b) : 0)); } st = -1; lastT = i; }
      else if (st <= 0 && v > h) { if (st < 0) { var k = i - 1; while (k > lastT && !(x[k] - bias <= 0)) k--; var c = x[k] - bias, d = x[k + 1] - bias; rise.push(k + (c - d !== 0 ? c / (c - d) : 0)); } st = 1; lastT = i; }
      else if ((st > 0 && v > h) || (st < 0 && v < -h)) lastT = i;
    }
    return { fall: fall, rise: rise };
  }
  // digital threshold crossings at mid level with hysteresis (fractional, linear interpolation at mid)
  function digitalEdges(x, cl) {
    cl = cl || classify(x); var mid = (cl.lo + cl.hi) / 2, h = 0.2 * (cl.hi - cl.lo), n = x.length, fall = [], rise = [], st = 0;
    for (var i = 1; i < n; i++) {
      if (st >= 0 && x[i] < mid - h) { if (st > 0) { var j = i - 1; while (j > 0 && x[j] < mid) j--; fall.push(j + (x[j] - mid) / (x[j] - x[j + 1])); } st = -1; }
      else if (st <= 0 && x[i] > mid + h) { if (st < 0) { var k = i - 1; while (k > 0 && x[k] > mid) k--; rise.push(k + (mid - x[k]) / (x[k + 1] - x[k])); } st = 1; }
    }
    return { fall: fall, rise: rise, mid: mid };
  }
  /* ---------- CKP teeth (analog VR or digital CKP-O) ---------- */
  function findGaps(c, ratio) {
    var n = c.length, d = new Float64Array(Math.max(0, n - 1)), gaps = [];
    for (var i = 0; i < d.length; i++) d[i] = c[i + 1] - c[i];
    for (i = 0; i < d.length; i++) {
      var nb = []; for (var k = Math.max(0, i - 7); k <= Math.min(d.length - 1, i + 7); k++) if (k !== i) nb.push(d[k]);
      nb.sort(function (p, r) { return p - r; }); var ref = nb[Math.floor(nb.length * 0.4)];
      if (d[i] > (ratio || 2.2) * ref) gaps.push({ i: i, r: d[i] / ref });
    }
    return gaps;
  }
  /* 2.5.1 item 17 helpers: cranking detection, 3-sample median (removes single-sample spikes; identical on monotone edges), noise sigma, crossing debounce */
  var CRANK_RPM = 600;
  function median3(x) { var n = x.length, y = new Float32Array(n); if (!n) return y; y[0] = x[0]; y[n - 1] = x[n - 1]; for (var i = 1; i < n - 1; i++) { var a = x[i - 1], b = x[i], c = x[i + 1]; y[i] = a > b ? (b > c ? b : (a > c ? c : a)) : (a > c ? a : (b > c ? c : b)); } return y; }
  function noiseSigma(x, xm, bias) { var n = x.length, st = Math.max(1, Math.floor(n / 200000)), d = []; for (var i = 1; i < n - 1; i += st) d.push(Math.abs(x[i] - xm[i])); d.sort(function (a, b) { return a - b; }); var md = d[d.length >> 1] || 0; return 1.4826 * md || 0; }
  function debounce(c) { if (c.length < 3) return c; var out = [], ivs = [], i = 0; var gm = []; for (var k = 1; k < c.length; k++) gm.push(c[k] - c[k - 1]); gm.sort(function (a, b) { return a - b; }); var ref0 = gm[gm.length >> 1];
    while (i < c.length) { var ref = ivs.length >= 3 ? ivs.slice(-8).sort(function (a, b) { return a - b; })[Math.min(ivs.length, 8) >> 1] : ref0, j = i, sum = c[i]; while (j + 1 < c.length && c[j + 1] - c[j] < 0.3 * ref) { j++; sum += c[j]; } var v = sum / (j - i + 1); if (out.length) { var iv = v - out[out.length - 1]; if (iv < 2.2 * ref) ivs.push(iv); } out.push(v); i = j + 1; }
    return out; }
  function crankDecide(x, cr, dt, teeth, bias, h, forced) {
    var f = cr.fall, n = f.length, slow = 0, tot = 0, rpmS = [], rpmAll = [], ampS = [];
    for (var i = 1; i < n; i++) { var iv = (f[i] - f[i - 1]) * dt; if (!(iv > 0)) continue; var rpm = 60 / (teeth * iv); if (rpm > 20000) continue; tot++; rpmAll.push(rpm); if (rpm <= CRANK_RPM) { slow++; rpmS.push(rpm); if (slow % 7 === 1) { var a = Math.floor(f[i - 1]), b = Math.ceil(f[i]), mx = 0; for (var q = a; q <= b && q < x.length; q += Math.max(1, (b - a) >> 6)) { var v = Math.abs(x[q] - bias); if (v > mx) mx = v; } ampS.push(mx); } } }
    var md = function (a) { a = a.slice().sort(function (p, q) { return p - q; }); return a.length ? a[a.length >> 1] : NaN; };
    var frac = tot ? slow / tot : 0, rpmMed = md(rpmAll), rpmCrank = md(rpmS), ampCrank = md(ampS);
    var autoMode = frac >= 0.25 ? 'cranking' : 'running';
    var reason = (frac * 100).toFixed(0) + ' % of the tooth intervals turn at cranking speed (≤ ' + CRANK_RPM + ' RPM' + (rpmS.length ? ', median ' + rpmCrank.toFixed(0) + ' RPM there' : '') + ')' + (isFinite(ampCrank) ? '; CKP swing there ≈ ' + ampCrank.toFixed(2) + ' V' + '' : '') + '; capture median ' + (isFinite(rpmMed) ? rpmMed.toFixed(0) : '—') + ' RPM';
    var o = { how: forced === 'cranking' || forced === 'running' ? 'forced' : 'auto', autoMode: autoMode, crankFrac: frac, rpmMedian: rpmMed, rpmCranking: rpmCrank, ampCrankingV: ampCrank, reason: reason };
    o.mode = o.how === 'forced' ? forced : autoMode;
    if (o.how === 'forced' && forced !== autoMode) o.warn = 'Mode is set to ' + forced.toUpperCase() + ' but the CKP looks like ' + autoMode.toUpperCase() + ': ' + reason + '. The CKP is read the ' + forced + ' way because you chose it.';
    return o;
  }
  function ckpTeeth(x, dt, opt) {
    opt = opt || {}; var teeth = opt.teeth || 60, missing = opt.missing || 2, present = teeth - missing, cl = opt.cl || classify(x), out = { digital: cl.type === 'digital', cl: cl, notices: [] };
    var cand = [];
    if (out.digital) {
      var e = digitalEdges(x, cl);
      [{ c: e.fall, other: e.rise, pol: 1 }, { c: e.rise, other: e.fall, pol: -1 }].forEach(function (o) { var g = findGaps(o.c); cand.push({ centers: o.c, other: o.other, pol: o.pol, gaps: g }); });
      // digital: falling & rising both show the gap; polarity = the edge whose following state is short (tooth-low portion), resolved below by gap level
      out.bias = NaN;
    } else {
      var bias = opt.bias !== undefined ? opt.bias : cl.bias, amp = Math.max(pct(x, 0.995) - bias, bias - pct(x, 0.005)), h = (opt.hyst || 0.06) * amp, cr = vrCrossings(x, bias, h);
      out.bias = bias; out.amp = amp;
      // 2.5.1 item 17: cranking vs running decides the zero-crossing noise margin and the tooth counting
      var cm = crankDecide(x, cr, dt, teeth, bias, h, opt.crankMode); out.crank = cm;
      if (cm.mode === 'cranking') {
        var xm = median3(x), sg = noiseSigma(x, xm, bias), h2 = Math.max(h, 5 * sg); cm.noiseV = sg; cm.hyst = h2; cm.hystRunning = h;
        var cr2 = vrCrossings(xm, bias, h2), f0 = cr2.fall.length, r0 = cr2.rise.length; cr2.fall = debounce(cr2.fall); cr2.rise = debounce(cr2.rise);
        cm.spikesRemoved = (cr.fall.length - f0) + (cr.rise.length - r0); cm.merged = (f0 - cr2.fall.length) + (r0 - cr2.rise.length); cm.crossBefore = cr.fall.length; cm.crossAfter = cr2.fall.length; cr = cr2;
        out.notices.push({ level: 'info', code: 'crankMode', text: 'CKP read in CRANKING mode (' + (cm.how === 'auto' ? 'auto: ' + cm.reason : 'chosen in Mode') + '): 3-sample spike filter, zero-crossing noise margin ' + h2.toFixed(3) + ' V (running margin ' + h.toFixed(3) + ' V), crossings closer than 30 % of the local tooth spacing merged. Falling crossings ' + cm.crossBefore + ' → ' + cm.crossAfter + '.' });
      } else if (cm.how === 'auto' && cm.crankFrac > 0) cm.reasonRun = cm.reason;
      if (cm.warn) out.notices.push({ level: 'warn', code: 'crankModeWarn', text: cm.warn });
      cand.push({ centers: cr.fall, other: cr.rise, pol: 1, gaps: findGaps(cr.fall) }); cand.push({ centers: cr.rise, other: cr.fall, pol: -1, gaps: findGaps(cr.rise) });
    }
    function score(c) { if (c.gaps.length < 1) return -1; var good = c.gaps.filter(function (g) { return g.r > missing + 0.5 && g.r < missing + 1.8; }).length, cons = 0; for (var i = 1; i < c.gaps.length; i++) if (c.gaps[i].i - c.gaps[i - 1].i === present) cons++; return good + 2 * cons; }
    cand.forEach(function (c) { c.sc = score(c); });
    var pick;
    if (out.digital) {
      // CKP-O: state during the gap tells which edge is the tooth (alignment) edge
      var c0 = cand[0], g0 = c0.gaps.length ? c0.gaps[0].i : -1, gapLevel = NaN;
      if (g0 >= 0) { var mids = c0.gaps.map(function (g) { var tm = Math.round((c0.centers[g.i] + c0.centers[g.i + 1]) / 2); return x[tm]; }); gapLevel = median(mids) > (cl.lo + cl.hi) / 2 ? 'high' : 'low'; }
      out.gapLevel = gapLevel; pick = gapLevel === 'low' ? cand[1] : cand[0]; out.pol = gapLevel === 'low' ? -1 : 1;
      out.polNote = gapLevel === 'low' ? 'CKP-O gap is a long LOW pulse (tooth edge = rising)' : 'CKP-O gap is a long HIGH pulse (tooth edge = falling)';
    } else {
      // VR: the polarity whose tooth (falling) crossings give a clean 3x gap; confirm with the gap lobe sign (normal: negative first)
      pick = cand[0].sc >= cand[1].sc ? cand[0] : cand[1];
      if (pick.gaps.length) { var sg = []; pick.gaps.forEach(function (g) { var a = pick.centers[g.i], b = pick.centers[g.i + 1], s = 0, L = Math.floor(a + 0.35 * (b - a)); for (var q = Math.ceil(a); q < L; q++) s += x[q] - out.bias; sg.push(s * pick.pol); }); out.gapSign = median(sg); }
      out.pol = pick.pol; if (out.pol < 0) out.notices.push({ level: 'warn', code: 'ckpPol', text: 'CKP polarity appears REVERSED (Vol. 1 Fig. 28): tooth alignment shows as rising zero crossings. The analyzer flipped it internally; check the probe / BOB leads.' });
    }
    if (!pick || pick.gaps.length < 1) { out.error = 'No ' + teeth + '-' + missing + ' missing-tooth gap found on the CKP channel.'; return out; }
    var C = pick.centers, O = pick.other, gaps = pick.gaps.map(function (g) { return g.i; });
    out.gapRatio = median(pick.gaps.map(function (g) { return g.r; }));
    // tooth numbering: center right before a gap = wheel index present-1 (tooth 1 counted right-to-left)
    var n = C.length, widx = new Int32Array(n).fill(-1), rev = new Int32Array(n), irregular = 0;
    for (var gi = 0; gi < gaps.length; gi++) {
      var g = gaps[gi], prevG = gi ? gaps[gi - 1] : -1, cnt = g - prevG; if (gi && cnt !== present) irregular++;
      for (var k2 = g, w = present - 1; k2 > prevG && w >= 0; k2--, w--) { widx[k2] = w; rev[k2] = gi; }
    }
    var lastG = gaps[gaps.length - 1]; for (var k3 = lastG + 1, w2 = 0; k3 < n && w2 < present; k3++, w2++) { widx[k3] = w2; rev[k3] = gaps.length; }
    if (irregular) out.notices.push({ level: 'warn', code: 'count', text: irregular + ' revolution(s) did not show exactly ' + present + ' teeth between gaps (noise, damaged teeth or dropouts).' });
    // per-center negative-half end (other-edge after center, capped at 0.75 local pitch)
    var negEnd = new Float64Array(n), pitchS = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      var pd = i + 1 < n && widx[i] !== present - 1 ? C[i + 1] - C[i] : (i > 0 ? C[i] - C[i - 1] : NaN); if (widx[i] === present - 1 && i > 0) pd = C[i] - C[i - 1];
      pitchS[i] = pd; var j = lowerBound(O, C[i]); negEnd[i] = (j < O.length && O[j] - C[i] < 0.75 * pd) ? O[j] : C[i] + 0.5 * pd;
    }
    // global continuous tooth index G (includes missing positions) and gap-filled model via natural cubic spline T(G)
    var G = [], T = [], base = 0, minRev = rev[0];
    for (i = 0; i < n; i++) if (widx[i] >= 0) { G.push((rev[i] - minRev) * teeth + widx[i]); T.push(C[i]); }
    out.centers = C; out.negEnd = negEnd; out.widx = widx; out.rev = rev; out.gaps = gaps; out.pitchS = pitchS; out.teeth = teeth; out.missing = missing; out.present = present; out.revBase = minRev;
    out.G = G; out.T = T;
    out.model = gapFill(G, T, teeth, dt);
    return out;
  }
  function natSpline(xs, ys) { // returns evaluator
    var n = xs.length, a = ys.slice(), b = new Float64Array(n), c = new Float64Array(n), d = new Float64Array(n), h = new Float64Array(n), al = new Float64Array(n), l = new Float64Array(n), mu = new Float64Array(n), z = new Float64Array(n), i;
    for (i = 0; i < n - 1; i++) h[i] = xs[i + 1] - xs[i];
    for (i = 1; i < n - 1; i++) al[i] = 3 / h[i] * (a[i + 1] - a[i]) - 3 / h[i - 1] * (a[i] - a[i - 1]);
    l[0] = 1; for (i = 1; i < n - 1; i++) { l[i] = 2 * (xs[i + 1] - xs[i - 1]) - h[i - 1] * mu[i - 1]; mu[i] = h[i] / l[i]; z[i] = (al[i] - h[i - 1] * z[i - 1]) / l[i]; } l[n - 1] = 1;
    for (var j = n - 2; j >= 0; j--) { c[j] = z[j] - mu[j] * c[j + 1]; b[j] = (a[j + 1] - a[j]) / h[j] - h[j] * (c[j + 1] + 2 * c[j]) / 3; d[j] = (c[j + 1] - c[j]) / (3 * h[j]); }
    return function (x) { var k = Math.max(0, Math.min(n - 2, lowerBound(xs, x) - 1)); var u = x - xs[k]; return a[k] + b[k] * u + c[k] * u * u + d[k] * u * u * u; };
  }
  // model: T at every integer G from G0..G1 (sample index units), rpm at half steps, accel at integer steps
  function gapFill(G, T, teeth, dt) {
    var n = G.length; if (n < 8) return null; var g0 = G[0], g1 = G[n - 1], N = g1 - g0 + 1, TT = new Float64Array(N), filled = new Uint8Array(N), sp = natSpline(G, T), k = 0;
    for (var g = g0; g <= g1; g++) { var i = g - g0; if (k < n && G[k] === g) { TT[i] = T[k]; k++; } else { TT[i] = sp(g); filled[i] = 1; } }
    var rpm = new Float64Array(N - 1), acc = new Float64Array(N); acc[0] = acc[N - 1] = NaN;
    for (i = 0; i < N - 1; i++) rpm[i] = 60 / (teeth * (TT[i + 1] - TT[i]) * dt);
    for (i = 1; i < N - 1; i++) acc[i] = (rpm[i] - rpm[i - 1]) / ((TT[i + 1] - TT[i - 1]) / 2 * dt);
    return { g0: g0, N: N, T: TT, filled: filled, rpm: rpm, acc: acc, teeth: teeth, dt: dt, deg: 360 / teeth };
  }
  function gAt(m, s) { // sample index -> continuous G
    var T = m.T; if (!(s >= T[0] && s <= T[m.N - 1])) return NaN; var k = lowerBound(T, s); if (k === 0) return m.g0; return m.g0 + k - 1 + (s - T[k - 1]) / (T[k] - T[k - 1]);
  }
  function sAt(m, g) { var u = g - m.g0; if (!(u >= 0 && u <= m.N - 1)) return NaN; var k = Math.min(m.N - 2, Math.floor(u)); return m.T[k] + (m.T[k + 1] - m.T[k]) * (u - k); }
  function rpmAtG(m, g) { var u = g - m.g0 - 0.5; if (!(u >= 0 && u <= m.N - 2)) return NaN; var k = Math.min(m.N - 3, Math.floor(u)); return m.rpm[k] + (m.rpm[k + 1] - m.rpm[k]) * (u - k); }

  /* robust analog CMP amplitude from the peg-pulse cluster (MAD noise floor -> candidate runs -> sustained peaks -> median of the top cluster) */
  function cmpCluster(x, bias, dt) {
    var n = x.length, st = Math.max(1, Math.floor(n / 200000)), a = [], rawMax = 0, i;
    for (i = 0; i < n; i += st) if (isFinite(x[i])) a.push(Math.abs(x[i] - bias));
    for (i = 0; i < n; i++) { var av = Math.abs(x[i] - bias); if (av > rawMax) rawMax = av; }
    var sigma = 1.4826 * median(a), floor = Math.max(5 * sigma, 1e-6 * rawMax), minW0 = Math.max(3, Math.round(40e-6 / dt));
    // candidate runs above the noise floor (same sign); keep the minW0 largest |v| per run in a tiny sorted buffer
    var runs = [], cur = null, gapMax = Math.max(2, Math.round(0.0002 / dt));
    for (i = 0; i < n; i++) {
      var v = x[i] - bias, sg = v > floor ? 1 : v < -floor ? -1 : 0; if (!sg) continue; var m = Math.abs(v);
      if (!(cur && cur.sg === sg && i - cur.e <= gapMax)) { cur = { sg: sg, s: i, e: i, w: 0, top: [] }; runs.push(cur); }
      cur.e = i; cur.w++; var tp = cur.top;
      if (tp.length < minW0) { tp.push(m); if (tp.length === minW0) tp.sort(function (p, q) { return p - q; }); }
      else if (m > tp[0]) { var k = 1; while (k < tp.length && tp[k] < m) { tp[k - 1] = tp[k]; k++; } tp[k - 1] = m; }
    }
    if (!runs.length) return { amp: 0, sigma: sigma, rawMax: rawMax, minW: 1, n: 0, cand: 0 };
    // adaptive minimum width: never more than 1/4 of a typical candidate run (low sample rates keep minW >= 2)
    var wide = runs.filter(function (r) { return r.w >= minW0; }), minW = minW0;
    if (wide.length) { var top0 = wide.map(function (r) { return r.top[0]; }).sort(function (p, q) { return p - q; }), big = top0[Math.floor(0.95 * (top0.length - 1))];
      var mw = median(wide.filter(function (r) { return r.top[0] >= 0.5 * big; }).map(function (r) { return r.w; })); minW = Math.max(2, Math.min(minW0, Math.floor(0.25 * mw))); }
    else minW = 2;
    var sp = [];
    runs.forEach(function (r) { if (r.w < minW) return; var t = r.top.slice().sort(function (p, q) { return p - q; }); r.sp = t[Math.max(0, t.length - minW)]; sp.push(r.sp); });
    if (!sp.length) return { amp: 0, sigma: sigma, rawMax: rawMax, minW: minW, n: 0, cand: runs.length };
    sp.sort(function (p, q) { return p - q; }); var topv = sp[Math.floor(0.95 * (sp.length - 1))];
    var cl = sp.filter(function (v) { return v >= 0.5 * topv && v <= 2 * topv; });
    return { amp: median(cl), sigma: sigma, rawMax: rawMax, minW: minW, n: cl.length, cand: runs.length };
  }
  /* ---------- CMP events (analog single peg or digital CMP-O) ---------- */
  function cmpEvents(x, dt, opt) {
    opt = opt || {}; var cl = opt.cl || classify(x), out = { digital: cl.type === 'digital', cl: cl, events: [], notices: [] };
    if (out.digital) {
      var e = digitalEdges(x, cl), useRise = opt.invert === true; out.bias = NaN;
      (useRise ? e.rise : e.fall).forEach(function (s) { out.events.push({ s: s, pol: useRise ? -1 : 1 }); });
      out.pol = useRise ? -1 : 1; out.edges = e; return out;
    }
    var bias = opt.bias !== undefined ? opt.bias : cl.bias, n = x.length, rawAmp = Math.max(pct(x, 0.9995) - bias, bias - pct(x, 0.0005));
    // Spike-resistant threshold: derive it from the peg-pulse cluster itself, not from the full signal range.
    // A lobe's "sustained peak" is the minW-th largest |x-bias| inside it, so impulses narrower than minW samples
    // (injector / ignition spikes, single-sample glitches) cannot set the amplitude or form lobes.
    var robust = cmpCluster(x, bias, dt), amp = opt.amp > 0 ? opt.amp : robust.amp > 0 ? robust.amp : rawAmp, sig = robust.sigma;
    var thr = Math.max(0.3 * amp, Math.min(0.5 * amp, 4 * sig)), minW = opt.amp > 0 ? Math.max(2, Math.min(robust.minW || 2, Math.round(40e-6 / dt))) : robust.amp > 0 ? robust.minW : 1;
    out.bias = bias; out.amp = amp; out.rawAmp = rawAmp; out.rawMax = robust.rawMax; out.noise = sig; out.thr = thr; out.minW = minW;
    out.cluster = { amp: robust.amp, n: robust.n, candidates: robust.cand };
    // lobes: runs where |x-bias| > thr with constant sign (bridging tiny dips); cnt = samples actually above thr
    var lobes = [], cur = null, bridge = Math.max(2, Math.round(0.0005 / dt));
    for (var i = 0; i < n; i++) {
      var v = x[i] - bias, sg = v > thr ? 1 : v < -thr ? -1 : 0;
      if (sg) { if (cur && cur.sg === sg && i - cur.e <= bridge) { cur.e = i; cur.cnt++; if (Math.abs(v) > Math.abs(cur.pv)) { cur.pv = v; cur.pk = i; } } else { cur = { sg: sg, s: i, e: i, pk: i, pv: v, cnt: 1 }; lobes.push(cur); } }
    }
    var nLobes = lobes.length; lobes = lobes.filter(function (L) { return L.cnt >= minW; }); out.spikeLobes = nLobes - lobes.length;
    // pair consecutive opposite lobes that are close (gap < 2x first-lobe width)
    var pairs = [];
    for (i = 0; i + 1 < lobes.length; i++) {
      var A = lobes[i], B = lobes[i + 1], wA = A.e - A.s + 1;
      if (A.sg !== B.sg && B.s - A.e <= Math.max(3 * wA, Math.round(0.004 / dt))) { pairs.push([A, B]); i++; }
    }
    var pols = [];
    pairs.forEach(function (pr) {
      var A = pr[0], B = pr[1], pol = A.sg > 0 ? 1 : -1; // normal VR CMP: positive lobe first, falling zero crossing
      var j = A.pk; while (j < B.pk && (x[j] - bias) * A.sg > 0) j++; var a = x[j - 1] - bias, b = x[j] - bias, s = (j - 1) + (a - b !== 0 ? a / (a - b) : 0);
      // lobe areas to zero crossings (for AC-coupling distortion check)
      var k0 = A.pk; while (k0 > 0 && (x[k0] - bias) * A.sg > 0) k0--; var k1 = B.pk; while (k1 < n - 1 && (x[k1] - bias) * B.sg > 0) k1++;
      var a1 = 0, a2 = 0; for (var q = k0; q < j; q++) a1 += Math.abs(x[q] - bias); for (q = j; q <= k1; q++) a2 += Math.abs(x[q] - bias);
      // CMP-O style recovery points: lobe-1 onset (10 % of its peak) and lobe-2 recovery (10 % of its peak)
      var on = A.pk; while (on > 0 && (x[on] - bias) * A.sg > 0.1 * Math.abs(A.pv)) on--; var rec = B.pk; while (rec < n - 1 && (x[rec] - bias) * B.sg > 0.1 * Math.abs(B.pv)) rec++;
      // tail after the pulse: mean over 3 pulse-widths (AC coupling makes a long opposite-sign tail)
      var W = k1 - k0, tl = 0, tn = 0; for (q = k1 + W; q < Math.min(n, k1 + 4 * W); q++) { tl += x[q] - bias; tn++; }
      out.events.push({ s: s, pol: pol, pk1: A.pk, pk2: B.pk, v1: A.pv, v2: B.pv, onset: on, recover: rec, start: k0, end: k1, area1: a1, area2: a2, tail: tn ? tl / tn / amp : 0 });
      pols.push(pol);
    });
    out.pol = median(pols) < 0 ? -1 : 1;
    out.events = out.events.filter(function (e) { return e.pol === out.pol; });
    if (out.pol < 0) out.notices.push({ level: 'warn', code: 'cmpPol', text: 'CMP polarity appears REVERSED (Vol. 1 Fig. 27): the peg shows a negative lobe first, so the timing crossing is a RISING zero crossing. Timing is still read at that crossing.' });
    // AC-coupling / high-pass distortion check (Vol. 1 Fig. 26: CMP must be DC coupled at 1–2 Hz cranking)
    var asym = median(out.events.map(function (e) { return Math.abs(e.area1 - e.area2) / (e.area1 + e.area2); })), tail = median(out.events.map(function (e) { return Math.abs(e.tail); }));
    out.acMetric = { asym: asym, tail: tail };
    if (out.events.length && (asym > 0.18 || tail > 0.06)) out.notices.push({ level: 'warn', code: 'ac', text: 'CMP looks AC-coupled / high-pass filtered (lobe asymmetry ' + (asym * 100).toFixed(0) + ' %, tail ' + (tail * 100).toFixed(0) + ' % of peak). Vol. 1: DC coupling is mandatory for CMP at 1–2 Hz cranking — the crossing may appear out of time with no real fault.' });
    // suspicious-threshold hints: isolated outliers far above the peg cluster, or a peg cluster barely above the noise floor
    out.spiky = robust.amp > 0 && robust.rawMax > 2.2 * amp; out.weak = robust.amp > 0 && sig > 0 && amp < 12 * sig;
    if (out.spiky) out.notices.push({ level: 'warn', code: 'cmpSpike', text: 'Analog CMP: outlier spikes up to ' + robust.rawMax.toFixed(2) + ' V detected (' + (robust.rawMax / amp).toFixed(1) + '× the ' + amp.toFixed(2) + ' V peg-pulse cluster). The detection threshold (' + thr.toFixed(2) + ' V) was adapted from the peg pulses themselves so the spikes cannot hide them' + (out.spikeLobes ? '; ' + out.spikeLobes + ' narrow spike lobe(s) ignored' : '') + '. Check probe ground / injector-driver noise, or use a digital CMP-O channel if one is available.' });
    if (out.weak) out.notices.push({ level: 'warn', code: 'cmpWeak', text: 'Analog CMP peg pulses are weak relative to the noise floor (' + amp.toFixed(3) + ' V peaks vs ≈' + sig.toFixed(3) + ' V noise, ' + (amp / sig).toFixed(1) + '×). The threshold was adapted from the peg-pulse cluster; verify the CMP events, check the sensor gap / wiring, or use a digital CMP-O channel if one is available.' });
    return out;
  }

  /* ---------- reading: CMP crossing in tooth units (right-to-left from the gap) ----------
     R = k.0 is the centre of the NEGATIVE half of CKP tooth k (tooth 1 = last tooth before the gap). */
  function negCenters(ck) { var n = ck.centers.length, nc = new Float64Array(n); for (var i = 0; i < n; i++) nc[i] = (ck.centers[i] + ck.negEnd[i]) / 2; return nc; }
  function readingAt(ck, nc, s) {
    var C = ck.centers, gaps = ck.gaps, gi = -1;
    for (var q = 0; q < gaps.length; q++) if (C[gaps[q]] >= s - 0.5 * ck.pitchS[gaps[q]]) { gi = q; break; }
    if (gi < 0) return null; var t1 = gaps[gi], prev = gi ? gaps[gi - 1] : -1;   // t1 = index of tooth 1
    if (s >= nc[t1]) return { R: 1 - (s - nc[t1]) / ck.pitchS[t1], gapIdx: t1, rev: ck.rev[t1] };
    for (var k = t1; k > prev + 1; k--) { if (s >= nc[k - 1] && s <= nc[k]) { var tooth = t1 - k + 1; return { R: tooth + (nc[k] - s) / (nc[k] - nc[k - 1]), gapIdx: t1, rev: ck.rev[t1] }; } }
    return { R: NaN, gapIdx: t1, rev: ck.rev[t1], outside: true };
  }
  // continuous x (crank deg relative to tooth-1 negative-half centre: x = -6 (R - 1)) for any sample in the rev before gap t1
  function xDegAt(ck, nc, t1, s, m) { var g = gAt(m, s), g1 = ck.G[lowerBound(ck.T, ck.centers[t1])]; var gNeg = g1 + (nc[t1] - ck.centers[t1]) / ck.pitchS[t1]; return (g - gNeg) * m.deg; }

  /* ---------- per-tooth amplitude: damaged teeth & low gap amplitude ---------- */
  function toothHealth(x, ck) {
    if (ck.digital) return null; var C = ck.centers, n = C.length, amp = new Float64Array(n), b = ck.bias, pres = ck.present;
    for (var i = 0; i < n; i++) { var p = ck.pitchS[i] || (C[1] - C[0]), a = Math.max(0, Math.floor(C[i] - 0.5 * p)), e = Math.min(x.length - 1, Math.ceil(C[i] + 0.5 * p)), lo = Infinity, hi = -Infinity; for (var q = a; q <= e; q++) { var v = (x[q] - b) * ck.pol; if (v < lo) lo = v; if (v > hi) hi = v; } amp[i] = hi - lo; }
    var ratios = []; for (i = 0; i < pres; i++) ratios.push([]);
    for (i = 0; i < n; i++) { if (ck.widx[i] < 0) continue; var nb = []; for (var k = Math.max(0, i - 5); k <= Math.min(n - 1, i + 5); k++) if (k !== i && ck.widx[k] !== pres - 1 && ck.widx[k] !== 0) nb.push(amp[k]); var r = amp[i] / median(nb); if (ck.widx[i] !== pres - 1 && ck.widx[i] !== 0) ratios[ck.widx[i]].push(r); }
    var bad = [];
    for (var w = 0; w < pres; w++) { if (ratios[w].length < 2) continue; var mr = median(ratios[w]), cons = ratios[w].filter(function (r) { return r < 0.7 || r > 1.4; }).length / ratios[w].length; if ((mr < 0.7 || mr > 1.4) && cons >= 0.6) bad.push({ widx: w, tooth: pres - w, ratio: mr, revs: ratios[w].length }); }
    // gap amplitude vs typical tooth amplitude
    var gr = []; ck.gaps.forEach(function (g) { if (g + 1 >= n) return; var pg = ck.pitchS[g] || (C[1] - C[0]), a = Math.ceil(C[g]), e = Math.floor(C[g + 1]), lo = Infinity, hi = -Infinity; for (var q = a; q <= e; q++) { var v = (x[q] - b) * ck.pol; if (v < lo) lo = v; if (v > hi) hi = v; } var nb = []; for (var k = Math.max(0, g - 8); k <= Math.min(n - 1, g + 9); k++) if (k !== g && k !== g + 1) nb.push(amp[k]); gr.push((hi - lo) / median(nb)); });
    return { amp: amp, bad: bad, gapRatio: median(gr) };
  }

  /* ---------- Analog -> digital (CKP-O / CMP-O) per Vol. 1 ---------- */
  function synthCkpO(ck, n, opt) {
    opt = opt || {}; var hiV = opt.high === undefined ? 5 : opt.high, gapLow = opt.gapLevel === 'low', out = new Float32Array(n), C = ck.centers, E = ck.negEnd, fall = [], rise = [];
    // 'high' convention (Vol. 1): low during each tooth's negative half, long HIGH across the gap. 'low' = inverted (long LOW gap, as in many PicoScope captures).
    var base = gapLow ? 0 : hiV, act = gapLow ? hiV : 0; out.fill(base);
    for (var i = 0; i < C.length; i++) { var a = C[i], b = E[i], ia = Math.ceil(a), ib = Math.min(n - 1, Math.floor(b)); for (var q = Math.max(0, ia); q <= ib; q++) out[q] = act; fall.push(a); rise.push(b); }
    return { data: out, toothEdge: fall, endEdge: rise, gapLevel: gapLow ? 'low' : 'high' };
  }
  function synthCmpO(cm, n, opt) {
    opt = opt || {}; var hiV = opt.high === undefined ? 5 : opt.high, out = new Float32Array(n), cross = [], other = [], style = opt.style || 'pulse';
    // 'pulse' (matches real 6.0L capture): LOW at rest, HIGH from the positive-lobe onset, HIGH -> LOW exactly at the falling zero crossing.
    // 'doc': HIGH at rest, HIGH -> LOW at the crossing, recovers HIGH after the negative lobe (Vol. 1 Fig. 37 wording).
    out.fill(style === 'doc' ? hiV : 0);
    cm.events.forEach(function (e) {
      if (style === 'doc') { var a = Math.ceil(e.s), b = Math.min(n - 1, e.recover); for (var q = a; q <= b; q++) out[q] = 0; other.push(e.recover); }
      else { var a2 = Math.max(0, e.onset), b2 = Math.floor(e.s); for (var q2 = a2; q2 <= b2; q2++) out[q2] = hiV; other.push(e.onset); }
      cross.push(e.s);
    });
    return { data: out, cross: cross, other: other, style: style };
  }
  // match synthesized edges to real edges; returns deltas in samples (real - synth)
  function compareEdges(synth, real, maxSep) {
    var d = [], used = 0; if (!real.length) return { n: 0 };
    synth.forEach(function (s) { var k = lowerBound(real, s), best = null; [k - 1, k].forEach(function (j) { if (j >= 0 && j < real.length && (best === null || Math.abs(real[j] - s) < Math.abs(real[best] - s))) best = j; }); if (best !== null && Math.abs(real[best] - s) <= maxSep) { d.push(real[best] - s); used++; } });
    var ab = d.map(Math.abs);
    return { n: used, of: synth.length, mean: mean(d), medAbs: median(ab), maxAbs: ab.length ? Math.max.apply(null, ab) : NaN, deltas: d };
  }

  // v2.1 (Item 28): pick the real CKP-O edge that actually lines up with the analog teeth. Tests the tooth centre (VR
  // falling crossing) and the negative-half end against BOTH real edges inside a 0.48-pitch window (the old fixed
  // 0.4-pitch / single-edge rule cut through PCMs that switch ~2.4° from the crossing). Most matches wins; ties go
  // to the smaller median offset. gapLevel = the synth convention that reproduces the chosen real edge.
  function bestCkpEdge(ck, realE, pitch, gapLevel) {
    var sep = 0.48 * pitch, best = null;
    [['centers', ck.centers], ['negEnd', ck.negEnd]].forEach(function (S) {
      [['rise', realE.rise], ['fall', realE.fall]].forEach(function (R) {
        // when the real CKP-O gap state is known, only edge pairs consistent with it are compared (the synth keeps the real gap state)
        if (gapLevel === 'low' || gapLevel === 'high') { var gl0 = (S[0] === 'centers') === (R[0] === 'rise') ? 'low' : 'high'; if (gl0 !== gapLevel) return; }
        var c = compareEdges(Array.prototype.slice.call(S[1]), R[1], sep); if (!c.n) return; c.synthEdge = S[0]; c.realEdge = R[0];
        if (!best || c.n > best.n || (c.n === best.n && c.medAbs < best.medAbs)) best = c;
      });
    });
    if (!best) return { n: 0, of: ck.centers.length, sep: sep };
    best.sep = sep; best.edge = (best.realEdge === 'rise' ? 'rising' : 'falling') + (best.synthEdge === 'negEnd' ? ' (vs tooth negative-half end)' : '');
    // centres->rise or negEnd->fall: real is HIGH during the tooth negative half => long LOW gap
    best.gapLevel = (best.synthEdge === 'centers') === (best.realEdge === 'rise') ? 'low' : 'high';
    return best;
  }
  /* ---------- injector / generic pulse sync (v2.1 Item 27) ----------
     Tab 2 Firing-Sync pattern generalised to ANY pulse channel: CKP.levels + CKP.digitize hysteresis comparator,
     auto polarity (mostly-high channel = active-low pulses), then a 180° crank re-trigger lockout so a 6.0L HEUI
     open/close pair or pilot + main injection counts as ONE firing event. Angles are on the gap-filled CKP model;
     offsets are measured from the CMP crossing that precedes each pulse (720° cycle). */
  function pulseLevels(x) {
    var L = root.CKP && root.CKP.levels ? root.CKP.levels(x) : null;
    if (L && !L.flat) return L;
    var a = sub(x, 200000).sort(function (p, q) { return p - q; }); if (a.length < 16) return { flat: true };
    var lo = a[Math.floor(0.002 * (a.length - 1))], hi = a[Math.floor(0.9995 * (a.length - 1))], md = a[a.length >> 1];
    if (!(hi - lo > 1e-6)) return { flat: true };
    var hiFrac = md > (lo + hi) / 2 ? 0.9 : 0.1, base = md, peak = Math.abs(hi - md) >= Math.abs(md - lo) ? hi : lo;
    if (!(Math.abs(peak - base) > 1e-6)) return { flat: true };
    var A = Math.min(base, peak), B = Math.max(base, peak);
    return { L: A, H: B, lo: A + 0.3 * (B - A), hi: A + 0.7 * (B - A), highFrac: peak > base ? 0.1 : 0.9, small: true };
  }
  function pulseDigitize(x, lv, minw) {
    if (root.CKP && root.CKP.digitize) return root.CKP.digitize(x, { lo: lv.lo, hi: lv.hi, minw: minw });
    var st = -1, rise = [], fall = []; for (var i = 0; i < x.length; i++) { var v = x[i]; if (v > lv.hi) { if (st === 0) rise.push(i); st = 1; } else if (v < lv.lo) { if (st === 1) fall.push(i); st = 0; } }
    return { rise: Float64Array.from(rise), fall: Float64Array.from(fall) };
  }
  function pulseSync(cap, ck, nc, m, chIdx, cmpS) {
    if (chIdx === undefined || chIdx === null || chIdx < 0 || !cap.channels[chIdx]) return null;
    var x = cap.channels[chIdx].data, dt = cap.dt, lv = pulseLevels(x), name = cap.channels[chIdx].name;
    if (lv.flat) return { chIdx: chIdx, name: name, empty: true, reason: 'Selected sync channel is flat — no pulses to lock to.' };
    var minw = Math.max(1, Math.round(50e-6 / dt)), dig = pulseDigitize(x, lv, minw), inv = lv.highFrac > 0.5;
    var st = inv ? dig.fall : dig.rise, en = inv ? dig.rise : dig.fall, raw = [];
    for (var i = 0; i < st.length; i++) {
      var k = lowerBound(en, st[i] + 1); if (k >= en.length) break; if (i + 1 < st.length && en[k] > st[i + 1]) continue;
      var g0 = gAt(m, st[i]), g1 = gAt(m, en[k]); if (!isFinite(g0) || !isFinite(g1)) continue;
      raw.push({ s0: st[i], s1: en[k], g0: g0, t: cap.tStart + st[i] * dt, a0: g0 * m.deg, a1: g1 * m.deg, widthMs: (en[k] - st[i]) * dt * 1e3 });
    }
    var pulses = [], grouped = 0;
    raw.forEach(function (p) { var last = pulses[pulses.length - 1]; if (last && p.a0 - last.a0 < 180) { grouped++; last.sub++; last.s1 = Math.max(last.s1, p.s1); return; } p.sub = 1; pulses.push(p); });
    if (!pulses.length) return { chIdx: chIdx, name: name, empty: true, invert: inv, reason: raw.length ? 'Pulses found but none inside the CKP model.' : 'No pulses detected on the selected sync channel.' };
    var cg = (cmpS || []).map(function (s) { return gAt(m, s); }).filter(isFinite).sort(function (a, b) { return a - b; });
    pulses.forEach(function (p) {
      var j = lowerBound(cg, p.g0) - 1; p.cmpOffset = j >= 0 ? (p.g0 - cg[j]) * m.deg : (cg.length ? mod((p.g0 - cg[0]) * m.deg, 720) : NaN);
      p.cyc = cg.length ? mod((p.g0 - cg[0]) * m.deg, 720) : mod(p.a0, 720);
    });
    var offs = pulses.map(function (p) { return p.cmpOffset; }).filter(isFinite), cyc = pulses.map(function (p) { return p.cyc; });
    return { chIdx: chIdx, name: name, invert: inv, pulses: pulses, n: pulses.length, grouped: grouped, rawCount: raw.length,
      medAngle: median(cyc), medWidthMs: median(pulses.map(function (p) { return p.widthMs; })), cmpOffset: median(offs.map(function (o) { return mod(o, 720); })),
      phase: median(cyc) < 360 ? 360 : 0, lockoutDeg: 180, lv: { lo: lv.lo, hi: lv.hi } };
  }
  // samples of a channel on a crank-degree axis around an arbitrary sample index (used by the 720° injector view)
  function sliceAround(m, data, bias, sCenter, from, to, step) {
    step = step || 0.5; var N = Math.round((to - from) / step) + 1, y = new Float32Array(N), gc = gAt(m, sCenter); bias = bias || 0;
    for (var i = 0; i < N; i++) { var s = isFinite(gc) ? sAt(m, gc + (from + i * step) / m.deg) : NaN; if (!isFinite(s)) { y[i] = NaN; continue; } var a = Math.floor(s), f = s - a; y[i] = a >= 0 && a + 1 < data.length ? data[a] * (1 - f) + data[a + 1] * f - bias : NaN; }
    return { x0: from, dx: step, y: y };
  }

  /* ---------- drift (shifting reluctor wheel) ---------- */
  function drift(readings, nominal) {
    var R = readings.map(function (r) { return r.R; }).filter(isFinite); if (!R.length) return null;
    var dev = R.map(function (r) { return r - nominal; }), m = mean(R), sd = std(R), rng = Math.max.apply(null, R) - Math.min.apply(null, R), steps = [];
    for (var i = 1; i < R.length; i++) steps.push(Math.abs(R[i] - R[i - 1]));
    var dm = R.map(function (r) { return r - m; }), sc = 0; for (i = 1; i < dm.length; i++) if (dm[i] * dm[i - 1] < 0) sc++;
    var shifting = R.length >= 3 && rng >= 0.5 && sd >= 0.15;
    return { n: R.length, mean: m, std: sd, range: rng, rangeDeg: rng * 6, maxStep: steps.length ? Math.max.apply(null, steps) : 0, signChanges: sc, dev: dev, shifting: shifting,
      verdict: shifting ? 'Sync drift detected: the CMP crossing wanders ' + rng.toFixed(2) + ' teeth (' + (rng * 6).toFixed(1) + '° crank) across ' + R.length + ' cycles' + (sc >= 2 ? ', phasing back and forth' : '') + ' — possible shifting / loose CKP reluctor wheel.' : 'Stable sync: CMP crossing within ±' + (rng / 2).toFixed(2) + ' tooth (±' + (rng * 3).toFixed(2) + '°) across ' + R.length + ' cycles.' };
  }

  /* ---------- cylinder events, power balance & relative compression (shared with Tab 2) ---------- */
  // events: [{g (continuous tooth index on model), cyl}]; stepTeeth = teeth between TDCs
  /* v2.4 change 20: per-tooth cleanup + acceleration metric for Power Balance / Relative Compression.
     cleanModel(m, {rejectPct}) → copy of the model whose per-tooth speed has (1) teeth whose period deviates more than rejectPct
     from the median of their ±3 neighbours replaced by interpolation, (2) the gap-filled (missing) teeth excluded from peak search,
     (3) a 3-tooth running median. Acceleration (RPM/s) is recomputed from the cleaned speed (dω/dt). */
  function cleanModel(m, opt) {
    opt = opt || {}; var X = isFinite(opt.rejectPct) ? opt.rejectPct / 100 : 0.2, N = m.N, T = m.T, n = N - 1, per = new Float64Array(n), bad = new Uint8Array(n), rej = [];
    for (var i = 0; i < n; i++) per[i] = T[i + 1] - T[i];
    for (i = 0; i < n; i++) { var w = []; for (var k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) if (k !== i && isFinite(per[k])) w.push(per[k]); var md = median(w); if (isFinite(md) && md > 0 && Math.abs(per[i] / md - 1) > X) { bad[i] = 1; rej.push(i); } }
    var p2 = Float64Array.from(per);
    for (i = 0; i < n; i++) if (bad[i]) { var a = i - 1, b = i + 1; while (a >= 0 && bad[a]) a--; while (b < n && bad[b]) b++; p2[i] = a >= 0 && b < n ? p2[a] + (per[b] - p2[a]) * (i - a) / (b - a) : a >= 0 ? p2[a] : b < n ? per[b] : per[i]; }
    var raw = new Float64Array(n); for (i = 0; i < n; i++) raw[i] = 60 / (m.teeth * p2[i] * m.dt);
    var rpm = new Float64Array(n); for (i = 0; i < n; i++) { var q = [raw[Math.max(0, i - 1)], raw[i], raw[Math.min(n - 1, i + 1)]].sort(function (x, y) { return x - y; }); rpm[i] = q[1]; }
    var T2 = new Float64Array(N); T2[0] = T[0]; for (i = 0; i < n; i++) T2[i + 1] = T2[i] + p2[i];
    var acc = new Float64Array(N); acc[0] = acc[N - 1] = NaN; for (i = 1; i < N - 1; i++) acc[i] = (rpm[i] - rpm[i - 1]) / ((T2[i + 1] - T2[i - 1]) / 2 * m.dt);
    var o = {}; for (var key in m) o[key] = m[key]; o.rpm = rpm; o.acc = acc; o.rejected = rej; o.rejectPct = X * 100; o.cleaned = true; return o;
  }
  function accAtG(m, g) { var u = g - m.g0; if (!(u >= 1 && u <= m.N - 2)) return NaN; var k = Math.min(m.N - 3, Math.floor(u)); var a = m.acc[k], b = m.acc[k + 1]; if (!isFinite(a)) return b; if (!isFinite(b)) return a; return a + (b - a) * (u - k); }
  function isFilledNear(m, g, span) { if (!m.filled) return false; for (var u = Math.floor(g - m.g0 - span); u <= Math.ceil(g - m.g0 + span); u++) if (u >= 0 && u < m.N && m.filled[u]) return true; return false; }
  // cylStats(m, events, stepTeeth, mode, order, opt): opt.metric = 'accel' (v2.4 default in the UI) | 'speed' (original method).
  // Without opt the original speed metric is returned on the cleaned speed series (cleanup is applied in every mode).
  function cylStats(m, events, stepTeeth, mode, cylOrder, opt) {
    opt = opt || {}; var metric = opt.metric || 'speed', mc = m.cleaned ? m : cleanModel(m, opt);
    var sp = cylStatsSpeed(mc, events, stepTeeth, mode, cylOrder), medRpm = median(Array.prototype.slice.call(mc.rpm));
    // sanity guard: a "gain" above ~25 % of the median RPM is not physical for one firing event → numbers are unreliable
    var maxGain = Math.max.apply(null, sp.rows.map(function (r) { return r.v; }).concat([0])), unreliable = isFinite(medRpm) && maxGain > 0.25 * medRpm;
    var out;
    if (metric === 'accel') {
      var win = 90 / m.deg, rows = [], per = {}, peaks = {};
      events.forEach(function (ev) {
        var g = ev.g; if (!(g - win >= mc.g0 + 1 && g + win <= mc.g0 + mc.N - 2)) return; var s = 0, c = 0, pk = -Infinity;
        if (mode === 'cranking') { for (var u = Math.ceil(g - win); u <= g; u++) { var a = accAtG(mc, u); if (!isFinite(a)) continue; s += Math.max(0, -a); c++; pk = Math.max(pk, -a); } }
        else { for (u = Math.ceil(g); u <= g + win; u++) { a = accAtG(mc, u); if (!isFinite(a)) continue; s += Math.max(0, a); c++; pk = Math.max(pk, a); } }
        if (!c) return; var v = s / c; rows.push({ g: g, cyl: ev.cyl, v: v, peak: pk, t: ev.t }); (per[ev.cyl] = per[ev.cyl] || []).push(v); (peaks[ev.cyl] = peaks[ev.cyl] || []).push(pk);
      });
      var order = cylOrder || Object.keys(per).map(Number).sort(function (a, b) { return a - b; });
      var perCyl = order.map(function (c) { var a = per[c] || []; return { cyl: c, n: a.length, value: a.length ? mean(a) : NaN, peak: (peaks[c] || []).length ? mean(peaks[c]) : NaN, sd: std(a) }; });
      var vals = perCyl.map(function (p) { return p.value; }).filter(isFinite), ref = mode === 'cranking' ? Math.max.apply(null, vals) : mean(vals);
      perCyl.forEach(function (p) { p.pct = p.value / ref * 100; p.flag = !unreliable && isFinite(p.pct) && (mode === 'cranking' ? p.pct < 80 : p.pct < 75); });
      out = { mode: mode, metric: 'accel', rows: rows, perCyl: perCyl, ref: ref, weak: perCyl.filter(function (p) { return p.flag; }).map(function (p) { return p.cyl; }), unit: 'RPM/s',
        label: mode === 'cranking' ? 'Relative compression (deceleration in the 90° before TDC, % of strongest, Calculated)' : 'Power balance (acceleration TDC → TDC+90°, % of mean, Calculated)', speed: sp };
    } else { out = sp; out.metric = 'speed'; if (unreliable) { out.perCyl.forEach(function (p) { p.flag = false; }); out.weak = []; } }
    out.unreliable = unreliable; out.maxGain = maxGain; out.medRpm = medRpm; out.rejected = mc.rejected ? mc.rejected.length : 0; out.rejectPct = mc.rejectPct;
    out.unreliableText = unreliable ? 'Numbers unreliable: one event shows a ' + maxGain.toFixed(0) + ' RPM speed jump (more than 25 % of the ' + medRpm.toFixed(0) + ' RPM median). That is a crank-signal problem (bad teeth or gap fill), not a weak cylinder — no cylinder is flagged.' : '';
    // per-cylinder reasons for missing numbers (change 38)
    out.perCyl.forEach(function (p) { if (!p.n) p.why = 'events'; });
    out.model = mc; return out;
  }

  function cylStatsSpeed(m, events, stepTeeth, mode, cylOrder) {
    var rows = [], per = {};
    events.forEach(function (ev) {
      var g = ev.g, v = NaN;
      if (!(g - stepTeeth >= m.g0 + 1 && g + stepTeeth <= m.g0 + m.N - 2)) return;
      if (mode === 'cranking') { // compression deceleration dip: speed before TDC minus minimum around TDC
        var mx = -Infinity, mn = Infinity; for (var u = Math.ceil(g - stepTeeth); u <= g; u++) mx = Math.max(mx, rpmAtG(m, u)); for (u = Math.ceil(g - stepTeeth / 2); u <= g + stepTeeth / 2; u++) mn = Math.min(mn, rpmAtG(m, u)); v = mx - mn;
      } else { // running: speed gain after TDC (power stroke) = max after TDC minus min around TDC
        var mn2 = Infinity, mx2 = -Infinity; for (var w = Math.ceil(g - stepTeeth / 4); w <= g + stepTeeth / 4; w++) mn2 = Math.min(mn2, rpmAtG(m, w)); for (w = Math.ceil(g); w <= g + stepTeeth; w++) mx2 = Math.max(mx2, rpmAtG(m, w)); v = mx2 - mn2;
      }
      if (!isFinite(v)) return; rows.push({ g: g, cyl: ev.cyl, v: v, t: ev.t }); (per[ev.cyl] = per[ev.cyl] || []).push(v);
    });
    var order = cylOrder || Object.keys(per).map(Number).sort(function (a, b) { return a - b; });
    var perCyl = order.map(function (c) { var a = per[c] || []; return { cyl: c, n: a.length, value: a.length ? mean(a) : NaN, sd: std(a) }; });
    var vals = perCyl.map(function (p) { return p.value; }).filter(isFinite), ref = mode === 'cranking' ? Math.max.apply(null, vals) : mean(vals);
    perCyl.forEach(function (p) { p.pct = p.value / ref * 100; p.flag = mode === 'cranking' ? p.pct < 80 : p.pct < 75; });
    var weak = perCyl.filter(function (p) { return p.flag; }).map(function (p) { return p.cyl; });
    return { mode: mode, rows: rows, perCyl: perCyl, ref: ref, weak: weak, unit: 'RPM', label: mode === 'cranking' ? 'Relative compression (% of strongest, Calculated)' : 'Power balance (% of mean speed gain, Calculated)' };
  }
  function medianRpm(m) { return m ? median(Array.prototype.slice.call(m.rpm)) : NaN; }
  function guardrail(rpm, mode) {
    var running = rpm > RUN_RPM;
    if (mode === 'cranking' && running) return { level: 'err', running: true, text: 'Relative Compression only works on a cranking engine, not running (median ' + rpm.toFixed(0) + ' RPM > ' + RUN_RPM + ' RPM). Switch to Running (Power Balance) or capture while cranking with injection disabled.' };
    if (mode === 'running' && !running) return { level: 'warn', running: false, text: 'This capture looks like CRANKING (median ' + rpm.toFixed(0) + ' RPM ≤ ' + RUN_RPM + '). Power Balance needs a running engine — use Cranking (Relative Compression).' };
    return { level: 'ok', running: running };
  }

  /* ---------- auto roles ---------- */
  function autoRoles(cap) {
    var info = cap.channels.map(function (c) { var cl = classify(c.data); return { cl: cl, rate: cl.flat ? 0 : edgeRate(c.data, cap.dt, cl) }; });
    var roles = info.map(function () { return 'Unused'; });
    function byRate(type) { return info.map(function (x, i) { return i; }).filter(function (i) { return info[i].cl.type === type; }).sort(function (a, b) { return info[b].rate - info[a].rate; }); }
    // analog: fastest = CKP; slowest = CMP when well below the CKP rate (< 15 %)
    var an = byRate('analog'), ckpRate = an.length ? info[an[0]].rate : NaN;
    if (an.length) roles[an[0]] = 'CKP';
    if (an.length > 1 && info[an[an.length - 1]].rate < info[an[0]].rate * 0.15) roles[an[an.length - 1]] = 'CMP';
    // digital: fastest = CKP-O, slowest = CMP-O (when well below it); a lone digital channel is CMP-O when its rate is
    // < 20 % of the analog CKP rate (v2.1.1 — previously a lone 2.5 Hz CMP-O was always called CKP-O)
    var dg = byRate('digital');
    if (dg.length === 1) roles[dg[0]] = an.length && isFinite(ckpRate) && ckpRate > 0 && info[dg[0]].rate < ckpRate * 0.2 ? 'CMP-O' : 'CKP-O';
    else if (dg.length > 1) {
      // v2.4 change 12: CKP-O = fastest digital; CMP-O = the other digital whose edge rate is closest to the expected cam rate
      // (60-2 CKP-O: 116 edges per rev; one cam pulse per 720°: 1 edge per rev → about 1/116 of the CKP-O rate), not just the slowest.
      roles[dg[0]] = 'CKP-O'; var exp = info[dg[0]].rate / 116, best = -1, bd = Infinity;
      dg.slice(1).forEach(function (i) { var r = info[i].rate; if (!(r > 0) || r >= info[dg[0]].rate / 10) return; var d = Math.abs(Math.log(r / exp)); if (d < bd) { bd = d; best = i; } });
      if (best >= 0) roles[best] = 'CMP-O';
    }
    // a lone analog channel much slower than the digital CKP-O is the cam (CMP), not the crank
    if (an.length === 1 && dg.length && info[an[0]].rate < info[dg[0]].rate * 0.15 && roles.indexOf('CKP-O') >= 0) roles[an[0]] = 'CMP';
    return { roles: roles, types: info.map(function (x) { return x.cl.type === 'digital' ? 'digital' : 'analog'; }), info: info };
  }

  /* ---------- main Power Stroke analysis ---------- */
  function analyze(cap, cfg) {
    cfg = cfg || {}; var eng = engine(cfg.engine || '6.0'), out = { engine: eng, notices: [], dt: cap.dt, t0: cap.tStart };
    if (!eng || !eng.active) { out.pending = true; return out; }
    var roles = cfg.roles || autoRoles(cap).roles, types = cfg.types || [], idx = function (r) { return roles.indexOf(r); };
    var iCkp = idx('CKP'), iCmp = idx('CMP'), iCkpO = idx('CKP-O'), iCmpO = idx('CMP-O');
    // CMP timing source: digital CMP-O is preferred when both are mapped (clean edges, immune to VR spikes / weak amplitude);
    // analog CMP is the fallback, or forced with cfg.cmpSource = 'analog'. The analog channel is still analysed for
    // polarity, AC coupling, bias and A -> D synthesis whenever it is mapped.
    var cmpPref = cfg.cmpSource === 'analog' ? 'analog' : cfg.cmpSource === 'digital' ? 'digital' : 'auto';
    var ckSrc = iCkp >= 0 ? iCkp : iCkpO, cmSrc = cmpPref === 'analog' ? (iCmp >= 0 ? iCmp : iCmpO) : (iCmpO >= 0 ? iCmpO : iCmp);
    // 2.5.1 item 12: explicit "Crank signal" / "Cam signal" pickers override the role buttons and auto-detect for the timing
    var nCh = cap.channels.length, tp = cfg.timingPick || {}, pickT = {}, ckWhy = 'channel roles', cmWhy = 'channel roles';
    if (tp.crank != null && +tp.crank >= 0 && +tp.crank < nCh) { ckSrc = +tp.crank; ckWhy = 'picked'; if (tp.crankType === 'analog' || tp.crankType === 'digital') pickT[ckSrc] = tp.crankType; }
    if (tp.cam != null && +tp.cam >= 0 && +tp.cam < nCh) { cmSrc = +tp.cam; cmWhy = 'picked'; if (tp.camType === 'analog' || tp.camType === 'digital') pickT[cmSrc] = tp.camType; }
    if (ckWhy === 'picked' || cmWhy === 'picked') { types = types.slice(); Object.keys(pickT).forEach(function (k) { types[+k] = pickT[k]; }); }
    out.src = { ckp: ckSrc, cmp: cmSrc, ckpO: iCkpO, cmpO: iCmpO, ckpA: iCkp, cmpA: iCmp, ckpHow: ckWhy, cmpHow: cmWhy };
    if (ckSrc >= 0 && ckSrc === cmSrc) { out.error = 'Crank signal and Cam signal are the same channel (' + String.fromCharCode(65 + ckSrc) + '). Pick two different channels.'; return out; }
    if (ckSrc < 0) { out.error = 'Assign a CKP (analog VR) or CKP-O (digital) channel.'; return out; }
    if (cmSrc < 0) { out.error = 'Assign a CMP (analog VR) or CMP-O (digital) channel.'; return out; }
    var xk = cap.channels[ckSrc].data, dt = cap.dt, clk = classify(xk);
    if (types[ckSrc]) clk.type = types[ckSrc];
    var ck = ckpTeeth(xk, dt, { teeth: eng.teeth, missing: eng.missing, cl: clk, crankMode: cfg.crankMode || cfg.mode }); out.ck = ck; out.crank = ck.crank || null; ck.notices.forEach(function (n) { out.notices.push(n); });
    if (ck.error) { out.error = ck.error; return out; }
    var cmEv = function (ix) { var cl = classify(cap.channels[ix].data); if (types[ix]) cl.type = types[ix]; return cmpEvents(cap.channels[ix].data, dt, { cl: cl, invert: cfg.cmpInvert }); };
    var cm = cmEv(cmSrc), cmA = null;
    if (iCmp >= 0 && iCmp !== cmSrc && cmWhy !== 'picked') {
      cmA = cmEv(iCmp); out.cmA = cmA;
      if (!cm.events.length && cmA.events.length) { // digital CMP-O gave nothing usable: fall back to analog CMP
        out.notices.push({ level: 'warn', code: 'cmpSrc', text: 'Digital CMP-O showed no edges, so timing fell back to the analog CMP channel.' });
        cm = cmA; cmA = null; out.cmA = null; cmSrc = iCmp; out.src.cmp = iCmp;
      } else {
        out.notices.push({ level: 'info', code: 'cmpSrc', text: 'Digital CMP-O preferred for CMP timing (analog CMP is also mapped and still used for polarity, AC-coupling, bias and A → D checks). To time from the analog CMP crossing instead, set the CMP-O channel to Unused.' });
        cmA.notices.forEach(function (n) { out.notices.push(Object.assign({}, n, { text: n.text + ' (Analog CMP diagnostic only — timing is read from digital CMP-O.)' })); });
      }
    }
    out.cm = cm; out.cmA = cmA; cm.notices.forEach(function (n) { out.notices.push(n); });
    if (!cm.digital && (cm.spiky || cm.weak) && iCmpO < 0) out.notices.push({ level: 'info', code: 'cmpHint', text: 'Tip: a digital CMP-O channel (PCM-side square wave) is preferred automatically when mapped and is immune to analog VR spikes / weak amplitude.' });
    if (!cm.events.length) { // v2.2: say which channel was tried and offer the auto-detected roles when they differ from the current ones
      out.error = 'No CMP peg events found.';
      var au = autoRoles(cap), L = function (i) { return String.fromCharCode(65 + i); }, same = au.roles.length === roles.length && au.roles.every(function (r, i) { return r === roles[i] && (au.types[i] === (types[i] || au.types[i])); });
      out.hint = { cmpChannel: cmSrc, auto: { roles: au.roles, types: au.types }, differs: !same,
        text: 'Timing was tried on channel ' + L(cmSrc) + ' (' + roles[cmSrc] + ', ' + ((types[cmSrc] || au.types[cmSrc]) === 'digital' ? 'digital' : 'analog VR') + '), which has no usable single-peg cam signal. Auto-detect reads this capture as ' + au.roles.map(function (r, i) { return L(i) + ' = ' + r + (r === 'Unused' ? '' : ' (' + au.types[i] + ')'); }).join(', ') + '.' };
      return out;
    }
    var cmAn = cm.digital ? cmA : cm; // analog CMP analysis (timing source or diagnostic), if any
    // bias (Vol. 1: ~3.0 V CMP / ~1.5 V CKP with PCM connected)
    out.bias = { ckp: ck.bias, cmp: cmAn ? cmAn.bias : cm.bias };
    var bc = isFinite(out.bias.cmp) ? out.bias.cmp : 0, bk = isFinite(ck.bias) ? ck.bias : 0;
    if (Math.abs(bc - 3.0) < 0.6 && Math.abs(bk - 1.5) < 0.5) out.notices.push({ level: 'info', code: 'bias', text: 'PCM bias detected and removed before zero-crossing detection: CMP ' + bc.toFixed(2) + ' V (≈3.0 V), CKP ' + bk.toFixed(2) + ' V (≈1.5 V). Vol. 1: with the PCM connected use a differential measurement for the cleanest crossing.' });
    else if (Math.abs(bc) > 0.15 || Math.abs(bk) > 0.15) out.notices.push({ level: 'info', code: 'bias', text: 'DC offset removed before zero-crossing detection: CMP ' + bc.toFixed(2) + ' V, CKP ' + bk.toFixed(2) + ' V (Vol. 1 Fig. 34: a DC shift moves the crossing).' });
    var m = ck.model; out.model = m; if (!m) { out.error = 'Not enough CKP teeth for a gap-filled model.'; return out; }
    var nc = negCenters(ck); out.nc = nc;
    // per-event readings
    var readings = [], rawReadings = [], skippedStartup = 0, nGaps = ck.gaps.length, refAmp = NaN, Ck = ck.centers, medP = median(Array.prototype.slice.call(ck.pitchS));
    // v2.1 (Item 22): CKP reference amplitude = median tooth peak-to-peak (analog VR only)
    if (!ck.digital) { var pps = [], stp = Math.max(1, Math.floor(Ck.length / 400)); for (var qa = 0; qa < Ck.length; qa += stp) { var pa = ck.pitchS[qa]; if (!isFinite(pa)) continue; var lo0 = Infinity, hi0 = -Infinity, a0 = Math.max(0, Math.floor(Ck[qa] - pa / 2)), b0 = Math.min(xk.length - 1, Math.ceil(Ck[qa] + pa / 2)); for (var qq = a0; qq <= b0; qq++) { var vv = xk[qq]; if (vv < lo0) lo0 = vv; if (vv > hi0) hi0 = vv; } if (hi0 > lo0) pps.push(hi0 - lo0); } refAmp = median(pps); }
    function isGap(i) { var a = ck.gaps, lo = 0, hi = a.length; while (lo < hi) { var md = (lo + hi) >> 1; if (a[md] < i) lo = md + 1; else hi = md; } return lo < a.length && a[lo] === i; }
    // CKP must be actively rotating at the CMP event: >= 60 RPM locally (cranking at 150-250 RPM passes), a full tooth
    // train before the gap (not the pre-spin-up first gap), and — for analog VR — real tooth amplitude around the event.
    function ckpActiveAt(s, gapIdx) {
      var j = lowerBound(Ck, s); if (j <= 0 || j >= Ck.length) return false;
      var p = (Ck[j] - Ck[j - 1]) / (isGap(j - 1) ? ck.missing + 1 : 1); if (!(p > 0)) return false;
      if (!(60 / (p * eng.teeth * dt) >= 60)) return false;
      if (nGaps > 1 && gapIdx < eng.teeth - eng.missing - 5) return false;
      if (!ck.digital && isFinite(refAmp) && refAmp > 0) { var lo1 = Infinity, hi1 = -Infinity, a1 = Math.max(0, Math.floor(s - 3 * p)), b1 = Math.min(xk.length - 1, Math.ceil(s + 3 * p)); for (var q1 = a1; q1 <= b1; q1++) { var v1 = xk[q1]; if (v1 < lo1) lo1 = v1; if (v1 > hi1) hi1 = v1; } if (!(hi1 - lo1 >= 0.15 * refAmp)) return false; }
      return true;
    }
    cm.events.forEach(function (e, k) { var r = readingAt(ck, nc, e.s); if (!r || !isFinite(r.R)) return; var dR = r.R - eng.nominal, pass = Math.abs(dR) <= eng.tol + 1e-9, rd = { k: k, s: e.s, t: cap.tStart + e.s * dt, R: r.R, dev: dR, devDeg: dR * 6, pass: pass, gapIdx: r.gapIdx, rev: r.rev }; rawReadings.push(rd); if (ckpActiveAt(e.s, r.gapIdx)) readings.push(rd); else skippedStartup++; });
    if (!readings.length && rawReadings.length) { readings = rawReadings; skippedStartup = 0; } // safety: never empty a short / synthetic capture
    out.skippedStartup = skippedStartup; out.ckpRefAmp = refAmp;
    if (skippedStartup > 0) out.notices.push({ level: 'info', code: 'startup', text: 'Ignored ' + skippedStartup + ' startup/stopped-crank CMP pulse(s) before CKP rotation stabilized.' });
    out.readings = readings; if (!readings.length) { out.error = 'CMP events could not be placed against the CKP gap.'; return out; }
    var Rm = median(readings.map(function (r) { return r.R; })), dev = Rm - eng.nominal, pass = Math.abs(dev) <= eng.tol + 1e-9;
    out.reading = { R: Rm, dev: dev, devDeg: dev * 6, pass: pass, nominal: eng.nominal, tol: eng.tol,
      verdict: pass ? 'PASS — CMP ' + (cm.pol < 0 ? 'rising (reversed)' : 'falling') + ' zero crossing reads tooth ' + Rm.toFixed(1) + ' (known-good ' + eng.nominal + ' ± ' + eng.tol + ' tooth).'
        : 'FAULT — CMP crossing reads tooth ' + Rm.toFixed(1) + ', ' + Math.abs(dev).toFixed(1) + ' teeth (' + Math.abs(dev * 6).toFixed(0) + '° crank) ' + (dev > 0 ? 'EARLY / to the left: CKP RETARDED relative to CMP (slipped CKP trigger wheel, cam/crank gears out of time).' : 'LATE / to the right: CKP ADVANCED relative to CMP (slipped cam gear, base timing, or slipped CKP wheel).') + ' Outside the ±' + eng.tol + ' tooth window: inspect internal engine components (Vol. 1).' };
    if (!pass) out.notices.unshift({ level: 'err', code: 'timing', text: out.reading.verdict });
    out.drift = drift(readings, eng.nominal); if (out.drift && out.drift.shifting) out.notices.push({ level: 'warn', code: 'drift', text: out.drift.verdict });
    out.health = toothHealth(xk, ck);
    if (out.health) {
      out.health.bad.forEach(function (b) { out.notices.push({ level: 'warn', code: 'tooth', text: 'Repeating abnormal amplitude on CKP tooth ' + b.tooth + ' (right-to-left from the gap): ' + (b.ratio * 100).toFixed(0) + ' % of neighbours in ' + b.revs + ' revs — possible damaged trigger tooth (affects paired cylinders, Vol. 1 Fig. 24).' }); });
      if (isFinite(out.health.gapRatio) && out.health.gapRatio < 0.7) out.notices.push({ level: 'warn', code: 'gapamp', text: 'Low amplitude across the missing-tooth gap (' + (out.health.gapRatio * 100).toFixed(0) + ' % of neighbouring teeth). Vol. 1 Fig. 31: CKP- not grounded with the scope reference distorts the gap area most.' });
    }
    // speed / cylinders
    var rpm = medianRpm(m); out.rpm = rpm; out.running = rpm > RUN_RPM;
    var stepT = eng.tdcStep / m.deg, anchor = readings[0], t1 = anchor.gapIdx, g1 = ck.G[lowerBound(ck.T, ck.centers[t1])], gNeg1 = g1 + (nc[t1] - ck.centers[t1]) / ck.pitchS[t1];
    var g0 = gNeg1 - (eng.nominal - 1), seq = eng.seqAfterCmp, evs = [], NC = eng.cyl;
    for (var j = -Math.ceil((g0 - m.g0) / stepT) - 1; g0 + j * stepT <= m.g0 + m.N; j++) { var gg = g0 + j * stepT; if (gg < m.g0) continue; evs.push({ g: gg, cyl: seq[mod(j, NC)], t: cap.tStart + sAt(m, gg) * dt }); }
    out.tdc = evs; out.cyl1 = evs.filter(function (e) { return e.cyl === 1; }).map(function (e) { return e.t; });
    var parity = readings.every(function (r) { return mod(ck.rev[r.gapIdx] - ck.rev[t1], 2) === 0; }); if (!parity) out.notices.push({ level: 'warn', code: 'parity', text: 'CMP events do not land on every second revolution — check CMP signal (missing / extra pulses).' });
    var mode = cfg.mode || (out.running ? 'running' : 'cranking'); out.mode = mode; out.guard = guardrail(rpm, mode);
    out.stats = cylStats(m, evs, stepT, mode, eng.firing);
    out.statsOther = cylStats(m, evs, stepT, mode === 'running' ? 'cranking' : 'running', eng.firing);
    out.statsAcc = cylStats(m, evs, stepT, mode, eng.firing, { metric: 'accel', rejectPct: cfg.rejectPct }); out.stats = cylStats(m, evs, stepT, mode, eng.firing, { rejectPct: cfg.rejectPct });
    // A -> D synthesis + comparison against real digital channels
    var n = cap.n;
    if (!ck.digital) {
      var gl = cfg.ckpOGap || 'auto', realK = iCkpO >= 0 ? cap.channels[iCkpO].data : null, realKcl = realK ? classify(realK) : null, realKe = realK ? digitalEdges(realK, realKcl) : null;
      var glAuto = gl === 'auto', pitch = median(Array.prototype.slice.call(ck.pitchS)), cmpK = null;
      if (glAuto) { if (realK) { var tk = ckpTeeth(realK, dt, { teeth: eng.teeth, missing: eng.missing, cl: realKcl }); gl = tk.gapLevel || 'high'; } else gl = 'high'; }
      if (realK) {
        cmpK = bestCkpEdge(ck, realKe, pitch, gl);
        if (cmpK.n) { if (glAuto) gl = cmpK.gapLevel; cmpK.us = cmpK.medAbs * dt * 1e6; cmpK.deg = cmpK.medAbs / pitch * m.deg; cmpK.maxDeg = cmpK.maxAbs / pitch * m.deg; cmpK.maxUs = cmpK.maxAbs * dt * 1e6; cmpK.meanUs = cmpK.mean * dt * 1e6; }
        out.ckpOCompare = cmpK;
      }
      var sk = synthCkpO(ck, n, { gapLevel: gl }); out.ckpO = sk;
    }
    // analog lobes that actually sit next to a digital CMP-O event (startup spikes elsewhere do not count)
    function nearDig(evs, w) { var a = evs.map(function (e) { return e.s; }).sort(function (p, q) { return p - q; }), c = 0; cm.events.forEach(function (e) { var k = lowerBound(a, e.s - w); if (k < a.length && a[k] <= e.s + w) c++; }); return c; }
    var winA = Math.max(10, Math.round(Math.max(0.004 / dt, 20 * medP)));
    if (cmAn && cm.digital && iCmp >= 0 && iCmpO >= 0 && cmAn !== cm && cm.events.length >= 2 && nearDig(cmAn.events, winA) < 0.5 * cm.events.length) {
      // v2.1 (Item 28): the analog peg cluster locked onto big startup spikes, so the gentle running VR lobes fell under
      // the threshold and the synthesized CMP-O went flat. Re-derive the analog amplitude locally around each digital
      // CMP-O event (running window) and re-detect the lobes — A → D synthesis / comparison only; timing stays digital.
      var xa = cap.channels[iCmp].data, ba = isFinite(cmAn.bias) ? cmAn.bias : 0, win = winA, locs = [], near0 = nearDig(cmAn.events, winA);
      cm.events.forEach(function (e) { var a2 = Math.max(0, Math.floor(e.s - win)), b2 = Math.min(xa.length - 1, Math.ceil(e.s + win)), mx2 = 0; for (var q2 = a2; q2 <= b2; q2++) { var w2 = Math.abs(xa[q2] - ba); if (w2 > mx2) mx2 = w2; } if (mx2 > 0) locs.push(mx2); });
      var lamp = median(locs);
      if (isFinite(lamp) && lamp > 0) {
        var clA = classify(xa); if (types[iCmp]) clA.type = types[iCmp]; clA.type = 'analog';
        var cmA2 = cmpEvents(xa, dt, { cl: clA, bias: ba, amp: lamp });
        if (nearDig(cmA2.events, winA) > near0) {
          out.notices.push({ level: 'info', code: 'cmpLocal', text: 'Analog CMP: startup spikes set the peg-pulse threshold too high (' + near0 + ' of ' + cm.events.length + ' running lobes found), so the A → D threshold was re-derived around the digital CMP-O events (' + lamp.toFixed(2) + ' V running lobes → ' + cmA2.events.length + ' lobes). Timing is still read from digital CMP-O.' });
          cmA2.localThr = true; cmAn = cmA2; out.cmA = cmA2;
        }
      }
    }
    if (cmAn && cmAn.events.length) {
      var realC = iCmpO >= 0 ? cap.channels[iCmpO].data : null, style = cfg.cmpOStyle || 'pulse', inv = cfg.cmpOInvert;
      var scm = synthCmpO(cmAn, n, { style: style }); out.cmpO = scm;
      if (realC) {
        var realCcl = classify(realC), re = digitalEdges(realC, realCcl), pitch2 = median(Array.prototype.slice.call(ck.pitchS)), cf = compareEdges(scm.cross, re.fall, 3 * pitch2), cr2 = compareEdges(scm.cross, re.rise, 3 * pitch2), useR = inv === true || (inv !== false && cr2.n && (!cf.n || cr2.medAbs < cf.medAbs));
        var cc = useR ? cr2 : cf; cc.edge = useR ? 'rising (inverted CMP-O)' : 'falling (HIGH → LOW)'; cc.inverted = useR;
        cc.us = cc.medAbs * dt * 1e6; cc.maxUs = cc.maxAbs * dt * 1e6; cc.meanUs = cc.mean * dt * 1e6;
        // degrees via local tooth pitch at each crossing
        var degs = []; scm.cross.forEach(function (s, q) { var g = gAt(m, s); if (!isFinite(g)) return; var u = Math.floor(g - m.g0); if (u < 0 || u >= m.N - 1) return; var ps = m.T[u + 1] - m.T[u]; if (cc.deltas[q] !== undefined) degs.push(Math.abs(cc.deltas[q]) / ps * m.deg); });
        cc.deg = median(degs); cc.maxDeg = degs.length ? Math.max.apply(null, degs) : NaN; out.cmpOCompare = cc;
      }
    }
    if (cfg.injSyncCh !== undefined && cfg.injSyncCh !== null && +cfg.injSyncCh >= 0) out.injSync = pulseSync(cap, ck, nc, m, +cfg.injSyncCh, readings.map(function (r) { return r.s; }));
    return out;
  }
  /* ---------- known-good reference waveform (synthesised from Vol. 1) ----------
     x axis: crank degrees relative to the centre of tooth 1's negative half (x = -6 (R - 1)); time runs left -> right. */
  function reference(eng, from, to, step) {
    from = from === undefined ? -(eng.nominal + 12) * 6 : from; to = to === undefined ? 40 : to; step = step || 0.1;
    var N = Math.round((to - from) / step) + 1, xs = new Float64Array(N), ck = new Float64Array(N), cm = new Float64Array(N), sig = 1.6, sc = 13, P = 360 / eng.teeth;
    var present = eng.teeth - eng.missing, centres = []; for (var k = 1; k <= present; k++) { centres.push(-P * (k - 1) - P / 4); centres.push(-P * (k - 1) - P / 4 - 360); } // tooth k alignment (falling crossing), this + previous rev
    for (var k2 = 1; k2 <= present; k2++) centres.push(-P / 4 + P * (eng.missing + k2)); // teeth after the gap (next rev)
    var xc = -P * (eng.kgTooth - 1), maxK = 0, maxC = 0;
    for (var i = 0; i < N; i++) {
      var x = from + i * step, v = 0; xs[i] = x;
      for (var q = 0; q < centres.length; q++) { var u = x - centres[q]; if (Math.abs(u) < 6 * sig) v += -u / (sig * sig) * Math.exp(-u * u / (2 * sig * sig)); }
      ck[i] = v; var w = x - xc; cm[i] = -w / (sc * sc) * Math.exp(-w * w / (2 * sc * sc)); if (Math.abs(v) > maxK) maxK = Math.abs(v); if (Math.abs(cm[i]) > maxC) maxC = Math.abs(cm[i]);
    }
    for (i = 0; i < N; i++) { ck[i] /= maxK; cm[i] /= maxC; }
    var marks = []; for (k = 1; k <= present; k++) { var xm = -P * (k - 1); if (xm >= from && xm <= to) marks.push({ x: xm, n: k }); var xp = P * (eng.teeth - k + 1); if (xp >= from && xp <= to) marks.push({ x: xp, n: k, next: true }); var xq = xm - 360; if (xq >= from && xq <= to) marks.push({ x: xq, n: k, prev: true }); }
    marks.sort(function (a, b) { return a.x - b.x; });
    return { xs: xs, ckp: ck, cmp: cm, marks: marks, cross: xc, win: [-P * (eng.nominal + eng.tol - 1), -P * (eng.nominal - eng.tol - 1)], gap: [-P / 4 + P * 0.5, -P / 4 + P * (eng.missing + 0.5)], label: 'Reference (Vol. 1 Guide)' };
  }
  // rotation overlay slices: for each reading, sample a channel on the x-deg axis (relative to that cycle's tooth-1 negative centre)
  function overlaySlices(ck, nc, m, data, bias, readings, from, to, step, align) {
    step = step || 0.25; var N = Math.round((to - from) / step) + 1, out = [];
    readings.forEach(function (r) {
      var t1 = r.gapIdx, g1 = ck.G[lowerBound(ck.T, ck.centers[t1])], gNeg = g1 + (nc[t1] - ck.centers[t1]) / ck.pitchS[t1], shift = align === 'cmp' ? -(r.R - 1) * m.deg - (-(0) ) : 0;
      var y = new Float32Array(N); for (var i = 0; i < N; i++) { var x = from + i * step + (align === 'cmp' ? (-(r.R - 1) * m.deg) : 0), s = sAt(m, gNeg + x / m.deg); if (!isFinite(s)) { y[i] = NaN; continue; } var a = Math.floor(s), f = s - a; y[i] = a >= 0 && a + 1 < data.length ? (data[a] * (1 - f) + data[a + 1] * f) - bias : NaN; }
      out.push({ y: y, R: r.R, t: r.t });
    });
    return { x0: from, dx: step, slices: out };
  }

  /* ---------- generic engines (Tab 2): reuse CKP.analyze() result ---------- */
  var ORDERS = { 3: [1, 2, 3], 4: [1, 3, 4, 2], 5: [1, 2, 4, 5, 3], 6: [1, 5, 3, 6, 2, 4], 8: [1, 8, 4, 3, 6, 5, 7, 2], 10: [1, 6, 5, 10, 2, 7, 3, 8, 4, 9], 12: [1, 7, 5, 11, 3, 9, 6, 12, 2, 8, 4, 10] };
  function parseOrder(txt, cyl) { var a = String(txt || '').split(/[^0-9]+/).filter(Boolean).map(Number); return a.length ? a : (ORDERS[cyl] || Array.from({ length: cyl }, function (_, i) { return i + 1; })); }
  function modelFromCkpRes(res) {
    var f = res.fill, P = res.wheel.pitch, n = f.edges.length; if (n < 8) return null; var T = new Float64Array(n), g0 = Math.round(f.ang[0] / P);
    for (var i = 0; i < n; i++) T[i] = f.edges[i];
    var rpm = new Float64Array(n - 1), acc = new Float64Array(n); acc[0] = acc[n - 1] = NaN;
    for (i = 0; i < n - 1; i++) rpm[i] = P / 360 * 60 / ((T[i + 1] - T[i]) * res.dt);
    for (i = 1; i < n - 1; i++) acc[i] = (rpm[i] - rpm[i - 1]) / ((T[i + 1] - T[i - 1]) / 2 * res.dt);
    return { g0: g0, N: n, T: T, rpm: rpm, acc: acc, teeth: res.wheel.teeth, dt: res.dt, deg: P, phase: res.phase };
  }
  // cfg: {cyl, order:[...], theta1 (cycle deg of #1 TDC, in CKP.analyze 720 frame), mode, window:[t0,t1] seconds (optional)}
  function genericBalance(res, cfg) {
    var m = modelFromCkpRes(res); if (!m) return { error: 'No gap-filled CKP model.' };
    var cyl = cfg.cyl, order = cfg.order && cfg.order.length === cyl ? cfg.order : parseOrder('', cyl), S = 720 / cyl, P = m.deg, stepT = S / P;
    var a0 = res.fill.ang[0], a1 = res.fill.ang[res.fill.ang.length - 1], base = cfg.theta1 - res.phase, evs = [];
    for (var a = base + Math.floor((a0 - base) / 720) * 720; a <= a1; a += S) {
      if (a < a0) continue; var j = Math.round((a - base) / S), t = res.t0 + sAt(m, a / P) * res.dt;
      if (cfg.window && (t < cfg.window[0] || t > cfg.window[1])) continue; evs.push({ g: a / P, cyl: order[mod(j, cyl)], t: t });
    }
    var w = cfg.window, rp = []; for (var i = 0; i < m.rpm.length; i++) { var tm = res.t0 + (m.T[i] + m.T[i + 1]) / 2 * res.dt; if (!w || (tm >= w[0] && tm <= w[1])) rp.push(m.rpm[i]); }
    var rpm = median(rp), mode = cfg.mode || (rpm > RUN_RPM ? 'running' : 'cranking');
    var stS = cylStats(m, evs, stepT, mode, order, { rejectPct: cfg.rejectPct }), stA = cylStats(m, evs, stepT, mode, order, { metric: 'accel', rejectPct: cfg.rejectPct });
    return { model: m, events: evs, rpm: rpm, mode: mode, guard: guardrail(rpm, mode), stats: stS, statsAcc: stA, order: order };
  }
  function genericDrift(group, pitch) { // CKP.analyze cam group: items with cycle angle c
    var rd = group.items.map(function (e) { return { R: e.c / pitch, t: e.t }; }), d = drift(rd, median(rd.map(function (r) { return r.R; })));
    if (d) { d.rangeDeg = d.range * pitch; d.stdDeg = d.std * pitch; d.degs = group.items.map(function (e) { return e.c; }); d.times = group.items.map(function (e) { return e.t; }); d.verdict = d.verdict.replace(/teeth \(/, 'teeth (').replace('CMP crossing', 'cam edge'); }
    return d;
  }
  // slices of a channel vs cycle angle around anchors (absolute angles in fill frame)
  function sliceByAngle(data, ang, edges, anchors, from, to, step, bias) {
    step = step || 0.25; var N = Math.round((to - from) / step) + 1, out = [];
    anchors.forEach(function (a) { var y = new Float32Array(N); for (var i = 0; i < N; i++) { var s = interp(a + from + i * step, ang, edges); if (!isFinite(s)) { y[i] = NaN; continue; } var k = Math.floor(s), f = s - k; y[i] = k >= 0 && k + 1 < data.length ? data[k] * (1 - f) + data[k + 1] * f - (bias || 0) : NaN; } out.push(y); });
    return { x0: from, dx: step, slices: out };
  }
  // generic analog -> digital for any wheel; cfg: {ckp, cmp, digCkp, digCmp, teeth, missing, ckpOGap:'auto'|'low'|'high', cmpOStyle, cmpOInvert}
  function genericAtoD(cap, cfg) {
    var out = { dt: cap.dt }, dt = cap.dt, n = cap.n, pitch = NaN, ck = null;
    if (cfg.ckp >= 0) {
      var x = cap.channels[cfg.ckp].data, cl = classify(x); cl.type = 'analog'; ck = ckpTeeth(x, dt, { teeth: cfg.teeth, missing: cfg.missing, cl: cl }); out.ck = ck;
      if (!ck.error) {
        pitch = median(Array.prototype.slice.call(ck.pitchS)); var gl = cfg.ckpOGap || 'auto', real = cfg.digCkp >= 0 ? cap.channels[cfg.digCkp].data : null;
        var glA = gl === 'auto'; if (glA) gl = real ? (ckpTeeth(real, dt, { teeth: cfg.teeth, missing: cfg.missing }).gapLevel || 'high') : 'high';
        if (real) { var re = digitalEdges(real), c = bestCkpEdge(ck, re, pitch, gl); if (c.n) { if (glA) gl = c.gapLevel; c.us = c.medAbs * dt * 1e6; c.deg = c.medAbs / pitch * 360 / cfg.teeth; c.maxUs = c.maxAbs * dt * 1e6; c.maxDeg = c.maxAbs / pitch * 360 / cfg.teeth; } out.ckpOCompare = c; }
        out.ckpO = synthCkpO(ck, n, { gapLevel: gl });
      }
    }
    if (cfg.cmp >= 0) {
      var xc = cap.channels[cfg.cmp].data, clc = classify(xc); clc.type = 'analog'; var cm = cmpEvents(xc, dt, { cl: clc }); out.cm = cm;
      out.cmpO = synthCmpO(cm, n, { style: cfg.cmpOStyle || 'pulse' });
      if (cfg.digCmp >= 0) {
        var re2 = digitalEdges(cap.channels[cfg.digCmp].data), sep = isFinite(pitch) ? 3 * pitch : 0.003 / dt, cf = compareEdges(out.cmpO.cross, re2.fall, sep), cr = compareEdges(out.cmpO.cross, re2.rise, sep);
        var useR = cfg.cmpOInvert === true || (cfg.cmpOInvert !== false && cr.n && (!cf.n || cr.medAbs < cf.medAbs)), cc = useR ? cr : cf; cc.edge = useR ? 'rising (inverted)' : 'falling (HIGH → LOW)'; cc.us = cc.medAbs * dt * 1e6; cc.maxUs = cc.maxAbs * dt * 1e6;
        if (isFinite(pitch)) { cc.deg = cc.medAbs / pitch * 360 / cfg.teeth; cc.maxDeg = cc.maxAbs / pitch * 360 / cfg.teeth; } out.cmpOCompare = cc;
      }
    }
    return out;
  }
  /* Tab 2 analysis input: analog VR CKP / CMP channels converted to PCM-style digital (CKP-O long-HIGH-gap convention,
     CMP-O HIGH -> LOW at the falling crossing) so the generic Hall/digital engine can read them. types[i]: 'analog'|'digital'|'auto'. */
  function analogToDigitalCap(cap, roles, types, cls) {
    var conv = [], chans = cap.channels.map(function (ch, i) {
      var role = roles[i], c0 = (cls && cls[i]) || classify(ch.data), ty = !types || !types[i] || types[i] === 'auto' ? c0.type : types[i];
      if (ty !== 'analog' || !(role === 'CKP' || /CMP/.test(role))) return ch;
      var cl = Object.assign({}, c0, { type: 'analog' });
      if (role === 'CKP') { var ck = ckpTeeth(ch.data, cap.dt, { cl: cl }); if (ck.error) { conv.push(ch.name + ': ' + ck.error); return ch; } conv.push(ch.name + ' -> CKP-O (' + ck.centers.length + ' teeth)'); return Object.assign({}, ch, { data: synthCkpO(ck, cap.n, { gapLevel: 'high' }).data, analogSrc: ch.data }); }
      var cm = cmpEvents(ch.data, cap.dt, { cl: cl }); if (!cm.events.length) { conv.push(ch.name + ': no cam lobes'); return ch; } conv.push(ch.name + ' -> CMP-O (' + cm.events.length + ' events)'); return Object.assign({}, ch, { data: synthCmpO(cm, cap.n, { style: 'pulse' }).data, analogSrc: ch.data });
    });
    return { cap: conv.length ? Object.assign({}, cap, { channels: chans }) : cap, conv: conv };
  }
  root.PS = { cylStats: cylStats, cleanModel: cleanModel, cylStatsSpeed: cylStatsSpeed, analogToDigitalCap: analogToDigitalCap, ORDERS: ORDERS, parseOrder: parseOrder, modelFromCkpRes: modelFromCkpRes, genericBalance: genericBalance, genericDrift: genericDrift, sliceByAngle: sliceByAngle, genericAtoD: genericAtoD, ENGINES: ENGINES, engine: engine, RUN_RPM: RUN_RPM, classify: classify, edgeRate: edgeRate, vrCrossings: vrCrossings, digitalEdges: digitalEdges, findGaps: findGaps, ckpTeeth: ckpTeeth, gapFill: gapFill, natSpline: natSpline, gAt: gAt, sAt: sAt, rpmAtG: rpmAtG,
    cmpEvents: cmpEvents, crankDecide: crankDecide, median3: median3, debounce: debounce, negCenters: negCenters, readingAt: readingAt, xDegAt: xDegAt, toothHealth: toothHealth, synthCkpO: synthCkpO, synthCmpO: synthCmpO, compareEdges: compareEdges, bestCkpEdge: bestCkpEdge, pulseSync: pulseSync, sliceAround: sliceAround, drift: drift, cylStats: cylStats, medianRpm: medianRpm, guardrail: guardrail,
    autoRoles: autoRoles, analyze: analyze, reference: reference, overlaySlices: overlaySlices, median: median, mean: mean, std: std, interp: interp, lowerBound: lowerBound, mod: mod, pct: pct };
})(typeof window !== 'undefined' ? window : globalThis);
