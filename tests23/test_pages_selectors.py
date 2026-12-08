import sys, os, json
sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from common import *
from playwright.sync_api import sync_playwright
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
NAMES = {1: 'In-Cylinder Pressure', 2: 'CKP CMP Firing', 3: '8 Channel Scope', 4: 'Power Stroke Diesel', 5: 'Ford IDS', 6: 'CAN Analysis', 7: 'CSV Viewer'}
HASH = {2: '#ckp', 3: '#scope', 4: '#powerstroke', 5: '#fordids', 6: '#can', 7: '#csv'}
SECOND = {1: '/workspace/in-cylinder-reader-test/sample-in-cylinder.csv', 2: '/workspace/ckp-cmp-test/ckp-cmp-sync.mat', 3: None, 4: '/workspace/scope-analyzer-test/ps60-running-cyl6-weak.mat',
          5: '/workspace/ids-inspect/extracted/#1#######CFC68981~12~P415~5.0L~FILE_138770~1~DATALOGGER~1.ddl', 6: '/workspace/can-analyzer/samples/cardaq_CAN_20261125_225749.asc', 7: None}
FIRST = dict((n, f[0]) for n, f in FILES.items()); FIRST[4] = ROBBY
SIG = {1: "__icpState.files[__icpState.active].name", 2: "__K.cap.fileName", 3: "__W.traces.filter(t=>t.on).map(t=>t.cap).filter((v,i,a)=>a.indexOf(v)===i).join()",
       4: "__T4.cap.fileName", 5: "__F.sessions[__F.active].fileName", 6: "__C6.logs[__C6.active].name", 7: "__V.files[__V.active].name"}
COUNT = {1: "__icpState.files.length", 2: "__K.files.length", 3: "__W.caps.length", 4: "__T4.files.length", 5: "__F.sessions.length", 6: "__C6.logs.length", 7: "__V.files.length"}
with sync_playwright() as p:
    pg = new_page(p, 1500, 1000)
    ok(pg.evaluate("[...document.querySelectorAll('#tabs button[data-tab]')].map(b=>b.textContent.trim())") == list(NAMES.values()) + ['Ignition Analysis', 'Electronics Analysis'], 'nav bar has the 7 page names + the 2.5 pages: ' + ' | '.join(NAMES.values()) + ' | Ignition Analysis | Electronics Analysis')  # 2.5.0-pre: two new pages
    for n in range(1, 8):
        goto_page(pg, n)
        ok(pg.evaluate("document.title") == NAMES[n] + ' · Diagnostic Tool Analyzer', 'page %d document title "%s ·…"' % (n, NAMES[n]))
        if n in HASH: ok(pg.evaluate("location.hash") == HASH[n], 'page %d hash %s' % (n, HASH[n]))
        (pg.is_visible('#cbVin') or pg.click('#dtaVinBtn')); ok(pg.is_visible('#cbVin') and not pg.is_visible('#cbAdd'), 'page %d: VIN field (2.5.2: in the VIN ▾ popover on the banner), "+ Add" removed from Captures bar (v2.4 change 11)' % n)
        ok(pg.inner_text('#cbAdd').startswith('+ Add') and 'another' not in pg.inner_text('#cbAdd'), 'page %d: empty-state button "%s"' % (n, pg.inner_text('#cbAdd')))
    # page 3 / 7 need their own second files
    SECOND[3] = '/workspace/scope-analyzer-test/ps60-advanced-t9.mat'; SECOND[7] = '/workspace/in-cylinder-reader/testdata/generic-datalog-semicolon.csv'
    FIRST[3] = FILES[3][0]; FIRST[7] = FILES[7][0]
    # per page: load 2, selector behaviour
    for n in range(1, 8):
        load_page(pg, n, [FIRST[n]]); goto_page(pg, n)
        ok(not pg.is_visible('#cbAdd'), 'page %d: no "+ Add another" in the Captures bar after loading (v2.4 change 11)' % n)
        ok(pg.locator('#cbChips .cb-chip').count() == 1, 'page %d: one chip after first file' % n)
        pg.set_input_files(INPUT[n], SECOND[n]); until(pg, COUNT[n] + ">=2", 90); pg.wait_for_timeout(700); goto_page(pg, n)
        names = pg.evaluate("CapBar.models[%d].items().map(i=>i.name)" % n)
        fulls = pg.evaluate("CapBar.models[%d].items().map(i=>i.full||i.name)" % n)  # 2.5.1 item 4: Ford IDS chips show a short name; the file name is in .full
        ok(len(names) >= 2 and pg.locator('#cbChips .cb-chip').count() == len(names), 'page %d: selector lists %d files: %s' % (n, len(names), [x[:22] for x in names]))
        pg.screenshot(path=OUT + 'v230-page%d-capture-selector.png' % n)
        # switching: click chip 0 then last chip; analysis/redraw signature follows the selected file
        sigs = []
        for i in (0, len(names) - 1):
            pg.click('#capBar [data-cbsel="%d"]' % i); pg.wait_for_timeout(900); sigs.append(pg.evaluate(SIG[n]))
        if n == 3: ok(sigs[0] != sigs[1], 'page 3: clicking a chip solos that capture (%s → %s)' % tuple(sigs)); pg.click('#capBar .cb-all'); pg.wait_for_timeout(500); ok(len(pg.evaluate(SIG[n]).split(',')) >= 2, 'page 3: "Show all overlaid" restores the overlay')
        else: ok(sigs[0] != sigs[1] and sigs[0].startswith(fulls[0][:10]) or sigs[0] == fulls[0], 'page %d: switching re-runs / redraws for the chosen file (%s → %s)' % (n, str(sigs[0])[:25], str(sigs[1])[:25]))
        ok(pg.evaluate("CapBar.models[%d].active()" % n) in (len(names) - 1, -1), 'page %d active index tracked' % n)
        # label via pencil
        pg.click('#capBar [data-cbren="0"]'); pg.fill('#capBar .cb-edit', 'ref run'); pg.press('#capBar .cb-edit', 'Enter'); pg.wait_for_timeout(200)
        ok('ref run' in pg.inner_text('#cbChips'), 'page %d: optional short label shown on the chip' % n)
        # remove then re-add
        c0 = pg.evaluate(COUNT[n]); pg.click('#capBar [data-cbx="%d"]' % (len(names) - 1)); pg.wait_for_timeout(800)
        ok(pg.evaluate(COUNT[n]) == c0 - 1 and pg.locator('#cbChips .cb-chip').count() == len(names) - 1, 'page %d: × removes one capture (own list only)' % n)
        pg.set_input_files(INPUT[n], SECOND[n]); until(pg, COUNT[n] + ">=%d" % c0, 90); pg.wait_for_timeout(500)
    # other pages unaffected: counts per page
    cnt = pg.evaluate("[1,2,3,4,5,6,7].map(p=>CapBar.models[p].items().length)"); ok(all(c >= 2 for c in cnt), 'each page kept its own list: ' + str(cnt))
    # VIN per page
    for n, v in ((1, VIN_A), (3, VIN_B), (4, VIN_A), (6, VIN_B)):
        goto_page(pg, n); vin_fill(pg, v); pg.wait_for_timeout(100)
        ok('valid' in pg.inner_text('#cbVinStatus').lower(), 'page %d: VIN accepted (%s)' % (n, pg.inner_text('#cbVinStatus')[:40]))
    goto_page(pg, 2); ok(pg.input_value('#cbVin') == '', 'page 2 VIN field is separate (empty)'); goto_page(pg, 4); ok(pg.input_value('#cbVin') == VIN_A, 'VIN is remembered per page (page 4)')
    goto_page(pg, 5); vin_fill(pg, '1HGCM82633A004353'); ok('check' in pg.inner_text('#cbVinStatus').lower(), 'bad check digit warned on page 5: ' + pg.inner_text('#cbVinStatus')[:60])
    goto_page(pg, 4); ok(pg.is_enabled('#cbVinDec') and not pg.is_visible('#kgw_open'), 'Power Stroke Diesel: VIN (with Decode) only, no Known Good')
    # print/PDF shows vehicle
    goto_page(pg, 4); pg.evaluate("CapBar.vinOf(4).vehicle.make='Honda'; CapBar.vinOf(4).vehicle.model='Accord'; CapBar.vinOf(4).vehicle.year=2003; CapBar.renderVin()")
    pg.emulate_media(media='print'); pg.wait_for_timeout(200); t = pg.inner_text('#printVeh') if pg.locator('#printVeh').count() else ''
    ok(VIN_A in t and 'Honda' in t, 'print/PDF header shows VIN and vehicle: ' + t.strip()[:80]); pg.emulate_media(media='screen')
    print('console errors:', pg.errs)
    ok(not pg.errs, 'no console errors')
print('FAILS:', fails); sys.exit(1 if fails else 0)
