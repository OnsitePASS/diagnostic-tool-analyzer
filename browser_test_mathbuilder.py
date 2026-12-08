# Math builder v2.2 UI — Advanced panel on several tabs (headless Chromium, built index.html). Usage: python3 browser_test_mathbuilder.py [html] [shotdir]
import sys, time
from playwright.sync_api import sync_playwright
HTML = sys.argv[1] if len(sys.argv) > 1 else '/workspace/in-cylinder-reader/index.html'
SH = (sys.argv[2] if len(sys.argv) > 2 else '/workspace/scope-analyzer-desktop/work/shots') + '/'
T = '/workspace/scope-analyzer-test/'
errs, checks = [], []
def chk(name, ok, got=''):
    checks.append((name, bool(ok))); print(('PASS ' if ok else 'FAIL ') + name + (' | ' + str(got) if got != '' else ''))
def wait_js(pg, expr, timeout=60000):
    t = time.time()
    while not pg.evaluate(expr):
        if (time.time() - t) * 1000 > timeout: raise TimeoutError(expr)
        pg.wait_for_timeout(50)
def panel_tests(pg, host, label, expr_ok, shot=None):
    js = pg.evaluate; H = '#' + host + ' '
    pg.click(H + '[data-mbk=adv]'); pg.wait_for_timeout(150)
    keys = js("(h=>[...document.querySelectorAll(h+'[data-mbkey]')].filter(b=>b.dataset.mbkey!=='bs'&&b.dataset.mbkey!=='clr'))('#%s ')" % host)
    n = js("document.querySelectorAll('#%s [data-mbkey]').length" % host); tips = js("[...document.querySelectorAll('#%s [data-mbkey]')].every(b=>b.title&&b.title.length>5)" % host)
    chk(label + ': keypad has ≥ 45 keys, each with a tooltip', n >= 47 and tips, n)
    chk(label + ': key groups shown', js("document.querySelectorAll('#%s .mb-kg').length" % host) >= 5)
    labels = js("[...document.querySelectorAll('#%s [data-mbkey]')].map(b=>b.textContent)" % host)
    need = ['log10(', 'ln(', 'exp(', 'sin(', 'cos(', 'pi', 'rms(', 'median(', 'lowpass(', 'highpass(', 'envelope(', 'peakhold(', 'gain(', 'offset(', 'clamp(', 'shift(', '>', '<', '>=', '<=', 'if(', 'freq(', 'rpm(', 'period(', 'duty(', 'abs(', 'zscore(', 'corr(']
    chk(label + ': all requested keys present', all(k in labels for k in need), [k for k in need if k not in labels])
    # hover shows help strip
    pg.hover('#%s [data-mbkey]:text-is("lowpass(")' % host); pg.wait_for_timeout(100)
    hv = js("document.querySelector('#%s [data-mb=keyhelp]').textContent" % host)
    chk(label + ': hovering a key shows what it does + example', 'lowpass(x, Hz)' in hv and 'Example' in hv, hv)
    # common formulas
    opts = js("[...document.querySelectorAll('#%s [data-mbk=common] option')].map(o=>o.textContent)" % host)
    chk(label + ': Common formulas dropdown (≥ 20, plain English)', len(opts) >= 21 and any(o.startswith('CKP RPM') for o in opts) and 'A minus B' in opts and 'Rate of change of A' in opts and any(o.startswith('Smooth A') for o in opts) and any(o.startswith('Volts to psi') for o in opts), len(opts))
    pg.select_option(H + '[data-mbk=common]', label='A minus B'); pg.wait_for_timeout(100)
    ex = js("document.querySelector('#%s [data-mbk=expr]').value" % host); mean = js("document.querySelector('#%s [data-mb=mean]').textContent" % host)
    chk(label + ': picking "A minus B" fills the formula using real channels', ex.count(' - ') == 1 and ' ' in ex and 'minus' in mean, ex + ' → ' + mean)
    # typing bad formulas
    ed = H + '[data-mbk=expr]'
    for bad, pat in [('lowpas(A, 5)', 'did you mean lowpass'), ('A +', 'ends too early'), ('(A + 1', 'never closed'), ('median(A)', 'needs 2 inputs'), ('A + ZZ', 'isn’t one of your channels')]:
        pg.fill(ed, bad); pg.wait_for_timeout(60)
        m = js("(e=>({t:e.textContent,c:e.className}))(document.querySelector('#%s [data-mb=mean]'))" % host)
        chk(label + ': inline plain-word error for ' + bad, 'mb-bad' in m['c'] and pat in m['t'], m['t'])
    pg.fill(ed, ''); pg.wait_for_timeout(60)
    chk(label + ': empty formula shows a hint', 'mb-empty' in js("document.querySelector('#%s [data-mb=mean]').className" % host))
    # click keys to build a formula
    pg.click('#%s [data-mbkey]:text-is("rms(")' % host); pg.keyboard.type('A, 5)'); pg.wait_for_timeout(80)
    v = js("document.querySelector('#%s [data-mbk=expr]').value" % host)
    chk(label + ': clicking a key inserts it at the cursor', v.startswith('rms(') and v.endswith('5)'), v)
    pg.fill(ed, expr_ok); pg.wait_for_timeout(80)
    m = js("(e=>({t:e.textContent,c:e.className}))(document.querySelector('#%s [data-mb=mean]'))" % host)
    chk(label + ': live "what this means" line for a good formula', 'mb-ok' in m['c'] and m['t'].startswith('Result = '), m['t'])
    # preview
    before = js("document.querySelectorAll('.tr-row,[data-traceid]').length")
    pg.click(H + '[data-mbk=prev]'); wait_js(pg, "(e=>e&&!e.classList.contains('hide')&&/samples/.test(e.querySelector('[data-mb=prevs]').textContent))(document.querySelector('#%s [data-mb=prevbox]'))" % host, 30000)
    st = js("document.querySelector('#%s [data-mb=prevs]').textContent" % host); px = js("(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=0;i<d.length;i+=4)if(d[i]<80&&d[i+2]>120)k++;return k})(document.querySelector('#%s [data-mb=pcv]'))" % host)
    chk(label + ': Preview draws the result and shows stats before adding', px > 40 and 'min' in st and 'max' in st, st + ' / px ' + str(px))
    if shot: pg.locator(H).first.scroll_into_view_if_needed(); pg.screenshot(path=shot)
    # preview of a bad formula gives an error, not a crash
    pg.fill(ed, 'foo(A)'); pg.click(H + '[data-mbk=prev]'); pg.wait_for_timeout(100)
    er = js("document.querySelector('#%s [data-mbk=err]').textContent" % host)
    chk(label + ': Preview of a bad formula reports a plain error', 'no function called foo' in er, er)
    return True
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 1440, 'height': 1100}, device_scale_factor=1)
    pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
    pg.goto('file://' + HTML); js = pg.evaluate
    # Tab 3 (8-ch scope) — also checks Add really adds with the new functions
    pg.click('#tabs button[data-tab="3"]'); pg.set_input_files('#w_fileIn', T + 'synthetic-8ch.mat'); wait_js(pg, "window.__W.traces.length===8"); pg.wait_for_timeout(400)
    panel_tests(pg, 'w_mb', 'Tab 3', 'rms(A, 5) + lowpass(B, 200)', shot=SH + 'mathbuilder-advanced-panel.png')
    n0 = js("window.__W.maths.length")
    for ex_ in ['rms(A, 5)', 'median(A, 2)', 'A > 2.5', 'if(B > 2, A, 0)', 'lowpass(A, 300) - highpass(A, 20)', 'envelope(A, 5)', 'peakhold(A, 20)', 'clamp(gain(A, 2), -1, 1)', 'freq(A)', 'rpm(A, 58)', 'period(A)', 'duty(A)', 'shift(A, 1)', 'log10(abs(A) + 1) + ln(2) + exp(0) + sin(pi/2) + cos(0)']:
        js("(x=>{const e=document.getElementById('w_mExpr');e.value=x})(%r)" % ex_); pg.click('#w_mAdd'); pg.wait_for_timeout(200)
    nn = js("window.__W.maths.length - %d" % n0); bad = js("window.__W.maths.slice(%d).map(m=>m.err).filter(Boolean)" % n0)
    chk('Tab 3: Add formula works for every new function family (14 formulas)', nn == 14 and not bad, (nn, bad))
    chk('Tab 3: legacy IDs kept', js("['w_mExpr','w_mAdd','w_mAdv','w_mErr','w_preset'].every(i=>document.getElementById(i))"))
    # Tab 1
    pg.click('#tabs button[data-tab="1"]'); pg.set_input_files('#fileIn', '/workspace/in-cylinder-reader-test/sample-in-cylinder.mat'); pg.wait_for_timeout(2500)
    chk('Tab 1: panel present', js("!!document.querySelector('#cs1 [data-mbk=prev]')"))
    # Tab 4 with Robby's capture if present
    import os
    if os.path.exists('/tmp/robby.mat'):
        pg.click('#tabs button[data-tab="4"]'); pg.select_option('#p_eng', '6.0'); pg.set_input_files('#p_fileIn', '/tmp/robby.mat'); wait_js(pg, "window.__T4.res", 60000); pg.wait_for_timeout(600)
        panel_tests(pg, 'cs4', 'Tab 4', 'rpm(A, 58)')
    chk('Tab 2 and Tab 6 builders have the new panel', js("!!document.querySelector('#cs2 [data-mbk=common]') && !!document.querySelector('#mBuilder6 [data-mbk=common]') && !!document.querySelector('#f_mb [data-mbk=common]')"))
    chk('no console errors/warnings', not errs, errs[:3])
    b.close()
bad = [c for c in checks if not c[1]]; print('\n%d/%d passed' % (len(checks) - len(bad), len(checks))); sys.exit(1 if bad else 0)
