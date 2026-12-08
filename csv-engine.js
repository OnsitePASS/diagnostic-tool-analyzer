/* OnsitePASS Scope Analyzer — CSV Viewer engine (scan-tool / data-log CSV import). Pure JS, no network, no eval.
 * parse(text, name) auto-detects: delimiter (comma / semicolon / tab / pipe), decimal comma, the header row (metadata lines before or
 * after it are skipped), a units row (before or after the header, or "(unit)" inside the column name), the time column (name / unit /
 * monotonic values; seconds, ms, µs, hh:mm:ss.fff or ISO date-times) and falls back to the sample index when there is no time column.
 * Blank / non-numeric cells become NaN, On/Off / True/False / Yes/No become 1/0, text-only columns are listed as skipped.
 * resample(ch, t, dt) puts an unevenly sampled column on a uniform grid (linear interpolation) for filters that need a sample rate. */
(function (root, factory) {
  var api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.CSVV = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NA = /^(|nan|n\/a|na|null|none|-|--|---|\.|inf|-inf|#n\/a|#value!|\?)$/i;
  var BOOL = { on: 1, off: 0, 'true': 1, 'false': 0, yes: 1, no: 0, open: 1, closed: 0, active: 1, inactive: 0, enabled: 1, disabled: 0 };
  var UNIT_WORDS = /^(s|sec|secs|seconds?|ms|msec|us|µs|μs|min|h|hr|hz|khz|rpm|rps|deg|degrees?|°|°c|°f|c|f|k|%|pct|percent|v|mv|a|ma|kpa|pa|mpa|bar|mbar|psi|inhg|inh2o|mmhg|g\/s|lb\/min|lbs\/min|kg\/h|mph|km\/h|kph|kmh|m\/s|ft\/s|g|gs|m\/s2|ohm|ohms|kohm|mohm|w|kw|hp|nm|n·m|ft-lb|ft·lb|lb-ft|l|ml|cc|l\/h|gal|gph|mpg|l\/100km|afr|lambda|λ|ratio|cnt|count|counts|steps?|state|bool|flag|us|ns|db|mm|cm|m|in|ft|km|mi|°\/s|deg\/s|rad|rad\/s|ms\/s|v\/ms|\/s|x|:1|:\d+)$/i;
  function splitLine(line, d) {
    if (line.indexOf('"') < 0) return line.split(d);
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) { var c = line.charAt(i); if (q) { if (c === '"') { if (line.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false; } else cur += c; } else if (c === '"') q = true; else if (c === d) { out.push(cur); cur = ''; } else cur += c; }
    out.push(cur); return out;
  }
  function detectDelim(lines) {
    var best = ',', bestScore = -1, cands = [',', ';', '\t', '|'], sample = lines.slice(0, 300).filter(function (l) { return l.trim(); });
    cands.forEach(function (d) {
      var counts = {}, n = 0; sample.forEach(function (l) { var k = splitLine(l, d).length; if (k >= 2) { counts[k] = (counts[k] || 0) + 1; n++; } });
      var modal = 0, mc = 0; Object.keys(counts).forEach(function (k) { if (counts[k] > mc || (counts[k] === mc && +k > modal)) { mc = counts[k]; modal = +k; } });
      var score = mc * 1000 + modal; if (mc >= 2 && score > bestScore) { bestScore = score; best = d; }
    });
    return best;
  }
  function numOf(s, decComma) {
    s = String(s).trim(); if (!s) return NaN; if (s.charAt(0) === '"') s = s.replace(/^"|"$/g, '').trim();
    if (decComma) s = s.replace(/^(-?\d+),(\d+)(?=\D|$)/, '$1.$2');
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return +s;
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*[A-Za-z%°µμ\/]+[A-Za-z0-9%°\/\^]*$/.test(s)) return parseFloat(s); // "12.5 kPa"
    return NaN;
  }
  function isNumeric(s, dc) { return !isNaN(numOf(s, dc)); }
  function timeStr(s) {
    s = String(s).trim(); var m = /^(\d{1,2}):(\d{2}):(\d{2}(?:[.,]\d+)?)$/.exec(s); if (m) return +m[1] * 3600 + +m[2] * 60 + parseFloat(m[3].replace(',', '.'));
    m = /^(\d{1,2}):(\d{2})(?:[.,](\d+))?$/.exec(s); if (m) return +m[1] * 60 + +m[2] + (m[3] ? parseFloat('0.' + m[3]) : 0);
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) { var t = Date.parse(s.replace(' ', 'T')); if (!isNaN(t)) return t / 1000; }
    return NaN;
  }
  function unitScore(cells) { var n = 0, hit = 0; cells.forEach(function (c) { c = c.trim(); if (!c) return; n++; var u = c.replace(/^[\[\(]|[\]\)]$/g, '').trim(); if (/^[\[\(].*[\]\)]$/.test(c) || UNIT_WORDS.test(u)) hit++; }); return n ? hit / n : 0; }
  function splitUnit(name) { var m = /^(.*?)\s*[\[(]([^\])]{0,14})[\])]\s*$/.exec(name); if (m && m[1]) return { name: m[1].trim(), unit: m[2].trim() }; m = /^(.*\S)\s*,\s*([A-Za-z%°\/]{1,8})$/.exec(name); if (m && UNIT_WORDS.test(m[2])) return { name: m[1].trim(), unit: m[2].trim() }; return { name: name.trim(), unit: '' }; }
  var RESERVED = { pi: 1, e: 1, t: 1, tau: 1 };
  function alias(name, taken, fns) {
    var a = String(name).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!a) a = 'C'; if (/^\d/.test(a)) a = 'C' + a; if (a.length > 12) a = a.slice(0, 12).replace(/_+$/, '');
    var low = function (x) { return x.toLowerCase(); }, base = a, k = 2;
    while (taken[low(a)] || RESERVED[low(a)] || (fns && fns[low(a)])) { a = base.slice(0, 10) + '_' + k++; }
    taken[low(a)] = 1; return a;
  }
  function parse(text, name, opts) {
    opts = opts || {}; text = String(text == null ? '' : text); if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var lines = text.split(/\r\n|\n|\r/); while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    var out = { name: name || 'data.csv', delim: ',', headerLine: -1, unitsLine: -1, dataStart: -1, meta: [], footer: [], notices: [], skipped: [], names: [], units: [], ids: [], cols: [], n: 0, time: { col: -1, unit: 's', auto: false, uneven: false, dt: NaN }, t: null };
    if (!lines.length) throw new Error('The file is empty.');
    var d = opts.delim || detectDelim(lines); out.delim = d;
    var rows = lines.map(function (l) { return l.trim() ? splitLine(l, d) : null; });
    var decComma = d !== ',' && lines.slice(0, 200).some(function (l) { return /(^|[;\t|])\s*-?\d+,\d+\s*([;\t|]|$)/.test(l); });
    // data block: first row with >= 2 fields, numeric majority, followed by rows of the same width
    function numRate(r) { var ne = r.filter(function (c) { return c.trim() !== ''; }); if (!ne.length) return 0; var k = 0; ne.forEach(function (c) { if (isNumeric(c, decComma) || !isNaN(timeStr(c)) || BOOL.hasOwnProperty(c.trim().toLowerCase())) k++; }); return k / ne.length; }
    var D = -1, N = 0;
    for (var i = 0; i < rows.length && D < 0; i++) {
      var r = rows[i]; if (!r || r.length < 2 || numRate(r) < 0.6) continue;
      var ok = 0, tot = 0; for (var j = i; j < Math.min(rows.length, i + 6); j++) { if (!rows[j]) continue; tot++; if (rows[j].length === r.length && numRate(rows[j]) >= 0.5) ok++; }
      if (ok >= Math.min(3, tot) && ok / tot >= 0.6) { D = i; N = r.length; }
    }
    if (D < 0) { // single numeric column? or no numeric rows
      for (i = 0; i < rows.length && D < 0; i++) { r = rows[i]; if (r && numRate(r) >= 0.8 && r.length >= 1 && isNumeric(r[0], decComma)) { D = i; N = r.length; } }
      if (D < 0) throw new Error('No numeric data rows were found — is this a data-log CSV?');
    }
    out.dataStart = D;
    // header / units: nearest text rows above the data (within 8 lines) with the same width (+-1 allowed for a leading blank)
    var textRows = [];
    for (i = D - 1; i >= Math.max(0, D - 8); i--) { r = rows[i]; if (!r) { if (textRows.length) break; continue; } if ((r.length === N || r.length === N + 1 || r.length === N - 1) && numRate(r) < 0.5 && r.some(function (c) { return c.trim(); }) && r.filter(function (c) { return c.trim(); }).length >= Math.ceil(N / 2)) textRows.unshift(i); else if (textRows.length) break; }
    var hdr = -1, unt = -1;
    if (textRows.length === 1) hdr = textRows[0];
    else if (textRows.length >= 2) { var a = textRows[textRows.length - 2], b = textRows[textRows.length - 1], sa = unitScore(rows[a]), sb = unitScore(rows[b]); if (sb > sa && sb >= 0.5) { hdr = a; unt = b; } else if (sa > sb && sa >= 0.5) { hdr = b; unt = a; } else { hdr = a; unt = -1; } }
    // a units row printed above or below a header that sits above/below the data block
    if (hdr < 0 && D + 0 === 0) hdr = -1;
    function fit(r) { r = r.slice(); while (r.length > N && !String(r[0]).trim()) r.shift(); while (r.length > N) r.pop(); while (r.length < N) r.push(''); return r.map(function (c) { return String(c).trim(); }); }
    var names, units = new Array(N).fill('');
    if (hdr >= 0) { out.headerLine = hdr; names = fit(rows[hdr]); } else { names = null; }
    if (unt >= 0) { out.unitsLine = unt; units = fit(rows[unt]).map(function (u) { return u.replace(/^[\[\(]|[\]\)]$/g, '').trim(); }); }
    // a units row directly AFTER the first data row (e.g. header, data..., no) is not supported; but a units row right after the header and before data was handled above
    var firstNum = rows[D]; if (!names) { names = firstNum.map(function (c, k) { return 'Column ' + (k + 1); }); out.notices.push('No header row found — columns are named Column 1, Column 2 …'); }
    for (i = 0; i < N; i++) { var su = splitUnit(names[i] || ('Column ' + (i + 1))); names[i] = su.name || ('Column ' + (i + 1)); if (!units[i] && su.unit) units[i] = su.unit; }
    var firstMeta = hdr >= 0 ? Math.min(hdr, unt >= 0 ? unt : hdr) : D; for (i = 0; i < firstMeta; i++) if (lines[i].trim()) out.meta.push(lines[i].trim().slice(0, 200));
    // read data rows
    var raw = []; for (i = 0; i < N; i++) raw.push([]);
    var nRows = 0, foot = 0, minF = Math.max(2, Math.ceil(N / 2));
    for (i = D; i < rows.length; i++) {
      r = rows[i]; if (!r) continue;
      if (r.length < minF || (r.length > N + 2) || numRate(r) < 0.25) { if (r.some(function (c) { return c.trim(); })) { out.footer.push(lines[i].trim().slice(0, 200)); foot++; } continue; }
      if (r.length > N) r = r.slice(r.length - N === 1 && !String(r[0]).trim() ? 1 : 0, r.length - N === 1 && !String(r[0]).trim() ? undefined : N);
      for (var c = 0; c < N; c++) raw[c].push(c < r.length ? r[c] : '');
      nRows++;
    }
    if (foot) out.notices.push(foot + ' line(s) after or between the data were skipped (footer / notes / non-data rows).');
    if (nRows < 2) throw new Error('Fewer than 2 data rows were found.');
    out.n = nRows;
    // convert columns
    var cols = [], keep = [];
    for (c = 0; c < N; c++) {
      var cells = raw[c], f = new Float64Array(nRows), good = 0, nonEmpty = 0, timeLike = 0, boolLike = 0;
      for (i = 0; i < nRows; i++) {
        var s = String(cells[i]).trim(); if (s.charAt(0) === '"') s = s.replace(/^"|"$/g, '').trim(); var v;
        if (NA.test(s)) { f[i] = NaN; continue; } nonEmpty++;
        v = numOf(s, decComma); if (!isNaN(v)) { f[i] = v; good++; continue; }
        var lb = s.toLowerCase(); if (BOOL.hasOwnProperty(lb)) { f[i] = BOOL[lb]; good++; boolLike++; continue; }
        v = timeStr(s); if (!isNaN(v)) { f[i] = v; good++; timeLike++; continue; }
        f[i] = NaN;
      }
      cols.push({ data: f, good: good, nonEmpty: nonEmpty, timeLike: timeLike, boolLike: boolLike, ok: nonEmpty > 0 && good / nonEmpty >= 0.5 });
    }
    // time column
    var tIdx = -1, hint = /^(time|timestamp|time stamp|t|sec|secs|seconds?|elapsed|elapsed time|runtime|run time|offset|time offset|log time|clock|datetime|date time|sample time|ms|millis|milliseconds)\b/i;
    function monotonic(f) { var prev = -Infinity, ok = 0, tot = 0; for (var k = 0; k < f.length; k++) { var v = f[k]; if (v !== v) continue; tot++; if (v >= prev) ok++; prev = v; } return tot > 1 ? ok / tot : 0; }
    if (opts.timeCol !== undefined && opts.timeCol >= -1) tIdx = opts.timeCol;
    else {
      for (c = 0; c < N && tIdx < 0; c++) if (cols[c].ok && (hint.test(names[c]) || /^(s|sec|ms|us|µs)$/i.test(units[c])) && monotonic(cols[c].data) >= 0.95 && cols[c].boolLike === 0) tIdx = c;
      if (tIdx < 0 && cols[0].ok && cols[0].timeLike > 0 && monotonic(cols[0].data) >= 0.95) tIdx = 0;
      if (tIdx < 0 && cols[0].ok && cols[0].boolLike === 0 && monotonic(cols[0].data) >= 0.99 && distinctFrac(cols[0].data) > 0.9 && !/(rpm|temp|pressure|speed|angle|%)/i.test(names[0])) { tIdx = 0; out.notices.push('Column 1 looks like time (steadily increasing) — used as the time axis.'); }
    }
    function distinctFrac(f) { var s = {}, n = 0; for (var k = 0; k < f.length; k++) { if (f[k] === f[k]) { s[f[k]] = 1; n++; } } return n ? Object.keys(s).length / n : 0; }
    var t = new Float64Array(nRows);
    if (tIdx >= 0) {
      var tc = cols[tIdx].data, tu = (units[tIdx] || '').toLowerCase(), nm = names[tIdx].toLowerCase(), scale = 1;
      if (cols[tIdx].timeLike > 0) scale = 1; else if (/^ms|msec|millis/.test(tu) || /\bms\b|millisec|\(ms\)/.test(nm)) scale = 1e-3; else if (/^(us|µs|μs)/.test(tu) || /microsec/.test(nm)) scale = 1e-6; else if (/^(min)/.test(tu)) scale = 60; else if (/^h(r|ours?)?$/.test(tu)) scale = 3600;
      else if (!tu && !/(\bs\b|sec)/.test(nm)) { var dts = []; for (i = 1; i < nRows && dts.length < 400; i++) if (tc[i] === tc[i] && tc[i - 1] === tc[i - 1] && tc[i] > tc[i - 1]) dts.push(tc[i] - tc[i - 1]); dts.sort(function (x, y) { return x - y; }); var md = dts.length ? dts[dts.length >> 1] : 0; if (md >= 5 && Math.abs(tc[0] - Math.round(tc[0])) < 1e-9 && md === Math.round(md)) { scale = 1e-3; out.notices.push('Time values are whole numbers with steps of ' + md + ' — read as milliseconds.'); } }
      var t0 = NaN; for (i = 0; i < nRows; i++) { var tv = tc[i] * scale; if (tv !== tv) { t[i] = i ? t[i - 1] : 0; continue; } if (t0 !== t0) t0 = tv; t[i] = tv - t0; }
      out.time = { col: tIdx, unit: scale === 1e-3 ? 'ms' : scale === 1e-6 ? 'µs' : 's', auto: true, name: names[tIdx] };
      var back = 0; for (i = 1; i < nRows; i++) if (t[i] < t[i - 1]) back++;
      if (back > nRows * 0.01) out.notices.push('Time goes backwards ' + back + ' times (log restarts?) — rows are plotted in file order.');
    } else { for (i = 0; i < nRows; i++) t[i] = i; out.time = { col: -1, unit: 'index', auto: false, name: 'sample index' }; out.notices.push('No time column found — using the sample index (1, 2, 3 …) as the x axis.'); }
    out.t = t;
    // dt statistics
    var dd = []; for (i = 1; i < nRows; i++) { var dv = t[i] - t[i - 1]; if (dv > 0) dd.push(dv); } dd.sort(function (x, y) { return x - y; });
    if (dd.length) { var med = dd[dd.length >> 1], p5 = dd[Math.floor(dd.length * 0.05)], p95 = dd[Math.floor(dd.length * 0.95)]; out.time.dt = med; out.time.uneven = (p95 - p5) / med > 0.15; out.time.fs = 1 / med; }
    // channels
    var taken = {}, fns = opts.reservedFns || null;
    for (c = 0; c < N; c++) {
      if (c === tIdx) continue;
      if (!cols[c].ok) { out.skipped.push({ col: c, name: names[c], why: cols[c].nonEmpty ? 'text, not numbers' : 'empty' }); continue; }
      out.cols.push({ col: c, name: names[c], unit: units[c] || '', id: alias(names[c], taken, fns), data: cols[c].data, bool: cols[c].boolLike > 0 && cols[c].boolLike === cols[c].good });
    }
    if (!out.cols.length) throw new Error('No numeric data columns were found.');
    out.names = names; out.units = units; return out;
  }
  /* linear resample onto a uniform grid [t0, t0+dt*(n-1)]; NaN gaps stay NaN (no extrapolation across empty cells) */
  function resample(y, t, dt, t0, n) {
    var out = new Float64Array(n), k = 0, N = t.length;
    for (var i = 0; i < n; i++) {
      var x = t0 + i * dt; while (k + 1 < N && t[k + 1] <= x) k++;
      if (k + 1 >= N) { out[i] = x <= t[N - 1] + dt * 0.5 ? y[N - 1] : NaN; continue; }
      var a = t[k], b = t[k + 1], ya = y[k], yb = y[k + 1];
      if (x < a) { out[i] = NaN; continue; }
      if (ya !== ya || yb !== yb) { out[i] = ya === ya && x - a < (b - a) / 2 ? ya : (yb === yb && b - x <= (b - a) / 2 ? yb : NaN); continue; }
      out[i] = b > a ? ya + (yb - ya) * (x - a) / (b - a) : ya;
    }
    return out;
  }
  function toCsv(names, xs, series, xname) {
    var lines = [[xname].concat(names).join(',')], n = xs.length;
    for (var i = 0; i < n; i++) { var row = [xs[i]]; for (var s = 0; s < series.length; s++) { var v = series[s][i]; row.push(v === v && isFinite(v) ? +(+v).toPrecision(9) : ''); } lines.push(row.join(',')); }
    return lines.join('\n') + '\n';
  }
  return { parse: parse, resample: resample, toCsv: toCsv, detectDelim: detectDelim, splitLine: splitLine, numOf: numOf, timeStr: timeStr, alias: alias };
});
