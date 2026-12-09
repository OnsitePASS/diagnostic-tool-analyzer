import sys, os, json, zipfile, hashlib, shutil
sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from common import *
from playwright.sync_api import sync_playwright
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
PKG = '/tmp/roundtrip.scopepkg'
with sync_playwright() as p:
    pg = new_page(p)
    for n in (1, 2, 3, 4, 5, 6, 7): load_page(pg, n)
    # VINs on pages 2, 5, 7 (typed into the capture bar field)
    for n, v in ((2, VIN_A), (5, VIN_B), (7, VIN_A), (4, VIN_B)):
        goto_page(pg, n); vin_fill(pg, v); pg.wait_for_timeout(100)
    pg.evaluate("CapBar.vinOf(2).vehicle.make='Honda'; CapBar.vinOf(2).vehicle.model='Accord'; CapBar.vinOf(2).vehicle.year='2003'")
    # labels
    goto_page(pg, 3); pg.evaluate("CapBar.setLabel(__W.caps[1], 'after repair')")
    # math on pages 2, 3, 7
    pg.evaluate("__W.addMath({type:'expr', expr: __W.traces[0].id+'*2'}, 'dbl')")
    goto_page(pg, 2); pg.evaluate("__K.strip.add(__K.strip.S.ch[0].id+'*0.5','half')")
    goto_page(pg, 7); pg.evaluate("__V.select(1); __V.addDerived('dd', __V.files[1].chans[0].id+'+1', 'x')")
    goto_page(pg, 7); pg.evaluate("__V.select(0)")
    # a known good reference for VIN A (page 2)
    goto_page(pg, 2)
    pg.evaluate("(async()=>{ const e=__K.files[0]; const a=__KG.analyzeEntry(e); await __KG.save(CapBar.vinOf(2).vin, Object.assign({}, CapBar.vinOf(2).vehicle,{source:'manual'}), a.an, a.rec); })()")
    pg.wait_for_timeout(300)
    # collapse a card on page 3 and go to page 4 as the "current page"
    goto_page(pg, 3); pg.evaluate("document.getElementById('ccCollapseAll').click()"); goto_page(pg, 4)
    before = snap(pg); print(json.dumps(before)[:400])
    pg.evaluate("DTASettings.open()")  # 2.5.1: Export / Import live in Settings
    with pg.expect_download(timeout=120000) as d: pg.click('#pkgExport')
    pg.evaluate("DTASettings.close()")
    d.value.save_as(PKG); pg.wait_for_timeout(500)
    ok(os.path.getsize(PKG) > 1e6, 'package written %.1f MB' % (os.path.getsize(PKG) / 1e6))
    ok(pg.evaluate("__PKG.lastOk&&__PKG.lastOk.size") == os.path.getsize(PKG), 'reported size matches file')
    pg.screenshot(path=OUT + 'v230-export-package-saved.png')
    # inspect with python zipfile
    z = zipfile.ZipFile(PKG); names = z.namelist()
    ok(names[0] == 'onsitepass-scope-package', 'first entry is the marker: ' + names[0])
    ok(z.read(names[0]).startswith(b'OSPSCOPEPKG1'), 'marker holds the magic string')
    ok(all(i.compress_type == 0 for i in z.infolist()), 'all entries stored (no compression)')
    ok(z.testzip() is None, 'python zipfile CRC check passes')
    man = json.loads(z.read('manifest.json'))
    ok(man['kind'] == 'onsitepass-scope-analyzer-package' and man['format'] == 1 and man['appVersion'] == '2.5.2' and man['id'] and man['created'], 'manifest header fields')
    bad = [e['path'] for e in man['entries'] if hashlib.sha256(z.read(e['path'])).hexdigest() != e['sha256']]
    ok(not bad, 'every manifest sha256 matches (%d entries)' % len(man['entries']))
    for n, fl in FILES.items():
        for f in fl:
            nm = [x for x in names if x.startswith('files/p%d/' % n) and x.endswith(os.path.basename(f).replace('#', '#'))]
            ok(len(nm) == 1 and hashlib.sha256(z.read(nm[0])).digest() == hashlib.sha256(open(f, 'rb').read()).digest(), 'page %d original bytes of %s' % (n, os.path.basename(f)[:40]))
    ok(any(e['vin'] == VIN_A for e in man['vins']), 'manifest lists VINs')
    kgj = json.loads(z.read('known-good.json')); ok(VIN_A in kgj['entries'], 'known-good reference included')
    sess = json.loads(z.read('session.json')); ok(sess['page'] == 4 and sess['pages']['3']['math'] and sess['pages']['2']['math'], 'session has page + math')
    # ---- load into a brand-new browser
    pg2 = new_page(p)
    pg2.set_input_files('#pkgIn', PKG)
    until(pg2, "__PKG.lastOk", 180)
    pg2.wait_for_timeout(1500)
    after = snap(pg2)
    ok(pg2.evaluate("__PKG.lastError") is None, 'no load error')
    for k in ('pages', 'vins', 'math', 'tab'):
        ok(before[k] == after[k], 'round trip %s identical' % k)
        if before[k] != after[k]: print(' before', json.dumps(before[k])[:600], '\n after ', json.dumps(after[k])[:600])
    ok(after['math']['7'][1] == ['dd'] and before['math']['7'][1] == ['dd'], 'CSV Viewer derived channel "dd" (file 2) restored by the package')
    ok(pg2.evaluate("(()=>{const d=__V.files[1].derived[0]; return !!d && d.ys && d.ys.length>10 && isFinite(d.ys[10])})()"), 'restored derived channel has computed data')
    ok(VIN_A in after['kg'], 'known-good reference restored into the database')
    ok(pg2.evaluate("document.querySelector('#tab3 .card').classList.contains('cc-collapsed')"), 'collapsed card restored (page 3)')
    ok(pg2.evaluate("__W.traces.some(t=>t.id==='dbl') || __W.maths.some(m=>m.id==='dbl')"), 'page 3 math channel present')
    pg2.screenshot(path=OUT + 'v230-load-package-restored.png')
    print('console errors:', pg.errs + pg2.errs)
    ok(not [e for e in pg.errs + pg2.errs if 'Failed to load resource' not in e], 'no console errors')
print('FAILS:', fails); sys.exit(1 if fails else 0)
