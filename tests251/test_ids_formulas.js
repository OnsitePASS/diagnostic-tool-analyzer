// DTA 2.5.1 — unit tests for the Ford IDS engine-calculation presets (ids-formulas.js).
// Expected values are worked by hand (arithmetic shown) — the test never uses the app's own code to make its expectations.
const X = require('/workspace/in-cylinder-reader/ids-formulas.js');
let pass = 0, fail = 0;
function near(name, got, want, tol) { tol = tol || Math.abs(want) * 1e-4 + 1e-9; const ok = Math.abs(got - want) <= tol; ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + name + ': got ' + (+got).toPrecision(7) + ', expected ' + want); }
function ok(name, c) { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + name); }
const one = (k, v, o) => { const r = X.calc(k, v, o); return typeof r === 'number' ? r : r[0]; };
/* Case A: MAF 20 g/s, 2000 rpm, BARO 100 kPa, 25 °C, 6.2 L, V8
   rho = 100000 / (287.05 × 298.15) = 100000 / 85584.0575 = 1.168442 kg/m³
   VE  = (0.020 × 120) / (1.168442 × 0.0062 × 2000) × 100 = 2.4 / 14.48868 × 100 = 16.5646 %
   strokes/s = 2000 × 8 / 120 = 133.333 ; air/stroke = 20 / 133.333 = 0.150 g = 150 mg
   ABS = 0.150 / (1.184 × 6.2/8 = 0.9176 g) × 100 = 16.3470 %
   CALC (peak 200 g/s fixed) = 20 / (200 × 100/101.325 × √(298/298)) × 100 = 20 / 197.385 × 100 = 10.1325 %
   CALC (peak from size) peak = 1.184 × 6.2 × 2000/120 = 122.347 g/s → 20 / (122.347 × 0.986923) × 100 = 16.5636 %
   LOADP (peak 200) = 20/200 × 100 = 10 %
   FUEL = 20 / (14.7 × 1) = 1.360544 g/s ; L/h = 1.360544 × 3600 / 739 = 6.62785 ; gal/h = 6.62785 / 3.785411784 = 1.750885
   FPC = 1.360544 / 133.333 × 1000 = 10.2041 mg/stroke ; with 2 injectors per cylinder 5.10204 mg */
const A = { MAF: 20, RPM: 2000, BARO: 100, TEMP: 25, DISP: 6.2, CYL: 8, LAM: 1, AFR: 14.7, RHOF: 0.739, INJ: 1 };
const pick = (keys, extra) => Object.assign(Object.fromEntries(keys.map(k => [k, A[k]])), extra || {});
near('rho at 100 kPa, 25 °C (kg/m³)', 100000 / (X.R_AIR * 298.15), 1.168442);
near('VE case A', one('VE', pick(['MAF', 'RPM', 'BARO', 'TEMP', 'DISP'])), 16.5646);
near('Absolute Load case A', one('ABS', pick(['MAF', 'RPM', 'DISP', 'CYL'])), 16.3470);
near('Single Cylinder Fill case A (mg)', one('SCF', pick(['MAF', 'RPM', 'CYL'])), 150);
near('Calculated Load, fixed peak 200 g/s', one('CALC', pick(['MAF', 'RPM', 'BARO', 'TEMP'], { PEAK: 200 }), { peakMode: 'fixed' }), 10.1325);
near('Calculated Load, peak from engine size', one('CALC', pick(['MAF', 'RPM', 'BARO', 'TEMP', 'DISP']), { peakMode: 'disp' }), 16.5636);
near('Load Percent, fixed peak 200 g/s', one('LOADP', pick(['MAF', 'RPM'], { PEAK: 200 }), { peakMode: 'fixed' }), 10);
near('Load Percent with peak from size equals Absolute Load', one('LOADP', pick(['MAF', 'RPM', 'DISP']), { peakMode: 'disp' }), 16.3470);
near('Fuel flow g/s', one('FUEL', pick(['MAF', 'LAM', 'AFR', 'RHOF']), { out: 'gs' }), 1.360544);
near('Fuel flow L/h', one('FUEL', pick(['MAF', 'LAM', 'AFR', 'RHOF']), { out: 'lh' }), 6.62785);
near('Fuel flow gal/h', one('FUEL', pick(['MAF', 'LAM', 'AFR', 'RHOF']), { out: 'gph' }), 1.750885);
near('Fuel per cylinder (mg/stroke)', one('FPC', pick(['MAF', 'RPM', 'CYL', 'LAM', 'AFR', 'INJ'])), 10.2041);
near('Fuel per injector, 2 per cylinder', one('FPC', pick(['MAF', 'RPM', 'CYL', 'LAM', 'AFR'], { INJ: 2 })), 5.10204);
/* Case B: altitude + heat. BARO 90 kPa, 35 °C (308.15 K)
   rho = 90000 / (287.05 × 308.15 = 88454.46) = 1.017473 ; VE = 2.4 / (1.017473 × 0.0062 × 2000 = 12.61666) × 100 = 19.0225 %
   CALC fixed 200: 90/101.325 = 0.888231 ; √(298/308) = 0.983633 ; 200 × 0.888231 × 0.983633 = 174.739 ; 20/174.739 × 100 = 11.4457 % */
near('VE case B (90 kPa, 35 °C)', one('VE', pick(['MAF', 'RPM', 'DISP'], { BARO: 90, TEMP: 35 })), 19.0225);
near('Calculated Load case B (fixed 200 g/s)', one('CALC', pick(['MAF', 'RPM'], { BARO: 90, TEMP: 35, PEAK: 200 }), { peakMode: 'fixed' }), 11.4457);
/* Case C: other units must give the same answer. 72 kg/h = 20 g/s ; 77 °F = 25 °C ; 1 bar = 100 kPa ; 6200 cc = 6.2 L */
near('VE with kg/h, °F, bar, cc', one('VE', { MAF: { value: 72, unit: 'kg/h' }, RPM: 2000, BARO: { value: 1, unit: 'bar' }, TEMP: { value: 77, unit: '°F' }, DISP: { value: 6200, unit: 'cc' } }), 16.5646);
/* Case D: E85 (AFR 9.8, 0.78 kg/L): 20/9.8 = 2.040816 g/s ; × 3.6 / 0.78 = 9.41915 L/h. Rich λ 0.85 gasoline: 20/(14.7×0.85) = 1.600640 g/s */
near('E85 fuel flow L/h', one('FUEL', { MAF: 20, LAM: 1, AFR: 9.8, RHOF: 0.78 }, { out: 'lh' }), 9.41915);
near('Gasoline λ 0.85 fuel flow g/s', one('FUEL', { MAF: 20, LAM: 0.85, AFR: 14.7, RHOF: 0.739 }, { out: 'gs' }), 1.600640);
/* Fuel table, constants, guards */
ok('Fuel table: gasoline 14.7 / E85 9.8 / diesel 14.5', X.FUELS.gasoline.afr === 14.7 && X.FUELS.e85.afr === 9.8 && X.FUELS.diesel.afr === 14.5);
ok('1.184 g/L standard air density used for Absolute Load', X.RHO_STP === 1.184);
ok('RPM 0 gives no value (NaN), not infinity', isNaN(one('VE', pick(['MAF', 'BARO', 'TEMP', 'DISP'], { RPM: 0 }))));
let threw = ''; try { one('VE', pick(['MAF', 'RPM', 'BARO', 'TEMP'])); } catch (e) { threw = e.message; } ok('missing engine size is an error, not a guess (' + threw + ')', /Engine size/.test(threw));
threw = ''; try { X.evaluate({ type: 'formula', key: 'SCF', inputs: { MAF: { value: 20, unit: 'g/s' }, RPM: { pid: 'RPM' }, CYL: { pid: 'RPM' } } }, () => ({ data: [1], unit: 'rpm' }), 1); } catch (e) { threw = e.message; } ok('cylinders cannot come from a PID (manual only)', /manual/.test(threw));
threw = ''; try { X.evaluate({ type: 'formula', key: 'SCF', inputs: { MAF: { pid: 'IAT' }, RPM: { pid: 'RPM' }, CYL: { value: 8 } } }, id => id === 'IAT' ? { data: [30], unit: '°C' } : { data: [2000], unit: 'rpm' }, 1); } catch (e) { threw = e.message; } ok('a temperature PID is refused as an airflow input', /not an airflow/.test(threw));
/* Per-sample with PIDs + a manual constant held fixed */
const out = X.evaluate({ type: 'formula', key: 'SCF', inputs: { MAF: { pid: 'MAF' }, RPM: { pid: 'RPM' }, CYL: { value: 8, unit: '' } } }, id => id === 'MAF' ? { data: [10, 20, 40], unit: 'g/s' } : { data: [1000, 2000, 4000], unit: 'rpm' }, 3);
near('PID series sample 0 (10 g/s @1000 = 150 mg)', out[0], 150); near('PID series sample 2 (40 g/s @4000 = 150 mg)', out[2], 150);
near('lb/min MAF PID: 2.645547 lb/min = 20.000 g/s', X.toSI('massflow', 'lb/min', 2.645547) * 1000, 20.0, 0.001);
ok('engine size from IDS file name "~6.2L~"', X.dispFromName('#1#######BEB96213~11~P473~6.2L~FILE_125839~1~TEST DRIVE~0.ddl') === 6.2);
ok('every preset lists sources and has words + math', X.PRESETS.every(p => p.src.length >= 2 && p.words && p.math));
ok('7 presets', X.PRESETS.map(p => p.key).join() === 'VE,CALC,LOADP,ABS,SCF,FUEL,FPC');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
