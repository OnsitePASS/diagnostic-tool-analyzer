import sys, json
sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from common import *
from playwright.sync_api import sync_playwright
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
def setsel(pg, attr, i, v): pg.evaluate("(()=>{const s=document.querySelector('#p_chCard [%s=\"%d\"]'); s.value=%s; s.dispatchEvent(new Event('change',{bubbles:true}))})()" % (attr, i, json.dumps(v)))
with sync_playwright() as p:
    pg = new_page(p, 1500, 1100, '#powerstroke')
    pg.set_input_files('#p_fileIn', '/workspace/ssb-221/robby.mat'); until(pg, "!!(window.__T4&&__T4.res&&__T4.res.readings)"); pg.wait_for_timeout(800)
    r = pg.evaluate("(()=>{const r=__T4.res; return {err:r.error||null, events:r.readings.length, rpm:Math.round(r.rpm), R:+r.reading.R.toFixed(2), pass:r.reading.pass, tags:[...document.querySelectorAll('#p_chCard .cs-tag')].map(x=>x.textContent)}})()")
    ok(r['err'] is None and r['events'] == 19 and abs(r['rpm'] - 699) <= 1 and abs(r['R'] - 10.53) < 0.02 and r['pass'] is True, "Robby's 4-channel .mat on Power Stroke Diesel: PASS, 19 events, ~699 RPM, tooth 10.53 → " + json.dumps(r))
    ok(r['tags'] == ['CKP · Analog VR', 'CMP · Analog VR', 'CMP-O · Digital', 'CKP-O · Digital'] or r['tags'][:2] == ['CKP · Analog VR', 'CMP · Analog VR'], 'channel B stays an analog VR cam (CMP) with auto roles: ' + str(r['tags']))
    # wrong role/type on channel B → plain error + one-click recovery
    for i, at, v in [(1, 'data-role', 'Unused'), (2, 'data-role', 'Unused'), (3, 'data-role', 'CMP'), (3, 'data-type', 'analog')]:
        setsel(pg, at, i, v); pg.wait_for_timeout(900)
    txt = pg.inner_text('#p_banners'); has_btn = pg.locator('#p_useAuto').count() == 1
    ok('No CMP peg events found' in txt and has_btn and 'Auto-detect reads this capture' in txt, '"No CMP peg events found." now explains itself and shows the "Use auto-detected channel roles" button: ' + txt.strip()[:140].replace('\n', ' '))
    if has_btn:
        pg.click('#p_useAuto'); pg.wait_for_timeout(1500)
        r2 = pg.evaluate("(()=>{const r=__T4.res; return {err:r.error||null, events:(r.readings||[]).length, pass:r.reading&&r.reading.pass}})()")
        ok(r2['err'] is None and r2['events'] == 19 and r2['pass'] is True, 'one click on "Use auto-detected channel roles" restores the PASS: ' + json.dumps(r2))
        pg.screenshot(path=OUT + 'v230-page4-power-stroke-robby-pass.png')
    # collapse buttons on every page
    for n, sel in [(1, 'main#tab1'), (2, 'main#tab2'), (3, 'main#tab3'), (4, 'main#tab4'), (5, 'main#tab5'), (6, 'main#tab6'), (7, 'main#tab7')]:
        pg.evaluate("document.querySelector('#tabs button[data-tab=\"%d\"]').click()" % n); pg.wait_for_timeout(200)
        vis = pg.evaluate("!!document.getElementById('ccCollapseAll') && !!document.getElementById('ccExpandAll')")
        pg.evaluate("document.getElementById('ccCollapseAll').click()"); pg.wait_for_timeout(200); a = pg.evaluate("document.querySelectorAll('%s .cc-collapsed').length" % sel)
        pg.evaluate("document.getElementById('ccExpandAll').click()"); pg.wait_for_timeout(200); b = pg.evaluate("document.querySelectorAll('%s .cc-collapsed').length" % sel)
        ok(vis and b == 0 and (a >= 1 or n in (5, 6)), 'page %d: Collapse all / Expand all (%d collapsed → %d)' % (n, a, b))
    print('console errors:', pg.errs); ok(not pg.errs, 'no console errors')
print('FAILS:', fails); sys.exit(1 if fails else 0)
