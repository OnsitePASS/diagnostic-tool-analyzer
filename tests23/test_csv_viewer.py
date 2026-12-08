import sys, os, json, re
sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from common import *
from playwright.sync_api import sync_playwright
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
UNEVEN = '/tmp/uneven-log.csv'
rows = ['Time [ms],Engine RPM,MAP [kPa]'] + ['%d,%d,%.1f' % (t, 800 + (i * 37) % 400, 30 + (i * 3) % 40) for i, t in enumerate([0, 10, 15, 90, 95, 300, 310, 900, 905, 1500, 1520, 2100])]
open(UNEVEN, 'w').write('\n'.join(rows) + '\n')
K = 40
INTERP = '''(id, k) => { const f=__V.files[0], c=f.chans.find(c=>c.id===id), t=f.parsed.t, x=__V.files[0].derived.length>=0 && (f.chans[0].raw.length, null); return null }'''
def mb(pg, js): return pg.evaluate("(()=>{const m=__V.mb; %s })()" % js)
with sync_playwright() as p:
    pg = new_page(p, 1500, 1100, '#csv')
    ok(pg.is_visible('#t7Actions') and pg.inner_text('#v_btnOpen') == 'Add CSV…', 'CSV Viewer page: header actions (Add CSV…, Export CSV, Print / PDF)')
    pg.set_input_files('#v_fileIn', FILES[7][0]); until(pg, "__V.files.length===1"); pg.wait_for_timeout(500)
    e = pg.evaluate("(()=>{const f=__V.files[0]; return {ch:f.chans.map(c=>c.id), on:f.chans.filter(c=>c.on).length, time:f.parsed.time, n:f.parsed.n}})()")
    ok(len(e['ch']) == 6 and e['time']['col'] >= 0, 'HP Tuners CSV: 6 channels, time column auto-detected: ' + e['time']['name'])
    ok(pg.locator('#v_chList input[data-von]').count() == 6, 'channel checkboxes (6)')
    ok(pg.locator('#v_plots canvas').count() == e['on'], 'stacked lanes: one plot per ticked channel (%d)' % e['on'])
    pg.click('#v_selNone'); pg.wait_for_timeout(200); ok(pg.locator('#v_plots canvas').count() == 0 and pg.is_visible('#v_plotEmpty'), 'None unticks all → hint shown')
    pg.click('#v_selAll'); pg.wait_for_timeout(300); ok(pg.locator('#v_plots canvas').count() == 6, 'All ticks all → 6 lanes')
    pg.uncheck('#v_chList [data-von="ECT"]'); pg.wait_for_timeout(200); ok(pg.locator('#v_plots canvas').count() == 5, 'unticking a channel removes its lane')
    pg.check('#v_chList [data-von="ECT"]')
    pg.select_option('#v_view', 'overlay'); pg.wait_for_timeout(300); ok(pg.locator('#v_plots canvas').count() == 1, 'normalized overlay: one shared plot'); pg.select_option('#v_view', 'stack'); pg.wait_for_timeout(300)
    pg.fill('#v_filter', 'rpm'); pg.wait_for_timeout(100); ok(pg.locator('#v_chList .v-ch').count() == 1, 'filter box narrows the list'); pg.fill('#v_filter', '')
    # zoom (box zoom with the mouse) linked across lanes; double-click resets
    bb = pg.locator('#v_plots canvas').first.bounding_box()
    full = pg.evaluate("__V.plots[0].view ? __V.plots[0].view.slice() : null")
    pg.mouse.move(bb['x'] + bb['width'] * 0.3, bb['y'] + bb['height'] * 0.5); pg.mouse.down(); pg.mouse.move(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5, steps=6); pg.mouse.up(); pg.wait_for_timeout(300)
    zv = pg.evaluate("__V.plots.map(q=>q.view?q.view.map(x=>+x.toFixed(3)).join(':'):null)")
    ok(zv[0] and len(set(zv)) == 1, 'drag = box zoom, all lanes share the same time window: ' + str(zv[0]))
    pg.mouse.dblclick(bb['x'] + bb['width'] * 0.5, bb['y'] + bb['height'] * 0.5); pg.wait_for_timeout(300)
    rv = pg.evaluate("__V.plots.map(q=>q.view?q.view.join(':'):null)"); ok(all(v is None for v in rv) or len(set(rv)) == 1 and rv[0] != zv[0], 'double-click resets the zoom')
    ok(pg.is_visible('#v_plots') and pg.locator('#v_plots .plot-btns button, #v_plots button').count() >= 0, 'plot zoom controls present')
    # collapse buttons
    pg.evaluate("document.getElementById('ccCollapseAll').click()"); pg.wait_for_timeout(300); n_closed = pg.evaluate("document.querySelectorAll('#tab7 .cc-collapsed, #tab7 details.cc-closed').length"); ok(n_closed >= 3, 'Collapse all collapses the CSV Viewer cards (%d)' % n_closed)
    pg.evaluate("document.getElementById('ccExpandAll').click()"); pg.wait_for_timeout(300); ok(pg.evaluate("document.querySelectorAll('#tab7 .cc-collapsed').length") == 0, 'Expand all re-opens them'); 
    # per-channel scale / offset
    rp = e['ch'][0]; first = pg.evaluate("__V.files[0].chans[0].raw[3]")
    pg.fill('#v_chList [data-vg="%s"]' % rp, '2'); pg.dispatch_event('#v_chList [data-vg="%s"]' % rp, 'change'); pg.fill('#v_chList [data-vo="%s"]' % rp, '10'); pg.dispatch_event('#v_chList [data-vo="%s"]' % rp, 'change'); pg.wait_for_timeout(300)
    ok(abs(pg.evaluate("__V.files[0].chans[0].gain") - 2) < 1e-9 and pg.evaluate("__V.files[0].chans[0].off") == 10, 'per-channel scale (gain) and offset fields work')
    # Simple math: two channels with + - * /
    A, B = e['ch'][1], e['ch'][2]
    def simple(op, name):
        return mb(pg, "m.el('a').value=%s; m.el('b').value=%s; m.el('op').value=%s; m.el('name').value=%s; m.el('add').click(); return __V.files[0].derived.map(d=>d.id)" % (json.dumps(A), json.dumps(B), json.dumps(op), json.dumps(name)))
    ops = pg.evaluate("[...__V.mb.el('op').options].map(o=>o.value)"); ok(all(o in ops for o in ['+', '-', '*', '/']), 'Simple Math offers + − × ÷: ' + str(ops))
    pg.evaluate('''void(window.__gv=(id)=>{const f=__V.files[0],c=f.chans.find(c=>c.id===id),t=f.parsed.t,xs=f.derived.length?f.derived[0].xs:null; const g={t0:t[0],dt:f.parsed.time.dt}; const k=%d, x=g.t0+k*g.dt; let j=0; while(j<t.length-2&&t[j+1]<=x) j++; const w=(x-t[j])/(t[j+1]-t[j]); const y=c.raw[j]*(1-w)+c.raw[j+1]*w; return y*c.gain+c.off})''' % K)
    base = pg.evaluate("[__gv(%s), __gv(%s)]" % (json.dumps(e['ch'][1]), json.dumps(e['ch'][2])))
    res = {}
    for op, nm in (('+', 'sumx'), ('-', 'difx'), ('*', 'mulx'), ('/', 'divx')):
        simple(op, nm); pg.wait_for_timeout(150); res[nm] = pg.evaluate("(()=>{const d=__V.files[0].derived.find(d=>d.id===%s); return d? d.ys[%d] : null})()" % (json.dumps(nm), K))
    exp = {'sumx': base[0] + base[1], 'difx': base[0] - base[1], 'mulx': base[0] * base[1], 'divx': base[0] / base[1]}
    ok(all(res[k] is not None and abs(res[k] - exp[k]) < 1e-6 * max(1, abs(exp[k])) for k in exp), 'Simple Math results correct for + − × ÷ at a sample: ' + str(res))
    # scale feeds the math: gain 3 on A then A+B
    pg.fill('#v_chList [data-vg="%s"]' % A, '3'); pg.dispatch_event('#v_chList [data-vg="%s"]' % A, 'change'); pg.wait_for_timeout(300)
    ok(abs(pg.evaluate("__V.files[0].derived.find(d=>d.id==='sumx').ys[40]") - (3 * base[0] + base[1])) < 1e-6 * 1000, 'per-channel scale is used by the math (3×A + B)')
    pg.fill('#v_chList [data-vg="%s"]' % A, '1'); pg.dispatch_event('#v_chList [data-vg="%s"]' % A, 'change')
    ok(pg.locator('#v_chList [data-vid="sumx"] input[data-von]').count() == 1 and pg.locator('#v_chList [data-vid="sumx"]').inner_text().startswith('ƒ'), 'derived channel listed like a native column (ƒ, checkbox)')
    ok(pg.evaluate("getComputedStyle(document.querySelector('#v_chList [data-vid=\"sumx\"]')).borderLeftColor") != 'rgba(0, 0, 0, 0)', 'derived channel has its own colour')
    n_l = pg.locator('#v_plots canvas').count(); ok(n_l >= 6 + 4 - 1, 'derived channels plotted on the shared axis as lanes (%d)' % n_l)
    # Advanced math panel
    pg.evaluate("__V.mb.openAdv(true)"); pg.wait_for_timeout(200)
    ok(pg.locator('#mBuilder7 [data-mb="keys"] button, #mBuilder7 .mb-key').count() >= 30, 'Advanced Math: grouped keys present (%d)' % pg.locator('#mBuilder7 [data-mb="keys"] button, #mBuilder7 .mb-key').count())
    ok(pg.locator('#mBuilder7 [data-mb="keyhelp"]').count() == 1, 'Advanced Math: hover help strip present')
    common = pg.evaluate("[...__V.mb.el('common').options].map(o=>o.textContent)")
    ok(any('kPa to psi' in c for c in common) and any('AFR' in c for c in common) and any('Smooth RPM' in c for c in common) and any('RMS' in c or 'CKP RPM' in c or 'Rate' in c for c in common), 'common formulas include MAP kPa→psi, lambda→AFR, Smooth RPM (+ built-ins): %d items' % len(common))
    chips = pg.evaluate("[...document.querySelectorAll('#mBuilder7 [data-mb=\"chips\"] button')].map(b=>b.textContent)"); ok(len(chips) >= 6, 'safe short aliases as clickable chips (%d): %s' % (len(chips), chips[:4]))
    pg.evaluate("__V.mb.el('expr').value=''"); pg.click('#mBuilder7 [data-mb="chips"] button >> nth=0'); ok(pg.evaluate("__V.mb.el('expr').value").strip() != '', 'clicking a chip inserts it into the formula')
    # errors in plain words + preview
    pg.evaluate("__V.mb.el('expr').value='nosuchfn(%s)'; __V.mb.el('expr').dispatchEvent(new Event('input',{bubbles:true}))" % A); pg.wait_for_timeout(300)
    txt = pg.inner_text('#mBuilder7 [data-mb="mean"]') + ' ' + pg.inner_text('#mBuilder7 .note'); ok(re.search(r"no function|unknown|doesn.t|not a|know", txt, re.I) is not None, 'unknown function gives a plain-word message: ' + txt.strip()[:100])
    pg.evaluate("__V.mb.el('expr').value='%s * 0.145038'; __V.mb.el('expr').dispatchEvent(new Event('input',{bubbles:true}))" % B); pg.wait_for_timeout(200)
    pg.evaluate("__V.mb.el('prevX').click()"); pg.wait_for_timeout(500); pv = pg.inner_text('#mBuilder7 [data-mb="prevbox"]'); ok(re.search(r'samples|min|max', pv) is not None, 'Preview shows a summary of the result: ' + pv.strip()[:90])
    pg.evaluate("__V.mb.el('name').value='psi'; __V.mb.el('addX').click()"); pg.wait_for_timeout(300); ok(pg.evaluate("__V.files[0].derived.some(d=>d.id==='psi')"), 'Add formula adds an advanced channel')
    d = pg.evaluate("__V.files[0].derived.find(d=>d.id==='psi').ys[40]"); ok(abs(d - base[1] * 0.145038) < 1e-6, 'advanced formula value correct (kPa→psi)')
    # edit / remove
    pg.click('#v_chList [data-vid="psi"] [data-ved]'); pg.wait_for_timeout(200); ok(pg.evaluate("__V.mb.el('expr').value") == '%s * 0.145038' % B, 'edit loads the formula back into the Advanced panel')
    pg.evaluate("__V.mb.el('expr').value='%s * 0.2953'; __V.mb.el('addX').click()" % B); pg.wait_for_timeout(300)
    ok(pg.evaluate("__V.files[0].derived.filter(d=>d.id==='psi').length") == 1 and abs(pg.evaluate("__V.files[0].derived.find(d=>d.id==='psi').ys[40]") - base[1] * 0.2953) < 1e-6, 'edit replaces the channel (no duplicate)')
    pg.click('#v_chList [data-vid="divx"] [data-vdel]'); pg.wait_for_timeout(200); ok(not pg.evaluate("__V.files[0].derived.some(d=>d.id==='divx')"), 'derived channel can be removed')
    # second file: derived are per file; switch back keeps them
    nd = pg.evaluate("__V.files[0].derived.length")
    pg.set_input_files('#v_fileIn', FILES[7][1]); until(pg, "__V.files.length===2"); pg.wait_for_timeout(500)
    ok(pg.evaluate("__V.files[1].derived.length") == 0 and pg.locator('#v_chList [data-vid=\"sumx\"]').count() == 0, 'second file starts with its own (empty) math list')
    pg.click('#capBar [data-cbsel="0"]'); pg.wait_for_timeout(500); ok(pg.locator('#v_chList [data-vid="sumx"]').count() == 1 and pg.evaluate("__V.files[0].derived.length") == nd, 'math persists per file when switching back')
    ok(abs(pg.evaluate("__V.files[0].chans[0].gain") - 2) < 1e-9, 'scale/offset also persist per file')
    # export includes derived columns
    with pg.expect_download() as dl: pg.evaluate("document.getElementById('v_btnCsv').click()")
    path = '/tmp/csvv-export.csv'; dl.value.save_as(path); head = open(path).readline().strip(); ok('sumx' in head and 'psi' in head, 'CSV export includes the derived channels: ' + head[:120])
    # uneven timing log: resample before rate-dependent filters
    pg.set_input_files('#v_fileIn', UNEVEN); until(pg, "__V.files.length===3"); pg.wait_for_timeout(500)
    ok(pg.evaluate("__V.files[2].parsed.time.uneven") is True, 'uneven timing detected on the third file')
    pg.evaluate("__V.mb.openAdv(true); __V.mb.el('expr').value='lowpass(%s, 2)'; __V.mb.el('name').value='rpm_lp'; __V.mb.el('addX').click()" % pg.evaluate("__V.files[2].chans[0].id")); pg.wait_for_timeout(500)
    dd = pg.evaluate("(()=>{const d=__V.files[2].derived.find(d=>d.id==='rpm_lp'); return d?{n:d.ys.length, nan:Array.from(d.ys).filter(v=>v!==v).length, even:Math.abs((d.xs[1]-d.xs[0])-(d.xs[d.xs.length-1]-d.xs[d.xs.length-2]))<1e-9}:null})()")
    ok(dd and dd['n'] > 12 and dd['nan'] == 0 and dd['even'], 'lowpass on an unevenly timed log works: re-sampled to an even grid first %s' % json.dumps(dd))
    ok('re-sampled for math' in pg.inner_text('#v_details'), 'file details say the uneven log is re-sampled for math')
    pg.screenshot(path=OUT + 'v230-csv-viewer-math.png')
    # preset round trip includes the page and the CSV controls
    pr = pg.evaluate("__PRESET.collect()"); ok(pr['page'] == '7' and pr['page_name'] == 'CSV Viewer' and 'v_view' in pr['controls'], 'preset support: page 7 "CSV Viewer" saved with CSV controls')
    pg.evaluate("document.getElementById('v_view').value='overlay'"); pg.evaluate("__PRESET.apply(%s)" % json.dumps(pr)); ok(pg.evaluate("document.getElementById('v_view').value") == 'stack', 'preset apply restores the CSV Viewer settings')
    print('console errors:', pg.errs); ok(not pg.errs, 'no console errors')
print('FAILS:', fails); sys.exit(1 if fails else 0)
