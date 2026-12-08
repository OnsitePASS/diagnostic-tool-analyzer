/* ===== elec-engine.js — Electronics Analysis engine (DTA 2.5). Pure functions, no DOM. =====
 * Input: a capture {dt, channels:[{key,name,unit,data}], fileName, meta} (same shape as ICP.readCaptureFile)
 *        and a setup {mode, roles:{...channel keys...}, supplyV, probe, ...mode fields}.
 * Output: ELEC.analyze(cap, setup) -> {mode, events[], summary[], rollup[], flags[], warnings[], voltage, extras}
 * Uses DSPX (elec-dsp-extra.js) which forwards to the shared dsp.js when present.
 */
(function (root) {
  'use strict';
  var D = root.DSPX || (typeof require === 'function' ? require('./elec-dsp-extra.js') : null);
  var Lc = D.local; // local helpers whose exact alignment we rely on (movingAverage etc.)
  var PI2 = 2 * Math.PI;

  var MODES = [
    { id: 'inductor', label: 'Inductor' }, { id: 'relay', label: 'Relay' }, { id: 'injector', label: 'Injector / Solenoid' },
    { id: 'dcmotor', label: 'DC Motor' }, { id: 'threephase', label: 'Three-Phase Motor' }, { id: 'capacitor', label: 'Capacitor' },
    { id: 'resistor', label: 'Resistor / Voltage Drop / Battery' }, { id: 'can', label: 'CAN / digital network (electrical)' }
  ];
  // channel roles each mode asks for (UI builds the Setup card from this)
  var ROLES = {
    inductor: ['vFeed', 'vGnd', 'i', 'ctrl'], relay: ['vFeed', 'vGnd', 'i', 'ctrl', 'contact', 'iLoad'], injector: ['vFeed', 'vGnd', 'i', 'ctrl'],
    dcmotor: ['vFeed', 'vGnd', 'i'], threephase: ['ia', 'ib', 'ic', 'va', 'vb', 'vc'], capacitor: ['vFeed', 'vGnd', 'i'],
    resistor: ['vFeed', 'vGnd', 'i'], can: ['canH', 'canL']
  };
  var ROLE_LABEL = {
    vFeed: 'Voltage across (or feed side)', vGnd: 'Ground side (subtracted, optional)', i: 'Current (clamp)', ctrl: 'Control / trigger (optional)',
    contact: 'Contact side voltage (optional)', iLoad: 'Load current through contacts (optional)', ia: 'Phase A current', ib: 'Phase B current', ic: 'Phase C current (optional: computed)',
    va: 'Phase A voltage (later option)', vb: 'Phase B voltage (later option)', vc: 'Phase C voltage (later option)', canH: 'CAN-H', canL: 'CAN-L'
  };

  /* ---------- small helpers ---------- */
  function chan(cap, key) { if (!key) return null; for (var k = 0; k < cap.channels.length; k++) if (cap.channels[k].key === key) return cap.channels[k].data; return null; }
  function f64(x) { return x instanceof Float64Array ? x : Float64Array.from(x); }
  function sub(a, b) { var n = Math.min(a.length, b.length), o = new Float64Array(n); for (var i = 0; i < n; i++) o[i] = a[i] - b[i]; return o; }
  function med(a) { return Lc.median(a); }
  function slice(x, a, b) { return Array.prototype.slice.call(x, Math.max(0, a), Math.min(x.length, b)); }
  function argmax(x, a, b) { var k = a, m = -Infinity; for (var i = a; i < b; i++) if (x[i] > m) { m = x[i]; k = i; } return k; }
  function argmin(x, a, b) { var k = a, m = Infinity; for (var i = a; i < b; i++) if (x[i] < m) { m = x[i]; k = i; } return k; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function M(key, value, unit, conf, extra) { var m = { key: key, label: (HELP[key] && HELP[key][0]) || key, value: value, unit: unit || '', conf: conf || 'high' }; if (extra) for (var k in extra) m[k] = extra[k]; return m; }
  function F(level, text) { return { level: level, text: text }; }
  function fmt(v, unit) { if (v == null || !isFinite(v)) return '—'; var a = Math.abs(v), p = ['', 'k', 'M', 'G'], s = ['m', 'µ', 'n', 'p'], k; if (unit === '%' || unit === '°' || unit === 'rpm' || unit === '' || unit === 'count') return (a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2)) + (unit && unit !== 'count' ? (unit === '%' || unit === '°' ? unit : ' ' + unit) : ''); if (a === 0) return '0 ' + unit; if (a >= 1) { k = 0; while (a >= 1000 && k < 3) { a /= 1000; v /= 1000; k++; } return (a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + p[k] + unit; } k = -1; while (a < 1 && k < 3) { a *= 1000; v *= 1000; k++; } return (a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + s[k] + unit; }
  function pct(a, b) { return (a - b) / b * 100; }

  /* ---------- teaching text for each measurement: [label, plain-word explanation] ---------- */
  var HELP = {
    onTime: ['On-time', 'How long the driver kept the part switched on (from the turn-on edge to the turn-off edge).'],
    vOn: ['Voltage across during on', 'The average voltage across the part while it was on. This is the V used in the math below.'],
    iPeak: ['Peak current', 'The current at the moment the driver switched off. Energy stored in the coil depends on this.'],
    Lstraight: ['Inductance (straight rise)', 'L = V ÷ (di/dt) from the early straight part of the current rise, after any turn-on ring and before saturation. The small IR drop is corrected using the fitted R.'],
    Lfit: ['Inductance (RL fit)', 'L from fitting the whole rise to i = (V/R)(1 − e^(−tR/L)). Agrees with the straight-rise value on a healthy coil.'],
    Rfit: ['Resistance (RL fit)', 'Winding resistance from the same curve fit: the current the coil would level off at is V/R.'],
    tau: ['Time constant τ = L/R', 'How fast the coil current builds. After 1 τ it reaches 63% of its final value, after 5 τ about 99%.'],
    nTau: ['On-time in τ', 'How many time constants the on-time lasted. Under about 0.5 τ the rise is nearly straight and R is hard to measure.'],
    energy: ['Stored energy ½·L·I²', 'Energy in the coil’s magnetic field at turn-off. It is released in the flyback spike.'],
    satOnset: ['Saturation onset', 'Where the current starts to rise faster than the RL curve because the core can’t hold more magnetism (inductance drops). Blank = no saturation seen.'],
    flyPeak: ['Flyback spike', 'The largest voltage across the coil after turn-off (shown as a magnitude). Coils kick back when switched off.'],
    clampType: ['Clamp type', 'What limits the flyback: a diode (about 1 V, slow current decay), a zener/TVS (flat plateau at a set voltage, fast linear decay) or none (very high spike that rings).'],
    clampV: ['Clamp level (across the part)', 'The flat level the flyback was held at. For a low-side driver, the driver pin sees this plus the supply voltage.'],
    decay: ['Current decay time', 'Time from turn-off until the current falls below 10% of its peak. A diode clamp makes this long; a zener makes it short.'],
    ringF: ['Ring frequency after turn-off', 'The coil and the stray capacitance of the wiring and driver ring like a bell after the current ends.'],
    ringQ: ['Ring Q', 'How slowly the ring dies out (Q = π·f·τ). Higher Q = less damping.'],
    strayC: ['Stray capacitance', 'C = 1 ÷ ((2πf)²·L), from the ring frequency and the measured L.'],
    pullIn: ['Pull-in time', 'Turn-on edge to the armature seating (bottom of the dip in the coil current, or the first contact closure when a contact channel is assigned).'],
    armSeat: ['Armature seat time', 'Turn-on edge to the bottom of the dip in the coil current, where the armature hits its stop.'],
    humpDepth: ['Armature hump depth', 'How far the current dipped when the armature moved. A missing hump can mean the armature didn’t move.'],
    contactClose: ['Contact close time', 'Turn-on edge to the first time the contact voltage fell below half.'],
    bounces: ['Contact bounces', 'How many times the contact re-opened after first closing (within 10 ms).'],
    bounceTime: ['Bounce settle time', 'From first contact closure to the last bounce.'],
    dropOut: ['Drop-out time', 'Turn-off edge to the contacts opening. A diode across the coil makes drop-out slower.'],
    contactDrop: ['Contact voltage drop', 'Voltage across the closed contacts under load. Should be a few tens of mV.'],
    contactR: ['Contact resistance', 'Contact voltage drop ÷ load current.'],
    openTime: ['Opening time', 'Turn-on edge to the pintle/armature reaching full open, seen as the dip (hump) in the current rise.'],
    closeTime: ['Closing time', 'Turn-off edge to the pintle seating, seen as a small hump in the voltage after the flyback.'],
    peakA: ['Peak current (peak-and-hold)', 'The pull-in current before the driver drops to the hold level.'],
    holdA: ['Hold current', 'The lower current the driver holds the injector open with.'],
    chopF: ['Hold chopping frequency', 'How fast the driver switches to regulate the hold current.'],
    inrush: ['Inrush peak current', 'Highest current right after switch-on, while the motor is still stopped (no back-EMF yet).'],
    Rwind: ['Winding resistance', 'R = V ÷ I at zero speed. From the stall section when there is one (best), otherwise from the inrush peak.'],
    Ifirst: ['Steady running current', 'Average current once the motor reached speed.'],
    Reff: ['Effective resistance (running)', 'V ÷ I while running. Higher than the winding R because the spinning motor makes back-EMF.'],
    bemf: ['Back-EMF', 'V − I·R_winding: the voltage the spinning motor generates. Proportional to speed, so it drops when the motor slows under load.'],
    Lmotor: ['Motor inductance', 'L = V ÷ (di/dt) from the first rise of the inrush.'],
    fRipple: ['Commutation ripple frequency', 'One hump each time a commutator segment passes a brush. Found with an FFT and confirmed by hump timing.'],
    segments: ['Commutator segments', 'Entered in Setup, or estimated from how often the hump pattern repeats per revolution.'],
    rpm: ['Speed', 'RPM = ripple frequency × 60 ÷ segments.'],
    segBalance: ['Segment balance', 'Smallest and largest per-segment hump size compared with the average. A segment that repeats low every revolution points to a worn/open segment or armature winding; random variation points to the brushes.'],
    spikes: ['Spikes / dropouts', 'Sudden short jumps in current away from the running level.'],
    stallA: ['Stall current', 'Current while the rotor was stopped (locked). Nearly V ÷ R_winding.'],
    power: ['Average power', 'Mean of V × I over the run.'],
    energyRun: ['Energy used', 'Sum of V × I × time over the run.'],
    fe: ['Electrical frequency', 'The fundamental of the phase currents after the inverter carrier is filtered out.'],
    seq: ['Phase sequence', 'ABC = phase B lags A by 120°. ACB = reversed rotation (or two leads crossed).'],
    angAB: ['Spacing A→B', 'Angle from phase A to phase B (should be 120°).'],
    angBC: ['Spacing B→C', 'Angle from phase B to phase C (should be 120°).'],
    angCA: ['Spacing C→A', 'Angle from phase C back to A (should be 120°).'],
    rmsA: ['Phase A RMS current', 'RMS of the fundamental in phase A.'], rmsB: ['Phase B RMS current', 'RMS of the fundamental in phase B.'], rmsC: ['Phase C RMS current', 'RMS of the fundamental in phase C.'],
    unbal: ['Current unbalance', 'Largest deviation from the average RMS ÷ the average (NEMA style). A healthy motor and inverter is usually a few %.'],
    nsr: ['Negative-sequence ratio', '|I2| ÷ |I1| from symmetrical components: how lopsided the three phases are, using both size and angle.'],
    zsr: ['Zero-sequence ratio', '|I0| ÷ |I1|. Three phase currents with no neutral add to zero, so a large value usually means a clamp is reversed or scaled wrong.'],
    rpm3: ['Speed (from electrical frequency)', 'RPM = 120 × f ÷ poles (needs the pole count in Setup).'],
    carrier: ['Inverter PWM carrier', 'The switching frequency of the inverter, found in the spectrum.'],
    rippleA: ['Carrier ripple A', 'RMS of the switching ripple left after removing the fundamental.'], rippleB: ['Carrier ripple B', 'RMS of the switching ripple left after removing the fundamental.'], rippleC: ['Carrier ripple C', 'RMS of the switching ripple left after removing the fundamental.'],
    dtd: ['Dead-time distortion', '5th and 7th harmonics relative to the fundamental. Inverter dead time flattens the current near zero crossings and creates these.'],
    zA: ['Impedance A', 'Z = Vrms ÷ Irms of the fundamental, with the angle between voltage and current.'], zB: ['Impedance B', 'Z = Vrms ÷ Irms.'], zC: ['Impedance C', 'Z = Vrms ÷ Irms.'],
    pf: ['Power factor', 'cos(angle between phase voltage and current), average of the phases.'],
    bemfBal: ['Back-EMF balance (coast)', 'With the motor coasting and no current, all three voltages should be equal sines 120° apart.'],
    Cdvdt: ['Capacitance i ÷ (dv/dt)', 'C = i ÷ (dv/dt), median over the charge or discharge.'],
    Cq: ['Capacitance ΔQ ÷ ΔV', 'Charge moved (the integral of current over time) ÷ change in capacitor voltage.'],
    tauRC: ['RC time constant', 'From fitting v(t) to an exponential charge or discharge.'],
    Crc: ['Capacitance from τ ÷ R', 'C = τ ÷ R using the series resistance (entered, or measured from the supply voltage).'],
    Rser: ['Series resistance', 'The resistance the capacitor charges through: (supply − capacitor voltage) ÷ current.'],
    esr: ['ESR', 'Equivalent series resistance: the instant voltage jump ÷ current jump at a step.'],
    leakI: ['Leakage current', 'C × droop rate while disconnected (self-discharge).'],
    leakR: ['Leakage resistance', 'Capacitor voltage ÷ leakage current.'],
    energyC: ['Stored energy ½·C·V²', 'Energy stored at the highest voltage seen.'],
    rippleV: ['Ripple voltage', 'Peak-to-peak of the AC part of the voltage.'], rippleI: ['Ripple current', 'Peak-to-peak of the AC part of the current.'],
    Rreg: ['Resistance (regression)', 'R from a straight-line fit of V against I over every sample.'],
    Pres: ['Power I²R', 'Average of I² × R.'],
    drift: ['Resistance drift', 'How much R changed from the start to the end of the capture (heating raises R in copper).'],
    Lpar: ['Hidden inductance', 'From fitting V = I·R + L·di/dt. Shown only when it is clearly above the noise.'],
    Cpar: ['Hidden capacitance', 'From fitting I = V/R + C·dv/dt. Shown only when clearly above the noise.'],
    Rcirc: ['Circuit resistance under load', 'Voltage drop ÷ current over the whole run.'],
    vdrop: ['Voltage drop', 'Median voltage across the wire, connector or ground under load.'],
    events: ['Intermittent events', 'Spikes or dropouts in the voltage drop (wiggle test).'],
    vRest: ['Resting voltage', 'Battery voltage before cranking.'], vCrankMin: ['Cranking dip', 'Lowest voltage during cranking.'],
    rInt: ['Battery internal resistance', 'ΔV ÷ ΔI at the start of cranking (needs a current clamp on the battery cable).'],
    recov: ['Recovery time', 'From the start of cranking until the voltage got back to 95% of resting (or into charging).'],
    vCharge: ['Charging voltage', 'Average voltage with the engine running.'], ripplePP: ['Alternator ripple', 'Peak-to-peak ripple while charging.'],
    fRip: ['Ripple frequency', 'Fundamental of the alternator ripple.'], diode: ['Diode check', 'A repeating low/missing hump in the ripple pattern points to an open or weak rectifier diode.'],
    chgStab: ['Charging stability', 'Standard deviation of the slow (filtered) charging voltage.'],
    bitrate: ['Bit rate', 'From the bit timing of the driven (recessive→dominant) edges, checked against the standard rates. Short ringing slivers are ignored.'],
    buffers: ['PicoScope buffers', 'A PicoScope multi-buffer save writes one file per buffer (…_01, …_02 …). Open them together here: the set shows as one capture, and only the buffer on screen is loaded, so memory stays low. Each buffer is a separate short recording — the scope does not record the time between buffers — so the app never splices them into one continuous trace. Use Previous/Next buffer (or the list) to move between buffers; zoom and the events list only work inside the current buffer. Empty (NaN) samples PicoScope pads at the end of a buffer are dropped. Check all buffers runs this setup on every buffer, one at a time, and shows the results side by side so drift or an intermittent fault stands out.'],
    recH: ['Recessive CAN-H', 'CAN-H while idle. 2.0–3.0 V expected [S5].'], recL: ['Recessive CAN-L', 'CAN-L while idle. 2.0–3.0 V expected [S5].'],
    noiseD: ['Idle noise (V_diff)', 'Noise on V_diff while the bus is idle (MAD estimate).'],
    ringMin: ['Ringing dip after release', 'Lowest V_diff just after a dominant→recessive edge (the bus swings below recessive).'],
    ringMax: ['Ringing rebound', 'Highest V_diff after that dip, within one bit. Above 0.9 V a receiver can see a false dominant pulse.'],
    ringReb: ['Edges rebounding past 0.9 V', 'Share of dominant→recessive edges whose ringing rebounds past the 0.9 V dominant threshold.'],
    ringSettle: ['Ringing settle time', 'Time after a dominant→recessive edge until V_diff stays within ±0.25 V of the recessive level.'],
    riseOv: ['Rising-edge overshoot', 'Peak V_diff on recessive→dominant edges minus the dominant level.'], risePk: ['Rising-edge peak', 'Peak V_diff on recessive→dominant edges.'],
    domPct: ['Dominant time', 'Share of the capture the bus is dominant.'], busLoad: ['Bus load (estimate)', 'Time inside frames (SOF to end of EOF) ÷ capture length.'], frames: ['Frames seen', 'Frames found (start of frame after idle).'],
    recDiff: ['Recessive V_diff', 'CAN-H − CAN-L while idle. Spec −120 to +12 mV (TCAN1042) [S5].'],
    recCM: ['Recessive common mode', '(CAN-H + CAN-L)/2 while idle. About 2.5 V; 2.0–3.0 V expected [S5].'],
    domDiff: ['Dominant V_diff', 'Median CAN-H − CAN-L in the 50–90% window of dominant bits, ACK excluded. 1.5–3.0 V from a driver; below 1.2 V is marginal at receivers [S9][S2].'],
    domH: ['Dominant CAN-H', 'Spec 2.75–4.5 V [S9].'], domL: ['Dominant CAN-L', 'Spec 0.5–2.25 V [S9].'],
    domCM: ['Dominant common mode', '(H+L)/2 during dominant bits. A shift on one node’s frames means a ground offset at that node [S4][S7].'],
    sym: ['Symmetry (H+L)/5 V', 'ISO symmetry 0.9–1.1 [S9].'],
    ackRatio: ['ACK ÷ data amplitude', 'Every receiver drives the ACK bit, so it is normally taller than the sender’s own bits [S2][S16].'],
    rise: ['Rise time (to dominant)', '10–90% of V_diff on recessive→dominant edges (actively driven).'],
    fall: ['Fall time (to recessive)', '10–90% on dominant→recessive edges. This edge is passive: the bus discharges through the termination, so a missing terminator makes it slower [derived].'],
    overshoot: ['Overshoot', '(peak − final) ÷ step × 100 on dominant edges.'],
    ringFreq: ['Ringing frequency', 'From the ringing after recessive edges. Stub estimate ≈ 1 ÷ (4·f·5 ns/m) [derived].'],
    settle: ['Settling (recessive)', 'Time after a dominant→recessive edge until V_diff stays below 0.5 V. Must finish before the sample point [S13].'],
    spMargin: ['Sample-point margin', 'Time between settling and the 75% sample point, as % of a bit. Under 10% is flagged [suggested].'],
    bitErr: ['Bit-rate error', 'This frame’s average bit width vs nominal. Warn above 0.5% (half of a ~1% budget) [derived].'],
    eyeH: ['Eye height', 'Smallest dominant minus largest recessive V_diff at the sample point.'],
    eyeW: ['Eye width', 'Part of the bit where every trace is clearly above 0.9 V or below 0.5 V.'],
    termEst: ['Termination indicator (estimate)', 'Thevenin model of the driver (V_oc ≈ 3.4 V, R_s ≈ 23 Ω, fitted to the MAX13050 typical curve) [S15][derived]. This is an indicator only; the real value needs the ohmmeter.'],
    fallRise: ['Fall ÷ rise time', 'Passive fall vs driven rise. Losing one terminator roughly doubles the fall time constant [derived].'],
    nodeCount: ['Nodes seen', 'Distinct transmitting IDs decoded from the capture.'],
    crcOk: ['Frames with good CRC', 'A good CRC proves the decode [S6].'],
    stubEst: ['Stub length estimate', 'L ≈ 1 ÷ (4·f_ring·5 ns/m). Estimate only [derived from S1].']
  };

  /* ---------- voltage source + reference checks ---------- */
  function voltageAcross(cap, s) {
    var r = s.roles || {}, a = chan(cap, r.vFeed), b = chan(cap, r.vGnd);
    if (a && b) return { v: sub(a, b), source: 'Two channels: ' + r.vFeed + ' − ' + r.vGnd + ' (feed minus ground, auto-subtracted)', conf: 'high', kind: 'two' };
    if (a) return { v: f64(a), source: 'One channel: ' + r.vFeed + (s.probe === 'feed' ? ' (feed side to chassis — includes any ground-side drop)' : ' (differential across the part)'), conf: s.probe === 'feed' ? 'medium' : 'high', kind: 'one' };
    return { v: null, source: 'Supply voltage setting (' + (s.supplyV || 12) + ' V) — no voltage channel assigned', conf: 'low', kind: 'setting' };
  }
  function refWarnings(vOn, vRest, Vsup, current) {
    var w = [];
    if (vOn == null || !isFinite(vOn)) return w;
    if (vOn < -0.2 * Vsup) w.push('The voltage reads negative while the part is on. The probe leads (or the feed/ground channel roles) look reversed; the math uses the magnitude.');
    else if (Math.abs(vOn) < 0.2 * Vsup && current) w.push('The voltage across reads near 0 V (' + vOn.toFixed(2) + ' V) while current flows. The probe may be on one side only (both leads on the same node) or the channel roles are swapped.');
    if (Math.abs(vOn) > 1.4 * Vsup) w.push('The on-voltage (' + Math.abs(vOn).toFixed(1) + ' V) is well above the supply setting (' + Vsup + ' V). Check the probe attenuation (×1/×10) and the supply setting.');
    if (vRest != null && Math.abs(vRest) > 0.5 * Vsup) w.push('At rest the voltage across the part should be about 0 V but reads ' + vRest.toFixed(1) + ' V. You may be measuring feed-to-chassis rather than across the part; assign the ground-side channel or move the probe.');
    return w;
  }
  function robustMax(x) { return Lc.robustRange(x, 0.5, 99.5)[1]; }

  /* ---------- coil event detection (inductor, relay, injector) ---------- */
  function detectCoilEvents(i, v, ctrl, fs) {
    var N = (i || v).length, out = [];
    var vOnLvl = v ? Lc.percentile(slice(v, 0, N).filter(function (_, k) { return k % Math.max(1, Math.floor(N / 50000)) === 0; }), 95) : 0;
    var regs;
    if (i) { var ism = Lc.movingAverage(i, Math.max(1, Math.round(fs * 5e-6))), thr = 0.08 * robustMax(ism); regs = Lc.activeRegions(ism, thr, Math.round(fs * 0.3e-3), 8); }
    else { regs = Lc.activeRegions(v, 0.5 * vOnLvl, Math.round(fs * 0.3e-3), 8); }
    var ctrlHi = ctrl ? Lc.robustRange(ctrl, 1, 99) : null;
    regs.forEach(function (r, k) {
      var a = r[0], b = r[1], on = a, off = b, lo = k ? regs[k - 1][1] : 0, src = 'current';
      if (ctrl) {
        var mid = (ctrlHi[0] + ctrlHi[1]) / 2, j;
        for (j = a; j > lo; j--) if (ctrl[j] > mid && ctrl[j - 1] <= mid) break; on = j; src = 'control channel';
        for (j = b; j > on; j--) if (ctrl[j - 1] > mid && ctrl[j] <= mid) break; off = j > on ? j : argmax(i || v, a, b);
      } else if (v && i) {
        var h = 0.5 * vOnLvl, j2;
        for (j2 = Math.min(a + 2, N - 1); j2 > Math.max(lo, a - Math.round(fs * 5e-3)); j2--) if (v[j2] >= h && v[j2 - 1] < h) break; on = j2; src = 'voltage edge';
        for (j2 = b; j2 > on + 1; j2--) if (v[j2 - 1] >= h && v[j2] < h) break; off = j2 > on + 1 ? j2 : argmax(i, a, b);
        // peak-and-hold drivers freewheel (≈ −0.7 V) between chops: the real turn-off is where the flyback clamp starts
        var clampLvl = -Math.max(3, 0.2 * vOnLvl), j4; for (j4 = off; j4 < Math.min(N, b + 2); j4++) if (v[j4] < clampLvl) break;
        if (j4 < b + 2 && j4 - off > Math.round(fs * 10e-6)) off = j4;
      } else if (i) {
        var base = med(slice(i, Math.max(lo, a - 50), a)) || 0, nz = 3 * (Lc.madNoise(slice(i, lo, a + 1)) || 0), j3; for (j3 = a; j3 > lo && i[j3] > base + nz; j3--); on = j3;
        var q = Math.floor(a + 0.6 * (b - a)); off = argmax(i, q, b);
      } else { off = b; src = 'voltage'; }
      var next = k + 1 < regs.length ? regs[k + 1][0] : N;
      var end = Math.min(N, next - 1, b + Math.max(Math.round(fs * 3e-3), b - a));
      out.push({ on: on, off: off, b: b, end: Math.max(end, b), edgeSrc: src });
    });
    return out;
  }

  // armature / pintle hump in a rising current: local max then a dip; fallback slope dip
  function findHump(ism, on, off, fs, noise) {
    var a = on + Math.round(0.04 * (off - on)), b = off - 2, best = null, i;
    var minDepth = Math.max(4 * noise, 0.004 * ism[off]);
    for (i = a + 1; i < b - 1; i++) {
      if (ism[i] >= ism[i - 1] && ism[i] > ism[i + 1]) {
        var q = argmin(ism, i, b), depth = ism[i] - ism[q];
        if (depth > minDepth && ism[off] > ism[q] + minDepth && q > i) { best = { peak: i, dip: q, depth: depth, kind: 'dip' }; break; }
      }
    }
    if (best) return best;
    // slope dip: di/dt drops well below its neighbours, then recovers
    var w = Math.max(3, Math.round((off - on) / 40)), d = Lc.deriv(ism, fs, w), sm = [];
    for (i = a + w; i < b - w; i++) sm.push(d[i]);
    if (sm.length < 10) return null;
    // a local minimum of di/dt with a clear recovery on both sides (score = smaller neighbour max ÷ the minimum)
    var bestK = -1, bestS = 0;
    for (var k = 2; k < sm.length - 2; k++) {
      if (!(sm[k] <= sm[k - 1] && sm[k] <= sm[k + 1]) || sm[k] <= 0) continue;
      var rb = Math.max.apply(null, sm.slice(Math.max(0, k - 4 * w), k)), ra = Math.max.apply(null, sm.slice(k + 1, Math.min(sm.length, k + 4 * w)));
      var sc = Math.min(rb, ra) / sm[k]; if (sc > bestS) { bestS = sc; bestK = k; }
    }
    if (bestS > 1.4) return { peak: a + w + bestK, dip: a + w + bestK, depth: 0, kind: 'slope', conf: 'medium', score: bestS };
    return null;
  }

  /* ---------- core coil math for one switching event ---------- */
  function coilCore(ctx, ev, opts) {
    opts = opts || {};
    var i = ctx.i, v = ctx.v, fs = ctx.fs, dt = 1 / fs, on = ev.on, off = ev.off, end = ev.end, meas = [], flags = [], ann = [], shade = [], fits = [];
    var onT = (off - on) * dt; meas.push(M('onTime', onT, 's'));
    // turn-on ring / settle skip
    var skip = Math.max(3, Math.round(0.01 * (off - on)));
    var Von;
    if (v) {
      var vm = med(slice(v, on + Math.max(3, Math.round(0.05 * (off - on))), on + Math.max(8, Math.round((opts.peakHold ? 0.5 * (opts.peakHold.peakIdx - on) : 0.6 * (off - on)))))), k;
      for (k = on; k < off; k++) { var ok = true; for (var j = k; j < Math.min(off, k + 5); j++) if (Math.abs(v[j] - vm) > 0.1 * Math.abs(vm) + 3 * ctx.noiseV) ok = false; if (ok) break; }
      skip = Math.max(skip, k - on); Von = Math.abs(med(slice(v, on + skip, off - 1)));
    } else Von = ctx.Vsup;
    if (opts.peakHold) Von = v ? Math.abs(med(slice(v, on + skip, on + Math.max(skip + 4, Math.round(0.5 * (opts.peakHold.peakIdx - on)))))) : ctx.Vsup;
    meas.push(M('vOn', Von, 'V', v ? 'high' : 'low', { src: ctx.vsrc }));
    if (!i) { flags.push(F('info', 'No current channel: inductance and resistance need a current clamp.')); return { meas: meas, flags: flags, ann: ann, shade: shade, fits: fits }; }
    var ism = Lc.movingAverage(i, Math.max(1, Math.round(0.004 * (off - on)))), noiseI = ctx.noiseI;
    var iPk = med(slice(i, off - 3, off + 1)); if (opts.peakHold) iPk = opts.peakHold.peak;
    meas.push(M('iPeak', iPk, 'A'));
    ann.push({ t: on * dt, text: 'on', kind: 'edge' }, { t: off * dt, text: 'off', kind: 'edge' });
    if (skip > 3) shade.push({ t0: on * dt, t1: (on + skip) * dt, text: 'turn-on ring skipped', color: 'rgba(160,160,160,.18)' });
    // fit window end: hump start, P&H peak, saturation
    var fitEnd = off, hump = opts.hump;
    if (hump) fitEnd = Math.min(fitEnd, hump.peak - Math.round(0.02 * (off - on)));
    if (opts.peakHold) fitEnd = Math.min(fitEnd, opts.peakHold.peakIdx - 2);
    function rl(a, b) { var t = [], y = []; for (var q = a; q < b; q++) { t.push((q - on) * dt); y.push(i[q]); } if (t.length <= 8) return null; var f = D.rlFit(t, y, Von); if (!f) return null;
      // dsp.rlFit (2.5.0) returns R = V/(i0 + iInf) itself; kept iInfFinal for the result table. Older stub fallback has no iFinal, so compute it here too.
      var iFinal = f.iFinal != null ? f.iFinal : (f.i0 || 0) + f.iInf, o = {}; for (var kk in f) o[kk] = f[kk]; o.iInfFinal = iFinal; o.R = Von / iFinal; o.L = o.R * f.tau; return o; }
    var fit = rl(on + skip, fitEnd);
    // saturation: incremental inductance falls >30% below its early value and stays down
    var sat = null, R0early = 0;
    // saturation: incremental inductance falls >30% below its early value and stays down.
    // di/dt = V/L − (R/L)·i for a plain RL coil, so a straight-line fit of slope vs current over the early windows gives L and R
    if (!hump && !opts.peakHold && fitEnd - on - skip > 60) {
      var nW = 30, w = Math.max(4, Math.floor((fitEnd - on - skip) / nW)), sl = [], cu = [], idx = [];
      for (var s0 = on + skip; s0 + w <= fitEnd; s0 += w) { var tt = [], yy = []; for (var q2 = s0; q2 < s0 + w; q2++) { tt.push(q2 * dt); yy.push(i[q2]); } var lf = D.linFit(tt, yy); sl.push(lf.slope); cu.push(Lc.mean(yy)); idx.push(s0 + (w >> 1)); }
      var nE = Math.max(4, Math.floor(sl.length * 0.3)), ef0 = D.linFit(cu.slice(0, nE), sl.slice(0, nE)), L0 = Von / ef0.intercept, R0 = -ef0.slope * L0;
      if (L0 > 0 && isFinite(L0)) {
        R0early = R0;
        var Linc = sl.map(function (g, z) { return (Von - cu[z] * Math.max(0, R0)) / g; });
        for (var z = nE; z < Linc.length - 2; z++) if (Linc[z] > 0 && Linc[z] < 0.7 * L0 && Linc[z + 1] < 0.7 * L0 && Linc[z + 2] < 0.7 * L0) { sat = { idx: idx[z] - (w >> 1), L0: L0 }; break; }
      }
      if (sat) { fitEnd = sat.idx; fit = rl(on + skip, fitEnd); }
    }
    // straight-rise L (IR corrected with the fitted R)
    var e25 = on + skip + 8, iTop = sat ? i[fitEnd] : iPk, target = i[on + skip] + 0.25 * (iTop - i[on + skip]);
    while (e25 < fitEnd && ism[e25] < target) e25++;
    e25 = Math.max(e25, on + skip + 8);
    var t1 = [], y1 = []; for (var q3 = on + skip; q3 < e25; q3++) { t1.push(q3 * dt); y1.push(i[q3]); }
    var lf1 = D.linFit(t1, y1), iMean = Lc.mean(y1), Rcorr = fit && fit.R > 0 && (!fit.lowConfidence || fit.r2 > 0.99) ? fit.R : (R0early > 0 ? R0early : 0);
    var Lst = lf1.slope > 0 ? (Von - iMean * Rcorr) / lf1.slope : NaN;
    meas.push(M('Lstraight', Lst, 'H', lf1.r2 > 0.98 ? 'high' : 'medium', { note: Rcorr ? 'IR-corrected with R = ' + fmt(Rcorr, 'Ω') : 'not IR-corrected' }));
    shade.push({ t0: (on + skip) * dt, t1: e25 * dt, text: 'straight rise', color: 'rgba(11,92,173,.10)' });
    var Lbest = Lst;
    if (fit) {
      var conf = fit.lowConfidence ? 'low' : (fit.r2 > 0.995 ? 'high' : 'medium');
      meas.push(M('Lfit', fit.L, 'H', conf), M('Rfit', fit.R, 'Ω', conf), M('tau', fit.tau, 's', conf), M('nTau', onT / fit.tau, '', conf));
      if (!fit.lowConfidence) Lbest = fit.L;
      if (fit.lowConfidence) flags.push(F('info', 'The fitted part of the rise covers only ' + ((fitEnd - on - skip) * dt / fit.tau).toFixed(1) + ' τ' + (fitEnd < off ? ' (it stops before the armature/pintle moves or the core saturates)' : '') + ', so R and the RL-fit L are rough estimates.'));
      var ft = [], fy = []; for (var q4 = on + skip; q4 < off; q4 += Math.max(1, Math.floor((off - on) / 200))) { var tq = (q4 - on) * dt; ft.push(q4 * dt); fy.push((fit.i0 || 0) + fit.iInf * (1 - Math.exp(-(tq - skip * dt) / fit.tau))); }
      fits.push({ t: ft, y: fy, ch: 'i', label: 'RL fit' });
    }
    meas.push(M('energy', 0.5 * Lbest * iPk * iPk, 'J'));
    if (sat) { meas.push(M('satOnset', i[sat.idx], 'A', 'medium', { note: 'at ' + fmt((sat.idx - on) * dt, 's') + ' after turn-on' })); ann.push({ t: sat.idx * dt, text: 'saturation', kind: 'mark' }); flags.push(F('info', 'Core saturation starts at about ' + fmt(i[sat.idx], 'A') + ' (inductance falls below 70% of its early value).')); }
    else meas.push(M('satOnset', null, 'A', 'medium', { note: 'none seen' }));
    // flyback
    var iOff = med(slice(i, off - 3, off + 1)), decIdx = off; while (decIdx < end && i[decIdx] > 0.1 * iOff) decIdx++;
    var decay = (decIdx - off) * dt; meas.push(M('decay', decay, 's', decIdx < end ? 'high' : 'low'));
    var clamp = 'unknown', clampV = null, zeroIdx = off; while (zeroIdx < end && i[zeroIdx] > 0.05 * iOff) zeroIdx++;
    if (v) {
      var mn = argmin(v, off, Math.min(end, decIdx + Math.round(fs * 50e-6) + 2)), spike = Math.abs(v[mn]);
      meas.push(M('flyPeak', spike, 'V')); ann.push({ t: mn * dt, text: 'flyback ' + spike.toFixed(spike >= 10 ? 0 : 1) + ' V', kind: 'mark' });
      var pa = off + Math.round(0.15 * (decIdx - off)), pb = off + Math.round(0.85 * (decIdx - off)), plat = pb > pa + 2 ? slice(v, pa, pb) : [], pm = plat.length ? Math.abs(med(plat)) : spike;
      var flat = plat.length ? (Lc.percentile(plat.map(Math.abs), 90) - Lc.percentile(plat.map(Math.abs), 10)) / (pm || 1) : 1;
      if (pm < 3 && decay > 3 * ((fit && fit.tau) || 0) * 0.2) { clamp = 'diode'; clampV = pm; }
      else if (pm >= 3 && flat < 0.25) { clamp = 'zener / TVS'; clampV = pm; }
      else if (decIdx - off < 4 || spike > 150) clamp = 'none (spike rings out / driver avalanche)';
      else { clamp = 'zener / TVS'; clampV = pm; }
      if (decIdx > off + 2) shade.push({ t0: off * dt, t1: decIdx * dt, text: clamp.split(' ')[0] + ' clamp', color: 'rgba(180,35,24,.08)' });
    } else {
      var lin = D.linFit(slice(i, off, decIdx).map(function (_, q) { return q; }), slice(i, off, decIdx));
      clamp = decIdx - off < 4 ? 'none (no voltage channel; inferred)' : (lin.r2 > 0.97 ? 'zener / TVS (inferred from linear decay)' : 'diode (inferred from slow curved decay)');
    }
    meas.push(M('clampType', clamp, '', v ? 'medium' : 'low', { text: true }));
    if (clampV != null) meas.push(M('clampV', clampV, 'V', 'medium', { note: clamp === 'zener / TVS' ? 'driver pin ≈ ' + (clampV + Von).toFixed(0) + ' V for a low-side driver' : '' }));
    // ringing after the current has ended
    if (v && opts.ring !== false) {
      var rs = zeroIdx; while (rs < end && Math.abs(v[rs]) > 0.9 * Math.abs(clampV || 0) && clampV > 3) rs++;
      var re = Math.min(end, rs + Math.round(fs * 1.5e-3)), rt = [], ry = [];
      for (var q5 = rs; q5 < re; q5++) { rt.push(q5 * dt); ry.push(v[q5]); }
      var rf = rt.length > 20 ? D.dampedSineFit(rt, ry, { noise: ctx.noiseV, fmin: 2e3, fmax: fs / 4 }) : null;
      if (rf && rf.ok) {
        var Cs = 1 / (Math.pow(PI2 * rf.f, 2) * Lbest);
        meas.push(M('ringF', rf.f, 'Hz'), M('ringQ', rf.Q, ''), M('strayC', Cs, 'F', 'medium'));
        ev.ringEnd = rs + Math.round(Math.min(5 * rf.tau, 1.5e-3) * fs);
        ann.push({ t: rs * dt, text: 'ring ' + fmt(rf.f, 'Hz'), kind: 'mark' });
        var gt = [], gy = []; for (var q6 = rs; q6 < Math.min(re, rs + Math.round(6 * rf.tau * fs)); q6++) { var tr = (q6 - rs) * dt; gt.push(q6 * dt); gy.push(rf.offset + rf.A * Math.exp(-tr / rf.tau) * Math.cos(PI2 * rf.f * tr + rf.phase)); }
        fits.push({ t: gt, y: gy, ch: 'v', label: 'damped-sine fit' });
      } else { meas.push(M('ringF', null, 'Hz', 'medium', { note: 'no ring detected (needs ≥4× noise, ≥2.5 cycles)' })); ev.ringEnd = rs + Math.round(fs * 50e-6); }
    }
    ev.zeroIdx = zeroIdx; ev.L = Lbest; ev.Von = Von; ev.iPk = iPk; ev.fit = fit;
    return { meas: meas, flags: flags, ann: ann, shade: shade, fits: fits };
  }

  function commonCoilSetup(cap, s) {
    var fs = 1 / cap.dt, va = voltageAcross(cap, s), i = chan(cap, s.roles && s.roles.i), ctrl = chan(cap, s.roles && s.roles.ctrl);
    i = i ? f64(i) : null;
    var v = va.v;
    // auto-fix reversed probe: if the on-voltage is negative flip the sign (and warn)
    var evs = detectCoilEvents(i, v, ctrl, fs), warnings = [];
    if (v && evs.length) {
      var e0 = evs[0], vOn = med(slice(v, e0.on + Math.max(2, Math.round(0.03 * (e0.off - e0.on))), e0.on + Math.max(6, Math.round(0.2 * (e0.off - e0.on))))), vRest = med(slice(v, Math.max(0, e0.on - Math.round(fs * 1e-3)), Math.max(1, e0.on - 2)));
      if (i) { // rest level from samples with no current (more robust than just before the first edge)
        var imx = robustMax(i), stp = Math.max(1, Math.floor(i.length / 50000)), rest = [];
        for (var q = 0; q < i.length; q += stp) if (Math.abs(i[q]) < 0.02 * imx) rest.push(v[q]);
        if (rest.length > 50) vRest = med(rest); else if (e0.on <= 10) vRest = null;
      } else if (e0.on <= 10) vRest = null;
      warnings = refWarnings(vOn, vRest, s.supplyV || 12, !!i);
      if (warnings.some(function (w) { return /At rest the voltage/.test(w); })) va.conf = 'low';
      if (vOn < 0) { v = v.map(function (x) { return -x; }); evs = detectCoilEvents(i, v, ctrl, fs); }
    }
    var ctx = { i: i, v: v, fs: fs, Vsup: s.supplyV || 12, vsrc: va.source, noiseI: i ? Lc.madNoise(i, { diff: true }) : 0, noiseV: v ? Lc.madNoise(v, { diff: true }) : 0 };
    return { ctx: ctx, events: evs, va: va, warnings: warnings, fs: fs };
  }

  /* =================== MODE: Inductor / Relay / Injector =================== */
  function analyzeCoil(cap, s, kind) {
    var C = commonCoilSetup(cap, s), ctx = C.ctx, fs = C.fs, dt = 1 / fs, events = [], flags = [], extras = {};
    if (!C.events.length) return { error: 'No switching events found. Check the channel roles (current clamp and voltage) and that the capture includes the part switching on and off.' };
    var contact = chan(cap, s.roles && s.roles.contact), iLoad = chan(cap, s.roles && s.roles.iLoad);
    var cLvl = contact ? Lc.robustRange(contact, 1, 99) : null;
    C.events.forEach(function (ev, n) {
      var opts = {}, hump = null, ph = null;
      if (ctx.i && (kind === 'relay' || kind === 'injector')) {
        var ism = Lc.movingAverage(ctx.i, Math.max(1, Math.round(0.006 * (ev.off - ev.on))));
        // peak-and-hold: big early peak, then the current settles >30% lower for a good part of the on-time
        var pkI = argmax(ism, ev.on, ev.off), pk = ism[pkI];
        if (kind === 'injector' && pkI < ev.on + 0.7 * (ev.off - ev.on)) {
          var tail = slice(ism, Math.round(pkI + 0.3 * (ev.off - pkI)), ev.off), hm = med(tail);
          if (hm < 0.7 * pk && tail.length > 0.15 * (ev.off - ev.on)) {
            var maxs = 0, raw = slice(ctx.i, Math.round(pkI + 0.3 * (ev.off - pkI)), ev.off), sm2 = Lc.movingAverage(raw, 3), q;
            var midv = med(sm2), up = false; for (q = 1; q < sm2.length; q++) { if (!up && sm2[q] > midv + 2 * ctx.noiseI) { up = true; maxs++; } else if (up && sm2[q] < midv - 2 * ctx.noiseI) up = false; }
            ph = { peakIdx: pkI, peak: ctx.i[argmax(ctx.i, pkI - 3, pkI + 4)], hold: hm, chopF: maxs / (raw.length * dt) };
            opts.peakHold = ph;
          }
        }
        hump = findHump(ism, ev.on, ph ? ph.peakIdx : ev.off, fs, ctx.noiseI / Math.sqrt(Math.max(1, Math.round(0.006 * (ev.off - ev.on)))));
        if (hump) opts.hump = hump;
      }
      var r = coilCore(ctx, ev, opts);
      var rec = { i: n, label: '', t0: ev.on * dt, t1: ev.off * dt, view: [Math.max(0, ev.on - Math.round(0.15 * (ev.off - ev.on))), ev.end], meas: r.meas, flags: r.flags, ann: r.ann, shade: r.shade, fits: r.fits, edgeSrc: ev.edgeSrc };
      if (hump) {
        var depth = ctx.i ? hump.depth : 0;
        rec.ann.push({ t: hump.dip * dt, text: kind === 'injector' ? 'pintle open' : 'armature seated', kind: 'mark' });
        if (kind === 'injector') rec.meas.push(M('openTime', (hump.dip - ev.on) * dt, 's', hump.kind === 'dip' ? 'high' : 'medium'));
        else rec.meas.push(M(contact ? 'armSeat' : 'pullIn', (hump.dip - ev.on) * dt, 's', hump.kind === 'dip' ? 'high' : 'medium', { note: 'from the current dip' }));
        rec.meas.push(hump.kind === 'dip' ? M('humpDepth', depth, 'A', 'high') : M('humpDepth', null, 'A', 'low', { note: 'no reversal: seen as a dip in di/dt (marks mid-travel)' }));
        rec.humpT = hump.dip * dt;
      } else if (kind !== 'inductor' && ctx.i) {
        rec.meas.push(M(kind === 'injector' ? 'openTime' : 'pullIn', null, 's', 'low', { note: 'no hump found' }));
        rec.flags.push(F('warn', kind === 'injector' ? 'No pintle hump found in the current rise. The pintle may not be opening (stuck), or the hump is hidden by the driver (peak-and-hold) or noise.' : 'No armature hump found in the coil current. The armature may not be moving, or a contact channel is needed to time pull-in.'));
      }
      if (ph) { rec.meas.push(M('peakA', ph.peak, 'A'), M('holdA', ph.hold, 'A'), M('chopF', ph.chopF, 'Hz', 'medium')); rec.ann.push({ t: ph.peakIdx * dt, text: 'peak → hold', kind: 'mark' }); }
      // injector closing hump in the voltage tail
      if (kind === 'injector' && ctx.v && ctx.i) {
        var zs = Math.max(ev.ringEnd || ev.zeroIdx, ev.zeroIdx + Math.round(fs * 30e-6)), ze = Math.min(cap.n || ctx.v.length, ev.zeroIdx + Math.round(fs * 3e-3), (C.events[n + 1] ? C.events[n + 1].on : ctx.v.length) - 2);
        if (ze > zs + 20) {
          var vs = Lc.movingAverage(ctx.v, Math.max(1, Math.round(fs * 30e-6))), base = med(slice(vs, Math.round(ze - 0.2 * (ze - zs)), ze)), kx = zs, dev = 0;
          for (var q2 = zs; q2 < ze; q2++) if (Math.abs(vs[q2] - base) > dev) { dev = Math.abs(vs[q2] - base); kx = q2; }
          var nz = Lc.madNoise(slice(ctx.v, zs, ze), { diff: true }) / Math.sqrt(Math.max(1, Math.round(fs * 30e-6)));
          if (dev > Math.max(8 * nz, 0.15)) { rec.meas.push(M('closeTime', (kx - ev.off) * dt, 's', 'medium')); rec.ann.push({ t: kx * dt, text: 'pintle closed', kind: 'mark' }); }
          else rec.meas.push(M('closeTime', null, 's', 'low', { note: 'no closing hump found' }));
        }
      }
      // relay contacts
      if (kind === 'relay' && contact) {
        var mid = (cLvl[0] + cLvl[1]) / 2, fc = -1, lastB = -1, b = 0, q3, st = 1, lim = Math.min(contact.length, ev.on + Math.round(fs * 0.1));
        for (q3 = ev.on; q3 < Math.min(lim, ev.off); q3++) { var cl = contact[q3] < mid; if (fc < 0 && cl) { fc = q3; st = 0; continue; } if (fc >= 0) { if (st === 0 && !cl && q3 < fc + fs * 10e-3) { b++; st = 1; lastB = q3; } else if (st === 1 && cl) st = 0; } }
        if (fc >= 0) {
          rec.meas.push(M('contactClose', (fc - ev.on) * dt, 's'), M('bounces', b, 'count'), M('bounceTime', lastB > 0 ? (lastB - fc) * dt : 0, 's'));
          rec.ann.push({ t: fc * dt, text: 'contacts closed', kind: 'mark' });
          var settled = (lastB > 0 ? lastB : fc) + Math.round(fs * 1e-3), drop = med(slice(contact, settled, ev.off - 2));
          rec.meas.push(M('contactDrop', drop, 'V'));
          var il = iLoad ? med(slice(iLoad, settled, ev.off - 2)) : (s.loadA || null);
          if (il) { var rc = drop / il; rec.meas.push(M('contactR', rc, 'Ω', iLoad ? 'high' : 'medium', { note: iLoad ? 'load current from channel' : 'load current from Setup' })); if (rc > 0.05) rec.flags.push(F('warn', 'Contact resistance ' + fmt(rc, 'Ω') + ' is high (burnt or pitted contacts?).')); }
          if (b > 5) rec.flags.push(F('warn', b + ' contact bounces: worn contacts or a weak spring.'));
          var oq; for (oq = ev.off; oq < Math.min(contact.length, ev.off + Math.round(fs * 0.1)); oq++) if (contact[oq] > mid) break;
          if (oq < contact.length && oq < ev.off + fs * 0.1) { rec.meas.push(M('dropOut', (oq - ev.off) * dt, 's')); rec.ann.push({ t: oq * dt, text: 'contacts open', kind: 'mark' }); rec.view[1] = Math.max(rec.view[1], Math.min(contact.length, oq + Math.round(fs * 2e-3))); }
          // pull-in from the contact channel overrides
          rec.meas.push(M('pullIn', (fc - ev.on) * dt, 's', 'high', { note: 'from the contact channel (first closure)' }));
        } else rec.flags.push(F('bad', 'The contacts never closed during this event (contact voltage stayed high).'));
      }
      events.push(rec);
    });
    // injector labelling + comparison
    if (kind === 'injector') {
      var nInj = +s.injCount || 0;
      events.forEach(function (e, k) { e.label = nInj ? 'Inj ' + ((k % nInj) + 1) : 'Event ' + (k + 1); e.group = nInj ? (k % nInj) + 1 : null; });
      if (nInj > 1) {
        var per = {}; events.forEach(function (e) { var o = getM(e, 'openTime'); if (o != null) (per[e.group] = per[e.group] || []).push(o); });
        var meds = Object.keys(per).map(function (g) { return { g: +g, v: Lc.median(per[g]) }; }), all = Lc.median(meds.map(function (x) { return x.v; }));
        extras.injCompare = meds.map(function (x) { return { injector: x.g, openTime: x.v, diffPct: pct(x.v, all) }; });
        extras.injCompare.forEach(function (x) { if (Math.abs(x.diffPct) > 15) flags.push(F('warn', 'Injector ' + x.injector + ' opens ' + Math.abs(x.diffPct).toFixed(0) + '% ' + (x.diffPct > 0 ? 'slower' : 'faster') + ' than the others (' + fmt(x.openTime, 's') + ' vs ' + fmt(all, 's') + '). Sticky or worn pintle, or a weak spring.')); });
      }
    } else events.forEach(function (e, k) { e.label = 'Event ' + (k + 1); });
    // roll-up consistency flags
    var Ls = events.map(function (e) { return getM(e, 'Lfit') || getM(e, 'Lstraight'); }).filter(isFinite);
    if (Ls.length > 2) { var mL = Lc.median(Ls); events.forEach(function (e) { var l = getM(e, 'Lfit') || getM(e, 'Lstraight'); if (Math.abs(pct(l, mL)) > 15) e.flags.push(F('warn', 'Inductance ' + pct(l, mL).toFixed(0) + '% different from the other events.')); }); }
    var Lmed = Lc.median(Ls), Rmed = Lc.median(events.map(function (e) { return getM(e, 'Rfit'); }).filter(isFinite));
    if (isFinite(Lmed)) flags.push(F('ok', 'Coil: about ' + fmt(Lmed, 'H') + (isFinite(Rmed) ? ' and ' + fmt(Rmed, 'Ω') : '') + ' across ' + events.length + ' events.'));
    var ct = events.map(function (e) { var m = e.meas.filter(function (x) { return x.key === 'clampType'; })[0]; return m && m.value; })[0];
    if (ct) flags.push(F('info', 'Flyback clamp: ' + ct + '.'));
    return { events: events, flags: flags, warnings: C.warnings, voltage: { source: C.va.source, conf: C.va.conf }, extras: extras, edgeSrc: C.events[0].edgeSrc };
  }
  function getM(e, key) { for (var k = 0; k < e.meas.length; k++) if (e.meas[k].key === key) return e.meas[k].value; return null; }

  /* =================== MODE: DC motor =================== */
  function humpSeries(x, fs, fRip, a, b) {
    // hump peaks of the ripple, amplitude = peak − mean of neighbouring valleys
    var n = Math.max(1, Math.round(0.12 * fs / fRip)), xs = Lc.movingAverage(slice(x, a, b), n), minSp = Math.round(0.6 * fs / fRip), pk = [], i;
    var trend = Lc.movingAverage(xs, Math.round(fs / fRip)); for (i = 0; i < xs.length; i++) xs[i] -= trend[i];
    for (i = 1; i < xs.length - 1; i++) if (xs[i] >= xs[i - 1] && xs[i] > xs[i + 1]) { if (pk.length && i - pk[pk.length - 1] < minSp) { if (xs[i] > xs[pk[pk.length - 1]]) pk[pk.length - 1] = i; } else pk.push(i); }
    var out = [];
    for (i = 1; i < pk.length - 1; i++) { var v1 = Math.min.apply(null, slice(xs, pk[i - 1], pk[i] + 1)), v2 = Math.min.apply(null, slice(xs, pk[i], pk[i + 1] + 1)); out.push({ idx: a + pk[i], amp: xs[pk[i]] - (v1 + v2) / 2 }); }
    return out;
  }
  function estimatePeriod(amps, kmin, kmax) {
    var best = null; for (var k = kmin; k <= kmax; k++) { var fsx = Lc.foldScore(amps, k); if (!best || fsx.score > best.score + 1e-9) best = { k: k, score: fsx.score, means: fsx.means }; }
    if (!best) return null;
    // prefer the smallest k that explains nearly as much (avoid picking multiples)
    for (var k2 = kmin; k2 < best.k; k2++) { if (best.k % k2) continue; var f2 = Lc.foldScore(amps, k2); if (f2.score > 0.85 * best.score) { best = { k: k2, score: f2.score, means: f2.means }; break; } }
    return best;
  }
  function analyzeDCMotor(cap, s) {
    var fs = 1 / cap.dt, dt = cap.dt, va = voltageAcross(cap, s), i = chan(cap, s.roles && s.roles.i);
    if (!i) return { error: 'DC Motor needs a current channel (clamp).' };
    i = f64(i); var v = va.v, N = i.length, events = [], flags = [], warnings = [], extras = {};
    var ism = Lc.movingAverage(i, Math.round(fs * 2e-3)), thr = 0.1 * robustMax(ism), regs = Lc.activeRegions(ism, Math.max(thr, 0.2), Math.round(fs * 0.02), Math.round(fs * 0.02));
    if (!regs.length) return { error: 'No motor run found (current never rose above 10% of its maximum).' };
    regs.forEach(function (r, n) {
      var a = r[0], b = Math.min(N, r[1]), ism2 = Lc.movingAverage(i, Math.round(fs * 10e-3)), meas = [], fl = [], ann = [], shade = [], fits = [];
      // true start: walk back to where current leaves zero
      var nz = Lc.madNoise(slice(i, Math.max(0, a - Math.round(fs * 0.01)), a + 1)) || 0.01; while (a > 0 && i[a] > 3 * nz + 0.05) a--;
      var Vrun = v ? Math.abs(med(slice(v, a + Math.round(0.3 * (b - a)), b - Math.round(0.05 * (b - a))))) : (s.supplyV || 12);
      var pkI = argmax(i, a, Math.min(b, a + Math.round(Math.max(fs * 0.05, 0.1 * (b - a))))), Ipk = med(slice(i, pkI - 1, pkI + 2));
      var Vpk = v ? Math.abs(med(slice(v, pkI - 2, pkI + 3))) : Vrun;
      meas.push(M('inrush', Ipk, 'A')); ann.push({ t: pkI * dt, text: 'inrush ' + Ipk.toFixed(1) + ' A', kind: 'mark' });
      // L from first rise
      var s1 = a; while (s1 < pkI && i[s1] < Math.max(3 * nz, 0.02 * Ipk)) s1++; s1 = Math.max(a, s1 - 1);
      var e20 = s1; while (e20 < pkI && i[e20] < 0.2 * Ipk) e20++;
      var tt = [], yy = []; for (var q = s1; q <= Math.max(e20, s1 + 3); q++) { tt.push(q * dt); yy.push(i[q]); }
      var vRise = v ? Math.abs(med(slice(v, s1 + 1, Math.max(e20, s1 + 3) + 1))) : Vrun;
      var lf = D.linFit(tt, yy), Lm = lf.slope > 0 ? vRise / lf.slope : NaN;
      meas.push(M('Lmotor', Lm, 'H', e20 - s1 >= 6 ? 'medium' : 'low', { note: e20 - s1 < 6 ? 'only ' + (e20 - s1) + ' samples on the first rise: raise the sample rate' : '' }));
      // stall: tail where smoothed current is high and the ripple vanished
      var lateMed = med(slice(ism2, a + Math.round(0.3 * (b - a)), b)), stallS = -1;
      var steadyGuess = med(slice(ism2, pkI + Math.round(0.2 * (b - pkI)), pkI + Math.round(0.5 * (b - pkI))));
      for (var q2 = b - 1; q2 > pkI + Math.round(0.3 * (b - pkI)); q2--) { if (ism2[q2] < 1.6 * steadyGuess) { stallS = q2 + 1; break; } }
      var stall = stallS > 0 && b - stallS > fs * 0.03 ? [stallS + Math.round(fs * 0.01), b - Math.round(fs * 0.005)] : null;
      var runEnd = stall ? stallS - Math.round(fs * 0.01) : b - Math.round(fs * 0.005);
      // steady window: after the inrush has decayed to within 10% of the level of the run's second half
      var lvl = med(slice(ism2, pkI + Math.round(0.5 * (runEnd - pkI)), runEnd)), ss = pkI; while (ss < runEnd && ism2[ss] > 1.1 * lvl) ss++;
      ss = Math.min(runEnd - 10, ss + Math.round(fs * 0.01));
      shade.push({ t0: ss * dt, t1: runEnd * dt, text: 'steady', color: 'rgba(15,123,63,.08)' });
      var Iss = Lc.mean(i, ss, runEnd), Vss = v ? Math.abs(Lc.mean(v, ss, runEnd)) : Vrun;
      meas.push(M('Ifirst', Iss, 'A'), M('Reff', Vss / Iss, 'Ω'));
      var Rw, Rsrc;
      if (stall) {
        var Ist = Lc.mean(i, stall[0], stall[1]), Vst = v ? Math.abs(Lc.mean(v, stall[0], stall[1])) : Vrun; Rw = Vst / Ist; Rsrc = 'stall';
        meas.push(M('stallA', Ist, 'A')); shade.push({ t0: stall[0] * dt, t1: stall[1] * dt, text: 'stall', color: 'rgba(180,35,24,.10)' });
        fl.push(F('bad', 'Motor stalled at ' + fmt(stall[0] * dt, 's') + ': current rose to ' + Ist.toFixed(1) + ' A and the commutation ripple stopped. Check for binding, a jammed load or a seized motor.'));
      } else { Rw = Vpk / Ipk; Rsrc = 'inrush'; }
      meas.push(M('Rwind', Rw, 'Ω', Rsrc === 'stall' ? 'high' : 'medium', { note: 'from the ' + Rsrc + (Rsrc === 'inrush' ? ' peak (a little high if the motor had begun to turn)' : '') }));
      var bemf = Vss - Iss * Rw; meas.push(M('bemf', bemf, 'V', 'medium'));
      // commutation ripple
      var seg = +s.segments || 0, fRip = null, rpm = null, humps = [], segRes = null;
      var x = slice(i, ss, runEnd), tr = Lc.movingAverage(x, Math.round(fs * 0.02)); for (q = 0; q < x.length; q++) x[q] -= tr[q];
      if (x.length > fs * 0.05) {
        var sp = D.spectrum(x, fs, { window: 'hann', average: 'welch', nfft: Math.min(65536, Lc.nextPow2(Math.min(x.length, fs * 0.5)) ) });
        var pks = D.peaks(sp, { n: 5, fmin: 30, fmax: Math.min(8000, fs / 5), minProminenceDb: 6 });
        extras.spectrum = extras.spectrum || { f: Array.from(sp.f), db: Array.from(sp.db), peaks: pks, title: 'Current ripple spectrum (steady run)' };
        if (pks.length) {
          fRip = pks[0].f;
          humps = humpSeries(i, fs, fRip, ss, runEnd);
          if (humps.length > 8) { var ints = []; for (q = 1; q < humps.length; q++) ints.push(humps[q].idx - humps[q - 1].idx); fRip = fs / Lc.median(ints); }
          var amps = humps.map(function (h) { return h.amp; });
          var est = estimatePeriod(amps, 3, 24), segSrc = 'Setup';
          if (!seg) { if (est && est.score > 0.3) { seg = est.k; segSrc = 'estimated from the repeat pattern'; } }
          if (seg) {
            rpm = fRip * 60 / seg;
            var fold = Lc.foldScore(amps, seg), mA = Lc.mean(fold.means), rel = fold.means.map(function (m) { return m / mA; });
            // align so the weakest segment is labelled by its index in the hump sequence
            segRes = { segments: seg, rel: rel, score: fold.score, src: segSrc };
            meas.push(M('segments', seg, 'count', segSrc === 'Setup' ? 'high' : 'medium', { note: segSrc }));
            meas.push(M('rpm', rpm, 'rpm', segSrc === 'Setup' ? 'high' : 'medium'));
            var lo = Math.min.apply(null, rel), hi = Math.max.apply(null, rel), loK = rel.indexOf(lo), hiK = rel.indexOf(hi);
            meas.push(M('segBalance', lo * 100, '%', 'medium', { note: 'smallest ' + (lo * 100).toFixed(0) + '% (segment ' + (loK + 1) + '), largest ' + (hi * 100).toFixed(0) + '% of average' }));
            var cv = Lc.percentile(amps, 90) / Math.max(1e-9, Lc.percentile(amps, 10));
            if (fold.score > 0.35 && lo < 0.75) fl.push(F('warn', 'Segment ' + (loK + 1) + ' of ' + seg + ' makes a ' + ((1 - lo) * 100).toFixed(0) + '% smaller hump every revolution: a worn or open commutator segment, or an open armature winding.'));
            else if (fold.score > 0.35 && hi > 1.3) fl.push(F('warn', 'Segment ' + (hiK + 1) + ' makes a ' + ((hi - 1) * 100).toFixed(0) + '% taller hump every revolution: a shorted winding or a raised segment.'));
            else if (fold.score <= 0.35 && cv > 2.5) fl.push(F('warn', 'Hump sizes vary randomly (not once per revolution): points to worn or sticking brushes rather than the armature.'));
            else fl.push(F('ok', 'Commutator humps are even across the segments.'));
          } else { meas.push(M('segments', null, 'count', 'low', { note: 'unknown: hump pattern doesn’t repeat clearly; enter it in Setup for RPM' })); }
          meas.push(M('fRipple', fRip, 'Hz', pks[0].prominenceDb > 12 ? 'high' : 'medium'));
          extras.armature = { humps: humps.map(function (h, k) { return { t: h.idx * dt, amp: h.amp, seg: seg ? k % seg : null }; }), segments: seg || 8, fRip: fRip, rel: segRes ? segRes.rel : null };
          extras.segBalance = segRes;
        } else meas.push(M('fRipple', null, 'Hz', 'low', { note: 'no commutation ripple found' }));
      }
      // spikes / dropouts during the steady run
      var md = Lc.movingAverage(i, Math.round(fs * 5e-3)), nzr = Lc.madNoise(slice(i, ss, runEnd).map(function (z, k) { return z - md[ss + k]; })), spk = [];
      for (q = ss; q < runEnd; q++) { var dv = i[q] - md[q]; if (Math.abs(dv) > Math.max(6 * nzr, 0.25 * Iss)) { spk.push({ t: q * dt, d: dv }); q += Math.round(fs * 2e-3); } }
      meas.push(M('spikes', spk.length, 'count', 'medium', { note: spk.slice(0, 6).map(function (z) { return (z.d > 0 ? 'spike ' : 'dropout ') + fmt(z.t, 's'); }).join(', ') }));
      spk.slice(0, 20).forEach(function (z) { ann.push({ t: z.t, text: z.d > 0 ? 'spike' : 'dropout', kind: 'warn' }); });
      if (spk.length) fl.push(F('warn', spk.length + ' current ' + (spk.length === 1 ? 'spike/dropout' : 'spikes/dropouts') + ' while running (first at ' + fmt(spk[0].t, 's') + '): check brushes, connector and wiring.'));
      var P = 0, E = 0; for (q = a; q < b; q++) { var vv = v ? Math.abs(v[q]) : Vrun; P += vv * i[q]; } E = P * dt; P /= (b - a);
      meas.push(M('power', P, 'W', v ? 'high' : 'low'), M('energyRun', E, 'J', v ? 'high' : 'low'));
      if (n === 0) warnings = warnings.concat(refWarnings(v ? med(slice(v, ss, runEnd)) : null, v && a > fs * 0.005 ? med(slice(v, 0, a - 2)) : null, s.supplyV || 12, true));
      events.push({ i: n, label: 'Run ' + (n + 1), t0: a * dt, t1: b * dt, view: [Math.max(0, a - Math.round(fs * 0.01)), Math.min(N, b + Math.round(fs * 0.01))], meas: meas, flags: fl, ann: ann, shade: shade, fits: fits, steady: [ss * dt, runEnd * dt] });
    });
    flags.push(F('info', 'Motor type: ' + (s.motorType || 'other') + '. Compare against a known-good capture of the same motor for pass/fail (no generic ranges are built in).'));
    return { events: events, flags: flags, warnings: warnings, voltage: { source: va.source, conf: va.conf }, extras: extras };
  }

  /* =================== MODE: Three-phase motor =================== */
  function wrap360(d) { d = d % 360; return d < 0 ? d + 360 : d; }
  function cAdd(a, b) { return [a[0] + b[0], a[1] + b[1]]; }
  function cMul(a, b) { return [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]]; }
  function cAbs(a) { return Math.hypot(a[0], a[1]); }
  var A1 = [Math.cos(PI2 / 3), Math.sin(PI2 / 3)], A2 = [Math.cos(-PI2 / 3), Math.sin(-PI2 / 3)];
  function symComp(pa, pb, pc, acb) {
    var Ia = [pa.re, pa.im], Ib = [pb.re, pb.im], Ic = [pc.re, pc.im]; if (acb) { var t = Ib; Ib = Ic; Ic = t; }
    var I0 = cAdd(cAdd(Ia, Ib), Ic), I1 = cAdd(cAdd(Ia, cMul(A1, Ib)), cMul(A2, Ic)), I2 = cAdd(cAdd(Ia, cMul(A2, Ib)), cMul(A1, Ic));
    return { I0: cAbs(I0) / 3, I1: cAbs(I1) / 3, I2: cAbs(I2) / 3 };
  }
  function analyzeThreePhase(cap, s) {
    var fs = 1 / cap.dt, dt = cap.dt, r = s.roles || {}, ia = chan(cap, r.ia), ib = chan(cap, r.ib), ic = chan(cap, r.ic), warnings = [], flags = [], extras = {}, computedC = false;
    if (!ia || !ib) return { error: 'Three-Phase needs at least two phase-current channels (A and B). With two, C is computed as −(A + B).' };
    ia = f64(ia); ib = f64(ib);
    if (!ic) { ic = new Float64Array(ia.length); for (var q = 0; q < ia.length; q++) ic[q] = -(ia[q] + ib[q]); computedC = true; } else ic = f64(ic);
    var N = Math.min(ia.length, ib.length, ic.length);
    var sp = D.spectrum(ia, fs, { window: 'hann', average: 'welch', nfft: Math.min(65536, Lc.nextPow2(N) / 2) });
    extras.spectrum = { f: Array.from(sp.f), db: Array.from(sp.db), title: 'Phase A current spectrum (raw: fundamental + inverter carrier)' };
    var pF = D.peaks(sp, { n: 3, fmin: 2, fmax: 2000, minProminenceDb: 10 });
    if (!pF.length) return { error: 'No phase-current fundamental found (looked from 2 Hz to 2 kHz). Is the motor running in this capture?' };
    var fe0 = pF[0].f;
    var pC = D.peaks(sp, { n: 3, fmin: Math.max(1000, 8 * fe0), fmax: fs / 2.5, minProminenceDb: 10 }), fc = pC.length ? pC[0].f : null;
    extras.spectrum.peaks = pF.slice(0, 1).concat(pC.slice(0, 1));
    var win = fc ? Math.max(1, Math.round(fs / fc)) : Math.max(1, Math.round(fs / (50 * fe0)));
    var fa = Lc.movingAverage(ia, win), fb = Lc.movingAverage(ib, win), fcc = Lc.movingAverage(ic, win);
    var fe = Lc.refinePeakFreq(fa, fs, fe0, Math.max(0.02, 2 * sp.df / fe0));
    var nCyc = Math.floor(N * fe / fs); if (nCyc < 2) return { error: 'Need at least two electrical cycles in the capture.' };
    var nUse = Math.floor(nCyc * fs / fe);
    var P = [fa, fb, fcc].map(function (x) { return D.phasorAt(x, fs, fe, 0, nUse); });
    var dAB = wrap360((P[0].phi - P[1].phi) * 180 / Math.PI), acb = dAB > 180;
    var order = acb ? [0, 2, 1] : [0, 1, 2], names = ['A', 'B', 'C'];
    var lag = function (x, y) { return wrap360((P[x].phi - P[y].phi) * 180 / Math.PI); };
    var a1 = lag(order[0], order[1]), a2 = lag(order[1], order[2]), a3 = lag(order[2], order[0]);
    var rms = P.map(function (p) { return p.A / Math.SQRT2; }), avg = (rms[0] + rms[1] + rms[2]) / 3, maxDev = Math.max.apply(null, rms.map(function (x) { return Math.abs(x - avg); }));
    var sc = symComp(P[0], P[1], P[2], acb), unb = maxDev / avg * 100, nsr = sc.I2 / sc.I1 * 100, zsr = sc.I0 / sc.I1 * 100;
    var summary = [M('fe', fe, 'Hz'), M('seq', acb ? 'ACB' : 'ABC', '', 'high', { text: true }),
      M('angAB', a1, '°', 'high', { note: names[order[0]] + '→' + names[order[1]] }), M('angBC', a2, '°', 'high', { note: names[order[1]] + '→' + names[order[2]] }), M('angCA', a3, '°', 'high', { note: names[order[2]] + '→' + names[order[0]] }),
      M('rmsA', rms[0], 'A'), M('rmsB', rms[1], 'A'), M('rmsC', rms[2], 'A', computedC ? 'medium' : 'high', { note: computedC ? 'computed −(A+B)' : '' }),
      M('unbal', unb, '%'), M('nsr', nsr, '%'), M('zsr', zsr, '%', computedC ? 'low' : 'high', { note: computedC ? '0 by construction (C computed)' : '' })];
    if (+s.poles) summary.push(M('rpm3', 120 * fe / +s.poles, 'rpm')); else summary.push(M('rpm3', null, 'rpm', 'low', { note: 'enter the pole count in Setup' }));
    // carrier ripple / odd leg
    var rip = [ia, ib, ic].map(function (x, k) { var f = [fa, fb, fcc][k], ss = 0; for (var j = 0; j < nUse; j++) { var d = x[j] - f[j]; ss += d * d; } return Math.sqrt(ss / nUse); });
    if (fc) {
      summary.push(M('carrier', fc, 'Hz'), M('rippleA', rip[0], 'A'), M('rippleB', rip[1], 'A'), M('rippleC', rip[2], 'A', computedC ? 'low' : 'high'));
      var mr = Lc.median(rip); rip.forEach(function (x, k) { if (computedC && k === 2) return; if (x < 0.4 * mr) flags.push(F('bad', 'Phase ' + names[k] + ' has almost no switching ripple (' + fmt(x, 'A') + ' vs ' + fmt(mr, 'A') + '): that inverter leg may not be switching (open driver or IGBT/MOSFET).')); else if (x > 1.6 * mr) flags.push(F('warn', 'Phase ' + names[k] + ' switching ripple is ' + (x / mr).toFixed(1) + '× the others: odd switching on that leg or a winding/connection difference.')); });
    } else summary.push(M('carrier', null, 'Hz', 'low', { note: 'no carrier found (sample rate too low, or not inverter-driven)' }));
    // dead-time distortion (5th + 7th)
    var dtds = [fa, fb, fcc].map(function (x, k) { var h5 = D.phasorAt(x, fs, 5 * fe, 0, nUse).A, h7 = D.phasorAt(x, fs, 7 * fe, 0, nUse).A; return Math.hypot(h5, h7) / P[k].A * 100; });
    var dtd = Lc.mean(dtds); summary.push(M('dtd', dtd, '%', 'medium'));
    if (dtd > 8) flags.push(F('warn', 'Dead-time distortion ' + dtd.toFixed(1) + '% (5th + 7th harmonics): current flattens near zero crossings. Check the inverter (tunable threshold 8%).'));
    // flags
    var lowK = rms.indexOf(Math.min.apply(null, rms)), hiK = rms.indexOf(Math.max.apply(null, rms));
    if (unb > 5) { var k2 = Math.abs(rms[lowK] - avg) > Math.abs(rms[hiK] - avg) ? lowK : hiK; flags.push(F(unb > 10 ? 'bad' : 'warn', 'Current unbalance ' + unb.toFixed(1) + '%: phase ' + names[k2] + ' is ' + (rms[k2] < avg ? 'low' : 'high') + ' (' + fmt(rms[k2], 'A') + ' vs average ' + fmt(avg, 'A') + '). A winding fault, a high-resistance connection, or a failing inverter leg (tunable threshold 5%).')); }
    else flags.push(F('ok', 'Phase currents are balanced (' + unb.toFixed(1) + '% unbalance).'));
    [a1, a2, a3].forEach(function (a, k) { if (Math.abs(a - 120) > 10) flags.push(F('warn', 'Phase spacing ' + a.toFixed(0) + '° (should be 120°) between ' + names[order[k]] + ' and ' + names[order[(k + 1) % 3]] + '.')); });
    if (acb) flags.push(F('info', 'Phase sequence is ACB: reversed rotation, or two phase leads (or clamps) swapped.'));
    if (!computedC && zsr > 30) {
      var best = null; [0, 1, 2].forEach(function (k) { var Q = P.map(function (p, j) { return j === k ? { re: -p.re, im: -p.im } : p; }); var s2 = symComp(Q[0], Q[1], Q[2], acb); var z = s2.I0 / s2.I1; if (!best || z < best.z) best = { k: k, z: z }; });
      if (best && best.z < 0.15) warnings.push('The three currents don’t add up to zero. The phase ' + names[best.k] + ' clamp looks reversed (arrow pointing the other way). Flip it or invert that channel.');
      else warnings.push('The three currents don’t add up to zero (' + zsr.toFixed(0) + '% zero-sequence). Check clamp direction and scaling on all three channels.');
    }
    // voltage (secondary)
    var va = chan(cap, r.va), vb = chan(cap, r.vb), vc = chan(cap, r.vc);
    if (va && vb) {
      va = f64(va); vb = f64(vb); if (!vc) { vc = new Float64Array(va.length); for (q = 0; q < va.length; q++) vc[q] = -(va[q] + vb[q]); } else vc = f64(vc);
      var VP = [va, vb, vc].map(function (x) { return D.phasorAt(Lc.movingAverage(x, win), fs, fe, 0, nUse); });
      var coast = avg < 0.05;
      if (coast) {
        var vr = VP.map(function (p) { return p.A / Math.SQRT2; }), vm = Lc.mean(vr), vu = Math.max.apply(null, vr.map(function (x) { return Math.abs(x - vm); })) / vm * 100;
        summary.push(M('bemfBal', vu, '%', 'medium', { note: 'spacing ' + wrap360((VP[0].phi - VP[1].phi) * 180 / Math.PI).toFixed(0) + '° / ' + wrap360((VP[1].phi - VP[2].phi) * 180 / Math.PI).toFixed(0) + '°' }));
        if (vu > 5) flags.push(F('warn', 'Back-EMF not balanced while coasting (' + vu.toFixed(1) + '%): a winding or magnet problem.'));
      } else {
        var pfs = [];
        ['zA', 'zB', 'zC'].forEach(function (key, k) { var Z = VP[k].A / P[k].A, ang = wrap360((VP[k].phi - P[k].phi) * 180 / Math.PI + 180) - 180; pfs.push(Math.cos(ang * Math.PI / 180)); summary.push(M(key, Z, 'Ω', 'medium', { note: 'angle ' + ang.toFixed(0) + '°' })); });
        summary.push(M('pf', Lc.mean(pfs), '', 'medium'));
        var Zs = summary.filter(function (m) { return /^z[ABC]$/.test(m.key); }).map(function (m) { return m.value; }), mz = Lc.mean(Zs);
        Zs.forEach(function (z, k) { if (Math.abs(z - mz) / mz > 0.1) flags.push(F('warn', 'Phase ' + names[k] + ' impedance ' + fmt(z, 'Ω') + ' differs ' + (pct(z, mz)).toFixed(0) + '% from the average: possible winding short or connection problem.')); });
      }
    }
    if (s.motorType === 'ev') flags.unshift(F('warn', 'High voltage: use HV-rated probes and follow high-voltage procedures. This tool only analyzes captures.'));
    // events: blocks of 10 electrical cycles
    var events = [], blk = Math.max(1, Math.min(10, Math.floor(nCyc / 3))), spb = blk * fs / fe;
    for (var b0 = 0; b0 + spb <= N; b0 += spb) {
      var a0 = Math.round(b0), e0 = Math.round(b0 + spb), Pb = [fa, fb, fcc].map(function (x) { return D.phasorAt(x, fs, fe, a0, e0); }), rb = Pb.map(function (p) { return p.A / Math.SQRT2; }), av = Lc.mean(rb);
      var ub = Math.max.apply(null, rb.map(function (x) { return Math.abs(x - av); })) / av * 100, scb = symComp(Pb[0], Pb[1], Pb[2], acb);
      events.push({ i: events.length, label: 'Cycles ' + (events.length * blk + 1) + '–' + ((events.length + 1) * blk), t0: a0 * dt, t1: e0 * dt, view: [a0, e0], meas: [M('rmsA', rb[0], 'A'), M('rmsB', rb[1], 'A'), M('rmsC', rb[2], 'A'), M('unbal', ub, '%'), M('nsr', scb.I2 / scb.I1 * 100, '%')], flags: [], ann: [], shade: [], fits: [] });
    }
    extras.phasors = P.map(function (p, k) { return { name: names[k], A: p.A, phi: p.phi * 180 / Math.PI }; });
    extras.filtered = { a: fa, b: fb, c: fcc, win: win };
    extras.computedC = computedC;
    return { events: events, summary: summary, flags: flags, warnings: warnings, voltage: { source: va ? 'Phase voltage channels ' + r.va + '/' + r.vb + (r.vc ? '/' + r.vc : ' (C computed)') : 'No voltage channels: current-only analysis (impedance and back-EMF need the voltage option)', conf: va ? 'medium' : 'low' }, extras: extras };
  }

  /* =================== MODE: Capacitor =================== */
  function analyzeCapacitor(cap, s) {
    var fs = 1 / cap.dt, dt = cap.dt, va = voltageAcross(cap, s), i = chan(cap, s.roles && s.roles.i), v = va.v, events = [], flags = [], warnings = [], extras = {};
    if (!v) return { error: 'Capacitor needs the voltage across the capacitor.' };
    if (!i) return { error: 'Capacitor needs a current channel (clamp or shunt) for C = i ÷ (dv/dt).' };
    i = f64(i); var N = Math.min(v.length, i.length), ai = new Float64Array(N); for (var q = 0; q < N; q++) ai[q] = Math.abs(i[q]);
    var ism = Lc.movingAverage(ai, Math.max(1, Math.round(fs * 0.2e-3))), imax = robustMax(ism), regs = Lc.activeRegions(ism, 0.1 * imax, Math.round(fs * 1e-3), Math.round(fs * 2e-3));
    if (!regs.length) return { error: 'No charge or discharge found (current never rose above 10% of its maximum).' };
    var noiseV = Lc.madNoise(v, { diff: true }), noiseI = Lc.madNoise(i, { diff: true }), Cvals = [], esrs = [];
    // extend each region to where the current has really ended (an RC tail keeps charging long after 10%)
    var small = Math.max(5 * noiseI, 0.004 * imax);
    regs.forEach(function (r0, n) { var lo = n ? regs[n - 1][1] : 0, hi = n + 1 < regs.length ? regs[n + 1][0] : N; while (r0[1] < hi - 1 && ism[r0[1]] > small) r0[1]++; while (r0[0] > lo + 1 && ism[r0[0] - 1] > small) r0[0]--; });
    function stepAt(k0) { // locate exact step: largest |di| near k0; values extrapolated to the step instant
      var k = k0, m = 0; for (var j = Math.max(1, k0 - 20); j < Math.min(N - 1, k0 + 20); j++) { var d = Math.abs(i[j] - i[j - 1]); if (d > m) { m = d; k = j; } }
      function side(x, a, b, at) { var t = [], y = []; for (var j2 = a; j2 < b; j2++) { t.push(j2); y.push(x[j2]); } var lf = D.linFit(t, y); return lf.slope * at + lf.intercept; }
      var w = Math.max(4, Math.round(fs * 0.3e-3));
      return { k: k, di: side(i, k + 1, k + 1 + w, k - 0.5) - side(i, k - w - 1, k - 1, k - 0.5), dv: side(v, k + 1, k + 1 + w, k - 0.5) - side(v, k - w - 1, k - 1, k - 0.5) };
    }
    var esrGlobal = null;
    regs.forEach(function (r, n) {
      var st = stepAt(r[0]), a = st.k, en = stepAt(r[1]), b = en.k, meas = [], fl = [], ann = [], shade = [], fits = [];
      var sign = Lc.mean(i, a + 2, b - 2) > 0 ? 1 : -1, kind = sign > 0 ? 'Charge' : 'Discharge';
      var esr = Math.abs(st.di) > 10 * noiseI ? Math.abs(st.dv / st.di) : null, esr2 = Math.abs(en.di) > 10 * noiseI ? Math.abs(en.dv / en.di) : null;
      var e = [esr, esr2].filter(function (x) { return x != null; }), ESR = e.length ? Lc.mean(e) : 0;
      if (e.length) { esrs.push(ESR); meas.push(M('esr', ESR, 'Ω', Math.abs(st.dv) > 8 * noiseV ? 'high' : 'low')); ann.push({ t: a * dt, text: 'ESR step', kind: 'mark' }); }
      var vc = new Float64Array(b - a); for (q = a; q < b; q++) vc[q - a] = v[q] - i[q] * ESR;
      var m0 = 2, m1 = vc.length - 2, dQ = 0; for (q = a + m0; q < a + m1; q++) dQ += 0.5 * (i[q] + i[q + 1]) * dt;
      var dV = vc[m1] - vc[m0], Cq = dQ / dV; meas.push(M('Cq', Cq, 'F', Math.abs(dV) > 50 * noiseV ? 'high' : 'medium'));
      var sm = Math.max(3, Math.round(vc.length / 100)), dvd = Lc.deriv(vc, fs, sm), cs = [], ithr = 0.3 * Math.max.apply(null, slice(ai, a, b));
      for (q = sm; q < vc.length - sm; q++) if (Math.abs(i[a + q]) > ithr && Math.abs(dvd[q]) > 0) cs.push(i[a + q] / dvd[q]);
      var Cd = Lc.median(cs); meas.push(M('Cdvdt', Cd, 'F', 'medium'));
      var tt = [], yy = []; for (q = m0; q < m1; q++) { tt.push((a + q) * dt); yy.push(vc[q]); }
      var ef = D.expFit(tt, yy), tau = ef ? ef.tau : null;
      if (ef && !ef.atEdge) {
        meas.push(M('tauRC', tau, 's', ef.r2 > 0.99 ? 'high' : 'medium'));
        var ft = [], fy = []; for (q = 0; q < tt.length; q += Math.max(1, Math.floor(tt.length / 200))) { ft.push(tt[q]); fy.push(ef.a + ef.b * Math.exp(-(tt[q] - tt[0]) / tau) + i[a + m0 + q] * ESR); } fits.push({ t: ft, y: fy, ch: 'v', label: 'RC fit' });
        var R = +s.Rseries || null, Rsrc = 'Setup';
        if (!R) { var rs = []; for (q = m0; q < m1; q += Math.max(1, Math.floor((m1 - m0) / 400))) { var ii = i[a + q]; if (Math.abs(ii) > ithr) rs.push(sign > 0 ? ((s.supplyV || 12) - vc[q]) / ii : vc[q] / -ii); } R = Lc.median(rs); Rsrc = sign > 0 ? 'measured: (supply − v) ÷ i' : 'measured: v ÷ i'; }
        if (R > 0) { meas.push(M('Rser', R, 'Ω', Rsrc === 'Setup' ? 'high' : 'medium', { note: Rsrc })); meas.push(M('Crc', tau / R, 'F', 'medium')); }
      } else meas.push(M('tauRC', null, 's', 'low', { note: 'charge/discharge too short or too linear to fit' }));
      Cvals.push(Cq); meas.forEach(function (m) { if (m.key === 'esr') m.note = 'sample-timing uncertainty ±' + fmt(1 / (2 * fs * Math.abs(Cq)), 'Ω'); });
      events.push({ i: events.length, label: kind + ' ' + (events.filter(function (z) { return z.label.indexOf(kind) === 0; }).length + 1), t0: a * dt, t1: b * dt, view: [Math.max(0, a - Math.round(0.1 * (b - a))), Math.min(N, b + Math.round(0.1 * (b - a)))], meas: meas, flags: fl, ann: ann, shade: shade, fits: fits });
      // hold after this region (self-discharge)
      var nextA = n + 1 < regs.length ? regs[n + 1][0] : N, h0 = b + Math.round(fs * 2e-3), h1 = nextA - Math.round(fs * 2e-3);
      if (h1 - h0 > fs * 0.02) {
        var vm = Lc.mean(v, h0, h1);
        if (Math.abs(vm) > 0.1 * Lc.robustRange(v, 1, 99)[1]) {
          var t2 = [], y2 = []; for (q = h0; q < h1; q++) { t2.push(q * dt); y2.push(v[q]); }
          var lf = D.linFit(t2, y2), Cuse = Lc.median(Cvals), Il = Cuse * -lf.slope * Math.sign(vm), drop = lf.slope * (h1 - h0) * dt;
          var hm = [], conf2 = Math.abs(drop) > 10 * noiseV ? 'high' : 'low';
          hm.push(M('leakI', Il, 'A', conf2, { note: 'droop ' + fmt(lf.slope, 'V/s') }));
          if (Il > 0) hm.push(M('leakR', Math.abs(vm) / Il, 'Ω', conf2));
          var rpp = Lc.percentile(y2, 99.5) - Lc.percentile(y2, 0.5) - Math.abs(drop);
          hm.push(M('rippleV', Math.max(0, rpp), 'V', 'medium'));
          events.push({ i: events.length, label: 'Hold ' + (events.filter(function (z) { return /^Hold/.test(z.label); }).length + 1) + ' (self-discharge)', t0: h0 * dt, t1: h1 * dt, view: [h0, h1], meas: hm, flags: [], ann: [], shade: [{ t0: h0 * dt, t1: h1 * dt, text: 'self-discharge', color: 'rgba(161,92,0,.08)' }], fits: [{ t: [t2[0], t2[t2.length - 1]], y: [lf.intercept + lf.slope * t2[0], lf.intercept + lf.slope * t2[t2.length - 1]], ch: 'v', label: 'droop' }] });
        }
      }
    });
    var C = Lc.median(Cvals), Vmax = Lc.robustRange(v, 0.1, 99.9)[1];
    var summary = [M('Cq', C, 'F'), M('esr', esrs.length ? Lc.median(esrs) : null, 'Ω'), M('energyC', 0.5 * C * Vmax * Vmax, 'J', 'medium', { note: 'at ' + Vmax.toFixed(2) + ' V' })];
    var hp = function (x) { var m = Lc.movingAverage(x, Math.round(fs * 2e-3)), d = []; for (var j = 0; j < N; j += Math.max(1, Math.floor(N / 100000))) d.push(x[j] - m[j]); return Lc.percentile(d, 99.5) - Lc.percentile(d, 0.5); };
    summary.push(M('rippleV', hp(v), 'V', 'medium', { note: 'whole capture, AC part above ~500 Hz' }), M('rippleI', hp(i), 'A', 'medium', { note: 'whole capture, AC part above ~500 Hz' }));
    if (s.Cnominal) { var dC = pct(C, +s.Cnominal); flags.push(F(Math.abs(dC) > 20 ? 'warn' : 'ok', 'Measured C is ' + dC.toFixed(0) + '% from the ' + fmt(+s.Cnominal, 'F') + ' rating.')); }
    flags.push(F('info', 'C ≈ ' + fmt(C, 'F') + (esrs.length ? ', ESR ≈ ' + fmt(Lc.median(esrs), 'Ω') : '') + ' from ' + Cvals.length + ' charge/discharge segment(s).'));
    return { events: events, summary: summary, flags: flags, warnings: warnings, voltage: { source: va.source, conf: va.conf }, extras: extras };
  }

  /* =================== MODE: Resistor / voltage drop / battery =================== */
  function analyzeResistor(cap, s) {
    var use = s.use || 'component';
    if (use === 'circuit') return analyzeCircuitDrop(cap, s);
    if (use === 'battery') return analyzeBattery(cap, s);
    var fs = 1 / cap.dt, dt = cap.dt, va = voltageAcross(cap, s), i = chan(cap, s.roles && s.roles.i), v = va.v, flags = [], warnings = [], events = [], extras = {};
    if (!v || !i) return { error: 'Resistor needs the voltage across the part and a current channel.' };
    i = f64(i); var N = Math.min(v.length, i.length);
    var sm = Math.max(1, Math.round(fs * 2e-6)) | 1, di = Lc.deriv(i, fs, sm), dv = Lc.deriv(v, fs, sm), vs = Lc.movingAverage(v, sm), is = Lc.movingAverage(i, sm), ones = new Float64Array(N).fill(1);
    var basic = D.linFit(is, vs), R = basic.slope;
    var iRange = Lc.robustRange(i, 1, 99), changing = (iRange[1] - iRange[0]) > Math.max(0.05 * Math.max(Math.abs(iRange[1]), Math.abs(iRange[0])), 10 * Lc.madNoise(i, { diff: true }));
    if (!changing) { R = Lc.mean(vs) / Lc.mean(is); basic = { slope: R, r2: NaN }; }
    var summary = [changing ? M('Rreg', R, 'Ω', basic.r2 > 0.99 ? 'high' : 'medium', { note: 'r² ' + basic.r2.toFixed(4) }) : M('Rreg', R, 'Ω', 'high', { note: 'steady current: V ÷ I (regression needs a changing current)' })];
    var Lp = null, Cp = null, Rfin = R, mask = null;
    if (changing) {
      // leave out samples next to a voltage step (the step falls between samples, so di/dt there is ambiguous)
      var vN = Lc.madNoise(v, { diff: true }), keep = []; for (var q0 = 2; q0 < N - 2; q0++) { var ok = true; for (var q1 = q0 - 2; q1 <= q0 + 1; q1++) if (Math.abs(v[q1 + 1] - v[q1]) > 20 * vN + 0.05 * Math.abs(v[q1])) ok = false; if (ok) keep.push(q0); }
      var pick = function (x) { var o = new Float64Array(keep.length); for (var j = 0; j < keep.length; j++) o[j] = x[keep[j]]; return o; };
      mask = new Uint8Array(N); keep.forEach(function (j) { mask[j] = 1; });
      var isK = pick(is), diK = pick(di), vsK = pick(vs), dvK = pick(dv), onesK = new Float64Array(keep.length).fill(1);
      var fitL = D.lstsq([isK, diK, onesK], vsK), fitC = D.lstsq([vsK, dvK, onesK], isK);
      var vNoise = Lc.madNoise(v, { diff: true }) / Math.sqrt(sm), iNoise = Lc.madNoise(i, { diff: true }) / Math.sqrt(sm);
      var Lsig = fitL && fitL.beta[1] > 0 && Math.abs(fitL.t[1]) > 20 && fitL.beta[1] * Lc.rms(diK) > 3 * vNoise;
      var Csig = fitC && fitC.beta[1] > 0 && Math.abs(fitC.t[1]) > 20 && fitC.beta[1] * Lc.rms(dvK) > 3 * iNoise;
      if (Lsig && (!Csig || fitL.r2 >= fitC.r2)) {
        Lp = fitL.beta[1]; Rfin = fitL.beta[0];
        var relErr = fitL.se[1] / Lp, conf = relErr < 0.02 ? 'high' : relErr < 0.1 ? 'medium' : 'low';
        summary.push(M('Lpar', Lp, 'H', conf, { note: '±' + fmt(fitL.se[1] * 2, 'H') + ' (2σ); V leads I' }));
        flags.push(F('warn', 'About ' + fmt(Lp, 'H') + ' of inductance: voltage leads current. Check for a coiled harness or a hidden winding (confidence ' + conf + ').'));
      } else if (Csig) {
        Cp = fitC.beta[1]; Rfin = 1 / fitC.beta[0];
        var relC = fitC.se[1] / Cp, confC = relC < 0.02 ? 'high' : relC < 0.1 ? 'medium' : 'low';
        summary.push(M('Cpar', Cp, 'F', confC, { note: 'current leads voltage' }));
        flags.push(F('warn', 'About ' + fmt(Cp, 'F') + ' of capacitance: current leads voltage (confidence ' + confC + ').'));
      } else { summary.push(M('Lpar', null, 'H', 'medium', { note: 'none above noise' })); flags.push(F('ok', 'Behaves like a plain resistor: no inductance or capacitance above the noise.')); }
      if (Lp || Cp) summary[0] = M('Rreg', Rfin, 'Ω', 'high', { note: 'with the ' + (Lp ? 'L·di/dt' : 'C·dv/dt') + ' term in the fit' });
    } else { summary.push(M('Lpar', null, 'H', 'low', { note: 'needs a changing current' })); flags.push(F('info', 'The current hardly changes, so the hidden L/C check can’t run. It needs a changing current (switching or PWM).')); }
    // drift over windows
    var nW = 10, w = Math.floor(N / nW), Rw = [];
    for (var k = 0; k < nW; k++) {
      var a = k * w, b = a + w, y = [], xx = [];
      for (var q = a; q < b; q++) { if (mask && (Lp || Cp) && !mask[q]) continue; y.push(vs[q] - (Lp ? Lp * di[q] : 0)); xx.push(Cp ? is[q] - Cp * dv[q] : is[q]); }
      var lf = D.linFit(xx, y), Rk = changing ? lf.slope : Lc.mean(y) / Lc.mean(xx), P = 0; for (q = a; q < b; q++) P += i[q] * i[q] * Rk; P /= w;
      Rw.push(Rk); events.push({ i: k, label: 'Window ' + (k + 1), t0: a * dt, t1: b * dt, view: [a, Math.min(N, a + Math.max(Math.round(w / 4), Math.round(fs * 0.5e-3)))], meas: [M('Rreg', Rk, 'Ω'), M('Pres', P, 'W')], flags: [], ann: [], shade: [], fits: [] });
    }
    var drift = pct(Rw[nW - 1], Rw[0]), tW = Rw.map(function (_, k) { return (k + 0.5) * w * dt; }), lfd = D.linFit(tW, Rw);
    var driftTot = lfd.slope * (N * dt * (nW - 1) / nW) / lfd.intercept * 100;
    summary.push(M('drift', driftTot, '%', Math.abs(driftTot) > 3 * Lc.percentile(Rw.map(function (r, k) { return Math.abs(r - (lfd.intercept + lfd.slope * tW[k])); }), 50) / Rfin * 100 ? 'high' : 'low', { note: 'from first to last window (linear trend)' }));
    var Pm = 0; for (q = 0; q < N; q++) Pm += i[q] * i[q]; summary.push(M('Pres', Pm / N * Rfin, 'W'));
    if (Math.abs(driftTot) > 1) flags.push(F('info', 'Resistance ' + (driftTot > 0 ? 'rose' : 'fell') + ' ' + Math.abs(driftTot).toFixed(1) + '% during the capture' + (driftTot > 0 ? ' (heating raises R in copper about 0.39% per °C)' : '') + '.'));
    return { events: events, summary: summary, flags: flags, warnings: warnings, voltage: { source: va.source, conf: va.conf }, extras: extras };
  }
  function analyzeCircuitDrop(cap, s) {
    var fs = 1 / cap.dt, dt = cap.dt, va = voltageAcross(cap, s), i = chan(cap, s.roles && s.roles.i), v = va.v, flags = [], events = [], summary = [];
    if (!v) return { error: 'Voltage-drop test needs the voltage across the wire, connector or ground (probe both ends, or two channels subtracted).' };
    var N = v.length, ld = i ? Lc.activeRegions(Lc.movingAverage(f64(i), Math.round(fs * 1e-3)), 0.1 * robustMax(i), Math.round(fs * 0.01), 10) : [[0, N]];
    var a = ld.length ? ld[0][0] : 0, b = ld.length ? ld[ld.length - 1][1] : N;
    var vd = Lc.median(slice(v, a, b)), I = i ? Lc.median(slice(i, a, b)) : (+s.loadA || null);
    summary.push(M('vdrop', vd, 'V'));
    if (I) summary.push(M('Rcirc', vd / I, 'Ω', i ? 'high' : 'medium', { note: i ? 'current from channel' : 'current from Setup' }));
    var mm = Lc.movingAverage(v, Math.round(fs * 0.02)), nz = Lc.madNoise(slice(v, a, b).map(function (x, k) { return x - mm[a + k]; })), thr = Math.max(6 * nz, 0.25 * Math.abs(vd));
    for (var q = a; q < b; q++) {
      if (Math.abs(v[q] - vd) > thr) {
        var e = q; while (e < b && Math.abs(v[e] - vd) > thr / 2) e++;
        var pk = Math.abs(v[argmax(v.map ? v : v, q, e + 1)] - vd) > Math.abs(v[argmin(v, q, e + 1)] - vd) ? v[argmax(v, q, e + 1)] : v[argmin(v, q, e + 1)];
        events.push({ i: events.length, label: (pk > vd ? 'Spike ' : 'Dropout ') + (events.length + 1), t0: q * dt, t1: e * dt, view: [Math.max(0, q - Math.round(fs * 0.01)), Math.min(N, e + Math.round(fs * 0.01))], meas: [M('vdrop', pk, 'V', 'high', { note: 'peak during the event' }), M('onTime', (e - q) * dt, 's')], flags: [], ann: [{ t: q * dt, text: pk > vd ? 'spike' : 'dropout', kind: 'warn' }], shade: [], fits: [] });
        q = e + Math.round(fs * 1e-3);
      }
    }
    summary.push(M('events', events.length, 'count'));
    if (events.length) flags.push(F('warn', events.length + ' intermittent ' + (events.length === 1 ? 'event' : 'events') + ' in the voltage drop (first at ' + fmt(events[0].t0, 's') + ', worst ' + fmt(Math.max.apply(null, events.map(function (e) { return Math.abs(e.meas[0].value); })), 'V') + '): a loose pin, corroded connector or broken strand in the section you were wiggling.'));
    else flags.push(F('ok', 'No intermittent spikes or dropouts in the voltage drop.'));
    if (!events.length) events.push({ i: 0, label: 'Whole capture', t0: 0, t1: N * dt, view: [0, N], meas: summary.slice(), flags: [], ann: [], shade: [], fits: [] });
    return { events: events, summary: summary, flags: flags, warnings: [], voltage: { source: va.source, conf: va.conf }, extras: {} };
  }
  function analyzeBattery(cap, s) {
    var fs = 1 / cap.dt, dt = cap.dt, va = voltageAcross(cap, s), i = chan(cap, s.roles && s.roles.i), v = va.v, flags = [], events = [], summary = [], extras = {};
    if (!v) return { error: 'Battery/charging needs the battery voltage (at the posts).' };
    var N = v.length, vs = Lc.movingAverage(v, Math.round(fs * 1e-3)), restEnd = Math.min(N, Math.round(fs * 0.2)), vRest = Lc.median(slice(vs, 0, restEnd));
    summary.push(M('vRest', vRest, 'V'));
    var cs = -1; for (var q = restEnd; q < N; q++) if (vs[q] < vRest - 1) { cs = q; break; }
    var chargeStart = -1;
    if (cs > 0) {
      var c0 = cs; while (c0 > 0 && vs[c0] < vRest - 0.1) c0--;
      var minI = argmin(vs, cs, Math.min(N, cs + Math.round(fs * 0.5))), vmin = vs[minI];
      for (q = minI; q < N; q++) if (vs[q] >= 0.95 * vRest) break; var rec = q;
      var ce = rec; for (q = rec; q < N; q++) if (vs[q] > vRest + 0.3) { chargeStart = q; break; }
      var meas = [M('vRest', vRest, 'V'), M('vCrankMin', vmin, 'V'), M('recov', (rec - c0) * dt, 's', rec < N ? 'high' : 'low')];
      if (i) {
        i = f64(i); var ib = Lc.median(slice(i, 0, restEnd)), pkI = argmax(i, c0, Math.min(N, c0 + Math.round(fs * 0.05))), vAt = Lc.median(slice(v, pkI - 2, pkI + 3));
        var rI = (vRest - vAt) / (i[pkI] - ib); meas.push(M('rInt', rI, 'Ω', 'medium', { note: 'ΔV ' + (vRest - vAt).toFixed(2) + ' V ÷ ΔI ' + (i[pkI] - ib).toFixed(0) + ' A (includes post/cable contact)' }));
        summary.push(M('rInt', rI, 'Ω', 'medium'));
      } else meas.push(M('rInt', null, 'Ω', 'low', { note: 'needs a current clamp on the battery cable' }));
      summary.push(M('vCrankMin', vmin, 'V'), M('recov', (rec - c0) * dt, 's'));
      if (vmin < 9.6) flags.push(F('warn', 'Cranking voltage dipped to ' + vmin.toFixed(2) + ' V. Check battery state of charge and capacity, and the cables.'));
      events.push({ i: 0, label: 'Crank', t0: c0 * dt, t1: rec * dt, view: [Math.max(0, c0 - Math.round(fs * 0.1)), Math.min(N, rec + Math.round(fs * 0.1))], meas: meas, flags: [], ann: [{ t: c0 * dt, text: 'crank start', kind: 'edge' }, { t: minI * dt, text: 'dip ' + vmin.toFixed(2) + ' V', kind: 'mark' }], shade: [], fits: [] });
    } else flags.push(F('info', 'No cranking dip found (voltage never fell 1 V below resting).'));
    if (chargeStart < 0) { for (q = 0; q < N; q++) if (vs[q] > 13.2) { chargeStart = q; break; } }
    if (chargeStart >= 0 && N - chargeStart > fs * 0.1) {
      var fin = Lc.median(slice(vs, Math.round((chargeStart + N) / 2), N)), a = chargeStart; while (a < N - 1 && vs[a] < fin - 0.2) a++; a += Math.round(fs * 0.02); var b = N, seg = slice(v, a, b), vC = Lc.mean(seg), m20 = Lc.movingAverage(seg, Math.round(fs * 0.02)), ac = seg.map(function (x, k) { return x - m20[k]; });
      var rpp = Lc.percentile(ac, 99.5) - Lc.percentile(ac, 0.5), sl = Lc.movingAverage(seg, Math.round(fs * 0.05)), stab = Math.sqrt(Lc.mean(sl.map(function (x) { return (x - vC) * (x - vC); })));
      var cm = [M('vCharge', vC, 'V'), M('ripplePP', rpp, 'V'), M('chgStab', stab, 'V', 'medium')];
      var sp = D.spectrum(ac, fs, { window: 'hann', average: 'welch', nfft: Math.min(65536, Lc.nextPow2(ac.length) / 2) }), pk = D.peaks(sp, { n: 6, fmin: 50, fmax: Math.min(10000, fs / 5), minProminenceDb: 8 });
      extras.spectrum = { f: Array.from(sp.f), db: Array.from(sp.db), peaks: pk, title: 'Charging ripple spectrum' };
      if (pk.length) {
        var top = pk[0].db, fr = pk.filter(function (p) { return p.db > top - 12; }).reduce(function (m, p) { return Math.max(m, p.f); }, 0);
        cm.push(M('fRip', fr, 'Hz'));
        var hs = humpSeries(v, fs, fr, a, b), amps = hs.map(function (h) { return h.amp; }), est = estimatePeriod(amps, 2, 6);
        if (est && est.score > 0.35) { var mA = Lc.mean(est.means), lo = Math.min.apply(null, est.means) / mA; if (lo < 0.75) { cm.push(M('diode', 'suspect', '', 'medium', { text: true, note: 'every ' + est.k + ' humps one is ' + ((1 - lo) * 100).toFixed(0) + '% low' })); flags.push(F('warn', 'Alternator ripple has a repeating low hump (1 in ' + est.k + ', ' + ((1 - lo) * 100).toFixed(0) + '% smaller): suspect an open or weak rectifier diode or a stator phase.')); } else cm.push(M('diode', 'pattern even', '', 'medium', { text: true })); }
        else cm.push(M('diode', 'pattern even', '', 'medium', { text: true }));
      }
      summary = summary.concat(cm);
      events.push({ i: events.length, label: 'Charging', t0: a * dt, t1: b * dt, view: [a, Math.min(b, a + Math.round(fs * 0.03))], meas: cm, flags: [], ann: [], shade: [], fits: [] });
      if (vC < 13.2 || vC > 15.0) flags.push(F('warn', 'Charging voltage ' + vC.toFixed(2) + ' V is outside 13.2–15.0 V (check the regulator setpoint for this vehicle).'));
    }
    return { events: events, summary: summary, flags: flags, warnings: [], voltage: { source: va.source, conf: va.conf }, extras: extras };
  }

  /* =================== MODE: CAN / digital network (electrical) ===================
     Built from /workspace/electronics-research/CAN.md: section 6 measurements M1–M15 and the section 4 fault table.
     [S#] tags refer to that document's source table. */
  var CAN_STD = [1e6, 800e3, 500e3, 250e3, 125e3, 100e3, 83.333e3, 50e3, 33.333e3, 20e3, 10e3];
  var OHM_HINT = 'Absolute termination needs the ohmmeter: key off, wait for the bus to sleep, measure DLC pin 6 to pin 14. 60 Ω is normal, 45–65 Ω is acceptable, ~120 Ω means one terminator is missing, ~0 Ω means CAN-H and CAN-L are shorted. [S2][S20][S22][S25]';
  function crc15(bits) { var crc = 0; for (var k = 0; k < bits.length; k++) { var nxt = bits[k] ^ ((crc >> 14) & 1); crc = (crc << 1) & 0x7fff; if (nxt) crc ^= 0x4599; } return crc; }
  function canDeglitch(st, d, N) {
    var starts = [0], q; for (q = 1; q < N; q++) if (st[q] !== st[q - 1]) starts.push(q);
    var lens = starts.map(function (a, k) { return (k + 1 < starts.length ? starts[k + 1] : N) - a; });
    var srt = lens.slice(1, -1).sort(function (a, b) { return a - b; }), med = srt.length ? srt[srt.length >> 1] : 0, g = 0.3 * med, out = [];
    if (srt.length < 8 || g < 2) return { list: out, minLen: g };
    // each sliver takes the state of the next full-length run, so a ringing burst right after an edge joins the level the bus settles to
    // and the edge stays at the first threshold crossing
    var nextState = st[N - 1];
    for (var k = starts.length - 2; k >= 1; k--) {
      var a = starts[k], b = a + lens[k], was = st[a];
      if (lens[k] >= g) { nextState = was; continue; }
      var pk = was ? -Infinity : Infinity;
      for (q = a; q < b; q++) { pk = was ? Math.max(pk, d[q]) : Math.min(pk, d[q]); st[q] = nextState; }
      out.push({ i: a, len: lens[k], state: was, peak: pk });
    }
    return { list: out, minLen: g };
  }
  function analyzeCAN(cap, s) {
    var fs = 1 / cap.dt, dt = cap.dt, r = s.roles || {}, H = chan(cap, r.canH), Lw = chan(cap, r.canL), warnings = [], flags = [], extras = { ohmHint: OHM_HINT };
    if (!H) return { error: 'CAN needs at least the CAN-H channel (CAN-L recommended).' };
    H = f64(H); var oneCh = !Lw; if (oneCh) { Lw = new Float64Array(H.length).fill(2.5); warnings.push('Only CAN-H assigned: V_diff is computed as CAN-H − 2.5 V at reduced margin [CAN.md §3]. Assign CAN-L for full analysis.'); } else Lw = f64(Lw);
    var N = Math.min(H.length, Lw.length), d = new Float64Array(N), cm = new Float64Array(N), q;
    for (q = 0; q < N; q++) { d[q] = H[q] - Lw[q]; cm[q] = (H[q] + Lw[q]) / 2; }
    if (fs < 100e6) warnings.push('Sample rate ' + fmt(fs, 'S/s') + ' is below 100 MS/s: rise/fall times and ringing may be under-resolved (M15) [suggested].');
    // M-fault quick checks on raw levels
    var hR = Lc.robustRange(H, 1, 99), lR = Lc.robustRange(Lw, 1, 99), dR = Lc.robustRange(d, 0.5, 99.5);
    var st = new Int8Array(N), cur = d[0] > 0.7 ? 1 : 0; for (q = 0; q < N; q++) { if (!cur && d[q] >= 0.9) cur = 1; else if (cur && d[q] <= 0.5) cur = 0; st[q] = cur; }
    // 2.5.1 item 16: ringing can cross a receiver threshold for a few samples right after an edge (e.g. a +1 V rebound after
    // dominant→recessive). Those slivers are not bits: merge runs shorter than 30 % of the median run into the state around them
    // and keep a record of them for the ringing check. Clean captures have no such slivers, so nothing changes for them.
    var glitches = canDeglitch(st, d, N);
    var edges = []; for (q = 1; q < N; q++) if (st[q] !== st[q - 1]) edges.push({ i: q, dir: st[q] ? 1 : -1 });
    var faults = [];
    if (edges.length < 4) {
      if (hR[1] < 0.5) faults.push('CAN-H sits at about 0 V with no differential activity: CAN-H shorted to ground [S22][S23].');
      else if (!oneCh && lR[1] < 0.5) faults.push('CAN-L sits at about 0 V: CAN-L shorted to ground [S22][S23].');
      else if (hR[0] > 8 && !oneCh && lR[0] > 8) faults.push('Both lines near battery voltage' + (Lc.median(slice(Lw, 0, N)) > Lc.median(slice(H, 0, N)) ? ' with CAN-L above CAN-H: CAN-L shorted to B+' : ': short to B+') + ' [S25][S23].');
      else if (hR[0] > 8) faults.push('CAN-H near battery voltage: CAN-H shorted to B+ [S23][S25].');
      else if (Math.abs(dR[1]) < 0.3 && Math.abs(Lc.median(slice(cm, 0, N)) - 2.5) < 0.6) faults.push('V_diff ≈ 0 with both lines near 2.5 V and no edges: CAN-H shorted to CAN-L, or simply no traffic (bus asleep) [S23][S25].');
      return { error: 'No CAN traffic found (fewer than 4 edges at the 0.9 V / 0.5 V receiver thresholds).' + (faults.length ? ' ' + faults.join(' ') : ''), extras: extras };
    }
    // M9: bit rate from the shortest pulse widths
    var widths = []; for (q = 1; q < edges.length; q++) widths.push(edges[q].i - edges[q - 1].i);
    var w5 = Lc.percentile(widths.filter(function (w) { return w > 2; }), 5), num = 0, den = 0;
    widths.forEach(function (w) { var k = Math.round(w / w5); if (k >= 1 && k <= 5) { num += w; den += k; } });
    var Tb = num / den * dt;
    // rising (recessive→dominant) edges are actively driven and sit on the bit grid even when recessive edges are slow:
    // pick the largest bit time that makes every rising-edge interval a whole number of bits (half of it would fit too)
    var rIv = []; for (q = 1; q < edges.length; q++) if (edges[q].dir === 1) { for (var q9 = q - 1; q9 >= 0; q9--) if (edges[q9].dir === 1) { rIv.push((edges[q].i - edges[q9].i) * dt); break; } }
    rIv = rIv.filter(function (x) { return x < 13 * Tb * 2; });
    if (rIv.length > 6) {
      var cands = CAN_STD.map(function (x) { return 1 / x; }).concat([Tb]), bestT = null;
      cands.sort(function (x, y) { return y - x; }).forEach(function (T) { if (bestT) return; var used = rIv.filter(function (x) { return x / T <= 12.5; }); if (used.length < 0.8 * rIv.length || !used.length) return; var err = Lc.mean(used.map(function (x) { return Math.abs(x / T - Math.round(x / T)); })); if (err < 0.08 && used.every(function (x) { return Math.round(x / T) >= 2; })) bestT = T; });
      if (bestT) { var sx = 0, sk = 0; rIv.forEach(function (x) { var kk = Math.round(x / bestT); if (kk <= 12) { sx += x; sk += kk; } }); Tb = sx / sk; }
    }
    var rate = 1 / Tb, std = CAN_STD.reduce(function (b, x) { return Math.abs(x - rate) < Math.abs(b - rate) ? x : b; }, CAN_STD[0]), Tn = Math.abs(std - rate) / std < 0.05 ? 1 / std : Tb;
    var nb = Tn * fs, SP = (+s.samplePoint || 75) / 100;
    // frames: dominant edge after ≥ 7 recessive bits of idle
    var frames = [], idleMin = 7 * nb, k0;
    for (q = 0; q < edges.length; q++) {
      var e = edges[q]; if (e.dir !== 1) continue;
      var prevI = q ? edges[q - 1].i : 0; if (q && e.i - prevI < idleMin) continue; if (!q && e.i < idleMin * 0.3) continue;
      frames.push({ sof: e.i, eIdx: q });
    }
    var idleSamples = [];
    // recessive idle levels (M1): interior of idle gaps
    for (q = 1; q < edges.length; q++) if (edges[q].dir === 1 && edges[q].i - edges[q - 1].i > idleMin) { var a0 = edges[q - 1].i + Math.round(2 * nb), b0 = edges[q].i - Math.round(nb); for (k0 = a0; k0 < b0; k0 += Math.max(1, Math.floor(nb / 8))) idleSamples.push(k0); }
    var recDiff = Lc.median(idleSamples.map(function (k) { return d[k]; })), recCM = Lc.median(idleSamples.map(function (k) { return cm[k]; })), recH = Lc.median(idleSamples.map(function (k) { return H[k]; })), recL = Lc.median(idleSamples.map(function (k) { return Lw[k]; }));
    var cmNoise = Lc.madNoise(idleSamples.map(function (k) { return cm[k]; })), dNoise = Lc.madNoise(idleSamples.map(function (k) { return d[k]; }));
    // 2.5.1 item 16: bus-wide edge checks on every edge (not only decoded frames): ringing after dominant→recessive, overshoot on recessive→dominant, bus load
    var cx = (function () {
      var domMid = [], k, i, e;
      for (k = 0; k + 1 < edges.length; k++) if (edges[k].dir === 1 && edges[k + 1].i - edges[k].i >= 0.9 * nb) { var c0 = edges[k].i + Math.round(0.6 * nb); if (c0 < N) domMid.push(d[c0]); }
      var domLvl = Lc.median(domMid), ringMin = [], ringMax = [], settle = [], nFall = 0, nReb = 0, ovV = [], ovPk = [], nb1 = Math.max(2, Math.round(nb));
      for (k = 0; k < edges.length; k++) {
        e = edges[k]; i = e.i; var nxt = k + 1 < edges.length ? edges[k + 1].i : N;
        if (e.dir === -1) {
          var w1 = Math.min(N, i + nb1, nxt); if (w1 - i < 0.6 * nb) continue; nFall++;
          var mn = Infinity, mi = i; for (var x = i; x < w1; x++) if (d[x] < mn) { mn = d[x]; mi = x; }
          var mx = -Infinity; for (x = mi; x < w1; x++) if (d[x] > mx) mx = d[x];
          ringMin.push(mn); ringMax.push(mx); if (mx > 0.9) nReb++;
          var last = i; for (x = i; x < w1; x++) if (Math.abs(d[x] - recDiff) > 0.25) last = x; settle.push((last - i) * dt);
        } else {
          var w2 = Math.min(N, i + Math.round(0.5 * nb), nxt); if (w2 - i < 2) continue; var pk = -Infinity; for (x = i; x < w2; x++) if (d[x] > pk) pk = d[x];
          ovPk.push(pk); if (isFinite(domLvl)) ovV.push(pk - domLvl);
        }
      }
      var busy = 0, nFr = 0;
      frames.forEach(function (fr) { for (var j = fr.eIdx + 1; j < edges.length; j++) { var ed = edges[j]; if (ed.dir !== -1) continue; var runEnd = j + 1 < edges.length ? edges[j + 1].i : N; if (runEnd - ed.i >= 7 * nb) { busy += Math.min(runEnd, ed.i + 8 * nb) - fr.sof; nFr++; return; } } busy += N - fr.sof; });
      var domN = 0; for (i = 0; i < N; i++) domN += st[i];
      var sliv = glitches.list, afterFall = sliv.filter(function (g) { return g.state === 1; }).length;
      return { domLvl: domLvl, nFall: nFall, nReb: nReb, ringMin: Lc.median(ringMin), ringMax: Lc.median(ringMax), ringMaxWorst: ringMax.length ? Math.max.apply(null, ringMax) : null, settle: Lc.median(settle),
        ovV: Lc.median(ovV), ovV95: ovV.length ? Lc.percentile(ovV, 95) : null, ovPk: Lc.median(ovPk), busLoad: busy / N * 100, domPct: domN / N * 100, frames: frames.length, slivers: sliv.length, sliversDom: afterFall };
    })();
    extras.canEdges = cx;
    // decode each frame
    var events = [], eyeBits = [];
    frames.forEach(function (fr, fi) {
      var bits = [], raw = [], sync = fr.sof, since = 0, prev = 1, cnt = 0, last = -1, stuffErr = false, k, tS;
      var nextEdgeIdx = fr.eIdx, maxBits = 160;
      for (k = 0; k < maxBits; k++) {
        var tBit = sync + since * nb, sIdx = Math.round(tBit + SP * nb); if (sIdx >= N) break;
        // resync: recessive→dominant edge within ±0.5 bit of the expected bit start
        while (nextEdgeIdx < edges.length && edges[nextEdgeIdx].i < tBit - 0.5 * nb) nextEdgeIdx++;
        if (nextEdgeIdx < edges.length && edges[nextEdgeIdx].dir === 1 && Math.abs(edges[nextEdgeIdx].i - tBit) <= 0.5 * nb && k) { sync = edges[nextEdgeIdx].i; since = 0; tBit = sync; sIdx = Math.round(tBit + SP * nb); }
        var b = st[sIdx] ? 0 : 1; // CAN logic: dominant = 0
        raw.push({ t0: tBit, v: b });
        since++;
        if (fr.stuffDone) { prev = b; if (raw.length >= fr.stuffDone + 10) break; continue; }
        if (cnt === 5) { if (b === last) { stuffErr = true; } raw[raw.length - 1].stuff = true; cnt = 1; last = b; prev = b; continue; }
        if (b === last) cnt++; else { cnt = 1; last = b; }
        bits.push(b); raw[raw.length - 1].f = bits.length - 1; prev = b;
        // know the stuffed length once DLC is read
        if (bits.length >= 19) {
          var ide = bits[13], hdr = ide ? 39 : 19;
          if (bits.length >= hdr) { var dlcAt = ide ? 35 : 15, dlc = (bits[dlcAt] << 3) | (bits[dlcAt + 1] << 2) | (bits[dlcAt + 2] << 1) | bits[dlcAt + 3], rtr = ide ? bits[32] : bits[12], nd = rtr ? 0 : Math.min(8, dlc) * 8; if (bits.length === hdr + nd + 15) { fr.stuffDone = raw.length; fr.dlc = dlc; fr.ide = ide; fr.rtr = rtr; fr.nd = nd; fr.hdr = hdr; } }
        }
        if (stuffErr) break;
      }
      if (!fr.stuffDone) { events.push({ i: events.length, label: 'Frame ' + (fi + 1) + ' (undecoded)', t0: fr.sof * dt, t1: (fr.sof + 30 * nb) * dt, view: [Math.max(0, fr.sof - Math.round(2 * nb)), Math.min(N, fr.sof + Math.round(40 * nb))], meas: [], flags: [F('warn', stuffErr ? 'Stuff error (6 equal bits): error frame or corrupted bits.' : 'Could not decode this frame.')], ann: [], shade: [], fits: [], errorFrame: stuffErr }); return; }
      var id = 0; for (k = 1; k <= 11; k++) id = (id << 1) | bits[k]; if (fr.ide) { for (k = 14; k < 32; k++) id = (id << 1) | bits[k]; }
      var dataBytes = []; for (k = 0; k < fr.nd / 8; k++) { var by = 0; for (var j = 0; j < 8; j++) by = (by << 1) | bits[fr.hdr + k * 8 + j]; dataBytes.push(by); }
      var crcRx = 0; for (k = fr.hdr + fr.nd; k < fr.hdr + fr.nd + 15; k++) crcRx = (crcRx << 1) | bits[k];
      var crcOk = crc15(bits.slice(0, fr.hdr + fr.nd)) === crcRx;
      var sd = fr.stuffDone, ackBit = raw[sd + 1], crcDel = raw[sd], ackDel = raw[sd + 2];
      // amplitudes (M2/M3): 50–90% window of each dominant bit, after the arbitration field, ACK excluded
      var arbEnd = fr.ide ? 33 : 13, domD = [], domH = [], domL = [], domC = [];
      raw.slice(0, sd).forEach(function (rb) { if (rb.v === 0 && (rb.f == null || rb.f >= arbEnd)) { for (var x = Math.round(rb.t0 + 0.5 * nb); x < Math.round(rb.t0 + 0.9 * nb); x += Math.max(1, Math.floor(nb / 20))) { domD.push(d[x]); domH.push(H[x]); domL.push(Lw[x]); domC.push(cm[x]); } } });
      var mD = Lc.median(domD), mH = Lc.median(domH), mL = Lc.median(domL), mC = Lc.median(domC), ackA = null;
      if (ackBit) { var aa = []; for (var x2 = Math.round(ackBit.t0 + 0.5 * nb); x2 < Math.round(ackBit.t0 + 0.9 * nb); x2++) aa.push(d[x2]); ackA = Lc.median(aa); }
      // edges inside the sender's part of the frame (SOF … CRC)
      var fEnd = Math.round(raw[sd - 1].t0 + nb), rises = [], falls = [], overs = [], rings = [], settles = [], lo = recDiff, hi = mD;
      var sw = hi - lo, l10 = lo + 0.1 * sw, l90 = lo + 0.9 * sw;
      function cross(a, b, lvl, dir) { for (var x = a; x < b; x++) { if (dir > 0 ? (d[x] < lvl && d[x + 1] >= lvl) : (d[x] > lvl && d[x + 1] <= lvl)) return x + (lvl - d[x]) / (d[x + 1] - d[x]); } return null; }
      var firstEdge = null, lastRise = null, nBitsSpan = 0;
      for (k = fr.eIdx; k < edges.length && edges[k].i < fEnd; k++) {
        var ei = edges[k].i, wa = Math.max(0, ei - Math.round(0.4 * nb)), wb = Math.min(N - 2, ei + Math.round(0.6 * nb));
        if (edges[k].dir === 1) {
          var t1 = cross(wa, wb, l10, 1), t9 = cross(wa, wb, l90, 1); if (t1 != null && t9 != null && t9 > t1) rises.push((t9 - t1) * dt);
          var pk = Math.max.apply(null, slice(d, ei, ei + Math.round(0.4 * nb))); if (sw > 0) overs.push(Math.max(0, (pk - hi) / sw * 100));
          if (firstEdge == null) firstEdge = ei; lastRise = ei;
          var sIdx2 = ei; for (var x3 = Math.min(N - 1, ei + Math.round(SP * nb)); x3 > ei; x3--) if (d[x3] < 0.9) { sIdx2 = x3; break; } settles.push({ dir: 1, t: (Math.max(sIdx2, ei) - (t1 != null ? t1 : ei)) * dt });
        } else {
          var f9 = cross(wa, wb, l90, -1), f1 = cross(wa, wb, l10, -1); if (f9 != null && f1 != null && f1 > f9) falls.push((f1 - f9) * dt);
          var sIdx3 = ei; for (var x4 = Math.min(N - 1, ei + Math.round(SP * nb)); x4 > ei; x4--) if (d[x4] > 0.5) { sIdx3 = x4; break; } settles.push({ dir: -1, t: (Math.max(sIdx3, ei) - (f9 != null ? f9 : ei)) * dt });
          if (f1 != null && rings.length < 6) { var ra = Math.ceil(f1 + 0.5 * (f1 - f9)), rbb = Math.min(N, ra + Math.round(0.45 * nb)), tt = [], yy = []; for (var x5 = ra; x5 < rbb; x5++) { tt.push(x5 * dt); yy.push(d[x5]); } var rf = D.dampedSineFit(tt, yy, { noise: dNoise, fmin: 0.5e6, fmax: fs / 5 }); if (rf && rf.ok) rings.push(rf.f); }
        }
      }
      // bit-width error (M9): rise edges are on the sender's bit grid
      var bitErr = null;
      if (firstEdge != null && lastRise > firstEdge) { var nbits = Math.round((lastRise - firstEdge) / nb); if (nbits > 10) bitErr = ((lastRise - firstEdge) / nbits * dt - Tn) / Tn * 100; }
      var settleWorst = settles.length ? Math.max.apply(null, settles.map(function (z) { return z.t; })) : null, spMargin = settleWorst != null ? (SP * Tn - settleWorst) / Tn * 100 : null;
      var meas = [M('id', (fr.ide ? '0x' + id.toString(16).toUpperCase().padStart(8, '0') : '0x' + id.toString(16).toUpperCase().padStart(3, '0')), '', 'high', { text: true, label: 'ID' }), M('dlc', fr.dlc, 'count', 'high', { label: 'DLC' }),
        M('crcOk', crcOk ? 'good' : 'BAD', '', 'high', { text: true, label: 'CRC' }), M('domDiff', mD, 'V'), M('domH', mH, 'V'), M('domL', mL, 'V'), M('domCM', mC, 'V'),
        M('ackRatio', ackA != null && mD ? ackA / mD : null, ''), M('rise', Lc.median(rises), 's', rises.length > 2 ? 'high' : 'low'), M('fall', Lc.median(falls), 's', falls.length > 2 ? 'high' : 'low'),
        M('overshoot', overs.length ? Lc.median(overs) : null, '%', 'medium'), M('ringFreq', rings.length ? Lc.median(rings) : null, 'Hz', 'medium', rings.length ? null : { note: 'no ringing above noise' }),
        M('settle', settleWorst, 's'), M('spMargin', spMargin, '%'), M('bitErr', bitErr, '%', 'medium')];
      var fl = [];
      if (!crcOk) fl.push(F('bad', 'CRC mismatch: corrupted bits in this frame.'));
      if (mD < 1.2) fl.push(F('bad', 'Dominant V_diff ' + mD.toFixed(2) + ' V is below 1.2 V: marginal at receivers [S2].'));
      else if (mD < 1.5) fl.push(F('warn', 'Dominant V_diff ' + mD.toFixed(2) + ' V is below the 1.5 V driver minimum [S9].'));
      if (mH < 2.75 || mH > 4.5) fl.push(F('warn', 'Dominant CAN-H ' + mH.toFixed(2) + ' V is outside 2.75–4.5 V [S9].'));
      if (!oneCh && (mL < 0.5 || mL > 2.25)) fl.push(F('warn', 'Dominant CAN-L ' + mL.toFixed(2) + ' V is outside 0.5–2.25 V [S9].'));
      if (ackBit && ackBit.v === 1) fl.push(F('bad', 'ACK slot recessive: nobody acknowledged this frame (or the sender is alone on the bus) [S3].'));
      else if (ackA != null && ackA <= mD) fl.push(F('info', 'ACK not taller than the data bits: few receivers on the bus? [derived]'));
      if (spMargin != null && spMargin < 10) fl.push(F('warn', spMargin < 0 ? 'Signal has not settled at the sample point (' + (-spMargin).toFixed(0) + '% of a bit late) (M10) [S13].' : 'Signal settles only ' + spMargin.toFixed(0) + '% of a bit before the sample point (M10).'));
      if (bitErr != null && Math.abs(bitErr) > 0.5) fl.push(F('warn', 'Bit width ' + bitErr.toFixed(2) + '% off nominal: this node’s clock is off (budget ≈1%) [S26][derived].'));
      var ann = [{ t: fr.sof * dt, text: 'SOF', kind: 'edge' }]; if (ackBit) ann.push({ t: ackBit.t0 * dt, text: 'ACK', kind: 'mark' });
      var shade = [{ t0: fr.sof * dt, t1: raw[Math.min(raw.length - 1, arbEnd + 1)].t0 * dt, text: 'arbitration', color: 'rgba(120,120,120,.10)' }]; if (ackBit) shade.push({ t0: ackBit.t0 * dt, t1: (ackBit.t0 + nb) * dt, text: 'ACK', color: 'rgba(47,143,255,.12)' });
      events.push({ i: events.length, label: 'Frame ' + (fi + 1) + ' · ID ' + meas[0].value, t0: fr.sof * dt, t1: (ackDel ? ackDel.t0 + nb : fEnd) * dt, view: [Math.max(0, fr.sof - Math.round(3 * nb)), Math.min(N, Math.round((ackDel ? ackDel.t0 : fEnd) + 6 * nb))], meas: meas, flags: fl, ann: ann, shade: shade, fits: [], can: { id: id, ide: fr.ide, data: dataBytes, crcOk: crcOk, dom: mD, cm: mC, rise: Lc.median(rises), fall: Lc.median(falls) }, bits: raw.slice(0, sd + 3).map(function (rb) { return { t: rb.t0 * dt, v: rb.v, stuff: !!rb.stuff }; }) });
      raw.slice(0, sd).forEach(function (rb) { eyeBits.push({ t0: rb.t0, v: rb.v }); });
    });
    var good = events.filter(function (e) { return e.can; });
    // eye diagram (M14): receiver-synced bits, −0.25…1.25 UI
    var PB = 120, VB = 80, vmin = -0.6, vmax = Math.max(3.2, dR[1] + 0.4), hist = new Uint32Array(PB * VB), dMin = new Float64Array(PB).fill(Infinity), rMax = new Float64Array(PB).fill(-Infinity);
    eyeBits.forEach(function (bt) {
      for (var p = 0; p < PB; p++) { var ph = -0.25 + 1.5 * (p + 0.5) / PB, x = Math.round(bt.t0 + ph * nb); if (x < 0 || x >= N) continue; var y = d[x], vb = Math.floor((y - vmin) / (vmax - vmin) * VB); if (vb >= 0 && vb < VB) hist[vb * PB + p]++; if (ph >= 0 && ph < 1) { if (bt.v === 0) dMin[p] = Math.min(dMin[p], y); else rMax[p] = Math.max(rMax[p], y); } }
    });
    var spP = Math.floor((0.25 + SP) / 1.5 * PB), eyeH = dMin[spP] - rMax[spP], run = 0, best = 0;
    for (var p2 = 0; p2 < PB; p2++) { if (dMin[p2] > 0.9 && rMax[p2] < 0.5) { run++; best = Math.max(best, run); } else run = 0; }
    extras.eye = { hist: Array.from(hist), PB: PB, VB: VB, vmin: vmin, vmax: vmax, sp: SP, bits: eyeBits.length };
    // node table (M12) and weak-node rule
    var byId = {}; good.forEach(function (e) { (byId[e.can.id] = byId[e.can.id] || []).push(e); });
    var nodes = Object.keys(byId).map(function (k) { var es = byId[k]; return { id: +k, name: es[0].meas[0].value, frames: es.length, dom: Lc.median(es.map(function (e) { return e.can.dom; })), cm: Lc.median(es.map(function (e) { return e.can.cm; })), rise: Lc.median(es.map(function (e) { return e.can.rise; })) }; });
    nodes.forEach(function (n) {
      var peers = nodes.filter(function (o) { return o !== n; }).map(function (o) { return o.dom; }), pm = peers.length ? Lc.median(peers) : null; n.vsPeers = pm ? pct(n.dom, pm) : null;
      n.weak = n.dom < 1.5 || (pm != null && n.vsPeers < -15);
      if (n.weak) flags.push(F(n.dom < 1.2 ? 'bad' : 'warn', 'Weak node: ID ' + n.name + ' drives only ' + n.dom.toFixed(2) + ' V dominant' + (pm ? ' (' + Math.abs(n.vsPeers).toFixed(0) + '% below the other nodes’ ' + pm.toFixed(2) + ' V)' : '') + '. Check that ECU’s CAN transceiver, its power/ground and its CAN wiring/connector [S21][CAN.md §2.5].'));
    });
    extras.nodes = nodes;
    // summary
    var allRise = good.map(function (e) { return e.can.rise; }).filter(isFinite), allFall = good.map(function (e) { return e.can.fall; }).filter(isFinite);
    var mRise = Lc.median(allRise), mFall = Lc.median(allFall), strongNodes = nodes.filter(function (n) { return !n.weak; }), Vd = Lc.median((strongNodes.length ? strongNodes : nodes).map(function (n) { return n.dom; }));
    var Rest = Vd < 3.3 ? 23 * Vd / (3.4 - Vd) : Infinity, termTxt;
    var fr2 = mFall / mRise;
    if (fr2 > 6) termTxt = 'Recessive edges very slow (fall ' + fr2.toFixed(1) + '× rise): suspect BOTH terminators missing';
    else if (Rest < 45) termTxt = 'Amplitude suggests a low load (extra terminator or partial H–L leak?)';
    else if (Rest > 90 || fr2 > 3) termTxt = 'Amplitude/edges lean toward ~120 Ω: suspect one terminator missing';
    else termTxt = 'Consistent with a normal ~60 Ω bus';
    var cms = good.map(function (e) { return e.can.cm; }), cmSpread = cms.length ? Math.max.apply(null, cms) - Math.min.apply(null, cms) : 0;
    var rings = good.map(function (e) { var m = e.meas.filter(function (z) { return z.key === 'ringFreq'; })[0]; return m && m.value; }).filter(function (x) { return x; }), mRing = rings.length ? Lc.median(rings) : null;
    var spm = good.map(function (e) { var m = e.meas.filter(function (z) { return z.key === 'spMargin'; })[0]; return m && m.value; }).filter(isFinite);
    var summary = [M('bitrate', rate, 'bit/s', 'high', { note: Math.abs(std - rate) / std < 0.05 ? 'nearest standard ' + fmt(std, 'bit/s') : 'not a standard rate' }),
      M('recDiff', recDiff, 'V'), M('recCM', recCM, 'V'), M('domDiff', Vd, 'V', 'high', { note: 'median of node medians (weak nodes excluded)' }),
      M('domH', Lc.median(good.map(function (e) { return e.meas[4].value; })), 'V'), M('domL', Lc.median(good.map(function (e) { return e.meas[5].value; })), 'V'),
      M('sym', (recH + recL) / 5, '', 'medium', { note: 'recessive, V_CC = 5 V assumed' }),
      M('ackRatio', Lc.median(good.map(function (e) { return e.meas[7].value; }).filter(isFinite)), ''),
      M('rise', mRise, 's'), M('fall', mFall, 's'), M('fallRise', fr2, ''), M('overshoot', Lc.median(good.map(function (e) { return e.meas[10].value; }).filter(isFinite)), '%', 'medium'),
      M('ringFreq', mRing, 'Hz', 'medium'), M('stubEst', mRing ? 1 / (4 * mRing * 5e-9) : null, 'm', 'low', { note: 'estimate only' }),
      M('spMargin', spm.length ? Math.min.apply(null, spm) : null, '%', 'high', { note: 'worst frame, sample point ' + (SP * 100).toFixed(1) + '%' }),
      M('eyeH', eyeH, 'V'), M('eyeW', best / PB * 1.5 * 100, '%', 'medium', { note: '% of a bit' }),
      M('termEst', Rest, 'Ω', 'low', { note: 'INDICATOR ONLY — ' + termTxt + '. Confirm with the key-off ohmmeter check.' }),
      M('nodeCount', nodes.length, 'count'), M('crcOk', good.filter(function (e) { return e.can.crcOk; }).length + ' of ' + events.length, '', 'high', { text: true }),
      // 2.5.1 item 16
      M('recH', recH, 'V'), M('recL', recL, 'V'), M('noiseD', dNoise, 'V', 'medium', { note: 'idle V_diff noise (MAD)' }),
      M('ringMin', cx.ringMin, 'V', 'medium', { note: 'median lowest V_diff right after dominant→recessive' }), M('ringMax', cx.ringMax, 'V', 'medium', { note: 'median rebound peak after that dip' + (cx.ringMaxWorst != null ? '; worst ' + cx.ringMaxWorst.toFixed(2) + ' V' : '') }),
      M('ringReb', cx.nFall ? cx.nReb / cx.nFall * 100 : null, '%', 'high', { note: cx.nReb + ' of ' + cx.nFall + ' dominant→recessive edges rebound past 0.9 V' }), M('ringSettle', cx.settle, 's', 'medium', { note: 'median time to stay within ±0.25 V of recessive' }),
      M('riseOv', cx.ovV, 'V', 'medium', { note: 'median peak above the dominant level' + (cx.ovV95 != null ? '; 95th percentile ' + cx.ovV95.toFixed(2) + ' V' : '') }), M('risePk', cx.ovPk, 'V', 'medium', { note: 'median V_diff peak on recessive→dominant edges' }),
      M('domPct', cx.domPct, '%'), M('busLoad', cx.busLoad, '%', 'medium', { note: 'SOF to end of EOF of each frame ÷ capture length' }), M('frames', cx.frames, 'count')];
    // 2.5.1 item 16: level, ringing and overshoot checks on the whole capture
    var sH = summary.filter(function (m) { return m.key === 'domH'; })[0].value, sL = summary.filter(function (m) { return m.key === 'domL'; })[0].value;
    if (isFinite(sH) && (sH < 2.75 || sH > 4.5)) flags.push(F('warn', 'Dominant CAN-H ' + sH.toFixed(2) + ' V is outside 2.75–4.5 V [S9].'));
    if (!oneCh && isFinite(sL) && (sL < 0.5 || sL > 2.25)) flags.push(F('warn', 'Dominant CAN-L ' + sL.toFixed(2) + ' V is outside 0.5–2.25 V [S9].'));
    if (isFinite(Vd) && (Vd < 1.5 || Vd > 3.0)) flags.push(F(Vd < 1.2 ? 'bad' : 'warn', 'Dominant V_diff ' + Vd.toFixed(2) + ' V is outside 1.5–3.0 V [S9][S2].'));
    if (isFinite(recH) && (recH < 2.0 || recH > 3.0)) flags.push(F('warn', 'Recessive CAN-H ' + recH.toFixed(2) + ' V is outside 2.0–3.0 V [S5].'));
    if (!oneCh && isFinite(recL) && (recL < 2.0 || recL > 3.0)) flags.push(F('warn', 'Recessive CAN-L ' + recL.toFixed(2) + ' V is outside 2.0–3.0 V [S5].'));
    if (cx.nReb) flags.push(F(cx.nReb / cx.nFall > 0.1 ? 'warn' : 'info', 'Ringing: ' + cx.nReb + ' of ' + cx.nFall + ' dominant→recessive edges rebound past the 0.9 V dominant threshold (median dip ' + fmt(cx.ringMin, 'V') + ', rebound ' + fmt(cx.ringMax, 'V') + ', settles in ≈' + fmt(cx.settle, 's') + '). A receiver can read that rebound as a short dominant pulse; it was ignored for bit timing. Look for a long stub, a missing or misplaced terminator, or an extra node near the probe point [derived].'));
    if (cx.ovV != null && cx.ovV > 0.5) flags.push(F('info', 'Rising-edge overshoot: V_diff peaks about ' + fmt(cx.ovV, 'V') + ' above the dominant level (to ≈' + fmt(cx.ovPk, 'V') + ') on recessive→dominant edges [derived].'));
    if (cx.slivers) warnings.push(cx.slivers + ' threshold crossing(s) shorter than ' + fmt(glitches.minLen * dt, 's') + ' (ringing) were not counted as bits.');
    // section 4 fault table checks
    if (recDiff < -0.12 || recDiff > 0.012 + 0.05) flags.push(F('warn', 'Recessive V_diff ' + (recDiff * 1000).toFixed(0) + ' mV is outside −120…+12 mV (M1) [S5].'));
    if (recCM < 2.0 || recCM > 3.0) flags.push(F('warn', 'Recessive common mode ' + recCM.toFixed(2) + ' V is outside 2.0–3.0 V (M1) [S5].'));
    if (cmSpread > 1) flags.push(F('warn', 'Common mode differs ' + cmSpread.toFixed(2) + ' V between frames: a ground offset at one node (M4) [S4][S7].'));
    if (!oneCh) { var hs = Lc.median(good.map(function (e) { return e.meas[4].value; })) - recH, ls = recL - Lc.median(good.map(function (e) { return e.meas[5].value; })); if (hs > 0 && ls > 0 && Math.abs(hs - ls) / Math.max(hs, ls) > 0.3) flags.push(F('warn', 'CAN-H swings ' + hs.toFixed(2) + ' V but CAN-L ' + ls.toFixed(2) + ' V: asymmetric. Suspect an open ' + (hs < ls ? 'CAN-H' : 'CAN-L') + ' wire between here and the sender [S23][S25].')); }
    if (fr2 > 6) flags.push(F('bad', 'Dominant→recessive edges are ' + fr2.toFixed(1) + '× slower than the driven edges: suspect missing termination (both?) [S23][derived].'));
    else if (fr2 > 3) flags.push(F('warn', 'Fall time is ' + fr2.toFixed(1) + '× the rise time: suspect one terminator missing; compare with a known-good capture [derived].'));
    if (cmNoise > 3 * dNoise && cmNoise > 0.05) flags.push(F('info', 'Common-mode noise (' + fmt(cmNoise, 'V') + ') is much larger than differential noise: interference coupling equally onto both wires [S20].'));
    var errs = events.filter(function (e) { return e.errorFrame; }).length; if (errs) flags.push(F('warn', errs + ' error/stuff-error frame(s) seen (M13).'));
    if (eyeH < 0.4) flags.push(F('warn', 'Eye nearly closed at the sample point (' + eyeH.toFixed(2) + ' V).'));
    flags.push(F('info', 'Termination indicator: ' + termTxt + ' (Thevenin estimate ' + (isFinite(Rest) ? Rest.toFixed(0) + ' Ω' : '> 200 Ω') + ', LOW confidence). ' + OHM_HINT));
    if (!flags.some(function (f) { return f.level === 'warn' || f.level === 'bad'; })) flags.unshift(F('ok', 'Bus levels, edges and timing look normal.'));
    return { events: events, summary: summary, flags: flags, warnings: warnings, voltage: { source: oneCh ? 'CAN-H only (V_diff = CAN-H − 2.5 V)' : 'V_diff = ' + r.canH + ' − ' + r.canL + ', V_CM = (H + L)/2', conf: oneCh ? 'low' : 'high' }, extras: extras };
  }

  /* =================== dispatcher, roll-up, known-good, CSV =================== */
  var IMPL = { inductor: function (c, s) { return analyzeCoil(c, s, 'inductor'); }, relay: function (c, s) { return analyzeCoil(c, s, 'relay'); }, injector: function (c, s) { return analyzeCoil(c, s, 'injector'); },
    dcmotor: analyzeDCMotor, threephase: analyzeThreePhase, capacitor: analyzeCapacitor, resistor: analyzeResistor, can: analyzeCAN };
  function rollup(events) {
    var keys = [], vals = {}, units = {}, labels = {};
    events.forEach(function (e) { e.meas.forEach(function (m) { if (typeof m.value !== 'number' || !isFinite(m.value) || m.unit === 'count' && m.key === 'dlc') return; var k = m.key2 || m.key; if (!vals[k]) { vals[k] = []; keys.push(k); units[k] = m.unit; labels[k] = m.label; } vals[k].push(m.value); }); });
    return keys.map(function (k) { var a = vals[k], mean = Lc.mean(a), sd = Math.sqrt(Lc.mean(a.map(function (x) { return (x - mean) * (x - mean); }))); return { key: k, label: labels[k], unit: units[k], n: a.length, mean: mean, sd: sd, min: Math.min.apply(null, a), max: Math.max.apply(null, a), spreadPct: mean ? sd / Math.abs(mean) * 100 : 0 }; });
  }
  function analyze(cap, setup) {
    var s = setup || {}, mode = s.mode || 'inductor', t0 = Date.now(), res;
    if (!IMPL[mode]) return { mode: mode, error: 'Unknown mode ' + mode };
    try { res = IMPL[mode](cap, s); } catch (e) { res = { error: 'Analysis failed: ' + e.message, stack: e.stack }; }
    res.mode = mode; res.modeLabel = MODES.filter(function (m) { return m.id === mode; })[0].label; res.fs = 1 / cap.dt; res.fileName = cap.fileName; res.synthetic = !!(cap.meta && cap.meta.synthetic); res.ms = Date.now() - t0;
    res.dsp = D.usingShared() ? 'shared dsp.js ' + ((root.DSP && root.DSP.VERSION) || '') : 'local stubs (dsp.js not loaded)';
    if (res.error) return res;
    res.events = res.events || []; res.flags = res.flags || []; res.warnings = res.warnings || [];
    res.rollup = rollup(res.events);
    if (!res.summary) res.summary = res.rollup.map(function (r) { var ex = null; res.events.some(function (e) { return e.meas.some(function (m) { if ((m.key2 || m.key) === r.key) { ex = m; return true; } }); }); return M(ex.key, r.mean, r.unit, ex.conf, { note: r.n > 1 ? 'average of ' + r.n + ' events, spread ±' + r.spreadPct.toFixed(1) + '%' : (ex.note || '') }); });
    // text measurements from the first event (clamp type etc.)
    if (res.events.length && ['inductor', 'relay', 'injector'].indexOf(mode) >= 0) res.events[0].meas.forEach(function (m) { if (m.text) res.summary.push(m); });
    if (res.synthetic) res.flags.unshift(F('info', 'SYNTHETIC DEMO DATA — generated test signal, not a real vehicle capture.'));
    return res;
  }
  function kgSnapshot(res) { var o = { mode: res.mode, savedAt: new Date().toISOString(), fileName: res.fileName, synthetic: res.synthetic, values: {} }; (res.summary || []).forEach(function (m) { if (typeof m.value === 'number' && isFinite(m.value)) o.values[m.key2 || m.key] = { v: m.value, unit: m.unit, label: m.label }; }); return o; }
  function compareKG(res, kg) {
    if (!kg || kg.mode !== res.mode) return { rows: [], flags: kg ? [F('info', 'Known-good was saved for a different mode (' + kg.mode + ').')] : [] };
    var rows = [], flags = [];
    (res.summary || []).forEach(function (m) { var k = m.key2 || m.key, g = kg.values[k]; if (!g || typeof m.value !== 'number' || !isFinite(m.value) || !g.v) return; var dp = pct(m.value, g.v); rows.push({ key: k, label: m.label, unit: m.unit, now: m.value, kg: g.v, diffPct: dp }); });
    var by = {}; rows.forEach(function (r) { by[r.key] = r; });
    if (res.mode === 'dcmotor' && by.Ifirst) {
      var sp = by.rpm || by.bemf, ic = by.Ifirst.diffPct, sc = sp ? sp.diffPct : null;
      if (ic > 15 && sc != null && sc < -8) flags.push(F('warn', 'Running current ' + ic.toFixed(0) + '% above known good and speed ' + Math.abs(sc).toFixed(0) + '% low: the motor is working hard. Check for a restriction or binding (clogged filter, tight bearing, kinked line).'));
      else if (ic < -15 && sc != null && sc > 5) flags.push(F('warn', 'Running current ' + Math.abs(ic).toFixed(0) + '% below known good and speed high: the motor is unloaded. Check for a broken coupling, missing load or open bypass.'));
      else if (ic > 15) flags.push(F('warn', 'Running current ' + ic.toFixed(0) + '% above known good.'));
      else if (ic < -15 && (sc == null || sc < -8)) flags.push(F('warn', 'Running current ' + Math.abs(ic).toFixed(0) + '% below known good with low speed: weak supply or high resistance in the circuit. Check voltage drop on feed and ground.'));
    }
    if (res.mode === 'can' && by.domDiff && by.fall) { if (by.domDiff.diffPct > 8 && by.fall.diffPct > 40) flags.push(F('warn', 'Dominant amplitude +' + by.domDiff.diffPct.toFixed(0) + '% and fall time +' + by.fall.diffPct.toFixed(0) + '% vs known good: suspect a lost terminator. Confirm with the ohmmeter.')); else if (by.domDiff.diffPct < -8) flags.push(F('warn', 'Dominant amplitude ' + by.domDiff.diffPct.toFixed(0) + '% vs known good on all nodes: suspect an extra load or partial H–L short.')); }
    rows.forEach(function (r) { if (Math.abs(r.diffPct) > 15 && !flags.some(function (f) { return f.text.indexOf(r.label) >= 0; })) r.flag = true; });
    return { rows: rows, flags: flags };
  }
  function csvCell(x) { if (x == null) return ''; var s = typeof x === 'number' ? (isFinite(x) ? String(+x.toPrecision(7)) : '') : String(x); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function toCSV(res) {
    var lines = ['# DTA Electronics Analysis export', '# mode,' + csvCell(res.modeLabel), '# file,' + csvCell(res.fileName) + (res.synthetic ? ',SYNTHETIC DEMO DATA' : ''), '# voltage source,' + csvCell(res.voltage && res.voltage.source), '# units are SI base units (s, A, V, H, F, Ohm, Hz)'];
    var keys = [], lab = {}, un = {}; (res.events || []).forEach(function (e) { e.meas.forEach(function (m) { var k = m.key2 || m.key; if (keys.indexOf(k) < 0) { keys.push(k); lab[k] = m.label; un[k] = m.unit; } }); });
    lines.push(['event', 't_start_s', 't_end_s'].concat(keys.map(function (k) { return lab[k] + (un[k] && un[k] !== 'count' ? ' (' + un[k] + ')' : ''); })).map(csvCell).join(','));
    (res.events || []).forEach(function (e) { var row = [e.label, e.t0, e.t1]; keys.forEach(function (k) { var m = e.meas.filter(function (z) { return (z.key2 || z.key) === k; })[0]; row.push(m ? m.value : ''); }); lines.push(row.map(csvCell).join(',')); });
    lines.push('', 'summary,value,unit,confidence,note'); (res.summary || []).forEach(function (m) { lines.push([m.label, m.value, m.unit, m.conf, m.note || ''].map(csvCell).join(',')); });
    lines.push('', 'roll-up,n,mean,sd,min,max,spread %'); (res.rollup || []).forEach(function (r) { lines.push([r.label + (r.unit ? ' (' + r.unit + ')' : ''), r.n, r.mean, r.sd, r.min, r.max, r.spreadPct].map(csvCell).join(',')); });
    lines.push('', 'flags'); (res.warnings || []).forEach(function (w) { lines.push(csvCell('WARNING: ' + w)); }); (res.flags || []).forEach(function (f) { lines.push(csvCell(f.level.toUpperCase() + ': ' + f.text)); });
    return lines.join('\n');
  }
  function setupKey(vehicle, component, mode) { return 'dta.elec.setup.' + (vehicle || 'default').trim().toLowerCase() + '|' + (component || 'default').trim().toLowerCase() + '|' + mode; }
  function kgKey(vehicle, component, mode) { return 'dta.elec.kg.' + (vehicle || 'default').trim().toLowerCase() + '|' + (component || 'default').trim().toLowerCase() + '|' + mode; }
  // guess channel roles from channel names/units (used when a capture is first loaded)
  function guessRoles(cap, mode) {
    var keys = cap.channels.map(function (c) { return c.key; }), r = {}, isI = function (c) { return /^\s*\(?\s*(m|k|µ|u)?A\s*\)?\s*$/.test(c.unitRaw || c.unit || '') || /amp|current|clamp/i.test(c.name || ''); };
    var cur = cap.channels.filter(isI).map(function (c) { return c.key; }), vol = keys.filter(function (k) { return cur.indexOf(k) < 0; });
    if (mode === 'threephase') { r.ia = cur[0] || keys[0]; r.ib = cur[1] || keys[1]; r.ic = cur[2] || keys[2] || ''; }
    else if (mode === 'can') { r.canH = keys[0]; r.canL = keys[1] || ''; }
    else { r.vFeed = vol[0] || ''; r.i = cur[0] || ''; }
    return r;
  }

  var ELEC = { MODES: MODES, ROLES: ROLES, ROLE_LABEL: ROLE_LABEL, HELP: HELP, OHM_HINT: OHM_HINT, analyze: analyze, rollup: rollup, toCSV: toCSV, kgSnapshot: kgSnapshot, compareKG: compareKG, setupKey: setupKey, kgKey: kgKey, guessRoles: guessRoles, fmt: fmt, voltageAcross: voltageAcross, crc15: crc15, _internal: { detectCoilEvents: detectCoilEvents, findHump: findHump, humpSeries: humpSeries, estimatePeriod: estimatePeriod, symComp: symComp } };
  root.ELEC = ELEC;
  if (typeof module !== 'undefined') module.exports = ELEC;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
