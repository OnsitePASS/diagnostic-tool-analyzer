# DTA 2.5.2 compact top bar: one test block per change (1-7) + one-row fit on every page at 1280 / 1440 + accessibility + memory. Runs against DTA_HTML.
import sys, os, json, glob, time
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from shots_common import tab
from common import until, FILES, INPUT, READY
from playwright.sync_api import sync_playwright
HTML = os.environ.get('DTA_HTML', '/workspace/in-cylinder-reader/index.html')
PROOF = '/workspace/dta-2.5.2/proof/'
fails = []; n = [0]
def ok(c, name, got=''):
    n[0] += 1; print(('PASS ' if c else 'FAIL ') + name + ('' if c or got == '' else ' | ' + str(got)[:300]), flush=True)
    if not c: fails.append(name)
def openpg(b, w=1440, h=900):
    ctx = b.new_context(viewport={'width': w, 'height': h}, accept_downloads=True); pg = ctx.new_page(); pg.errs = []
    pg.on('pageerror', lambda e: pg.errs.append('pageerror: ' + str(e))); pg.on('console', lambda m: pg.errs.append(m.text) if m.type == 'error' else None)
    pg.goto('file://' + HTML); pg.wait_for_timeout(500); return pg
FIT = """(()=>{const h=document.querySelector('header'), hr=h.getBoundingClientRect(), W=document.documentElement.clientWidth;
 const els=[...h.querySelectorAll('h1,button,select,input,#dtaMem,.dta-tabx')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0&&!e.closest('.hide')&&!e.closest('.dta-pop')&&!e.closest('#dtaSet')});
 const tops=new Set(); let right=0, over=[]; els.forEach(e=>{const r=e.getBoundingClientRect(); if(!e.classList.contains('dta-tabx')) tops.add(Math.round((r.top+r.height/2)/10)); right=Math.max(right,r.right); if(r.right>W+0.5||r.left<-0.5) over.push(e.id||e.tagName)});
 return {h:Math.round(hr.height), rows:tops.size, right:Math.round(right), W:W, sw:h.scrollWidth, over:over, n:els.length}})()"""
def fit(pg, tag):
    r = pg.evaluate(FIT)
    ok(r['rows'] == 1 and r['h'] <= 52 and r['sw'] <= r['W'] and not r['over'], tag + ': one row, no wrapping, nothing cut off (header %d px, rows %d, rightmost %d of %d)' % (r['h'], r['rows'], r['right'], r['W']), r)
ROBBY = FILES[2][0]
with sync_playwright() as p:
    b = p.chromium.launch(args=['--js-flags=--expose-gc', '--enable-precise-memory-info'])
    pg = openpg(b); J = pg.evaluate
    ok(J("APP_VERSION") == '2.5.2', 'version bumped to 2.5.2', J("APP_VERSION"))
    # ---------- layout: every page, both widths, empty ----------
    for W in (1280, 1440):
        pg.set_viewport_size({'width': W, 'height': 900}); pg.wait_for_timeout(200)
        for k in range(1, 10): tab(pg, k); fit(pg, 'empty page %d @%d' % (k, W))
    pg.set_viewport_size({'width': 1440, 'height': 900})
    # ---------- change 6: Other Tools ----------
    direct = J("[...document.querySelectorAll('#tabs > button')].map(b=>b.textContent.trim())")
    ok(direct == ['In-Cylinder Pressure', 'CKP CMP Firing', '8 Channel Scope', 'Power Stroke Diesel', 'Ford IDS'], 'change 6: main bar keeps only the first 5 pages', direct)
    tab(pg, 1); pg.wait_for_timeout(100)
    tab(pg, 1); pg.wait_for_timeout(100)
    ok(J("document.getElementById('dtaOtherBtn').textContent.replace(/\\s+/g,' ').trim()") == 'Other Tools ▾', 'change 6: dropdown button reads "Other Tools ▾"')
    ok(not pg.is_visible('#dtaOtherMenu'), 'change 6: menu closed at start')
    pg.click('#dtaOtherBtn'); ok(pg.is_visible('#dtaOtherMenu') and J("document.getElementById('dtaOtherBtn').getAttribute('aria-expanded')") == 'true', 'change 6: click opens the menu (aria-expanded true)')
    items = J("[...document.querySelectorAll('#dtaOtherMenu button')].map(b=>b.textContent.trim())")
    ok(items == ['CAN Analysis', 'CSV Viewer', 'Ignition Analysis', 'Electronics Analysis'], 'change 6: menu lists CAN Analysis, CSV Viewer, Ignition Analysis, Electronics Analysis', items)
    pg.screenshot(path=PROOF + 'AFTER-change6-other-tools-menu-1440.png', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 240})
    pg.click('#dtaOtherMenu [data-tab="8"]'); pg.wait_for_timeout(300)
    ok(not pg.is_visible('#dtaOtherMenu') and J("__icpState.tab") == 8 and not pg.is_visible('#tab1'), 'change 6: choosing a tool opens it and closes the menu')
    ok('Ignition Analysis' in J("document.getElementById('dtaOtherBtn').textContent") and J("document.getElementById('dtaOther').classList.contains('active')"), 'change 6: the dropdown shows which tool is active', J("document.getElementById('dtaOtherBtn').textContent"))
    ok(J("document.title").startswith('Ignition Analysis'), 'change 6: window title follows the tool')
    pg.click('#dtaOtherBtn'); pg.wait_for_timeout(100); ok(J("document.querySelector('#dtaOtherMenu button.on, #dtaOtherMenu button[data-tab=\"8\"]').classList.contains('on')"), 'change 6: the open menu highlights the active tool')
    pg.keyboard.press('Escape'); ok(not pg.is_visible('#dtaOtherMenu'), 'change 6: Esc closes the menu')
    pg.focus('#dtaOtherBtn'); pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(100)
    ok(pg.is_visible('#dtaOtherMenu') and J("document.activeElement.getAttribute('data-tab')") == '8', 'change 6 keyboard: ArrowDown opens the menu, focus lands on the active tool', J("document.activeElement.outerHTML.slice(0,80)"))
    pg.keyboard.press('ArrowUp'); ok(J("document.activeElement.getAttribute('data-tab')") == '7', 'change 6 keyboard: ArrowUp moves up')
    pg.keyboard.press('Enter'); pg.wait_for_timeout(300); ok(J("__icpState.tab") == 7, 'change 6 keyboard: Enter opens the chosen tool (CSV Viewer)')
    pg.click('#dtaOtherBtn'); pg.mouse.click(700, 600); pg.wait_for_timeout(100); ok(not pg.is_visible('#dtaOtherMenu'), 'change 6: clicking outside closes the menu')
    tab(pg, 1)
    # ---------- change 5: ? help ----------
    for k in (1, 2, 3, 4, 5, 6, 7, 8, 9):
        tab(pg, k)
        vis = pg.is_visible('#dtaHelpBtn'); note = pg.evaluate("[...document.querySelectorAll('#cbChips .cb-none')].some(e=>e.getBoundingClientRect().width>0)")
        ok(vis and not note, 'change 5: page %d shows a ? icon, not the inline "No capture loaded yet" sentence' % k, (vis, note))
    tab(pg, 2); tt = J("document.getElementById('dtaHelpBtn').title")
    ok('loaded yet' in tt and 'one at a time' in tt, 'change 5: tooltip carries the note', tt)
    ok(J("document.getElementById('dtaHelpBtn').getAttribute('aria-label')") != '' and J("document.getElementById('dtaHelpBtn').tagName") == 'BUTTON', 'change 5: ? is a real button with an aria-label (keyboard reachable)')
    pg.click('#dtaHelpBtn'); pg.wait_for_timeout(100); ok(pg.is_visible('#dtaHelpPop') and 'one at a time' in pg.inner_text('#dtaHelpPop'), 'change 5: click opens a popover with the full note', pg.inner_text('#dtaHelpPop'))
    pg.screenshot(path=PROOF + 'AFTER-change5-help-popover-1440.png', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 130})
    pg.keyboard.press('Escape'); ok(not pg.is_visible('#dtaHelpPop'), 'change 5: Esc closes it')
    # ---------- change 3: print icon ----------
    for k in range(1, 10):
        tab(pg, k); pb = pg.locator('#dtaPrint')
        ok(pb.is_visible() and pb.is_disabled() and 'Print' in (pb.get_attribute('title') or '') and (pb.get_attribute('aria-label') or '') == 'Print / PDF report', 'change 3: page %d print icon visible, disabled with nothing loaded, has tooltip + aria-label' % k)
    ok(J("['btnPrint','k_btnPrint','w_btnPrint','p_btnPrint','f_btnPrint','c_btnPrint','v_btnPrint','g_btnPrint','e_btnPrint'].every(id=>getComputedStyle(document.getElementById(id)).display==='none')"), 'change 3: the old "Print / PDF" text buttons are no longer shown on any page')
    pos = J("(()=>{const a=document.getElementById('tabs').getBoundingClientRect(), b=document.getElementById('dtaPrint').getBoundingClientRect(), m=document.getElementById('dtaMem').getBoundingClientRect(); return {gap:b.left-a.right, memAfter:m.left>=b.right-1, top:b.top<60}})()")
    ok(0 <= pos['gap'] <= 14 and pos['memAfter'] and pos['top'], 'change 3: print icon sits right beside the last page tab (top of the page), memory bar after it', pos)
    tab(pg, 7); pg.set_input_files('#v_fileIn', FILES[7][0]); until(pg, "__V.files.length>=1", 60); pg.wait_for_timeout(300)
    ok(pg.is_enabled('#dtaPrint'), 'change 3: icon enables when the page has data')
    pg.evaluate("window.__printed=0; window.print=function(){window.__printed++}; 0"); pg.click('#dtaPrint'); ok(J("window.__printed") == 1, 'change 3: clicking the icon runs the same print function', J("window.__printed"))
    pg.focus('#dtaPrint'); pg.keyboard.press('Enter'); ok(J("window.__printed") == 2, 'change 3 keyboard: Enter on the focused icon prints')
    pg.hover('#dtaPrint'); pg.screenshot(path=PROOF + 'AFTER-change3-print-icon-1440.png', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 90})
    # ---------- change 1 + 7: CSV exports in Settings ----------
    CSV = {1: ['btnCsv'], 2: ['k_btnTeeth', 'k_btnCsv'], 5: ['f_btnCsv'], 6: ['c_btnCsv'], 7: ['v_btnCsv'], 8: ['g_btnCsv'], 9: ['e_btnCsv']}
    inhdr = J("['btnCsv','k_btnTeeth','k_btnCsv','f_btnCsv','c_btnCsv','v_btnCsv','g_btnCsv','e_btnCsv'].filter(id=>{const e=document.getElementById(id);return e.closest('header')})")
    ok(inhdr == [], 'change 1+7: no CSV export button is left in the top bar', inhdr)
    for k, ids in CSV.items():
        inset = J("(ids)=>ids.every(id=>{const e=document.getElementById(id);return e && e.closest('#dtaSetPage%d')})" % k, ids)
        ok(inset, 'change 1%s: page %d CSV export button(s) %s now live in Settings > %s' % ('+7' if k == 2 else '', k, ids, J("PAGE_NAMES[%d]" % k)))
    tab(pg, 2); J("DTASettings.open(2)"); pg.wait_for_timeout(300)
    ok(pg.is_visible('#k_btnTeeth') and pg.is_visible('#k_btnCsv') and 'Tooth table CSV' in pg.inner_text('#dtaSetExp2'), 'change 7: Tooth table CSV is in Settings > CKP CMP Firing (Export CSV section)', pg.inner_text('#dtaSetExp2'))
    pg.screenshot(path=PROOF + 'AFTER-change1-7-settings-export-csv-ckp.png'); J("DTASettings.close()")
    # downloads still work, from Settings
    J("DTASettings.close()"); pg.set_input_files('#k_fileIn', FILES[2][0]); until(pg, "__K.cap && __K.res", 120); pg.wait_for_timeout(500)
    J("DTASettings.open(2)"); pg.wait_for_timeout(300)
    ok(pg.is_enabled('#k_btnTeeth') and pg.is_enabled('#k_btnCsv'), 'change 7: buttons enable once a capture is analysed')
    with pg.expect_download(timeout=30000) as d: pg.click('#k_btnTeeth')
    ok(d.value.suggested_filename.endswith('.csv'), 'change 7: Tooth table CSV downloads from Settings', d.value.suggested_filename)
    with pg.expect_download(timeout=30000) as d: pg.click('#k_btnCsv')
    ok(d.value.suggested_filename.endswith('.csv'), 'change 1: Export CSV summary downloads from Settings', d.value.suggested_filename); J("DTASettings.close()")
    tab(pg, 7); J("DTASettings.open(7)"); pg.wait_for_timeout(300)
    with pg.expect_download(timeout=30000) as d: pg.click('#v_btnCsv')
    ok(d.value.suggested_filename.endswith('.csv'), 'change 1: CSV Viewer export downloads from Settings', d.value.suggested_filename); J("DTASettings.close()")
    # ---------- change 2: unit menu ----------
    tab(pg, 1)
    ok(pg.is_visible('#dtaUnitBtn') and not pg.is_visible('#unitSw') and J("document.getElementById('dtaUnitCur').textContent") == 'psi', 'change 2: 3-bar button beside the unit (shows psi), old four-button strip hidden')
    ok(J("document.getElementById('dtaUnitBtn').getAttribute('aria-label')") == 'Pressure display unit' and 'unit' in J("document.getElementById('dtaUnitBtn').title"), 'change 2: tooltip + aria-label')
    ub = J("(()=>{const a=document.getElementById('dtaUnitBtn').getBoundingClientRect(), c=document.getElementById('dtaUnitCur').getBoundingClientRect(); return Math.abs(a.right-c.left)<12 && Math.abs((a.top+a.height/2)-(c.top+c.height/2))<8})()")
    ok(ub, 'change 2: menu button is directly beside the unit text')
    pg.click('#dtaUnitBtn'); ok(pg.is_visible('#dtaUnitMenu') and J("[...document.querySelectorAll('#dtaUnitMenu button')].map(b=>b.textContent)") == ['psi', 'bar', 'kPa', 'inHg'], 'change 2: menu lists psi, bar, kPa, inHg')
    pg.screenshot(path=PROOF + 'AFTER-change2-unit-menu-1440.png', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 220})
    pg.click('#dtaUnitMenu [data-unit="bar"]'); pg.wait_for_timeout(300)
    ok(J("__icpState.unit") == 'bar' and J("document.getElementById('dtaUnitCur').textContent") == 'bar' and not pg.is_visible('#dtaUnitMenu'), 'change 2: choosing bar changes the unit, label updates, menu closes', J("__icpState.unit"))
    ok(J("document.querySelector('#unitSw .on').dataset.u") == 'bar', 'change 2: Settings > App & units / unit switch stay in sync')
    J("DTASettings.open('app')"); pg.wait_for_timeout(200); ok(pg.input_value('#dtaUnitP') == 'bar', 'change 2: Settings unit select agrees', pg.input_value('#dtaUnitP')); J("DTASettings.close()")
    pg.focus('#dtaUnitBtn'); pg.keyboard.press('Enter'); pg.wait_for_timeout(100); pg.keyboard.press('ArrowDown'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    ok(J("__icpState.unit") == 'kPa', 'change 2 keyboard: Enter opens, arrows + Enter pick the next unit (kPa)', J("__icpState.unit"))
    J("document.querySelector('#unitSw [data-u=\"psi\"]').click()")
    # ---------- change 4: tab X ----------
    tab(pg, 2); ok(pg.is_visible('#dtaTabX2'), 'change 4: CKP CMP Firing (has data) shows an X on its tab')
    ok(not pg.is_visible('#dtaTabX3') and not pg.is_visible('#dtaTabX4') and not pg.is_visible('#dtaTabX5'), 'change 4: pages with no data show no X')
    ok(not pg.is_visible('#dtaClose') and J("getComputedStyle(document.getElementById('dtaClose')).display") == 'none', 'change 4: no Close button')
    ok(J("document.getElementById('dtaTabX2').getAttribute('role')") == 'button' and 'Clear' in J("document.getElementById('dtaTabX2').getAttribute('aria-label')") and 'memory' in J("document.getElementById('dtaTabX2').title"), 'change 4: X has role, aria-label, tooltip')
    pg.screenshot(path=PROOF + 'AFTER-change4-tab-x-1440.png', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 90})
    pg.click('#dtaTabX2'); pg.wait_for_timeout(300)
    ok(pg.is_visible('#dtaAsk') and 'CKP CMP Firing' in pg.inner_text('#dtaAskT'), 'change 4: X asks first (misclick safe)', pg.inner_text('#dtaAskT'))
    pg.screenshot(path=PROOF + 'AFTER-change4-clear-confirm-1440.png')
    pg.click('#dtaAsk [data-ask="cancel"]'); pg.wait_for_timeout(200)
    ok(J("CapBar.models[2].items().length") == 1 and J("!!__K.cap"), 'change 4: Cancel keeps the data')
    pg.focus('#dtaTabX2'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300); ok(pg.is_visible('#dtaAsk'), 'change 4 keyboard: Enter on the X also asks'); pg.click('#dtaAsk [data-ask="cancel"]')
    # memory: measure on a fresh browser page with several pages loaded, then clear by X
    def heap(q):
        q.evaluate("window.gc && gc()"); q.wait_for_timeout(250); q.evaluate("window.gc && gc()"); return q.evaluate("performance.memory.usedJSHeapSize") / 1e6
    pg.context.close(); pg = openpg(b); J = pg.evaluate
    h0 = heap(pg); loads = [(2, '#k_fileIn', "__K.cap && __K.res"), (4, '#p_fileIn', "__T4.files.length>=1"), (1, '#fileIn', "__icpState.files.length>=1")]
    for k, inp, rd in loads:
        tab(pg, k); pg.set_input_files(inp, ROBBY if k != 1 else FILES[1][0]); until(pg, rd, 180); pg.wait_for_timeout(1500)
    h1 = heap(pg); est1 = J("DTAMemMon.estimate()") / 1e6
    ok(all(pg.is_visible('#dtaTabX%d' % k) for k in (1, 2, 4) if (tab(pg, k) or True)), 'change 4: X shows on every page that has data (1, 2, 4)')
    for k in (2, 4, 1):
        tab(pg, k); pg.click('#dtaTabX%d' % k); pg.wait_for_selector('#dtaAsk [data-ask="ok"]', state='visible'); pg.click('#dtaAsk [data-ask="ok"]'); pg.wait_for_timeout(900)
        ok(J("CapBar.models[%d].items().length" % k) == 0 and not pg.is_visible('#dtaTabX%d' % k), 'change 4: X + Clear page empties page %d and hides its X' % k)
        ok(J("!!(DTARelease.last && DTARelease.last.page === %d)" % k), 'change 4: DTARelease hard release ran for page %d' % k, J("JSON.stringify(DTARelease.last)"))
    tab(pg, 1); pg.wait_for_timeout(800); h2 = heap(pg); est2 = J("DTAMemMon.estimate()") / 1e6
    ok(h1 - h0 > 40, 'memory probe: loading 3 pages raised the JS heap (%.0f -> %.0f MB)' % (h0, h1), (h0, h1))
    ok(h2 < h0 + 30 and est2 < 5, 'change 4: after clearing all three pages with X the heap is back near the empty page (%.0f MB empty, %.0f MB loaded, %.0f MB after; typed-array estimate %.0f -> %.0f MB)' % (h0, h1, h2, est1, est2), (h0, h1, h2, est1, est2))
    open('/workspace/dta-2.5.2/testlogs/memory_numbers.txt', 'w').write('empty %.1f MB | 3 pages loaded %.1f MB | after X-clearing all three %.1f MB | typed-array estimate %.1f -> %.1f MB\n' % (h0, h1, h2, est1, est2))
    # ---------- Other Tools X ----------
    tab(pg, 8); pg.set_input_files('#ig_file', '/home/box/agent-data/agents/4f3da069-3a8f-45ed-a466-8ef996bc452e/attachments/41b6b604548b3d0e591fe4518eceffde65751417cbacd81e7e9d886966562933.mat')
    pg.wait_for_selector('#igs_done', state='visible', timeout=60000); pg.click('#igs_done'); until(pg, "IgnUI.state.res", 120); pg.wait_for_timeout(800)
    ok(pg.is_visible('#dtaTabXo'), 'change 4+6: an X shows beside "Ignition Analysis ▾" when the active Other Tool has data')
    pg.screenshot(path=PROOF + 'AFTER-change4-6-other-tools-x-1440.png', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 90})
    pg.click('#dtaOtherBtn'); ok(pg.is_visible('#dtaOtherMenu #dtaTabX8'), 'change 4: the menu item for a tool with data carries an X too'); pg.keyboard.press('Escape')
    pg.click('#dtaTabXo'); pg.wait_for_selector('#dtaAsk [data-ask="ok"]', state='visible'); pg.click('#dtaAsk [data-ask="ok"]'); pg.wait_for_timeout(900)
    ok(J("CapBar.models[8].items().length") == 0 and not pg.is_visible('#dtaTabXo'), 'change 4+6: clearing Ignition via the X empties it')
    # ---------- fit with data loaded + long file names ----------
    pg.context.close(); pg = openpg(b); J = pg.evaluate
    for W in (1280, 1440):
        pg.set_viewport_size({'width': W, 'height': 900})
        tab(pg, 4); 
        if not J("__T4.files.length"): pg.set_input_files('#p_fileIn', ROBBY); until(pg, "__T4.files.length>=1", 180)
        pg.set_input_files('#p_fileIn', FILES[4][0]); until(pg, "__T4.files.length>=2", 180); pg.wait_for_timeout(1200)
        fit(pg, 'page 4 with 2 captures loaded @%d' % W)
        pg.screenshot(path=PROOF + 'AFTER-p4-with-data-%d.png' % W, clip={'x': 0, 'y': 0, 'width': W, 'height': 70})
        tab(pg, 2); 
        if not J("__K.files.length"): pg.set_input_files('#k_fileIn', ROBBY); until(pg, "__K.cap && __K.res", 120)
        pg.wait_for_timeout(600); fit(pg, 'page 2 with data @%d' % W)
        tab(pg, 7)
        if not J("__V.files.length"): pg.set_input_files('#v_fileIn', FILES[7]); until(pg, "__V.files.length>=2", 60)
        pg.wait_for_timeout(400); fit(pg, 'page 7 with 2 CSV files @%d' % W)
    # VIN
    tab(pg, 2); pg.click('#dtaVinBtn'); pg.wait_for_timeout(100); ok(pg.is_visible('#cbVin') and pg.is_visible('#cbVinDec'), 'VIN: the VIN button opens a popover with the VIN field + Decode')
    pg.fill('#cbVin', '1HGCM82633A004352'); pg.wait_for_timeout(200); ok('valid' in pg.inner_text('#cbVinStatus').lower(), 'VIN: field still validates', pg.inner_text('#cbVinStatus'))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(100); ok(not pg.is_visible('#cbVin') and '…' in pg.inner_text('#dtaVinBtn') or '4352' in pg.inner_text('#dtaVinBtn'), 'VIN: closed button shows the VIN tail', pg.inner_text('#dtaVinBtn'))
    # Collapse/Expand live in Settings
    J("DTASettings.open('app')"); pg.wait_for_timeout(200); ok(pg.is_visible('#ccCollapseAll') and pg.is_visible('#ccExpandAll'), 'Collapse all / Expand all moved to Settings > App & units'); 
    J("DTASettings.close()")
    # Known Good report
    kg = {}
    for k in range(1, 10): tab(pg, k); kg[k] = pg.is_visible('#dtaKg')
    open('/workspace/dta-2.5.2/testlogs/known_good_pages.txt', 'w').write(json.dumps(kg) + '\n'); print('Known Good button visible per page:', kg)
    ok(kg[5] is False and all(kg[k] for k in (1, 2, 3, 4, 6, 7, 8, 9)), 'Known Good button unchanged: shown on every page except Ford IDS', kg)
    # accessibility: tab order reaches the new controls
    tab(pg, 7); seq = []; pg.evaluate("document.activeElement && document.activeElement.blur(); window.scrollTo(0,0)")
    for _ in range(14): pg.keyboard.press('Tab'); seq.append(pg.evaluate("document.activeElement.id || document.activeElement.textContent.trim().slice(0,20)"))
    ok(all(x in seq for x in ('dtaPrint', 'dtaSettings', 'dtaKg', 'dtaVinBtn')), 'keyboard: Tab reaches the print icon, Known Good, Settings and VIN', seq)
    ok(not pg.errs, 'no page errors / console errors', pg.errs[:3])
    print('%d checks, %d failed' % (n[0], len(fails))); print('FAILS:', fails)
    b.close()
sys.exit(1 if fails else 0)
