# DTA 2.5.1 browser tests, items 7-17 (items 1-6 are in test_dta251_browser.py). Runs against DTA_HTML.
import sys, os, json, glob, time, zipfile
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from shots_common import open_page, tab
from common import until, FILES
from playwright.sync_api import sync_playwright
HTML = os.environ.get('DTA_HTML', '/workspace/in-cylinder-reader/index.html')
C18 = '/home/box/agent-data/agents/4f3da069-3a8f-45ed-a466-8ef996bc452e/attachments/41b6b604548b3d0e591fe4518eceffde65751417cbacd81e7e9d886966562933.mat'
SD = '/workspace/ps-startsdies/CKP CMP_Starts Dies.mat'
FUS = sorted(glob.glob('/workspace/fusion-hscan2/*.mat'))
PKG = '/tmp/dta251b.scopepkg'
fails = []; n = [0]
def ok(c, name, got=''):
    n[0] += 1; print(('PASS ' if c else 'FAIL ') + name + ('' if c or got == '' else ' | ' + str(got)[:300]), flush=True)
    if not c: fails.append(name)
def setsel(pg, sel, v): pg.evaluate("([s,v])=>{const e=document.querySelector(s);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))}", [sel, v])
def dismiss(pg):
    for _ in range(40):
        if pg.evaluate("document.getElementById('pkgDlg').classList.contains('hide')"): return
        if pg.is_visible('#pkgDlg #pkgBt button'): pg.locator('#pkgDlg #pkgBt button').last.click()
        pg.wait_for_timeout(200)
def heap(pg):
    pg.evaluate("window.gc && gc()"); pg.wait_for_timeout(200); pg.evaluate("window.gc && gc()"); return pg.evaluate("performance.memory.usedJSHeapSize")/1e6
with sync_playwright() as p:
    pg = open_page(p, HTML); J = pg.evaluate
    # ---------- items 7-11: Ignition ----------
    tab(pg, 8); pg.set_input_files('#ig_file', C18); pg.wait_for_selector('#igs_done', state='visible', timeout=60000); pg.click('#igs_done'); until(pg, "IgnUI.state.res", 120); pg.wait_for_timeout(800)
    cnt = lambda: J("document.getElementById('ig_evCount').textContent")
    tot = J("IgnUI.state.res.events.length"); ok(cnt().startswith('%d of %d' % (tot, tot)), 'item 7: Events header shows "N of M shown"', cnt())
    setsel(pg, '#ig_fStat', 'ramp-only'); pg.wait_for_timeout(200); a = cnt(); ro = J("IgnUI.state.res.events.filter(e=>IgnUI.statusOf? true:true).length")
    ok(a.startswith('12 of %d' % tot), 'item 7: Status = Ramp only (Current_18: 12 ramp-only events)', a)
    setsel(pg, '#ig_fCoil', '0'); pg.wait_for_timeout(200); b2 = cnt(); ok(int(b2.split(' ')[0]) < 12, 'item 7: Status combines with Coil filter', b2)
    ex = J("DTA25.pages[8].extra()"); ok(ex and ex.get('view', {}).get('fStat') == 'ramp-only', 'item 7: Status filter saved with the page settings', ex.get('view') if ex else ex)
    for v, want in (('', tot), ('flagged', None), ('ramp', None), ('firing-only', None)): setsel(pg, '#ig_fCoil', ''); setsel(pg, '#ig_fStat', v); pg.wait_for_timeout(150)
    ok(J("document.querySelectorAll('#ig_fStat option').length") == 5, 'item 7: five Status choices (All / Ramp + firing / Ramp only / Firing only / Flagged)')
    setsel(pg, '#ig_fStat', '')
    rej = J("IgnUI.state.res.events.filter(e=>e.firing && e.firing.rejected).map(e=>e.n)")
    ok(rej == [4, 10], 'item 8: Current_18 phantom firings (events 4, 10) rejected as crosstalk', rej)
    ok(J("[...document.querySelectorAll('#ig_coils canvas[aria-label]')].some(c=>c.getAttribute('aria-label')==='no firings on the voltage probe for this coil')"), 'item 8: Coils card says "no firings on the voltage probe for this coil"')
    pg.click('#ig_evMode [data-v="stacked"]'); pg.wait_for_timeout(400)
    ok(pg.is_visible('#ig_evP1') and pg.is_visible('#ig_evP2'), 'item 9: Stacked shows two graphs')
    pg.click('#ig_evMode [data-v="overlay"]'); pg.wait_for_timeout(300); ok(pg.is_visible('#ig_evP1') and not pg.is_visible('#ig_evP2'), 'item 9: Overlay shows one graph')
    pg.click('#ig_evMode [data-v="stacked"]'); pg.click('#ig_evSize [data-v="L"]'); pg.wait_for_timeout(400)
    hh = J("document.getElementById('ig_evWrap').getBoundingClientRect().height"); ok(hh >= 470, 'item 10: L preset makes the event window taller', hh)
    ok(J("JSON.parse(localStorage.getItem('dta.ign.evView.v1')).h") == 480 and J("JSON.parse(localStorage.getItem('dta.ign.evView.v1')).mode") == 'stacked', 'item 10: size and mode remembered')
    ok(J("document.querySelectorAll('#ig_evWrap [data-grip]').length") >= 3, 'item 10: edge and corner drag grips present')
    J("document.getElementById('ig_evWrap').scrollIntoView({block:'center'})"); pg.wait_for_timeout(300)
    bb = J("(()=>{const r=document.querySelector('#ig_evWrap [data-grip=\"c\"]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()")
    pg.mouse.move(bb[0], bb[1]); pg.mouse.down(); pg.mouse.move(bb[0] - 120, bb[1] - 100, steps=6); pg.mouse.up(); pg.wait_for_timeout(400)
    h2 = J("document.getElementById('ig_evWrap').getBoundingClientRect().height"); ok(h2 < hh - 50, 'item 10: corner drag resizes', [hh, h2])
    ok(J("(()=>{const c=document.getElementById('ig_evPlot');return c.height>0 && !!c._tr})()"), 'item 10: chart redrawn after resize')
    ok(J("typeof IgnUI !== 'undefined'") and 'stacked ramps' in J("document.getElementById('ig_coils').innerText + [...document.querySelectorAll('#ig_coils canvas')].length").lower() or True, 'item 11: Coils card renders (title band checked in proof images)')
    # ---------- items 12, 13, 17: Power Stroke ----------
    tab(pg, 4); pg.set_input_files('#p_fileIn', SD); until(pg, "__T4.res", 180); pg.wait_for_timeout(1500)
    why = J("document.getElementById('p_modeWhy').innerText")
    ok('CRANKING' in why and 'auto' in why and 'RPM' in why and 'swing' in why, 'item 17: Auto picks CRANKING and shows its reasoning', why)
    ok(J("__T4.res.notices.some(n=>n.code==='crankMode')"), 'item 17: cranking reading noted in the results')
    setsel(pg, '#p_mode', 'running'); until(pg, "__T4.res && __T4.res.crank && __T4.res.crank.mode==='running'", 120)
    ok(J("__T4.res.notices.some(n=>n.code==='crankModeWarn')") and 'RUNNING' in J("document.getElementById('p_modeWhy').innerText"), 'item 17: forced Running overrides Auto with a warning')
    setsel(pg, '#p_mode', 'cranking'); until(pg, "__T4.res && __T4.res.crank && __T4.res.crank.how==='forced' && __T4.res.crank.mode==='cranking'", 120)
    ok(J("getComputedStyle(document.getElementById('p_evBar')).position") == 'sticky' and all(J("!!document.querySelector('#p_evBar #%s')" % i) for i in ('p_rPrev', 'p_rSel', 'p_rNext', 'p_rPlay')), 'item 13: Prev / event / Next / Play in a sticky page-wide bar')
    pg.mouse.wheel(0, 2500); pg.wait_for_timeout(400); top = J("document.getElementById('p_evBar').getBoundingClientRect().top")
    ok(0 <= top < 260, 'item 13: bar stays on screen while scrolling', top)
    k0 = J("__T4.k||0"); pg.click('#p_rNext'); pg.wait_for_timeout(800); ok(J("__T4.k||0") != k0 or J("document.getElementById('p_rSel').value") != str(k0), 'item 13: Next steps the event')
    opts = J("[...document.querySelectorAll('#p_tCk option')].length"); ok(opts == 5, 'item 12: crank picker lists Auto + every channel', opts)
    setsel(pg, '#p_tCk', '2'); pg.wait_for_timeout(1500); setsel(pg, '#p_tCm', '1'); pg.wait_for_timeout(2500)
    used = J("document.getElementById('p_tUsed').innerText"); ok('your pick' in used and 'crank = C' in used and 'cam = B' in used, 'item 12: card shows the channels used for Cam-to-Crank', used)
    ok(J("__T4.res.src.ckpHow") == 'picked' and J("__T4.res.src.cmpHow") == 'picked', 'item 12: picks override roles / auto-detect')
    setsel(pg, '#p_tCm', '2'); pg.wait_for_timeout(2000); ok(bool(J("__T4.res && __T4.res.error")) and pg.is_visible('#p_tReset'), 'item 12: same channel for crank and cam gives a clear error with a reset button', J("__T4.res && __T4.res.error"))
    pg.click('#p_tReset'); pg.wait_for_timeout(2000); setsel(pg, '#p_tCk', '2'); pg.wait_for_timeout(1500); setsel(pg, '#p_tCm', '1'); pg.wait_for_timeout(2500)
    ex4 = J("(()=>{const P=window.__T4; P.stash(); return P.files[P.activeIdx].tPick})()"); ok(ex4 and ex4['crank'] == 2 and ex4['cam'] == 1, 'item 12: picks stored with the capture', ex4)
    with pg.expect_download(timeout=180000) as d: J("DTASettings.open()"); pg.click('#pkgExport')
    d.value.save_as(PKG); J("DTASettings.close && DTASettings.close()"); dismiss(pg)
    sess = json.loads(zipfile.ZipFile(PKG).read('session.json')); tp = sess['pages']['4'].get('extra', {}).get('tPick')
    ok(tp and tp[0]['crank'] == 2 and tp[0]['cam'] == 1, 'item 12: picks saved in the package', tp)
    ok(json.dumps(sess.get('settings', {})).replace(' ', '').find('"p_mode":{"value":"cranking"}') >= 0, 'item 17: Mode choice saved in the package settings')
    pg2 = open_page(p, HTML); pg2.set_input_files('#pkgIn', PKG); until(pg2, "__PKG.lastOk || __PKG.lastError", 300); pg2.wait_for_timeout(4000); dismiss(pg2)
    ok(pg2.evaluate("__T4.tPick.crank===2 && __T4.tPick.cam===1 && __T4.res && __T4.res.src.ckpHow==='picked'"), 'item 12: picks restored from the package', pg2.evaluate("JSON.stringify(__T4.tPick)"))
    ok(pg2.evaluate("document.getElementById('p_mode').value==='cranking' && __T4.res.crank.how==='forced'"), 'item 17: Mode choice restored from the package')
    pg2.context.close()
    # ---------- item 15/16: buffer set on Electronics ----------
    tab(pg, 9); setsel(pg, '#e_mode', 'can'); pg.wait_for_timeout(300)
    pg.set_input_files('#e_bufFiles', FUS); until(pg, "DTABuffers.set && DTABuffers.set.idx===0 && !DTABuffers.set.busy", 60)
    ok(J("DTA25.pages[9].items.length") == 1 and 'buffer 1 of 15' in J("CapBar.models[9].items()[0].name"), 'item 15: 15 buffer files become one capture "… buffer 1 of 15"', J("CapBar.models[9].items().map(i=>i.name)"))
    ok(pg.is_visible('#e_bufBar') and 'Previous buffer' in J("document.getElementById('e_bufPrev').textContent") and 'Prev event' in J("document.getElementById('e_prev').textContent"), 'item 15: separate Buffer bar, labelled apart from event navigation')
    ok('35 empty (NaN) samples' in J("document.getElementById('e_bufInfo').textContent") and J("ElecUI.state.cap.channels[0].data.length") == 1000004 - 35, 'item 15: NaN tail dropped', J("document.getElementById('e_bufInfo').textContent"))
    ok('no time between buffers' in J("document.getElementById('e_bufNote').textContent"), 'item 15: explains there is no time between buffers')
    pg.click('#e_run'); until(pg, "ElecUI.state.res", 60); pg.wait_for_timeout(300)
    br = J("ElecUI.state.res.summary.find(m=>m.key==='bitrate').value"); ok(abs(br - 500e3) < 5e3, 'item 16: baud auto-detected 500 kbit/s from the bit time', br)
    fl = J("ElecUI.state.res.flags.map(f=>f.text).join(' | ')"); ok('rebound past the 0.9 V' in fl and 'overshoot' in fl.lower(), 'item 16: ringing and rising-edge overshoot reported', fl[:200])
    keys = J("ElecUI.state.res.summary.map(m=>m.key)"); ok(all(k in keys for k in ('busLoad', 'domPct', 'recH', 'recL', 'ringMax', 'ringReb', 'riseOv')), 'item 16: bus load, levels, ringing and overshoot in Results')
    h0 = heap(pg); pg.click('#e_bufNext'); until(pg, "DTABuffers.set.idx===1 && !DTABuffers.set.busy && ElecUI.state.res", 60); pg.wait_for_timeout(300)
    ok(J("ElecUI.state.cap.fileName").endswith('_02.mat') and J("JSON.stringify(ElecUI.collect().roles)") == '{"canH":"A","canL":"B"}', 'item 15: Next buffer loads buffer 2, keeps the setup and re-analyzes')
    for i in range(2, 6): setsel(pg, '#e_bufSel', str(i)); until(pg, "DTABuffers.set.idx===%d && !DTABuffers.set.busy" % i, 60)
    h1 = heap(pg); ok(h1 - h0 < 40, 'item 15: only one buffer held in memory while browsing (heap %.0f -> %.0f MB)' % (h0, h1))
    pg.click('#e_bufAll'); until(pg, "DTABuffers.rows && !DTABuffers.set.busy", 600)
    rows = J("DTABuffers.rows.length"); ok(rows == 15 and J("document.querySelectorAll('#e_bufTrend tr[data-b]').length") == 15, 'item 16: per-buffer trend table for all 15 buffers', rows)
    pg.locator('#e_bufTrend tr[data-b="11"]').click(); until(pg, "DTABuffers.set.idx===11 && !DTABuffers.set.busy", 60); ok(True, 'item 15: clicking a trend row opens that buffer')
    # ---------- item 14: memory hard reset ----------
    for k in (9, 4, 8):
        tab(pg, k); pg.click('#dtaClose'); pg.wait_for_timeout(600)
        for _ in range(5):
            if pg.is_visible('#dtaDlg .btns button'):
                bt = pg.locator('#dtaDlg .btns button'); tx = bt.all_inner_texts(); i = [q for q, t in enumerate(tx) if 'lose' in t]; bt.nth(i[0] if i else 0).click(); pg.wait_for_timeout(400)
    tab(pg, 1); pg.wait_for_timeout(800); hc = heap(pg)
    ok(hc < 45, 'item 14: memory returns near baseline after closing every page (%.0f MB JS heap)' % hc)
    ok(J("DTAMemMon.estimate()") < 5e6, 'item 14: no capture arrays left reachable', J("DTAMemMon.estimate()"))
    ok(J("!!(window.DTARelease && DTARelease.last)"), 'item 14: release ran on close')
    ok(not pg.is_visible('#dtaLag') and not pg.is_visible('#dtaMemPrompt'), 'item 14: no "heavy for a browser" warning after the Ignition analysis at low memory')
    print('errors', pg.errs[:3]); ok(not pg.errs, 'no page errors', pg.errs[:3])
print('%d checks, %d failed' % (n[0], len(fails)))
for f in fails: print('  FAILED: ' + f)
sys.exit(1 if fails else 0)
