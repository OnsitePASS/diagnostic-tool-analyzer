/* OnsitePASS Scope Analyzer — shared VIN module (every page). PORTED UNCHANGED (logic and formatting rules) from the shop BSM tool:
 *   onsitepass-tools-deploy/bsm/index.html "BSVin" — keep the two in step. Only additions: display(), toApp(), and the exports at the bottom.
 * Decode is the ONLY network call in this app and runs only when the user presses Decode.
 * VIN helpers. Decoding matches OnsitePASS-SMS:
 *   src/lib/vehicle.js  -> vinDecodeUrl(), vehicleFromVpic(), cleanVehicleMake()
 *   src/components/JobInvoiceEditor.jsx -> fetch(vinDecodeUrl(vin)) then data.Results[0]
 * i.e. NHTSA vPIC DecodeVinValuesExtended, first result, Make cleaned the SMS way.
 * Offline fallback: model year from the 10th character and maker from a small WMI table.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VIN = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;            // same pattern the SMS uses
  var TRANSLIT = { A:1,B:2,C:3,D:4,E:5,F:6,G:7,H:8,J:1,K:2,L:3,M:4,N:5,P:7,R:9,S:2,T:3,U:4,V:5,W:6,X:7,Y:8,Z:9 };
  var WEIGHTS = [8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2];
  var YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789';   // 1980..2009, repeats 2010..2039

  function clean(vin) { return String(vin || '').trim().toUpperCase().replace(/\s+/g, ''); }
  function checkDigit(vin) {
    var sum = 0;
    for (var i = 0; i < 17; i++) {
      var c = vin[i], v = /\d/.test(c) ? Number(c) : TRANSLIT[c];
      if (v === undefined) return null;
      sum += v * WEIGHTS[i];
    }
    var r = sum % 11; return r === 10 ? 'X' : String(r);
  }
  /* -> {vin, ok, errors[], warnings[], checkDigitOk} */
  function validate(input) {
    var vin = clean(input), errors = [], warnings = [];
    if (!vin) errors.push('Enter a VIN.');
    else {
      if (vin.length !== 17) errors.push('A VIN has 17 characters (this one has ' + vin.length + ').');
      if (/[IOQ]/.test(vin)) errors.push('VINs never use the letters I, O or Q. Check for 1 or 0.');
      if (/[^A-Z0-9]/.test(vin)) errors.push('Only letters and numbers are allowed.');
    }
    var cdOk = null;
    if (!errors.length && VIN_RE.test(vin)) {
      var cd = checkDigit(vin); cdOk = cd === vin[8];
      if (!cdOk) warnings.push('Check digit (9th character) doesn\u2019t match: expected ' + cd + ', found ' + vin[8] + '. Re-check the VIN. (Some non-North-American VINs don\u2019t use a check digit.)');
    }
    return { vin: vin, ok: errors.length === 0, errors: errors, warnings: warnings, checkDigitOk: cdOk };
  }
  /* Model year from the 10th character. Position 7 numeric -> 1980-2009 cycle, letter -> 2010-2039 (NA cars/light trucks). */
  function modelYear(vin) {
    vin = clean(vin); if (vin.length < 10) return null;
    var i = YEAR_CODES.indexOf(vin[9]); if (i < 0) return null;
    var y = 1980 + i;
    if (/[A-Z]/.test(vin[6])) y += 30;
    return y;
  }
  var WMI = {
    '1G1':'Chevrolet','1GC':'Chevrolet','1GN':'Chevrolet','2G1':'Chevrolet','3G1':'Chevrolet','3GN':'Chevrolet','3GC':'Chevrolet','KL7':'Chevrolet','KL8':'Chevrolet',
    '1GT':'GMC','1GK':'GMC','2GT':'GMC','3GT':'GMC','1G6':'Cadillac','1GY':'Cadillac','1G4':'Buick','KL4':'Buick','5GA':'Buick',
    '1FA':'Ford','1FB':'Ford','1FC':'Ford','1FD':'Ford','1FM':'Ford','1FT':'Ford','1FV':'Ford','2FA':'Ford','2FM':'Ford','2FT':'Ford','3FA':'Ford','3FM':'Ford','3FT':'Ford','MAJ':'Ford','NM0':'Ford','WF0':'Ford',
    '1LN':'Lincoln','2LM':'Lincoln','5LM':'Lincoln',
    '1C3':'Chrysler','2C3':'Chrysler','1C4':'Chrysler/Jeep/Dodge','2C4':'Chrysler','1C6':'Ram','3C6':'Ram','3C7':'Ram','1J4':'Jeep','1J8':'Jeep','ZAC':'Jeep','1B3':'Dodge','2B3':'Dodge','3D7':'Ram','2D3':'Dodge','1D7':'Dodge',
    '1HG':'Honda','2HG':'Honda','2HK':'Honda','5FN':'Honda','5J6':'Honda','7FA':'Honda','JHM':'Honda','JHL':'Honda','SHH':'Honda','SHS':'Honda','19X':'Honda','19U':'Acura','JH4':'Acura','5J8':'Acura',
    '1N4':'Nissan','1N6':'Nissan','3N1':'Nissan','3N6':'Nissan','5N1':'Nissan','JN1':'Nissan','JN8':'Nissan','5N3':'Infiniti','JNK':'Infiniti','JNR':'Infiniti',
    '4T1':'Toyota','4T3':'Toyota','4T4':'Toyota','5TD':'Toyota','5TF':'Toyota','5TB':'Toyota','5YF':'Toyota','2T1':'Toyota','2T2':'Lexus','2T3':'Toyota','3TM':'Toyota','3TY':'Toyota','7MU':'Toyota','JTD':'Toyota','JTE':'Toyota','JTK':'Toyota','JTM':'Toyota','JTN':'Toyota','JTL':'Toyota','JTH':'Lexus','JTJ':'Lexus','58A':'Lexus','58B':'Lexus',
    'KM8':'Hyundai','KMH':'Hyundai','5NP':'Hyundai','5NM':'Hyundai','7YA':'Hyundai','KMU':'Genesis','KNA':'Kia','KND':'Kia','KNM':'Kia','5XX':'Kia','5XY':'Kia',
    'JF1':'Subaru','JF2':'Subaru','4S3':'Subaru','4S4':'Subaru','JM1':'Mazda','JM3':'Mazda','3MZ':'Mazda','3MV':'Mazda','JA3':'Mitsubishi','JA4':'Mitsubishi','ML3':'Mitsubishi',
    'WBA':'BMW','WBS':'BMW','WBX':'BMW','WBY':'BMW','5UX':'BMW','5YM':'BMW','WMW':'MINI',
    'WDD':'Mercedes','WDC':'Mercedes','WDB':'Mercedes','W1K':'Mercedes','W1N':'Mercedes','W1V':'Mercedes','4JG':'Mercedes','55S':'Mercedes','WD3':'Mercedes',
    'WAU':'Audi','WA1':'Audi','WUA':'Audi','WVW':'Volkswagen','WVG':'Volkswagen','3VW':'Volkswagen','1VW':'Volkswagen','3VV':'Volkswagen','WP0':'Porsche','WP1':'Porsche',
    'YV1':'Volvo','YV4':'Volvo','7JR':'Volvo','LYV':'Volvo','SAL':'Land Rover','SAJ':'Jaguar','SAD':'Jaguar','5YJ':'Tesla','7SA':'Tesla','7G2':'Tesla','LRW':'Tesla',
    'ZFA':'Fiat','3C3':'Fiat','ZAR':'Alfa Romeo','ZAS':'Alfa Romeo','ZFF':'Ferrari','ZHW':'Lamborghini','SCF':'Aston Martin','SCB':'Bentley','SCA':'Rolls-Royce','7PD':'Rivian','50E':'Lucid','1GG':'Isuzu'
  };
  function makeFromWmi(vin) { vin = clean(vin); return WMI[vin.slice(0, 3)] || null; }
  /* Same as OnsitePASS-SMS src/lib/vehicle.js */
  function cleanVehicleMake(value) {
    var make = String(value || '').trim(), upper = make.toUpperCase();
    if (upper === 'MERCEDES-BENZ') return 'Mercedes';
    if (upper === 'LAND ROVER') return 'Land Rover';
    if (['ALFA ROMEO S.P.A.', 'ALFA ROMEO'].indexOf(upper) >= 0) return 'Alfa Romeo';
    if (['GMC', 'BMW', 'MINI'].indexOf(upper) >= 0) return upper;
    return make ? make[0].toUpperCase() + make.slice(1).toLowerCase() : '';
  }
  function vinDecodeUrl(vin) { return 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/' + encodeURIComponent(vin) + '?format=json'; }
  /* SMS vehicleFromVpic() plus trim/body/drive for the calculator. */
  function vehicleFromVpic(d) {
    d = d || {};
    return {
      vehicle_year: d.ModelYear ? Number(d.ModelYear) || d.ModelYear : '',
      vehicle_make: cleanVehicleMake(d.Make),
      vehicle_model: d.Model || '',
      trim: [d.Trim, d.Series].filter(Boolean).join(' ').trim(),
      body_class: d.BodyClass || '',
      drive_type: d.DriveType || '',
      engine: d.DisplacementL ? Number(d.DisplacementL) + 'L' : '',
      fuel: d.FuelTypePrimary || ''
    };
  }
  function localDecode(vin) {
    return { vehicle_year: modelYear(vin) || '', vehicle_make: makeFromWmi(vin) || '', vehicle_model: '', trim: '', body_class: '', drive_type: '', engine: '', fuel: '' };
  }
  /* decode(vin, fetchImpl) -> Promise<{source:'vpic'|'local', vehicle, message, errorCode}> */
  function decode(vin, fetchImpl, opts) {
    opts = opts || {};
    var v = validate(vin);
    if (!v.ok) return Promise.reject(new Error(v.errors.join(' ')));
    var offline = opts.offline === true;
    function fallback(why) {
      var lv = localDecode(v.vin);
      var parts = [];
      if (lv.vehicle_year) parts.push('model year ' + lv.vehicle_year + ' (10th character)');
      if (lv.vehicle_make) parts.push('make ' + lv.vehicle_make + ' (first 3 characters)');
      return { source: 'local', vehicle: lv, validation: v,
        message: why + (parts.length ? ' Decoded on this computer: ' + parts.join(', ') + '.' : '') + ' Type the Year, Make and Model.' };
    }
    if (offline || !fetchImpl) return Promise.resolve(fallback('No internet connection, so NHTSA can\u2019t be reached.'));
    var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctl ? setTimeout(function () { ctl.abort(); }, opts.timeoutMs || 12000) : null;
    return fetchImpl(vinDecodeUrl(v.vin), ctl ? { signal: ctl.signal } : undefined)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (data) {
        if (timer) clearTimeout(timer);
        var d = data && data.Results && data.Results[0];
        if (!d) return fallback('NHTSA returned no result.');
        var veh = vehicleFromVpic(d);
        if (!veh.vehicle_year && !veh.vehicle_make && !veh.vehicle_model) return fallback('NHTSA couldn\u2019t decode this VIN.');
        if (!veh.vehicle_year) veh.vehicle_year = modelYear(v.vin) || '';
        var note = d.ErrorCode && String(d.ErrorCode).split(',')[0].trim() !== '0' ? (d.ErrorText || '') : '';
        return { source: 'vpic', vehicle: veh, validation: v, message: 'Decoded by NHTSA vPIC.' + (note ? ' NHTSA note: ' + note : '') };
      })
      .catch(function (e) {
        if (timer) clearTimeout(timer);
        return fallback('Couldn\u2019t reach NHTSA (' + (e && e.name === 'AbortError' ? 'timed out' : 'offline or blocked') + ').');
      });
  }
  /* Scope Analyzer helpers (not in bsm): one-line display "Year Make Model" and a flat object stored with captures / references */
  function display(v) { v = v || {}; return [v.vehicle_year, v.vehicle_make, v.vehicle_model].filter(Boolean).join(' '); }
  function toApp(v) { v = v || {}; return { year: v.vehicle_year || '', make: v.vehicle_make || '', model: v.vehicle_model || '', trim: v.trim || '', engine: v.engine || '' }; }
  function fromApp(a) { a = a || {}; return { vehicle_year: a.year || '', vehicle_make: a.make || '', vehicle_model: a.model || '', trim: a.trim || '', engine: a.engine || '' }; }
  return { display: display, toApp: toApp, fromApp: fromApp, validate: validate, checkDigit: checkDigit, modelYear: modelYear, makeFromWmi: makeFromWmi, cleanVehicleMake: cleanVehicleMake,
    vinDecodeUrl: vinDecodeUrl, vehicleFromVpic: vehicleFromVpic, localDecode: localDecode, decode: decode, VIN_RE: VIN_RE };
});
