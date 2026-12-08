/* ===== ICP engine: pure functions, no DOM. Shared verbatim by the page and the Node verification test. ===== */
(function (root) {
  'use strict';
  var TO_PSI = { psi: 1, bar: 14.503773773, kPa: 0.145037738, inHg: 0.491154147, mbar: 0.014503774 };
  var UNITS = ['psi', 'bar', 'kPa', 'inHg'];
  function convert(v, from, to) { if (from === to) return v; return v * TO_PSI[from] / TO_PSI[to]; }
  function normUnit(u) {
    if (!u) return null; var s = String(u).replace(/[()\s]/g, '').toLowerCase();
    if (s === 'psi' || s === 'psig' || s === 'psia') return 'psi';
    if (s === 'bar') return 'bar'; if (s === 'mbar') return 'mbar';
    if (s === 'kpa') return 'kPa'; if (s === 'inhg') return 'inHg';
    return null;
  }

  /* ---------- MATLAB v5 (.mat) reader ---------- */
  var MI = { INT8: 1, UINT8: 2, INT16: 3, UINT16: 4, INT32: 5, UINT32: 6, SINGLE: 7, DOUBLE: 9, INT64: 12, UINT64: 13, MATRIX: 14, COMPRESSED: 15, UTF8: 16, UTF16: 17, UTF32: 18 };
  var MI_SIZE = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 4, 6: 4, 7: 4, 9: 8, 12: 8, 13: 8, 16: 1, 17: 2, 18: 4 };
  function readTag(dv, p, le) {
    var w = dv.getUint32(p, le);
    if ((w >>> 16) !== 0) return { type: w & 0xffff, n: w >>> 16, data: p + 4, next: p + 8, small: true };
    var n = dv.getUint32(p + 4, le);
    return { type: w, n: n, data: p + 8, next: p + 8 + Math.ceil(n / 8) * 8, small: false };
  }
  function readNumeric(dv, buf, tag, le, asFloat32, notes, name) {
    var sz = MI_SIZE[tag.type]; if (!sz) throw new Error('Unsupported MAT data type ' + tag.type);
    var avail = Math.max(0, Math.min(tag.n, buf.byteLength - tag.data)), cnt = Math.floor(avail / sz), p = tag.data, i;
    if (avail < tag.n && notes) notes.push('Variable "' + (name || '?') + '" ends ' + (tag.n - avail).toLocaleString() + ' bytes past end of file: declared ' + Math.floor(tag.n / sz).toLocaleString() + ' samples, read ' + cnt.toLocaleString() + ' complete samples.');
    // zero-copy view straight onto the file buffer when possible (little-endian, aligned float32)
    if (tag.type === MI.SINGLE && le && (p % 4 === 0) && asFloat32) return new Float32Array(buf, p, cnt);
    var out = asFloat32 ? new Float32Array(cnt) : new Float64Array(cnt);
    if (tag.type === MI.SINGLE && le && (p % 4 === 0)) { var f = new Float32Array(buf, p, cnt); for (i = 0; i < cnt; i++) out[i] = f[i]; return out; }
    if (tag.type === MI.DOUBLE && le && (p % 8 === 0)) { out.set(new Float64Array(buf, p, cnt)); return out; }
    for (i = 0; i < cnt; i++, p += sz) {
      switch (tag.type) {
        case 1: out[i] = dv.getInt8(p); break; case 2: case 16: out[i] = dv.getUint8(p); break;
        case 3: out[i] = dv.getInt16(p, le); break; case 4: case 17: out[i] = dv.getUint16(p, le); break;
        case 5: out[i] = dv.getInt32(p, le); break; case 6: case 18: out[i] = dv.getUint32(p, le); break;
        case 7: out[i] = dv.getFloat32(p, le); break; case 9: out[i] = dv.getFloat64(p, le); break;
        case 12: out[i] = Number(dv.getBigInt64(p, le)); break; case 13: out[i] = Number(dv.getBigUint64(p, le)); break;
      }
    }
    return out;
  }
  function parseMatrix(buf, start, end, le, notes) {
    end = Math.min(end, buf.byteLength);
    var dv = new DataView(buf), p = start;
    var t = readTag(dv, p, le); var cls = dv.getUint32(t.data, le) & 0xff; p = t.next;      // array flags
    t = readTag(dv, p, le); var dims = Array.from(readNumeric(dv, buf, t, le, false)); p = t.next; // dimensions
    t = readTag(dv, p, le); var name = ''; for (var i = 0; i < t.n; i++) name += String.fromCharCode(dv.getUint8(t.data + i)); p = t.next;
    var count = dims.reduce(function (a, b) { return a * b; }, 1);
    if (cls === 4) { // char
      t = readTag(dv, p, le); var codes = readNumeric(dv, buf, t, le, false, notes, name), s = '';
      for (i = 0; i < codes.length; i++) s += String.fromCharCode(codes[i]);
      return { name: name, cls: 'char', dims: dims, value: s };
    }
    if (cls >= 6 && cls <= 15) { // numeric classes
      if (p + 8 > end) { if (notes) notes.push('Variable "' + name + '" has no data before end of file.'); return { name: name, cls: 'numeric', dims: dims, value: new Float64Array(0) }; }
      t = readTag(dv, p, le);
      var big = count > 16;
      var v = readNumeric(dv, buf, t, le, big, notes, name);
      return { name: name, cls: 'numeric', dims: dims, value: v, scalar: count === 1 ? v[0] : undefined, mtype: t.type };
    }
    return { name: name, cls: 'other(' + cls + ')', dims: dims, value: null };
  }
  async function inflate(u8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser has no DecompressionStream; re-export the .mat uncompressed or use the .csv export.');
    var ds = new DecompressionStream('deflate');
    var stream = new Blob([u8]).stream().pipeThrough(ds);
    return await new Response(stream).arrayBuffer();
  }
  async function readElements(buf, p, end, le, vars, info) {
    var dv = new DataView(buf);
    while (p + 8 <= end) {
      var t = readTag(dv, p, le);
      if (t.data + t.n > end) info.notes.push('Last MAT element is ' + (t.data + t.n - end).toLocaleString() + ' bytes short of its declared size (file ends early); reading what is present.');
      if (t.type === MI.MATRIX) { try { vars.push(parseMatrix(buf, t.data, Math.min(end, t.data + t.n), le, info.notes)); } catch (err) { info.notes.push('Skipped an unreadable trailing element: ' + err.message); } info.uncompressed++; }
      else if (t.type === MI.COMPRESSED) {
        var inner; try { inner = await inflate(new Uint8Array(buf, t.data, Math.min(t.n, end - t.data))); } catch (err) { if (/DecompressionStream/.test(err.message)) throw err; info.notes.push('Compressed element could not be fully inflated (' + err.message + ').'); p = end; continue; }
        info.compressed++;
        await readElements(inner, 0, inner.byteLength, le, vars, info);
        p = t.data + t.n; continue; // compressed elements are not padded
      }
      p = t.next;
    }
  }
  async function parseMat(buf, fileName) {
    if (buf.byteLength < 136) throw new Error('File too small to be a MATLAB v5 .mat');
    var head = new Uint8Array(buf, 0, 128), text = '';
    for (var i = 0; i < 116; i++) { if (!head[i]) break; text += String.fromCharCode(head[i]); }
    var ver = new DataView(buf).getUint16(124, true);
    var ei = String.fromCharCode(head[126], head[127]);
    if (/^MATLAB 7\.3/.test(text) || text.indexOf('HDF') >= 0) throw new Error('MATLAB v7.3 (HDF5) .mat is not supported; export from PicoScope as MATLAB v5 (default) or CSV.');
    if (ei !== 'IM' && ei !== 'MI') throw new Error('Not a MATLAB v5 .mat file (missing IM/MI endian marker)');
    var le = ei === 'IM';
    var vars = [], info = { compressed: 0, uncompressed: 0, notes: [] };
    await readElements(buf, 128, buf.byteLength, le, vars, info);
    var byName = {}; vars.forEach(function (v) { byName[v.name] = v; });
    function num(n) { return byName[n] && byName[n].scalar !== undefined ? byName[n].scalar : undefined; }
    var dt = num('Tinterval'), t0 = num('Tstart') || 0;
    var channels = [];
    vars.forEach(function (v) {
      if (v.cls === 'numeric' && v.value && v.value.length > 16 && /^[A-H]$/.test(v.name))
        channels.push({ key: v.name, name: 'Channel ' + v.name, unit: null, data: v.value });
    });
    if (!channels.length) vars.forEach(function (v) { // fallback: any long vector except a time vector
      if (v.cls === 'numeric' && v.value && v.value.length > 16 && !/^(T|time|t)$/i.test(v.name))
        channels.push({ key: v.name, name: v.name, unit: null, data: v.value });
    });
    if (!dt && byName.T && byName.T.value && byName.T.value.length > 1) { dt = byName.T.value[1] - byName.T.value[0]; t0 = byName.T.value[0]; }
    if (!dt) throw new Error('No Tinterval (sample interval) found in .mat');
    if (!channels.length) throw new Error('No channel arrays (A, B, C…) found in .mat');
    // unit strings, if PicoScope ever writes them (e.g. A_Unit / Units); otherwise null => caller default
    channels.forEach(function (c) {
      var u = byName[c.key + '_Unit'] || byName[c.key + 'Unit'] || byName[c.key + '_units'];
      if (u && u.cls === 'char') c.unit = normUnit(u.value) || null, c.unitRaw = u.value;
    });
    return {
      source: 'mat', fileName: fileName || '', dt: dt, tStart: t0, n: Math.max.apply(null, channels.map(function (c) { return c.data.length; })), channels: channels,
      meta: { header: text.trim(), version: byName.Version && byName.Version.value, lengthField: num('Length'), requestedLength: num('RequestedLength'), extraSamples: num('ExtraSamples'), compressedElements: info.compressed, notices: info.notes, matrixElements: info.uncompressed, varNames: vars.map(function (v) { return v.name; }) }
    };
  }


  /* ---------- streaming .mat reader (Blob.slice, low-RAM) ----------
     Reads a File/Blob in pieces: headers via small slices, big channel arrays in 16 MB chunks straight into
     Float32Array (never holds the whole file in memory). Optional min/max-envelope decimation for huge files. */
  var CHUNK = 16 * 1024 * 1024;
  function blobSrc(blob, start, end) {
    var pos = start;
    return { read: async function (n) { var e = Math.min(end, pos + n); if (e <= pos) return new Uint8Array(0); var ab = await blob.slice(pos, e).arrayBuffer(); pos = e; return new Uint8Array(ab); },
      skip: async function (n) { pos = Math.min(end, pos + n); }, left: function () { return end - pos; } };
  }
  function inflateSrc(blob, notes) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser has no DecompressionStream; re-export the .mat uncompressed or use the .csv export.');
    var reader = blob.stream().pipeThrough(new DecompressionStream('deflate')).getReader(), chunks = [], have = 0, done = false;
    async function fill(n) { while (have < n && !done) { var r; try { r = await reader.read(); } catch (err) { done = true; notes.push('Compressed element could not be fully inflated (' + (err.message || err) + '); reading what was recovered.'); break; } if (r.done) { done = true; break; } chunks.push(r.value); have += r.value.length; } }
    var src = { read: async function (n) { await fill(n); var take = Math.min(n, have), out = new Uint8Array(take), o = 0; while (o < take) { var c = chunks[0], k = Math.min(c.length, take - o); out.set(c.subarray(0, k), o); o += k; if (k === c.length) chunks.shift(); else chunks[0] = c.subarray(k); } have -= take; return out; },
      skip: async function (n) { while (n > 0) { var r = await src.read(Math.min(n, CHUNK)); if (!r.length) break; n -= r.length; } }, left: function () { return done && !have ? 0 : Infinity; } };
    return src;
  }
  function u8dv(u8) { return new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  async function readTagS(src, le) { // returns {type, n, small, bytes(inline for small)}
    var h = await src.read(8); if (h.length < 8) return null; var dv = u8dv(h), w = dv.getUint32(0, le);
    if ((w >>> 16) !== 0) return { type: w & 0xffff, n: w >>> 16, small: true, inline: h.slice(4, 4 + (w >>> 16)) };
    return { type: w, n: dv.getUint32(4, le), small: false };
  }
  async function readBody(src, t) { if (t.small) return t.inline; var pad = Math.ceil(t.n / 8) * 8, b = await src.read(pad); return b.subarray(0, Math.min(t.n, b.length)); }
  function convertInto(u8, type, le, out, o) { // decode u8 (whole elements) into out[o..]
    var sz = MI_SIZE[type], cnt = Math.floor(u8.length / sz), dv = u8dv(u8), i, p = 0;
    if (type === MI.SINGLE && le && (u8.byteOffset % 4 === 0)) { out.set(new Float32Array(u8.buffer, u8.byteOffset, cnt), o); return cnt; }
    if (type === MI.DOUBLE && le && (u8.byteOffset % 8 === 0)) { var f = new Float64Array(u8.buffer, u8.byteOffset, cnt); for (i = 0; i < cnt; i++) out[o + i] = f[i]; return cnt; }
    for (i = 0; i < cnt; i++, p += sz) {
      switch (type) {
        case 1: out[o + i] = dv.getInt8(p); break; case 2: case 16: out[o + i] = dv.getUint8(p); break;
        case 3: out[o + i] = dv.getInt16(p, le); break; case 4: case 17: out[o + i] = dv.getUint16(p, le); break;
        case 5: out[o + i] = dv.getInt32(p, le); break; case 6: case 18: out[o + i] = dv.getUint32(p, le); break;
        case 7: out[o + i] = dv.getFloat32(p, le); break; case 9: out[o + i] = dv.getFloat64(p, le); break;
        case 12: out[o + i] = Number(dv.getBigInt64(p, le)); break; case 13: out[o + i] = Number(dv.getBigUint64(p, le)); break;
      }
    }
    return cnt;
  }
  function MinMaxDecimator(k, cap) { // buckets of k samples -> (min,max) in order of occurrence
    this.k = k; this.out = new Float32Array(cap); this.o = 0; this.c = 0; this.lo = Infinity; this.hi = -Infinity; this.li = 0; this.hiI = 0;
  }
  MinMaxDecimator.prototype.push = function (buf, n) {
    var k = this.k, out = this.out;
    for (var i = 0; i < n; i++) { var v = buf[i]; if (v < this.lo) { this.lo = v; this.li = this.c; } if (v > this.hi) { this.hi = v; this.hiI = this.c; } if (++this.c === k) this.flush(); }
  };
  MinMaxDecimator.prototype.flush = function () { if (!this.c) return; if (this.li <= this.hiI) { this.out[this.o++] = this.lo; this.out[this.o++] = this.hi; } else { this.out[this.o++] = this.hi; this.out[this.o++] = this.lo; } this.c = 0; this.lo = Infinity; this.hi = -Infinity; };
  async function parseMatrixS(src, elemN, le, notes, ctx) {
    var t = await readTagS(src, le); if (!t) return null; var fb = await readBody(src, t), cls = u8dv(fb).getUint32(0, le) & 0xff;
    t = await readTagS(src, le); var db = await readBody(src, t), dims = new Float64Array(Math.floor(db.length / MI_SIZE[t.type])); convertInto(db, t.type, le, dims, 0); dims = Array.from(dims);
    t = await readTagS(src, le); var nb = await readBody(src, t), name = ''; for (var i = 0; i < nb.length; i++) name += String.fromCharCode(nb[i]);
    var count = dims.reduce(function (a, b) { return a * b; }, 1);
    if (cls === 4 || (cls >= 6 && cls <= 15)) {
      t = await readTagS(src, le); if (!t) { notes.push('Variable "' + name + '" has no data before end of file.'); return { name: name, cls: cls === 4 ? 'char' : 'numeric', dims: dims, value: cls === 4 ? '' : new Float64Array(0) }; }
      var sz = MI_SIZE[t.type]; if (!sz) throw new Error('Unsupported MAT data type ' + t.type);
      if (cls === 4 || count <= 16 || t.small) { // small: read whole
        var b = await readBody(src, t), arr = new Float64Array(Math.floor(b.length / sz)); convertInto(b, t.type, le, arr, 0);
        if (b.length < t.n) notes.push('Variable "' + name + '" ends ' + (t.n - b.length).toLocaleString() + ' bytes past end of file: declared ' + Math.floor(t.n / sz).toLocaleString() + ' samples, read ' + arr.length.toLocaleString() + ' complete samples.');
        if (cls === 4) { var s = ''; for (i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]); return { name: name, cls: 'char', dims: dims, value: s }; }
        return { name: name, cls: 'numeric', dims: dims, value: arr, scalar: count === 1 ? arr[0] : undefined, mtype: t.type };
      }
      // big numeric array: stream in chunks
      var declared = Math.floor(t.n / sz), dec = ctx.decimateFor ? ctx.decimateFor(name, declared) : 0, out = dec > 1 ? null : new Float32Array(declared), D = dec > 1 ? new MinMaxDecimator(dec, 2 * Math.ceil(declared / dec)) : null;
      var tmp = D ? new Float32Array(Math.floor(CHUNK / sz)) : null, got = 0, remaining = t.n, carry = new Uint8Array(0);
      while (remaining > 0) {
        var want = Math.min(CHUNK, remaining), piece = await src.read(want); if (!piece.length) break; remaining -= piece.length;
        if (carry.length) { var mg = new Uint8Array(carry.length + piece.length); mg.set(carry); mg.set(piece, carry.length); piece = mg; }
        var whole = Math.floor(piece.length / sz) * sz, body = piece.subarray(0, whole); carry = piece.slice(whole);
        if (body.byteOffset % sz) body = body.slice();
        if (D) { var c = convertInto(body, t.type, le, tmp, 0); D.push(tmp, c); got += c; } else got += convertInto(body, t.type, le, out, got);
        if (piece.length < want) break;
        if (ctx.onProgress) ctx.onProgress(name, got, declared);
      }
      var pad = Math.ceil(t.n / 8) * 8 - t.n; if (pad && remaining <= 0) await src.skip(pad);
      if (got < declared) notes.push('Variable "' + name + '" ends ' + ((declared - got) * sz).toLocaleString() + ' bytes past end of file: declared ' + declared.toLocaleString() + ' samples, read ' + got.toLocaleString() + ' complete samples.');
      var value;
      if (D) { D.flush(); value = D.out.subarray(0, D.o); ctx.decimated = ctx.decimated || {}; ctx.decimated[name] = { k: dec, inSamples: got, outSamples: D.o }; }
      else value = got < declared ? out.subarray(0, got) : out;
      return { name: name, cls: 'numeric', dims: dims, value: value, mtype: t.type };
    }
    return { name: name, cls: 'other(' + cls + ')', dims: dims, value: null };
  }
  // opts: { mode: 'auto' | 'full' | 'lowram', thresholdBytes (150 MB), targetRate (200e3), onProgress }
  async function parseMatFile(file, opts) {
    opts = opts || {}; var t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now()), size = file.size, fileName = file.name || opts.name || '';
    if (size < 136) throw new Error('File too small to be a MATLAB v5 .mat');
    var head = new Uint8Array(await file.slice(0, 128).arrayBuffer()), text = '';
    for (var i = 0; i < 116; i++) { if (!head[i]) break; text += String.fromCharCode(head[i]); }
    var ei = String.fromCharCode(head[126], head[127]);
    if (/^MATLAB 7\.3/.test(text) || text.indexOf('HDF') >= 0) throw new Error('MATLAB v7.3 (HDF5) .mat is not supported; export from PicoScope as MATLAB v5 (default) or CSV.');
    if (ei !== 'IM' && ei !== 'MI') throw new Error('Not a MATLAB v5 .mat file (missing IM/MI endian marker)');
    var le = ei === 'IM', vars = [], notes = [], info = { compressed: 0, uncompressed: 0 };
    var mode = opts.mode || 'full', thr = opts.thresholdBytes || 150 * 1024 * 1024, target = opts.targetRate || 200e3;
    var lowRam = mode === 'lowram' || (mode === 'auto' && size > thr);
    // pass 1: index top-level elements; read small ones (scalars, strings) now
    var p = 128, idx = [];
    while (p + 8 <= size) {
      var tg = u8dv(new Uint8Array(await file.slice(p, p + 8).arrayBuffer())), type = tg.getUint32(0, le), n = tg.getUint32(4, le), dataAt = p + 8, end = Math.min(size, dataAt + n);
      if (dataAt + n > size) notes.push('Last MAT element is ' + (dataAt + n - size).toLocaleString() + ' bytes short of its declared size (file ends early); reading what is present.');
      if (type === MI.MATRIX) { info.uncompressed++; idx.push({ kind: 'm', at: dataAt, end: end, n: n, big: n > 4096 }); p = dataAt + Math.ceil(n / 8) * 8; }
      else if (type === MI.COMPRESSED) { info.compressed++; idx.push({ kind: 'z', at: dataAt, end: end, n: n }); p = dataAt + n; }
      else p = dataAt + Math.ceil(n / 8) * 8;
      if (!n) break;
    }
    var ctx = { onProgress: opts.onProgress }, scal = {};
    async function doElem(e) {
      try {
        if (e.kind === 'm') { var v = await parseMatrixS(blobSrc(file, e.at, e.end), e.n, le, notes, ctx); if (v) { vars.push(v); if (v.scalar !== undefined) scal[v.name] = v.scalar; } }
        else { var src = inflateSrc(file.slice(e.at, e.end), notes); while (true) { var t = await readTagS(src, le); if (!t) break; if (t.type !== MI.MATRIX) { await src.skip(t.small ? 0 : Math.ceil(t.n / 8) * 8); continue; } var v2 = await parseMatrixS(src, t.n, le, notes, ctx); if (v2) { vars.push(v2); if (v2.scalar !== undefined) scal[v2.name] = v2.scalar; } } }
      } catch (err) { if (/DecompressionStream/.test(err.message)) throw err; notes.push('Skipped an unreadable element: ' + err.message); }
    }
    for (i = 0; i < idx.length; i++) if (!idx[i].big) await doElem(idx[i]);   // small / compressed first -> Tinterval known
    ctx.decimateFor = function (name, declared) {
      if (!lowRam || !scal.Tinterval) return 0; var fs = 1 / scal.Tinterval, k = Math.floor(2 * fs / target); return k >= 4 ? k : 0;
    };
    for (i = 0; i < idx.length; i++) if (idx[i].big) await doElem(idx[i]);
    var byName = {}; vars.forEach(function (v) { byName[v.name] = v; });
    function num(nm) { return byName[nm] && byName[nm].scalar !== undefined ? byName[nm].scalar : undefined; }
    var dt = num('Tinterval'), ts = num('Tstart') || 0, channels = [];
    vars.forEach(function (v) { if (v.cls === 'numeric' && v.value && v.value.length > 16 && /^[A-H]$/.test(v.name)) channels.push({ key: v.name, name: 'Channel ' + v.name, unit: null, data: v.value }); });
    if (!channels.length) vars.forEach(function (v) { if (v.cls === 'numeric' && v.value && v.value.length > 16 && !/^(T|time|t)$/i.test(v.name)) channels.push({ key: v.name, name: v.name, unit: null, data: v.value instanceof Float32Array ? v.value : Float32Array.from(v.value) }); });
    if (!dt && byName.T && byName.T.value && byName.T.value.length > 1) { dt = byName.T.value[1] - byName.T.value[0]; ts = byName.T.value[0]; }
    if (!dt) throw new Error('No Tinterval (sample interval) found in .mat');
    if (!channels.length) throw new Error('No channel arrays (A, B, C…) found in .mat');
    channels.forEach(function (c) { var u = byName[c.key + '_Unit'] || byName[c.key + 'Unit'] || byName[c.key + '_units']; if (u && u.cls === 'char') c.unit = normUnit(u.value) || null, c.unitRaw = u.value; });
    var lowInfo = null;
    if (ctx.decimated) {
      var ks = Object.keys(ctx.decimated), k = ctx.decimated[ks[0]].k, inS = 0, outS = 0; ks.forEach(function (nm) { inS += ctx.decimated[nm].inSamples; outS += ctx.decimated[nm].outSamples; });
      lowInfo = { k: k, fsIn: 1 / dt, fsOut: 2 / (k * dt), inSamples: inS, outSamples: outS, savedBytes: (inS - outS) * 4, rawBytes: inS * 4, method: 'min/max envelope' };
      dt = dt * k / 2;
      notes.push('Optional decimated mode (selected by you; full resolution is the default) — file ' + (size / 1048576).toFixed(0) + ' MB: ' + (lowInfo.fsIn / 1e6).toFixed(3) + ' MS/s → ' + (lowInfo.fsOut / 1e3).toFixed(1) + ' kS/s min/max envelope (peaks and edges preserved, timing within ' + (k / 2 * (1 / lowInfo.fsIn) * 1e6).toFixed(1) + ' µs). RAM for samples: ' + (lowInfo.rawBytes / 1048576).toFixed(0) + ' MB → ' + (outS * 4 / 1048576).toFixed(0) + ' MB (saved ' + (lowInfo.savedBytes / 1048576).toFixed(0) + ' MB). Switch back to “Full resolution (default)” and reopen to load every sample.');
    }
    var cap = {
      source: 'mat', fileName: fileName, dt: dt, tStart: ts, n: Math.max.apply(null, channels.map(function (c) { return c.data.length; })), channels: channels,
      meta: { header: text.trim(), version: byName.Version && byName.Version.value, lengthField: lowInfo ? undefined : num('Length'), requestedLength: num('RequestedLength'), extraSamples: num('ExtraSamples'), compressedElements: info.compressed, notices: notes, matrixElements: info.uncompressed, varNames: vars.map(function (v) { return v.name; }), streamed: true, fileBytes: size, lowRam: lowInfo, sampleBytes: channels.reduce(function (a, c) { return a + c.data.byteLength; }, 0) }
    };
    cap.loadMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
    return cap;
  }
  // one entry point for every tab: streaming .mat, text CSV
  async function readCaptureFile(file, opts) {
    var t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now()), cap;
    if (/\.mat$/i.test(file.name || '')) cap = await parseMatFile(file, opts);
    else { cap = parseCsv(await file.text(), file.name); cap.loadMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0; }
    return cap;
  }

  /* ---------- PicoScope CSV reader ---------- */
  function parseCsv(text, fileName) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var firstNL = text.indexOf('\n'); var l1 = text.slice(0, firstNL).replace(/\r$/, '');
    var delim = l1.indexOf(';') >= 0 && l1.indexOf(',') < 0 ? ';' : (l1.indexOf('\t') >= 0 ? '\t' : ',');
    var decComma = delim === ';';
    var names = l1.split(delim).map(function (s) { return s.trim().replace(/^"|"$/g, ''); });
    var pos = firstNL + 1, units = null, rows = [], line;
    // second row: units in parentheses
    var nl = text.indexOf('\n', pos); line = text.slice(pos, nl < 0 ? text.length : nl).replace(/\r$/, '');
    if (/\(/.test(line) || /[a-z]/i.test(line)) { units = line.split(delim).map(function (s) { return s.trim().replace(/^"|"$/g, '').replace(/^\(|\)$/g, ''); }); pos = nl + 1; }
    var nc = names.length, cap = Math.max(1024, Math.floor(text.length / (nc * 11))), cols = [], i, n = 0;
    for (i = 0; i < nc; i++) cols.push(new Float64Array(cap));
    var len = text.length;
    while (pos < len) {
      nl = text.indexOf('\n', pos); if (nl < 0) nl = len;
      line = text.slice(pos, nl); pos = nl + 1;
      if (line.length < 2) continue;
      var parts = line.split(delim); if (parts.length < 2) continue;
      if (n >= cap) { cap *= 2; cols = cols.map(function (c) { var g = new Float64Array(cap); g.set(c); return g; }); }
      for (i = 0; i < nc; i++) {
        var s = parts[i]; if (s === undefined) { cols[i][n] = NaN; continue; }
        if (decComma) s = s.replace(',', '.');
        var v = parseFloat(s);
        if (isNaN(v)) { s = s.trim(); v = (s === '∞' || s === '+∞') ? Infinity : (s === '-∞' ? -Infinity : NaN); }
        cols[i][n] = v;
      }
      n++;
    }
    var time = cols[0];
    var tUnit = units ? units[0] : 's', tScale = { s: 1, ms: 1e-3, us: 1e-6, 'µs': 1e-6, ns: 1e-9 }[tUnit] || 1;
    if (n < 3) throw new Error('CSV has too few data rows');
    var dt = (time[n - 1] - time[0]) / (n - 1) * tScale;
    var channels = [];
    for (i = 1; i < nc; i++) {
      var d = new Float32Array(n), c = cols[i];
      for (var k = 0; k < n; k++) { var v2 = c[k]; d[k] = isFinite(v2) ? v2 : (v2 > 0 ? 3.4e38 : (v2 < 0 ? -3.4e38 : NaN)); }
      var key = (names[i].match(/Channel\s+([A-H])/i) || [])[1] || names[i];
      channels.push({ key: key, name: names[i] || ('Col ' + i), unit: units ? normUnit(units[i]) : null, unitRaw: units ? units[i] : '', data: d });
    }
    return { source: 'csv', fileName: fileName || '', dt: dt, tStart: time[0] * tScale, n: n, channels: channels, meta: { timeUnit: tUnit, columns: names, units: units } };
  }

  /* ---------- statistics helpers ---------- */
  function median(arr) { var a = Array.prototype.slice.call(arr).filter(isFinite).sort(function (x, y) { return x - y; }); if (!a.length) return NaN; var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  function mean(a) { var s = 0, n = 0; for (var i = 0; i < a.length; i++) if (isFinite(a[i])) { s += a[i]; n++; } return n ? s / n : NaN; }
  function std(a) { var m = mean(a), s = 0, n = 0; for (var i = 0; i < a.length; i++) if (isFinite(a[i])) { s += (a[i] - m) * (a[i] - m); n++; } return n > 1 ? Math.sqrt(s / (n - 1)) : 0; }
  function minmax(d, s, e) { var lo = Infinity, hi = -Infinity, li = s, hiI = s; for (var i = s; i < e; i++) { var v = d[i]; if (v < lo) { lo = v; li = i; } if (v > hi) { hi = v; hiI = i; } } return { min: lo, max: hi, minI: li, maxI: hiI }; }
  function percentile(d, q) { var step = Math.max(1, Math.floor(d.length / 200000)), a = []; for (var i = 0; i < d.length; i += step) if (isFinite(d[i])) a.push(d[i]); a.sort(function (x, y) { return x - y; }); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; }
  function linreg(y, x0, dx) { var n = y.length, sx = 0, sy = 0, sxx = 0, sxy = 0; for (var i = 0; i < n; i++) { var x = x0 + i * dx; sx += x; sy += y[i]; sxx += x * x; sxy += x * y[i]; } var den = n * sxx - sx * sx; return den ? (n * sxy - sx * sy) / den : 0; }

  /* ---------- compression-peak detection ---------- */
  function autoThreshold(d) { var base = percentile(d, 0.5), top = percentile(d, 0.9995); return base + 0.55 * (top - base); }
  function detectPeaks(d, dt, opt) {
    opt = opt || {};
    var thr = isFinite(opt.threshold) ? opt.threshold : autoThreshold(d);
    var gap = Math.max(1, Math.round((opt.minGapMs || 30) / 1000 / dt));
    var runs = [], i = 0, n = d.length;
    while (i < n) {
      if (d[i] > thr) { var s = i; while (i < n && d[i] > thr) i++; runs.push([s, i]); } else i++;
    }
    var merged = []; // merge runs separated by less than the minimum gap (noise dips across threshold)
    runs.forEach(function (r) { var last = merged[merged.length - 1]; if (last && r[0] - last[1] < gap) last[1] = r[1]; else merged.push([r[0], r[1]]); });
    var peaks = merged.map(function (r) {
      var mm = minmax(d, r[0], r[1]), j = mm.maxI; while (j + 1 < r[1] && d[j + 1] === mm.max) j++;
      return Math.floor((mm.maxI + j) / 2); // centre of a flat (quantised) top
    });
    return { threshold: thr, peaks: peaks };
  }

  /* ---------- per-cycle metrics (peak -> next peak = 720 deg, linear in time) ---------- */
  var PHASES = [{ k: 'power', label: 'Power', a: 0, b: 180 }, { k: 'exhaust', label: 'Exhaust', a: 180, b: 360 }, { k: 'intake', label: 'Intake', a: 360, b: 540 }, { k: 'compression', label: 'Compression', a: 540, b: 720 }];
  function phaseSlice(d, s, e, a, b) { var L = e - s; return d.subarray(s + Math.floor(L * a / 720), s + Math.floor(L * b / 720)); }
  function cycleMetrics(d, s, e, dt) {
    var L = e - s, T = L * dt;
    var pw = phaseSlice(d, s, e, 0, 180), ex = phaseSlice(d, s, e, 180, 360), ik = phaseSlice(d, s, e, 360, 540);
    var pwMin = minmax(pw, 0, pw.length), ikMin = minmax(ik, 0, ik.length);
    var exhMean = mean(ex), exhMed = median(ex), exhSlope = linreg(ex, 180, 180 / ex.length);
    return {
      T: T, rpm: 120 / T, peak: d[s], peakNext: d[e],
      expMin: pwMin.min, expMinDeg: pwMin.minI / pw.length * 180,
      intakeMin: ikMin.min, intakeMinDeg: 360 + ikMin.minI / ik.length * 180, intakeMed: median(ik),
      vacDelta: pwMin.min - ikMin.min,
      exhMean: exhMean, exhMed: exhMed, exhSlope: exhSlope // psi per degree
    };
  }
  // Bin-average one cycle onto a fixed degree grid (default 0.5 deg)
  function resampleCycle(d, s, e, step) {
    step = step || 0.5; var nb = Math.round(720 / step), out = new Float32Array(nb), L = e - s;
    for (var b = 0; b < nb; b++) {
      var i0 = s + Math.floor(L * b / nb), i1 = Math.max(i0 + 1, s + Math.floor(L * (b + 1) / nb)), sum = 0;
      for (var i = i0; i < i1; i++) sum += d[i]; out[b] = sum / (i1 - i0);
    }
    return out;
  }
  /* 720° window starting at startDeg (e.g. 330° = end of exhaust) on the cycle's time-linear crank scale; bins past the
     cycle end continue into the next cycle at the same period, so peak i+1 lands at 720°. Out-of-record bins are NaN. */
  function resampleWindow(d, s, e, startDeg, step) {
    step = step || 0.5; var nb = Math.round(720 / step), out = new Float32Array(nb), L = e - s, base = s + L * startDeg / 720, N = d.length;
    for (var b = 0; b < nb; b++) {
      var i0 = Math.floor(base + L * b / nb), i1 = Math.max(i0 + 1, Math.floor(base + L * (b + 1) / nb)), sum = 0, cnt = 0;
      for (var i = Math.max(0, i0); i < Math.min(N, i1); i++) { sum += d[i]; cnt++; } out[b] = cnt ? sum / cnt : NaN;
    }
    return out;
  }
  function smooth(y, w) { w = Math.max(1, Math.round(w)); if (w <= 1) return Float32Array.from(y); var n = y.length, out = new Float32Array(n), h = w >> 1, acc = 0, cnt = 0, i; for (i = 0; i < Math.min(n, h); i++) { acc += y[i]; cnt++; } for (i = 0; i < n; i++) { var add = i + h, rem = i - h - 1; if (add < n) { acc += y[add]; cnt++; } if (rem >= 0) { acc -= y[rem]; cnt--; } out[i] = acc / cnt; } return out; }
  // derivative of a degree-grid trace, smoothing window in degrees. Returns psi/deg.
  function derivative(y, step, winDeg) {
    var w = Math.max(1, Math.round(winDeg / step)), ys = smooth(smooth(y, w), w), n = ys.length, out = new Float32Array(n);
    for (var i = 0; i < n; i++) { var a = ys[Math.max(0, i - 1)], b = ys[Math.min(n - 1, i + 1)]; out[i] = (b - a) / (((Math.min(n - 1, i + 1)) - Math.max(0, i - 1)) * step); }
    return smooth(out, w);
  }
  function argExt(arr, step, a, b, sign) { var i0 = Math.round(a / step), i1 = Math.round(b / step), best = i0; for (var i = i0; i < i1; i++) if (sign * arr[i] > sign * arr[best]) best = i; return best; }
  /* Approximate valve-event inflections from the smoothed rate trace (cranking/low-load heuristics; verify against a known-good reference):
     EVO  = steepest rise in 90-270 deg (cylinder vacuum collapses when the exhaust valve cracks open)
     EVC  = steepest fall in 300-450 deg (overlap ends; descending piston pulls the cylinder into the intake pocket)
     IVO  = first point after EVC where the fall rate has eased to <=15% of its EVC value (intake flow starts to fill the pocket)
     IVC  = first point after 540 deg where the compression rise exceeds 10% of its peak rate (trapped charge starts compressing) */
  function valveEvents(p, dp, step) {
    var n = dp.length, evo = argExt(dp, step, 90, 270, 1), evc = argExt(dp, step, 300, 450, -1), ivo = evc, ivc = Math.round(540 / step), i;
    for (i = evc; i < Math.round(560 / step); i++) if (dp[i] >= dp[evc] * 0.15) { ivo = i; break; }
    var cmax = argExt(dp, step, 540, 715, 1), lim = dp[cmax] * 0.10;
    for (i = Math.round(540 / step); i < cmax; i++) if (dp[i] > lim) { ivc = i; break; }
    return { EVO: evo * step, EVC: evc * step, IVO: ivo * step, IVC: Math.min(ivc, n - 1) * step };
  }
  /* Compression-tower symmetry about a peak. Left flank = 0..90 deg before the peak (compression, deg scale from previous cycle),
     right flank = 0..90 deg after it (expansion, deg scale from the following cycle). */
  function symmetry(d, peaks, k, dt, maxDeg) {
    maxDeg = maxDeg || 90; var pk = peaks[k];
    var Lprev = k > 0 ? peaks[k] - peaks[k - 1] : peaks[k + 1] - peaks[k], Lnext = k + 1 < peaks.length ? peaks[k + 1] - peaks[k] : Lprev;
    var left = new Float32Array(maxDeg + 1), right = new Float32Array(maxDeg + 1);
    function at(i0, half) { var s = 0, c = 0; for (var i = Math.max(0, i0 - half); i <= Math.min(d.length - 1, i0 + half); i++) { s += d[i]; c++; } return s / c; }
    var hl = Math.max(0, Math.round(Lprev / 720 / 2)), hr = Math.max(0, Math.round(Lnext / 720 / 2));
    for (var g = 0; g <= maxDeg; g++) { left[g] = at(pk - Math.round(g * Lprev / 720), hl); right[g] = at(pk + Math.round(g * Lnext / 720), hr); }
    var la = 0, ra = 0, sad = 0, base = Math.min(left[maxDeg], right[maxDeg], 0);
    for (g = 0; g <= maxDeg; g++) { la += left[g] - base; ra += right[g] - base; sad += Math.abs(left[g] - right[g]); }
    var height = Math.max(1e-9, d[pk] - base);
    return { left: left, right: right, areaRatio: ra / la, score: 100 * (1 - (sad / (maxDeg + 1)) / height), meanDelta: (la - ra) / (maxDeg + 1), d30: left[30] - right[30], d60: left[60] - right[60], d90: left[maxDeg] - right[maxDeg] };
  }

  function analyze(cap, chIdx, opt) {
    opt = opt || {}; var ch = cap.channels[chIdx], d = ch.data, dt = cap.dt;
    var det = detectPeaks(d, dt, opt), pk = det.peaks, step = opt.step || 0.5;
    var cycles = [];
    for (var i = 0; i + 1 < pk.length; i++) {
      var m = cycleMetrics(d, pk[i], pk[i + 1], dt); m.i = i; m.s = pk[i]; m.e = pk[i + 1];
      m.tS = cap.tStart + pk[i] * dt; m.tE = cap.tStart + pk[i + 1] * dt;
      m.sym = symmetry(d, pk, i, dt, 90);
      cycles.push(m);
    }
    var periods = cycles.map(function (c) { return c.T; }), rpms = cycles.map(function (c) { return c.rpm; });
    var peakVals = pk.map(function (j) { return d[j]; });
    var c2c = []; for (i = 1; i < rpms.length; i++) c2c.push(rpms[i] - rpms[i - 1]);
    var mm = minmax(d, 0, d.length);
    return {
      channel: ch, threshold: det.threshold, peaks: pk, peakVals: peakVals, cycles: cycles, step: step,
      summary: {
        n: d.length, dt: dt, rate: 1 / dt, duration: d.length * dt, min: mm.min, max: mm.max,
        peakCount: pk.length, peakMin: Math.min.apply(null, peakVals), peakMax: Math.max.apply(null, peakVals), peakMedian: median(peakVals), peakMean: mean(peakVals), peakStd: std(peakVals),
        periodMedian: median(periods), rpmFromMedianPeriod: 120 / median(periods), rpmMean: mean(rpms), rpmMin: Math.min.apply(null, rpms), rpmMax: Math.max.apply(null, rpms), rpmStd: std(rpms), rpmCV: 100 * std(rpms) / mean(rpms),
        rpmMaxStep: c2c.length ? Math.max.apply(null, c2c.map(Math.abs)) : 0,
        expMinMedian: median(cycles.map(function (c) { return c.expMin; })), intakeMinMedian: median(cycles.map(function (c) { return c.intakeMin; })),
        exhMedMedian: median(cycles.map(function (c) { return c.exhMed; })), symScoreMedian: median(cycles.map(function (c) { return c.sym.score; })), areaRatioMedian: median(cycles.map(function (c) { return c.sym.areaRatio; }))
      }
    };
  }
  function overlay(d, cycles, step) {
    var nb = Math.round(720 / step), mn = new Float32Array(nb).fill(Infinity), mx = new Float32Array(nb).fill(-Infinity), sum = new Float64Array(nb), all = [];
    cycles.forEach(function (c) { var r = resampleCycle(d, c.s, c.e, step); all.push(r); for (var b = 0; b < nb; b++) { sum[b] += r[b]; if (r[b] < mn[b]) mn[b] = r[b]; if (r[b] > mx[b]) mx[b] = r[b]; } });
    var avg = new Float32Array(nb); for (var b = 0; b < nb; b++) avg[b] = sum[b] / Math.max(1, cycles.length);
    return { mean: avg, min: mn, max: mx, all: all };
  }
  /* Exact slider-crank cylinder volume. theta in deg from TDC; lengths in mm -> cm^3. */
  function cylVolume(thetaDeg, g) {
    var a = g.stroke / 2, l = g.rod, th = thetaDeg * Math.PI / 180, Ap = Math.PI / 4 * g.bore * g.bore;
    var Vd = Ap * g.stroke, Vc = Vd / (g.cr - 1), s = a * Math.cos(th) + Math.sqrt(l * l - a * a * Math.sin(th) * Math.sin(th));
    return (Vc + Ap * (l + a - s)) / 1000;
  }

  root.ICP = { parseMatFile: parseMatFile, readCaptureFile: readCaptureFile, UNITS: UNITS, TO_PSI: TO_PSI, convert: convert, normUnit: normUnit, parseMat: parseMat, parseCsv: parseCsv, detectPeaks: detectPeaks, autoThreshold: autoThreshold, cycleMetrics: cycleMetrics, resampleCycle: resampleCycle, resampleWindow: resampleWindow, CYCLE_VIEW_START: 330, derivative: derivative, smooth: smooth, valveEvents: valveEvents, symmetry: symmetry, analyze: analyze, overlay: overlay, cylVolume: cylVolume, PHASES: PHASES, median: median, mean: mean, std: std, minmax: minmax };
})(typeof window !== 'undefined' ? window : globalThis);
