# Tab 2 "Synthetic gap teeth" browser check: analog VR CKP -> smooth analog lobes; digital Hall CKP -> square pulses (unchanged).
import sys, time
from playwright.sync_api import sync_playwright
errs=[]; reqs=[]; checks=[]; SHOTS='/workspace/ids-inspect/review/shots/'
def chk(name, ok, got=''):
    checks.append((name, bool(ok))); print(('PASS ' if ok else 'FAIL ')+name+(' | '+str(got) if got!='' else ''))
def wait_js(pg, expr, timeout=60000):
    t=time.time()
    while not pg.evaluate(expr):
        if (time.time()-t)*1000>timeout: raise TimeoutError(expr)
        pg.wait_for_timeout(50)
MAG = """(()=>{const K=window.__K,ci=K.roles.indexOf('CKP'),k=K.roles.slice(0,ci).filter(r=>r!=='Unused').length,pl=K.stack[k];
  const s=pl.data.series.filter(x=>x.color==='#e0115f');const ys=[].concat(...s.map(x=>x.ys));const lo=Math.min(...ys),hi=Math.max(...ys),pp=hi-lo;
  return {n:s.length,vr:s.filter(x=>x.synVR).length,pts:s.map(x=>x.xs.length),levels:new Set(ys.map(v=>v.toFixed(3))).size,
    mid:ys.filter(v=>v>lo+0.1*pp&&v<hi-0.1*pp).length/ys.length,lo:lo,hi:hi,
    blue:(()=>{const e=pl.data.series[0];let a=Infinity,b=-Infinity;for(let i=0;i<e.lo.length;i++){if(e.lo[i]<a)a=e.lo[i];if(e.hi[i]>b)b=e.hi[i];}return [a,b]})(),
    hint:document.querySelector('#k_stack').parentNode.querySelector('.hint').textContent}})()"""
def load(pg, f, tag):
    pg.set_input_files('#k_fileIn', f); wait_js(pg, "window.__K.cap && window.__K.cap.fileName.indexOf('%s')===0 && window.__K.res && document.getElementById('k_busy').style.display==='none'"%tag, 60000); pg.wait_for_timeout(500)
def ensure_ckp_a(pg):
    if pg.evaluate("window.__K.roles[0]")!='CKP':
        pg.select_option('#k_roles select[data-ch="0"]','CKP'); pg.wait_for_timeout(800)
with sync_playwright() as p:
    b=p.chromium.launch(); pg=b.new_page(viewport={'width':1440,'height':900}, device_scale_factor=1.5)
    pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error','warning') else None)
    pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
    pg.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(('file:','data:','blob:')) else None)
    pg.goto('file:///workspace/in-cylinder-reader/index.html'); pg.click('#tabs button[data-tab="2"]')
    js=lambda e: pg.evaluate(e)
    # ---- analog VR CKP captures
    for f, tag in (('/workspace/scope-analyzer-test/ps60-cranking-cyl3-weak.mat','ps60-cranking'), ('/workspace/scope-analyzer-test/ps60-running-cyl6-weak.mat','ps60-running')):
        load(pg, f, tag); ensure_ckp_a(pg)
        ty=js("[...document.querySelectorAll('#k_roles select[data-ty]')][0].selectedOptions[0].textContent")
        chk(tag+': Ch A = CKP, Auto: Analog (VR), no analysis error', js("window.__K.roles[0]")=='CKP' and 'Analog (VR)' in ty and js("!window.__K.res.error"), ty)
        m=js(MAG)
        chk(tag+': magenta synthetic teeth are analog VR lobes', m['n']>0 and m['vr']==m['n'], '%d series, %d analog'%(m['n'],m['vr']))
        chk(tag+': smooth (>=65 pts per gap = 32 per tooth), not 6-pt rectangles', min(m['pts'])>=65, 'points/gap %s'%m['pts'])
        chk(tag+': continuous intermediate values (not 2-level square)', m['levels']>20 and m['mid']>0.3, '%d levels, %.0f%% between 10-90%%'%(m['levels'],m['mid']*100))
        bl=m['blue']; chk(tag+': magenta range inside the real VR trace range', m['lo']>=bl[0]-0.05*(bl[1]-bl[0]) and m['hi']<=bl[1]+0.05*(bl[1]-bl[0]), 'magenta %.2f..%.2f V, blue %.2f..%.2f V'%(m['lo'],m['hi'],bl[0],bl[1]))
        if tag=='ps60-cranking':
            card=pg.locator('#k_stack').locator('xpath=..'); card.scroll_into_view_if_needed(); pg.wait_for_timeout(200)
            card.screenshot(path=SHOTS+'analog-vr-gap-synth-full720.png')
            js("window.__K.stack.forEach(p=>{p.view=[336,384];p.draw();})"); pg.wait_for_timeout(300)
            card.screenshot(path=SHOTS+'analog-vr-gap-synth.png')
        # toggle off -> no magenta
        pg.uncheck('#k_syn'); pg.wait_for_timeout(300); chk(tag+': checkbox off hides synthetic teeth', js(MAG)['n']==0); pg.check('#k_syn'); pg.wait_for_timeout(300)
    # ---- digital Hall CKP capture
    load(pg, '/workspace/ckp-cmp-test/ckp-cmp-sync.mat', 'ckp-cmp'); ensure_ckp_a(pg)
    ty=js("[...document.querySelectorAll('#k_roles select[data-ty]')][0].selectedOptions[0].textContent")
    chk('Hall: Ch A = CKP, Auto: Digital (Hall)', js("window.__K.roles[0]")=='CKP' and 'Digital (Hall)' in ty, ty)
    m=js(MAG)
    chk('Hall: square digital pulses unchanged (6 pts each, 2 levels, none analog)', m['n']>0 and m['vr']==0 and set(m['pts'])=={6} and m['levels']==2, '%d series, pts %s, %d levels'%(m['n'],sorted(set(m['pts'])),m['levels']))
    card=pg.locator('#k_stack').locator('xpath=..'); card.scroll_into_view_if_needed(); js("window.__K.stack.forEach(p=>{p.view=[336,384];p.draw();})"); pg.wait_for_timeout(300)
    card.screenshot(path=SHOTS+'hall-gap-synth.png')
    chk('hint text describes both styles', 'analog VR: smooth lobes' in m['hint'] and 'square pulses' in m['hint'])
    b.close()
print('CONSOLE ERRORS/WARNINGS:', errs or 'none'); print('NETWORK REQUESTS:', reqs or 'none')
nf=sum(1 for c in checks if not c[1]); print('BROWSER CHECKS: %d/%d passed'%(len(checks)-nf, len(checks)))
sys.exit(1 if errs or reqs or nf else 0)
