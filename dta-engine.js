/* Diagnostic Tool Analyzer 2.4.0 — pure helpers (no DOM). Role names (change 25), vehicle firing orders, Cam-to-Crank
   cleanup (29), VVT gating (30), Rotation Overlay & Sync Drift (37), Power Balance "no data" reasons (38), memory monitor
   decisions (monitor). Exposed as window.DTA. */
(function (root) {
  'use strict';
  function median(a) { var b = Array.prototype.slice.call(a).filter(function (v) { return isFinite(v); }).sort(function (x, y) { return x - y; }); if (!b.length) return NaN; var m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function mod(a, m) { return ((a % m) + m) % m; }
  /* ---------- change 25: ordered roles + migration of 2.3.0 names ---------- */
  var ROLES = ['CKP', 'Single CMP', 'Bank 1 Intake CMP', 'Bank 1 Exhaust CMP', 'Bank 2 Intake CMP', 'Bank 2 Exhaust CMP', 'Firing Sync', 'Unused'];
  var ROLE_LABEL = { 'CKP': 'CKP (crank)', 'Single CMP': 'Single CMP (one cam sensor)', 'Bank 1 Intake CMP': 'Bank 1 Intake CMP', 'Bank 1 Exhaust CMP': 'Bank 1 Exhaust CMP', 'Bank 2 Intake CMP': 'Bank 2 Intake CMP', 'Bank 2 Exhaust CMP': 'Bank 2 Exhaust CMP', 'Firing Sync': 'Firing Sync (coil / injector)', 'Unused': 'Not used' };
  var SHORT = { 'CKP': 'Crank', 'Single CMP': 'Cam', 'Bank 1 Intake CMP': 'Bank 1 Intake cam', 'Bank 1 Exhaust CMP': 'Bank 1 Exhaust cam', 'Bank 2 Intake CMP': 'Bank 2 Intake cam', 'Bank 2 Exhaust CMP': 'Bank 2 Exhaust cam', 'Firing Sync': 'Firing Sync' };
  // 2.3.0 → 2.4.0: Intake CMP = Single CMP when it is the only cam, else Bank 1 Intake; Exhaust CMP = Bank 1 Exhaust; CMP 3 = Bank 2 Intake; CMP 4 = Bank 2 Exhaust
  function migrateRoles(roles) {
    if (!roles) return roles; var old = roles.map(String), cams = old.filter(function (r) { return /CMP/.test(r); }).length;
    return old.map(function (r) {
      if (ROLES.indexOf(r) >= 0) return r;
      if (r === 'Intake CMP' || r === 'CMP') return cams <= 1 ? 'Single CMP' : 'Bank 1 Intake CMP';
      if (r === 'Exhaust CMP') return cams <= 1 ? 'Single CMP' : 'Bank 1 Exhaust CMP';
      if (r === 'CMP 3') return 'Bank 2 Intake CMP'; if (r === 'CMP 4') return 'Bank 2 Exhaust CMP';
      if (/^(Firing|Firing sync|Injector|Coil)/i.test(r)) return 'Firing Sync';
      if (/^(Unused|Not used|none)$/i.test(r)) return 'Unused';
      return r;
    });
  }
  // only one CKP, only one of each CMP role: assigning a unique role moves it off the channel that had it
  function assignRole(roles, ch, role) {
    var out = roles.slice(), moved = -1;
    if (role !== 'Unused') out.forEach(function (r, i) { if (i !== ch && r === role) { out[i] = 'Unused'; moved = i; } });
    if (role === 'Single CMP') out.forEach(function (r, i) { if (i !== ch && /^Bank/.test(r)) { } });
    out[ch] = role; return { roles: out, movedFrom: moved };
  }
  function suggestRoles(oldGuess) { // map a 2.3.0-style guess (CKP / Intake CMP / Exhaust CMP / CMP 3 / CMP 4 / Firing Sync) to the new names
    return migrateRoles(oldGuess);
  }
  function roleStatus(roles, res) {
    var L = function (i) { return String.fromCharCode(65 + i); }, ck = roles.indexOf('CKP'), cams = [], fs = roles.indexOf('Firing Sync');
    roles.forEach(function (r, i) { if (/CMP/.test(r)) cams.push(i); });
    var items = [{ k: 'Crank', ok: ck >= 0, txt: ck >= 0 ? L(ck) : 'none', fix: ck >= 0 ? '' : 'Pick the crank (CKP) channel' }, { k: 'Cam', ok: cams.length > 0, txt: cams.length ? cams.map(L).join('+') : 'none', fix: cams.length ? '' : 'Pick a cam (CMP) channel' }];
    var locked = !!(res && !res.error && res.wheel); items.push({ k: 'Sync locked', ok: locked, txt: locked ? '' : (res && res.error ? res.error : 'not yet'), fix: locked ? '' : (ck < 0 ? 'Pick the crank channel first' : 'Check the crank channel is the toothed wheel') });
    if (fs >= 0) items.push({ k: 'Firing Sync', ok: true, txt: L(fs) });
    return items;
  }
  /* ---------- vehicle firing order from the decoded VIN (never default a Ford to the GM order) ---------- */
  function firingOrderFor(veh) {
    veh = veh || {}; var mk = String(veh.make || '').toLowerCase(), e = String((veh.engine || '') + ' ' + (veh.model || '') + ' ' + (veh.displacement || '')).toLowerCase();
    var disp = (e.match(/(\d\.\d)\s*l?/) || [])[1];
    if (/ford|lincoln|mercury|international|navistar/.test(mk)) {
      if (disp === '6.0' || disp === '6.4' || disp === '7.3') return { cyl: 8, order: [1, 2, 7, 3, 4, 5, 6, 8], why: 'Ford ' + disp + 'L Power Stroke firing order' };
      if (disp === '4.5') return { cyl: 6, order: [1, 2, 5, 6, 3, 4], why: 'Ford 4.5L Power Stroke firing order' };
      if (disp === '6.7') return { cyl: 8, order: [1, 3, 7, 2, 6, 5, 4, 8], why: 'Ford 6.7L Power Stroke firing order' };
      if (disp === '5.0' && /coyote|dohc|32v|5\.0/.test(e)) return { cyl: 8, order: [1, 5, 4, 8, 6, 3, 7, 2], why: 'Ford 5.0L Coyote firing order' };
      if (disp === '4.6' || disp === '5.4' || disp === '6.8') return { cyl: disp === '6.8' ? 10 : 8, order: disp === '6.8' ? [1, 6, 5, 10, 2, 7, 3, 8, 4, 9] : [1, 3, 7, 2, 6, 5, 4, 8], why: 'Ford modular ' + disp + 'L firing order' };
      return null; // a Ford we don't know: ask, never fall back to the GM order
    }
    if (/chevrolet|gmc|cadillac|buick|pontiac/.test(mk) && /(4\.8|5\.3|5\.7|6\.0|6\.2|6\.6|7\.4|8\.1)/.test(e)) return { cyl: 8, order: [1, 8, 7, 2, 6, 5, 4, 3], why: 'GM Gen III–V V8 firing order' };
    return null;
  }
  function isPowerStroke(veh) { veh = veh || {}; var mk = String(veh.make || '').toLowerCase(), e = String((veh.engine || '') + ' ' + (veh.model || '') + ' ' + (veh.displacement || '')).toLowerCase(), d = (e.match(/(\d\.\d)/) || [])[1]; return /ford|international|navistar/.test(mk) && (d === '6.0' || d === '6.4' || d === '4.5') ? d : null; }
  /* ---------- change 29 + 30: Cam-to-Crank cleanup and VVT gating ---------- */
  // groups: CKP.analyze cams[k].groups ({type, n, med, spread, items}); vvt {on, range:[lo,hi] crank° of movement, or null = observed}
  function camSummary(groups, vvt, opt) {
    opt = opt || {}; vvt = vvt || {}; var MOVE = isFinite(opt.moveDeg) ? opt.moveDeg : 2;
    var shown = groups.filter(function (g) { return g.n >= 3; }), hidden = groups.filter(function (g) { return g.n < 3; });
    shown.forEach(function (g) {
      var half = g.spread / 2; g.jitter = half;
      if (vvt.on) {
        var rg = vvt.range && isFinite(vvt.range[0]) && isFinite(vvt.range[1]) ? vvt.range : null, outside = rg ? g.spread > (rg[1] - rg[0]) + 1e-9 : false;
        var park = isFinite(g.late) && isFinite(g.early) ? Math.abs(g.late - g.early) : NaN, noPark = isFinite(park) && opt.idleEnd && park > MOVE;
        g.status = outside ? 'flag' : noPark ? 'flag' : 'vvt';
        g.statusText = outside ? 'Cam moved ' + g.spread.toFixed(1) + '° — more than the ' + (rg[1] - rg[0]).toFixed(1) + '° VVT range' : noPark ? 'Cam did not return to park at idle (' + park.toFixed(1) + '° off)' : 'VVT moving ' + g.spread.toFixed(1) + '°, normal';
      } else {
        g.status = half > MOVE ? 'moving' : 'steady';
        g.statusText = half > MOVE ? 'Moving ±' + half.toFixed(1) + '°' : 'Steady (jitter ±' + half.toFixed(1) + '°)';
      }
    });
    var fallN = shown.filter(function (g) { return g.type === 'fall'; }).length;
    return { shown: shown, hidden: hidden, hiddenText: hidden.length ? hidden.length + ' stray edge' + (hidden.length > 1 ? 's' : '') + ' hidden' : '', edgesPer720: fallN, spacing: spacing(shown.filter(function (g) { return g.type === 'fall'; }).map(function (g) { return g.med; })) };
  }
  function spacing(meds) { var s = meds.slice().sort(function (a, b) { return a - b; }), d = []; for (var i = 0; i < s.length; i++) d.push(mod((i + 1 < s.length ? s[i + 1] : s[0] + 720) - s[i], 720) || (s.length === 1 ? 720 : 0)); return d; }
  /* ---------- change 37: Rotation Overlay & Sync Drift over the WHOLE capture ---------- */
  // groups: all cam edge groups of one cam channel (whole capture), pitch: crank °/tooth, vvt: {on, range}, speed: {times[], rpm[]} per tooth
  function rotAnalyze(groups, pitch, vvt, speed, opt) {
    opt = opt || {}; vvt = vvt || {}; var good = pitch / 2;
    var real = groups.slice().sort(function (a, b) { return b.n - a.n; })[0] || null, strays = groups.filter(function (g) { return g !== real && g.n < 3; });
    var out = { real: real, strays: strays, strayText: strays.length ? strays.length + ' stray edge' + (strays.length > 1 ? 's' : '') + ' hidden (seen fewer than 3 times)' : '', good: good, rotations: [], status: 'none' };
    if (!real) { out.status = 'none'; out.statusText = 'No cam edges found on this channel'; return out; }
    var items = real.items.slice().sort(function (a, b) { return a.t - b.t; }), degs = items.map(function (e) { return isFinite(e.cu) ? e.cu : e.c; });
    // unwrap around the median so 719° and 1° are neighbours
    var m0 = median(degs); degs = degs.map(function (d) { return d - 720 * Math.round((d - m0) / 720); });
    var rg0 = vvt.on && vvt.range && isFinite(vvt.range[0]) && isFinite(vvt.range[1]) ? vvt.range : null;
    // VVT off: deviations from the typical (median) position. VVT on: measured from the park position (the most retarded edge seen)
    var ref = rg0 ? Math.min.apply(null, degs) : median(degs);
    items.forEach(function (e, k) { var dev = degs[k] - ref; out.rotations.push({ i: k + 1, t: e.t, deg: degs[k], dev: dev, cond: condAt(speed, e.t) }); });
    var n = out.rotations.length, devs = out.rotations.map(function (r) { return r.dev; }), mx = Math.max.apply(null, devs.map(Math.abs).concat([0]));
    var lo = Math.min.apply(null, devs.concat([0])), hi = Math.max.apply(null, devs.concat([0])), wob = median(devs.map(Math.abs));
    out.n = n; out.swing = hi - lo; out.maxDev = mx; out.wobble = wob; out.swingTeeth = (hi - lo) / pitch;
    var rg = vvt.on && vvt.range && isFinite(vvt.range[0]) && isFinite(vvt.range[1]) ? vvt.range : null;
    out.rotations.forEach(function (r) {
      if (vvt.on) { r.inRange = rg ? r.dev >= -good && r.dev <= (rg[1] - rg[0]) + good : true; r.moved = !r.inRange; }
      else { r.inRange = Math.abs(r.dev) <= good; r.moved = !r.inRange; }
    });
    out.moved = out.rotations.filter(function (r) { return r.moved; });
    if (n < 3) { out.status = 'few'; out.statusText = 'Not enough rotations (' + n + ' of 3 needed)'; out.verdict = null; return out; }
    if (vvt.on) {
      if (out.moved.length) { out.status = 'drift'; out.statusText = 'Drifting — cam moved ' + mx.toFixed(1) + '°, outside the ' + (rg[1] - rg[0]).toFixed(0) + '° VVT range'; }
      else if (out.swing > 2 * good) { out.status = 'vvt'; out.statusText = 'VVT moving ' + out.swing.toFixed(1) + '° (expected)'; }
      else { out.status = 'locked'; out.statusText = 'Locked ±' + (out.swing / 2).toFixed(1) + '°'; }
    } else {
      if (out.moved.length) { out.status = 'drift'; out.statusText = 'Drifting ' + mx.toFixed(1) + '° (' + (mx / pitch).toFixed(2) + ' tooth) — ' + out.moved.length + ' of ' + n + ' rotations moved'; }
      else { out.status = 'locked'; out.statusText = 'Locked ±' + (out.swing / 2).toFixed(1) + '°'; }
    }
    out.verdict = out.status; return out;
  }
  // engine condition at a time (context shading only — nothing is filtered by it)
  function condAt(speed, t) {
    if (!speed || !speed.times || !speed.times.length) return '';
    var T = speed.times, R = speed.rpm, lo = 0, hi = T.length; while (lo < hi) { var md = (lo + hi) >> 1; if (T[md] < t) lo = md + 1; else hi = md; }
    var k = Math.min(T.length - 1, lo), r = R[k], idle = speed.idle || median(R), dr = speed.slope ? speed.slope[k] : 0;
    if (!(r > 0)) return 'stopped'; if (r < 400) return 'cranking'; if (dr > 1500) return 'snap'; if (r > 1.4 * idle) return 'rev'; return 'idle';
  }
  function condSegments(speed) { // [{t0,t1,cond}] for chart shading
    if (!speed || !speed.times || speed.times.length < 2) return []; var segs = [], T = speed.times, cur = null;
    for (var k = 0; k < T.length; k += Math.max(1, Math.floor(T.length / 2000))) { var c = condAt(speed, T[k]); if (!cur || cur.cond !== c) { if (cur) cur.t1 = T[k]; cur = { t0: T[k], t1: T[k], cond: c }; segs.push(cur); } }
    if (cur) cur.t1 = T[T.length - 1]; return segs.filter(function (s) { return s.t1 - s.t0 > 0.05; });
  }
  function speedSeries(res) { // per-tooth times / rpm / slope (RPM/s, smoothed over ~1 rev) from a CKP.analyze result
    if (!res || !res.tF) return null; var T = res.tF, R = res.rpmF, n = T.length, sl = new Float64Array(n), w = res.wheel ? res.wheel.teeth : 60;
    for (var i = 0; i < n; i++) { var a = Math.max(1, i - w), b = Math.min(n - 1, i + w); sl[i] = T[b] > T[a] ? (R[b] - R[a]) / (T[b] - T[a]) : 0; }
    return { times: T, rpm: R, slope: sl, idle: res.speed ? res.speed.idleMedian : NaN };
  }
  function buildPairs(roles) { // change 37(6): crank → each cam, plus cam → cam when there are two banks
    var L = function (i) { return String.fromCharCode(65 + i); }, ck = roles.indexOf('CKP'), cams = [], pairs = [];
    roles.forEach(function (r, i) { if (/CMP/.test(r)) cams.push(i); });
    if (ck >= 0) cams.forEach(function (c) { pairs.push({ a: ck, b: c, label: 'Crank \u2192 ' + (SHORT[roles[c]] || roles[c]) + (roles[c] === 'Single CMP' ? '' : ''), kind: 'crank-cam' }); });
    var b1 = roles.indexOf('Bank 1 Intake CMP'), b2 = roles.indexOf('Bank 2 Intake CMP'), e1 = roles.indexOf('Bank 1 Exhaust CMP'), e2 = roles.indexOf('Bank 2 Exhaust CMP');
    if (b1 >= 0 && b2 >= 0) pairs.push({ a: b1, b: b2, label: 'Bank 1 Intake \u2192 Bank 2 Intake', kind: 'cam-cam' });
    else if (e1 >= 0 && e2 >= 0) pairs.push({ a: e1, b: e2, label: 'Bank 1 Exhaust \u2192 Bank 2 Exhaust', kind: 'cam-cam' });
    return pairs.slice(0, 4);
  }
  /* ---------- change 38: why a Power Balance bar has no number ---------- */
  // ctx: {anchorOk, anchorSrc, syncMode, events (all TDC events), window:{t0,t1,none,note}, stats (cylStats result), cyl, order, rejectedTeeth: [tooth idx], model}
  function pbReasons(ctx) {
    var out = {}, st = ctx.stats, order = ctx.order || [], cyl = ctx.cyl;
    function put(c, why, where, fix) { out[c] = { text: 'No data: ' + why + ' ' + where, why: why, where: where, fix: fix || null }; }
    var all = order.length ? order : (st && st.perCyl ? st.perCyl.map(function (p) { return p.cyl; }) : []);
    if (!ctx.anchorOk) {
      var fix = ctx.syncMode === 'fire' ? { label: 'Set Firing Sync', act: 'firing-sync' } : ctx.syncMode === 'cam' ? { label: 'Pick a cam edge', act: 'cam-edge' } : { label: 'Enter TDC angle', act: 'manual-tdc' };
      all.forEach(function (c) { put(c, 'the app doesn\u2019t know where cylinder 1 is yet.', 'It needs a Firing Sync channel, a cam edge, or a TDC angle.', fix); }); return out;
    }
    if (order.length && cyl && order.length !== cyl) { all.forEach(function (c) { put(c, 'the firing order lists ' + order.length + ' cylinders but the engine is set to ' + cyl + '.', 'The cylinder number comes from the firing order, so fix the firing order or the cylinder count.', { label: 'Edit firing order', act: 'firing-order' }); }); return out; }
    if (ctx.window && ctx.window.none) { all.forEach(function (c) { put(c, 'the engine wasn\u2019t turning steadily in the part being measured.', 'Readings come from TDC events in a steady stretch of the crank signal; ' + (ctx.window.note || 'set the start time of a steady stretch.'), { label: 'Set steady window', act: 'steady' }); }); return out; }
    (st && st.perCyl || []).forEach(function (p) {
      if (p.n >= 3 && isFinite(p.value)) return;
      var evs = (ctx.events || []).filter(function (e) { return e.cyl === p.cyl; });
      var badNear = [], rej = (ctx.rejectedTeeth || []);
      evs.forEach(function (e) { rej.forEach(function (u) { var tooth = (ctx.model ? ctx.model.g0 : 0) + u; if (Math.abs(tooth - e.g) <= 15) badNear.push(Math.round(mod(tooth, ctx.teeth || 60)) + 1); }); });
      if (!evs.length) put(p.cyl, 'there was no TDC event for cylinder ' + p.cyl + ' in the measured window.', 'TDC events are placed every ' + (cyl ? (720 / cyl).toFixed(0) : '?') + '° of crank from cylinder 1; the steady window may be too short or after the stall.', { label: 'Set steady window', act: 'steady' });
      else if (!isFinite(p.value) && badNear.length) { var u = badNear.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; }); put(p.cyl, 'crank speed wasn\u2019t captured cleanly on teeth ' + u[0] + (u.length > 1 ? '\u2013' + u[u.length - 1] : '') + ' near this cylinder\u2019s TDC.', 'The reading comes from the crank sensor teeth around TDC; check the CKP signal (noise, weak teeth).', null); }
      else if (p.n < 3) put(p.cyl, 'only ' + p.n + ' ' + (ctx.mode === 'cranking' ? 'compression' : 'power') + ' event' + (p.n === 1 ? '' : 's') + ' for cylinder ' + p.cyl + ', needs 3+.', 'Each event is one TDC in the steady window; capture a longer stretch of ' + (ctx.mode === 'cranking' ? 'cranking' : 'running') + '.', { label: 'Set steady window', act: 'steady' });
      else put(p.cyl, 'the crank speed around cylinder ' + p.cyl + '\u2019s TDC could not be measured.', 'It comes from the crank sensor teeth in the 90° around TDC.', null);
    });
    return out;
  }
  /* ---------- memory monitor (web only): one 4 GB threshold, one prompt per session ---------- */
  var MEM = { LIMIT_GB: 4, NEAR_FRAC: 0.8 };
  function memDecide(st, gb, now) { // st: {prompted, ignored} → {level:'ok'|'near'|'over', prompt:boolean}
    var level = gb >= MEM.LIMIT_GB ? 'over' : gb >= MEM.LIMIT_GB * MEM.NEAR_FRAC ? 'near' : 'ok', prompt = level === 'over' && !st.ignored && !st.prompted;
    return { level: level, prompt: prompt };
  }
  root.DTA = { ROLES: ROLES, ROLE_LABEL: ROLE_LABEL, SHORT: SHORT, migrateRoles: migrateRoles, assignRole: assignRole, suggestRoles: suggestRoles, roleStatus: roleStatus, firingOrderFor: firingOrderFor, isPowerStroke: isPowerStroke,
    camSummary: camSummary, rotAnalyze: rotAnalyze, condAt: condAt, condSegments: condSegments, speedSeries: speedSeries, buildPairs: buildPairs, pbReasons: pbReasons, MEM: MEM, memDecide: memDecide, median: median };
})(typeof window !== 'undefined' ? window : globalThis);
