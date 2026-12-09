import sys, os, json
sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from common import *
from playwright.sync_api import sync_playwright
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
MOCK = {"Count": 1, "Message": "ok", "Results": [{"ModelYear": "2003", "Make": "HONDA", "Model": "Accord", "Trim": "EX", "Series": "V6", "DisplacementL": "3.0000", "ErrorCode": "0"}]}
with sync_playwright() as p:
    pg = new_page(p, 1500, 1300, '#ckp')
    calls = []
    def handler(route):
        calls.append(route.request.url); route.fulfill(status=200, content_type='application/json', body=json.dumps(MOCK))
    pg.route('https://vpic.nhtsa.dot.gov/**', handler)
    load_page(pg, 2)
    ok(pg.is_visible('#dtaKg') and pg.evaluate("document.getElementById('dtaKg').textContent.trim()") == 'Upload Known Good Waveform', 'banner button "Upload Known Good Waveform" on CKP CMP Firing (v2.4 change 24)')
    for n in (1, 3, 4, 6, 7):
        goto_page(pg, n); ok(pg.is_visible('#dtaKg') and not pg.is_visible('#kgw_panel'), 'same banner Known Good button on page %d, kgw panel closed (v2.4 change 24)' % n)
    goto_page(pg, 5); ok(not pg.is_visible('#dtaKg'), '2.5.1: no Upload Known Good Waveform button on Ford IDS (page 5)')
    ok(pg.evaluate("document.getElementById('tab4').textContent.indexOf('Load known-good')<0"), 'Power Stroke Diesel has no old in-page known-good loader (banner button only, v2.4 change 24)')
    goto_page(pg, 2); pg.click('#dtaKg'); pg.wait_for_timeout(200)
    ok('only' in pg.inner_text('#kgw_panel').lower() and 'online' in pg.inner_text('#kgw_panel').lower(), 'panel says Decode is the only online step')
    # VIN validation
    pg.fill('#kgw_vin', '1HGCM82633A00435'); ok(pg.is_disabled('#kgw_dec'), 'short VIN: Decode disabled')
    pg.fill('#kgw_vin', '1HGCM82633A004353'); ok('check digit' in pg.inner_text('#kgw_vs').lower() or 'check' in pg.inner_text('#kgw_vs').lower(), 'bad check digit flagged: ' + pg.inner_text('#kgw_vs'))
    pg.fill('#kgw_vin', VIN_A); ok('valid' in pg.inner_text('#kgw_vs'), 'valid VIN accepted')
    pg.click('#kgw_dec'); until(pg, "CapBar.vinOf(2).source==='vpic'", 20); pg.wait_for_timeout(200)
    ok(len(calls) == 1 and 'DecodeVinValuesExtended' in calls[0] and VIN_A in calls[0], 'one NHTSA call (DecodeVinValuesExtended): ' + calls[0][:90])
    v = pg.evaluate("CapBar.vinOf(2).vehicle")
    ok(v['year'] == 2003 and v['make'] == 'Honda' and v['model'] == 'Accord' and v['engine'] == '3L' and v['trim'] == 'EX V6', 'decoded + formatted: ' + json.dumps(v))
    ok(pg.input_value('#kgw_mk') == 'Honda' and 'NHTSA' in pg.inner_text('#kgw_src'), 'panel shows fields and source (NHTSA vPIC)')
    pg.fill('#kgw_tr', 'EX Coupe'); ok(pg.evaluate("CapBar.vinOf(2).vehicle.trim") == 'EX Coupe', 'fields editable')
    # reference
    pg.click('#kgw_usecur'); pg.wait_for_timeout(400)
    s = pg.evaluate("__KG.ref.rec.summary")
    ok(s['wheel']['label'] == '60-2' and abs(s['rpm']['idle'] - 699) < 3, 'reference: 60-2 wheel, idle %.0f rpm' % s['rpm']['idle'])
    ok(len(s['cams']) == 1 and s['cams'][0]['edges'][0]['label'], 'reference: cam sync position %s' % json.dumps([ (e['deg'], e['label']) for e in s['cams'][0]['edges']]))
    ok(s['firing'] is None and 'no firing event in capture' in pg.inner_text('#kgw_result'), 'reference: "no firing event in capture" shown')
    ok(s['gap']['gapsInCapture'] > 10 and len(s['roles']) == 4, 'reference: gap + channel roles')
    ok(len(pg.evaluate("__KG.ref.rec.wave.channels")) == 2 and pg.evaluate("__KG.ref.rec.wave.n") == 2880, 'downsampled waveform (2880 pts, 2 channels)')
    pg.click('#kgw_save'); pg.wait_for_timeout(300); ok(VIN_A in pg.evaluate("Object.keys(__KG.db.entries)"), 'saved to local DB by VIN (' + pg.evaluate("__KG.mode") + ')')
    pg.click('#kgw_save'); pg.wait_for_timeout(200); ok('already exists' in pg.inner_text('#kgw_saveMsg'), 'second save asks before replacing')
    pg.click('#kgw_save'); pg.wait_for_timeout(300); ok('Replaced' in pg.inner_text('#kgw_saveMsg') and len(pg.evaluate("__KG.db.entries['%s'].references" % VIN_A)) == 1, 'replace keeps one reference per VIN')
    ok(VIN_A in pg.inner_text('#kgw_list'), 'saved list shows the VIN')
    pg.fill('#kgw_search', 'zzz'); ok('No match' in pg.inner_text('#kgw_listMsg'), 'search filters'); pg.fill('#kgw_search', 'accord'); ok(VIN_A in pg.inner_text('#kgw_list'), 'search by vehicle'); pg.fill('#kgw_search', '')
    # IndexedDB persistence across reload
    # compare: same capture -> OK
    pg.click('#kgw_run'); pg.wait_for_timeout(500)
    ok(pg.evaluate("__KG.last.cmp.ok") and 'match' in pg.inner_text('#kgw_verdict'), 'same capture vs reference: verdict OK -> ' + pg.inner_text('#kgw_verdict')[:90])
    # synthetic shift
    pg.evaluate("""(deg)=>{ const e=__K.files[0], cap=e.cap, rpm=__KG.ref.rec.summary.rpm.idle, dps=6*rpm*cap.dt, N=Math.round(deg/dps);
        const ch=cap.channels.map((c,i)=>{ if(i!==1) return c; const d=c.data, o=new Float32Array(d.length); for(let k=0;k<d.length;k++) o[k]= k>=N? d[k-N] : d[0]; return Object.assign({}, c, {data:o}); });
        const cap2=Object.assign({}, cap, {channels:ch}); window.__shiftN=N; window.__dps=dps;
        __K.stash(); const e2={file:null,name:'shifted-cam-2.1deg',cap:cap2,feats:e.feats,roles:e.roles.slice(),types:[],cycle:-1}; __K.files.push(e2); CapBar.refresh(2); __KG.renderCompareSel(); document.getElementById('kgw_testSel').value=String(__K.files.length-1); }""", 2.1)
    pg.click('#kgw_run'); pg.wait_for_timeout(600)
    vt = pg.inner_text('#kgw_verdict'); print('VERDICT:', vt)
    ok('late versus known good' in vt and not pg.evaluate("__KG.last.cmp.ok"), 'shifted test is flagged late')
    import re
    degs = [float(x) for x in re.findall(r'Cam sync (\d+\.\d)° late', vt)]
    ok(degs and all(abs(d - 2.1) < 0.7 for d in degs), 'verdict reports about 2.1 deg (%s), step = %.2f deg/sample' % (degs, pg.evaluate("__dps")))
    pg.fill('#kgw_tolCam', '3'); pg.dispatch_event('#kgw_tolCam', 'input'); pg.wait_for_timeout(300)
    ok(pg.evaluate("__KG.last.cmp.ok"), 'raising cam tolerance to 3 deg clears the flag (editable tolerance)')
    pg.fill('#kgw_tolCam', '1.5'); pg.dispatch_event('#kgw_tolCam', 'input'); pg.wait_for_timeout(300)
    ok(len(pg.query_selector_all('#kgw_plots canvas')) >= 2, 'side-by-side known-good vs test waveforms drawn')
    ok(pg.query_selector('#kgw_table tr.flag') is not None, 'table row flagged')
    pg.evaluate("document.getElementById('kgw_panel').scrollIntoView()"); pg.wait_for_timeout(200)
    pg.screenshot(path=OUT + 'v230-known-good-compare.png', full_page=False)
    el = pg.query_selector('#kgw_panel'); el.screenshot(path=OUT + 'v230-known-good-panel.png')
    # export / import / delete with confirm
    with pg.expect_download() as d: pg.click('#kgw_exp')
    path = '/tmp/kgdb.json'; d.value.save_as(path); db = json.load(open(path)); ok(db['kind'] == 'onsitepass-known-good-db' and VIN_A in db['entries'], 'export database JSON')
    pg.click('[data-kgdel="%s"]' % VIN_A); ok('Yes, delete' in pg.inner_text('#kgw_list'), 'delete asks for confirmation'); pg.click('[data-kgdel0]'); ok(VIN_A in pg.evaluate("Object.keys(__KG.db.entries)"), 'No keeps it')
    pg.click('[data-kgdel="%s"]' % VIN_A); pg.click('[data-kgdel2]'); pg.wait_for_timeout(300); ok(not pg.evaluate("Object.keys(__KG.db.entries)"), 'confirmed delete removes it')
    pg.set_input_files('#kgw_impFile', path); pg.wait_for_timeout(500); ok(VIN_A in pg.evaluate("Object.keys(__KG.db.entries)"), 'import database restores it')
    pg.set_input_files('#kgw_impFile', FILES[7][0]); pg.wait_for_timeout(300); ok('not a Known Good database' in pg.inner_text('#kgw_listMsg') or 'valid JSON' in pg.inner_text('#kgw_listMsg'), 'bad import rejected: ' + pg.inner_text('#kgw_listMsg'))
    # persistence: reload page in the same context (IndexedDB)
    pg.reload(); pg.wait_for_timeout(800); ok(VIN_A in pg.evaluate("Object.keys(__KG.db.entries)"), 'reference persists after reload (IndexedDB)')
    # offline decode fallback
    pg.unroute('https://vpic.nhtsa.dot.gov/**'); pg.route('https://vpic.nhtsa.dot.gov/**', lambda r: r.abort())
    goto_page(pg, 2); pg.click('#dtaKg'); pg.fill('#kgw_vin', VIN_A); pg.click('#kgw_dec'); until(pg, "CapBar.vinOf(2).source==='local'", 20); pg.wait_for_timeout(200)
    v = pg.evaluate("CapBar.vinOf(2)"); ok(v['vehicle']['year'] == 2003 and v['vehicle']['make'] == 'Honda', 'offline fallback: year from char 10, make from WMI: ' + json.dumps(v['vehicle']))
    ok('no internet' in pg.inner_text('#kgw_src'), 'offline source shown')
    print('console errors:', [e for e in pg.errs if 'Failed to load resource' not in e and 'net::ERR' not in e])
print('FAILS:', fails); sys.exit(1 if fails else 0)
