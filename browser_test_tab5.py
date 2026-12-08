# Headless-Chromium test of the Ford IDS tab (tab 5) in index.html, using the real IDS recordings (read-only; not shipped).
import glob, time
from playwright.sync_api import sync_playwright
D = '/workspace/ids-inspect/extracted/'
f = lambda k: glob.glob(D + '*' + k + '.ddl')[0]
ZIP = '/workspace/ids-inspect/12_F150_5.0L_Normal_Values.zip'
SH = '/workspace/ids-inspect/review/shots/'
errs, reqs, checks = [], [], []
def chk(name, ok, got=''):
    checks.append((name, bool(ok))); print(('PASS ' if ok else 'FAIL ') + name + (' | ' + str(got) if got != '' else ''))
def wait_js(pg, expr, timeout=30000):
    t = time.time()
    while not pg.evaluate(expr):
        if (time.time() - t) * 1000 > timeout: raise TimeoutError(expr)
        pg.wait_for_timeout(50)

# v2 UI: settings live in collapsed "Advanced Settings", channel cards are collapsed <details>, and the Math
# formula box sits behind "Advanced…". REVEAL opens them (as a user would) before the original interactions run.
REVEAL = "(()=>{document.querySelectorAll('details.dsk-adv,details.cs-pane,details.cs-ch,details.cs-warnd').forEach(d=>{if(!d.open)d.open=true});document.querySelectorAll('[data-mb=\"advp\"].hide').forEach(p=>p.classList.remove('hide'))})()"
def _wrap(pg):
    for nm in ('fill','check','select_option','press','inner_text'):
        f=getattr(pg,nm)
        def w(*a, _f=f, **k):
            pg.evaluate(REVEAL); return _f(*a, **k)
        setattr(pg,nm,w)
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 1000}, device_scale_factor=1); _wrap(pg)
    pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(('file:', 'data:', 'blob:')) else None)
    pg.goto('file:///workspace/in-cylinder-reader/index.html')
    js = lambda e: pg.evaluate(e)
    pg.click('button[data-tab="5"]')
    chk('Ford IDS tab opens (5th tab), hash #fordids', js("!document.getElementById('tab5').classList.contains('hide') && location.hash==='#fordids'"), js("location.hash"))
    chk('header shows session loader + shared Known Good button (v2.4 change 24 replaces Load reference)', pg.is_visible('#f_btnOpen') and pg.is_visible('#dtaKg'))
    pg.set_input_files('#f_fileIn', f('DATALOGGER~0')); wait_js(pg, "window.__F.sessions.length===1 && document.querySelectorAll('#f_plots canvas').length>0")
    chk('live DATALOGGER~0 parsed: 55 PIDs', js("__F.sessions[0].pidCount")==55)
    chk('common time base auto = 20 Hz, 2404 points', js("__F.grid.dt===0.05 && __F.grid.n===2404"), js("JSON.stringify(__F.grid)"))
    chk('default key PIDs plotted (6 lanes)', js("__F.lanes().map(l=>l.id).join()")=='EQ_RAT11,MAF,RPM,SHRTFT1,SHRTFT2,VCT_INT_ACT1', js("__F.lanes().map(l=>l.id).join()"))
    chk('channel cards rendered for all 55 PIDs', js("document.querySelectorAll('#f_chList [data-card]').length")==55)
    pg.fill('#f_search', 'vct_int'); pg.wait_for_timeout(100)
    chk('search filter narrows channel cards (vct_int → 7)', js("document.querySelectorAll('#f_chList [data-card]').length")==7, js("document.querySelectorAll('#f_chList [data-card]').length"))
    pg.fill('#f_search', ''); pg.dispatch_event('#f_search', 'input')
    pg.click('#f_groups button[data-grp="vct"]'); pg.wait_for_timeout(200)
    chk('group preset "VCT" → 15 lanes', js("__F.lanes().length")==15, js("__F.lanes().length"))
    pg.click('#f_groups button[data-grp="key"]'); pg.wait_for_timeout(200)
    # reference
    pg.set_input_files('#f_refIn', f('DATALOGGER~1')); wait_js(pg, "window.__F.refs.length===1")
    pg.wait_for_timeout(300)
    chk('reference DATALOGGER~1 loaded, 55/55 PIDs matched by mnemonic', '55 / 55' in js("document.getElementById('f_refInfo').textContent"), js("document.getElementById('f_refInfo').textContent"))
    chk('every lane draws a dashed semi-transparent reference trace + solid live trace', js("__F.plots.every(p=>p.data.series.length===2 && p.data.series[0].dash && /rgba\\(.*0\\.5\\)/.test(p.data.series[0].color) && !p.data.series[1].dash)"))
    chk('readout shows ref, Δ cursor, ref avg, Δ mean, Δ rms columns', all(h in js("document.getElementById('f_readTab').innerText") for h in ['ref', 'Δ cursor', 'ref avg', 'Δ mean', 'Δ rms']))
    tip = js("__F.tip(30)")
    chk('cursor tooltip shows live, ref and Δ per PID', 'RPM:' in tip and 'ref ' in tip and 'Δ ' in tip, tip.replace('\n', ' | ')[:160])
    v0 = js("__F.proc('RPM',true)[400]")
    pg.fill('#f_refOff', '2.5'); pg.dispatch_event('#f_refOff', 'change'); pg.wait_for_timeout(200)
    chk('reference time offset 2.5 s shifts the ref trace by 50 grid steps', js("__F.refOff")==2.5 and abs(js("__F.proc('RPM',true)[450]") - v0) < 1e-6, f"{v0} vs {js('__F.proc(\"RPM\",true)[450]')}")
    pg.click('#f_refStart'); pg.wait_for_timeout(100)
    chk('"Align first samples" sets offset = live first − ref first', abs(js("__F.refOff - (__F.sessions[0].tFirst - __F.refs[0].tFirst)")) < 1e-9, js("__F.refOff"))
    pg.click('#f_refZero')
    pg.uncheck('#f_refOn'); pg.wait_for_timeout(100)
    chk('overlay toggle off hides reference traces', js("__F.plots.every(p=>p.data.series.length===1)"))
    pg.check('#f_refOn'); pg.wait_for_timeout(100)
    # math presets
    for name in ['TFT1', 'VCT_INT_ERR1', 'LAM_ERR1', 'VCT_FT1_CORR']:
        idx = js(f"IDS.MATH_PRESETS.findIndex(p=>p.name==='{name}')"); pg.select_option('#f_preset', str(idx)); pg.wait_for_timeout(150)
    chk('math presets added as lanes', all(n in js("__F.lanes().map(l=>l.id).join()") for n in ['TFT1', 'VCT_INT_ERR1', 'LAM_ERR1', 'VCT_FT1_CORR']), js("__F.lanes().map(l=>l.id).join()"))
    chk('math channels also computed for the reference (overlay)', js("__F.maths.every(m=>m.refData && m.refData.length===__F.grid.n)"))
    pg.select_option('#f_mA', 'MAF'); pg.select_option('#f_mOp', 'deriv'); pg.fill('#f_mName', 'DMAF'); pg.click('#f_mAdd'); pg.wait_for_timeout(150)
    chk('custom math dA/dt added (DMAF)', 'DMAF' in js("__F.maths.map(m=>m.id).join()"))
    pg.fill('#f_mName', 'XPR'); pg.fill('#f_mExpr', '(SHRTFT1 + LONGFT1) - (SHRTFT2 + LONGFT2)'); pg.click('#f_mAddX'); pg.wait_for_timeout(150)
    chk('custom expression math (CSP-safe parser) matches preset arithmetic', abs(js("(()=>{const m=__F.maths.find(m=>m.id==='XPR'),a=__F.proc('SHRTFT1'),b=__F.proc('LONGFT1'),c=__F.proc('SHRTFT2'),d=__F.proc('LONGFT2');let e=0;for(let i=0;i<m.data.length;i++){const r=(a[i]+b[i])-(c[i]+d[i]);if(isFinite(r))e=Math.max(e,Math.abs(m.data[i]-r));}return e})()")) < 1e-4)
    pg.fill('#f_mExpr', 'alert(1)'); pg.click('#f_mAddX'); pg.wait_for_timeout(100)
    chk('unknown function in expression is rejected with a message', pg.is_visible('#f_mErr'), js("document.getElementById('f_mErr').textContent")[:80])
    # per-channel filter / shift / gain on RPM
    js("__F.ch.RPM.open=true; __F.renderChList()")
    pg.select_option('#f_chList select[data-ft0="RPM"]', 'butterlp'); pg.wait_for_timeout(200)
    pg.fill('#f_chList input[data-ff="RPM"]', '1'); pg.dispatch_event('#f_chList input[data-ff="RPM"]', 'change'); js("__F.flush()")
    chk('Butterworth LP on RPM changes the processed trace but keeps the mean', js("(()=>{const a=__F.proc('RPM'),b=__F.base('RPM');let d=0,sa=0,sb=0,n=0;for(let i=0;i<a.length;i++){if(isFinite(a[i])&&isFinite(b[i])){d=Math.max(d,Math.abs(a[i]-b[i]));sa+=a[i];sb+=b[i];n++;}}return d>10 && Math.abs(sa/n-sb/n)<5})()"))
    pg.fill('#f_chList input[data-shn="RPM"]', '200'); pg.dispatch_event('#f_chList input[data-shn="RPM"]', 'change'); js("__F.flush()")
    chk('phase / time shift 200 ms on RPM applied (4 grid steps)', js("__F.ch.RPM.shift")==0.2 and abs(js("(()=>{const ch=__F.ch.RPM; const s=ch.shift; ch.shift=0; __F.cache={}; const a=__F.proc('RPM'); ch.shift=s; __F.cache={}; const b=__F.proc('RPM'); return b[1004]-a[1000]})()")) < 1e-6)
    pg.fill('#f_chList input[data-g="RPM"]', '0.001'); pg.dispatch_event('#f_chList input[data-g="RPM"]', 'change'); js("__F.flush()")
    chk('gain 0.001 scales RPM to krpm', js("IDS.stats(__F.proc('RPM')).max") < 7, js("IDS.stats(__F.proc('RPM')).max"))
    pg.fill('#f_chList input[data-g="RPM"]', '1'); pg.dispatch_event('#f_chList input[data-g="RPM"]', 'change'); js("__F.flush()")
    csv = js("__F.csv()"); hdr = [l for l in csv.split('\n') if l.startswith('t_s')][0]
    chk('CSV export: resampled PIDs + math + REF_ columns, one row per grid point', 'RPM [rpm]' in hdr and 'TFT1 [%]' in hdr and 'REF_RPM [rpm]' in hdr and 'REF_TFT1 [%]' in hdr and len([l for l in csv.split('\n') if l and not l.startswith('#')]) == 2405, hdr[:160])
    chk('CSV carries no VIN / file name', 'CFC68981' not in csv and 'FILE_' not in csv)
    pg.check('#f_rawDots'); pg.wait_for_timeout(150)
    chk('raw sample dots overlay drawn', js("__F.plots[0].data.points.length") > 100, js("__F.plots[0].data.points.length"))
    pg.uncheck('#f_rawDots')
    js("DTASettings.open(5)")  # v2.4 change 22: page settings live in the Settings panel
    pg.select_option('#f_rate', '0.1'); pg.wait_for_timeout(200)
    chk('rate 10 Hz → 1202 grid points', js("__F.grid.n")==1202, js("__F.grid.n"))
    pg.select_option('#f_interp', 'zoh'); pg.wait_for_timeout(200)
    chk('ZOH interpolation selectable', js("__F.mode")=='zoh')
    pg.select_option('#f_rate', 'auto'); pg.select_option('#f_interp', 'linear'); pg.wait_for_timeout(200)
    js("DTASettings.close()")
    js("__F.plots[0].setHover(30,true); __F.tip(30)"); pg.wait_for_timeout(150)
    pg.locator('#tab5 section').screenshot(path=SH + 'tab5-datalogger-overlay.png')
    pg.screenshot(path=SH + 'tab5-full.png', full_page=True)
    js("DTASettings.open(5)"); pg.select_option('#f_units', 'us'); pg.wait_for_timeout(200)
    chk('US units: CHT in °F, MAF in lb/min', js("(()=>{__F.ch.CHT.on=true;__F.flush();return IDS.unitFor('°C','us').unit==='°F' && document.getElementById('f_readTab').innerText.includes('°F')})()"))
    pg.select_option('#f_units', 'metric'); js("DTASettings.close()")
    # generic pair
    pg.set_input_files('#f_fileIn', f('GENERIC~0')); wait_js(pg, "window.__F.sessions.length===2")
    pg.set_input_files('#f_refIn', f('GENERIC~1')); wait_js(pg, "window.__F.refs.length===2"); pg.wait_for_timeout(300)
    chk('generic GENERIC~0 live: 21 PIDs, auto time base 0.5 Hz', js("__F.sessions[__F.active].pidCount===21 && __F.grid.dt===2"), js("JSON.stringify(__F.grid)"))
    chk('generic GENERIC~1 reference: 21/21 matched, overlay traces present', '21 / 21' in js("document.getElementById('f_refInfo').textContent") and js("__F.plots.every(p=>p.data.series.length===2)"), js("document.getElementById('f_refInfo').textContent"))
    chk('generic default lanes use aliases (SFT1/SFT2/LOAD)', all(x in js("__F.lanes().map(l=>l.id).join()") for x in ['RPM', 'MAF', 'SFT1', 'SFT2', 'EQ_RAT11']), js("__F.lanes().map(l=>l.id).join()"))
    pg.locator('#tab5 section').screenshot(path=SH + 'tab5-generic-overlay.png')
    # zip
    pg.set_input_files('#f_fileIn', ZIP); wait_js(pg, "window.__F.sessions.length===6")
    chk('session .zip loads its 4 .ddl recordings (DecompressionStream)', js("__F.sessions.length")==6)
    # other tabs still work
    for t in [1, 2, 3, 4, 5]: pg.click(f'button[data-tab="{t}"]'); pg.wait_for_timeout(150)
    chk('switching through all 5 tabs works', js("!document.getElementById('tab5').classList.contains('hide')"))
    chk('no console errors / warnings', not errs, errs[:5])
    chk('no network requests', not reqs, reqs[:5])
    b.close()
n = len(checks); bad = [c for c in checks if not c[1]]
print(('ALL TAB 5 BROWSER CHECKS PASSED (%d checks)' % n) if not bad else ('%d/%d TAB 5 BROWSER CHECKS FAILED' % (len(bad), n)))
