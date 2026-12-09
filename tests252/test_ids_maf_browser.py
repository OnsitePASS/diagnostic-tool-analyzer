# DTA ids-maf-pid: browser test of the Ford IDS "Engine calculations" inputs. Synthetic recordings only.
#   DTA_HTML=/path/to/index.html python3 test_ids_maf_browser.py     (needs the IDS tool's tools/make_synthetic_ddl.py: set IDS_TOOL)
import sys, os, math
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
IDS_TOOL = os.environ.get('IDS_TOOL', '/workspace/tools-github/ford-ids-log-tool/tools')
sys.path.insert(0, IDS_TOOL)
from shots_common import open_page, tab
from common import until
from playwright.sync_api import sync_playwright
import make_synthetic_ddl as M
HTML = os.environ.get('DTA_HTML', '/workspace/in-cylinder-reader/index.html')
fails = []; n = [0]
def ok(c, name, got=''):
    n[0] += 1; print(('PASS ' if c else 'FAIL ') + name + ('' if c or got == '' else ' | ' + str(got)[:300]))
    if not c: fails.append(name)
BASE = list(M.PIDS)
def variant(name, edit):
    pids = edit([tuple(p) for p in BASE]); M.PIDS[:] = pids
    path = '/tmp/ids_maf_%s.ddl' % name; open(path, 'wb').write(M.build()); M.PIDS[:] = BASE; return path, len(pids)
def swap(pids, target, **kw):
    out = []
    for p in pids:
        if p[0] == target:
            q = list(p)
            for k, v in kw.items(): q[{'mn': 0, 'long': 1, 'conv': 2, 'cat': 3, 'un': 4}[k]] = v
            p = tuple(q)
        out.append(p)
    return out
# A: normal (MAF in g/s).  B: airflow PID with a different mnemonic, shown in lb/min (US units).  C: only a voltage and a frequency "MAF" PID.  D: no airflow PID at all.
A, nA = variant('A', lambda p: p)
B, nB = variant('B', lambda p: swap(p, 'MAF', mn='AIRMASS', long='Mass Air Flow Rate'))
C, nC = variant('C', lambda p: swap(swap(p, 'MAF', mn='MAF_V', long='Mass Air Flow Sensor Voltage', cat='VOLT', un='V'), 'SPARKADV', mn='MAF_HZ', long='Mass Air Flow in Frequency', cat='FREQ', un='freq'))
D, nD = variant('D', lambda p: [q for q in p if q[0] != 'MAF'])
def load(pg, path):
    pg.set_input_files('#f_fileIn', path); until(pg, "__F.sessions.length>=1", 120); pg.wait_for_timeout(500)
def opts(J, k):
    return J("(k=>{const s=document.querySelector('[data-es=\"'+k+'\"]'); if(!s) return null; return {n:[...s.querySelectorAll('option')].length-1, groups:[...s.querySelectorAll('optgroup')].map(g=>[g.label,[...g.querySelectorAll('option')].map(o=>o.value)])}})", k) if False else J("(()=>{const s=document.querySelector('[data-es=\"%s\"]'); if(!s) return null; return {n:[...s.querySelectorAll('option')].length-1, groups:[...s.querySelectorAll('optgroup')].map(g=>[g.label,[...g.querySelectorAll('option')].map(o=>o.value)])}})()" % k)
with sync_playwright() as p:
    errs = []
    pg = open_page(p, HTML); J = pg.evaluate; tab(pg, 5)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    # ---------- A ----------
    load(pg, A); pg.select_option('#f_engPreset', 'VE'); pg.wait_for_timeout(250)
    o = opts(J, 'MAF')
    ok(o and o['n'] == nA, 'A: the MAF input lists every PID of the recording (%d of %d)' % (o and o['n'], nA), o and o['n'])
    ok(o and o['groups'][0][0].startswith('Suggested for mass air flow') and o['groups'][0][1] == ['MAF'], 'A: MAF is in the "Suggested" group and pre-selected', o and o['groups'][0])
    ok(J("__F.eng.inp.MAF.mode==='pid' && __F.eng.inp.MAF.pid==='MAF' && __F.eng.inp.MAF.pidFit===true"), 'A: MAF (g/s) preselected, unit fits so no unit box is shown', J("JSON.stringify(__F.eng.inp.MAF)"))
    ok(not pg.is_visible('[data-pu="MAF"]'), 'A: no extra unit box when the file already gives a usable unit')
    # every PID-capable input has the full list; constants stay manual
    allfull = {k: (opts(J, k) or {}).get('n') for k in ('MAF', 'RPM', 'BARO', 'TEMP')}
    ok(all(v == nA for v in allfull.values()), 'A: MAF, RPM, BARO and TEMP each list all %d PIDs (not only ones whose unit matched)' % nA, allfull)
    ok(all(opts(J, k) is None for k in ('DISP', 'CYL')), 'A: engine size and cylinder count stay manual-only (constants)')
    ok(J("[...document.querySelectorAll('[data-es=\"MAF\"] option')].some(o=>/Mass Air Flow/.test(o.textContent))"), 'A: each option also shows the PID long name')
    for key, mans in (('FUEL', ('AFR', 'RHOF')), ('LOADP', ()), ('FPC', ('CYL', 'AFR', 'INJ'))):
        pg.select_option('#f_engPreset', key); pg.wait_for_timeout(200)
        r = {k: opts(J, k) for k in ('MAF', 'LAM', 'PEAK') if J("!!document.querySelector('[data-es=\"%s\"]')" % k)}
        ok(all(v['n'] == nA for v in r.values()) and all(opts(J, k) is None for k in mans), '%s: every PID-capable input (%s) lists all PIDs; constants (%s) are manual' % (key, ','.join(r), ','.join(mans)), r)
    # ---------- B: lb/min, found by name ----------
    pg.goto('about:blank'); pg = open_page(p, HTML); J = pg.evaluate; tab(pg, 5); pg.on('pageerror', lambda e: errs.append(str(e)))
    load(pg, B); pg.select_option('#f_units', 'us'); pg.wait_for_timeout(500); pg.select_option('#f_engPreset', 'VE'); pg.wait_for_timeout(250)
    ok(J("__F.eng.inp.MAF.pid==='AIRMASS'"), 'B: an airflow PID with another mnemonic (AIRMASS, "Mass Air Flow Rate") is auto-suggested by its name', J("JSON.stringify(__F.eng.inp.MAF)"))
    ok(J("__F.uf(__F.sessions[0].pids.find(p=>p.id==='AIRMASS')).unit") == 'lb/min', 'B: with US units the page shows it in lb/min')
    for k in ('RPM', 'BARO', 'TEMP'): pass
    pg.select_option('[data-es="RPM"]', 'RPM'); pg.select_option('[data-es="BARO"]', ''); pg.select_option('[data-es="TEMP"]', 'IAT'); pg.fill('[data-ev="BARO"]', '100'); pg.dispatch_event('[data-ev="BARO"]', 'input'); pg.wait_for_timeout(100)
    pg.fill('[data-ev="DISP"]', '5'); pg.dispatch_event('[data-ev="DISP"]', 'input')
    pg.click('#f_engAdd'); pg.wait_for_timeout(600)
    chk = J("""(()=>{const m=__F.maths.find(m=>m.id==='VE'), A=__F.proc('AIRMASS'), R=__F.proc('RPM'), T=__F.proc('IAT'); let n=0,e=0;
      for(let i=0;i<m.data.length;i+=7){ if(!(R[i]>0)||!isFinite(A[i])||!isFinite(T[i])) continue; const rho=100e3/(287.05*((T[i]-32)*5/9+273.15)); const ve=(A[i]*0.45359237/60*120)/(rho*0.005*R[i])*100; e=Math.max(e,Math.abs(ve-m.data[i])); n++; } return [n,e]})()""")
    ok(chk[0] > 50 and chk[1] < 1e-6, 'B: VE lane converts the lb/min airflow to kg/s (sample-by-sample match with the hand formula)', chk)
    # ---------- C: no usable MAF unit: voltage + frequency PIDs ----------
    pg.goto('about:blank'); pg = open_page(p, HTML); J = pg.evaluate; tab(pg, 5); pg.on('pageerror', lambda e: errs.append(str(e)))
    load(pg, C); pg.select_option('#f_engPreset', 'VE'); pg.wait_for_timeout(250)
    o = opts(J, 'MAF')
    ok(J("__F.eng.inp.MAF.mode==='man'") and 'MAF_V' not in (o['groups'][0][1] if o['groups'] and o['groups'][0][0].startswith('Suggested') else []), 'C: a MAF voltage PID is not suggested; the input falls back to manual', J("JSON.stringify(__F.eng.inp.MAF)"))
    
    ok(o['n'] == nC and any('MAF_HZ' in g[1] for g in o['groups'] if g[0].startswith('All other')), 'C: the frequency PID (unit not recognised) can still be picked from "All other PIDs"', o and o['groups'][-1][0])
    pg.select_option('[data-es="MAF"]', 'MAF_HZ'); pg.wait_for_timeout(200)
    ok(pg.is_visible('[data-pu="MAF"]') and J("__F.eng.inp.MAF.pidFit===false && __F.eng.inp.MAF.punit==='g/s'"), 'C: picking it shows "PID values are in [unit]" (default g/s) and says the file gave a unit it does not know', J("document.querySelector('[data-et=\"MAF\"]').textContent"))
    ok([o_ for o_ in J("[...document.querySelectorAll('[data-pu=\"MAF\"] option')].map(o=>o.value)")] == ['g/s', 'kg/h', 'lb/min', 'lb/h'], 'C: the unit box offers g/s, kg/h, lb/min, lb/h')
    pg.select_option('[data-es="RPM"]', 'RPM'); pg.select_option('[data-es="BARO"]', ''); pg.fill('[data-ev="BARO"]', '100'); pg.dispatch_event('[data-ev="BARO"]', 'input'); pg.select_option('[data-es="TEMP"]', 'IAT'); pg.fill('[data-ev="DISP"]', '5'); pg.dispatch_event('[data-ev="DISP"]', 'input')
    pg.select_option('[data-pu="MAF"]', 'lb/min'); pg.click('#f_engAdd'); pg.wait_for_timeout(600)
    d = J("JSON.stringify(__F.maths.find(m=>m.id==='VE').def.inputs.MAF)")
    ok(d == '{"pid":"MAF_HZ","unit":"lb/min"}', 'C: the lane remembers the unit the user chose (saved in the calculation, so it is kept in packages)', d)
    chk = J("""(()=>{const m=__F.maths.find(m=>m.id==='VE'), A=__F.proc('MAF_HZ'), R=__F.proc('RPM'), T=__F.proc('IAT'); let n=0,e=0;
      for(let i=0;i<m.data.length;i+=7){ if(!(R[i]>0)||!isFinite(A[i])||!isFinite(T[i])) continue; const rho=100e3/(287.05*(T[i]+273.15)); const ve=(A[i]*0.45359237/60*120)/(rho*0.005*R[i])*100; e=Math.max(e,Math.abs(ve-m.data[i])/Math.max(1,Math.abs(ve))); n++; } return [n,e]})()""")
    ok(chk[0] > 50 and chk[1] < 1e-9, 'C: with the user-stated unit lb/min the lane matches the hand formula', chk)
    pg.select_option('[data-pu="MAF"]', 'g/s'); pg.fill('#f_engName', 'VE2'); pg.click('#f_engAdd'); pg.wait_for_timeout(400)
    r = J("(()=>{const a=__F.maths.find(m=>m.id==='VE'), b=__F.maths.find(m=>m.id==='VE2'); if(!a||!b) return null; let k=0; for(let i=0;i<a.data.length;i+=11){ if(isFinite(a.data[i])&&isFinite(b.data[i])&&b.data[i]>0){ k+=Math.abs(a.data[i]/b.data[i]-453.59237/60)<1e-6?1:0 } } return k})()")
    ok(r and r > 20, 'C: choosing g/s instead of lb/min changes the result by exactly 453.59/60 (unit conversion)', r)
    # ---------- D: no airflow PID in the recording at all ----------
    pg.goto('about:blank'); pg = open_page(p, HTML); J = pg.evaluate; tab(pg, 5); pg.on('pageerror', lambda e: errs.append(str(e)))
    load(pg, D); pg.select_option('#f_engPreset', 'VE'); pg.wait_for_timeout(250)
    o = opts(J, 'MAF'); tg = J("document.querySelector('[data-et=\"MAF\"]').textContent")
    ok(o['n'] == nD and J("__F.eng.inp.MAF.mode==='man'"), 'D: with no airflow PID the input is manual but still lists every PID (%d)' % nD, o['n'])
    ok('no PID in this recording looks like mass air flow' in tg and 'type a value' in tg, 'D: the note says plainly that the recording has no airflow PID and what to do', tg)
    pg.select_option('[data-es="MAF"]', 'VSS'); pg.wait_for_timeout(150)
    ok(pg.is_visible('[data-pu="MAF"]') and J("__F.eng.inp.MAF.pidFit")==False, 'D: any PID can be chosen; a PID in the wrong unit asks which airflow unit it is in')
    ok(not errs, 'no page errors', errs)
    pg.context.close()
print('\n%d checks, %d failed' % (n[0], len(fails)), ('— FAILS: ' + '; '.join(fails)) if fails else '')
sys.exit(1 if fails else 0)
