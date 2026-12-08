# Memory proof for change 4: heap, typed-array estimate and renderer RSS: empty -> 3 pages loaded -> each X-cleared. HTML via DTA_HTML.
import sys, os, subprocess, json
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from shots_common import tab
from common import until, FILES
from playwright.sync_api import sync_playwright
HTML = os.environ.get('DTA_HTML', '/workspace/in-cylinder-reader/index.html'); USEX = os.environ.get('USEX', '1') == '1'
def rss():
    out = subprocess.run("ps -eo rss,args", shell=True, capture_output=True, text=True).stdout.split('\n')
    v = [int(l.split()[0]) for l in out if 'type=renderer' in l and 'headless' in l.lower() or ('type=renderer' in l and 'chrom' in l.lower())]; return round(max(v) / 1024) if v else -1
def heap(pg):
    pg.evaluate("window.gc && gc()"); pg.wait_for_timeout(300); pg.evaluate("window.gc && gc()"); return round(pg.evaluate("performance.memory.usedJSHeapSize") / 1e6)
rows = []
with sync_playwright() as p:
    b = p.chromium.launch(args=['--js-flags=--expose-gc', '--enable-precise-memory-info']); pg = b.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True).new_page()
    pg.goto('file://' + HTML); pg.wait_for_timeout(800)
    def snap(label): pg.wait_for_timeout(1200); est = round(pg.evaluate("DTAMemMon.estimate()") / 1e6); r = (label, heap(pg), est, rss()); rows.append(r); print('%-34s heap %4d MB | arrays(meter) %4d MB | renderer RSS %5d MB' % r, flush=True)
    snap('empty page')
    for k in (2, 4, 1): tab(pg, k)
    snap('empty, visited the 3 pages')
    for k, inp, rd in [(2, '#k_fileIn', "__K.cap && __K.res"), (4, '#p_fileIn', "__T4.files.length>=1"), (1, '#fileIn', "__icpState.files.length>=1")]:
        tab(pg, k); pg.set_input_files(inp, FILES[2][0] if k != 1 else FILES[1][0]); until(pg, rd, 180); pg.wait_for_timeout(1500)
    snap('3 pages loaded (CKP, PS, ICP)')
    for k in (2, 4, 1):
        tab(pg, k)
        if USEX: pg.click('#dtaTabX%d' % k); pg.wait_for_selector('#dtaAsk [data-ask="ok"]', state='visible'); pg.click('#dtaAsk [data-ask="ok"]')
        else: pg.click('#dtaClose'); pg.wait_for_timeout(400)
        snap('cleared page %d' % k)
    tab(pg, 1); snap('all cleared, back on page 1')
    open(sys.argv[1] if len(sys.argv) > 1 else '/dev/null', 'w').write(json.dumps(rows))
    b.close()
