/* OnsitePASS Scope Analyzer — CAN Analysis engine (Tab 6). Pure JS, CSP-safe (no dynamic code evaluation), no network.
 * Parses captured CAN / CAN FD logs into compact typed arrays and extracts per-ID statistics and byte / bit signals.
 *   SavvyCAN CSV  : Time Stamp,ID,Extended,Dir,Bus,LEN,D1..D8 (..D64 for CAN FD) — Time Stamp in µs
 *   Generic CSV   : CarDAQ / PicoScope serial decode / other loggers — auto-detects time, ID (hex/dec), DLC, data columns
 *   Vector .asc   : "<t> <ch> <id>[x] Rx|Tx d <dlc> <bytes>" and "<t> CANFD <ch> Rx|Tx <id> [name] <brs> <esi> <dlc> <len> <bytes>"
 *   PEAK .trc     : v1.x "<n>) <ms> [Rx|Tx] <id> <dlc> <bytes>" and v2.x columns (N O T [B] I d [R] L D), FD types FD/FB/FE/BI */
(function (root) {
  'use strict';
  var FD_LEN = [0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 20, 24, 32, 48, 64];
  var FL = { EXT: 1, FD: 2, TX: 4, RTR: 8, BRS: 16, ESI: 32 };
  function Frames(cap) { cap = Math.max(256, cap | 0); this.n = 0; this.cap = cap; this.t = new Float64Array(cap); this.id = new Uint32Array(cap); this.fl = new Uint8Array(cap); this.bus = new Uint8Array(cap); this.len = new Uint8Array(cap); this.off = new Uint32Array(cap); this.bytes = new Uint8Array(cap * 8); this.bn = 0; }
  function grow(a, n) { var b = new a.constructor(n); b.set(a); return b; }
  Frames.prototype.push = function (t, id, fl, bus, data) {
    if (this.n >= this.cap) { var c = this.cap * 2; this.t = grow(this.t, c); this.id = grow(this.id, c); this.fl = grow(this.fl, c); this.bus = grow(this.bus, c); this.len = grow(this.len, c); this.off = grow(this.off, c); this.cap = c; }
    var L = data.length; if (this.bn + L > this.bytes.length) this.bytes = grow(this.bytes, Math.max(this.bytes.length * 2, this.bn + L + 1024));
    var i = this.n++; this.t[i] = t; this.id[i] = id >>> 0; this.fl[i] = fl; this.bus[i] = bus; this.len[i] = L; this.off[i] = this.bn;
    for (var k = 0; k < L; k++) this.bytes[this.bn + k] = data[k]; this.bn += L;
  };
  Frames.prototype.data = function (i) { return this.bytes.subarray(this.off[i], this.off[i] + this.len[i]); };
  Frames.prototype.trim = function () { var n = this.n; this.t = this.t.slice(0, n); this.id = this.id.slice(0, n); this.fl = this.fl.slice(0, n); this.bus = this.bus.slice(0, n); this.len = this.len.slice(0, n); this.off = this.off.slice(0, n); this.bytes = this.bytes.slice(0, this.bn); this.cap = n; return this; };
  function hexByte(s) { if (!/^[0-9A-Fa-f]{1,2}$/.test(s)) return -1; return parseInt(s, 16); }
  function parseId(s, hex) { s = String(s).trim(); var ext = false; if (/x$/i.test(s) && /^[0-9A-Fa-f]+x$/i.test(s)) { ext = true; s = s.slice(0, -1); } if (/^0x/i.test(s)) { s = s.slice(2); hex = true; } if (hex ? !/^[0-9A-Fa-f]+$/.test(s) : !/^\d+$/.test(s)) return null; var v = parseInt(s, hex ? 16 : 10); if (!isFinite(v) || v < 0 || v > 0x1FFFFFFF) return null; return { id: v, ext: ext || v > 0x7FF }; }
  function lines(text) { return String(text).split(/\r\n|\n|\r/); }
  function fmtId(id, ext) { var h = id.toString(16).toUpperCase(); while (h.length < (ext ? 8 : 3)) h = '0' + h; return '0x' + h; }
  function dlcLen(dlc, fd) { dlc = +dlc; if (!isFinite(dlc) || dlc < 0) return 0; if (fd) return dlc <= 15 ? FD_LEN[dlc] : Math.min(64, dlc); return Math.min(8, dlc); }

  /* ---------- format detection ---------- */
  function detect(text, name) {
    var head = String(text).slice(0, 8192), nm = String(name || '');
    if (/\.asc$/i.test(nm) || /^\s*base\s+(hex|dec)\b/im.test(head) || /Begin\s+Triggerblock/i.test(head) || /^\s*\d+\.\d+\s+(\d+|CANFD)\s+/m.test(head) && /^\s*date\s/im.test(head)) return 'asc';
    if (/\.trc$/i.test(nm) || /^;\$FILEVERSION/im.test(head) || /^;\s*Start time:/im.test(head) || /^\s*\d+\)\s+\d+(\.\d+)?\s+/m.test(head)) return 'trc';
    var first = lines(head).filter(function (l) { return l.trim() && !/^\s*[#;]/.test(l); })[0] || '';
    if (/time\s*stamp/i.test(first) && /(^|,)\s*ID\s*(,|$)/i.test(first) && /(^|,)\s*(LEN|D1)\s*(,|$)/i.test(first)) return 'savvy';
    return 'csv';
  }

  /* ---------- SavvyCAN native CSV ---------- */
  function parseSavvy(text, out) {
    var L = lines(text), h = -1, cols = null, ix = {}, dcols = [];
    for (var i = 0; i < L.length && h < 0; i++) if (/time\s*stamp/i.test(L[i]) && /(^|,)\s*ID\s*(,|$)/i.test(L[i])) { h = i; cols = L[i].split(',').map(function (c) { return c.trim(); }); }
    if (h < 0) throw new Error('SavvyCAN CSV header (Time Stamp,ID,Extended,Dir,Bus,LEN,D1…) not found');
    cols.forEach(function (c, k) { var m; if (/^time\s*stamp$/i.test(c)) ix.t = k; else if (/^id$/i.test(c)) ix.id = k; else if (/^extended$/i.test(c)) ix.ext = k; else if (/^dir$/i.test(c)) ix.dir = k; else if (/^bus$/i.test(c)) ix.bus = k; else if (/^len$/i.test(c)) ix.len = k; else if ((m = /^D(\d+)$/i.exec(c))) dcols[+m[1] - 1] = k; });
    var fr = out.frames, ints = true, sample = [];
    for (i = h + 1; i < L.length; i++) {
      var ln = L[i]; if (!ln.trim()) continue; var f = ln.split(','); var tv = (f[ix.t] || '').trim(); if (!tv) { out.skipped++; continue; }
      if (sample.length < 50) { sample.push(tv); if (tv.indexOf('.') >= 0) ints = false; }
      var pid = parseId(f[ix.id], true); if (!pid) { out.skipped++; continue; }
      var ext = ix.ext !== undefined ? /^(true|1|yes|x)$/i.test((f[ix.ext] || '').trim()) : pid.ext, n = ix.len !== undefined ? +(f[ix.len] || 0) : dcols.length, data = [];
      for (var k = 0; k < n && k < 64; k++) { var b = hexByte((f[dcols[k]] || '').trim()); if (b < 0) break; data.push(b); }
      var fl = (ext ? FL.EXT : 0) | (data.length > 8 ? FL.FD : 0) | (ix.dir !== undefined && /tx/i.test(f[ix.dir] || '') ? FL.TX : 0);
      fr.push(+tv, pid.id, fl, ix.bus !== undefined ? (+f[ix.bus] || 0) : 0, data);
    }
    out.timeUnit = ints ? 'µs' : 's'; var sc = ints ? 1e-6 : 1; if (sc !== 1) for (i = 0; i < fr.n; i++) fr.t[i] *= sc;
    out.format = 'SavvyCAN CSV';
  }

  /* ---------- generic CSV (CarDAQ / PicoScope serial decode / other loggers) ---------- */
  /* v2.1 (Item 31): PicoScope serial-decode CSV exported in ASCII display mode turns every CAN byte into a character:
     control bytes become names (NUL, ACK, BS, DLE, ETX, DC2 …) and bytes > 0x7F become U+FFFD, so the real IDs / data
     are gone. Detect it and ask for a Hex export instead of guessing. (FF is a valid hex byte, so it is not a marker.) */
  var ASCII_MSG = 'PicoScope ASCII export detected (binary CAN bytes were lost by ASCII formatting). Please re-export from PicoScope in Hex format (Export as Hex, not ASCII).';
  var CTL = /^(NUL|SOH|STX|ETX|EOT|ENQ|ACK|BEL|BS|HT|LF|VT|CR|SO|SI|DLE|DC1|DC2|DC3|DC4|NAK|SYN|ETB|EM|SUB|ESC|FS|GS|RS|US|DEL|SP)$/;
  function asciiFields(fields) { var bad = 0; for (var i = 0; i < fields.length; i++) { var f = String(fields[i] || ''); if (f.indexOf('\uFFFD') >= 0) return 2; var tk = f.split(/\s+/); for (var k = 0; k < tk.length; k++) if (CTL.test(tk[k])) { bad = 1; break; } } return bad; }
  function asciiExport(rows, cols) { var fff = 0, ctl = 0, n = Math.min(rows.length, 2000); for (var i = 0; i < n; i++) { var r = rows[i], f = cols ? cols.map(function (k) { return r[k]; }) : r, a = asciiFields(f); if (a === 2) fff++; else if (a === 1) ctl++; } return fff > 0 || ctl >= Math.min(3, Math.max(1, n)); }
  function hexStrict(v) { v = String(v || '').trim().replace(/^0x/i, ''); return /^[0-9A-Fa-f]{1,8}$/.test(v) ? parseInt(v, 16) : -1; }
  function parseCsv(text, out) {
    var L = lines(text), h = -1;
    for (var i = 0; i < Math.min(L.length, 200); i++) { var ln = L[i]; if (!ln.trim() || /^\s*[#;]/.test(ln)) continue; if (/[A-Za-z]{2,}/.test(ln) && /id|identifier|arb/i.test(ln)) { h = i; break; } }
    if (h < 0) { var any = L.slice(0, 400).filter(function (l) { return l.trim(); }).map(function (l) { return l.split(/[,;\t]/); }); if (asciiExport(any)) throw new Error(ASCII_MSG); throw new Error('No CSV header with an ID / Identifier column found'); }
    var hl = L[h], delim = (hl.split('\t').length > hl.split(',').length) ? '\t' : (hl.split(';').length > hl.split(',').length ? ';' : ',');
    var cols = hl.split(delim).map(function (c) { return c.trim().replace(/^"|"$/g, ''); }), ix = { bytes: [] }, tUnit = 1, idHex = null;
    cols.forEach(function (c, k) {
      var m;
      if (ix.t === undefined && /time|timestamp|^t$|^ts$/i.test(c)) { ix.t = k; if (/\(\s*ms\s*\)|_ms\b|\bms\b|millisec/i.test(c)) tUnit = 1e-3; else if (/\(\s*(us|µs|μs)\s*\)|_us\b|\b(us|µs|μs)\b|microsec/i.test(c)) tUnit = 1e-6; else if (/\(\s*ns\s*\)|\bns\b/i.test(c)) tUnit = 1e-9; }
      else if (ix.prio === undefined && /^id\s*1?\s*\(\s*priority\s*\)$/i.test(c)) ix.prio = k;           // PicoScope J1939 split ID (v2.1)
      else if (ix.pgn === undefined && /^id\s*2?\s*\(\s*pgn\s*\)$/i.test(c)) ix.pgn = k;
      else if (ix.sa === undefined && /^id\s*3?\s*\(\s*source\s*addr(ess)?\s*\)$/i.test(c)) ix.sa = k;
      else if (ix.id === undefined && /^(can\s*)?(id|identifier|arb(itration)?(\s*id)?|msg\s*id|message\s*id|frame\s*id)((\s*\((hex|dec)\))|[_\s](hex|dec))?$/i.test(c)) { ix.id = k; if (/hex/i.test(c)) idHex = true; else if (/dec/i.test(c)) idHex = false; }
      else if (ix.ext === undefined && /^(ext|ide|extended|xtd|is\s*extended|frame\s*format)$/i.test(c)) ix.ext = k;
      else if (ix.dlc === undefined && /^(dlc|len|length|size|data\s*length|bytes|data\s*len)$/i.test(c)) ix.dlc = k;
      else if ((m = /^(?:d|b|byte|data)\s*\[?\s*(\d+)\s*\]?$/i.exec(c))) ix.bytes.push({ k: k, n: +m[1] });
      else if (ix.data === undefined && /^(data|payload|data\s*bytes|data\s*\(hex\)|data[_\s]hex|message|msg)$/i.test(c)) ix.data = k;
      else if (ix.bus === undefined && /^(bus|chan|channel|ch|port)$/i.test(c)) ix.bus = k;
      else if (ix.dir === undefined && /^(dir|direction|rx\/tx|tx\/rx)$/i.test(c)) ix.dir = k;
    });
    var j1939 = ix.id === undefined && ix.prio !== undefined && ix.pgn !== undefined && ix.sa !== undefined;
    var rows = [];
    for (i = h + 1; i < L.length; i++) { if (!L[i].trim() || /^\s*[#;]/.test(L[i])) continue; rows.push(L[i].split(delim).map(function (c) { return c.trim().replace(/^"|"$/g, ''); })); }
    var chk = [ix.id, ix.prio, ix.pgn, ix.sa, ix.dlc, ix.data].concat(ix.bytes.map(function (b) { return b.k; })).filter(function (k) { return k !== undefined; });
    if (asciiExport(rows, chk.length ? chk : null)) throw new Error(ASCII_MSG);
    if (ix.id === undefined && !j1939) throw new Error('CSV: no ID column (looked for ID / Identifier / Arbitration ID, or PicoScope J1939 ID(Priority) + ID2(PGN) + ID3(Source Address))');
    if (ix.t === undefined) out.warnings.push('No time column found — frames are numbered at 1 ms spacing.');
    ix.bytes.sort(function (a, b) { return a.n - b.n; });
    if (j1939) { out.j1939Split = true; ix.id = ix.pgn; idHex = true; }
    if (idHex === null) { idHex = true; var anyHex = rows.slice(0, 2000).some(function (r) { return /[a-f]|0x/i.test(r[ix.id] || ''); }); if (!anyHex) { var allShortDec = rows.slice(0, 2000).every(function (r) { return /^\d+$/.test(r[ix.id] || ''); }) && /dec|number/i.test(cols[ix.id]); idHex = !allShortDec; } }
    var fr = out.frames;
    rows.forEach(function (r, ri) {
      var pid;
      if (j1939) { var pr = hexStrict(r[ix.prio]), pg = hexStrict(r[ix.pgn]), sa = hexStrict(r[ix.sa]); if (pr < 0 || pg < 0 || sa < 0 || pr > 7 || pg > 0x3FFFF || sa > 0xFF) { out.skipped++; return; } pid = { id: (((pr & 7) << 26) | ((pg & 0x3FFFF) << 8) | (sa & 0xFF)) >>> 0, ext: true }; }
      else pid = parseId(r[ix.id], idHex);
      if (!pid) { out.skipped++; return; }
      var data = [];
      if (ix.bytes.length) ix.bytes.forEach(function (b) { var v = hexByte(r[b.k] || ''); if (v >= 0) data.push(v); });
      else if (ix.data !== undefined) { var ds = (r[ix.data] || '').replace(/0x/gi, '').trim(); if (ds) { var parts = /\s/.test(ds) ? ds.split(/\s+/) : ds.match(/.{1,2}/g) || []; for (var k = 0; k < parts.length && data.length < 64; k++) { var v = hexByte(parts[k]); if (v < 0) break; data.push(v); } } }
      if (ix.dlc !== undefined) { var dl = parseInt(r[ix.dlc], 10); if (isFinite(dl) && dl < data.length) data = data.slice(0, dl); }
      var ext = ix.ext !== undefined ? /^(true|1|yes|x|ext|extended|29)/i.test(r[ix.ext] || '') : pid.ext;
      var t = ix.t !== undefined ? parseFloat(r[ix.t]) * tUnit : ri * 1e-3; if (!isFinite(t)) { out.skipped++; return; }
      fr.push(t, pid.id, (ext ? FL.EXT : 0) | (data.length > 8 ? FL.FD : 0) | (ix.dir !== undefined && /tx/i.test(r[ix.dir] || '') ? FL.TX : 0), ix.bus !== undefined ? (parseInt(r[ix.bus], 10) || 0) : 0, data);
    });
    out.timeUnit = tUnit === 1 ? 's' : tUnit === 1e-3 ? 'ms' : tUnit === 1e-6 ? 'µs' : 'ns'; out.format = j1939 ? 'CSV (PicoScope J1939 split ID, Hex)' : 'CSV (generic)';
  }

  /* ---------- Vector ASC ---------- */
  function parseAsc(text, out) {
    var L = lines(text), hex = true, fr = out.frames, errs = 0;
    var reCan = /^\s*(\d+(?:\.\d+)?)\s+(\d+)\s+([0-9A-Fa-f]+x?)\s+(Rx|Tx)\s+([dr])\s+([0-9A-Fa-f]{1,2})\b\s*(.*)$/i;
    var reFd = /^\s*(\d+(?:\.\d+)?)\s+CANFD\s+(\d+)\s+(Rx|Tx)\s+([0-9A-Fa-f]+x?)\s+(.*)$/i;
    for (var i = 0; i < L.length; i++) {
      var ln = L[i], m; if (!ln.trim()) continue;
      if ((m = /^\s*base\s+(hex|dec)/i.exec(ln))) { hex = /hex/i.test(m[1]); continue; }
      if (/ErrorFrame/i.test(ln)) { errs++; continue; }
      if ((m = reCan.exec(ln))) {
        var pid = parseId(m[3], hex); if (!pid) { out.skipped++; continue; }
        var dlc = parseInt(m[6], hex ? 16 : 10), data = [];
        if (m[5].toLowerCase() === 'd') { var tk = m[7].split(/\s+/); for (var k = 0; k < tk.length && data.length < Math.min(8, dlc); k++) { var v = hex ? hexByte(tk[k]) : (/^\d+$/.test(tk[k]) ? +tk[k] : -1); if (v < 0 || v > 255) break; data.push(v); } }
        fr.push(+m[1], pid.id, (pid.ext ? FL.EXT : 0) | (/tx/i.test(m[4]) ? FL.TX : 0) | (m[5].toLowerCase() === 'r' ? FL.RTR : 0), +m[2], data); continue;
      }
      if ((m = reFd.exec(ln))) {
        var pid2 = parseId(m[4], hex); if (!pid2) { out.skipped++; continue; }
        var t2 = m[5].split(/\s+/), ok = false;
        for (var s = 0; s <= 1 && !ok; s++) {
          var brs = t2[s], esi = t2[s + 1], dl = t2[s + 2], ln2 = t2[s + 3];
          if (!/^[01]$/.test(brs) || !/^[01]$/.test(esi) || !/^[0-9A-Fa-f]$/.test(dl) || !/^\d+$/.test(ln2)) continue;
          var n = +ln2, d2 = []; for (var q = 0; q < n; q++) { var b = hex ? hexByte(t2[s + 4 + q] || '') : (/^\d+$/.test(t2[s + 4 + q] || '') ? +t2[s + 4 + q] : -1); if (b < 0) break; d2.push(b); }
          if (d2.length !== n) continue; ok = true;
          fr.push(+m[1], pid2.id, (pid2.ext ? FL.EXT : 0) | FL.FD | (brs === '1' ? FL.BRS : 0) | (esi === '1' ? FL.ESI : 0) | (/tx/i.test(m[3]) ? FL.TX : 0), +m[2], d2);
        }
        if (!ok) out.skipped++;
        continue;
      }
    }
    if (errs) out.warnings.push(errs + ' error frame' + (errs > 1 ? 's' : '') + ' in the log.'); out.errorFrames = errs;
    out.timeUnit = 's'; out.format = 'Vector ASC (' + (hex ? 'hex' : 'dec') + ')';
  }

  /* ---------- PEAK TRC ---------- */
  function parseTrc(text, out) {
    var L = lines(text), ver = 1.1, cols = null, fr = out.frames, errs = 0, m;
    for (var i = 0; i < Math.min(L.length, 80); i++) { if ((m = /^;\$FILEVERSION=(\d+(?:\.\d+)?)/i.exec(L[i]))) ver = +m[1]; if ((m = /^;\$COLUMNS=(.*)$/i.exec(L[i]))) cols = m[1].split(',').map(function (c) { return c.trim(); }); }
    if (ver >= 2 && !cols) cols = ver >= 2.1 ? ['N', 'O', 'T', 'B', 'I', 'd', 'R', 'L', 'D'] : ['N', 'O', 'T', 'I', 'd', 'L', 'D'];
    for (i = 0; i < L.length; i++) {
      var ln = L[i]; if (!ln.trim() || /^\s*;/.test(ln)) continue;
      if (ver < 2) {
        m = /^\s*(\d+)\)\s+(\d+(?:\.\d+)?)\s+(?:(Rx|Tx|Error|Warng|RTR)\s+)?([0-9A-Fa-f]+)\s+(\d+)\s*(.*)$/i.exec(ln); if (!m) { out.skipped++; continue; }
        if (m[3] && /error|warng/i.test(m[3])) { errs++; continue; }
        var pid = parseId(m[4], true); if (!pid) { out.skipped++; continue; } var ext = m[4].length > 4 || pid.ext;
        var data = [], tk = m[6].split(/\s+/); if (!/RTR/i.test(m[6])) for (var k = 0; k < tk.length && data.length < Math.min(8, +m[5]); k++) { var v = hexByte(tk[k]); if (v < 0) break; data.push(v); }
        fr.push(+m[2] / 1000, pid.id, (ext ? FL.EXT : 0) | (/tx/i.test(m[3] || '') ? FL.TX : 0) | (/RTR/i.test(m[3] || '') || /RTR/i.test(m[6]) ? FL.RTR : 0), 1, data); continue;
      }
      var tok = ln.trim().split(/\s+/), r = {}, p = 0;
      for (var c = 0; c < cols.length && p < tok.length; c++) { if (cols[c] === 'D') { r.D = tok.slice(p); p = tok.length; break; } r[cols[c]] = tok[p++]; }
      var ty = (r.T || 'DT').toUpperCase();
      if (/^(ER|EC|ST|EV)$/.test(ty)) { if (ty === 'ER') errs++; continue; }
      var pid2 = parseId(r.I || '', true); if (!pid2) { out.skipped++; continue; }
      var isFd = /^(FD|FB|FE|BI)$/.test(ty), n = dlcLen(parseInt(r.L, 16), isFd), d2 = [];
      if (ty !== 'RR') for (var q = 0; q < n && r.D && q < r.D.length; q++) { var b = hexByte(r.D[q]); if (b < 0) break; d2.push(b); }
      var ext2 = (r.I || '').length > 4 || pid2.ext;
      fr.push(parseFloat(r.O) / 1000, pid2.id, (ext2 ? FL.EXT : 0) | (isFd ? FL.FD : 0) | (ty === 'FB' || ty === 'BI' ? FL.BRS : 0) | (ty === 'FE' || ty === 'BI' ? FL.ESI : 0) | (/tx/i.test(r.d || '') ? FL.TX : 0) | (ty === 'RR' ? FL.RTR : 0), r.B !== undefined ? (parseInt(r.B, 10) || 1) : 1, d2);
    }
    if (errs) out.warnings.push(errs + ' error frame' + (errs > 1 ? 's' : '') + ' in the log.'); out.errorFrames = errs;
    out.timeUnit = 'ms'; out.format = 'PEAK TRC v' + ver;
  }

  function parse(text, name, hint) {
    var t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now()), fmt = hint && hint !== 'auto' ? hint : detect(text, name);
    var out = { name: name || 'log', format: '', fmt: fmt, frames: new Frames(Math.min(1 << 22, Math.max(1024, (String(text).length / 40) | 0))), warnings: [], skipped: 0, errorFrames: 0, timeUnit: 's' };
    if (fmt === 'savvy') parseSavvy(text, out); else if (fmt === 'asc') parseAsc(text, out); else if (fmt === 'trc') parseTrc(text, out); else parseCsv(text, out);
    var fr = out.frames.trim(); if (!fr.n) throw new Error('No CAN frames found in ' + (name || 'the file') + ' (format: ' + (out.format || fmt) + ')');
    var back = 0; for (var i = 1; i < fr.n; i++) if (fr.t[i] < fr.t[i - 1]) back++;
    if (back) out.warnings.push(back + ' timestamp step' + (back > 1 ? 's' : '') + ' go backwards (merged / multi-bus log?).');
    if (out.skipped) out.warnings.push(out.skipped + ' line' + (out.skipped > 1 ? 's' : '') + ' could not be decoded and were skipped.');
    out.parseMs = Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0); out.bytes = String(text).length;
    return out;
  }

  function keyOf(fr, i) { return fr.bus[i] + ':' + ((fr.fl[i] & FL.EXT) ? 'x' : '') + fr.id[i].toString(16).toUpperCase(); }
  function median(a) { if (!a.length) return NaN; var b = a.slice().sort(function (x, y) { return x - y; }), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; }
  function frameBits(len, ext, fd) { var b = (ext ? 67 : 47) + 8 * len; if (fd) b += len > 16 ? 21 : 17; return Math.round(b * 1.15); } // ~15 % bit stuffing, approximate
  /* per-ID statistics + bus stats */
  function summarize(log, opt) {
    opt = opt || {}; var fr = log.frames, map = {}, ids = [], i, tMin = Infinity, tMax = -Infinity, bits = {}, fd = 0, ext = 0, rtr = 0, buses = {};
    for (i = 0; i < fr.n; i++) {
      var k = keyOf(fr, i), e = map[k], L = fr.len[i], t = fr.t[i];
      if (!e) { e = map[k] = { key: k, id: fr.id[i], ext: !!(fr.fl[i] & FL.EXT), bus: fr.bus[i], count: 0, first: t, last: t, minLen: L, maxLen: L, fd: false, dts: [], prevT: NaN, bmin: new Uint8Array(64).fill(255), bmax: new Uint8Array(64), lastI: i, changes: new Uint32Array(64), prev: null }; ids.push(e); }
      e.count++; e.last = t; if (L < e.minLen) e.minLen = L; if (L > e.maxLen) e.maxLen = L; if (fr.fl[i] & FL.FD) { e.fd = true; fd++; } if (fr.fl[i] & FL.EXT) ext++; if (fr.fl[i] & FL.RTR) rtr++;
      if (isFinite(e.prevT) && e.dts.length < 4000) e.dts.push(t - e.prevT); e.prevT = t;
      var o = fr.off[i]; for (var b = 0; b < L; b++) { var v = fr.bytes[o + b]; if (v < e.bmin[b]) e.bmin[b] = v; if (v > e.bmax[b]) e.bmax[b] = v; if (e.prev && b < e.prev.len && fr.bytes[e.prev.off + b] !== v) e.changes[b]++; }
      e.prev = { off: o, len: L }; e.lastI = i;
      if (t < tMin) tMin = t; if (t > tMax) tMax = t; bits[fr.bus[i]] = (bits[fr.bus[i]] || 0) + frameBits(L, fr.fl[i] & FL.EXT, fr.fl[i] & FL.FD); buses[fr.bus[i]] = (buses[fr.bus[i]] || 0) + 1;
    }
    ids.forEach(function (e) { e.period = median(e.dts); e.rate = e.period > 0 ? 1 / e.period : NaN; e.changing = []; for (var b = 0; b < e.maxLen; b++) e.changing.push(e.bmin[b] !== e.bmax[b]); e.sample = Array.prototype.slice.call(fr.data(e.lastI)); e.label = fmtId(e.id, e.ext); delete e.prev; delete e.prevT; delete e.dts; });
    ids.sort(function (a, b) { return a.bus - b.bus || a.ext - b.ext || a.id - b.id; });
    var dur = tMax - tMin, rate = opt.bitrate || 500000, load = {};
    Object.keys(bits).forEach(function (bk) { load[bk] = dur > 0 ? bits[bk] / (dur * rate) * 100 : NaN; });
    return { ids: ids, map: map, frames: fr.n, t0: tMin, t1: tMax, duration: dur, fps: dur > 0 ? fr.n / dur : NaN, fd: fd, ext: ext, rtr: rtr, buses: buses, load: load, bitrate: rate, format: log.format };
  }
  /* extract a bit-field signal from every frame of one ID. spec: {start, len, order:'intel'|'motorola', signed, scale, offset} */
  function extract(bytes, sp) {
    var v = 0, len = Math.max(1, Math.min(52, sp.len | 0)), i, pos, byte;
    if (sp.order === 'motorola') { pos = sp.start | 0; for (i = 0; i < len; i++) { byte = pos >> 3; if (byte >= bytes.length) return NaN; v = v * 2 + ((bytes[byte] >> (pos & 7)) & 1); pos = (pos & 7) === 0 ? pos + 15 : pos - 1; } }
    else { var mul = 1; for (i = 0; i < len; i++) { pos = (sp.start | 0) + i; byte = pos >> 3; if (byte >= bytes.length) return NaN; v += ((bytes[byte] >> (pos & 7)) & 1) * mul; mul *= 2; } }
    if (sp.signed && v >= Math.pow(2, len - 1)) v -= Math.pow(2, len);
    return v * (sp.scale === undefined ? 1 : +sp.scale) + (+sp.offset || 0);
  }
  /* byte-oriented helper → bit spec: start byte b, n bytes; intel = little-endian, motorola = big-endian */
  function byteSpec(b, n, order) { n = Math.max(1, n | 0); return order === 'motorola' ? { start: b * 8 + 7, len: 8 * n, order: 'motorola' } : { start: b * 8, len: 8 * n, order: 'intel' }; }
  function signal(log, key, sp, t0) {
    var fr = log.frames, ts = [], vs = [], base = t0 || 0;
    for (var i = 0; i < fr.n; i++) { if (keyOf(fr, i) !== key) continue; var v = extract(fr.data(i), sp); if (!isFinite(v)) continue; ts.push(fr.t[i] - base); vs.push(v); }
    return { t: Float64Array.from(ts), v: Float64Array.from(vs) };
  }
  /* zero-order-hold resample of an irregular (t, v) series onto a regular grid (NaN before the first sample) */
  function zoh(t, v, g0, dt, n) { var o = new Float32Array(n), j = -1; for (var i = 0; i < n; i++) { var x = g0 + i * dt; while (j + 1 < t.length && t[j + 1] <= x + 1e-12) j++; o[i] = j < 0 ? NaN : v[j]; } return o; }
  function hex2(b) { return (b < 16 ? '0' : '') + b.toString(16).toUpperCase(); }
  function dataHex(fr, i) { var d = fr.data(i), s = []; for (var k = 0; k < d.length; k++) s.push(hex2(d[k])); return s.join(' '); }
  function toCSV(log, filterKey, t0) {
    var fr = log.frames, L = ['# Diagnostic Tool Analyzer - CAN Analysis export · ' + log.format + ' · ' + (filterKey ? 'ID ' + filterKey : 'all IDs'), 'time_s,bus,id,extended,fd,dir,len,data'];
    for (var i = 0; i < fr.n; i++) { if (filterKey && keyOf(fr, i) !== filterKey) continue; L.push([(fr.t[i] - (t0 || 0)).toFixed(6), fr.bus[i], fmtId(fr.id[i], fr.fl[i] & FL.EXT), fr.fl[i] & FL.EXT ? 1 : 0, fr.fl[i] & FL.FD ? 1 : 0, fr.fl[i] & FL.TX ? 'Tx' : 'Rx', fr.len[i], dataHex(fr, i)].join(',')); }
    return L.join('\r\n');
  }
  root.CAN = { FL: FL, FD_LEN: FD_LEN, Frames: Frames, detect: detect, parse: parse, summarize: summarize, extract: extract, byteSpec: byteSpec, signal: signal, zoh: zoh, keyOf: keyOf, fmtId: fmtId, dataHex: dataHex, hex2: hex2, toCSV: toCSV, median: median };
})(typeof window !== 'undefined' ? window : globalThis);
