/* OnsitePASS Scope Analyzer — unified Math Channels builder (used on every tab).
 * Simple labelled row (First PID/Ch · math symbol · Second PID/Ch) + "+ Add term" chaining + r window
 * (only for rolling correlation, default 1 s) + output smoothing + an "Advanced…" clickable visual formula
 * builder (operator keys + clickable channel chips that can be reused any number of times).
 * Produces plain expression text for the CSP-safe WS.parse / WS.evaluate parser — no dynamic code evaluation. */
(function (root) {
  'use strict';
  var OPS = [['-', '−', 'A − B'], ['+', '+', 'A + B'], ['*', '×', 'A × B'], ['/', '÷', 'A ÷ B'], ['absdiff', '|−|', '|A − B|'], ['deriv', 'd/dt', 'dA/dt (First only)'], ['integ', '∫ dt', '∫A dt (First only)'], ['corr', 'r', 'rolling correlation r(A, B)'], ['zdiff', 'z−z', 'z(A) − z(B)']];
  var CHAIN = [['-', '−'], ['+', '+'], ['*', '×'], ['/', '÷']];
  var SMOOTH = [0, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]; // moving-average window, ms
  var KEYS = [['+', ' + '], ['−', ' - '], ['×', ' * '], ['÷', ' / '], ['(', '('], [')', ')'], ['^', '^'], [',', ', '], ['abs(', 'abs('], ['ddt(', 'ddt('], ['integ(', 'integ('], ['movavg(', 'movavg('], ['sqrt(', 'sqrt('], ['min(', 'min('], ['max(', 'max('], ['corr(', 'corr('], ['zscore(', 'zscore(']];
  var KEY_TIPS = { '+': 'Add: A + B. Example: A + B', '−': 'Subtract: A − B. Example: A - B', '×': 'Multiply: A × B (or by a number). Example: A * 2', '÷': 'Divide: A ÷ B. Example: A / B', '(': 'Open a bracket to group part of the formula. Example: (A + B) * 2', ')': 'Close a bracket. Every ( needs a matching )', '^': 'Power. Example: A^2 squares A', ',': 'Separates the inputs of a function. Example: movavg(A, 5)', 'pi': 'The number π (3.14159…). Example: A * 2 * pi', '>': 'Compare: gives 1 where A is greater than B, otherwise 0. Example: A > 2.5', '<': 'Compare: gives 1 where A is less than B, otherwise 0. Example: A < 1', '>=': 'Compare: 1 where A is greater than or equal to B. Example: A >= 2.5', '<=': 'Compare: 1 where A is less than or equal to B. Example: A <= 2.5' };
  var EXTRA_KEYS = [
    ['Math', [['log10(', 'log10('], ['ln(', 'ln('], ['exp(', 'exp('], ['sin(', 'sin('], ['cos(', 'cos('], ['pi', 'pi'], ['clamp(', 'clamp('], ['gain(', 'gain('], ['offset(', 'offset(']]],
    ['Smooth / filter', [['rms(', 'rms('], ['median(', 'median('], ['lowpass(', 'lowpass('], ['highpass(', 'highpass('], ['envelope(', 'envelope('], ['peakhold(', 'peakhold(']]],
    ['Compare / logic', [['>', ' > '], ['<', ' < '], ['>=', ' >= '], ['<=', ' <= '], ['if(', 'if('], ['and(', 'and('], ['or(', 'or('], ['not(', 'not(']]],
    ['Time / edge signals', [['shift(', 'shift('], ['freq(', 'freq('], ['rpm(', 'rpm('], ['period(', 'period('], ['duty(', 'duty(']]]
  ];
  var KEY_GROUP_AT = {}; // key index -> group label shown before it
  KEY_GROUP_AT[0] = 'Basics'; KEY_GROUP_AT[8] = 'Common functions';
  EXTRA_KEYS.forEach(function (g) { KEY_GROUP_AT[KEYS.length] = g[0]; g[1].forEach(function (k) { KEYS.push(k); }); });
  function fnOf(label) { var m = /^([a-z0-9_]+)\($/i.exec(label); return m ? m[1] : null; }
  function keyTip(k) { var f = fnOf(k[0]), W = root.WS, d = f && W && W.FNS && W.FNS[f]; return d ? d[2] + ' — ' + d[3] + ' Example: ' + d[4] : (KEY_TIPS[k[0]] || k[0]); }
  /* "Common formulas": plain-English label, formula (A = first channel, B = second channel), note */
  var COMMON = [
    ['A minus B', 'A - B', 'Difference between two channels.'],
    ['A plus B', 'A + B', 'Sum of two channels.'],
    ['Rate of change of A', 'ddt(A, 1)', 'How fast A changes per second (smoothed over 1 ms).'],
    ['Smooth A (10 ms moving average)', 'movavg(A, 10)', 'Removes noise; increase the milliseconds for more smoothing.'],
    ['Remove spikes from A (median 2 ms)', 'median(A, 2)', 'Median filter keeps edges but kills single-sample spikes.'],
    ['RMS of A (10 ms)', 'rms(A, 10)', 'Effective (RMS) value over a sliding window.'],
    ['Remove DC offset from A', 'A - movavg(A, 1000)', 'Subtracts the 1-second average so A swings around zero.'],
    ['Low-pass A at 500 Hz', 'lowpass(A, 500)', 'Keeps slow changes, removes fast noise.'],
    ['High-pass A at 20 Hz', 'highpass(A, 20)', 'Removes drift and DC.'],
    ['Outline (envelope) of A', 'envelope(A, 5)', 'Amplitude outline of an oscillating signal.'],
    ['Peak hold of A (100 ms)', 'peakhold(A, 100)', 'Holds the highest recent value.'],
    ['Volts to psi: (A − 0.5) × k', '(A - 0.5) * 25', 'For a 0.5–4.5 V, 100 psi sensor k = 25. Change 25 to your sensor’s psi per volt.'],
    ['Scale and offset A: A × k + c', 'offset(gain(A, 2), 0.5)', 'Change 2 (scale) and 0.5 (offset) to suit.'],
    ['CKP RPM (60-2 wheel)', 'rpm(A, 58)', 'A = crank signal. 58 rising edges per revolution on a 60-2 wheel.'],
    ['Frequency of A (Hz)', 'freq(A)', 'Measured between rising crossings.'],
    ['Period of A (ms)', 'period(A) * 1000', 'Time between rising crossings.'],
    ['Duty cycle of A (%)', 'duty(A)', 'How long A is high within each cycle.'],
    ['Pulse width of A (ms)', 'pw(A)', 'Width of each high pulse, e.g. an injector.'],
    ['A above 2.5 (0/1 digital)', 'A > 2.5', 'Turns an analog signal into a 0/1 digital signal. Change 2.5 to the threshold.'],
    ['Use A only while B is high', 'if(B > 2.5, A, 0)', 'Gating: A where B is above 2.5, otherwise 0.'],
    ['Limit A between 0 and 5', 'clamp(A, 0, 5)', 'Anything below 0 becomes 0, anything above 5 becomes 5.'],
    ['Delay A by 2 ms', 'shift(A, 2)', 'Moves A later in time; use a negative number to move it earlier.'],
    ['Length of A and B: sqrt(A² + B²)', 'sqrt(A^2 + B^2)', 'Combines two signals into one magnitude.'],
    ['How closely A and B move together', 'corr(A, B, 1000)', 'Rolling correlation over 1 second (−1 to +1).']
  ];
  var CMP_WORD = { '>': 'is greater than', '<': 'is less than', '>=': 'is at least', '<=': 'is at most', '==': 'equals', '!=': 'is not equal to' };
  function nfmt(v) { return String(+(+v).toPrecision(6)); }
  function lev(a, b) { var m = a.length, n = b.length, d = [], i, j; for (i = 0; i <= m; i++) { d[i] = [i]; } for (j = 1; j <= n; j++) d[0][j] = j; for (i = 1; i <= m; i++) for (j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
  function closest(name, list) { var best = null, bd = 99; list.forEach(function (x) { var d = lev(name.toLowerCase(), x.toLowerCase()); if (d < bd) { bd = d; best = x; } }); return bd <= (name.length >= 6 ? 2 : 1) ? best : null; }
  function isCmp(a) { return a && CMP_WORD[a.op] !== undefined; }
  /* plain-English reading of a parsed formula */
  function explain(a, top) {
    if (a.num !== undefined) return nfmt(a.num);
    if (a.id !== undefined) return a.id;
    if (a.op === 'neg') return 'minus ' + wrapE(a.a);
    if (a.op) {
      if (isCmp(a)) { var c = explain(a.a) + ' ' + CMP_WORD[a.op] + ' ' + explain(a.b); return top ? '1 where ' + c + ', otherwise 0 (a 0/1 digital signal)' : c; }
      var w = { '+': 'plus', '-': 'minus', '*': 'times', '/': 'divided by', '^': 'to the power' }[a.op];
      return wrapE(a.a) + ' ' + w + ' ' + wrapE(a.b);
    }
    var W = root.WS, d = W && W.FNS && W.FNS[a.fn], args = a.args.map(function (x) { return explain(x); });
    if (!d) return a.fn + '(' + args.join(', ') + ')';
    return d[5].replace(/\{(\d)\}/g, function (_, i) { return args[+i] !== undefined ? args[+i] : '?'; });
  }
  function wrapE(a) { var t = explain(a); return (a.op && a.op !== 'neg') || a.fn ? '(' + t + ')' : t; }
  function friendlyParse(msg, src) {
    var m;
    if ((m = /^Unexpected character "(.*)" at (\d+)/.exec(msg))) return 'The character “' + m[1] + '” (position ' + m[2] + ') can’t be used in a formula. Use numbers, channel names, function names and + − × ÷ ^ ( ) , > < >= <= ==.';
    if (/^Use ==/.test(msg) || /^Use !=/.test(msg)) return msg + '.';
    if (/^Expected "\)"/.test(msg)) return /at end/.test(msg) ? 'A bracket “(” is never closed — add a “)” at the end.' : 'A “)” is missing, or two values are next to each other without an operator (+ − × ÷) or comma between them.';
    if (/^Expected/.test(msg)) return 'The formula is incomplete (' + msg.replace(/^Expected /, 'expected ') + ').';
    if (/^Unexpected end/.test(msg)) return 'The formula ends too early — it needs a value after the last operator or comma.';
    if ((m = /^Unexpected "(.*)"/.exec(msg))) { if (m[1] === ')') return 'There is an extra “)” — every “)” needs a matching “(”.'; if (m[1] === ',') return 'A comma can only go between the inputs of a function, e.g. movavg(A, 5).'; return 'Unexpected “' + m[1] + '” — put an operator (+ − × ÷) or a comma between values, or check the spelling.'; }
    return msg;
  }
  /* check(expr, opts{ids:[...], extra:[...]}) -> { ok, empty, error, say, used:[ids] } — never throws */
  function check(expr, opts) {
    opts = opts || {}; var W = root.WS; expr = String(expr || '');
    if (!expr.trim()) return { ok: false, empty: true, say: 'Type a formula, pick a “Common formula”, or click keys and channel chips to build one.' };
    if (!W) return { ok: true, say: '' };
    var ast; try { ast = W.parse(expr); } catch (e) { return { ok: false, error: friendlyParse(e.message || String(e), expr) }; }
    var ids = (opts.ids || []).slice(), known = {}, extra = ['pi', 'e'].concat(opts.extra || []), err = null, used = [], FN = W.FNS || {}, fnames = Object.keys(FN);
    ids.concat(extra).forEach(function (i) { known[i.toLowerCase()] = 1; });
    (function walk(a) {
      if (err || !a) return;
      if (a.id !== undefined) { if (used.indexOf(a.id) < 0) used.push(a.id); if (opts.ids && !known[a.id.toLowerCase()]) { var near = closest(a.id, ids); err = '“' + a.id + '” isn’t one of your channels' + (near ? ' — did you mean ' + near + '?' : '.') + ' Click a channel chip to insert one (' + ids.slice(0, 8).join(', ') + (ids.length > 8 ? ', …' : '') + ').'; } return; }
      if (a.fn !== undefined) {
        var d = FN[a.fn];
        if (!d) { var nf = closest(a.fn, fnames); err = 'There is no function called ' + a.fn + '()' + (nf ? ' — did you mean ' + nf + '()?' : '.') + ' Use the keys below to see what is available.'; return; }
        if (a.args.length < d[0] || a.args.length > d[1]) { err = d[2].split('(')[0] + '() needs ' + (d[0] === d[1] ? d[0] : d[0] + (d[1] >= 99 ? ' or more' : ' to ' + d[1])) + ' input' + (d[1] === 1 ? '' : 's') + ' but you gave ' + a.args.length + '. Use ' + d[2] + ', for example ' + d[4] + '.'; return; }
        a.args.forEach(walk); return;
      }
      if (a.a) walk(a.a); if (a.b) walk(a.b);
    })(ast);
    if (err) return { ok: false, error: err, used: used };
    return { ok: true, say: 'Result = ' + explain(ast, true) + '.', used: used, ast: ast };
  }
  var SYM = {}; OPS.forEach(function (o) { SYM[o[0]] = o[1]; });
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function num(v) { return +(+v).toPrecision(6); }
  function exprOf(sp) {
    var A = sp.a, B = sp.b, e;
    switch (sp.op) {
      case 'deriv': e = 'ddt(' + A + ')'; break;
      case 'integ': e = 'integ(' + A + ')'; break;
      case 'absdiff': e = 'abs(' + A + ' - ' + B + ')'; break;
      case 'corr': e = 'corr(' + A + ', ' + B + ', ' + num((sp.win > 0 ? sp.win : 1) * 1000) + ')'; break;
      case 'zdiff': e = 'zscore(' + A + ') - zscore(' + B + ')'; break;
      default: e = A + ' ' + sp.op + ' ' + B;
    }
    (sp.terms || []).forEach(function (t) { if (t.v) e = '(' + e + ') ' + t.op + ' ' + t.v; });
    if (sp.smooth > 0) e = 'movavg(' + e + ', ' + sp.smooth + ')';
    return e;
  }
  function labelOf(sp) {
    var A = sp.a, B = sp.b, s;
    switch (sp.op) { case 'deriv': s = 'd' + A + '/dt'; break; case 'integ': s = '∫' + A + ' dt'; break; case 'absdiff': s = '|' + A + ' − ' + B + '|'; break; case 'corr': s = 'r(' + A + ', ' + B + ', ' + num(sp.win || 1) + ' s)'; break; case 'zdiff': s = 'z(' + A + ') − z(' + B + ')'; break; default: s = A + ' ' + SYM[sp.op] + ' ' + B; }
    (sp.terms || []).forEach(function (t) { if (t.v) s = '(' + s + ') ' + SYM[t.op] + ' ' + t.v; });
    if (sp.smooth > 0) s += ' · smoothed ' + sp.smooth + ' ms';
    return s;
  }
  /* o: { ids:{key:id}, data:{key:data-cs value}, what:'PID'|'Ch'|'Signal', getVars:fn->[{id,label}], onSimple(spec), onExpr(name, expr) (optional),
          exprPlaceholder, prefix (for generated ids) } — keys: preset name a op b win add adv expr addX err */
  function create(host, o) {
    o = o || {}; var what = o.what || 'Ch', P = o.prefix || ('mb' + (create.n = (create.n || 0) + 1));
    function at(k) { var a = ' data-mbk="' + k + '"'; if (o.ids && o.ids[k]) a += ' id="' + o.ids[k] + '"'; else a += ' id="' + P + '_' + k + '"'; if (o.data && o.data[k]) a += ' data-cs="' + o.data[k] + '"'; return a; }
    host.classList.add('mb');
    host.innerHTML =
      '<div class="mb-l"><label for="' + ((o.ids && o.ids.preset) || P + '_preset') + '">Preset</label><select' + at('preset') + ' class="mb-w"></select></div>' +
      '<div class="mb-l"><label for="' + ((o.ids && o.ids.name) || P + '_name') + '">Name</label><input' + at('name') + ' class="mb-w" placeholder="e.g. M1 (optional)"></div>' +
      '<div class="mb-grid"><div class="mb-c"><label>First ' + what + '</label><select' + at('a') + '></select></div>' +
      '<div class="mb-c mb-op"><label>Math</label><select' + at('op') + ' title="Math symbol">' + OPS.map(function (x) { return '<option value="' + x[0] + '" title="' + esc(x[2]) + '">' + x[1] + '</option>'; }).join('') + '</select></div>' +
      '<div class="mb-c" data-mb="bcell"><label>Second ' + what + '</label><select' + at('b') + '></select></div></div>' +
      '<div data-mb="terms"></div>' +
      '<div class="mb-row"><button type="button" data-mb="addterm" title="Chain another (symbol + ' + what + ') pair, e.g. for VE formulas">+ Add term</button></div>' +
      '<div class="mb-row hide" data-mb="winrow"><label>r window</label><input type="number"' + at('win') + ' value="1" step="0.1" min="0.05" style="width:64px"><span class="hint">s (rolling correlation)</span></div>' +
      '<div class="mb-row"><label title="Moving-average smoothing applied to the math output">Smoothing</label><input type="range" data-mb="sm" min="0" max="' + (SMOOTH.length - 1) + '" step="1" value="0"><span class="hint" data-mb="smv" style="min-width:52px">off</span></div>' +
      '<div class="mb-row"><button type="button"' + at('add') + ' class="pri mb-pri">Add</button><button type="button"' + at('adv') + ' data-mb="adv" aria-expanded="false">Advanced…</button>' + (o.preview ? '<button type="button"' + at('prev') + ' title="Compute the formula above and show a small picture of the result without adding it">Preview</button>' : '') + '</div>' +
      '<div class="mb-adv hide" data-mb="advp"><div class="mb-l"><label>Formula</label><input' + at('expr') + ' class="mb-w mb-expr" placeholder="' + esc(o.exprPlaceholder || 'e.g. (A + B) * 2') + '"></div>' +
      '<div class="mb-l"><label for="' + ((o.ids && o.ids.common) || P + '_common') + '">Common formulas</label><select' + at('common') + ' class="mb-w" title="Pick a ready-made formula in plain English; it fills the Formula box using your first (and second) channel"></select></div>' +
      '<div class="mb-keys" data-mb="keys"><button type="button" data-mbkey="bs" title="Backspace: delete the last piece">⌫</button><button type="button" data-mbkey="clr" title="Clear the whole formula">Clear</button>' + KEYS.map(function (k, i) { return (KEY_GROUP_AT[i] ? '<span class="mb-kg">' + esc(KEY_GROUP_AT[i]) + '</span>' : '') + '<button type="button" data-mbkey="' + i + '" title="' + esc(keyTip(k)) + '">' + esc(k[0]) + '</button>'; }).join('') + '</div>' +
      '<div class="mb-help" data-mb="keyhelp" aria-live="polite">Hover or focus a key to see what it does, with an example.</div>' +
      '<div' + at('mean') + ' class="mb-mean" data-mb="mean" aria-live="polite"></div>' +
      '<div class="mb-l"><label>' + what + 's — click to insert (reuse as often as needed)</label><div class="mb-chips" data-mb="chips"></div></div>' +
      '<div class="mb-row"><button type="button"' + at('addX') + ' class="pri mb-pri">Add formula</button>' + (o.preview ? '<button type="button"' + at('prevX') + ' title="Compute this formula and show a small picture of the result without adding it">Preview</button>' : '') + '</div></div>' +
      (o.preview ? '<div class="mb-prev hide" data-mb="prevbox"><div class="mb-prevh" data-mb="prevh"></div><canvas data-mb="pcv" width="360" height="84"></canvas><div class="hint" data-mb="prevs"></div></div>' : '') +
      '<div' + at('err') + ' class="note warn hide"></div>';
    function q(k) { return host.querySelector('[data-mbk="' + k + '"]'); }
    function m(k) { return host.querySelector('[data-mb="' + k + '"]'); }
    var terms = [];
    function vars() { var v = o.getVars ? o.getVars() : []; return v || []; }
    function opts(sel, vs, keep, dflt) { sel.innerHTML = vs.map(function (v) { return '<option value="' + esc(v.id) + '" title="' + esc(v.label || v.id) + '">' + esc(v.id) + '</option>'; }).join(''); var ok = vs.some(function (v) { return v.id === keep; }); sel.value = ok ? keep : (dflt !== undefined && vs[dflt] ? vs[dflt].id : (vs[0] ? vs[0].id : '')); }
    function renderTerms() {
      var vs = vars();
      m('terms').innerHTML = terms.map(function (t, i) { return '<div class="mb-term" data-ti="' + i + '"><div class="mb-c mb-op"><label>Then</label><select data-tk="op">' + CHAIN.map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === t.op ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></div><div class="mb-c"><label>' + what + ' ' + (i + 3) + '</label><select data-tk="v"></select></div><button type="button" data-tx="' + i + '" title="Remove term">×</button></div>'; }).join('');
      Array.prototype.forEach.call(m('terms').querySelectorAll('select[data-tk="v"]'), function (s, i) { opts(s, vs, terms[i].v, Math.min(vs.length - 1, i + 2)); terms[i].v = s.value; });
    }
    function renderChips() { m('chips').innerHTML = vars().map(function (v) { return '<button type="button" class="mb-chip" data-chip="' + esc(v.id) + '" title="' + esc(v.label || v.id) + '">' + esc(v.id) + '</button>'; }).join('') || '<span class="hint">Load data first.</span>'; }
    function sync() { var op = q('op').value, unary = op === 'deriv' || op === 'integ'; m('bcell').classList.toggle('mb-dis', unary); q('b').disabled = unary; m('winrow').classList.toggle('hide', op !== 'corr'); }
    function refresh() { var vs = vars(); opts(q('a'), vs, q('a').value, 0); var bk = q('b')._touched || q('b').value !== q('a').value ? q('b').value : null; opts(q('b'), vs, bk, Math.min(1, vs.length - 1)); renderTerms(); renderChips(); sync(); liveCheck(); }
    function pos(e) { return e._pos !== undefined && e._val === e.value ? Math.min(e._pos, e.value.length) : e.value.length; }
    function setPos(e, p) { e._pos = p; e._val = e.value; try { e.focus(); e.setSelectionRange(p, p); } catch (x) { } }
    function ids() { return vars().map(function (v) { return v.id; }); }
    function liveCheck() { var e = m('mean'), r = check(q('expr').value, { ids: ids(), extra: o.extraIds }); e.className = 'mb-mean' + (r.empty ? ' mb-empty' : r.ok ? ' mb-ok' : ' mb-bad'); e.textContent = r.empty ? r.say : r.ok ? r.say : '⚠ ' + r.error; return r; }
    function insert(txt) { var e = q('expr'), s = pos(e), v = e.value; e.value = v.slice(0, s) + txt + v.slice(s); setPos(e, s + txt.length); liveCheck(); }
    function backspace0() { var e = q('expr'), p = pos(e), r = e.value.slice(0, p).replace(/\s+$/, ''), mm = /([A-Za-z_][A-Za-z0-9_]*\(?|\d+(\.\d+)?|.)$/.exec(r), cut = mm ? r.length - mm[0].length : 0; e.value = r.slice(0, cut) + e.value.slice(p); setPos(e, cut); }
    function backspace() { backspace0(); liveCheck(); }
    function spec() { var si = +m('sm').value; return { name: q('name').value.trim(), a: q('a').value, op: q('op').value, b: q('b').value, terms: terms.map(function (t) { return { op: t.op, v: t.v }; }), win: +q('win').value || 1, smooth: SMOOTH[si] || 0 }; }
    function setErr(msg) { var e = q('err'); e.classList.toggle('hide', !msg); e.textContent = msg || ''; }
    function openAdv(on) { var p = m('advp'); if (on === undefined) on = p.classList.contains('hide'); p.classList.toggle('hide', !on); q('adv').classList.toggle('on', on); q('adv').setAttribute('aria-expanded', on ? 'true' : 'false'); }
    q('op').addEventListener('change', sync); q('b').addEventListener('change', function () { this._touched = true; });
    var COMMONS = COMMON.concat(o.extraCommon || []); // v2.3: a page can add its own ready-made formulas (CSV Viewer)
    var cm = q('common'); cm.innerHTML = '<option value="">— pick a ready-made formula —</option>' + COMMONS.map(function (c, i) { return '<option value="' + i + '" title="' + esc(c[1] + ' — ' + c[2]) + '">' + esc(c[0]) + '</option>'; }).join('');
    cm.addEventListener('change', function () { var c = COMMONS[+this.value]; this.value = ''; if (!c) return; var vs = vars(), a = vs[0] ? vs[0].id : 'A', b = vs[1] ? vs[1].id : a; q('expr').value = c[1].replace(/\b[AB]\b/g, function (x) { return x === 'A' ? a : b; }); openAdv(true); setPos(q('expr'), q('expr').value.length); liveCheck(); m('keyhelp').textContent = c[0] + ': ' + c[2]; });
    q('expr').addEventListener('input', liveCheck);
    host.addEventListener('mouseover', function (ev) { var t = ev.target; if (t && t.getAttribute && t.getAttribute('data-mbkey') !== null && t.title) m('keyhelp').textContent = t.title; });
    host.addEventListener('focusin', function (ev) { var t = ev.target; if (t && t.getAttribute && t.getAttribute('data-mbkey') !== null && t.title) m('keyhelp').textContent = t.title; });
    m('sm').addEventListener('input', function () { var v = SMOOTH[+this.value] || 0; m('smv').textContent = v ? v + ' ms' : 'off'; });
    ['blur', 'input', 'keyup', 'click'].forEach(function (ty) { q('expr').addEventListener(ty, function () { this._pos = this.selectionStart; this._val = this.value; }); });
    host.addEventListener('change', function (ev) { var t = ev.target, row = t.closest && t.closest('[data-ti]'); if (!row) return; var i = +row.getAttribute('data-ti'), k = t.getAttribute('data-tk'); if (k && terms[i]) terms[i][k] = t.value; });
    host.addEventListener('click', function (ev) {
      var t = ev.target, k;
      if (t.getAttribute('data-mb') === 'addterm') { var vs = vars(); terms.push({ op: '+', v: vs[Math.min(vs.length - 1, terms.length + 2)] ? vs[Math.min(vs.length - 1, terms.length + 2)].id : '' }); renderTerms(); return; }
      if ((k = t.getAttribute('data-tx')) !== null) { terms.splice(+k, 1); renderTerms(); return; }
      if (t.getAttribute('data-mb') === 'adv') { openAdv(); return; }
      if ((k = t.getAttribute('data-chip')) !== null) { var ex = q('expr'), pv = ex.value.slice(0, pos(ex)); insert((/[A-Za-z0-9_.)]$/.test(pv) ? ' ' : '') + k); return; }
      if ((k = t.getAttribute('data-mbkey')) !== null) { if (k === 'bs') backspace(); else if (k === 'clr') { q('expr').value = ''; setPos(q('expr'), 0); } else insert(KEYS[+k][1]); return; }
      if (t === q('add')) { if (!vars().length) return; setErr(''); if (o.onSimple) o.onSimple(spec(), api); return; }
      if (t === q('addX') && o.onExpr) { var x = q('expr').value.trim(); if (!x) return; setErr(''); o.onExpr(q('name').value.trim(), x, api); }
    });
    function drawPrev(res, label) {
      var box = m('prevbox'), cv = m('pcv'), y = res && res.y ? res.y : res, n = y ? y.length : 0, g = cv.getContext('2d'), W = cv.width, H = cv.height, lo = Infinity, hi = -Infinity, sum = 0, cnt = 0, nan = 0, i;
      box.classList.remove('hide'); m('prevh').textContent = 'Preview of: ' + label;
      for (i = 0; i < n; i++) { var v = y[i]; if (v !== v || !isFinite(v)) { nan++; continue; } if (v < lo) lo = v; if (v > hi) hi = v; sum += v; cnt++; }
      g.clearRect(0, 0, W, H); g.fillStyle = '#fafcfe'; g.fillRect(0, 0, W, H);
      if (!cnt) { m('prevs').textContent = 'The result has no valid numbers (all empty/NaN) — check the formula inputs.'; return { n: n, empty: true }; }
      var span = hi - lo || 1, pad = 8, cols = W, mn = new Float64Array(cols).fill(Infinity), mx = new Float64Array(cols).fill(-Infinity);
      for (i = 0; i < n; i++) { var u = y[i]; if (u !== u || !isFinite(u)) continue; var c = Math.min(cols - 1, Math.floor(i / n * cols)); if (u < mn[c]) mn[c] = u; if (u > mx[c]) mx[c] = u; }
      var Y = function (u) { return H - pad - (u - lo) / span * (H - 2 * pad); };
      g.strokeStyle = '#d6dee6'; g.beginPath(); g.moveTo(0, Y(lo)); g.lineTo(W, Y(lo)); g.moveTo(0, Y(hi)); g.lineTo(W, Y(hi)); if (lo < 0 && hi > 0) { g.moveTo(0, Y(0)); g.lineTo(W, Y(0)); } g.stroke();
      g.strokeStyle = '#1f4e9c'; g.lineWidth = 1; g.beginPath();
      for (var k = 0; k < cols; k++) { if (mn[k] === Infinity) continue; g.moveTo(k + 0.5, Y(mn[k])); g.lineTo(k + 0.5, Y(mx[k]) - 0.01); }
      g.stroke();
      var f = function (v) { return +v.toPrecision(5); };
      m('prevs').textContent = n.toLocaleString() + ' samples · min ' + f(lo) + ' · max ' + f(hi) + ' · average ' + f(sum / cnt) + (nan ? ' · ' + nan.toLocaleString() + ' empty' : '');
      return { n: n, min: lo, max: hi, mean: sum / cnt, empty: false, nan: nan };
    }
    function runPreview(expr, label) {
      var box = m('prevbox'); if (!o.preview || !box) return;
      var r = check(expr, { ids: ids(), extra: o.extraIds }); if (r.empty) { setErr('Type a formula first.'); return; }
      if (!r.ok) { setErr(r.error); return; } setErr(''); box.classList.remove('hide'); m('prevh').textContent = 'Computing preview…'; m('prevs').textContent = '';
      setTimeout(function () { try { api.lastPreview = drawPrev(o.preview(expr), label || expr); } catch (e) { box.classList.add('hide'); setErr('Preview failed: ' + (e.message || e)); } }, 20);
    }
    var pb = q('prev'), pbx = q('prevX');
    if (pb) pb.addEventListener('click', function () { var adv = !m('advp').classList.contains('hide') && q('expr').value.trim(); var e = adv ? q('expr').value.trim() : exprOf(spec()); runPreview(e, adv ? e : labelOf(spec())); });
    if (pbx) pbx.addEventListener('click', function () { runPreview(q('expr').value.trim()); });
    var api = { host: host, liveCheck: liveCheck, preview: runPreview, refresh: refresh, spec: spec, setErr: setErr, openAdv: openAdv, el: q, terms: terms, exprOf: exprOf, labelOf: labelOf, insert: insert, backspace: backspace };
    refresh(); liveCheck(); return api;
  }
  root.MB = { check: check, explain: explain, KEYS: KEYS, COMMON: COMMON, create: create, exprOf: exprOf, labelOf: labelOf, OPS: OPS, SMOOTH: SMOOTH };
})(typeof window !== 'undefined' ? window : globalThis);
