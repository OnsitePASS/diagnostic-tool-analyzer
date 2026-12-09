/* ======================= DTA 2.5.1 · Ford IDS engine-calculation presets (window.IDSF) =======================
   Volumetric Efficiency, Calculated Load (SAE J1979 PID $04), Load Percent, Absolute Load Value (J1979 PID $43),
   Single Cylinder Fill, Fuel Flow Rate, Fuel Injection per Cylinder.
   Every input is either a PID from the recording (converted from its display unit to SI) or a manual constant with a unit.
   A manual constant is the same value for the whole recording. Sources: /workspace/dta-2.5.1/MATH-SOURCES.md */
(function (root) {
  'use strict';
  var R_AIR = 287.05;            // J/(kg·K), specific gas constant of dry air
  var RHO_STP = 1.184;           // kg/m³ = g/L, air at 25 °C and 101.3 kPa (the J1979 PID $43 constant)
  var P_STP = 101.325e3;         // Pa (29.92 inHg)
  var GAL_L = 3.785411784;       // L per US gallon
  /* unit -> SI factor per dimension. temperature handled separately (offsets). */
  var UNITS = {
    massflow: { 'g/s': 1e-3, 'kg/h': 1 / 3600, 'lb/min': 0.45359237 / 60, 'lb/h': 0.45359237 / 3600, 'kg/s': 1 },
    temp: { '°C': 'C', '°F': 'F', 'K': 'K' },
    press: { 'kPa': 1e3, 'psi': 6894.757, 'inHg': 3386.389, 'bar': 1e5, 'hPa': 100, 'mbar': 100, 'Pa': 1 },
    rpm: { 'rpm': 1, 'RPM': 1, '1/min': 1 },
    lambda: { 'λ': 1, '': 1, 'ratio': 1 },
    afr: { ':1': 1, '': 1 },
    density: { 'kg/L': 1000, 'g/cm³': 1000, 'lb/gal': 119.826427 },  // -> kg/m³
    volume: { 'L': 1e-3, 'cc': 1e-6, 'cu in': 1.6387064e-5 },          // -> m³
    count: { '': 1 },
    pct: { '%': 1 }
  };
  function toSI(dim, unit, v) {
    var t = UNITS[dim]; if (!t) throw new Error('unknown input type ' + dim);
    if (dim === 'temp') { var k = t[unit]; if (!k) throw new Error('unit "' + unit + '" is not a temperature'); return k === 'C' ? v + 273.15 : k === 'F' ? (v - 32) * 5 / 9 + 273.15 : v; }
    var f = t[unit]; if (f === undefined) throw new Error('unit "' + (unit || 'none') + '" does not fit ' + DIMNAME[dim]); return v * f;
  }
  var DIMNAME = { massflow: 'an airflow (g/s, kg/h, lb/min)', temp: 'a temperature', press: 'a pressure', rpm: 'an engine speed', lambda: 'a lambda / equivalence ratio', afr: 'an air-fuel ratio', density: 'a density', volume: 'a volume', count: 'a count', pct: 'a percent' };
  function canUse(dim, unit) { var t = UNITS[dim]; return !!t && t[unit] !== undefined; }

  var FUELS = {
    gasoline: { label: 'Gasoline', afr: 14.7, rho: 0.739 },
    e85: { label: 'E85', afr: 9.8, rho: 0.78 },
    diesel: { label: 'Diesel', afr: 14.5, rho: 0.832 }
  };
  /* input catalogue. pid: may come from a PID; manualOnly: always typed. suggest = mnemonics in priority order. def = assumed default (shown as "assumed"). */
  var INPUTS = {
    MAF:  { label: 'Mass air flow', dim: 'massflow', suggest: 'MAF|MAF_GS|MAFR|MAF_RATE', units: ['g/s', 'kg/h', 'lb/min', 'lb/h'], unit: 'g/s' },
    RPM:  { label: 'Engine speed', dim: 'rpm', suggest: 'RPM|ENG_SPD|N', units: ['rpm'], unit: 'rpm' },
    BARO: { label: 'Barometric pressure', dim: 'press', suggest: 'BARO|BARO_PRESS|BARO_KPA', units: ['kPa', 'inHg', 'psi', 'bar', 'mbar'], unit: 'kPa', def: 101.3, defNote: 'sea-level standard' },
    TEMP: { label: 'Air temperature (ambient, or intake air)', dim: 'temp', suggest: 'AAT|AMB_AIR_TEMP|IAT|ACT|IAT1|IAT2', units: ['°C', '°F', 'K'], unit: '°C', def: 25, defNote: 'J1979 standard temperature' },
    DISP: { label: 'Engine size (displacement)', dim: 'volume', manualOnly: true, units: ['L', 'cc', 'cu in'], unit: 'L' },
    CYL:  { label: 'Number of cylinders', dim: 'count', manualOnly: true, units: [''], unit: '' },
    LAM:  { label: 'Commanded lambda (equivalence ratio PID)', dim: 'lambda', suggest: 'EQRAT11_DSD|EQ_RAT_DSD|EQRAT_DSD11|EQ_RAT|LAMBDA_DSD|EQRAT_DSD21', units: ['λ'], unit: 'λ', def: 1, defNote: 'stoichiometric (closed loop)' },
    AFR:  { label: 'Stoichiometric air-fuel ratio', dim: 'afr', manualOnly: true, units: [':1'], unit: ':1', def: 14.7, defNote: 'gasoline', fuelKey: 'afr' },
    RHOF: { label: 'Fuel density', dim: 'density', manualOnly: true, units: ['kg/L', 'lb/gal'], unit: 'kg/L', def: 0.739, defNote: 'gasoline at 25 °C', fuelKey: 'rho' },
    PEAK: { label: 'Peak airflow at wide-open throttle', dim: 'massflow', units: ['g/s', 'kg/h', 'lb/min'], unit: 'g/s', peak: true },
    INJ:  { label: 'Injectors per cylinder', dim: 'count', manualOnly: true, units: [''], unit: '', def: 1, defNote: 'one injector per cylinder' }
  };
  var SRC = {
    j1979_04: 'SAE J1979 / ISO 15031-5, PID $04 Calculated LOAD Value (LOAD_PCT)',
    j1979_43: 'SAE J1979 / ISO 15031-5, PID $43 Absolute Load Value (LOAD_ABS) and its derivation of air mass per intake stroke',
    j1979_44: 'SAE J1979 / ISO 15031-5, PID $44 Commanded Equivalence Ratio (lambda)',
    j1979_def: 'SAE J1979 §3 definition of Load: current airflow ÷ peak airflow; peak airflow may be a single number or a function of RPM',
    heywood: 'J. B. Heywood, Internal Combustion Engine Fundamentals, §2.10 Volumetric efficiency (ηv = 2·ṁa / (ρa·Vd·N))',
    kirk: 'A. T. Kirkpatrick, Internal Combustion Engines: Applied Thermosciences, eq. 1.19–1.20 (ηv and ρ = P / (R·T), R = 0.287 kJ/kg·K; 1.184 kg/m³ at 298 K, 101.3 kPa)',
    buet: 'M. Z. Haq, ME 417 Volumetric Efficiency of Engines (BUET lecture notes): ambient vs intake-manifold reference density',
    rose: 'Rose-Hulman ME 410 Day 5 notes: ηv = 2·ṁair / (ρa,i·Vd·N), one intake every second revolution',
    usc: 'P. Ronney, USC AME 436 Lecture 6: ηv with ρair = P_ambient / (R·T_ambient)',
    afr: 'Air-fuel ratio = air mass ÷ fuel mass; λ = AFR ÷ AFR_stoich (Heywood §3.2 / §2.9); stoichiometric AFR gasoline 14.7, E85 9.8, diesel 14.5–14.6 (HP Academy fuel table)',
    rho: 'Fuel density: gasoline ≈ 0.739 kg/L and E85 ≈ 0.78 kg/L at 25 °C (HP Academy; TAVEA); EN 228 gasoline 0.720–0.775 kg/L at 15 °C; EN 590 diesel 0.820–0.845 kg/L at 15 °C',
    gal: 'NIST: 1 US gallon = 3.785411784 L'
  };
  function strokesPerSec(x) { return x.RPM * x.CYL / 120; }   // intake strokes per second, 4-stroke
  function rhoAir(x) { return x.BARO / (R_AIR * x.TEMP); }
  function peakFlow(x, d) { return d.peakMode === 'disp' ? RHO_STP * x.DISP * x.RPM / 120 : x.PEAK; }
  function fuelKgS(x) { return x.MAF / (x.AFR * x.LAM); }
  var PRESETS = [
    { key: 'VE', name: 'VE', label: 'Volumetric Efficiency', unit: '%', inputs: ['MAF', 'RPM', 'BARO', 'TEMP', 'DISP'],
      words: 'How full the cylinders get compared with filling the whole engine size with outside air at today\u2019s barometric pressure and air temperature.',
      math: 'ρ = BARO / (287.05 × T)   ·   VE % = (MAF × 120) / (ρ × Disp × RPM) × 100   (MAF in kg/s, Disp in m³, T in K)',
      note: 'Pick the ambient temperature PID for VE of the whole intake system, or intake air temperature for the cylinders and ports alone. Over 100 % means boost or tuning effects.',
      src: ['heywood', 'kirk', 'buet', 'rose', 'usc'],
      fn: function (x) { return x.MAF * 120 / (rhoAir(x) * x.DISP * x.RPM) * 100; } },
    { key: 'CALC', name: 'CALC_LOAD', label: 'Calculated Load (SAE J1979 PID $04)', unit: '%', inputs: ['MAF', 'RPM', 'BARO', 'TEMP', 'PEAK', 'DISP'], peakModes: true,
      words: 'Airflow now divided by the most airflow the engine can take at wide-open throttle, with the peak corrected for altitude and air temperature, so it reaches about 100 % at wide-open throttle anywhere.',
      math: 'LOAD_PCT = MAF / (Peak_WOT@STP × (BARO / 29.92 inHg) × √(298 / (AAT °C + 273))) × 100',
      note: 'J1979 allows the peak airflow to be one number or a function of RPM. "Fixed value" uses one number (reads low at low RPM); "From engine size" uses 1.184 g/L × Disp × RPM/120 (assumes 100 % VE at wide-open throttle).',
      src: ['j1979_04', 'j1979_def'],
      fn: function (x, d) { return x.MAF / (peakFlow(x, d) * (x.BARO / P_STP) * Math.sqrt(298 / (x.TEMP - 0.15))) * 100; } },
    { key: 'LOADP', name: 'LOAD_PCT_RAW', label: 'Load Percent (uncorrected)', unit: '%', inputs: ['MAF', 'RPM', 'PEAK', 'DISP'], peakModes: true,
      words: 'Airflow now as a plain percent of peak airflow, with no altitude or temperature correction.',
      math: 'Load % = MAF / Peak_WOT × 100',
      note: 'Differs from Calculated Load: no BARO / temperature correction, so at altitude or on a hot day wide-open throttle reads below 100 %. Differs from Absolute Load: it is a share of peak airflow, not air per stroke versus engine size, so with a true wide-open-throttle peak it tops out near 100 % on a non-boosted engine (it goes over 100 % if the peak you give is lower than the real peak). If you choose "From engine size" for the peak, Load Percent works out the same as Absolute Load.',
      src: ['j1979_def', 'j1979_04'],
      fn: function (x, d) { return x.MAF / peakFlow(x, d) * 100; } },
    { key: 'ABS', name: 'ABS_LOAD', label: 'Absolute Load Value (SAE J1979 PID $43)', unit: '%', inputs: ['MAF', 'RPM', 'DISP', 'CYL'],
      words: 'Air per intake stroke compared with the air one cylinder holds at standard conditions (25 °C, 101.3 kPa).',
      math: 'air/stroke (g) = MAF (g/s) / (RPM / 60 × cylinders / 2)   ·   LOAD_ABS = air/stroke / (1.184 g/L × Disp/cylinder in L) × 100',
      note: 'About 0–95 % on a non-boosted engine and up to about 400 % with boost. Its peak tracks volumetric efficiency at wide-open throttle.',
      src: ['j1979_43', 'kirk'],
      fn: function (x) { var m = x.MAF / strokesPerSec(x); return m / (RHO_STP * x.DISP / x.CYL) * 100; } },
    { key: 'SCF', name: 'CYL_FILL', label: 'Single Cylinder Fill', unit: 'mg/stroke', inputs: ['MAF', 'RPM', 'CYL'],
      words: 'Mass of air that goes into one cylinder on each intake stroke.',
      math: 'Fill (mg/stroke) = MAF (g/s) / (RPM / 120 × cylinders) × 1000',
      note: 'Same air-per-stroke step SAE J1979 uses for Absolute Load.',
      src: ['j1979_43', 'heywood'],
      fn: function (x) { return x.MAF / strokesPerSec(x) * 1e6; } },
    { key: 'FUEL', name: 'FUEL_FLOW', label: 'Fuel Flow Rate', unit: 'g/s', inputs: ['MAF', 'LAM', 'AFR', 'RHOF'], outs: [['gs', 'g/s'], ['lh', 'L/h'], ['gph', 'gal/h']],
      words: 'Fuel going into the engine, worked out from the airflow and the commanded air-fuel mixture.',
      math: 'Fuel (g/s) = MAF / (AFR_stoich × λ_commanded)   ·   L/h = g/s × 3600 / (density kg/L × 1000)   ·   gal/h = L/h / 3.7854',
      note: 'Assumes the engine gets the commanded mixture. It is an estimate from airflow, not a fuel-flow meter.',
      src: ['afr', 'j1979_44', 'rho', 'gal'],
      fn: function (x, d) { var f = fuelKgS(x); return d.out === 'lh' ? f * 3600 / x.RHOF * 1000 : d.out === 'gph' ? f * 3600 / x.RHOF * 1000 / GAL_L : f * 1000; } },
    { key: 'FPC', name: 'FUEL_PER_CYL', label: 'Fuel Injection per Cylinder', unit: 'mg/stroke', inputs: ['MAF', 'RPM', 'CYL', 'LAM', 'AFR', 'INJ'],
      words: 'Fuel mass delivered to one cylinder on each intake stroke (each injection event). With 2 injectors per cylinder it shows the share per injector.',
      math: 'Fuel per stroke (mg) = Fuel (g/s) / (RPM / 120 × cylinders) × 1000 / injectors per cylinder,  Fuel (g/s) = MAF / (AFR_stoich × λ)',
      note: 'Assumes one injection per cylinder per engine cycle (sequential injection) and that the commanded mixture is reached.',
      src: ['afr', 'j1979_43', 'j1979_44'],
      fn: function (x) { return fuelKgS(x) / strokesPerSec(x) * 1e6 / x.INJ; } }
  ];
  function preset(key) { for (var i = 0; i < PRESETS.length; i++) if (PRESETS[i].key === key) return PRESETS[i]; return null; }
  function inputsOf(p, d) { return p.inputs.filter(function (k) { if (k === 'PEAK') return !d || d.peakMode !== 'disp'; if (k === 'DISP' && p.peakModes) return !!d && d.peakMode === 'disp'; return true; }); }
  function outUnit(p, d) { if (p.outs && d && d.out) { for (var i = 0; i < p.outs.length; i++) if (p.outs[i][0] === d.out) return p.outs[i][1]; } return p.unit; }
  /* Name patterns (on the mnemonic and the long name) that mark a PID as a likely source for an input. Voltages, frequencies, faults
     and status flags are excluded. Lambda and Peak airflow are never picked by name (commanded vs measured lambda, and peak airflow is a choice): "MAF_V" is the sensor voltage, not the airflow. */
  var NAME = {
    MAF:  { yes: /(^|[^A-Z])MAF([^A-Z]|$)|MASS[ _-]*AIR[ _-]*FLOW|AIR[ _-]*MASS[ _-]*FLOW|AIR[ _-]*FLOW[ _-]*RATE/i, no: /VOLT|(^|_)V($|_)|FREQ|FAIL|FAULT|ERR|STAT|TEST|DTC|CIRCUIT|LEARN|ADAPT|FILTER/i },
    RPM:  { yes: /(^|_)RPM($|_)|ENGINE[ _-]*(SPEED|REVOLUTIONS)/i, no: /TURBINE|(^|_)(TSS|OSS|ISS)|DESIRED|TARGET|GOV|LIMIT/i },
    BARO: { yes: /BARO/i, no: /FAIL|FAULT|ERR|STAT|TEST/i },
    TEMP: { yes: /(^|_)(AAT|IAT|ACT)\d*($|_)|AMBIENT[ _-]*AIR[ _-]*TEMP|INTAKE[ _-]*AIR[ _-]*TEMP/i, no: /FAIL|FAULT|ERR|STAT|TEST/i }
  };
  /* How well a PID suits an input: 100-n = it is the n-th mnemonic in the preferred list, 50 = its name looks right, 0 = no hint.
     p = { id, mnemonic, longName, unit } (a PID object from the recording; only the name fields are used). */
  function rank(key, p) {
    var m = INPUTS[key]; if (!m || m.manualOnly) return 0;
    var list = (m.suggest || '').split('|'), at = list.indexOf(p.id); if (at >= 0) return 100 - at;
    var r = NAME[key]; if (!r) return 0;
    var s = (p.mnemonic || p.id || '') + ' ' + (p.longName || '');
    return r.yes.test(s) && !r.no.test(s) && p.unit !== 'V' ? 50 : 0;
  }
  /* Every PID of the recording, best match first (ties keep the recording's order). Each entry: { p, score, fits } where fits = the
     PID's unit is one this input understands. unitOf(p) gives the unit the page shows for the PID. */
  function candidates(key, pids, unitOf) {
    var m = INPUTS[key], out = [];
    if (!m || m.manualOnly) return out;
    (pids || []).forEach(function (p, i) { var u = unitOf ? unitOf(p) : (p.unit || ''); out.push({ p: p, i: i, score: rank(key, p), unit: u, fits: canUse(m.dim, u) }); });
    out.sort(function (a, b) { return (b.score - a.score) || ((b.fits ? 1 : 0) - (a.fits ? 1 : 0)) || (a.i - b.i); });
    return out;
  }
  /* The PID to pre-select. With the PID objects it also finds name matches (MAF-like names); with only the id list it keeps the old rule. */
  function suggest(key, ids, pids) {
    if (pids) { var c = candidates(key, pids); return c.length && c[0].score > 0 ? c[0].p.id : null; }
    var s = INPUTS[key] && INPUTS[key].suggest; if (!s) return null; var o = s.split('|'); for (var i = 0; i < o.length; i++) if (ids.indexOf(o[i]) >= 0) return o[i]; return null; }
  function pidsUsed(d) { var o = []; for (var k in (d.inputs || {})) if (d.inputs[k] && d.inputs[k].pid) o.push(d.inputs[k].pid); return o; }
  /* evaluate. series(id) -> {data: ArrayLike, unit}. n = grid length. Returns Float64Array (NaN where undefined: RPM 0, missing sample) */
  function evaluate(d, series, n) {
    var p = preset(d.key); if (!p) throw new Error('Unknown engine preset ' + d.key);
    var keys = inputsOf(p, d), get = {};
    keys.forEach(function (k) {
      var inp = (d.inputs || {})[k], meta = INPUTS[k];
      if (!inp) throw new Error(meta.label + ': choose a PID or type a value');
      if (inp.pid) { if (meta.manualOnly) throw new Error(meta.label + ' must be typed in (manual)'); var s = series(inp.pid); if (!s || !s.data) throw new Error(meta.label + ': PID ' + inp.pid + ' is not in this recording'); var u = inp.unit || s.unit || '';   /* inp.unit = the unit the user said this PID is in (when the file gives none, or a wrong one) */
        if (!canUse(meta.dim, u)) throw new Error(meta.label + ': PID ' + inp.pid + ' is in "' + (u || 'no unit') + '", which is not ' + DIMNAME[meta.dim]);
        var arr = s.data; get[k] = function (i) { return toSI(meta.dim, u, arr[i]); };
      } else {
        var v = +inp.value; if (inp.value === '' || inp.value == null || !isFinite(v)) throw new Error(meta.label + ': type a value');
        if (meta.dim === 'count' && !(v > 0)) throw new Error(meta.label + ' must be more than 0');
        var c = toSI(meta.dim, inp.unit != null ? inp.unit : meta.unit, v); get[k] = function () { return c; };
      }
    });
    var out = new Float64Array(n), x = {};
    for (var i = 0; i < n; i++) {
      var ok = true; for (var j = 0; j < keys.length; j++) { var v = get[keys[j]](i); if (!isFinite(v)) { ok = false; break; } x[keys[j]] = v; }
      if (!ok || (x.RPM !== undefined && !(x.RPM > 0)) || (x.LAM !== undefined && !(x.LAM > 0))) { out[i] = NaN; continue; }
      var y = p.fn(x, d); out[i] = isFinite(y) ? y : NaN;
    }
    return out;
  }
  /* per-sample scalar version for unit tests (inputs already in the chosen units) */
  function calc(key, vals, opt) { var d = { type: 'formula', key: key, inputs: {}, peakMode: opt && opt.peakMode, out: opt && opt.out }; for (var k in vals) d.inputs[k] = typeof vals[k] === 'object' ? vals[k] : { value: vals[k], unit: INPUTS[k].unit }; return evaluate(d, function () { return null; }, 1)[0]; }
  /* "Engine size" token in a Ford IDS file name, e.g. "...~P473~6.2L~FILE_125839~..." -> 6.2 */
  function dispFromName(name) { var m = /~(\d{1,2}(?:\.\d)?)L~/i.exec(String(name || '')); return m ? +m[1] : null; }
  var API = { R_AIR: R_AIR, RHO_STP: RHO_STP, P_STP: P_STP, GAL_L: GAL_L, UNITS: UNITS, FUELS: FUELS, INPUTS: INPUTS, PRESETS: PRESETS, SRC: SRC, preset: preset, inputsOf: inputsOf, outUnit: outUnit, suggest: suggest, rank: rank, candidates: candidates, toSI: toSI, canUse: canUse, evaluate: evaluate, calc: calc, pidsUsed: pidsUsed, dispFromName: dispFromName };
  root.IDSF = API; if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : this);
