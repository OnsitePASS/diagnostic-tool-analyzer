/* ===== CKP/CMP/firing engine: pure functions, no DOM. Shared verbatim by the page and the Node verification test. ===== */
(function (root) {
  'use strict';
  function median(a) { var b = Array.prototype.slice.call(a).filter(function (v) { return isFinite(v); }).sort(function (x, y) { return x - y; }); if (!b.length) return NaN; var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function mean(a) { var s = 0, n = 0; for (var i = 0; i < a.length; i++) if (isFinite(a[i])) { s += a[i]; n++; } return n ? s / n : NaN; }
  function linslope(x, y) { var n = x.length, sx = 0, sy = 0, sxx = 0, sxy = 0; for (var i = 0; i < n; i++) { sx += x[i]; sy += y[i]; sxx += x[i] * x[i]; sxy += x[i] * y[i]; } var d = n * sxx - sx * sx; return d ? (n * sxy - sx * sy) / d : 0; }
  function mod(a, m) { return ((a % m) + m) % m; }
  function lowerBound(arr, v) { var lo = 0, hi = arr.length; while (lo < hi) { var mid = (lo + hi) >> 1; if (arr[mid] < v) lo = mid + 1; else hi = mid; } return lo; }
  function interp(x, xs, ys) { // linear, NaN outside
    if (!(x >= xs[0] && x <= xs[xs.length - 1])) return NaN; var i = lowerBound(xs, x); if (i === 0) return ys[0]; var t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]); return ys[i - 1] + t * (ys[i] - ys[i - 1]);
  }

  /* ---------- logic-level extraction ---------- */
  // Two-level estimate from a decimated sort: low/high = medians of samples either side of the robust mid-point.
  function levels(d) {
    var step = Math.max(1, Math.floor(d.length / 400000)), s = []; for (var i = 0; i < d.length; i += step) if (isFinite(d[i])) s.push(d[i]);
    s.sort(function (a, b) { return a - b; }); var pLo = s[Math.floor(s.length * 0.001)], pHi = s[Math.floor(s.length * 0.9995)], mid = (pLo + pHi) / 2;
    var k = lowerBound(s, mid), L = s[k >> 1], H = s[k + ((s.length - k) >> 1)];
    if (!isFinite(H) || H - L < 0.2) return { L: L, H: H, lo: NaN, hi: NaN, flat: true };
    return { L: L, H: H, lo: L + 0.3 * (H - L), hi: L + 0.7 * (H - L), highFrac: (s.length - k) / s.length };
  }
  // Hysteresis comparator + short-pulse rejection. Edge index = first sample in the new state.
  function digitize(d, opt) {
    var lo = opt.lo, hi = opt.hi, minw = opt.minw || 1, n = d.length, st = -1, edges = [], first = 0;
    for (var i = 0; i < n; i++) {
      var v = d[i];
      if (v > hi) { if (st === 0) edges.push(i); else if (st < 0) first = 1; st = 1; }
      else if (v < lo) { if (st === 1) edges.push(i); else if (st < 0) first = 0; st = 0; }
    }
    // initial state: if the first decisive sample is high but came after index 0 from an undefined band, treat as low->high (matches forward-fill with default low)
    var e = edges, initHigh = false;
    if (first === 1) { var k0 = 0; while (k0 < n && !(d[k0] > hi)) k0++; if (k0 > 0) e.unshift(k0); else initHigh = true; }
    for (var pass = 0; pass < 3; pass++) {
      var out = [], removed = 0;
      for (var j = 0; j < e.length; j++) { if (j + 1 < e.length && e[j + 1] - e[j] < minw) { j++; removed++; continue; } out.push(e[j]); }
      e = out; if (!removed) break;
    }
    var rise = [], fall = [], high = initHigh;
    for (j = 0; j < e.length; j++) { high = !high; (high ? rise : fall).push(e[j]); }
    return { rise: Float64Array.from(rise), fall: Float64Array.from(fall), initHigh: initHigh };
  }
  function features(dig, n, dt, lv) {
    var r = dig.rise, f = dig.fall, dur = n * dt, cnt = r.length + f.length, hiT = 0, pulses = 0, widths = [];
    for (var i = 0; i < r.length; i++) { var k = lowerBound(f, r[i] + 1); if (k < f.length) { var w = f[k] - r[i]; if (i + 1 < r.length && f[k] > r[i + 1]) continue; hiT += w; widths.push(w * dt); pulses++; } }
    var per = []; for (i = 1; i < r.length; i++) per.push((r[i] - r[i - 1]) * dt);
    return { edgesPerSec: cnt / dur, edges: cnt, rises: r.length, falls: f.length, highFrac: lv ? lv.highFrac : NaN, medWidth: median(widths), medPeriod: median(per), flat: !!(lv && lv.flat) };
  }
  /* Role auto-guess from signal shape: CKP = most edges (> 150 / s); Firing = narrow high (or low) pulses, duty < 15 %; CMP = the rest with edges. */
  function guessRoles(feats) {
    var roles = feats.map(function () { return 'Unused'; }), idx = feats.map(function (f, i) { return i; });
    var ck = idx.filter(function (i) { return !feats[i].flat && feats[i].edgesPerSec > 150; }).sort(function (a, b) { return feats[b].edgesPerSec - feats[a].edgesPerSec; })[0];
    if (ck !== undefined) roles[ck] = 'CKP';
    var cmpN = 0;
    idx.forEach(function (i) {
      if (roles[i] !== 'Unused' || feats[i].flat || feats[i].edges < 4) return;
      var hf = feats[i].highFrac;
      if ((hf < 0.15 || hf > 0.85) && roles.indexOf('Firing Sync') < 0) roles[i] = 'Firing Sync';
      else { roles[i] = cmpN === 0 ? 'Intake CMP' : cmpN === 1 ? 'Exhaust CMP' : 'CMP ' + (cmpN + 1); cmpN++; }
    });
    return roles;
  }

  /* ---------- CKP wheel detection ---------- */
  function periods(e) { var p = new Float64Array(Math.max(0, e.length - 1)); for (var i = 0; i < p.length; i++) p[i] = e[i + 1] - e[i]; return p; }
  function localMedian(p, i, h) { var a = []; for (var k = Math.max(0, i - h); k <= Math.min(p.length - 1, i + h); k++) a.push(p[k]); a.sort(function (x, y) { return x - y; }); var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function findGaps(e) {
    var p = periods(e), ratio = new Float64Array(p.length), cand = [];
    for (var i = 0; i < p.length; i++) { ratio[i] = p[i] / localMedian(p, i, 5); if (ratio[i] > 1.6) cand.push(i); }
    if (cand.length < 2) return null;
    var R = median(cand.map(function (i) { return ratio[i]; })), thr = Math.min(2.0, (1 + R) / 2), gaps = [];
    for (i = 0; i < p.length; i++) if (ratio[i] > thr) gaps.push(i);
    if (gaps.length < 2) return null;
    var between = []; for (i = 1; i < gaps.length; i++) between.push(gaps[i] - gaps[i - 1]);
    var cnt = {}; between.forEach(function (b) { cnt[b] = (cnt[b] || 0) + 1; }); var present = +Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0];
    // gap ratio vs mean of neighbours (like a scope ruler), and first tooth after the gap vs neighbours
    var gr = [], post = [];
    gaps.forEach(function (g) { if (g < 3 || g + 4 >= p.length) return; var ref = (p[g - 1] + p[g - 2] + p[g + 2] + p[g + 3]) / 4; gr.push(p[g] / ref); post.push(p[g + 1] / ref); });
    var gapRatio = median(gr);
    return { gaps: gaps, present: present, missing: Math.max(1, Math.round(gapRatio) - 1), gapRatio: gapRatio, postRatio: median(post), consistent: (cnt[present] || 0) / between.length, threshold: thr };
  }
  function detectWheel(dig, pol) {
    var F = findGaps(dig.fall), Rr = findGaps(dig.rise);
    function score(w) { return w ? Math.abs(w.gapRatio - Math.round(w.gapRatio)) + Math.abs(w.postRatio - 1) + (1 - w.consistent) : Infinity; }
    var useFall = pol === 'falling' ? true : pol === 'rising' ? false : score(F) <= score(Rr), w = useFall ? F : Rr;
    if (!w) return null;
    var N = w.present + w.missing, other = useFall ? Rr : F, warn = null;
    if (other && other.postRatio > 1.08) warn = (useFall ? 'Rising' : 'Falling') + ' edges: first tooth after the gap reads wide (×' + other.postRatio.toFixed(2) + ') and the gap reads ×' + other.gapRatio.toFixed(2) + ' (≈' + (Math.round(other.gapRatio) - other.gapRatio).toFixed(2) + ' tooth early). Using ' + (useFall ? 'falling' : 'rising') + ' edges instead (gap ×' + w.gapRatio.toFixed(2) + ', first tooth ×' + w.postRatio.toFixed(2) + ').';
    else if (w.postRatio > 1.08) warn = 'First tooth after the gap reads wide (×' + w.postRatio.toFixed(2) + ') on both edge polarities — check sensor air gap / target damage.';
    return { teeth: N, missing: w.missing, label: N + '-' + w.missing, polarity: useFall ? 'falling' : 'rising', edges: useFall ? dig.fall : dig.rise, gaps: w.gaps, gapRatio: w.gapRatio, postRatio: w.postRatio, consistent: w.consistent, fall: F, rise: Rr, warning: warn, pitch: 360 / N };
  }
  // continuous crank angle for each real edge; 0 deg = tooth-1 edge after the first gap
  function crankAngles(wh) {
    var e = wh.edges, n = e.length, idx = new Float64Array(n), gs = {}; wh.gaps.forEach(function (g) { gs[g] = 1; });
    for (var i = 1; i < n; i++) idx[i] = idx[i - 1] + (gs[i - 1] ? wh.missing + 1 : 1);
    var z = idx[wh.gaps[0] + 1], ang = new Float64Array(n); for (i = 0; i < n; i++) ang[i] = (idx[i] - z) * wh.pitch;
    return ang;
  }
  /* Natural cubic spline y(x) (Thomas algorithm). Returns evaluator. */
  function spline(x, y) {
    var n = x.length, h = new Float64Array(n - 1), al = new Float64Array(n), l = new Float64Array(n), mu = new Float64Array(n), z = new Float64Array(n), c = new Float64Array(n), b = new Float64Array(n - 1), d = new Float64Array(n - 1), i;
    for (i = 0; i < n - 1; i++) h[i] = x[i + 1] - x[i];
    for (i = 1; i < n - 1; i++) al[i] = 3 / h[i] * (y[i + 1] - y[i]) - 3 / h[i - 1] * (y[i] - y[i - 1]);
    l[0] = 1; for (i = 1; i < n - 1; i++) { l[i] = 2 * (x[i + 1] - x[i - 1]) - h[i - 1] * mu[i - 1]; mu[i] = h[i] / l[i]; z[i] = (al[i] - h[i - 1] * z[i - 1]) / l[i]; }
    l[n - 1] = 1; for (i = n - 2; i >= 0; i--) { c[i] = z[i] - mu[i] * c[i + 1]; b[i] = (y[i + 1] - y[i]) / h[i] - h[i] * (c[i + 1] + 2 * c[i]) / 3; d[i] = (c[i + 1] - c[i]) / (3 * h[i]); }
    return function (v) { var k = Math.min(n - 2, Math.max(0, lowerBound(x, v) - 1)), t = v - x[k]; return y[k] + t * (b[k] + t * (c[k] + t * d[k])); };
  }
  // measured duty: active-state fraction of a tooth period (state before the reference edge)
  function toothDuty(dig, wh) {
    var ref = wh.edges, opp = wh.polarity === 'falling' ? dig.rise : dig.fall, v = [];
    for (var i = 0; i < opp.length; i++) { var k = lowerBound(ref, opp[i]); if (k > 0 && k < ref.length) v.push((ref[k] - opp[i]) / (ref[k] - ref[k - 1])); }
    return median(v);
  }
  function fillTeeth(dig, wh, ang) {
    var e = wh.edges, S = spline(ang, e), duty = toothDuty(dig, wh), syn = [], P = wh.pitch;
    wh.gaps.forEach(function (g) { var a0 = ang[g]; for (var k = 1; k <= wh.missing; k++) { var fe = S(a0 + P * k), pp = fe - S(a0 + P * (k - 1)); syn.push({ act: fe - duty * pp, edge: fe, ang: a0 + P * k }); } });
    var n = e.length + syn.length, fe2 = new Float64Array(n), fa = new Float64Array(n), isSyn = new Uint8Array(n), i = 0, j = 0, o = 0;
    while (o < n) { if (j >= syn.length || (i < e.length && ang[i] < syn[j].ang)) { fe2[o] = e[i]; fa[o] = ang[i]; i++; } else { fe2[o] = syn[j].edge; fa[o] = syn[j].ang; isSyn[o] = 1; j++; } o++; }
    return { edges: fe2, ang: fa, syn: syn, isSyn: isSyn, duty: duty };
  }
  /* Analog VR gap-tooth synthesis (display only — never feeds the timing analysis).
     Each missing-tooth interval of the gap-filled edge model (real edge -> synthetic edges -> real edge) is drawn from the REAL analog
     waveform of the neighbouring teeth: every real tooth interval (tooth edge -> next tooth edge, i.e. zero crossing -> zero crossing)
     is phase-resampled to `points` samples (box-averaged against noise), `neighbours` teeth before and after the gap are averaged, and
     the two templates are cross-faded across the gap. A linear end correction pins the synthetic trace to the measured voltage at the
     real edges on both sides, so DC baseline, peak-to-peak amplitude, lobe polarity and zero-crossing phase are continuous with the real
     VR teeth. Returns [{ ang: Float64Array (continuous crank deg, fill.ang coordinates), v: Float64Array (volts), gapAng, pre, post }]. */
  function analogGapTeeth(data, fill, opt) {
    opt = opt || {}; var M = Math.max(8, opt.points || 32), NB = Math.max(1, opt.neighbours || 2), fe = fill.edges, fa = fill.ang, iz = fill.isSyn, n = data.length, out = [];
    var P = opt.pitch || median(Array.prototype.slice.call(fa, 1, Math.min(fa.length, 200)).map(function (v, i) { return v - fa[i]; }));
    var aLo = opt.angMin === undefined ? -Infinity : opt.angMin, aHi = opt.angMax === undefined ? Infinity : opt.angMax;
    function val(x, hw) { // box average over [x-hw, x+hw]; linear interpolation when the window is under one sample
      if (hw < 1) { var i0 = Math.max(0, Math.min(n - 2, Math.floor(x))), f = Math.max(0, Math.min(1, x - i0)); return data[i0] + f * (data[i0 + 1] - data[i0]); }
      var a = Math.max(0, Math.round(x - hw)), b = Math.min(n - 1, Math.round(x + hw)), s = 0; for (var k = a; k <= b; k++) s += data[k]; return s / (b - a + 1);
    }
    function tmpl(j) { // real tooth interval fe[j] -> fe[j+1] resampled to M+1 phase points
      if (j < 0 || j + 1 >= fe.length || iz[j] || iz[j + 1]) return null; var d = fa[j + 1] - fa[j]; if (!(Math.abs(d - P) < 0.25 * P)) return null;
      var a = fe[j], L = fe[j + 1] - a; if (!(L > 1) || a < 0 || a + L > n - 1) return null;
      var hw = Math.floor(L / (2 * M)), t = new Float64Array(M + 1); for (var q = 0; q <= M; q++) t[q] = val(a + q / M * L, hw); return t;
    }
    function avg(list) { if (!list.length) return null; var t = new Float64Array(M + 1); list.forEach(function (x) { for (var q = 0; q <= M; q++) t[q] += x[q] / list.length; }); return t; }
    function pp(t) { var lo = Infinity, hi = -Infinity; for (var q = 0; q < t.length; q++) { if (t[q] < lo) lo = t[q]; if (t[q] > hi) hi = t[q]; } return { min: lo, max: hi, pp: hi - lo, mean: (lo + hi) / 2 }; }
    for (var i = 0; i < fe.length; i++) {
      if (!iz[i] || (i > 0 && iz[i - 1])) continue;
      var s0 = i, e0 = i; while (e0 + 1 < fe.length && iz[e0 + 1]) e0++;
      var L = s0 - 1, R = e0 + 1; i = e0; if (L < 0 || R >= fe.length) continue;
      if (fa[R] < aLo || fa[L] > aHi) continue;
      // candidate real teeth on each side; the tooth right next to the gap can end on a non-crossing (VR edge capped inside the gap
      // lobe), so only teeth that start AND end on the common tooth-edge level (the zero crossing) are used as templates
      var cPre = [], cPost = [], k; for (k = 0; k < NB + 3; k++) { cPre.push(tmpl(L - 1 - k)); cPost.push(tmpl(R + k)); }
      var all = cPre.concat(cPost).filter(Boolean); if (!all.length) continue;
      var ref = median(all.map(function (t) { return t[0]; })), amp = median(all.map(function (t) { return pp(t).pp; })), tol = 0.15 * amp;
      var okT = function (t) { return t && Math.abs(t[0] - ref) < tol && Math.abs(t[M] - ref) < tol; };
      var pre = cPre.filter(okT).slice(0, NB), post = cPost.filter(okT).slice(0, NB), tp = avg(pre), tq = avg(post); if (!tp && !tq) continue; tp = tp || tq; tq = tq || tp;
      var cnt = R - L, N = cnt * M + 1, ang = new Float64Array(N), v = new Float64Array(N), hwE = Math.floor((fe[L + 1] - fe[L]) / (2 * M));
      for (var m = 0; m < cnt; m++) for (var q = (m ? 1 : 0); q <= M; q++) { var o = m * M + q, u = q / M, w = (m + u) / cnt; ang[o] = fa[L + m] + u * (fa[L + m + 1] - fa[L + m]); v[o] = (1 - w) * tp[q] + w * tq[q]; }
      // pin to the measured voltage at a real edge only where that edge is a true crossing (keeps baseline / phase honest)
      var vL = val(fe[L], hwE), vR = val(fe[R], hwE), pinL = Math.abs(vL - ref) < tol, pinR = Math.abs(vR - ref) < tol, d0 = pinL ? vL - v[0] : 0, d1 = pinR ? vR - v[N - 1] : 0;
      for (var o2 = 0; o2 < N; o2++) { var w2 = o2 / (N - 1); v[o2] += (1 - w2) * d0 + w2 * d1; }
      out.push({ ang: ang, v: v, gapAng: fa[L], pre: pp(tp), post: pp(tq), edgeLevel: ref, pinned: [pinL, pinR], points: M });
    }
    return out;
  }
  function toothRpm(edges, dt, pitch) { var n = edges.length, r = new Float64Array(n); r[0] = NaN; for (var i = 1; i < n; i++) r[i] = pitch / 360 / ((edges[i] - edges[i - 1]) * dt) * 60; return r; }
  function orderSpectrum(rpm, step, orders) { // amplitude at engine orders (per crank rev) of a uniformly sampled rpm trace
    var n = rpm.length, m = mean(rpm), out = [];
    orders.forEach(function (o) { var re = 0, im = 0; for (var i = 0; i < n; i++) { var w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)), v = (rpm[i] - m) * w, ph = 2 * Math.PI * o * i * step / 360; re += v * Math.cos(ph); im -= v * Math.sin(ph); } out.push({ order: o, amp: Math.sqrt(re * re + im * im) }); });
    return out;
  }
  function clusters(vals, gap) { // circular clustering of angles (0..720)
    if (!vals.length) return []; var s = vals.map(function (v, i) { return { v: v, i: i }; }).sort(function (a, b) { return a.v - b.v; }), groups = [[s[0]]];
    for (var k = 1; k < s.length; k++) { if (s[k].v - s[k - 1].v > gap) groups.push([]); groups[groups.length - 1].push(s[k]); }
    if (groups.length > 1 && s[0].v + 720 - s[s.length - 1].v <= gap) { var last = groups.pop(); last.forEach(function (x) { x.v -= 720; }); groups[0] = last.concat(groups[0]); }
    return groups;
  }

  /* v2.4 change 27: steady-window selection. Returns {t0, t1, source:'default'|'manual'|'auto'|'none', note, stallT, valid}. */
  function steadyWindow(tF, rpmF, ang, t0, tEnd, manualStart, manualEnd, lastEdgeT) {
    var n = tF.length, RUN = 300;
    function stats(a, b) { var r = [], k0 = lowerBound(tF, a), k1 = lowerBound(tF, b); for (var k = Math.max(1, k0); k < Math.min(n, k1); k++) r.push(rpmF[k]);
      var a0 = interp(a, tF, ang), a1 = interp(b, tF, ang); if (!isFinite(a0)) a0 = k0 < n ? ang[k0] : NaN; if (!isFinite(a1)) a1 = k1 > 0 ? ang[Math.min(n - 1, k1 - 1)] : NaN;
      return { med: median(r), cycles: isFinite(a1 - a0) ? (a1 - a0) / 720 : 0, n: r.length }; }
    if (isFinite(manualStart)) { var me = isFinite(manualEnd) && manualEnd > manualStart ? manualEnd : tEnd, ms = stats(manualStart, me); return { t0: manualStart, t1: me, source: 'manual', valid: ms.cycles >= 2 && ms.med > 50, med: ms.med, cycles: ms.cycles, note: '' }; }
    var d0 = tEnd - Math.min(2.0, 0.4 * (tEnd - t0)), st = stats(d0, tEnd);
    // smoothed per-tooth speed (5-tooth median) to find running stretches
    var sm = new Float64Array(n); for (var i = 0; i < n; i++) { var w = []; for (var k = Math.max(1, i - 2); k <= Math.min(n - 1, i + 2); k++) if (isFinite(rpmF[k])) w.push(rpmF[k]); sm[i] = median(w); }
    var ranAnywhere = false; for (i = 0; i < n; i++) if (sm[i] > RUN) { ranAnywhere = true; break; }
    var lastE = isFinite(lastEdgeT) ? lastEdgeT : (n ? tF[n - 1] : t0), stopped = tEnd - lastE > Math.max(0.3, 0.5 * (tEnd - d0));
    var dead = st.cycles < 2 || stopped || !(st.med > 50) || (ranAnywhere && st.med < RUN);
    if (!dead) return { t0: d0, t1: tEnd, source: 'default', valid: true, med: st.med, cycles: st.cycles, note: '' };
    // longest stable stretch: speed above the run threshold (or just turning, for a cranking-only capture), no tooth gaps > 0.25 s,
    // and within 0.7x-1.3x of the stretch median (throttle snaps are not "steady")
    var thr = ranAnywhere ? RUN : 50, segs = [], s0 = -1;
    for (i = 1; i < n; i++) { var ok = sm[i] >= thr && tF[i] - tF[i - 1] < 0.25; if (ok && s0 < 0) s0 = i; if ((!ok || i === n - 1) && s0 >= 0) { segs.push([s0, ok ? i : i - 1]); s0 = -1; } }
    var best = null;
    segs.forEach(function (sg) {
      var md = median(Array.prototype.slice.call(sm, sg[0], sg[1] + 1)), a = -1;
      for (var j = sg[0]; j <= sg[1] + 1; j++) { var good = j <= sg[1] && sm[j] >= 0.7 * md && sm[j] <= 1.3 * md; if (good && a < 0) a = j; if (!good && a >= 0) { var dur = tF[j - 1] - tF[a], cyc = (ang[j - 1] - ang[a]) / 720; if (cyc >= 2 && (!best || dur > best.dur)) best = { a: a, b: j - 1, dur: dur, med: md, cyc: cyc }; a = -1; } }
    });
    var lastRun = -1; for (i = n - 1; i >= 1; i--) if (sm[i] >= thr) { lastRun = i; break; }
    if (stopped && !(st.med > 50)) lastRun = lastRun; // engine coasted down: report the last running tooth
    var stallT = stopped || (ranAnywhere && st.med < RUN) ? (lastRun >= 0 ? tF[lastRun] : NaN) : NaN;
    if (!best) return { t0: tEnd, t1: tEnd, source: 'none', valid: false, none: true, stallT: stallT, med: NaN, cycles: 0, note: 'No steady running found' + (isFinite(stallT) ? ' (engine stopped at ' + stallT.toFixed(1) + ' s)' : '') + '. Set the start time of a steady stretch, or drag across the crank speed chart.' };
    var a0 = tF[best.a], a1 = tF[best.b];
    return { t0: a0, t1: a1, source: 'auto', valid: true, stallT: stallT, med: best.med, cycles: best.cyc,
      note: (isFinite(stallT) ? 'Engine stalled at ' + stallT.toFixed(1) + ' s' : 'The last ' + (tEnd - d0).toFixed(1) + ' s had no steady running') + ' \u2014 using ' + a0.toFixed(1) + ' to ' + a1.toFixed(1) + ' s instead.' };
  }

  /* ---------- full analysis ---------- */
  function analyze(cap, roles, opt) {
    opt = opt || {}; var dt = cap.dt, t0 = cap.tStart, ch = cap.channels, out = { roles: roles, dt: dt, t0: t0, notices: [] };
    out.digs = ch.map(function (c, i) {
      var lv = levels(c.data); if (lv.flat || roles[i] === 'Unused') return { lv: lv, dig: null, feat: { flat: lv.flat, edges: 0 } };
      var minw = Math.max(1, Math.round((roles[i] === 'CKP' ? 30e-6 : 200e-6) / dt)), dig = digitize(c.data, { lo: lv.lo, hi: lv.hi, minw: minw });
      return { lv: lv, dig: dig, feat: features(dig, c.data.length, dt, lv), minw: minw };
    });
    var ci = roles.indexOf('CKP'); if (ci < 0) { out.error = 'Assign a CKP channel.'; return out; }
    var cd = out.digs[ci].dig, wh = detectWheel(cd, opt.polarity); if (!wh) { out.error = 'No missing-tooth gap found on the CKP channel (need a 60-2 / 36-1 / 36-2 style wheel).'; return out; }
    var ang = crankAngles(wh), fill = fillTeeth(cd, wh, ang), tEnd = t0 + ch[ci].data.length * dt;
    out.wheel = wh; out.ang = ang; out.fill = fill;
    var phase = 0, fsI = roles.indexOf('Firing Sync'), fs = fsI >= 0 ? out.digs[fsI] : null, invert = false;
    if (fs && fs.dig) { invert = fs.lv.highFrac > 0.5; }
    function A(s) { return interp(s, fill.edges, fill.ang); }           // sample index -> continuous crank deg
    function T(s) { return t0 + s * dt; }
    // firing pulses
    var pulses = [];
    if (fs && fs.dig) {
      var st = invert ? fs.dig.fall : fs.dig.rise, en = invert ? fs.dig.rise : fs.dig.fall;
      for (var i = 0; i < st.length; i++) { var k = lowerBound(en, st[i] + 1); if (k >= en.length) break; if (i + 1 < st.length && en[k] > st[i + 1]) continue; pulses.push({ s0: st[i], s1: en[k], a0: A(st[i]), a1: A(en[k]) }); }
      pulses = pulses.filter(function (p) { return isFinite(p.a0) && isFinite(p.a1); });
    }
    // 720 phase: firing-sync spark placed in the 2nd crank rev (360-720), else first gap = 0 deg
    if (opt.phase === 0 || opt.phase === 360) phase = opt.phase;
    else if (pulses.length) { var sp = median(pulses.map(function (p) { return mod(p.a1, 720); })); phase = sp < 360 ? 360 : 0; out.phaseRule = 'firing sync spark in 2nd rev'; }
    else out.phaseRule = 'first gap = 0° (no firing sync; ±360° ambiguous)';
    out.phase = phase;
    var C = function (a) { return mod(a + phase, 720); };
    out.C = C; out.A = A; out.T = T;
    // tooth RPM (filled and naive-raw)
    var rpmF = toothRpm(fill.edges, dt, wh.pitch), rpmRaw = toothRpm(wh.edges, dt, wh.pitch); out.rpmF = rpmF; out.rpmRaw = rpmRaw;
    var tF = new Float64Array(fill.edges.length); for (i = 0; i < tF.length; i++) tF[i] = T(fill.edges[i]); out.tF = tF;
    // v2.4 (change 27): steady window. Default = last 2 s, but if that lands on a dead / stalled engine, use the longest
    // stable running stretch instead (manual start always wins). sw.none = no steady running anywhere.
    var sw = steadyWindow(tF, rpmF, fill.ang, t0, tEnd, opt.idleStart, opt.idleEnd, T(wh.edges[wh.edges.length - 1])), idleT0 = sw.t0, idleT1 = sw.t1;
    out.steady = sw; out.idleT0 = idleT0; out.idleT1 = idleT1; out.tEnd = tEnd;
    function inW(t) { return t > idleT0 && t <= idleT1; }
    var revs = (ang[ang.length - 1] - ang[0]) / 360;
    var revRpm = []; for (i = 1; i < wh.gaps.length; i++) revRpm.push(60 / ((wh.edges[wh.gaps[i]] - wh.edges[wh.gaps[i - 1]]) * dt));
    var idleRpm = [], pos = []; for (i = 1; i < rpmF.length; i++) { if (tF[i] > 0 || true) pos.push(rpmF[i]); if (inW((tF[i] + tF[i - 1]) / 2)) idleRpm.push(rpmF[i]); }
    var maxI = 1; for (i = 1; i < rpmF.length; i++) if (rpmF[i] > rpmF[maxI]) maxI = i;
    out.speed = { revs: revs, gaps: wh.gaps.length, toothMin: Math.min.apply(null, pos), toothMax: rpmF[maxI], toothMaxT: tF[maxI], firstRevRpm: revRpm[0], revRpm: revRpm, idleMedian: median(idleRpm), idleP1: 0, idleN: idleRpm.length };
    // profile over 720 in idle window (filled), centres at pitch/2
    var P = wh.pitch, nb = Math.round(720 / P), sum = new Float64Array(nb), cnt = new Float64Array(nb), sumR = new Float64Array(nb), cntR = new Float64Array(nb), uni = [], acc = new Float64Array(nb), cntA = new Float64Array(nb);
    for (i = 1; i < rpmF.length; i++) {
      var tm = (tF[i] + tF[i - 1]) / 2; if (!inW(tm)) continue;
      var b = Math.floor(C((fill.ang[i] + fill.ang[i - 1]) / 2) / P) % nb; sum[b] += rpmF[i]; cnt[b]++; uni.push(rpmF[i]);
      if (i + 1 < rpmF.length) { var a = (rpmF[i + 1] - rpmF[i]) / ((tF[i + 1] - tF[i - 1]) / 2); var b2 = Math.floor(C(fill.ang[i]) / P) % nb; acc[b2] += a; cntA[b2]++; }
    }
    var ra = wh.edges; for (i = 1; i < ra.length; i++) { var tr = T((ra[i] + ra[i - 1]) / 2); if (!inW(tr)) continue; var br = Math.floor(C((ang[i] + ang[i - 1]) / 2 - (ang[i] - ang[i - 1] - P) / 2 * 0) / P); br = Math.floor(C(ang[i] - P / 2) / P) % nb; sumR[br] += rpmRaw[i]; cntR[br]++; }
    var prof = new Float64Array(nb), profRaw = new Float64Array(nb), accP = new Float64Array(nb);
    for (b = 0; b < nb; b++) { prof[b] = cnt[b] ? sum[b] / cnt[b] : NaN; profRaw[b] = cntR[b] ? sumR[b] / cntR[b] : NaN; accP[b] = cntA[b] ? acc[b] / cntA[b] : NaN; }
    out.prof = prof; out.profRaw = profRaw; out.accProf = accP; out.profStep = P;
    var orders = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6], spec = uni.length > 64 ? orderSpectrum(uni, P, orders) : [];
    var best = spec.filter(function (s) { return s.order >= 1; }).sort(function (a, b) { return b.amp - a.amp; })[0];
    var cyl = best ? Math.round(best.order * 2) : NaN; if (isFinite(opt.cylinders) && opt.cylinders > 0) cyl = opt.cylinders;
    out.spectrum = spec; out.cyl = cyl;
    var dips = [];
    if (cyl > 0) {
      // common-phase fit: compression dips are evenly spaced (720/cyl); pick the phase that minimises the summed average speed
      var S = 720 / cyl, sm = new Float64Array(nb), bestPh = 0, bestSc = Infinity;
      for (b = 0; b < nb; b++) sm[b] = prof[b];
      for (var ph = P / 2; ph < S; ph += P) { var sc = 0; for (var q = 0; q < cyl; q++) sc += sm[Math.floor(mod(ph + q * S, 720) / P) % nb]; if (sc < bestSc) { bestSc = sc; bestPh = ph; } }
      for (q = 0; q < cyl; q++) dips.push(mod(bestPh + q * S, 720));
      dips.sort(function (x, y) { return x - y; });
    }
    out.dips = dips;
    // cycles (complete 720 windows aligned to phase)
    var a0c = Math.ceil((ang[0] + phase) / 720) * 720 - phase, cycles = []; for (var ca = a0c; ca + 720 <= ang[ang.length - 1]; ca += 720) cycles.push({ a0: ca, a1: ca + 720, s0: interp(ca, fill.ang, fill.edges), s1: interp(ca + 720, fill.ang, fill.edges) });
    cycles.forEach(function (c) { c.t0 = T(c.s0); c.t1 = T(c.s1); c.rpm = 120 / (c.t1 - c.t0); });
    out.cycles = cycles;
    // power balance: speed gain after each dip per cycle in idle window
    var bal = [];
    if (dips.length) cycles.forEach(function (c, ci2) {
      if (c.t0 < idleT0 || c.t1 > idleT1 + 1e-9) return; var row = { cycle: ci2, gains: [] };
      dips.forEach(function (dp) {
        var S2 = 720 / cyl, mn = Infinity, mx = -Infinity;
        for (var j = lowerBound(fill.ang, c.a0 - phase * 0 + dp - S2 / 4 + 0) ; j < fill.ang.length && fill.ang[j] <= c.a0 + dp + S2; j++) { var aa = fill.ang[j] - c.a0; if (aa >= dp - S2 / 4 && aa <= dp + S2 / 4) mn = Math.min(mn, rpmF[j]); if (aa > dp && aa <= dp + S2) mx = Math.max(mx, rpmF[j]); }
        row.gains.push(isFinite(mn) && isFinite(mx) ? mx - mn : NaN);
      });
      bal.push(row);
    });
    var gm = median([].concat.apply([], bal.map(function (r) { return r.gains; })));
    out.balance = { rows: bal, median: gm, perCyl: dips.map(function (dp, k) { return median(bal.map(function (r) { return r.gains[k]; })); }) };
    out.balance.flags = bal.reduce(function (n, r) { return n + r.gains.filter(function (g) { return g < 0.4 * gm; }).length; }, 0);
    // cam edges
    out.cams = [];
    roles.forEach(function (role, i) {
      if (!/CMP/.test(role) || !out.digs[i].dig) return;
      var edges = [];
      [['rise', out.digs[i].dig.rise], ['fall', out.digs[i].dig.fall]].forEach(function (pr) { for (var k = 0; k < pr[1].length; k++) { var aa = A(pr[1][k]); if (isFinite(aa)) edges.push({ type: pr[0], s: pr[1][k], t: T(pr[1][k]), a: aa, c: C(aa) }); } });
      var groups = [];
      ['fall', 'rise'].forEach(function (ty) {
        var ev = edges.filter(function (e) { return e.type === ty; });
        clusters(ev.map(function (e) { return e.c; }), 20).forEach(function (g) {
          var degs = g.map(function (x) { return x.v; }), items = g.map(function (x) { return ev[x.i]; }), tt = items.map(function (e) { return e.t; });
          var early = degs.filter(function (v, k) { return tt[k] < t0 + 0.2 * (tEnd - t0); }), late = degs.filter(function (v, k) { return inW(tt[k]); });
          var md = median(degs);
          groups.push({ type: ty, n: g.length, med: mod(md, 720), min: Math.min.apply(null, degs), max: Math.max.apply(null, degs), spread: Math.max.apply(null, degs) - Math.min.apply(null, degs), stab: (Math.max.apply(null, degs) - Math.min.apply(null, degs)) / 2, early: median(early), late: median(late), drift: median(late) - median(early), slope: linslope(tt, degs), items: items, degs: degs });
        });
      });
      groups.sort(function (a, b) { return a.type === b.type ? a.med - b.med : (a.type === 'fall' ? -1 : 1); });
      out.cams.push({ ch: i, role: role, name: ch[i].name, edges: edges, groups: groups, perRev: groups.filter(function (g) { return g.type === 'fall'; }).length });
    });
    // B vs C offset per edge type (pair edges by nearest time)
    if (out.cams.length >= 2) {
      var X = out.cams[0], Y = out.cams[1]; out.camOffset = {};
      ['fall', 'rise'].forEach(function (ty) {
        var a1 = X.edges.filter(function (e) { return e.type === ty; }), b1 = Y.edges.filter(function (e) { return e.type === ty; }), dd = [], bs = b1.map(function (e) { return e.s; });
        a1.forEach(function (e) { var k = lowerBound(bs, e.s); var cands = [k - 1, k].filter(function (j) { return j >= 0 && j < b1.length; }); if (!cands.length) return; var j = cands.sort(function (p, q2) { return Math.abs(bs[p] - e.s) - Math.abs(bs[q2] - e.s); })[0]; if (Math.abs(b1[j].a - e.a) < 30) dd.push(e.a - b1[j].a); });
        dd.sort(function (p, q2) { return p - q2; });
        out.camOffset[ty] = { median: median(dd), p5: dd[Math.floor(dd.length * 0.05)], p95: dd[Math.floor(dd.length * 0.95)], n: dd.length };
      });
    }
    // firing table
    out.firing = pulses.map(function (p) { var tm = T(p.s1), j = lowerBound(tF, tm); return { t0: T(p.s0), t: tm, dwellDeg0: C(p.a0), spark: C(p.a1), dwellMs: (p.s1 - p.s0) * dt * 1000, dwellDeg: p.a1 - p.a0, rpm: j > 0 && j < rpmF.length ? rpmF[j] : NaN }; });
    var idleF = out.firing.filter(function (f) { return inW(f.t); });
    out.firingSummary = out.firing.length ? { n: out.firing.length, sparkIdle: median(idleF.map(function (f) { return f.spark; })), dwellFirst: out.firing[0].dwellMs, dwellLast: out.firing[out.firing.length - 1].dwellMs, dwellIdle: median(idleF.map(function (f) { return f.dwellMs; })), spacing: median(pulses.slice(1).map(function (p, k) { return p.a0 - pulses[k].a0; })), inverted: invert } : null;
    if (out.firingSummary && dips.length) { var spk = out.firingSummary.sparkIdle, nxt = dips.map(function (d) { return mod(d - spk, 720); }).sort(function (a, b) { return a - b; })[0]; out.firingSummary.nextDip = mod(spk + nxt, 720); out.firingSummary.toNextDip = nxt; }
    return out;
  }
  function toothLabel(deg, pitch) { var t = Math.floor(deg / pitch + 1e-9) + 1; return 'T' + t + ' + ' + (deg - (t - 1) * pitch).toFixed(1) + '°'; }
  function toothTableCsv(res) {
    var f = res.fill, P = res.wheel.pitch, N = res.wheel.teeth, rpm = res.rpmF, lines = ['edge_index,time_s,crank_deg_continuous,cycle_deg_0_720,tooth_in_cycle_1_' + (2 * N) + ',tooth_in_rev_1_' + N + ',synthetic,rpm_per_tooth'];
    for (var i = 0; i < f.edges.length; i++) { var a = f.ang[i] + res.phase, cd = mod(a, 720); lines.push(i + ',' + (res.t0 + f.edges[i] * res.dt).toFixed(6) + ',' + a.toFixed(1) + ',' + cd.toFixed(1) + ',' + (Math.round(cd / P) % (2 * N) + 1) + ',' + (Math.round(mod(a, 360) / P) % N + 1) + ',' + f.isSyn[i] + ',' + (isFinite(rpm[i]) ? rpm[i].toFixed(1) : 'nan')); }
    return lines.join('\n') + '\n';
  }
  root.CKP = { levels: levels, digitize: digitize, features: features, guessRoles: guessRoles, detectWheel: detectWheel, crankAngles: crankAngles, spline: spline, fillTeeth: fillTeeth, analogGapTeeth: analogGapTeeth, analyze: analyze, toothLabel: toothLabel, toothTableCsv: toothTableCsv, steadyWindow: steadyWindow, interp: interp, lowerBound: lowerBound, median: median, mod: mod, ROLES: ['CKP', 'Intake CMP', 'Exhaust CMP', 'Firing Sync', 'CMP 3', 'CMP 4', 'Unused'] };
})(typeof window !== 'undefined' ? window : globalThis);
