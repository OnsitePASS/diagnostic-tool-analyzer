import sys, json
sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
import common
from common import *
from playwright.sync_api import sync_playwright
OLD = '/workspace/scope-analyzer-desktop/release/scope-analyzer-web-index-2.2.0.html'
def old_page(p, hash_=''):
    ctx = p.chromium.launch().new_context(viewport={'width': 1500, 'height': 1000}); pg = ctx.new_page(); pg.goto('file://' + OLD + hash_); pg.wait_for_timeout(400); return pg
with sync_playwright() as p:
    # ---------- BEFORE (2.2.0) ----------
    pg = old_page(p); pg.screenshot(path=OUT + 'v220-before-nav-bar.png', clip={'x': 0, 'y': 0, 'width': 1500, 'height': 120})
    pg.set_input_files('#fileIn', FILES[1][0]); pg.wait_for_timeout(2500); pg.screenshot(path=OUT + 'v220-before-page1-single-file.png')
    pg2 = old_page(p, '#ckp'); pg2.set_input_files('#k_fileIn', ROBBY); until(pg2, "!!(window.__K&&__K.res)", 90); pg2.wait_for_timeout(800); pg2.screenshot(path=OUT + 'v220-before-page2-single-file.png')
    pg3 = old_page(p, '#scope'); pg3.set_input_files('#w_fileIn', FILES[3][0]); pg3.wait_for_timeout(2000); pg3.screenshot(path=OUT + 'v220-before-page3-single-loader.png')
    # ---------- AFTER (2.3.0) ----------
    pg = new_page(p, 1500, 1000)
    pg.screenshot(path=OUT + 'v230-after-nav-bar.png', clip={'x': 0, 'y': 0, 'width': 1500, 'height': 120})
    # VIN placement: each page with 2 files and a decoded-looking VIN typed
    for n in range(1, 8):
        load_page(pg, n, FILES[n][:2] if len(FILES[n]) > 1 else FILES[n])
        pg.fill('#cbVin', VIN_A); pg.press('#cbVin', 'Enter'); pg.wait_for_timeout(500)
        pg.screenshot(path=OUT + 'v230-page%d-vin-placement.png' % n, clip={'x': 0, 'y': 0, 'width': 1500, 'height': 260})
    goto_page(pg, 7); pg.wait_for_timeout(500); pg.screenshot(path=OUT + 'v230-csv-viewer-layout.png')
    pg.evaluate("__V.mb.openAdv(false)"); pg.wait_for_timeout(200)
    pg.locator('#v_mathCard').scroll_into_view_if_needed(); pg.screenshot(path=OUT + 'v230-csv-simple-math-menu.png')
    el = pg.locator('#v_mathCard'); el.screenshot(path=OUT + 'v230-csv-simple-math-card.png')
    pg.evaluate("__V.mb.openAdv(true)"); pg.wait_for_timeout(300)
    pg.evaluate("(()=>{const c=__V.mb.el('common'); c.value=String([...c.options].findIndex(o=>/kPa to psi/.test(o.textContent))-1); c.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.wait_for_timeout(300)
    pg.evaluate("__V.mb.el('prevX').click()"); pg.wait_for_timeout(600)
    pg.locator('#v_mathCard').screenshot(path=OUT + 'v230-csv-advanced-math-card.png')
    pg.screenshot(path=OUT + 'v230-csv-advanced-math-menu.png')
    # package controls in the header
    pg.screenshot(path=OUT + 'v230-package-controls-header.png', clip={'x': 0, 'y': 0, 'width': 1500, 'height': 130})
    print('errors', pg.errs)
