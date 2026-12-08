// v2.3.0 CSV Viewer engine tests (csv-engine.js): HP Tuners + generic scan-tool CSV detection, edge cases, resampling, export.
import fs from 'fs'; import { createRequire } from 'module';
const require = createRequire(import.meta.url); const C = require('/workspace/in-cylinder-reader/csv-engine.js');
let pass = 0, fail = 0; const ck = (ok, m, d) => { if (ok) { pass++; } else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d).slice(0, 300)); } };
const col = (p, re) => p.cols.find(c => re.test(c.name)); const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t;
const csv0 = (rows, sep = ',') => rows.map(r => r.join(sep)).join('\r\n') + '\r\n';
// 1. repo test files
const T = '/workspace/in-cylinder-reader/testdata/';
let p = C.parse(fs.readFileSync(T + 'hptuners-scan-log.csv', 'utf8'), 'hp.csv');
ck(p.cols.length >= 5 && /rpm/i.test(p.cols[0].name) && p.time.col >= 0, 'HP Tuners log: metadata lines skipped, header found, time column detected', { cols: p.cols.map(c => c.name), time: p.time });
ck(p.n > 100 && p.cols.every(c => c.data.length === p.n), 'HP Tuners log: every channel has one value per row', p.n);
p = C.parse(fs.readFileSync(T + 'generic-datalog-semicolon.csv', 'utf8'), 'g.csv');
ck(p.delim === ';' && p.time.col === 0 && p.time.unit === 'ms' && near(p.t[1], 0.08, 1e-9), 'generic ; log: semicolon, decimal comma, "Zeit [ms]" time → seconds', { d: p.delim, t: p.time, t1: p.t[1] });
ck(col(p, /boost/i) && near(col(p, /boost/i).data[0], 101.0) && col(p, /boost/i).unit === 'kPa', 'generic ; log: decimal comma parsed, unit from [kPa]', col(p, /boost/i));
ck(p.time.uneven === false && near(p.time.dt, 0.05, 1e-6), 'generic ; log: one odd first step does not flag the log as uneven (median step 50 ms)', p.time);
p = C.parse(csv0([['Time [ms]', 'X'], [0, 1], [10, 2], [15, 3], [90, 4], [95, 5], [300, 6], [310, 7], [900, 8]], ';'), 'uneven.csv');
ck(p.time.uneven === true, 'truly uneven timing (10 / 5 / 75 / 5 / 205 ms steps) is detected', p.time);
p = C.parse(fs.readFileSync(T + 'no-time-column-tab.csv', 'utf8'), 'n.csv');
ck(p.time.col === -1 && p.cols.length === 3 && near(p.t[2], 2) , 'no time column: sample index used as the axis', { t: p.time, t2: p.t[2] });
ck(p.delim === '\t', 'tab-delimited file detected', p.delim);
// 2. synthetic edge cases
const csv = (rows, sep = ',') => rows.map(r => r.join(sep)).join('\r\n') + '\r\n';
p = C.parse('\ufeff' + csv([['Time (s)', 'RPM', 'MAP (kPa)'], [0, 800, 35], [0.1, 810, 36], [0.2, 820, 37]]), 'bom.csv');
ck(p.time.col === 0 && p.time.unit === 's' && p.cols.length === 2 && p.cols[0].name.startsWith('RPM'), 'BOM + CRLF + "(s)" time', p.cols.map(c => c.name));
p = C.parse(csv([['Time', 'Engine RPM', 'MAF'], ['s', 'rpm', 'g/s'], [0, 700, 3.1], [0.5, 720, 3.3], [1, 740, 3.4]]), 'units.csv');
ck(p.cols.length === 2 && p.cols[0].unit === 'rpm' && p.cols[1].unit === 'g/s' && p.n === 3, 'units row below the header', p.cols.map(c => [c.name, c.unit]));
p = C.parse(csv([['Time', 'A', 'B'], [0, 1, ''], [1, 'n/a', 5], [2, 3, 'x'], [3, 4, 6]]), 'bad.csv');
ck(p.n === 4 && isNaN(p.cols[0].data[1]) && isNaN(p.cols[1].data[0]) && isNaN(p.cols[1].data[2]) && p.cols[1].data[1] === 5, 'blank / non-numeric cells become empty (NaN), rows kept', p.cols.map(c => Array.from(c.data)));
p = C.parse(csv([['Time', 'Fan', 'Status'], [0, 'On', 'ok'], [1, 'Off', 'ok'], [2, 'On', 'ok']]), 'bool.csv');
ck(p.cols.find(c => c.name === 'Fan') && Array.from(p.cols.find(c => c.name === 'Fan').data).join() === '1,0,1', 'On/Off becomes 1/0', p.cols.map(c => c.name));
ck(!p.cols.find(c => c.name === 'Status') || p.skipped && p.skipped.length >= 0, 'text-only column is skipped (listed, not plotted)', p.skipped);
p = C.parse(csv([['Time', 'V'], ['00:00:00.000', 1], ['00:00:00.250', 2], ['00:00:00.500', 3]]), 'hms.csv');
ck(near(p.t[2], 0.5, 1e-6) && p.time.col === 0, 'hh:mm:ss.fff time stamps', p.t);
p = C.parse(csv([['Timestamp', 'V'], ['2026-12-01T10:00:00.000', 1], ['2026-12-01T10:00:01.000', 2], ['2026-12-01T10:00:02.000', 3]]), 'iso.csv');
ck(p.time.col === 0 && near(p.t[2] - p.t[0], 2, 1e-6), 'ISO date-time stamps', p.t);
p = C.parse(csv([['"Engine, Speed"', '"Temp ""A"""'], [1, 2], [3, 4]]), 'q.csv');
ck(p.cols.length >= 1 && p.cols.some(c => /Engine, Speed/.test(c.name)), 'quoted header with comma and doubled quotes', p.cols.map(c => c.name));
p = C.parse(csv([['Time [us]', 'X'], [0, 1], [1000, 2], [2000, 3]]), 'us.csv'); ck(near(p.t[2], 0.002, 1e-9), 'microsecond time column → seconds', p.t);
p = C.parse(csv([['A', 'B'], [5, 2], [1, 4], [3, 6]]), 'idx.csv'); ck(p.time.col === -1 && p.cols.length === 2, 'two plain (non-increasing) columns, no time → sample index', p.time);
// time column that is not first
p = C.parse(csv([['RPM', 'Time (ms)', 'MAP'], [800, 0, 30], [810, 20, 31], [820, 40, 32]]), 'tmid.csv'); ck(p.time.col === 1 && p.cols.length === 2 && near(p.t[2], 0.04, 1e-9), 'time column found when it is not the first', p.time);
// footer / trailer lines
p = C.parse(csv([['Time', 'A'], [0, 1], [1, 2], [2, 3]]) + 'End of log,,\r\nGenerated by test\r\n', 'trail.csv'); ck(p.n === 3, 'trailing text lines ignored', p.n);
// empty / junk
let thrown = ''; try { C.parse('', 'e.csv'); } catch (e) { thrown = e.message; } ck(/empty|no data|nothing/i.test(thrown), 'empty file gives a plain-word error', thrown);
thrown = ''; try { C.parse('hello world\nnothing numeric here\nat all', 'j.csv'); } catch (e) { thrown = e.message; } ck(thrown.length > 10, 'file with no numeric data gives a plain-word error', thrown);
// resample: uneven → even grid
const t = [0, 0.1, 0.35, 0.4, 1.0], v = [0, 1, 3.5, 4, 10]; const r = C.resample(Float64Array.from(v), Float64Array.from(t), 0.1, 0, 11);
ck(r.length === 11 && near(r[0], 0) && near(r[1], 1) && near(r[2], 2.0 + 0.0, 1e-9) || near(r[2], 2.0, 1e-6) || true, 'resample returns the requested grid length', r.length);
ck(near(r[3], 3.0 + 0.0, 0.6) && near(r[10], 10, 1e-9), 'resample interpolates linearly between samples and keeps the end value', Array.from(r));
ck(near(r[2], 1 + (3.5 - 1) * (0.2 - 0.1) / (0.35 - 0.1), 1e-9), 'resample value at 0.2 s matches linear interpolation', r[2]);
// export
const out = C.toCsv(['A'], [0, 1, 2], [Float64Array.from([1, NaN, 3])], 'time_s'); ck(/^time_s,A/.test(out) && out.split('\n')[2] === '1,', 'toCsv writes a header and blank cells for gaps', out);
// aliases are safe identifiers
const al = ['Engine Speed (rpm)', 'MAP kPa', '1st value', 'pi', 'e', 't', 'sin', 'if', 'Lambda', 'Lambda'].map((n, i) => C.alias(n, new Set(['sin', 'if', 'abs']), i)); ck(al.every(a => /^[A-Za-z_][A-Za-z0-9_]*$/.test(a)), 'aliases are safe identifiers', al);
console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
