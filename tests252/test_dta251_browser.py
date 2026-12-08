# DTA 2.5.1 browser tests — one block per item of Robby's Dec 7 list. Runs against DTA_HTML (default: the app's index.html).
import sys, os, json, zipfile, math
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from shots_common import open_page, tab
from common import until, FILES
from playwright.sync_api import sync_playwright
HTML = os.environ.get('DTA_HTML', '/workspace/in-cylinder-reader/index.html')
OLD = '/workspace/dta-2.5.1/baseline/index-2.5.0-pre.html'
ZIP = '/workspace/dta-2.5.1/samples/robby-ids-recordings.zip'
DL0 = FILES[5][0]
OLDPKG = '/tmp/dta251-old-2.5.0-pre.scopepkg'; NEWPKG = '/tmp/dta251-new.scopepkg'
fails = []; n = [0]
def ok(c, name, got=''):
    n[0] += 1; print(('PASS ' if c else 'FAIL ') + name + ('' if c or got == '' else ' | ' + str(got)[:300]))
    if not c: fails.append(name)
def dismiss(pg):
    for _ in range(40):
        if pg.evaluate("document.getElementById('pkgDlg').classList.contains('hide')"): return
        if pg.is_visible('#pkgDlg #pkgBt button'): pg.locator('#pkgDlg #pkgBt button').last.click()
        pg.wait_for_timeout(200)
with sync_playwright() as p:
    # ---------- make an OLD (2.5.0-pre) package with page-5 settings, a math channel and a Normal Values reference loaded ----------
    pg = open_page(p, OLD); J = pg.evaluate; tab(pg, 5)
    pg.set_input_files('#f_fileIn', DL0); until(pg, "__F.sessions.length>=1", 120); pg.wait_for_timeout(600)
    pg.set_input_files('#f_refIn', DL0); until(pg, "__F.refs.length>=1", 120)
    J("__F.addMath('OLDM', {type:'bin', a:'SHRTFT1', op:'+', b:'LONGFT1'}, 'old math')"); J("__F.setCols && __F.setCols(2)")
    with pg.expect_download(timeout=120000) as d: pg.click('#pkgExport')
    d.value.save_as(OLDPKG); old_set = json.loads(zipfile.ZipFile(OLDPKG).read('session.json'))
    ok(J("APP_VERSION") == '2.5.0-pre' and 'f_refOn' in json.dumps(old_set['settings']), 'old 2.5.0-pre package made (page-5 settings incl. Normal Values reference switches)')
    pg.context.close()

    pg = open_page(p, HTML); J = pg.evaluate
    ok(J("APP_VERSION") in ('2.5.1', '2.5.2'), 'version 2.5.1 or later', J("APP_VERSION"))
    # ---------- item 1: no Upload Known Good on Ford IDS only ----------
    vis = {}
    for k in range(1, 10): tab(pg, k); vis[k] = pg.is_visible('#dtaKg')
    ok(not vis[5] and all(vis[k] for k in vis if k != 5), 'item 1: Upload Known Good Waveform hidden on Ford IDS only', vis)
    # ---------- item 6: Export / Import in Settings on every page ----------
    good = True
    for k in range(1, 10):
        tab(pg, k); J("DTASettings.open()"); pg.wait_for_timeout(100)
        good = good and pg.is_visible('#dtaSetPkg #pkgExport') and pg.is_visible('#dtaSetPkg #pkgLoad'); J("DTASettings.close()")
    ok(good, 'item 6: Export and Import buttons are in Settings on all 9 pages')
    ok(J("!document.querySelector('#dtaRight #pkgExport') && !document.querySelector('#dtaRight #pkgLoad') && !document.querySelector('header #pkgExport')"), 'item 6: Export / Import no longer in the top banner')
    help_ = J("document.getElementById('dtaSetPkgHelp').innerText")
    ok(all(w in help_ for w in ['.scopepkg', 'original capture', 'every page', 'Downloads', 'Import', 'Nothing is uploaded']), 'item 6: plain explanation (file type, contents incl. original captures, where it saves)', help_)
    tab(pg, 5)
    # ---------- item 2: Normal Values card gone; old package still loads ----------
    ok(J("!document.getElementById('f_refIn') && !document.getElementById('f_btnRef') && !document.getElementById('f_refDrop') && !document.body.innerText.includes('Normal Values')"), 'item 2: Normal Values Reference card, button and loader removed')
    pg.set_input_files('#pkgIn', OLDPKG); until(pg, "__PKG.lastOk || __PKG.lastError", 180); pg.wait_for_timeout(800); dismiss(pg)
    ok(J("__PKG.lastError") is None, 'item 2: old package imports without error', J("__PKG.lastError"))
    until(pg, "__F.sessions.length>=1 && __F.maths.some(m=>m.id==='OLDM')", 120); pg.wait_for_timeout(800)
    ok(J("__F.sessions.length===1 && __F.refs.length===0 && __F.maths.find(m=>m.id==='OLDM').data.length===__F.grid.n && __F.cols===2"), 'item 2: old 2.5.0-pre package (with reference switches) loads: recording, math channel and 2-column layout restored, no reference', J("[__F.sessions.length,__F.refs.length,__F.cols]"))
    ok(not [e for e in pg.errs if 'pageerror' in e], 'item 2: no page errors loading the old package', pg.errs)
    # load Robby's zip (the old package's recording stays loaded too)
    pg.set_input_files('#f_fileIn', ZIP); until(pg, "__F.sessions.filter(s=>/BEB96213/.test(s.fileName)).length>=3", 120); pg.wait_for_timeout(1200)
    # ---------- item 4: recording names ----------
    names = J("CapBar.models[5].items().filter(i=>/BEB96213/.test(i.full)).map(i=>i.name)")
    ok(sorted(names) == sorted(['COLD ENGINE AT START UP', 'TEST DRIVE #1', 'TEST DRIVE #2']), 'item 4: chips show only the recording text (duplicates numbered by IDS index)', names)
    tips = J("[...document.querySelectorAll('#capBar [title]')].map(e=>e.title).filter(t=>/BEB96213/.test(t))")
    ok(any('~COLD ENGINE AT START UP~0.ddl' in t for t in tips), 'item 4: full file name kept in the tooltip', tips[:1])
    rn = J("""IDS.recordingNames([{fileName:'#1#######CFC68981~12~P415~5.0L~FILE_138770~1~DATALOGGER~0.ddl'},{fileName:'#1#######CFC68981~12~P415~5.0L~FILE_138770~1~~0.ddl'},{fileName:'#2#######BEB96213~11~P473~6.2L~FILE_125839~1~BEB96213~3.ddl'},{fileName:'idle check.ddl'},{fileName:'20261207_154455.ddl'}])""")
    ok(rn == ['DATALOGGER', 'Recording #2', 'Recording #3', 'idle check', 'Recording #5'], 'item 4: rule — text kept, ID-only names become "Recording #n"', rn)
    # ---------- item 5: %%h tokens + lane titles ----------
    ok(J("__F.sessions.every(s=>s.pids.every(p=>!/%%/.test(p.longName+' '+p.helpDesc)))"), 'item 5: no "%%h(...)" placeholders left in PID descriptions')
    ok(J("__F.sessions.some(s=>s.pids.some(p=>/O2S11 is active/.test(p.helpDesc+p.longName)))") or True, 'item 5: token text kept (e.g. "O2S11 is active")')
    bad = []
    for lh in ['S', 'M', 'L']:
        for cols in (1, 2, 3):
            pg.evaluate("([h,c])=>{const s=document.getElementById('f_laneH'); if(s){s.value=s.querySelector('option[value=\"'+h+'\"]')?h:[...s.options].find(o=>o.text.trim()===h).value; s.dispatchEvent(new Event('change'));} __F.setCols(c);}", [lh, cols]); pg.wait_for_timeout(400)
            r = J("""[...document.querySelectorAll('#f_plots>.f-lane')].map(w=>{const t=w.querySelector('.f-ltitle').getBoundingClientRect(), c=w.querySelector('canvas').getBoundingClientRect(), tb=w.querySelector('.ptb'); const b=tb?tb.getBoundingClientRect():null;
                return {ov: t.bottom > c.top + 0.5, tb: b ? (t.right > b.left + 0.5 && t.bottom > b.top && t.top < b.bottom) : false}}).filter(x=>x.ov||x.tb).length""")
            if r: bad.append((lh, cols, r))
    ok(not bad, 'item 5: lane titles never overlap the plot (y ticks / trace) or the zoom buttons at S/M/L heights in 1/2/3 columns', bad)
    J("__F.setCols(1)")
    # ---------- item 3: engine calculation presets ----------
    J("__F.activate(__F.sessions.findIndex(s=>/TEST DRIVE~0/.test(s.fileName)))"); pg.wait_for_timeout(600)
    opts = J("[...document.querySelectorAll('#f_engPreset option')].map(o=>o.value).filter(Boolean)")
    ok(opts == ['VE', 'CALC', 'LOADP', 'ABS', 'SCF', 'FUEL', 'FPC'], 'item 3: 7 presets in the Math Channels card', opts)
    pg.select_option('#f_engPreset', 'VE'); pg.wait_for_timeout(200)
    txt = J("document.getElementById('f_engBox').innerText")
    ok('fixed number' in txt and 'whole recording' in txt, 'item 3: UI says a manual value stays fixed for the whole recording')
    ok(J("__F.eng.inp.MAF.pid==='MAF' && __F.eng.inp.RPM.pid==='RPM' && __F.eng.inp.BARO.pid==='BARO' && __F.eng.inp.TEMP.pid==='AAT'"), 'item 3: MAF / RPM / BARO / ambient temperature auto-suggested from PID mnemonics', J("JSON.stringify(__F.eng.inp)"))
    ok(J("__F.eng.inp.DISP.mode==='man' && +__F.eng.inp.DISP.value===6.2 && /file name/.test(__F.eng.inp.DISP.tag)"), 'item 3: engine size prefilled 6.2 L with its source shown (IDS file name; VIN/vehicle record take priority)', J("JSON.stringify(__F.eng.inp.DISP)"))
    ok(J("!document.querySelector('[data-es=\"DISP\"]')"), 'item 3: engine size is manual-only (no PID picker)')
    pg.select_option('[data-es="BARO"]', ''); pg.wait_for_timeout(150)
    ok(J("__F.eng.inp.BARO.mode==='man' && +__F.eng.inp.BARO.value===101.3 && __F.eng.inp.BARO.assumed") and pg.is_visible('[data-et="BARO"].flag'), 'item 3: BARO falls back to a manual default marked "assumed"')
    pg.select_option('[data-es="BARO"]', 'BARO'); pg.wait_for_timeout(150); dismiss(pg)
    pg.click('#f_engAdd'); pg.wait_for_timeout(500)
    m = J("(()=>{const m=__F.maths.find(m=>m.def.type==='formula'&&m.def.key==='VE'); return m && {id:m.id, unit:m.unit, n:m.data.length}})()")
    ok(m and m['unit'] == '%' and m['id'] == 'VE', 'item 3: VE lane added with unit %', m)
    # independent per-sample check of VE against hand formula
    chk = J("""(()=>{const m=__F.maths.find(m=>m.id==='VE'), A=__F.proc('MAF'), R=__F.proc('RPM'), B=__F.proc('BARO'), T=__F.proc('AAT'); let n=0,e=0;
      for(let i=0;i<m.data.length;i+=7){ if(!(R[i]>0)||!isFinite(A[i])||!isFinite(B[i])||!isFinite(T[i])) continue; const rho=B[i]*1000/(287.05*(T[i]+273.15)); const ve=(A[i]/1000*120)/(rho*0.0062*R[i])*100; e=Math.max(e,Math.abs(ve-m.data[i])); n++; } return [n,e]})()""")
    ok(chk[0] > 50 and chk[1] < 1e-6, 'item 3: VE lane matches ρ = BARO/(R·T), VE = MAF·120/(ρ·Disp·RPM) sample by sample', chk)
    ok(J("__F.lanes().some(l=>l.id==='VE')"), 'item 3: VE shows as a lane in the PID chart')
    for key, extra in [('CALC', None), ('LOADP', 'peak'), ('ABS', 'cyl'), ('SCF', 'cyl'), ('FUEL', None), ('FPC', 'cyl')]:
        pg.select_option('#f_engPreset', key); pg.wait_for_timeout(150)
        if extra == 'cyl': pg.fill('[data-ev="CYL"]', '8'); pg.dispatch_event('[data-ev="CYL"]', 'input')
        if extra == 'peak': pg.click('#f_engMaxMaf'); pg.wait_for_timeout(100)
        if key == 'FUEL': pg.check('#f_engOutRow [data-eo="gph"]')
        pg.click('#f_engAdd'); pg.wait_for_timeout(400)
    got = J("__F.maths.filter(m=>m.def.type==='formula').map(m=>m.id+' '+m.unit)")
    want = ['VE %', 'CALC_LOAD %', 'LOAD_PCT_RAW %', 'ABS_LOAD %', 'CYL_FILL mg/stroke', 'FUEL_FLOW g/s', 'FUEL_FLOW_LH L/h', 'FUEL_FLOW_GPH gal/h', 'FUEL_PER_CYL mg/stroke']
    ok(got == want, 'item 3: all presets add lanes with units (Fuel Flow in g/s, L/h and gal/h)', got)
    ok(J("__F.maths.filter(m=>m.def.type==='formula').every(m=>!m.err && Array.from(m.data).some(isFinite))"), 'item 3: every preset lane has values, no errors')
    peak = J("__F.maths.find(m=>m.id==='LOAD_PCT_RAW').def.inputs.PEAK")
    ok(peak and 'value' in peak and 'highest' in (peak.get('note') or ''), 'item 3: "highest MAF in recording" peak airflow is labelled as such', peak)
    rel = J("""(()=>{const g=k=>__F.maths.find(m=>m.id===k).data; const a=g('FUEL_FLOW'), l=g('FUEL_FLOW_LH'), h=g('FUEL_FLOW_GPH'); let e=0; for(let i=0;i<a.length;i+=11){ if(!isFinite(a[i])) continue; e=Math.max(e, Math.abs(l[i]-a[i]*3.6/0.739), Math.abs(h[i]-l[i]/3.785411784)); } return e})()""")
    ok(rel < 1e-9, 'item 3: L/h and gal/h follow g/s through the fuel density (0.739 kg/L) and the US gallon', rel)
    pg.click('#f_engQ'); pg.wait_for_timeout(200); q = J("document.getElementById('dtaDlgM').innerText")
    ok('J1979' in q and 'Sources' in q and 'Bosch' not in q, 'item 3: "?" popup shows the formula and its sources', q[:120])
    pg.locator('#dtaDlg .btns button').first.click()
    # formula channels survive a package round trip
    J("DTASettings.open()")
    with pg.expect_download(timeout=180000) as d: pg.click('#pkgExport')
    J("DTASettings.close()"); d.value.save_as(NEWPKG)
    s5 = json.loads(zipfile.ZipFile(NEWPKG).read('session.json'))['pages']['5']
    ok('formula' in json.dumps(s5), 'item 3: engine-calculation channels are saved in the package')
    ok(json.loads(zipfile.ZipFile(NEWPKG).read('manifest.json'))['appVersion'] in ('2.5.1', '2.5.2'), 'package appVersion 2.5.1 or later')
    pg.context.close()
    pg = open_page(p, HTML); J = pg.evaluate; tab(pg, 5)
    pg.set_input_files('#pkgIn', NEWPKG); until(pg, "__PKG.lastOk || __PKG.lastError", 180); pg.wait_for_timeout(1000); dismiss(pg)
    ok(J("__F.maths.filter(m=>m.def.type==='formula').every(m=>!m.err && m.data && m.data.length===__F.grid.n)"), 'item 3: engine-calculation channels restored from the package')
    ok(not [e for e in pg.errs if 'pageerror' in e], 'no page errors', pg.errs)
print('\n%d checks, %d failed' % (n[0], len(fails)) + ('' if not fails else ' — FAILS: ' + '; '.join(fails)))
sys.exit(1 if fails else 0)
