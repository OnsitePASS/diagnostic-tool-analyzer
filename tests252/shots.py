# before/after header screenshots per page at 1280 and 1440 wide
import sys, os
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from shots_common import open_page, tab
from playwright.sync_api import sync_playwright
html = sys.argv[1]; tag = sys.argv[2]; OUT = sys.argv[3] if len(sys.argv) > 3 else '/workspace/dta-2.5.2/proof/'
with sync_playwright() as p:
    for W in (1280, 1440):
        pg = open_page(p, html); pg.set_viewport_size({'width': W, 'height': 900}); pg.wait_for_timeout(500)
        for t in range(1, 10):
            tab(pg, t); pg.wait_for_timeout(400)
            hb = pg.evaluate("(()=>{const h=document.querySelector('header');const r=h.getBoundingClientRect();return Math.ceil(r.bottom)})()")
            pg.screenshot(path=f'{OUT}{tag}-p{t}-{W}.png', clip={'x': 0, 'y': 0, 'width': W, 'height': min(hb + 10, 900)})
            rows = pg.evaluate("(()=>{const h=document.querySelector('header');const tops=new Set();h.querySelectorAll('button,select,input,h1,#dtaMem').forEach(e=>{const r=e.getBoundingClientRect();if(r.width>0&&r.height>0&&!e.closest('#dtaSet'))tops.add(Math.round(r.top/12))});return tops.size})()")
            print(tag, W, 'page', t, 'header px', hb, 'rows', rows, flush=True)
        pg.context.close()
