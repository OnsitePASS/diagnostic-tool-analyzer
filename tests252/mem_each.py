import sys, os
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from shots_common import tab
from common import until, FILES
from playwright.sync_api import sync_playwright
HTML = os.environ.get('DTA_HTML', '/workspace/dta-2.5.2/dev/index.html')
def heap(pg):
    pg.evaluate("window.gc && gc()"); pg.wait_for_timeout(300); pg.evaluate("window.gc && gc()"); return round(pg.evaluate("performance.memory.usedJSHeapSize") / 1e6)
with sync_playwright() as p:
    for k, inp, rd in [(2, '#k_fileIn', "__K.cap && __K.res"), (4, '#p_fileIn', "__T4.files.length>=1"), (1, '#fileIn', "__icpState.files.length>=1")]:
        b = p.chromium.launch(args=['--js-flags=--expose-gc', '--enable-precise-memory-info']); pg = b.new_context(viewport={'width': 1440, 'height': 900}).new_page(); pg.goto('file://' + HTML); pg.wait_for_timeout(600)
        tab(pg, k); h0 = heap(pg); pg.set_input_files(inp, FILES[2][0] if k != 1 else FILES[1][0]); until(pg, rd, 180); pg.wait_for_timeout(1500); h1 = heap(pg)
        pg.click('#dtaTabX%d' % k); pg.click('#dtaAsk [data-ask="ok"]'); pg.wait_for_timeout(1000); h2 = heap(pg)
        print('page', k, 'empty', h0, 'loaded', h1, 'after X', h2, flush=True); b.close()
