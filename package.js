  /* ======================= EXPORT PACKAGE / LOAD PACKAGE (every page) =======================
     A package is ONE zip file with the extension .scopepkg (entries are stored, not compressed, so a 1 GB .mat is not rewritten):
       onsitepass-scope-package   <- always the FIRST entry; fixed marker text that starts with OSPSCOPEPKG1
       manifest.json              <- kind, format version, app version, created-at, package id, and SHA-256 + size of every other entry
       session.json               <- VINs/vehicles, selected files, labels, per-page settings, math channels, collapsed cards, current page
       known-good.json            <- the known-good references in use (CKP CMP Firing page)
       files/p<N>/<k>_<name>      <- the ORIGINAL bytes of every loaded capture file on every page
     Load Package checks everything (extension, zip header, marker + magic, manifest kind + version, every entry's SHA-256) BEFORE it
     touches the session, so a rejected file changes nothing. Files are re-imported through each page's normal loader (the web build
     reads them lazily from the package, so big .mat files are not copied into memory twice). Zip64 is not used: a package is limited to 4 GB. */
  (function () {
    var NPAGES = 9; // 2.5.0-pre: pages 8 (Ignition Analysis) and 9 (Electronics Analysis) are in packages too
    var MAGIC = 'OSPSCOPEPKG1', MARKER = 'onsitepass-scope-package', KIND = 'onsitepass-scope-analyzer-package', FORMAT = 1, CHUNK = 8 * 1024 * 1024;
    var MARKER_TEXT = MAGIC + '\nOnsitePASS Scope Analyzer package. Made by Export Package. Do not rename or edit.\n';
    var APPV = window.APP_VERSION || '2.3.0';
    var PKG = window.__PKG = { native: null, lastError: null, lastOk: null, MAGIC: MAGIC, FORMAT: FORMAT };
    var enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: false });
    var MSG = {
      NOT_PKG: 'This isn\u2019t a Diagnostic Tool Analyzer package (.scopepkg). Import only opens .scopepkg files made with Export in this app.',
      CORRUPT: 'This package looks damaged or incomplete (its contents can\u2019t be read), so nothing was loaded. Export it again from the app and try again.',
      TAMPERED: function (n) { return 'This package has been edited or is corrupt: \u201c' + n + '\u201d doesn\u2019t match its checksum, so nothing was loaded. Only unedited packages made with Export Package can be opened.'; },
      NEWER: function (f, a) { return 'This package was made by a newer version of Diagnostic Tool Analyzer (package format ' + f + (a ? ', app ' + a : '') + '). This app is version ' + APPV + ' and reads package format ' + FORMAT + '. Update the app to open it. Nothing was loaded.'; },
      OLDER: function (f) { return 'This package\u2019s format version (' + f + ') isn\u2019t one this app can read, so nothing was loaded.'; }
    };
    function PkgError(code, msg) { var e = new Error(msg); e.code = code; return e; }

    /* ---------- hashing ---------- */
    var K256 = (function () { var k = [], n = 2, c = 0; while (c < 64) { var p = true; for (var d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { var r = Math.cbrt(n); k.push(Math.floor((r - Math.floor(r)) * 4294967296) >>> 0); c++; } n++; } return new Uint32Array(k); })();
    var H0 = (function () { var h = [], n = 2; while (h.length < 8) { var p = true; for (var d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; } if (p) { var r = Math.sqrt(n); h.push(Math.floor((r - Math.floor(r)) * 4294967296) >>> 0); } n++; } return h; })();
    function Sha256() { this.h = new Uint32Array(H0); this.b = new Uint8Array(64); this.n = 0; this.len = 0; this.w = new Uint32Array(64); }
    Sha256.prototype.block = function (d, o) {
      var w = this.w, h = this.h, i, a = h[0], b = h[1], c = h[2], dd = h[3], e = h[4], f = h[5], g = h[6], hh = h[7], t1, t2, s0, s1, x, y;
      for (i = 0; i < 16; i++) w[i] = (d[o + 4 * i] << 24) | (d[o + 4 * i + 1] << 16) | (d[o + 4 * i + 2] << 8) | d[o + 4 * i + 3];
      for (; i < 64; i++) { x = w[i - 15]; y = w[i - 2]; s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3); s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
      for (i = 0; i < 64; i++) {
        s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7)); t1 = (hh + s1 + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10)); t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (dd + t1) | 0; dd = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + dd) | 0; h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    };
    Sha256.prototype.update = function (u) {
      var i = 0, n = u.length; this.len += n;
      if (this.n) { while (i < n && this.n < 64) this.b[this.n++] = u[i++]; if (this.n === 64) { this.block(this.b, 0); this.n = 0; } }
      for (; i + 64 <= n; i += 64) this.block(u, i);
      while (i < n) this.b[this.n++] = u[i++];
    };
    Sha256.prototype.hex = function () {
      var bits = this.len * 8, pad = new Uint8Array(((this.n < 56 ? 56 : 120) - this.n) + 8); pad[0] = 0x80;
      var hi = Math.floor(bits / 4294967296), lo = bits >>> 0, k = pad.length - 8; pad[k] = hi >>> 24; pad[k + 1] = hi >>> 16; pad[k + 2] = hi >>> 8; pad[k + 3] = hi; pad[k + 4] = lo >>> 24; pad[k + 5] = lo >>> 16; pad[k + 6] = lo >>> 8; pad[k + 7] = lo;
      var len = this.len; this.update(pad); this.len = len; var s = ''; for (var i = 0; i < 8; i++) s += ('00000000' + (this.h[i] >>> 0).toString(16)).slice(-8); return s;
    };
    PKG.sha256 = function (u8) { var s = new Sha256(); s.update(u8); return s.hex(); };
    var CRCT = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    function crcUpdate(c, u) { for (var i = 0; i < u.length; i++) c = CRCT[(c ^ u[i]) & 255] ^ (c >>> 8); return c; }
    PKG.crc32 = function (u8) { return (crcUpdate(0xFFFFFFFF, u8) ^ 0xFFFFFFFF) >>> 0; };
    async function readRange(blob, a, b) { return new Uint8Array(await blob.slice(a, b).arrayBuffer()); }
    async function digestBlob(blob, onBytes) { // one streaming pass: SHA-256 + CRC-32 + size
      var s = new Sha256(), c = 0xFFFFFFFF, size = blob.size;
      for (var a = 0; a < size; a += CHUNK) { var u = await readRange(blob, a, Math.min(size, a + CHUNK)); s.update(u); c = crcUpdate(c, u); if (onBytes) await onBytes(u.length); }
      return { sha256: s.hex(), crc: (c ^ 0xFFFFFFFF) >>> 0, size: size };
    }

    /* ---------- zip (stored) writer / reader ---------- */
    function dosTime(d) { return { t: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), d: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() }; }
    function localHeader(name, crc, size, dt) { var nb = enc.encode(name), b = new Uint8Array(30 + nb.length), v = new DataView(b.buffer); v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true); v.setUint16(10, dt.t, true); v.setUint16(12, dt.d, true); v.setUint32(14, crc, true); v.setUint32(18, size, true); v.setUint32(22, size, true); v.setUint16(26, nb.length, true); v.setUint16(28, 0, true); b.set(nb, 30); return b; }
    function centralHeader(name, crc, size, off, dt) { var nb = enc.encode(name), b = new Uint8Array(46 + nb.length), v = new DataView(b.buffer); v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); v.setUint16(6, 20, true); v.setUint16(8, 0x0800, true); v.setUint16(10, 0, true); v.setUint16(12, dt.t, true); v.setUint16(14, dt.d, true); v.setUint32(16, crc, true); v.setUint32(20, size, true); v.setUint32(24, size, true); v.setUint16(28, nb.length, true); v.setUint32(42, off, true); b.set(nb, 46); return b; }
    function eocd(count, cdSize, cdOff) { var b = new Uint8Array(22), v = new DataView(b.buffer); v.setUint32(0, 0x06054b50, true); v.setUint16(8, count, true); v.setUint16(10, count, true); v.setUint32(12, cdSize, true); v.setUint32(16, cdOff, true); return b; }

    /* parse the zip at the end of a blob: returns [{name, method, crc, csize, usize, off(local header)}] or throws PkgError('CORRUPT') */
    async function readDirectory(blob) {
      var size = blob.size; if (size < 22) throw PkgError('CORRUPT', MSG.CORRUPT);
      var tailStart = Math.max(0, size - 22 - 65535), tail = await readRange(blob, tailStart, size), p = -1;
      for (var i = tail.length - 22; i >= 0; i--) if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) { p = i; break; }
      if (p < 0) throw PkgError('CORRUPT', MSG.CORRUPT);
      var v = new DataView(tail.buffer, tail.byteOffset + p, 22), count = v.getUint16(10, true), cdSize = v.getUint32(12, true), cdOff = v.getUint32(16, true);
      if (count === 0xFFFF || cdSize === 0xFFFFFFFF || cdOff === 0xFFFFFFFF || cdOff + cdSize > size) throw PkgError('CORRUPT', MSG.CORRUPT);
      var cd = await readRange(blob, cdOff, cdOff + cdSize), dv = new DataView(cd.buffer, cd.byteOffset, cd.length), q = 0, out = [];
      for (var k = 0; k < count; k++) {
        if (q + 46 > cd.length || dv.getUint32(q, true) !== 0x02014b50) throw PkgError('CORRUPT', MSG.CORRUPT);
        var nl = dv.getUint16(q + 28, true), el = dv.getUint16(q + 30, true), cl = dv.getUint16(q + 32, true);
        out.push({ name: dec.decode(cd.subarray(q + 46, q + 46 + nl)), method: dv.getUint16(q + 10, true), crc: dv.getUint32(q + 16, true), csize: dv.getUint32(q + 20, true), usize: dv.getUint32(q + 24, true), off: dv.getUint32(q + 42, true) });
        q += 46 + nl + el + cl;
      }
      return out;
    }
    async function dataRange(blob, ent) { // locate an entry's data using its local header
      var h = await readRange(blob, ent.off, Math.min(blob.size, ent.off + 30)); if (h.length < 30) throw PkgError('CORRUPT', MSG.CORRUPT);
      var v = new DataView(h.buffer, h.byteOffset, 30); if (v.getUint32(0, true) !== 0x04034b50) throw PkgError('CORRUPT', MSG.CORRUPT);
      var a = ent.off + 30 + v.getUint16(26, true) + v.getUint16(28, true), b = a + ent.csize; if (b > blob.size) throw PkgError('CORRUPT', MSG.CORRUPT); return [a, b];
    }

    /* ---------- validation (nothing is changed here) ---------- */
    PKG.validate = async function (file, prog) {
      var name = String(file && file.name || ''), ext = (name.match(/\.([^.\\/]+)$/) || [])[1];
      if (!/\.scopepkg$/i.test(name)) throw PkgError('NOT_PKG', MSG.NOT_PKG + (ext ? ' (\u201c' + name + '\u201d is a .' + ext.toLowerCase() + ' file.)' : ''));
      var size = file.size; if (!(size >= 30)) throw PkgError('NOT_PKG', MSG.NOT_PKG);
      var head = await readRange(file, 0, Math.min(size, 30 + 64));
      if (!(head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4)) throw PkgError('NOT_PKG', MSG.NOT_PKG);
      var hv = new DataView(head.buffer, head.byteOffset, head.length), nl = hv.getUint16(26, true), el = hv.getUint16(28, true), meth = hv.getUint16(8, true), cs = hv.getUint32(18, true);
      var first = nl === MARKER.length ? dec.decode(await readRange(file, 30, 30 + nl)) : '';
      if (first !== MARKER || meth !== 0) throw PkgError('NOT_PKG', MSG.NOT_PKG);
      var mk = await readRange(file, 30 + nl + el, Math.min(size, 30 + nl + el + Math.min(cs, 4096))); if (dec.decode(mk.subarray(0, MAGIC.length)) !== MAGIC) throw PkgError('NOT_PKG', MSG.NOT_PKG);
      var dir = await readDirectory(file), byName = {}; dir.forEach(function (e) { byName[e.name] = e; });
      if (dir.length !== Object.keys(byName).length || !dir.length || dir[0].name !== MARKER || dir[0].off !== 0) throw PkgError('CORRUPT', MSG.CORRUPT);
      dir.forEach(function (e) { if (e.method !== 0) throw PkgError('CORRUPT', MSG.CORRUPT); });
      var me = byName['manifest.json']; if (!me) throw PkgError('CORRUPT', MSG.CORRUPT);
      var mr = await dataRange(file, me), man; try { man = JSON.parse(dec.decode(await readRange(file, mr[0], mr[1]))); } catch (e) { throw PkgError('TAMPERED', MSG.TAMPERED('manifest.json')); }
      if (!man || man.kind !== KIND) throw PkgError('NOT_PKG', MSG.NOT_PKG);
      var f = man.format; if (typeof f !== 'number' || !isFinite(f) || f < 1 || Math.floor(f) !== f) throw PkgError('OLDER', MSG.OLDER(String(f)));
      if (f > FORMAT) throw PkgError('NEWER', MSG.NEWER(f, man.appVersion));
      if (!Array.isArray(man.entries) || !man.id || !man.created) throw PkgError('TAMPERED', MSG.TAMPERED('manifest.json'));
      var listed = {}; man.entries.forEach(function (e) { listed[e.path] = e; });
      dir.forEach(function (e) { if (e.name !== 'manifest.json' && !listed[e.name]) throw PkgError('TAMPERED', MSG.TAMPERED(e.name + ' (not in the manifest)')); });
      var total = 0; man.entries.forEach(function (e) { total += e.size || 0; }); var done = 0;
      for (var i = 0; i < man.entries.length; i++) {
        var me2 = man.entries[i], ze = byName[me2.path]; if (!ze) throw PkgError('TAMPERED', MSG.TAMPERED(me2.path + ' (missing)'));
        if (ze.usize !== me2.size || ze.csize !== me2.size) throw PkgError('TAMPERED', MSG.TAMPERED(me2.path));
        var rng = await dataRange(file, ze), part = file.slice(rng[0], rng[1]), dg = await digestBlob(part, async function (n) { done += n; if (prog) await prog('Checking ' + me2.path.replace(/^files\//, ''), total ? done / total : 1); });
        if (dg.sha256 !== me2.sha256 || (dg.crc >>> 0) !== (ze.crc >>> 0)) throw PkgError('TAMPERED', MSG.TAMPERED(me2.path));
        me2._range = rng;
      }
      var sj = man.entries.filter(function (e) { return e.path === 'session.json'; })[0]; if (!sj) throw PkgError('TAMPERED', MSG.TAMPERED('session.json (missing)'));
      var session; try { session = JSON.parse(dec.decode(await readRange(file, sj._range[0], sj._range[1]))); } catch (e) { throw PkgError('TAMPERED', MSG.TAMPERED('session.json')); }
      var kgE = man.entries.filter(function (e) { return e.path === 'known-good.json'; })[0], kg = null;
      if (kgE) { try { kg = JSON.parse(dec.decode(await readRange(file, kgE._range[0], kgE._range[1]))); } catch (e) { throw PkgError('TAMPERED', MSG.TAMPERED('known-good.json')); } }
      return { manifest: man, session: session, knownGood: kg, file: file, entries: listed };
    };

    /* ---------- per-page access (files, math, selection) ---------- */
    function T1S() { return window.__T1S; }
    function stripMath(s) { return s && s.S ? s.S.maths.map(function (m) { return { id: m.id, expr: m.expr, on: m.on, color: m.color, bypass: m.bypass, hp: m.hp, lp: m.lp, phase: m.phase }; }) : []; }
    function addStripMath(s, list) { if (!s || !s.S) return; s.S.maths.length = 0; (list || []).forEach(function (d) { var m = s.add(d.expr, d.id); if (m) { m.on = d.on; m.color = d.color || m.color; m.bypass = !!d.bypass; if (d.hp) m.hp = d.hp; if (d.lp) m.lp = d.lp; m.phase = d.phase || 0; } }); if (s.rerender) s.rerender(); if (s.draw) s.draw(); }
    var P = {
      1: { src: function (r) { return r.file; }, load: function (fs) { return loadFiles(fs); }, select: async function (i) { state.active = i; state.cycle = 0; renderAll(); }, math: function () { return stripMath(window.__T1S); }, setMath: function (l) { addStripMath(window.__T1S, l); } },
      2: { src: function (r) { return r.file; }, load: function (fs) { return K.addFiles(fs); }, select: function (i) { return K.select(i); }, math: function () { return stripMath(K.strip); }, setMath: function (l) { addStripMath(K.strip, l); } },
      3: { src: function (r) { return r.file; }, load: function (fs) { return W.loadFiles(fs); }, select: async function (i) { W.setSolo(i); }, math: function () { return W.maths.map(function (m) { return { id: m.id, def: m.def, on: m.on, color: m.color, phase: m.phase, off: m.off, scl: m.scl, hp: m.hp, lp: m.lp }; }); }, setMath: function (l) { W.maths = []; W.order = (W.order || []).filter(function (id) { return !W.maths.some(function (m) { return m.id === id; }); }); (l || []).forEach(function (d) { var m = W.addMath(d.def, d.id); if (m) { m.on = d.on; m.color = d.color || m.color; m.phase = d.phase || 0; m.off = d.off || 0; m.scl = d.scl === undefined ? 1 : d.scl; if (d.hp) m.hp = d.hp; if (d.lp) m.lp = d.lp; } }); W.rebuild(); } },
      4: { src: function (r) { return r.file; }, load: function (fs) { return T4.addFiles(fs); }, select: function (i) { return T4.select(i); }, math: function () { return stripMath(T4.strip); }, setMath: function (l) { addStripMath(T4.strip, l); }, // 2.5.1 item 12: Cam-to-Crank signal picks per capture
        extra: function () { if (T4.stash) T4.stash(); return { tPick: T4.files.map(function (e) { return e.tPick || null; }) }; },
        setExtra: function (x) { if (!x || !x.tPick) return; T4.files.forEach(function (e, i) { if (x.tPick[i]) e.tPick = Object.assign({}, x.tPick[i]); }); var e = T4.files[T4.activeIdx]; if (e && e.tPick) { T4.tPick = Object.assign({}, e.tPick); if (T4.pickOptions) T4.pickOptions(); return T4.run(); } } },
      5: { src: function (r) { return r._src; }, load: function (fs) { return F.loadFiles(fs); }, select: async function (i) { F.activate(i); F.renderFiles(); F.rebuild(true); }, key: function (r) { return (r.fileName || '') + '|' + r.module + '#' + r.index; }, math: function () { return F.maths.map(function (m) { return { id: m.id, label: m.label, def: m.def, on: m.on, color: m.color }; }); }, setMath: function (l) { (l || []).forEach(function (d) { var m = F.addMath(d.id, d.def, d.label); if (m) { m.on = d.on; if (d.color) m.color = d.color; } }); F.renderMath(); F.render(); } },
      6: { src: function (r) { return r._src; }, load: function (fs) { return C6.loadFiles(fs); }, select: async function (i) { C6.activate(i); C6.renderAll(); }, math: function () { return C6.maths.map(function (m) { return { sid: m.sid, expr: m.expr, label: m.label, color: m.color, on: m.on }; }); }, setMath: function (l) { (l || []).forEach(function (d) { var m = C6.addMath(d.sid, d.expr, d.label); if (m) { m.on = d.on; if (d.color) m.color = d.color; } }); C6.renderMathList(); C6.renderPlots(); } },
      7: { src: function (r) { return r.file; }, load: function (fs) { return V.addFiles(Array.from(fs)); }, select: async function (i) { V.select(i); }, math: function () { return V.getState(); }, setMath: function (st) { V.setState(st); } },
      // 2.5.0-pre: Ignition Analysis (8) and Electronics Analysis (9); their page objects live in dta25.js (window.DTA25.pages)
      8: pg25(8), 9: pg25(9)
    };
    function pg25(p) { var g = function () { return window.DTA25 && window.DTA25.pages[p]; }; return { src: function (r) { return r.file; }, load: function (fs) { return g().load(fs); }, select: function (i) { return g().select(i); }, math: function () { return g() ? g().math() : []; }, setMath: function (l) { return g().setMath(l); }, extra: function () { return g() ? g().extra() : null; }, setExtra: function (x) { return g().setExtra(x); } }; }
    var V = window.__V, W = window.__W, T4 = window.__T4, F = window.__F, C6 = window.__C6;
    function pagesWithData() { var out = []; for (var p = 1; p <= NPAGES; p++) { var m = CapBar.models[p]; if (m && m.items().length) out.push(p); } return out; }

    /* ---------- export ---------- */
    function safeName(n) { return String(n || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 120) || 'file'; }
    PKG.collect = function () {
      var session = { format: FORMAT, page: state.tab, pages: {}, vins: {}, settings: PRESET.collect(), cards: window.__CC ? window.__CC.state() : {} }, sources = [], issues = [];
      for (var p = 1; p <= NPAGES; p++) {
        var m = CapBar.models[p], io = P[p], items = m ? m.items() : [], pg = { sources: [], items: [], active: m ? m.active() : -1, math: io.math() }, byObj = new Map(), k = 0;
        items.forEach(function (it, idx) {
          var src = io.src(it.ref); if (!src || typeof src.slice !== 'function') { issues.push(PAGE_NAMES[p] + ': \u201c' + (it.name || 'capture') + '\u201d has no original file to save.'); return; }
          var si = byObj.get(src); if (si === undefined) { si = pg.sources.length; byObj.set(src, si); var path = 'files/p' + p + '/' + (++k) + '_' + safeName(src.name || it.name); pg.sources.push({ path: path, name: src.name || it.name, size: src.size }); sources.push({ path: path, blob: src, page: p }); }
          var d = { src: si, name: it.name, label: CapBar.label(it) }; if (io.key) d.key = io.key(it.ref); pg.items.push(d);
        });
        if (io.extra) { try { var ex = io.extra(); if (ex) pg.extra = ex; } catch (e) { issues.push(PAGE_NAMES[p] + ': page settings not saved (' + (e.message || e) + ').'); } }
        session.pages[p] = pg; var v = CapBar.vinOf(p); session.vins[p] = { vin: v.vin, vehicle: v.vehicle, source: v.source };
      }
      var kgv = {}, kg = window.__KG; if (kg) { [CapBar.vinOf(2).vin, ($('kgw_refSel') || {}).value].forEach(function (v) { if (v && kg.db.entries[v]) kgv[v] = kg.db.entries[v]; }); session.compareVin = ($('kgw_refSel') || {}).value || ''; }
      try { if (window.DTAPkg) session.dta = DTAPkg.collect(); } catch (e) { issues.push('2.4 extras not saved (' + (e.message || e) + ').'); } // v2.4: roles, vehicle records, card zoom, KG tolerances
      return { session: session, sources: sources, issues: issues, knownGood: { kind: 'onsitepass-known-good-db', version: 1, entries: kgv } };
    };
    PKG.build = async function (prog, sink) { // returns { name, size, manifest }
      var c = PKG.collect(); if (c.issues.length) throw new Error(c.issues.join(' '));
      if (!pagesWithData().length && !Object.keys(c.session.vins).some(function (p) { return c.session.vins[p].vin; })) throw new Error('Nothing to export yet \u2014 load a capture (or enter a VIN) on any page first.');
      var jobs = [{ path: MARKER, data: enc.encode(MARKER_TEXT), role: 'marker' }, { path: 'session.json', data: enc.encode(JSON.stringify(c.session)), role: 'session' }, { path: 'known-good.json', data: enc.encode(JSON.stringify(c.knownGood)), role: 'known-good' }];
      c.sources.forEach(function (s) { jobs.push({ path: s.path, blob: s.blob, role: 'capture', page: s.page }); });
      var total = jobs.reduce(function (a, j) { return a + (j.data ? j.data.length : j.blob.size); }, 0), done = 0;
      if (total > 4000000000) throw new Error('This session is too large for one package (the format has a 4 GB limit). Remove some captures and try again.');
      for (var i = 0; i < jobs.length; i++) {
        var j = jobs[i]; if (j.data) { j.dg = { sha256: PKG.sha256(j.data), crc: PKG.crc32(j.data), size: j.data.length }; done += j.data.length; }
        else j.dg = await digestBlob(j.blob, async function (n) { done += n; if (prog) await prog('Reading ' + j.path.replace(/^files\//, ''), 0.5 * done / Math.max(1, total)); });
      }
      var man = { kind: KIND, format: FORMAT, appVersion: APPV, created: new Date().toISOString(), id: (crypto.randomUUID ? crypto.randomUUID() : 'pkg-' + Date.now().toString(36) + Math.random().toString(36).slice(2)), page: state.tab, pageName: PAGE_NAMES[state.tab],
        vins: Object.keys(c.session.vins).filter(function (p) { return c.session.vins[p].vin; }).map(function (p) { return { page: +p, vin: c.session.vins[p].vin, vehicle: c.session.vins[p].vehicle }; }),
        entries: jobs.map(function (j) { var e = { path: j.path, size: j.dg.size, sha256: j.dg.sha256, role: j.role }; if (j.page) e.page = j.page; return e; }) };
      var mj = enc.encode(JSON.stringify(man, null, 1)), mjob = { path: 'manifest.json', data: mj, dg: { crc: PKG.crc32(mj), size: mj.length } };
      var order = [jobs[0], mjob].concat(jobs.slice(1)), dt = dosTime(new Date()), off = 0, central = [], written = 0;
      for (i = 0; i < order.length; i++) {
        var o = order[i], hd = localHeader(o.path, o.dg.crc, o.dg.size, dt); central.push(centralHeader(o.path, o.dg.crc, o.dg.size, off, dt)); off += hd.length + o.dg.size; if (off > 4000000000) throw new Error('This session is too large for one package (4 GB limit).');
        await sink.write(hd);
        if (o.data) await sink.write(o.data); else await sink.writeBlob(o.blob, async function (n) { written += n; if (prog) await prog('Writing ' + o.path.replace(/^files\//, ''), 0.5 + 0.5 * written / Math.max(1, total)); });
      }
      var cdSize = central.reduce(function (a, b) { return a + b.length; }, 0); for (i = 0; i < central.length; i++) await sink.write(central[i]); await sink.write(eocd(order.length, cdSize, off));
      return { manifest: man, size: off + cdSize + 22 };
    };
    function webSink() { var parts = []; return { parts: parts, write: async function (u) { parts.push(u); }, writeBlob: async function (b, onBytes) { parts.push(b); if (onBytes) await onBytes(b.size); } }; }
    function nativeSink(h) { return { write: async function (u) { await h.write(u); }, writeBlob: async function (b, onBytes) { for (var a = 0; a < b.size; a += CHUNK) { var u = await readRange(b, a, Math.min(b.size, a + CHUNK)); await h.write(u); if (onBytes) await onBytes(u.length); } } }; }
    function defaultName() { var v = CapBar.vinOf(state.tab).vin || ''; for (var p = 1; p <= NPAGES && !v; p++) v = CapBar.vinOf(p).vin; var d = new Date(); return 'DTA-Package_' + (v || 'session') + '_' + d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) + '.scopepkg'; }
    PKG.exportPackage = async function (opt) {
      opt = opt || {}; if (PKG.busy) return; PKG.busy = true; var name = defaultName();
      try {
        dlg.open('Export Package', 'Preparing\u2026', 0);
        var prog = async function (m, f) { dlg.progress(m, f); await new Promise(function (r) { setTimeout(r, 0); }); }, res;
        if (PKG.native && PKG.native.save && !opt.web) {
          var h = await PKG.native.save(name); if (!h) { dlg.close(); return null; }
          try { res = await PKG.build(prog, nativeSink(h)); await h.close(true); } catch (e) { try { await h.close(false); } catch (e2) { } throw e; }
          name = h.name || name;
        } else {
          var sink = webSink(); res = await PKG.build(prog, sink); var blob = new Blob(sink.parts, { type: 'application/zip' });
          var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
        }
        PKG.lastOk = { name: name, size: res.size, id: res.manifest.id, entries: res.manifest.entries.length };
        dlg.open('Package saved', esc(name) + ' (' + (res.size / 1048576).toFixed(1) + ' MB, ' + res.manifest.entries.length + ' items). A .scopepkg file is a zip file; Load Package opens it on this page or another computer.', null, [['OK']]); return PKG.lastOk;
      } catch (e) { console.warn(e); dlg.open('Export Package couldn\u2019t finish', esc(e.message || e), null, [['OK']]); PKG.lastError = { code: 'EXPORT', message: String(e.message || e) }; return null; }
      finally { PKG.busy = false; }
    };

    /* ---------- restore ---------- */
    function namedSlice(file, a, b, name) { var s = file.slice(a, b); if (typeof File === 'function' && s instanceof Blob) return new File([s], name, { type: 'application/octet-stream' }); try { Object.defineProperty(s, 'name', { value: name, configurable: true }); } catch (e) { s.name = name; } return s; }
    function resetPage(p) {
      var m = CapBar.models[p]; if (!m) return; var guard = 500;
      if (p === 3) window.__W.solo = -1;
      if (p === 5) { F.closeSession(); return; }
      while (guard-- > 0) { var items = m.items(); if (!items.length) break; var act = m.active(), i = 0; if (items.length > 1 && act === 0) i = 1; m.remove(i); }
      if (p === 1 || p === 2 || p === 4) { var st = p === 1 ? window.__T1S : p === 2 ? K.strip : T4.strip; if (st && st.S) { st.S.maths.length = 0; if (st.rerender) st.rerender(); } }
    }
    PKG.restore = async function (v, prog) {
      var S = v.session, man = v.manifest, notes = [], errs = [], file = v.file;
      for (var p = 1; p <= NPAGES; p++) resetPage(p);
      var pageList = Object.keys(S.pages || {}).map(Number).filter(function (p) { return p >= 1 && p <= NPAGES; }).sort(function (a, b) { return a - b; }), nfiles = 0, nd = 0;
      pageList.forEach(function (p) { nfiles += S.pages[p].sources.length; });
      for (var pi = 0; pi < pageList.length; pi++) {
        p = pageList[pi]; var pg = S.pages[p]; if (!pg.sources.length) continue; var files = [];
        pg.sources.forEach(function (s) { var me = v.entries[s.path]; files.push(namedSlice(file, me._range[0], me._range[1], s.name)); });
        for (var fi = 0; fi < files.length; fi++) { nd++; if (prog) await prog('Loading ' + PAGE_NAMES[p] + ': ' + pg.sources[fi].name, nd / nfiles); await P[p].load([files[fi]]); }
        if (p === 5 && pg.items.some(function (d) { return d.key; })) { var want = {}; pg.items.forEach(function (d) { want[d.key] = 1; }); var ms = CapBar.models[5], guard = 200; for (var q = ms.items().length - 1; q >= 0 && guard-- > 0; q--) { var it = ms.items()[q]; if (it && !want[P[5].key(it.ref)]) ms.remove(q); } }
        var have = CapBar.models[p].items().length; if (have !== pg.items.length) errs.push(PAGE_NAMES[p] + ': ' + have + ' of ' + pg.items.length + ' capture(s) could be re-imported.');
      }
      try { if (S.settings) PRESET.apply(S.settings); } catch (e) { errs.push('Some saved settings could not be applied (' + (e.message || e) + ').'); }
      for (pi = 0; pi < pageList.length; pi++) { p = pageList[pi]; pg = S.pages[p]; var mm = CapBar.models[p], its = mm.items(); if (!its.length) continue;
        pg.items.forEach(function (d, i) { if (its[i] && d.label) CapBar.setLabel(its[i].ref, d.label); });
        if (pg.active >= 0 && pg.active < its.length) { if (mm.active() !== pg.active || p === 5) await P[p].select(pg.active); }
        try { if (p === 7) { if (pg.math) P[7].setMath(pg.math); } else if (pg.math && pg.math.length) await P[p].setMath(pg.math); } catch (e) { errs.push(PAGE_NAMES[p] + ' math: ' + (e.message || e)); }
        try { if (pg.extra && P[p].setExtra) await P[p].setExtra(pg.extra); } catch (e) { errs.push(PAGE_NAMES[p] + ' settings: ' + (e.message || e)); } }
      for (p = 1; p <= NPAGES; p++) { var sv = S.vins && S.vins[p]; if (sv) { var tv = CapBar.vinOf(p); tv.vin = sv.vin || ''; tv.vehicle = Object.assign({ year: '', make: '', model: '', trim: '', engine: '' }, sv.vehicle || {}); tv.source = sv.source || ''; tv.message = ''; } }
      var kg = window.__KG;
      if (kg && v.knownGood && v.knownGood.entries) { var added = 0; for (var vin in v.knownGood.entries) { if (!kg.db.entries[vin]) { kg.db.entries[vin] = v.knownGood.entries[vin]; await kg.persist(vin); added++; } else notes.push('Kept the reference already saved here for ' + vin + '.'); } kg.renderList(); kg.renderCompareSel(); if (S.compareVin && kg.db.entries[S.compareVin]) $('kgw_refSel').value = S.compareVin; kg.syncVin(); }
      try { if (window.DTAPkg) await DTAPkg.restore(S.dta || null, S); } catch (e) { errs.push('Some 2.4 settings could not be applied (' + (e.message || e) + ').'); }
      if (window.__CC && S.cards) { window.__CC.setState(S.cards); }
      var tb = document.querySelector('#tabs button[data-tab="' + (S.page || 1) + '"]'); if (tb) tb.click();
      CapBar.render(); CapBar.renderVin(); document.dispatchEvent(new Event('capbar-vin'));
      return { errors: errs, notes: notes, files: nfiles };
    };
    PKG.loadPackage = async function (file) {
      if (PKG.busy) return null; PKG.busy = true; PKG.lastError = null;
      try {
        dlg.open('Load Package', 'Checking the package\u2026', 0);
        var prog = async function (m, f) { dlg.progress(m, f); await new Promise(function (r) { setTimeout(r, 0); }); }, v;
        try { v = await PKG.validate(file, prog); } catch (e) { var code = e.code || 'CORRUPT', msg = e.code ? e.message : MSG.CORRUPT; if (!e.code) console.warn(e); PKG.lastError = { code: code, message: msg }; dlg.open('Load Package couldn\u2019t open this file', esc(msg), null, [['OK']], 'err'); return null; }
        if (pagesWithData().length) { var go = await dlg.ask('Replace what is loaded?', 'Loading this package replaces everything currently loaded on all pages (captures, math channels, VINs). The package was checked and is valid (' + v.manifest.entries.length + ' items, made ' + esc(String(v.manifest.created).slice(0, 10)) + ').', [['Replace everything', true], ['Cancel', false]]); if (!go) { dlg.close(); return null; } }
        dlg.open('Load Package', 'Restoring\u2026', 0); var r = await PKG.restore(v, prog); PKG.lastOk = { id: v.manifest.id, files: r.files, errors: r.errors };
        dlg.open(r.errors.length ? 'Package loaded with notes' : 'Package loaded', 'Restored ' + r.files + ' capture file(s), VINs, math channels and settings; you are back on ' + esc(PAGE_NAMES[state.tab]) + '.' + (r.errors.concat(r.notes).length ? '<ul>' + r.errors.concat(r.notes).map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>' : ''), null, [['OK']]); return r;
      } catch (e) { console.warn(e); PKG.lastError = { code: 'LOAD', message: String(e.message || e) }; dlg.open('Load Package hit a problem', esc(e.message || e), null, [['OK']], 'err'); return null; }
      finally { PKG.busy = false; }
    };

    /* ---------- dialog + header buttons ---------- */
    var css = document.createElement('style'); css.textContent = '#pkgDlg{position:fixed;inset:0;background:rgba(15,23,42,.45);z-index:9999;display:flex;align-items:center;justify-content:center}#pkgDlg.hide{display:none}#pkgDlg .box{background:#fff;border-radius:10px;padding:16px 20px;max-width:560px;min-width:340px;box-shadow:0 12px 40px rgba(0,0,0,.3)}#pkgDlg h3{margin:0 0 8px;font-size:15px}#pkgDlg .m{font-size:13px;line-height:1.45}#pkgDlg.err h3{color:#b42318}#pkgDlg .bar{height:8px;background:#e5e7eb;border-radius:4px;margin:10px 0 4px;overflow:hidden}#pkgDlg .bar i{display:block;height:100%;background:#1f4e9c;width:0}#pkgDlg .pm{font-size:12px;color:#667}#pkgDlg .bt{margin-top:12px;text-align:right}#pkgDlg .bt button{margin-left:8px}@media print{#pkgDlg,#pkgBar{display:none!important}}'; document.head.appendChild(css);
    var dEl = document.createElement('div'); dEl.id = 'pkgDlg'; dEl.className = 'hide noprint'; dEl.setAttribute('role', 'dialog'); dEl.innerHTML = '<div class="box"><h3 id="pkgT"></h3><div class="m" id="pkgM"></div><div class="bar" id="pkgB"><i></i></div><div class="pm" id="pkgP"></div><div class="bt" id="pkgBt"></div></div>'; document.body.appendChild(dEl);
    var dlg = {
      open: function (t, m, f, btns, cls) { dEl.className = cls || ''; $('pkgT').textContent = t; $('pkgM').innerHTML = m; $('pkgB').classList.toggle('hide', f === null || f === undefined); $('pkgP').textContent = ''; $('pkgB').firstChild.style.width = Math.round((f || 0) * 100) + '%'; var bt = $('pkgBt'); bt.innerHTML = ''; (btns || []).forEach(function (b) { var x = document.createElement('button'); x.type = 'button'; x.textContent = b[0]; x.setAttribute('data-pkg-btn', b[0]); x.onclick = function () { dlg.close(); }; bt.appendChild(x); }); },
      progress: function (m, f) { $('pkgB').firstChild.style.width = Math.round(Math.min(1, f) * 100) + '%'; $('pkgP').textContent = m + ' \u2014 ' + Math.round(Math.min(1, f) * 100) + '%'; },
      close: function () { dEl.className = 'hide'; },
      ask: function (t, m, btns) { return new Promise(function (res) { dlg.open(t, m, null, [], ''); var bt = $('pkgBt'); btns.forEach(function (b) { var x = document.createElement('button'); x.type = 'button'; x.textContent = b[0]; x.setAttribute('data-pkg-btn', b[0]); if (b[1]) x.className = 'pri'; x.onclick = function () { res(b[1]); }; bt.appendChild(x); }); }); }
    };
    var bar = document.createElement('span'); bar.className = 'hgrp noprint'; bar.id = 'pkgBar';
    bar.innerHTML = '<button type="button" id="pkgExport" title="Save everything on every page \u2014 all loaded capture files (original bytes), VINs, math channels, settings and known-good references \u2014 into ONE .scopepkg file. A .scopepkg file is a zip.">Export Package</button><button type="button" id="pkgLoad" title="Open a .scopepkg file made with Export Package. Only those files are accepted. It replaces what is loaded now.">Load Package</button><input type="file" id="pkgIn" accept=".scopepkg" class="hide">';
    $('ccBar').insertAdjacentElement('afterend', bar);
    $('pkgExport').onclick = function () { PKG.exportPackage(); };
    $('pkgLoad').onclick = async function () { if (PKG.native && PKG.native.open) { var f = await PKG.native.open(); if (f) PKG.loadPackage(f); } else $('pkgIn').click(); };
    $('pkgIn').onchange = function () { var f = this.files && this.files[0]; this.value = ''; if (f) PKG.loadPackage(f); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !dEl.classList.contains('hide') && !PKG.busy) dlg.close(); });
  })();
