// DTA ids-maf-pid: unit tests for PID candidates / name ranking / unit override in ids-formulas.js. Expected numbers worked by hand.
const X = require('../ids-formulas.js');
let pass = 0, fail = 0;
function ok(name, c, extra) { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + name + (c || extra === undefined ? '' : ' | ' + JSON.stringify(extra))); }
function near(name, got, want, tol) { tol = tol || Math.abs(want) * 1e-6 + 1e-9; ok(name + ' (' + got + ' vs ' + want + ')', Math.abs(got - want) <= tol); }
const P = (id, longName, unit) => ({ id, mnemonic: id, longName: longName || id, unit: unit === undefined ? '' : unit });
const pids = [P('RPM', 'Engine Revolutions Per Minute', 'rpm'), P('VSS', 'Vehicle Speed', 'km/h'), P('MAF_V', 'Mass Air Flow Sensor Voltage', 'V'), P('MAF_HZ', 'Mass Air Flow in Frequency', 'freq'),
  P('AIRMASS', 'Mass Air Flow Rate', 'lb/min'), P('IAT', 'Intake Air Temperature', '°C'), P('TSS_SRC', 'Actual Turbine Shaft Speed', 'rpm'), P('BARO', 'Barometric pressure', 'kPa')];
// ---- ranking ----
ok('MAF: a PID named "Mass Air Flow Rate" in lb/min is suggested even though its mnemonic is not on the list', X.suggest('MAF', null, pids) === 'AIRMASS', X.suggest('MAF', null, pids));
ok('MAF: voltage (MAF_V) is never suggested', X.rank('MAF', pids[2]) === 0);
ok('MAF: "Mass Air Flow in Frequency" (MAF_HZ) is not suggested either (it is a frequency, not a flow)', X.rank('MAF', pids[3]) === 0, X.rank('MAF', pids[3]));
ok('MAF: the plain mnemonic MAF beats a name match', X.rank('MAF', P('MAF', 'x', 'g/s')) > X.rank('MAF', pids[4]));
ok('MAF: the old id-list call still works', X.suggest('MAF', ['VSS', 'MAF', 'RPM']) === 'MAF' && X.suggest('MAF', ['VSS']) === null);
const u = p => p.unit;
const c = X.candidates('MAF', pids, u);
ok('candidates: every PID of the recording is offered (8 of 8)', c.length === 8, c.length);
ok('candidates: the airflow PID comes first and the unit-fit flag is right', c[0].p.id === 'AIRMASS' && c[0].fits === true && c.find(x => x.p.id === 'MAF_HZ').fits === false && c.find(x => x.p.id === 'VSS').fits === false);
ok('candidates: for RPM the engine-speed PID is first and a turbine shaft speed is not name-matched', X.candidates('RPM', pids, u)[0].p.id === 'RPM' && X.rank('RPM', pids[6]) === 0);
ok('candidates: BARO and TEMP find their PIDs', X.suggest('BARO', null, pids) === 'BARO' && X.suggest('TEMP', null, pids) === 'IAT');
ok('candidates: lambda and peak airflow are never auto-picked by name', X.suggest('LAM', null, [P('EQ_RAT11', 'Equivalence Ratio (Lambda)', 'λ')]) === null && X.suggest('PEAK', null, pids) === null);
// ---- which inputs can come from a PID: only constants (size, cylinders, AFR, density, injectors) are manual-only ----
const manual = Object.keys(X.INPUTS).filter(k => X.INPUTS[k].manualOnly).sort().join(), pidable = Object.keys(X.INPUTS).filter(k => !X.INPUTS[k].manualOnly).sort().join();
ok('inputs that are manual-only are plain constants: AFR, CYL, DISP, INJ, RHOF', manual === 'AFR,CYL,DISP,INJ,RHOF', manual);
ok('every other input (MAF, RPM, BARO, TEMP, LAM, PEAK) can be a PID and gets the full list', pidable === 'BARO,LAM,MAF,PEAK,RPM,TEMP', pidable);
ok('manual-only inputs get no candidates', X.candidates('DISP', pids, u).length === 0 && X.candidates('CYL', pids, u).length === 0);
// ---- evaluate: unit from the file, converted; a user-stated unit when the file's is unusable ----
const ser = (id, unit, v) => ({ data: [v], unit });
function ve(maf, rpm) { const d = { type: 'formula', key: 'VE', inputs: { MAF: maf, RPM: { value: 2000, unit: 'rpm' }, BARO: { value: 100, unit: 'kPa' }, TEMP: { value: 25, unit: '°C' }, DISP: { value: 6.2, unit: 'L' } } };
  return X.evaluate(d, id => ({ 'MAF': { data: [20], unit: 'g/s' }, 'AIRMASS': { data: [2.6455], unit: 'lb/min' }, 'MAF_HZ': { data: [20], unit: 'freq' }, 'KGH': { data: [72], unit: 'kg/h' } })[id] || null, 1)[0]; }
// MAF 20 g/s, 2000 rpm, 100 kPa, 25 C, 6.2 L -> 16.5646 % (same worked case as test_ids_formulas.js)
near('VE with MAF PID in g/s', ve({ pid: 'MAF' }), 16.5646, 1e-3);
near('VE with MAF PID in lb/min (2.6455 lb/min = 20.0 g/s): converted', ve({ pid: 'AIRMASS' }), 16.5646, 2e-3);
near('VE with MAF PID in kg/h (72 kg/h = 20 g/s): converted', ve({ pid: 'KGH' }), 16.5646, 1e-3);
let err = ''; try { ve({ pid: 'MAF_HZ' }); } catch (e) { err = e.message; }
ok('a PID whose unit is not an airflow is refused with a clear message (not silently used)', /freq/.test(err) && /airflow/.test(err), err);
near('same PID, user says its values are g/s: used as g/s', ve({ pid: 'MAF_HZ', unit: 'g/s' }), 16.5646, 1e-3);
near('same PID, user says lb/min (20 lb/min = 151.2 g/s): converted by the stated unit', ve({ pid: 'MAF_HZ', unit: 'lb/min' }), 16.5646 * 20 * 0.45359237 * 1000 / 60 / 20, 1e-2);
near('a stated unit does not change a manual value', ve({ value: 20, unit: 'g/s' }), 16.5646, 1e-3);
ok('every airflow unit offered converts: g/s, kg/h, lb/min, lb/h', ['g/s', 'kg/h', 'lb/min', 'lb/h'].every(un => X.canUse('massflow', un)) && X.INPUTS.MAF.units.join() === 'g/s,kg/h,lb/min,lb/h');
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
