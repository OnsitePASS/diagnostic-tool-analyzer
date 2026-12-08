/* ===== DTA 2.5 · Ignition Analysis engine (pure, no DOM; runs in the page, a Worker or Node) =====
   Ports /workspace/ignition-research/prototype_ramps.py and adds the Robby-approved v1 spec:
   setup/roles, battery-voltage source chain, ramp→firing pairing, per-event records, oscillation fits,
   resistance split, noise cleanup with state-dependent gain, coil grouping + cylinder labels (probe / sync / firing order),
   distributor mode, flags vs sibling coils, per-coil health and a setup check.
   Depends on DSP (dsp.js). Exposes IGN. */
(function (root, factory) {
  var D = (typeof module === 'object' && module.exports) ? require('./dsp.js') : root.DSP;
  var api = factory(D);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.IGN = api;
})(typeof self !== 'undefined' ? self : this, function (D) {
  'use strict';
  var VERSION = '2.5.0-pre';
  var ROLES = ['Primary current', 'Primary voltage', 'Secondary voltage', 'Coil trigger', 'Battery/feed V', 'CKP/CMP', 'Firing Sync', 'Ignition sync', 'Not used'];
  var IGN_TYPES = { cop: 'Coil-on-plug (driver in the PCM)', copd: 'Coil-on-plug with built-in driver', waste: 'Waste spark (one coil fires two plugs)', dist: 'Distributor (one coil)' };
  var CLAMPS = { feed1: 'One coil feed wire', gnd1: 'One coil ground / driver wire', shared: 'Shared feed (all coils)', other: 'Other' };
  var V_ASSUMED = 13.5;
  function fin(x) { return typeof x === 'number' && isFinite(x); }
  function med(a) { a = a.filter(fin); return a.length ? D.median(a) : NaN; }
  function mean(a) { a = a.filter(fin); return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : NaN; }
  function sd(a) { a = a.filter(fin); if (a.length < 2) return NaN; var m = mean(a); return Math.sqrt(a.reduce(function (s, v) { return s + (v - m) * (v - m); }, 0) / (a.length - 1)); }
  function firstIdx(arr, cond, a, b) { for (var k = a; k <= b && k < arr.length; k++) if (cond(arr[k])) return k; return -1; }
  function slice64(x, a, b) { a = Math.max(0, a); b = Math.min(x.length, b); var o = new Float64Array(Math.max(0, b - a)); for (var i = a; i < b; i++) o[i - a] = x[i]; return o; }
  function localMedian(x, a, b, n) { // median filter of x over [a,b) only (window n), returns Float64Array indexed from a
    a = Math.max(0, a); b = Math.min(x.length, b); var h = n >> 1, out = new Float64Array(Math.max(0, b - a)), buf = new Float64Array(n);
    for (var i = a; i < b; i++) { var lo = Math.max(0, i - h), hi = Math.min(x.length - 1, i - h + n - 1), m = 0; for (var k = lo; k <= hi; k++) buf[m++] = x[k]; var s = buf.subarray(0, m).slice().sort(); out[i - a] = s[m >> 1]; }
    return out;
  }
  function defaultSetup() {
    return { vehicle: { label: '', vin: '' }, cylinders: null, firingOrder: null, battery: { known: false, value: null }, clamp: 'shared', roles: {}, roleCoil: {},
      ignType: null, probeCyl: {}, syncCyl: 1, distProbe: 'coil', driverDrop: 0, voltRef: 'secondary', secScale: 'auto', groupNames: {}, groupOverride: {},
      clean: { enabled: true, flatten: 'off' }, confirmedProbe: false };
  }

  /* ---------- channel features & role suggestion ---------- */
  function chanFeatures(cap) {
    var fs = 1 / cap.dt;
    return cap.channels.map(function (c) {
      var x = c.data, n = x.length, mn = Infinity, mx = -Infinity, i;
      for (i = 0; i < n; i += 7) { if (x[i] < mn) mn = x[i]; if (x[i] > mx) mx = x[i]; }
      for (i = 0; i < n; i++) { if (x[i] < mn) mn = x[i]; if (x[i] > mx) mx = x[i]; }
      var sub = new Float64Array(Math.min(n, 200000)), st = n / sub.length; for (i = 0; i < sub.length; i++) sub[i] = x[Math.floor(i * st)];
      var p5 = D.percentile(sub, 5), p50 = D.percentile(sub, 50), p95 = D.percentile(sub, 95), noise = D.madNoise(sub);
      // two-level (digital) test: most samples near two levels
      var lo = p5, hi = p95, span = hi - lo, near = 0; for (i = 0; i < sub.length; i++) { var v = sub[i]; if (Math.abs(v - lo) < 0.15 * span || Math.abs(v - hi) < 0.15 * span) near++; }
      var digital = span > 1 && near / sub.length > 0.9;
      var edges = 0; if (digital) { var th = (lo + hi) / 2, s0 = x[0] > th; for (i = 1; i < n; i++) { var s1 = x[i] > th; if (s1 !== s0) { edges++; s0 = s1; } } }
      var ramps = D.findRamps(x, fs), up = ramps.filter(function (r) { return r.dwell > 1e-3; }).length;
      var neg = null; if (up < 2) { var y = new Float64Array(n); for (i = 0; i < n; i++) y[i] = -x[i]; neg = D.findRamps(y, fs).filter(function (r) { return r.dwell > 1e-3; }).length; }
      return { key: c.key, name: c.name, min: mn, max: mx, range: mx - mn, p5: p5, p50: p50, p95: p95, noise: noise, digital: digital, edgesPerSec: edges / (n / fs), rampCount: up, invRampCount: neg, ramps: ramps, unit: c.unitRaw || c.unit || null };
    });
  }
  function suggestRoles(cap, feats) {
    feats = feats || chanFeatures(cap); var fs = 1 / cap.dt, roles = {}, reasons = {}, dt = cap.dt;
    var cur = feats.slice().sort(function (a, b) { return Math.max(b.rampCount, b.invRampCount || 0) - Math.max(a.rampCount, a.invRampCount || 0); })[0];
    var curRamps = [];
    if (cur && Math.max(cur.rampCount, cur.invRampCount || 0) >= 2 && !cur.digital) {
      roles[cur.key] = 'Primary current'; curRamps = cur.ramps.filter(function (r) { return r.dwell > 1e-3; });
      reasons[cur.key] = (cur.rampCount >= 2 ? cur.rampCount + ' rising ramps that drop sharply — a coil current clamp' : cur.invRampCount + ' downward ramps — a coil current clamp fitted backwards (the app flips it)') + '.';
    }
    var resp = {};
    feats.forEach(function (f) {
      if (roles[f.key]) return; var x = cap.channels.find(function (c) { return c.key === f.key; }).data, sg = f.noise || 1e-9, list = [];
      curRamps.forEach(function (r) { var a = r.iOff - Math.round(20e-6 / dt), b = r.iOff + Math.round(300e-6 / dt), a0 = a - Math.round(300e-6 / dt); if (a0 < 0 || b > x.length) return; var base = med(Array.from(slice64(x, a0, a - Math.round(30e-6 / dt)))), m = 0; for (var k = a; k < b; k++) m = Math.max(m, Math.abs(x[k] - base)); list.push(m / sg); });
      resp[f.key] = { med: med(list), max: list.length ? Math.max.apply(null, list) : 0, frac: list.length ? list.filter(function (v) { return v > 8; }).length / list.length : 0 };
    });
    var others = feats.filter(function (f) { return !roles[f.key]; });
    // digital channels: trigger (high during dwell) vs CKP/CMP vs sync pulses
    others.forEach(function (f) {
      if (!f.digital) return;
      if (f.edgesPerSec > 300) { roles[f.key] = 'CKP/CMP'; reasons[f.key] = 'Square wave with ' + Math.round(f.edgesPerSec) + ' edges per second — a crank or cam sensor.'; return; }
      var x = cap.channels.find(function (c) { return c.key === f.key; }).data, th = (f.p5 + f.p95) / 2, hit = 0;
      curRamps.forEach(function (r) { var m = Math.round((r.iOn + r.iOff) / 2); if (x[m] > th !== (f.p50 > th)) hit++; });
      if (curRamps.length && hit >= 0.8 * curRamps.length) { roles[f.key] = 'Coil trigger'; reasons[f.key] = 'On/off pulses that line up with the coil charging — a coil trigger (control) signal.'; }
      else { roles[f.key] = 'Ignition sync'; reasons[f.key] = 'A few short pulses — looks like a sync pickup.'; }
    });
    var volt = others.filter(function (f) { return !roles[f.key]; });
    var sec = volt.filter(function (f) { return resp[f.key] && resp[f.key].max > 8; }).sort(function (a, b) { return b.range - a.range; })[0];
    if (sec && sec.range > 300) { roles[sec.key] = 'Secondary voltage'; reasons[sec.key] = 'Biggest spikes right after the coil current switches off (' + (sec.max / 1000).toFixed(1) + ' kV peak) — a secondary (spark) pickup.'; }
    volt.forEach(function (f) {
      if (roles[f.key]) return; var r = resp[f.key] || { max: 0 };
      if (f.p50 > 9 && f.p50 < 16 && f.range < 8) { roles[f.key] = 'Battery/feed V'; reasons[f.key] = 'Steady ' + f.p50.toFixed(1) + ' V — battery / coil feed voltage.'; return; }
      if (r.max > 8) { roles[f.key] = 'Primary voltage'; reasons[f.key] = 'Reacts at the coil switch-off but with small swings (' + f.max.toFixed(1) + ' max) — a primary-side voltage probe.'; return; }
      roles[f.key] = 'Not used'; reasons[f.key] = 'No coil activity found on this channel.';
    });
    return { roles: roles, reasons: reasons, features: feats, response: resp };
  }

  /* ---------- status line: what the analysis can do with the assigned roles ---------- */
  function capabilities(setup, cap) {
    var r = setup.roles || {}, has = function (role) { return Object.keys(r).some(function (k) { return r[k] === role; }); }, can = [], cannot = [], fixes = [];
    var keys = cap ? cap.channels.map(function (c) { return c.key; }) : Object.keys(r);
    var counts = {}; keys.forEach(function (k) { if (r[k] && r[k] !== 'Not used') counts[r[k]] = (counts[r[k]] || 0) + 1; });
    if (has('Primary current')) can.push('dwell, peak current, ramp shape, inductance, turn-on/turn-off, coil ringing'); else { cannot.push('coil current measurements (no Primary current channel)'); fixes.push({ label: 'Use suggested setup', action: 'suggest' }); }
    if (has('Secondary voltage') || has('Primary voltage')) can.push('firing kV, spark line, burn time'); else cannot.push('firing kV / burn time (no secondary or primary voltage channel)');
    if (has('Primary voltage') && has('Battery/feed V')) can.push('coil-only resistance and driver drop'); else cannot.push('coil-only resistance and driver drop (needs Primary voltage + Battery/feed V)');
    if (has('Ignition sync') || has('Firing Sync')) can.push('cylinder labels locked to the sync pulse'); else if (setup.probeCyl && Object.keys(setup.probeCyl).length) can.push('cylinder labels from the probed cylinder + firing order'); else cannot.push('cylinder numbers (tell the app which cylinder the probe is on, or add a sync channel)');
    Object.keys(counts).forEach(function (role) { if (counts[role] > 1 && /Primary current|Secondary voltage|Primary voltage/.test(role)) { var coils = keys.filter(function (k) { return r[k] === role; }).map(function (k) { return (setup.roleCoil || {})[k] || ''; }); var dup = coils.some(function (c, i) { return coils.indexOf(c) !== i; }); if (dup) fixes.push({ label: 'Two channels are "' + role + '" on the same coil — pick which coil each one is on', action: 'coil:' + role }); } });
    if (!setup.cylinders) fixes.push({ label: 'Enter the cylinder count', action: 'focus:cyl' });
    return { can: can, cannot: cannot, fixes: fixes, text: (can.length ? 'Can do: ' + can.join('; ') + '.' : '') + (cannot.length ? ' Can\u2019t yet: ' + cannot.join('; ') + '.' : '') };
  }

  /* ---------- channel quality ---------- */
  function edgeBandwidth(x, fs, a, b) {   // 0.35 / fastest 10-90 % rise among the largest steps (voltage channels)
    var n = x.length, dt = 1 / fs, best = Infinity; a = a || 0; b = b || n;
    var sm = D.movingAverage(x, 3), mn = Infinity, mx = -Infinity, i; for (i = a; i < b; i++) { if (sm[i] < mn) mn = sm[i]; if (sm[i] > mx) mx = sm[i]; }
    var big = 0.3 * (mx - mn), used = 0;
    for (i = a + 1; i < b - 1 && used < 400; i++) {
      var d = sm[i + 1] - sm[i - 1]; if (Math.abs(d) < 0.02 * (mx - mn)) continue;
      // grow to a monotone edge
      var s = Math.sign(d), lo = i, hi = i; while (lo > a && Math.sign(sm[lo] - sm[lo - 1]) === s) lo--; while (hi < b - 1 && Math.sign(sm[hi + 1] - sm[hi]) === s) hi++;
      var amp = Math.abs(sm[hi] - sm[lo]); if (amp >= big) { var l10 = sm[lo] + 0.1 * (sm[hi] - sm[lo]), l90 = sm[lo] + 0.9 * (sm[hi] - sm[lo]), k10 = -1, k90 = -1; for (var k = lo; k <= hi; k++) { if (k10 < 0 && s * (sm[k] - l10) >= 0) k10 = k; if (k90 < 0 && s * (sm[k] - l90) >= 0) { k90 = k; break; } } if (k10 >= 0 && k90 > k10) { best = Math.min(best, (k90 - k10) * dt); used++; } }
      i = hi;
    }
    return isFinite(best) ? { bwHz: 0.35 / best, riseS: best } : null;
  }
  function noiseFloorBandwidth(x, fs, a, b) {   // PSD of a quiet stretch: is the floor flat up to Nyquist?
    var seg = slice64(x, a, b); if (seg.length < 4096) return null;
    var sp = D.spectrum(seg, fs, { window: 'hann', average: 'welch', nfft: 1024, scale: 'psd' }), db = sp.db, f = sp.f, band = function (f0, f1) { var v = []; for (var k = 0; k < f.length; k++) if (f[k] >= f0 && f[k] < f1) v.push(db[k]); return med(v); };
    var ref = band(fs * 0.01, fs * 0.03), top = band(fs * 0.3, fs * 0.45);
    if (top > ref - 10) return { bwHz: fs / 2, flat: true, text: 'flat noise floor to the sample-rate limit' };
    var lim = NaN; for (var k = 1; k < f.length; k++) { if (f[k] < fs * 0.01) continue; var w = []; for (var q = Math.max(0, k - 3); q <= Math.min(f.length - 1, k + 3); q++) w.push(db[q]); if (med(w) < ref - 10) { lim = f[k]; break; } }
    return { bwHz: lim, flat: false, text: 'noise floor rolls off near ' + (lim / 1e3).toFixed(0) + ' kHz' };
  }

  /* ---------- per-ramp measurement (prototype port + spec additions) ---------- */
  function slopeBetween(s, base, amp, on, off, t, f0, f1) {
    var a = firstIdx(s, function (v) { return v >= base + f0 * amp; }, on, off), b = firstIdx(s, function (v) { return v >= base + f1 * amp; }, on, off);
    if (a < 0 || b < 0 || b - a < 5) return null; var xs = [], ys = []; for (var k = a; k <= b; k++) { xs.push(t(k) * 1e3); ys.push(s[k]); } return D.linFit(xs, ys).slope;
  }
  function measureRamp(r, cur, s, ctx) {
    var dt = ctx.dt, t = function (k) { return ctx.t0 + k * dt; }, base = ctx.base, sig = ctx.sig, on = r.iOn, pk = r.iPk, off = r.iOff, n = cur.length;
    var a10 = Math.max(on, off - Math.round(10e-6 / dt)), ipk = 0; for (var k = a10; k <= off; k++) ipk += s[k]; ipk /= (off - a10 + 1);
    var amp = ipk - base, ev = { iOn: on, iPk: pk, iOff: off, tOn: t(on), tOff: t(off) };
    ev.dwellMs = (off - on) * dt * 1e3; ev.peakA = ipk; ev.timeToPeakMs = ev.dwellMs;
    var i90 = firstIdx(s, function (v) { return v >= base + 0.9 * amp; }, on, off); ev.timeTo90Ms = i90 < 0 ? null : (i90 - on) * dt * 1e3;
    ev.rampRateAms = amp / Math.max(ev.dwellMs, 1e-9);
    var se = slopeBetween(s, base, amp, on, off, t, 0.15, 0.35), sl = slopeBetween(s, base, amp, on, off, t, 0.80, 0.97);
    ev.earlySlope = se; ev.lateSlope = sl; var ratio = (se && sl && se > 0) ? sl / se : null; ev.lateOverEarly = ratio;
    ev.shape = ratio == null ? 'unknown' : ratio < 0.35 ? 'plateau (current limit?)' : ratio < 0.8 ? 'RL-curved (flattening)' : ratio <= 1.25 ? 'near-linear' : 'concave-up (slope rising)';
    var w = Math.round(300e-6 / dt), xs = [], ys = []; for (k = Math.max(on, off - w); k <= off; k++) { xs.push((k - off) * dt * 1e3); ys.push(s[k]); }
    var topSlope = D.linFit(xs, ys).slope, flat = se && se > 0 && Math.abs(topSlope) < 0.05 * se;
    ev.endType = flat ? 'current limit' : 'time cutoff';
    if (flat) { var ft = off; while (ft > on && Math.abs(s[ft] - ipk) < 0.03 * amp) ft--; ev.limitMs = (off - ft) * dt * 1e3; }
    // saturation onset: sliding 0.3 ms local slope vs the early slope
    var win = Math.round(0.3e-3 / dt), skip = Math.round(0.3e-3 / dt), slopes = [];
    for (var a = on + skip; a + win <= off; a += Math.round(win / 3)) { var xx = [], yy = []; for (k = a; k < a + win; k += 2) { xx.push(k * dt); yy.push(s[k]); } slopes.push({ a: a, b: a + win, m: D.linFit(xx, yy).slope }); }
    var ref = slopes.length ? med(slopes.slice(0, Math.max(1, Math.min(3, slopes.length))).map(function (q) { return q.m; })) : NaN, onset = -1;
    for (k = 0; k < slopes.length - 1; k++) if (slopes[k].m > 1.1 * ref && slopes[k + 1].m > 1.1 * ref) { onset = k; break; }
    if (onset >= 0) { var ia = slopes[onset].a; ev.satOnsetA = s[ia] - base; ev.satRisePct = ratio ? (ratio - 1) * 100 : null; ev.satNote = 'slope rises above +10 % at ' + ev.satOnsetA.toFixed(1) + ' A'; }
    else { ev.satOnsetA = null; ev.satRisePct = ratio ? (ratio - 1) * 100 : null; ev.satNote = ratio != null && ratio < 0.8 ? 'no rise — the ramp flattens (RL curve or current limit)' : 'no slope rise seen'; }
    // inductance: skip 0.3 ms of turn-on ring, end where local slope rises > 10 % (fallback 60 % of peak)
    var fitA = on + skip, fitB = -1, how = '';
    if (onset >= 0) { fitB = slopes[onset].a; how = 'ended where the slope rises > 10 %'; }
    if (fitB < 0 || fitB - fitA < Math.round(0.4e-3 / dt)) { var i60 = firstIdx(s, function (v) { return v >= base + 0.6 * amp; }, on, off); fitB = i60 > fitA ? i60 : Math.round((on + off) / 2); how = 'no slope rise found, so the fit ends at 60 % of peak'; }
    xs = []; ys = []; for (k = fitA; k <= fitB; k++) { xs.push(k * dt); ys.push(cur[k]); }
    var lf = D.linFit(xs, ys); ev.fit = { iA: fitA, iB: fitB, slopeAs: lf.slope, r2: lf.r2, rmse: lf.rmse, how: how, intercept: lf.intercept, tA: t(fitA), tB: t(fitB) };
    // RL fit over 5 %..cutoff (prototype window), t from the 5 % crossing, no offset (prototype convention)
    var a5 = firstIdx(s, function (v) { return v >= base + 0.05 * amp; }, on, off), tt = [], ii = [];
    if (a5 >= 0) for (k = a5; k <= off; k++) { tt.push((k - a5) * dt); ii.push(s[k] - base); }
    ev.rl = tt.length > 8 ? D.rlFit(tt, ii, null, { offset: false }) : { ok: false };
    ev.rl.iA = a5; ev.rl.iB = off;
    // proto-compatible quick L (15–35 % slope)
    ev.LquickProto = se && se > 0 ? (V_ASSUMED / (se * 1e3)) * 1e3 : null;
    // turn-off: peak → 2 % (back to the turn-on level) and 90 → 10 % fall
    var lim = Math.min(n - 1, off + Math.round(500e-6 / dt)), k2 = firstIdx(s, function (v) { return v <= base + 0.02 * amp; }, off, lim), k90 = firstIdx(s, function (v) { return v <= base + 0.9 * amp; }, off, lim), k10 = firstIdx(s, function (v) { return v <= base + 0.1 * amp; }, off, lim);
    ev.turnOffUs = k2 < 0 ? null : (k2 - off) * dt * 1e6; ev.fall9010Us = (k90 < 0 || k10 < 0) ? null : (k10 - k90) * dt * 1e6; ev.iOff10 = k10; ev.iOff2 = k2;
    // initial vertical step at turn-on (current jump before the ramp)
    var st0 = cur[Math.min(n - 1, on + Math.round(20e-6 / dt))] - base; ev.initialStepA = st0;
    // proto ring counter on turn-on (for regression)
    var w0 = on - Math.round(10e-6 / dt), w1 = on + Math.round(400e-6 / dt);
    if (w0 > 0 && w1 < n) { var fast = D.movingAverage(slice64(cur, w0 - 200, w1 + 200), 2), slow = D.movingAverage(slice64(cur, w0 - 200, w1 + 200), Math.round(120e-6 / dt)), hp = []; for (k = 200; k < 200 + (w1 - w0); k++) hp.push(fast[k] - slow[k]); ev.ringOnProto = oscFeatures(hp, dt, 4 * sig); }
    ev.amp = amp; ev.base = base;
    return ev;
  }
  function oscFeatures(hp, dt, thr) {
    var ext = []; for (var i = 1; i < hp.length - 1; i++) { var d1 = Math.sign(hp[i] - hp[i - 1]), d2 = Math.sign(hp[i + 1] - hp[i]); if (d1 !== d2 && Math.abs(hp[i]) > thr) ext.push(i); }
    var clean = []; ext.forEach(function (e) { if (clean.length && Math.sign(hp[e]) === Math.sign(hp[clean[clean.length - 1]])) { if (Math.abs(hp[e]) > Math.abs(hp[clean[clean.length - 1]])) clean[clean.length - 1] = e; } else clean.push(e); });
    var o = { count: clean.length, kHz: null, firstAmp: clean.length ? Math.abs(hp[clean[0]]) : null };
    if (clean.length >= 2) { var sp = []; for (i = 1; i < clean.length; i++) sp.push((clean[i] - clean[i - 1]) * dt); o.kHz = 1 / (2 * D.median(sp)) / 1e3; }
    return o;
  }

  /* ---------- oscillation fits (automatic FFT seeding + damped sine) ---------- */
  var BANDS = { on: { lo: 5e3, hi: 80e3, need: 10e3, label: 'turn-on' }, slow: { lo: 25e3, hi: 80e3, need: 50e3, label: 'turn-off slow' }, fast: { lo: 120e3, hi: 450e3, need: 240e3, label: 'turn-off fast' } };
  function ringFit(x, fs, i0, i1, band, noise, chBw, opts) {
    opts = opts || {}; var hiB = Math.min(band.hi, 0.45 * fs);
    if (hiB <= band.lo || (chBw && chBw < band.need)) return { status: 'not measurable', reason: hiB <= band.lo ? 'sample rate too low for this band (needs ≥ ' + (band.lo / 0.45 / 1e6).toFixed(1) + ' MS/s)' : 'this channel only responds up to ≈' + (chBw / 1e3).toFixed(0) + ' kHz' };
    i0 = Math.max(0, i0); i1 = Math.min(x.length, i1); if (i1 - i0 < 16) return { status: 'not detected', reason: 'window too short' };
    var y = slice64(x, i0, i1), k;
    if (opts.hpSamples) { var pad = opts.hpSamples * 2, big = slice64(x, i0 - pad, i1 + pad), ma = opts.sg ? D.savgol(big, opts.hpSamples, 3) : D.movingAverage(big, opts.hpSamples), off = i0 - Math.max(0, i0 - pad); for (k = 0; k < y.length; k++) y[k] = big[k + off] - ma[k + off]; }
    var dec = Math.max(1, Math.floor(fs / (8 * hiB))), fsd = fs / dec; if (dec > 1) { y = D.blockMean(y, dec); noise = noise / Math.sqrt(dec); }
    var t = new Float64Array(y.length); for (k = 0; k < y.length; k++) t[k] = k / fsd;
    var f = D.dampedSineFit(t, y, { fmin: band.lo, fmax: hiB, noise: noise, poly: opts.poly == null ? 3 : opts.poly, seedSpan: 0.25 });
    var o = { f: f.f, A: f.A, tau: f.tau, phase: f.phase, delta: f.delta, Q: f.Q, cycles: f.cycles, quality: f.quality, sseRatio: f.sseRatio, fSeed: f.fGuess, i0: i0, i1: i1, dec: dec, checks: f.checks, evaluate: f.evaluate };
    o.status = f.ok ? 'detected' : f.weak ? 'weak' : 'not detected';
    if (!f.ok) o.reason = !f.checks.amplitude ? 'amplitude below 4× channel noise' : !f.checks.cycles ? 'fewer than 2.5 cycles above noise' : !f.checks.fit ? 'a damped sine fits no better than a flat line' : 'frequency pinned at the band edge';
    return o;
  }

  /* fast ring: alternating-peak method on a Savitzky-Golay high-pass (robust at ~8 samples per cycle) */
  function ringPeaks(x, fs, i0, band, noise, chBw) {
    var hiB = Math.min(band.hi, 0.45 * fs);
    if (hiB <= band.lo || (chBw && chBw < band.need)) return { status: 'not measurable', reason: hiB <= band.lo ? 'sample rate too low for this band (needs ≥ ' + (band.lo / 0.45 / 1e6).toFixed(1) + ' MS/s)' : 'this channel only responds up to ≈' + (chBw / 1e3).toFixed(0) + ' kHz' };
    var W = Math.round(60e-6 * fs), pad = 60, big = slice64(x, i0 - pad, i0 + W + pad), sg = D.savgol(big, 25, 3), y = [], k, dt = 1 / fs;
    for (k = pad; k < pad + W && k < big.length; k++) y.push(big[k] - sg[k]);
    var thr = Math.max(4 * noise, 0.04), pos = [], neg = [];
    for (k = 1; k < y.length - 1; k++) { if (y[k] > thr && y[k] >= y[k - 1] && y[k] > y[k + 1] && (!pos.length || k - pos[pos.length - 1] >= 4)) pos.push(k); if (-y[k] > thr && y[k] <= y[k - 1] && y[k] < y[k + 1] && (!neg.length || k - neg[neg.length - 1] >= 4)) neg.push(k); }
    function dec(idx) { if (idx.length < 3) return null; var xs = idx.map(function (q) { return q * dt; }), ls = idx.map(function (q) { return Math.log(Math.abs(y[q])); }), lf = D.linFit(xs, ls), per = D.median(diffs(xs)); return { tau: lf.slope < 0 ? -1 / lf.slope : Infinity, per: per, n: idx.length }; }
    var fp = dec(pos), fn = dec(neg), first = 0; for (k = 0; k < Math.min(12, y.length); k++) first = Math.max(first, Math.abs(y[k]));
    var o = { method: 'alternating peaks on a high-passed window (60 µs)', i0: i0, i1: i0 + W, peaks: pos.length + neg.length, A: first, hp: y, thr: thr };
    if (fp && fn) { o.tau = 0.5 * (fp.tau + fn.tau); var per = 0.5 * (fp.per + fn.per); o.f = 1 / per; o.delta = per / o.tau; o.Q = Math.PI / o.delta; o.cycles = Math.min(fp.n, fn.n); }
    var inBand = o.f && o.f >= band.lo && o.f <= hiB;
    o.status = (fp && fn && inBand && o.peaks >= 10 && first >= 0.1 && isFinite(o.tau) && o.Q <= 30) ? 'detected' : (o.peaks >= 3 && first >= Math.max(0.05, thr)) ? 'weak' : 'not detected';
    if (o.status !== 'detected') o.reason = o.peaks < 10 ? 'only ' + o.peaks + ' ring peaks above ' + thr.toFixed(3) + ' A (needs 10, i.e. ≥ 5 cycles)' : !inBand ? 'peak spacing outside the band' : !(o.Q <= 30) ? 'decay too irregular to measure (Q fit > 30)' : 'first swing below 0.1 A';
    if (o.status === 'weak') { o.Q = null; o.delta = null; o.tau = null; }
    return o;
  }

  /* ---------- firing analysis on a voltage channel (prototype port + spec additions) ---------- */
  function analyseFiring(v, dt, tOffIdx, nextOnIdx, sigV, kscale) {
    var n = v.length, out = { seen: false }, R = function (s) { return Math.round(s / dt); };
    var pre0 = Math.max(0, tOffIdx - R(300e-6)), pre1 = Math.max(1, tOffIdx - R(50e-6)), vb = med(Array.from(slice64(v, pre0, pre1)));
    var w0 = tOffIdx - R(20e-6), w1 = Math.min(n, tOffIdx + R(300e-6)); if (w0 < 0) return out;
    var pk = w0, pv = 0; for (var k = w0; k < w1; k++) { var d = v[k] - vb; if (Math.abs(d) > Math.abs(pv)) { pv = d; pk = k; } }
    if (Math.abs(pv) < Math.max(8 * sigV, 1e-9)) return out;
    var sgn = pv > 0 ? 1 : -1, ib = firstIdx(v, function (x) { return sgn * (x - vb) >= 0.5 * Math.abs(pv); }, w0, w1);
    out.seen = true; out.polarity = sgn > 0 ? '+' : '-'; out.kV = Math.abs(pv) * kscale / 1e3; out.iFire = pk; out.iBreak = ib; out.lagUs = (ib - tOffIdx) * dt * 1e6; out.vBase = vb;
    var lim = Math.min(n - 1, nextOnIdx != null ? nextOnIdx : n - 1, ib + R(8e-3)), D20 = R(20e-6);
    var pa = Math.max(0, ib - R(50e-6)), pb = Math.min(n, lim + R(1.6e-3)), p = new Float64Array(pb - pa); for (k = pa; k < pb; k++) p[k - pa] = sgn * (v[k] - vb);
    var ps = localMedian(p, 0, p.length, D20); var P = function (idx) { return ps[idx - pa]; };
    var L0a = ib + R(60e-6) - pa, L0b = ib + R(160e-6) - pa, L0 = med(Array.from(ps.subarray(Math.max(0, L0a), Math.max(0, L0b))));
    out.startLevelV = L0;
    if (!(L0 >= 3 * sigV)) { out.burnMs = null; out.pair = 'weak (spike only, no spark line)'; out.note = 'no spark line above noise'; return out; }
    var Dd = R(80e-6), c = new Float64Array(ps.length + 1); for (k = 0; k < ps.length; k++) c[k + 1] = c[k] + ps[k];
    var ks0 = ib + R(200e-6), ks1 = lim - Dd; if (ks1 - ks0 < 10) { out.burnMs = null; out.note = 'window too short'; return out; }
    var best = -Infinity, kb = -1; for (k = ks0; k < ks1; k++) { var q = k - pa, st = (c[q] - c[q - Dd]) / Dd - (c[q + Dd] - c[q]) / Dd; if (st > best) { best = st; kb = k; } }
    if (best < 0.25 * L0) { out.burnMs = null; out.pair = 'medium (spike + line, no clear collapse)'; out.note = 'no clear spark-collapse step before the next dwell'; return out; }
    var iEnd = kb; out.iBurnEnd = iEnd; out.burnMs = (iEnd - ib) * dt * 1e3; out.burnFromSpikeMs = (iEnd - pk) * dt * 1e3; out.collapseStepV = best; out.pair = Math.abs(pv) > 20 * sigV ? 'strong' : 'medium';
    var a = ib + R(60e-6), b = iEnd - R(150e-6);
    if (b - a > R(100e-6)) {
      var xs = [], ys = []; for (k = a; k < b; k++) { xs.push(k * dt * 1e3); ys.push(P(k)); }
      var lf = D.linFit(xs, ys); out.lineMeanV = mean(ys); out.slopeVms = lf.slope;
      var res = ys.map(function (y, j) { return y - (lf.slope * xs[j] + lf.intercept); }); out.hashVrms = Math.sqrt(mean(res.map(function (r) { return r * r; })));
      // spec: spark line kV = median of the middle 60 % of the burn
      var m0 = ib + Math.round(0.2 * (iEnd - ib)), m1 = ib + Math.round(0.8 * (iEnd - ib)), mid = []; for (k = m0; k < m1; k++) mid.push(P(k)); out.sparkLineKV = med(mid) * kscale / 1e3;
      out.slopePct = out.lineMeanV ? lf.slope * (out.burnMs) / out.lineMeanV * 100 : null;
      out.hashNorm = out.lineMeanV ? out.hashVrms / out.lineMeanV : null;
      out.lineEndV = med(ys.slice(Math.max(0, ys.length - R(100e-6))));
      var eb = []; for (k = iEnd - R(150e-6); k < iEnd + R(20e-6); k++) eb.push(P(k)); out.endBumpV = Math.max.apply(null, eb) - med(ys);
      out.endTransition = out.endBumpV > 2 * (out.hashVrms || 0) ? 'small rise just before the spark ends (normal end-of-burn bump)' : 'clean drop';
    }
    var cnt = 0; for (k = w0; k < w1; k++) if (sgn * (v[k] - vb) >= 0.5 * Math.abs(pv)) cnt++; out.widthUs = cnt * dt * 1e6;
    // post-burn ringing (1.5 ms, high-passed) — counter + damped-sine fit
    var r0 = iEnd + R(60e-6), r1 = Math.min(n, iEnd + R(1.5e-3)), seg = slice64(v, r0 - 400, r1 + 400);
    if (seg.length > 900) { var fa = D.movingAverage(seg, 4), sl = D.movingAverage(seg, R(200e-6)), hp = []; for (k = 400; k < seg.length - 400; k++) hp.push(fa[k] - sl[k]); out.post = oscFeatures(hp, dt, 5 * sigV / 2); out.post.fit = ringFit(v, 1 / dt, r0, r1, { lo: 1e3, hi: 200e3, need: 0 }, sigV, null, { poly: 2 }); }
    return out;
  }

  /* ---------- coil grouping (prototype group_by_period) ---------- */
  function groupByPeriod(evs) {
    var n = evs.length; if (n < 4) return { grp: evs.map(function () { return 0; }), g: 1, score: null };
    var f = evs.map(function (e) { return [e.peakA, e.dwellMs]; }), m = [mean(f.map(function (r) { return r[0]; })), mean(f.map(function (r) { return r[1]; }))], s = [sd(f.map(function (r) { return r[0]; })) || 1e-9, sd(f.map(function (r) { return r[1]; })) || 1e-9];
    // population std like numpy
    s = [0, 1].map(function (j) { var mm = m[j]; return Math.sqrt(mean(f.map(function (r) { return (r[j] - mm) * (r[j] - mm); }))) + 1e-9; });
    var z = f.map(function (r) { return [(r[0] - m[0]) / s[0], (r[1] - m[1]) / s[1]]; });
    function pvar(arr) { var mm = mean(arr); return mean(arr.map(function (v) { return (v - mm) * (v - mm); })); }
    var tot = pvar(z.map(function (r) { return r[0]; })) + pvar(z.map(function (r) { return r[1]; })), best = [1, 1];
    for (var g = 2; g <= Math.min(8, Math.floor(n / 2)); g++) {
      var ws = []; for (var k = 0; k < g; k++) { var sub = z.filter(function (_, i) { return i % g === k; }); if (sub.length > 1) ws.push(pvar(sub.map(function (r) { return r[0]; })) + pvar(sub.map(function (r) { return r[1]; }))); }
      var sc = mean(ws) / tot; if (sc < best[1] - 1e-9 && sc < 0.25) { best = [g, sc]; break; }
    }
    return { grp: evs.map(function (_, i) { return i % best[0]; }), g: best[0], score: best[1] };
  }

  /* ---------- battery voltage per event ---------- */
  function restVoltage(x, iOn, dt) {   // flat stretch just before the ramp (after any ringing): last 1.0 → 0.1 ms
    var a = iOn - Math.round(1.0e-3 / dt), b = iOn - Math.round(0.1e-3 / dt); if (a < 0) return { ok: false, why: 'ramp starts at the edge of the capture' };
    var seg = Array.from(slice64(x, a, b)), m = med(seg), s = sd(seg);
    if (!(m >= 9 && m <= 16)) return { ok: false, v: m, why: 'reads ' + m.toFixed(2) + ' V at rest (coil off), not 9–16 V — wrong probe scale/offset or not on the coil' };
    if (s > 0.4) return { ok: false, v: m, why: 'not steady at rest (±' + s.toFixed(2) + ' V) — ringing or noise' };
    return { ok: true, v: m, sd: s, iA: a, iB: b };
  }

  /* ---------- cylinder labels ---------- */
  function parseOrder(o) { if (!o) return null; if (Array.isArray(o)) return o.map(Number).filter(fin); var a = String(o).split(/[^0-9]+/).filter(Boolean).map(Number); return a.length ? a : null; }
  function labelCylinders(evs, groups, setup, res) {
    var cyl = +setup.cylinders || 0, order = parseOrder(setup.firingOrder), type = setup.ignType, out = { method: 'none', text: '' };
    if (!cyl || !order || order.length !== cyl) { out.text = 'Enter cylinders and firing order to number the firings.'; return out; }
    var seq = evs.filter(function (e) { return !e.truncated && e.kind !== 'firing-only'; });
    var anchorIdx = -1, anchorCyl = null;
    // 1) ignition sync pulses
    if (res.syncPulses && res.syncPulses.length) {
      var sc = +setup.syncCyl || 1; out.method = 'sync'; out.mismatches = [];
      var pos = -1, lockAt = {};
      res.syncPulses.forEach(function (tp) { var best = null; seq.forEach(function (e, j) { var d = Math.abs(e.tOff - tp); if (d < 2e-3 && (!best || d < best.d)) best = { d: d, j: j }; }); if (best) lockAt[best.j] = true; });
      seq.forEach(function (e, j) {
        if (lockAt[j]) { var predicted = pos >= 0 ? order[(pos + 1) % cyl] : null; if (predicted != null && predicted !== sc) out.mismatches.push({ ev: e.n, predicted: predicted }); pos = order.indexOf(sc); }
        else if (pos >= 0) pos = (pos + 1) % cyl;
        e.cylPos = pos;
      });
      // events before the first sync: count backwards
      var first = seq.findIndex(function (e) { return e.cylPos >= 0; }); for (var j = first - 1; j >= 0 && first >= 0; j--) seq[j].cylPos = ((seq[j + 1].cylPos - 1) % cyl + cyl) % cyl;
      out.text = 'Locked to the sync pulse (cylinder ' + sc + '), re-locked on every pulse' + (out.mismatches.length ? '; ' + out.mismatches.length + ' mismatch(es) flagged' : '') + '.';
    } else {
      // 2) probe cylinder + which group the probe sees
      var pk = Object.keys(setup.probeCyl || {}).find(function (k) { return setup.probeCyl[k]; }); if (!pk) { out.text = 'Tell the app which cylinder the probe is on to number the firings.'; return out; }
      var pc = +setup.probeCyl[pk], probedGroup = res.probedGroup != null ? res.probedGroup : (res.groupsByChannel || {})[pk];
      if (probedGroup == null) { out.text = 'The probe on ' + pk + ' did not show which coil it is on.'; return out; }
      out.method = 'probe';
      anchorIdx = seq.findIndex(function (e) { return e.group === probedGroup; }); anchorCyl = pc;
      if (type === 'dist' || groups === 1 && setup.distProbe === 'plug') { anchorIdx = seq.findIndex(function (e) { return e.firing && e.firing.seen && e.firing.pair === 'strong'; }); }
      if (anchorIdx < 0) { out.text = 'No firing found on the probed coil.'; return out; }
      var p0 = order.indexOf(pc); if (p0 < 0) { out.text = 'Cylinder ' + pc + ' is not in the firing order.'; return out; }
      seq.forEach(function (e, j) { e.cylPos = (((p0 + (j - anchorIdx)) % cyl) + cyl) % cyl; });
      out.text = 'Numbered from the probe on cylinder ' + pc + ' and the firing order ' + order.join('-') + '.';
    }
    var half = cyl / 2;
    seq.forEach(function (e) {
      if (!(e.cylPos >= 0)) return; e.cyl = order[e.cylPos];
      if (type === 'waste' && cyl % 2 === 0) { e.companion = order[(e.cylPos + half) % cyl]; e.cylLabel = e.cyl + '/' + e.companion; }
      else e.cylLabel = String(e.cyl);
    });
    // coil name per group: most common label
    out.groupLabels = {}; for (var g = 0; g < groups; g++) { var ls = seq.filter(function (e) { return e.group === g && e.cylLabel; }).map(function (e) { return type === 'waste' ? [e.cyl, e.companion].sort(function (a, b) { return a - b; }).join('/') : e.cylLabel; }); var cnt = {}; ls.forEach(function (l) { cnt[l] = (cnt[l] || 0) + 1; }); var b = Object.keys(cnt).sort(function (a, b2) { return cnt[b2] - cnt[a]; })[0]; if (b) out.groupLabels[g] = b; }
    seq.forEach(function (e) { if (type === 'waste' && e.cyl) e.cylLabel = [e.cyl, e.companion].sort(function (a, b) { return a - b; }).join('/'); });
    return out;
  }

  /* ---------- sync pulses on a channel ---------- */
  function pulses(x, dt, minGapS) {
    var n = x.length, f = { p5: D.percentile(Array.from(slice64(x, 0, Math.min(n, 200000))), 5), p95: D.percentile(Array.from(slice64(x, 0, Math.min(n, 200000))), 99.9) }, th = f.p5 + 0.5 * (f.p95 - f.p5), out = [], last = -Infinity, gap = Math.round((minGapS || 2e-3) / dt);
    for (var i = 1; i < n; i++) if (x[i] > th && x[i - 1] <= th && i - last > gap) { out.push(i); last = i; }
    return out;
  }

  /* ---------- noise cleanup on one voltage channel ---------- */
  function cleanChannel(x, fs, evs, ownGroup, opts) {
    opts = opts || {}; var dt = 1 / fs, n = x.length, R = function (s) { return Math.round(s / dt); };
    var excl = evs.length ? [1 / med(diffs(evs.map(function (e) { return e.tOff; })))] : [];
    var det = D.detectPeriodicInterference(x, fs, { excludeFreqs: excl, fmax: 20000 });
    var out = { detect: det };
    if (!det.found) { out.text = 'No repeating interference found.'; return out; }
    // states: 0 rest / other coils, 1 own dwell, 2 post-burn (2 ms), -1 flyback+burn (protected)
    var states = new Int8Array(n), exclude = new Uint8Array(n); for (var e0 = 0; e0 < Math.min(n, R(1e-3)); e0++) { exclude[e0] = 1; exclude[n - 1 - e0] = 1; }
    evs.forEach(function (e) {
      for (var q0 = Math.max(0, e.iOn - R(0.3e-3)); q0 < Math.min(n, e.iOn + R(0.3e-3)); q0++) exclude[q0] = 1;
      var own = ownGroup == null || e.group === ownGroup; if (!own) { for (var k = Math.max(0, e.iOff - R(50e-6)); k < Math.min(n, e.iOff + R(400e-6)); k++) exclude[k] = 1; return; }
      for (var k2 = Math.max(0, e.iOn); k2 < Math.min(n, e.iOff - R(0.1e-3)); k2++) states[k2] = 1;
      var be = e.firing && e.firing.iBurnEnd ? e.firing.iBurnEnd : e.iOff + R(2.0e-3);
      for (k2 = Math.max(0, e.iOff - R(0.1e-3)); k2 < Math.min(n, be + R(0.1e-3)); k2++) { states[k2] = -1; exclude[k2] = 1; }
      for (k2 = be + R(0.1e-3); k2 < Math.min(n, be + R(2.0e-3)); k2++) if (states[k2] === 0) states[k2] = 2;
      for (k2 = Math.max(0, e.iOn - R(0.2e-3)); k2 < Math.min(n, e.iOff); k2++) exclude[k2] = 1;
    });
    var ts = D.templateSubtract(x, fs, det.period, { states: states, gains: 'auto', exclude: exclude });
    if (!ts.ok) { out.text = 'Interference found but the template could not be learned: ' + ts.reason; return out; }
    out.ts = ts; out.states = states;
    // between-event rms before / after (rest state only, excluding events)
    var a = [], b = []; for (var k = 0; k < n; k += 3) if (states[k] === 0 && !exclude[k]) { a.push(x[k]); b.push(ts.cleaned[k]); }
    var hpA = rmsHp(a), hpB = rmsHp(b); out.rmsBefore = hpA; out.rmsAfter = hpB; out.improvement = hpB ? hpA / hpB : NaN;
    if (!(out.improvement >= 1.3)) { out.weakOnly = true; out.ts = null; out.display = null; out.text = 'A faint repeating pattern near ' + det.f.toFixed(1) + ' Hz is too small to matter here (removing it would change the noise by only ' + (fin(out.improvement) ? out.improvement.toFixed(2) : '?') + '×), so nothing was removed.'; return out; }
    // optional between-event flattening (never inside events; raw untouched)
    if (opts.flatten === 'flat' || opts.flatten === 'smooth') {
      var sm = D.movingAverage(ts.cleaned, opts.flatten === 'flat' ? R(0.5e-3) : 5), out2 = Float64Array.from(ts.cleaned);
      for (k = 0; k < n; k++) if (states[k] === 0 && !exclude[k]) out2[k] = sm[k]; out.display = out2;
    } else out.display = ts.cleaned;
    // unexpected events between firings on the cleaned trace (flagged, never erased)
    var maC = D.movingAverage(ts.cleaned, R(1e-3)), rr = []; for (k = 0; k < n; k += 3) if (states[k] === 0 && !exclude[k]) rr.push(ts.cleaned[k] - maC[k]);
    var sig = D.madNoise(Float64Array.from(rr.length ? rr : [0])) || 1e-9, unexpected = [], last = -1e9, run = 0;
    for (k = 0; k < n; k++) { var ok2 = states[k] === 0 && !exclude[k] && !ts.unreliable[k] && Math.abs(ts.cleaned[k] - maC[k]) > Math.max(12 * sig, 5 * (hpB || 0), 0.3 * ts.templatePP); run = ok2 ? run + 1 : 0; if (run === 4 && k - last > R(1e-3)) { unexpected.push({ i: k - 3, t: (k - 3) * dt, v: ts.cleaned[k] - maC[k] }); last = k; } }
    out.unexpected = unexpected.slice(0, 50);
    out.text = 'Repeating interference at ' + det.f.toFixed(1) + ' Hz (' + det.harmonics.length + ' harmonics; not linked to engine speed).';
    return out;
  }
  function medRest(b) { if (!medRest.c || medRest.c.arr !== b) medRest.c = { arr: b, v: med(b) }; return medRest.c.v; }
  function rmsHp(a) { if (a.length < 10) return NaN; var ma = D.movingAverage(a, 200), s = 0; for (var i = 0; i < a.length; i++) { var d = a[i] - ma[i]; s += d * d; } return Math.sqrt(s / a.length); }
  function diffs(a) { var o = []; for (var i = 1; i < a.length; i++) o.push(a[i] - a[i - 1]); return o; }

  /* ---------- local-model reconstruction of protected / clipped spans (drawn dotted, tagged "estimated") ---------- */
  function burnLineModel(x, dt, i0, i1, unrel) {
    var tt = [], yy = []; for (var k = i0; k < i1; k++) if (!unrel || !unrel[k]) { tt.push((k - i0) * dt); yy.push(x[k]); }
    if (tt.length < 20) return null;
    var best = null; for (var lt = Math.log((i1 - i0) * dt * 0.05); lt < Math.log((i1 - i0) * dt * 20); lt += 0.15) { var tau = Math.exp(lt), e = tt.map(function (q) { return Math.exp(-q / tau); }), r = D.solveLS([e, tt.map(function () { return 1; })], yy); if (!best || r.sse < best.sse) best = { tau: tau, a: r.coef[0], c: r.coef[1], sse: r.sse }; }
    var y = new Float64Array(i1 - i0); for (k = 0; k < y.length; k++) y[k] = best.a * Math.exp(-(k * dt) / best.tau) + best.c;
    return { i0: i0, i1: i1, y: y, rmse: Math.sqrt(best.sse / tt.length), model: 'burn-line (exponential + offset)' };
  }
  function clippedSpans(x, minRun) {
    var mx = -Infinity, mn = Infinity, i, n = x.length; for (i = 0; i < n; i++) { if (x[i] > mx) mx = x[i]; if (x[i] < mn) mn = x[i]; }
    var spans = [], run = 0, start = 0, lim = mx - 1e-6 * Math.abs(mx), cnt = 0;
    for (i = 0; i < n; i++) { if (x[i] >= lim) { if (!run) start = i; run++; cnt++; } else { if (run >= (minRun || 3)) spans.push([start, i]); run = 0; } }
    return { spans: spans, atMax: cnt, max: mx, min: mn };
  }

  /* ---------- main analysis ---------- */
  function analyze(cap, setup, opts) {
    opts = opts || {}; setup = Object.assign(defaultSetup(), setup || {}); var dt = cap.dt, fs = 1 / dt, t0 = cap.tStart || 0, R = function (s) { return Math.round(s / dt); };
    var res = { version: VERSION, file: cap.fileName, dt: dt, fs: fs, t0: t0, n: cap.n, durationS: cap.n * dt, notes: [], setup: setup };
    var byKey = {}; cap.channels.forEach(function (c) { byKey[c.key] = c; });
    var feats = opts.features || chanFeatures(cap); res.features = feats;
    var sugg = suggestRoles(cap, feats); res.suggestion = sugg;
    var roles = Object.keys(setup.roles || {}).length ? setup.roles : sugg.roles; res.roles = roles;
    var keyOf = function (role) { return Object.keys(roles).filter(function (k) { return roles[k] === role && byKey[k]; }); };
    var curK = keyOf('Primary current')[0], secKs = keyOf('Secondary voltage'), priKs = keyOf('Primary voltage'), feedK = keyOf('Battery/feed V')[0], syncK = keyOf('Ignition sync')[0] || keyOf('Firing Sync')[0];
    res.caps = capabilities(Object.assign({}, setup, { roles: roles }), cap);
    if (!curK) { res.error = 'No Primary current channel assigned — the ramp analysis needs a coil current clamp.'; res.events = []; res.check = setupCheck(res, cap, feats, roles); return res; }
    var cur = byKey[curK].data, fCur = feats.find(function (f) { return f.key === curK; }), inverted = false;
    if (fCur.rampCount < 2 && fCur.invRampCount >= 2) { var y = new Float32Array(cur.length); for (var q = 0; q < cur.length; q++) y[q] = -cur[q]; cur = y; inverted = true; res.notes.push('The current channel was upside down (clamp arrow backwards), so the app flipped it. Turn the clamp around next capture.'); }
    res.currentInverted = inverted; res.currentKey = curK;
    var ramps = inverted ? D.findRamps(cur, fs) : fCur.ramps, meta = ramps.meta, ctx = { dt: dt, t0: t0, base: meta.base, sig: meta.sig };
    res.rampMeta = { base: meta.base, noise: meta.sig, threshold: meta.thr };
    // secondary scale: .mat stores volts; if the channel range looks like kV units, ×1000
    var kscale = {}; secKs.forEach(function (k) { var f = feats.find(function (x) { return x.key === k; }); kscale[k] = setup.secScale === 'auto' || setup.secScale == null ? (f.range < 100 ? 1000 : 1) : +setup.secScale; });
    var sig = {}; cap.channels.forEach(function (c) { var f = feats.find(function (x) { return x.key === c.key; }); sig[c.key] = f.noise; });
    // channel quality
    var quality = {}; cap.channels.forEach(function (c) {
      var r = roles[c.key], qd = { key: c.key, role: r, noise: sig[c.key] };
      if (/voltage|feed/i.test(r || '')) { var eb = edgeBandwidth(c.data, fs); qd.edge = eb; qd.bwHz = eb ? eb.bwHz : null; }
      else if (r === 'Primary current') { var qa = ramps.length > 1 ? ramps[0].iOff + R(3e-3) : 0, qb = ramps.length > 1 ? Math.min(ramps[1].iOn - R(0.5e-3), qa + R(20e-3)) : Math.min(c.data.length, R(20e-3)); var nf = noiseFloorBandwidth(cur, fs, qa, qb); qd.noiseFloor = nf; qd.bwHz = nf ? nf.bwHz : fs / 2; }
      quality[c.key] = qd;
    });
    res.quality = quality;
    // ramps → events
    var evs = ramps.map(function (r, j) { var e = measureRamp(r, cur, meta.smoothed, ctx); e.n = j + 1; e.kind = 'ramp'; e.truncated = r.iOn < R(0.5e-3) || r.iOff > cap.n - R(0.5e-3); return e; });
    // oscillations per event (current channel)
    var curNoise = D.madNoise(diffNoise(cur, ramps, R), {}) || sig[curK], curBw = quality[curK].bwHz;
    res.currentHfNoise = curNoise;
    evs.forEach(function (e, j) {
      e.ringOn = ringFit(cur, fs, e.iOn - R(10e-6), Math.min(e.iOff, e.iOn + R(800e-6)), BANDS.on, curNoise, curBw, { poly: 3 });
      var below = firstIdx(cur, function (v) { return v < meta.base + 0.05 * e.amp; }, e.iOff, Math.min(cur.length - 1, e.iOff + R(500e-6)));
      if (below > 0) {
        e.ringSlow = ringFit(cur, fs, below + R(20e-6), below + R(450e-6), BANDS.slow, curNoise, curBw, { poly: 3 });
        var b7 = firstIdx(cur, function (v) { return v < meta.base + Math.min(0.5, 0.07 * e.amp); }, e.iOff, Math.min(cur.length - 1, e.iOff + R(500e-6))), mn = b7 < 0 ? below : b7, k, m0 = mn; for (k = m0; k < m0 + 24; k++) if (cur[k] < cur[mn]) mn = k;
        e.ringFast = ringPeaks(cur, fs, mn + 1, BANDS.fast, curNoise, curBw);
      } else { e.ringSlow = { status: 'not detected', reason: 'current did not fall back to the turn-on level' }; e.ringFast = e.ringSlow; }
      if (e.ringOn.f && e.ringSlow.f) e.ratioSlowOn = e.ringSlow.f / e.ringOn.f;
      if (e.ringOn.f && e.ringFast.status !== 'not measurable' && e.ringFast.f && e.ringFast.status !== 'not detected') e.ratioFastOn = e.ringFast.f / e.ringOn.f;
    });
    // firings on voltage channels
    var vChans = secKs.concat(priKs);
    var pri0 = priKs[0];
    evs.forEach(function (e, j) {
      var nxt = j + 1 < evs.length ? evs[j + 1].iOn : null; e.firings = {};
      vChans.forEach(function (k) { e.firings[k] = analyseFiring(byKey[k].data, dt, e.iOff, nxt, sig[k], kscale[k] || 1); });
    });
    // grouping (prototype rules), then rank by mean dwell
    var good = evs.filter(function (e) { return !e.truncated; }), gp = groupByPeriod(good), G = gp.g;
    if (setup.ignType === 'dist') { G = 1; gp.grp = good.map(function () { return 0; }); }
    var means = {}; for (var g = 0; g < G; g++) means[g] = mean(good.filter(function (_, i) { return gp.grp[i] === g; }).map(function (e) { return e.dwellMs; }));
    var rank = {}; Object.keys(means).sort(function (a, b) { return means[a] - means[b]; }).forEach(function (g, i) { rank[g] = i; });
    good.forEach(function (e, i) { e.group = rank[gp.grp[i]]; });
    evs.forEach(function (e) { if (e.truncated) e.group = null; });
    Object.keys(setup.groupOverride || {}).forEach(function (n) { var e = evs[+n - 1]; if (e) e.group = +setup.groupOverride[n]; });
    res.groups = G; res.groupScore = gp.score;
    // which group each voltage channel is on (strong firings)
    res.groupsByChannel = {}; vChans.forEach(function (k) { var c = {}; evs.forEach(function (e) { var f = e.firings[k]; if (f && f.seen && f.pair === 'strong' && e.group != null) c[e.group] = (c[e.group] || 0) + 1; }); var b = Object.keys(c).sort(function (a, b2) { return c[b2] - c[a]; })[0]; if (b != null) res.groupsByChannel[k] = +b; });
    // 2.5.1: pair voltage firings only to the coil(s) the probe is really on, and drop sub-threshold crosstalk.
    // A probe on one coil (coil-on-plug / waste) picks up small spikes when a NEIGHBOUR coil switches off. Those are not firings of the
    // neighbour: keep firings only on the group the probe sees (most strong firings, or the coil chosen in Setup), unless the probe is
    // marked "all coils (shared)" or the system has a single coil / distributor. Separately, a firing that is not 'strong' and is below
    // half the median strong firing on that channel is crosstalk, not a firing.
    res.crosstalk = {}; res.probedGroups = {};
    vChans.forEach(function (k) {
      var strongKV = []; evs.forEach(function (e) { var f = e.firings[k]; if (f && f.seen && f.pair === 'strong') strongKV.push(f.kV); });
      var medKV = strongKV.length ? med(strongKV) : null, rc = (setup.roleCoil || {})[k], shared = rc === 'all' || setup.ignType === 'dist' || G <= 1;
      var pg = shared ? null : res.groupsByChannel[k]; res.probedGroups[k] = shared ? 'all' : (pg != null ? pg : null);
      var n = 0;
      evs.forEach(function (e) {
        var f = e.firings[k]; if (!f || !f.seen) return; var why = null;
        if (pg != null && e.group != null && e.group !== pg) why = 'spike on the voltage probe while a coil the probe is not on switched off (' + f.kV.toFixed(2) + ' kV) — crosstalk, not a firing of this coil';
        else if (medKV != null && f.pair !== 'strong' && f.kV < 0.5 * medKV) why = 'spike of ' + f.kV.toFixed(2) + ' kV is below half the typical firing on this probe (' + medKV.toFixed(2) + ' kV) and has no clear spark line — crosstalk';
        if (why) { e.firings[k] = { seen: false, rejected: { kV: f.kV, polarity: f.polarity, why: why } }; n++; }
      });
      if (n) res.crosstalk[k] = n;
    });
    if (Object.keys(res.crosstalk).length) res.notes.push('Ignored ' + Object.keys(res.crosstalk).map(function (k) { return res.crosstalk[k] + ' crosstalk spike(s) on ' + k; }).join(', ') + ' — small spikes from coils the probe is not on (see each event).');
    // voltage reference (secondary default; primary only if it passes the quality check)
    var priOk = null; if (pri0) priOk = primaryQuality(byKey[pri0].data, evs, res.groupsByChannel[pri0], dt, quality[pri0]);
    res.primaryCheck = priOk;
    var ref = setup.voltRef || 'secondary', refKey = null;
    if (ref === 'primary' && pri0) refKey = pri0; else if (secKs[0]) refKey = secKs[0]; else if (pri0) refKey = pri0;
    if (ref === 'primary' && priOk && !priOk.ok) res.notes.push('Primary voltage channel ' + pri0 + ' failed the quality check, so firing numbers from it are shape-only.');
    res.refKey = refKey; res.secKey = secKs[0] || null; res.priKey = pri0 || null;
    evs.forEach(function (e) { e.firing = refKey ? e.firings[refKey] : null; });
    res.probedGroup = refKey != null ? res.groupsByChannel[refKey] : null;
    // sync pulses
    if (syncK) { res.syncPulses = pulses(byKey[syncK].data, dt, 5e-3).map(function (i) { return t0 + i * dt; }); res.syncKey = syncK; }
    // battery voltage per event: typed > primary at rest > feed channel > assumed
    evs.forEach(function (e) {
      var b = { v: V_ASSUMED, source: 'assumed 13.5 V', why: [] };
      if (setup.battery && setup.battery.known && fin(+setup.battery.value)) { b = { v: +setup.battery.value, source: 'typed in Setup', why: [] }; }
      else {
        var got = false;
        if (pri0) { var rv = restVoltage(byKey[pri0].data, e.iOn, dt); if (rv.ok) { b = { v: rv.v, source: 'primary voltage at rest (' + pri0 + ')', iA: rv.iA, iB: rv.iB, why: [] }; got = true; } else b.why.push('Primary ' + pri0 + ': ' + rv.why); }
        if (!got && feedK) { var fv = restVoltage(byKey[feedK].data, e.iOn, dt); if (fv.ok) { b = { v: fv.v, source: 'battery/feed channel (' + feedK + ')', iA: fv.iA, iB: fv.iB, why: b.why }; got = true; } else b.why.push('Feed ' + feedK + ': ' + fv.why); }
        if (!got) b.source = 'assumed 13.5 V';
      }
      e.battery = b;
      var drop = fin(+setup.driverDrop) ? +setup.driverDrop : 0, V = b.v - drop;
      e.Vused = V; e.Ltag = /assumed/.test(b.source) ? 'assumed V' : 'measured V';
      e.LmH = e.fit.slopeAs > 0 ? V / e.fit.slopeAs * 1e3 : null;
      if (e.rl && e.rl.ok) { var iF = e.rl.iFinal != null ? e.rl.iFinal : e.rl.iInf; e.rlL = V * e.rl.tau / iF * 1e3; e.rlR = V / iF; e.rlConf = e.rl.confidence; }
      e.energyMJ = e.LmH ? 0.5 * e.LmH * 1e-3 * e.peakA * e.peakA * 1e3 : null;
      // 2.5.0: a ramp cut off by the start or end of the capture has no real turn-on (or no real peak), so its slope window is only the
      // tail (or the head) of the ramp. That gave the short 5.7–6.5 mH outliers in Caravan 01/04/07. Blank what can't be measured and say why.
      if (e.truncated) {
        var atStart = e.iOn < Math.round(0.5e-3 / dt);
        e.cutOff = atStart ? 'start' : 'end';
        e.cutWhy = atStart ? 'The capture starts part-way through this ramp, so its turn-on, dwell, slope and inductance are not real.' : 'The capture ends before this ramp switched off, so its peak, slope window and energy are not real.';
        e.LmHRaw = e.LmH; e.LmH = null; e.rlL = null; e.rlR = null; e.rlConf = null; e.energyMJ = null;
        if (atStart) { e.dwellMs = null; e.timeToPeakMs = null; } else { e.peakA = null; e.turnOffUs = null; e.fall9010Us = null; }
      }
    });
    // resistance split when primary + feed exist
    evs.forEach(function (e) { e.resistance = resistanceSplit(e, byKey, pri0, feedK, cur, dt, res); });
    // firing-only events (secondary spikes not near any cutoff)
    if (refKey) { var fo = firingOnly(byKey[refKey].data, evs, dt, sig[refKey], kscale[refKey] || 1); fo.forEach(function (f, i) { evs.push({ n: evs.length + 1, kind: 'firing-only', tOff: t0 + f.i * dt, iOff: f.i, iOn: f.i, firing: f, firings: {}, group: null, truncated: false }); }); evs.sort(function (a, b) { return a.iOff - b.iOff; }); evs.forEach(function (e, i) { e.n = i + 1; }); }
    evs.forEach(function (e) { e.t = (e.kind === 'firing-only' ? e.tOff : e.tOn); if (e.kind === 'ramp' && !(e.firing && e.firing.seen)) e.kind = 'ramp-only'; });
    // cylinder labels
    res.labels = labelCylinders(evs, G, setup, res);
    res.groupNames = {}; for (g = 0; g < G; g++) res.groupNames[g] = (setup.groupNames || {})[g] || (res.labels.groupLabels && res.labels.groupLabels[g] ? (setup.ignType === 'waste' ? 'Coil ' + res.labels.groupLabels[g] : 'Cyl ' + res.labels.groupLabels[g]) : 'Coil position ' + (g + 1));
    // noise cleanup on voltage channels
    res.cleanup = {};
    if (setup.clean && setup.clean.enabled !== false) vChans.concat(feedK ? [feedK] : []).forEach(function (k) {
      var own = res.groupsByChannel[k]; if (own == null && k === pri0) own = res.probedGroup;
      var cl = cleanChannel(byKey[k].data, fs, evs.filter(function (e) { return e.kind !== 'firing-only'; }), own, { flatten: setup.clean.flatten }); cl.key = k;
      if (cl.ts && cl.ts.unreliable) {   // reconstruct protected flyback+burn spans with a local burn-line model (estimate, dotted)
        cl.models = []; evs.forEach(function (e) { if (e.kind === 'firing-only' || (own != null && e.group !== own)) return; var be = e.firing && e.firing.iBurnEnd ? e.firing.iBurnEnd : e.iOff + R(2e-3); var m = burnLineModel(byKey[k].data, dt, e.iOff + R(0.3e-3), be - R(0.1e-3), cl.ts.unreliable.map ? null : null); if (m) { m.ev = e.n; cl.models.push(m); } });
      }
      cl.clip = clippedSpans(byKey[k].data, 3);
      res.cleanup[k] = cl;
    });
    // distributor firing-spacing check (720/cyl)
    if (setup.ignType === 'dist' || G === 1) { var cutoffs = evs.filter(function (e) { return e.kind !== 'firing-only'; }).map(function (e) { return e.tOff; }), iv = diffs(cutoffs), m = med(iv), cyl = +setup.cylinders || 0; res.spacing = { expectedDeg: cyl ? 720 / cyl : null, intervalsMs: iv.map(function (x) { return x * 1e3; }), devDeg: cyl ? iv.map(function (x) { return (x / m - 1) * 720 / cyl; }) : null }; }
    // per-event status + flags, per-coil summary, health
    res.events = evs; flagAndSummarize(res, setup);
    res.check = setupCheck(res, cap, feats, roles);
    res.coilType = coilTypeGuess(res, setup, feats);
    return res;
  }
  function diffNoise(cur, ramps, R) {   // HF noise of the current between events (first difference)
    var o = []; for (var j = 0; j + 1 < ramps.length && o.length < 200000; j++) { var a = ramps[j].iOff + R(3e-3), b = ramps[j + 1].iOn - R(0.5e-3); for (var k = a; k < b; k++) o.push((cur[k] - cur[k - 1]) / Math.SQRT2); }
    return o.length ? Float64Array.from(o) : Float64Array.from([0, 0]);
  }
  function primaryQuality(x, evs, ownGroup, dt, q) {
    var own = evs.filter(function (e) { return ownGroup == null || e.group === ownGroup; }), peaks = [], rest = [];
    own.forEach(function (e) { var m = -Infinity; for (var k = e.iOff; k < Math.min(x.length, e.iOff + Math.round(200e-6 / dt)); k++) m = Math.max(m, x[k]); peaks.push(m); var rv = restVoltage(x, e.iOn, dt); rest.push(rv.v); });
    var pk = med(peaks), rs = med(rest), why = [];
    if (!(rs >= 9 && rs <= 16)) why.push('rests at ' + (fin(rs) ? rs.toFixed(2) : '?') + ' V with the coil off (a coil control wire sits at battery voltage, 9–16 V)');
    if (!(pk >= 100)) why.push('only rises to ' + (fin(pk) ? pk.toFixed(1) : '?') + ' V at switch-off (a real primary flies back to a few hundred volts)');
    if (q && q.bwHz && q.bwHz < 100e3) why.push('edges take ' + (q.edge.riseS * 1e6).toFixed(0) + ' µs to rise, so the channel only responds up to ≈' + (q.bwHz / 1e3).toFixed(0) + ' kHz (a bandwidth-limit filter may be switched on in the scope)');
    return { ok: why.length === 0, why: why, restV: rs, flybackV: pk, text: why.length ? 'Primary channel looks wrong: ' + why.join('; ') + '. It is used for shape only; firing numbers come from the secondary.' : 'Primary channel looks right (rest ' + rs.toFixed(1) + ' V, flyback ' + pk.toFixed(0) + ' V).' };
  }
  function resistanceSplit(e, byKey, priK, feedK, cur, dt, res) {
    var out = { total: null, coil: null, driver: null, wiring: null, secondary: null, tags: {}, missing: [] };
    if (e.kind === 'firing-only') return out;
    if (e.rlR) { out.total = e.rlR; out.tags.total = (e.rl.lowConfidence ? 'derived, low confidence (dwell ≪ τ)' : 'derived from RL fit') + '; V ' + (/assumed/.test(e.battery.source) ? 'assumed' : 'measured'); }
    out.steady = e.endType === 'current limit' ? 'n/a (the driver limits current, so V/I is not the coil resistance)' : 'n/a (the ramp never levels off, so no steady V/I)';
    if (priK && feedK && res.primaryCheck && res.primaryCheck.ok) {
      var vneg = byKey[priK].data, vf = byKey[feedK].data, a = e.fit.iA, b = e.fit.iB, di = [], ii = [], yy = [];
      for (var k = a + 2; k < b - 2; k += 2) { di.push((cur[k + 2] - cur[k - 2]) / (4 * dt)); ii.push(cur[k]); yy.push(vf[k] - vneg[k]); }
      var r = D.solveLS([di, ii], yy); out.coil = r.coef[1]; out.Lcoil = r.coef[0]; out.tags.coil = 'derived (regression V_feed − V_neg = L·di/dt + i·R)';
      var dd = []; for (k = Math.round((a + b) / 2); k < b; k++) dd.push(vneg[k] / Math.max(cur[k], 1e-3)); out.driver = med(dd); out.tags.driver = 'derived (V_neg / i during dwell)';
      if (out.total != null) { out.wiring = out.total - out.coil - out.driver; out.tags.wiring = 'derived by difference'; }
    } else {
      if (!priK) out.missing.push('a Primary voltage channel on the coil negative'); else if (!(res.primaryCheck && res.primaryCheck.ok)) out.missing.push('a primary voltage channel that passes the quality check');
      if (!feedK) out.missing.push('a Battery/feed V channel at the coil');
    }
    if (e.firing && e.firing.sparkLineKV != null) { out.secondaryIndex = e.firing.sparkLineKV; out.tags.secondary = 'relative index only (spark-line kV); true secondary resistance needs secondary current'; }
    else out.missing.push('secondary current (for secondary resistance)');
    return out;
  }
  function firingOnly(v, evs, dt, sigV, kscale) {
    var n = v.length, R = function (s) { return Math.round(s / dt); }, near = new Uint8Array(n), out = [];
    evs.forEach(function (e) { for (var k = Math.max(0, e.iOff - R(0.5e-3)); k < Math.min(n, e.iOff + R(3e-3)); k++) near[k] = 1; });
    var base = D.median(slice64(v, 0, Math.min(n, 400000))), last = -1e9;
    for (var k = 0; k < n; k++) { if (near[k]) continue; var d = Math.abs(v[k] - base); if (d > 30 * sigV && k - last > R(5e-3)) { var pk = k; for (var q = k; q < Math.min(n, k + R(100e-6)); q++) if (Math.abs(v[q] - base) > Math.abs(v[pk] - base)) pk = q; out.push({ i: pk, seen: true, kV: Math.abs(v[pk] - base) * kscale / 1e3, polarity: v[pk] > base ? '+' : '-', pair: 'no coil ramp before it', burnMs: null }); last = k; } }
    return out;
  }

  /* ---------- flags, per-coil summary, health ---------- */
  var SUGGEST = { dwellPct: 15, peakPct: 10, ttpPct: 15, Lpct: 15, Rpct: 25, energyPct: 20, burnPct: 25, kvPct: 30, fallUs: 10, burnShort: 0.8, burnLong: 2.5, dwellLo: 1.5, dwellHi: 6, peakHi: 9, energyLo: 20, energyHi: 150 };
  function flagAndSummarize(res, setup) {
    var evs = res.events.filter(function (e) { return e.kind !== 'firing-only'; }), G = res.groups, coils = [];
    for (var g = 0; g < G; g++) {
      var m = evs.filter(function (e) { return e.group === g; });
      var c = { group: g, name: res.groupNames[g], n: m.length, events: m.map(function (e) { return e.n; }) };
      ['dwellMs', 'peakA', 'timeTo90Ms', 'rampRateAms', 'LmH', 'rlR', 'energyMJ', 'fall9010Us', 'turnOffUs'].forEach(function (k) { c[k] = med(m.map(function (e) { return e[k]; })); });
      c.earlySlope = med(m.map(function (e) { return e.earlySlope; }));
      c.ringOnF = med(m.map(function (e) { return e.ringOn && e.ringOn.status === 'detected' ? e.ringOn.f : NaN; }));
      c.ringOnQ = med(m.map(function (e) { return e.ringOn && e.ringOn.status === 'detected' ? e.ringOn.Q : NaN; }));
      c.ringOnFrac = m.length ? m.filter(function (e) { return e.ringOn && e.ringOn.status === 'detected'; }).length / m.length : 0;
      c.ringSlowF = med(m.map(function (e) { return e.ringSlow && /detected|weak/.test(e.ringSlow.status) ? e.ringSlow.f : NaN; }));
      c.ringFastFrac = m.length ? m.filter(function (e) { return e.ringFast && e.ringFast.status === 'detected'; }).length / m.length : 0;
      var fir = m.filter(function (e) { return e.firing && e.firing.seen && e.firing.pair === 'strong'; });
      c.firings = fir.length; c.kV = med(fir.map(function (e) { return e.firing.kV; })); c.burnMs = med(fir.map(function (e) { return e.firing.burnMs; })); c.sparkKV = med(fir.map(function (e) { return e.firing.sparkLineKV; }));
      c.labels = m.map(function (e) { return e.cylLabel; }).filter(Boolean)[0] || null;
      coils.push(c);
    }
    var all = function (k) { return med(coils.map(function (c) { return c[k]; })); };
    var ref = {}; ['dwellMs', 'peakA', 'timeTo90Ms', 'LmH', 'rlR', 'energyMJ', 'fall9010Us', 'earlySlope', 'kV', 'burnMs'].forEach(function (k) { ref[k] = all(k); });
    function pct(v, r) { return fin(v) && fin(r) && r ? (v / r - 1) * 100 : NaN; }
    coils.forEach(function (c) {
      var f = [], info = [];
      var others = function (k) { return med(coils.filter(function (o) { return o !== c; }).map(function (o) { return o[k]; })); };
      var slopeDev = pct(c.earlySlope, others('earlySlope')), dwellDev = pct(c.dwellMs, others('dwellMs')), peakDev = pct(c.peakA, others('peakA')), LDev = pct(c.LmH, others('LmH'));
      var followsDwell = fin(slopeDev) && Math.abs(slopeDev) < 5 && fin(dwellDev) && Math.sign(dwellDev) === Math.sign(peakDev);
      if (G > 1) {
        if (Math.abs(dwellDev) > SUGGEST.dwellPct) info.push({ k: 'dwell', sev: 'info', text: 'Dwell ' + fmtPct(dwellDev) + ' vs the other coils — set by the PCM, not the coil.' });
        if (Math.abs(peakDev) > SUGGEST.peakPct) (followsDwell ? info : f).push({ k: 'peak', sev: followsDwell ? 'info' : 'watch', text: 'Peak current ' + fmtPct(peakDev) + ' vs the other coils' + (followsDwell ? ' — it follows the ' + fmtPct(dwellDev) + ' dwell; the ramp slope matches (' + fmtPct(slopeDev) + '), so the coil looks the same.' : '.') });
        if (fin(LDev) && LDev < -SUGGEST.Lpct) f.push({ k: 'L', sev: 'replace', text: 'Inductance ' + fmtPct(LDev) + ' vs the other coils — possible shorted turns.' });
        else if (fin(LDev) && Math.abs(LDev) > 8) f.push({ k: 'L', sev: 'watch', text: 'Inductance ' + fmtPct(LDev) + ' vs the other coils.' });
        var ttp = pct(c.timeTo90Ms, others('timeTo90Ms')); if (Math.abs(ttp) > SUGGEST.ttpPct && !followsDwell) f.push({ k: 'ttp', sev: 'watch', text: 'Time to 90 % ' + fmtPct(ttp) + ' vs the other coils.' });
        var fdev = pct(c.fall9010Us, others('fall9010Us')); if (fdev > 40) f.push({ k: 'fall', sev: 'watch', text: 'Switch-off is ' + fmtPct(fdev) + ' slower than the other coils (driver).' });
        var otherRing = coils.filter(function (o) { return o !== c; }).some(function (o) { return o.ringOnFrac > 0.6; });
        if (c.ringOnFrac < 0.3 && otherRing) f.push({ k: 'ringOn', sev: 'replace', text: 'No turn-on ring on this coil while the others have one — possible secondary short.' });
        var qdev = pct(c.ringOnQ, others('ringOnQ')); if (qdev < -25) f.push({ k: 'ringQ', sev: 'watch', text: 'Turn-on ring dies out faster (Q ' + fmtPct(qdev) + ') than the other coils — extra loss.' });
      }
      if (c.ringOnFrac === 0 && !(G > 1 && coils.some(function (o) { return o.ringOnFrac > 0.6; }))) info.push({ k: 'ringOn', sev: 'info', text: 'Coil oscillations not detected (not a fault by itself).' });
      if (fin(c.dwellMs) && (c.dwellMs < SUGGEST.dwellLo || c.dwellMs > SUGGEST.dwellHi)) info.push({ k: 'dwellBand', sev: 'info', text: 'Dwell ' + c.dwellMs.toFixed(2) + ' ms is outside the usual 1.5–6 ms for modern coils.' });
      if (fin(c.peakA) && c.peakA > SUGGEST.peakHi) f.push({ k: 'peakBand', sev: 'watch', text: 'Peak ' + c.peakA.toFixed(1) + ' A is above what most coils and drivers are built for (about 7–9 A) — check the spec and the clamp scale.' });
      if (fin(c.fall9010Us) && c.fall9010Us > SUGGEST.fallUs) info.push({ k: 'fallBand', sev: 'info', text: 'Switch-off 90→10 % takes ' + c.fall9010Us.toFixed(1) + ' µs (suggested limit 10 µs).' });
      if (fin(c.burnMs)) { if (c.burnMs < SUGGEST.burnShort) f.push({ k: 'burnShort', sev: 'watch', text: 'Burn ' + c.burnMs.toFixed(2) + ' ms is short (under 0.8 ms).' }); else if (c.burnMs > SUGGEST.burnLong) f.push({ k: 'burnLong', sev: 'watch', text: 'Burn ' + c.burnMs.toFixed(2) + ' ms is long (over 2.5 ms).' }); }
      if (coils.filter(function (o) { return fin(o.burnMs); }).length > 1) { var bd = pct(c.burnMs, others('burnMs')); if (Math.abs(bd) > SUGGEST.burnPct) f.push({ k: 'burnRel', sev: 'watch', text: 'Burn ' + fmtPct(bd) + ' vs the other cylinders.' }); var kd = pct(c.kV, others('kV')); if (Math.abs(kd) > SUGGEST.kvPct) f.push({ k: 'kvRel', sev: 'watch', text: 'Firing kV ' + fmtPct(kd) + ' vs the other cylinders.' }); }
      if (fin(c.energyMJ) && c.energyMJ > SUGGEST.energyHi) info.push({ k: 'energy', sev: 'info', text: 'Stored energy reads ' + c.energyMJ.toFixed(0) + ' mJ — far above a typical coil (tens of mJ). Check the current-clamp scale (mV/A) and the coil supply voltage before trusting L or energy.' });
      if (fin(c.energyMJ) && c.energyMJ < SUGGEST.energyLo) info.push({ k: 'energy', sev: 'info', text: 'Stored energy reads low (' + c.energyMJ.toFixed(0) + ' mJ).' });
      var nRep = f.filter(function (x) { return x.sev === 'replace'; }).length, nW = f.filter(function (x) { return x.sev === 'watch'; }).length;
      c.flags = f; c.info = info;
      c.health = nRep ? 'Replace suspect' : nW ? 'Watch' : 'Good';
      c.drivers = (nRep || nW) ? f.map(function (x) { return x.text; }) : ['Ramp slope / inductance match the other coils' + (fin(LDev) ? ' (' + fmtPct(LDev) + ')' : ''), 'turn-on ring present on ' + Math.round(c.ringOnFrac * 100) + '% of events'].concat(fin(c.burnMs) ? ['burn ' + c.burnMs.toFixed(2) + ' ms'] : []);
      c.dev = { dwell: dwellDev, peak: peakDev, L: LDev, slope: slopeDev };
    });
    res.coils = coils; res.ref = ref;
    // per-event status dots
    res.events.forEach(function (e) {
      var fl = [];
      if (e.kind === 'firing-only') fl.push('Firing with no coil ramp before it'); 
      if (e.truncated) fl.push(e.cutWhy || 'Cut off by the edge of the capture');
      var c = coils[e.group]; if (c && e.kind !== 'firing-only') {
        var dl = (e.LmH / c.LmH - 1) * 100; if (Math.abs(dl) > 8) fl.push('L ' + fmtPct(dl) + ' vs this coil\u2019s median');
        var dd = (e.dwellMs / c.dwellMs - 1) * 100; if (Math.abs(dd) > SUGGEST.dwellPct) fl.push('Dwell ' + fmtPct(dd) + ' vs this coil');
        if (e.firing && e.firing.seen && c.burnMs && e.firing.burnMs && Math.abs(e.firing.burnMs / c.burnMs - 1) > 0.25) fl.push('Burn differs from this coil\u2019s median');
      }
      if (res.labels && res.labels.mismatches) res.labels.mismatches.forEach(function (m) { if (m.ev === e.n) fl.push('Sync mismatch: expected cylinder ' + m.predicted); });
      e.flags = fl; e.status = fl.length ? 'watch' : (e.kind === 'ramp' ? 'ok' : 'info');
    });
  }
  function fmtPct(v) { return fin(v) ? (v >= 0 ? '+' : '') + v.toFixed(0) + '%' : '—'; }

  function coilTypeGuess(res, setup, feats) {
    var G = res.groups, cyl = +setup.cylinders || 0, out = { type: null, reason: '' }, lim = res.events.some(function (e) { return e.endType === 'current limit'; });
    if (G === 1) out = { type: 'dist', reason: 'All ramps look alike (one coil).' };
    else if (cyl && cyl === 2 * G) out = { type: 'waste', reason: G + ' coils firing ' + cyl + ' cylinders — one coil per pair (waste spark).' };
    else if (cyl && cyl === G) out = { type: 'cop', reason: 'One coil per cylinder.' };
    else if (!cyl && G >= 2 && G <= 4) out = { type: 'waste', reason: 'The ramps repeat every ' + G + ' events on one clamp; a ' + G + '-coil pack is usually waste spark on a ' + 2 * G + '-cylinder engine (check).', cylGuess: 2 * G };
    else out = { type: 'cop', reason: G + ' different coils seen.' };
    var keys = Object.keys(res.roles || {}); if (keys.some(function (k) { return res.roles[k] === 'Coil trigger'; }) && !keys.some(function (k) { return res.roles[k] === 'Primary voltage'; }) && out.type === 'cop') { out.type = 'copd'; out.reason += ' A trigger signal and no primary voltage: likely a coil with a built-in driver.'; }
    out.limit = lim ? 'The driver limits current (flat top).' : 'No current limit seen: the PCM ends the dwell by time.';
    return out;
  }

  /* ---------- setup check: what to change next capture ---------- */
  function setupCheck(res, cap, feats, roles) {
    var out = [], fs = 1 / cap.dt, has = function (r) { return Object.keys(roles).some(function (k) { return roles[k] === r; }); };
    if (!has('Primary current')) out.push({ sev: 'err', text: 'No coil current found. Clamp the coil feed (or one coil\u2019s feed) with a current clamp.' });
    if (fs < 1e6) out.push({ sev: 'warn', text: 'Sample rate ' + (fs / 1e6).toFixed(2) + ' MS/s is too low for coil ringing. Use ≥ 2 MS/s; 20 MS/s to measure the fast switch-off ring well.' });
    else if (fs < 10e6) out.push({ sev: 'info', text: 'At ' + (fs / 1e6).toFixed(0) + ' MS/s the fast switch-off ring (~250 kHz) gets only ~' + Math.round(fs / 250e3) + ' samples per cycle: frequency OK, amplitude ±30 %. For ring detail capture a few ms at 20 MS/s.' });
    feats.forEach(function (f) { var c = cap.channels.find(function (x) { return x.key === f.key; }), cl = clippedSpans(c.data, 5); if (cl.spans.length > 2 && roles[f.key] !== 'Not used' && roles[f.key] !== 'CKP/CMP' && roles[f.key] !== 'Coil trigger') out.push({ sev: 'warn', text: 'Channel ' + f.key + ' is clipped (' + cl.spans.length + ' flat-topped peaks at ' + cl.max.toFixed(1) + '). Raise that channel\u2019s range next capture.' }); });
    if (res.currentInverted) out.push({ sev: 'warn', text: 'The current clamp was on backwards. Turn it so the arrow points with current flow.' });
    if (res.primaryCheck && !res.primaryCheck.ok) out.push({ sev: 'warn', text: 'Primary channel ' + res.priKey + ': ' + res.primaryCheck.why.join('; ') + '. Next capture: probe the coil control (negative) wire with a 10:1 probe, range ±400 V or more, no bandwidth limit.' });
    if (!has('Secondary voltage') && !has('Primary voltage')) out.push({ sev: 'info', text: 'No voltage channel: firing kV and burn time need a secondary pickup or a primary probe.' });
    if (res.events && res.groups && res.events.filter(function (e) { return e.kind !== 'firing-only'; }).length < 2 * res.groups) out.push({ sev: 'info', text: 'Fewer than 2 events per coil — capture longer (≥ 4 engine revolutions).' });
    if (!has('Battery/feed V')) out.push({ sev: 'info', text: 'Add a channel on the coil feed (battery) voltage so inductance uses the real voltage instead of 13.5 V assumed.' });
    if (!out.length) out.push({ sev: 'ok', text: 'Setup looks good.' });
    return out;
  }

  /* ---------- CSV ---------- */
  function csvCell(v) { if (v == null || (typeof v === 'number' && !isFinite(v))) return ''; if (typeof v === 'number') return String(+v.toPrecision(5)); var s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function eventsCsv(res) {
    var cols = [['event', function (e) { return e.n; }], ['kind', function (e) { return e.kind; }], ['time_ms', function (e) { return e.t * 1e3; }], ['coil', function (e) { return e.group != null ? res.groupNames[e.group] : ''; }], ['cylinder', function (e) { return e.cylLabel || ''; }],
      ['dwell_ms', function (e) { return e.dwellMs; }], ['peak_A', function (e) { return e.peakA; }], ['time_to_90pct_ms', function (e) { return e.timeTo90Ms; }], ['ramp_rate_A_per_ms', function (e) { return e.rampRateAms; }], ['ramp_shape', function (e) { return e.shape; }], ['end_type', function (e) { return e.endType; }],
      ['saturation_onset_A', function (e) { return e.satOnsetA; }], ['slope_rise_pct', function (e) { return e.satRisePct; }], ['V_used', function (e) { return e.Vused; }], ['V_source', function (e) { return e.battery && e.battery.source; }], ['L_mH', function (e) { return e.LmH; }], ['L_fit_r2', function (e) { return e.fit && e.fit.r2; }],
      ['RL_L_mH', function (e) { return e.rlL; }], ['R_total_ohm', function (e) { return e.rlR; }], ['R_confidence', function (e) { return e.rlConf; }], ['energy_mJ', function (e) { return e.energyMJ; }], ['turnoff_peak_to_level_us', function (e) { return e.turnOffUs; }], ['fall_90_10_us', function (e) { return e.fall9010Us; }],
      ['ring_on_status', function (e) { return e.ringOn && e.ringOn.status; }], ['ring_on_kHz', function (e) { return e.ringOn && e.ringOn.f / 1e3; }], ['ring_on_Q', function (e) { return e.ringOn && e.ringOn.Q; }], ['ring_on_cycles', function (e) { return e.ringOn && e.ringOn.cycles; }],
      ['ring_slow_status', function (e) { return e.ringSlow && e.ringSlow.status; }], ['ring_slow_kHz', function (e) { return e.ringSlow && e.ringSlow.f / 1e3; }], ['ring_slow_Q', function (e) { return e.ringSlow && e.ringSlow.Q; }],
      ['ring_fast_status', function (e) { return e.ringFast && e.ringFast.status; }], ['ring_fast_kHz', function (e) { return e.ringFast && e.ringFast.f / 1e3; }], ['ring_fast_Q', function (e) { return e.ringFast && e.ringFast.Q; }],
      ['firing_seen', function (e) { return e.firing ? !!e.firing.seen : ''; }], ['firing_kV', function (e) { return e.firing && e.firing.kV; }], ['polarity', function (e) { return e.firing && e.firing.polarity; }], ['spark_line_kV', function (e) { return e.firing && e.firing.sparkLineKV; }], ['burn_ms', function (e) { return e.firing && e.firing.burnMs; }],
      ['spark_slope_V_per_ms', function (e) { return e.firing && e.firing.slopeVms; }], ['hash_V_rms', function (e) { return e.firing && e.firing.hashVrms; }], ['pairing', function (e) { return e.firing && e.firing.pair; }], ['flags', function (e) { return (e.flags || []).join('; '); }]];
    return [cols.map(function (c) { return c[0]; }).join(',')].concat(res.events.map(function (e) { return cols.map(function (c) { var v; try { v = c[1](e); } catch (x) { v = ''; } return csvCell(v); }).join(','); })).join('\n');
  }
  function summaryCsv(res) {
    var k = ['name', 'n', 'health', 'dwellMs', 'peakA', 'timeTo90Ms', 'LmH', 'rlR', 'energyMJ', 'fall9010Us', 'ringOnF', 'ringOnQ', 'ringSlowF', 'firings', 'kV', 'sparkKV', 'burnMs'];
    return [k.concat(['reasons']).join(',')].concat(res.coils.map(function (c) { return k.map(function (q) { return csvCell(c[q]); }).concat([csvCell(c.drivers.join('; '))]).join(','); })).join('\n');
  }

  return { VERSION: VERSION, ROLES: ROLES, IGN_TYPES: IGN_TYPES, CLAMPS: CLAMPS, V_ASSUMED: V_ASSUMED, SUGGEST: SUGGEST, BANDS: BANDS, defaultSetup: defaultSetup, chanFeatures: chanFeatures, suggestRoles: suggestRoles, capabilities: capabilities,
    analyze: analyze, restVoltage: restVoltage, parseOrder: parseOrder, eventsCsv: eventsCsv, summaryCsv: summaryCsv, edgeBandwidth: edgeBandwidth, ringFit: ringFit, fmtPct: fmtPct };
});
