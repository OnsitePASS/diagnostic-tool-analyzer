import sys, time, json, os, glob
sys.path.insert(0, '/workspace/ssb-221')
from pwh import until
HTML = '/workspace/in-cylinder-reader/index.html'
ROBBY = '/workspace/ssb-221/robby.mat'
OUT = '/workspace/scope-analyzer-desktop/release/proof-images/'
os.makedirs(OUT, exist_ok=True)
FILES = {
 1: ['/workspace/in-cylinder-reader-test/sample-in-cylinder.mat'],
 2: [ROBBY],
 3: ['/workspace/scope-analyzer-test/synthetic-8ch.mat', '/workspace/scope-analyzer-test/ps60-advanced-t9.mat'],
 4: ['/workspace/scope-analyzer-test/ps60-running-cyl6-weak.mat'],
 5: ['/workspace/ids-inspect/extracted/#1#######CFC68981~12~P415~5.0L~FILE_138770~1~DATALOGGER~0.ddl'],
 6: ['/workspace/can-analyzer/samples/cardaq_CAN_20261125_225819.asc'],
 7: ['/workspace/in-cylinder-reader/testdata/hptuners-scan-log.csv', '/workspace/in-cylinder-reader/testdata/generic-datalog-semicolon.csv'],
}
INPUT = {1: '#fileIn', 2: '#k_fileIn', 3: '#w_fileIn', 4: '#p_fileIn', 5: '#f_fileIn', 6: '#c_fileIn', 7: '#v_fileIn'}
READY = {
 1: "__icpState.files.length>=%d", 2: "__K.files.length>=%d", 3: "__W.caps.length>=%d", 4: "__T4.files.length>=%d",
 5: "__F.sessions.length>=%d", 6: "__C6.logs.length>=%d", 7: "__V.files.length>=%d"}
VIN_A = '1HGCM82633A004352'
VIN_B = '1M8GDM9AXKP042788'

def new_page(p, w=1500, h=1000, hash_=''):
    ctx = p.chromium.launch().new_context(viewport={'width': w, 'height': h}, accept_downloads=True)
    pg = ctx.new_page(); errs = []
    pg.on('console', lambda m: errs.append(m.type + ': ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.goto('file://' + HTML + hash_); pg.wait_for_timeout(300)
    pg.errs = errs
    return pg

def goto_page(pg, n):
    if n >= 6 and pg.query_selector('#dtaOtherBtn') and not pg.is_visible('#tabs button[data-tab="%d"]' % n): pg.click('#dtaOtherBtn'); pg.wait_for_timeout(80)  # 2.5.2: Other Tools menu
    pg.click('#tabs button[data-tab="%d"]' % n); pg.wait_for_timeout(120)

def load_page(pg, n, files=None):
    files = files or FILES[n]
    goto_page(pg, n)
    for i, f in enumerate(files):
        pg.set_input_files(INPUT[n], f)
        until(pg, READY[n] % (i + 1), 90)
        pg.wait_for_timeout(300)

SNAP_JS = """() => { const o = {tab: __icpState.tab, pages: {}, vins: {}};
 for (let p=1;p<=7;p++){ const m=CapBar.models[p]; o.pages[p]={items:m.items().map(i=>i.name), active:m.active(), labels:m.items().map(i=>CapBar.label(i))}; const v=CapBar.vinOf(p); o.vins[p]=v.vin+'|'+(v.vehicle.make||''); }
 o.math = {1:(__T1S.S.maths||[]).map(m=>m.id), 2:__K.strip.S.maths.map(m=>m.id), 3:__W.maths.map(m=>m.id), 4:__T4.strip.S.maths.map(m=>m.id), 5:__F.maths.map(m=>m.id), 6:__C6.maths.map(m=>m.sid), 7:__V.files.map(f=>f.derived.map(d=>d.id))};
 o.kg = Object.keys(__KG.db.entries); return o; }"""
def snap(pg): return pg.evaluate(SNAP_JS)


def vin_fill(pg, v):
    """2.5.2: VIN + Decode live in a 'VIN ▾' popover on the compact bar; open it, then fill the same #cbVin field."""
    if not pg.is_visible('#cbVin'):
        pg.click('#dtaVinBtn')
    pg.fill('#cbVin', v)
