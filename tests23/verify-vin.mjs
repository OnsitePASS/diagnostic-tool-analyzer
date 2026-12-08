// v2.3.0 VIN unit test: the Scope Analyzer's vin.js must behave exactly like the shop tool's BSVin module (onsitepass-tools-deploy/bsm/index.html),
// plus the formatting rules Robby set: MERCEDES-BENZ→Mercedes, LAND ROVER→Land Rover, ALFA ROMEO→Alfa Romeo, GMC/BMW/MINI stay caps,
// everything else first-letter capitalized; Year = NHTSA ModelYear as a number; Model unchanged; Trim = Trim + Series; Engine = DisplacementL number + "L".
import fs from 'fs'; import vm from 'vm'; import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const VIN = require('/workspace/in-cylinder-reader/vin.js');
const bsmHtml = fs.readFileSync('/workspace/onsitepass-tools-deploy/bsm/index.html', 'utf8');
const blocks = [...bsmHtml.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const blk = blocks.find(b => /root\.BSVin\s*=/.test(b)); if (!blk) throw new Error('BSVin block not found in bsm/index.html');
const sandbox = { self: {}, window: undefined, module: undefined }; sandbox.self = sandbox; vm.createContext(sandbox); vm.runInContext(blk.slice(0, blk.indexOf('</script>') >= 0 ? blk.indexOf('</script>') : undefined), sandbox);
const BS = sandbox.BSVin; if (!BS) throw new Error('could not evaluate BSVin');
let pass = 0, fail = 0; const ck = (ok, m, d) => { if (ok) pass++; else { fail++; console.log('FAIL', m, d === undefined ? '' : JSON.stringify(d)); } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const vins = ['1HGCM82633A004352', '1HGCM82633A004353', '1M8GDM9AXKP042788', 'WDDGF8AB9ER123456', '5UXWX9C5XH0W12345', '1GTHK23688F123456', '1FTNW21P36ED12345', 'SALGS2SE0FA123456', 'ZARFAEEN6H7123456', 'WMWZC3C50CWL12345', '3C6UR5FL2HG123456', '1C4RJFBG0FC123456', 'JTDKN3DU0A0123456', '1HGCM82633A00435', '1HGCM82633A00435I', '', 'abc', '1hgcm82633a004352 ', 'WBA3A5C5XCF256851', '2T1BURHE0JC123456', 'KMHD35LH0EU123456', 'JN8AZ2NE0H9123456', '5YJ3E1EA7KF123456', '1G1YY25R695700001', '4T1BF1FK5CU123456'];
for (const v of vins) {
  ck(same(VIN.validate(v), BS.validate(v)), 'validate ' + v, [VIN.validate(v), BS.validate(v)]);
  ck(VIN.checkDigit(String(v).toUpperCase().trim()) === BS.checkDigit(String(v).toUpperCase().trim()), 'checkDigit ' + v);
  const c = String(v).toUpperCase().trim(); ck(VIN.modelYear(c) === BS.modelYear(c), 'modelYear ' + v, [VIN.modelYear(c), BS.modelYear(c)]);
  ck(VIN.makeFromWmi(c) === BS.makeFromWmi(c), 'makeFromWmi ' + v, [VIN.makeFromWmi(c), BS.makeFromWmi(c)]);
  ck(same(VIN.localDecode(c), BS.localDecode(c)), 'localDecode ' + v);
  ck(VIN.vinDecodeUrl(c) === BS.vinDecodeUrl(c) && /DecodeVinValuesExtended/.test(VIN.vinDecodeUrl(c)), 'vinDecodeUrl uses DecodeVinValuesExtended ' + v);
}
const makes = ['MERCEDES-BENZ', 'Mercedes-Benz', 'mercedes-benz', 'LAND ROVER', 'LAND  ROVER', 'ALFA ROMEO', 'ALFA ROMEO S.P.A.', 'GMC', 'gmc', 'BMW', 'bmw', 'MINI', 'Mini', 'TOYOTA', 'FORD', 'ram', 'CHEVROLET', 'VOLKSWAGEN', 'HONDA', 'Subaru', '', null, undefined, 'MAZDA', 'KIA', 'JAGUAR', 'ASTON MARTIN', 'ROLLS-ROYCE'];
for (const m of makes) ck(VIN.cleanVehicleMake(m) === BS.cleanVehicleMake(m), 'cleanVehicleMake ' + m, [VIN.cleanVehicleMake(m), BS.cleanVehicleMake(m)]);
const want = { 'MERCEDES-BENZ': 'Mercedes', 'LAND ROVER': 'Land Rover', 'ALFA ROMEO': 'Alfa Romeo', 'ALFA ROMEO S.P.A.': 'Alfa Romeo', 'GMC': 'GMC', 'BMW': 'BMW', 'MINI': 'MINI', 'TOYOTA': 'Toyota', 'FORD': 'Ford', 'CHEVROLET': 'Chevrolet', 'VOLKSWAGEN': 'Volkswagen' };
for (const k of Object.keys(want)) ck(VIN.cleanVehicleMake(k) === want[k], 'rule: ' + k + ' → ' + want[k], VIN.cleanVehicleMake(k));
const recs = [{ ModelYear: '2003', Make: 'HONDA', Model: 'Accord', Trim: 'EX', Series: 'V6', DisplacementL: '3.0000' }, { ModelYear: '2008', Make: 'CHEVROLET', Model: 'Silverado 2500HD', Trim: '', Series: 'LT', DisplacementL: '6.0' }, { ModelYear: '2014', Make: 'MERCEDES-BENZ', Model: 'E-Class', Trim: 'E350', Series: '4MATIC', DisplacementL: '3.5' }, { ModelYear: '2015', Make: 'LAND ROVER', Model: 'Range Rover Sport', Trim: '', Series: '', DisplacementL: '5.0000000000' }, { ModelYear: '2017', Make: 'ALFA ROMEO', Model: 'Giulia', DisplacementL: '2.0' }, { ModelYear: '2012', Make: 'MINI', Model: 'Cooper', Trim: 'S', DisplacementL: '1.6' }, { ModelYear: '', Make: 'GMC', Model: 'Sierra 1500', DisplacementL: '' }, { ModelYear: '2019', Make: 'BMW', Model: '330i', DisplacementL: '2' }, {}, null, { ModelYear: 'abc', Make: 'x' }];
for (const r of recs) ck(same(VIN.vehicleFromVpic(r), BS.vehicleFromVpic(r)), 'vehicleFromVpic ' + JSON.stringify(r), [VIN.vehicleFromVpic(r), BS.vehicleFromVpic(r)]);
const e = VIN.vehicleFromVpic(recs[0]); ck(e.vehicle_year === 2003 && typeof e.vehicle_year === 'number', 'Year is the NHTSA ModelYear as a number', e);
ck(e.vehicle_model === 'Accord' && e.trim === 'EX V6' && e.engine === '3L', 'Model unchanged, Trim = Trim + Series, Engine = 3L', e);
ck(VIN.vehicleFromVpic(recs[2]).engine === '3.5L' && VIN.vehicleFromVpic(recs[1]).engine === '6L' && VIN.vehicleFromVpic(recs[3]).engine === '5L', 'Engine = DisplacementL number + L (3.5L, 6L, 5L)');
ck(VIN.vehicleFromVpic(recs[2]).vehicle_make === 'Mercedes' && VIN.vehicleFromVpic(recs[3]).vehicle_make === 'Land Rover', 'make rules applied through vehicleFromVpic');
ck(VIN.display({ vehicle_year: 2003, vehicle_make: 'Honda', vehicle_model: 'Accord' }) === '2003 Honda Accord', 'display line is "Year Make Model"', VIN.display({ vehicle_year: 2003, vehicle_make: 'Honda', vehicle_model: 'Accord' }));
// decode(): mocked network
const run = async () => {
  const mk = (data, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => data });
  for (const v of ['1HGCM82633A004352', 'WDDGF8AB9ER123456']) {
    for (const [name, f] of [['ok', mk({ Results: [recs[0]] })], ['empty', mk({ Results: [] })], ['http500', mk({}, false)], ['throws', async () => { throw new Error('offline'); }], ['undecodable', mk({ Results: [{ ModelYear: '', Make: '', Model: '' }] })]]) {
      const a = await VIN.decode(v, f), b = await BS.decode(v, f);
      ck(a.source === b.source && same(a.vehicle, b.vehicle), 'decode(' + v + ', ' + name + ') matches bsm', [a, b]);
    }
    const a = await VIN.decode(v, null, { offline: true }), b = await BS.decode(v, null, { offline: true }); ck(a.source === 'local' && same(a.vehicle, b.vehicle), 'offline decode matches bsm: year from character 10, make from WMI', [a.vehicle, b.vehicle]);
  }
  let urls = []; await VIN.decode('1HGCM82633A004352', async (u) => { urls.push(u); return { ok: true, json: async () => ({ Results: [recs[0]] }) }; });
  ck(urls.length === 1 && urls[0] === 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/1HGCM82633A004352?format=json', 'one call to DecodeVinValuesExtended', urls);
  let rej = false; try { await VIN.decode('1HGCM82633A00435', mk({})); } catch (_) { rej = true; } ck(rej, 'invalid VIN is rejected before any network call');
  console.log(pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
};
run();
