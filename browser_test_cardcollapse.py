# Collapsible cards (v2.2) — chevron + title toggle, per-tab persistence, Collapse all / Expand all, chart redraw on expand.
# Usage: python3 browser_test_cardcollapse.py [html] [shotdir]
import sys, time, os
from playwright.sync_api import sync_playwright
HTML = sys.argv[1] if len(sys.argv) > 1 else '/workspace/in-cylinder-reader/index.html'
SH = (sys.argv[2] if len(sys.argv) > 2 else '/workspace/scope-analyzer-desktop/work/shots') + '/'
T = '/workspace/scope-analyzer-test/'; ROBBY = '/tmp/robby.mat'
errs, checks = [], []
def chk(name, ok, got=''):
    checks.append((name, bool(ok))); print(('PASS ' if ok else 'FAIL ') + name + (' | ' + str(got) if got != '' else ''))
INK = """(sel)=>{let n=0,w=0,c=0;document.querySelectorAll(sel+' canvas').forEach(cv=>{if(!cv.width||!cv.height)return;c++;w+=cv.width;const d=cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data;for(let i=0;i<d.length;i+=16){if(d[i+3]>0&&(d[i]<200||d[i+1]<200||d[i+2]<200))n++}});return {ink:n,w:w,c:c}}"""
def card(pg, tab, title_re):
    return pg.evaluate("""([tab,re])=>{const r=new RegExp(re,'i');const c=[...document.querySelectorAll('#'+tab+' .card')].find(x=>x.firstElementChild&&x.firstElementChild.tagName==='H2'&&r.test(x.firstElementChild.textContent));if(!c)return null;if(!c.id)c.id='cc_t_'+Math.random().toString(36).slice(2,7);return c.id}""", [tab, title_re])
def vis(pg, cid):  # visible body children count / header visible
    return pg.evaluate("""(id)=>{const c=document.getElementById(id);const kids=[...c.children].filter(k=>k.tagName!=='H2'&&getComputedStyle(k).display!=='none'&&!k.classList.contains('hide'));return {kids:kids.length,h2:c.firstElementChild.getBoundingClientRect().height,collapsed:c.classList.contains('cc-collapsed'),h:c.getBoundingClientRect().height}}""", cid)
def tab(pg, n):
    if n >= 6 and pg.query_selector('#dtaOtherBtn') and not pg.is_visible('#tabs button[data-tab="%d"]' % n): pg.click('#dtaOtherBtn'); pg.wait_for_timeout(80)  # 2.5.2
    pg.click('#tabs button[data-tab="%d"]' % n); pg.wait_for_timeout(250)
def wait_t4(pg):
    t = time.time()
    while not pg.evaluate("!!(window.__T4&&window.__T4.res)"):
        if time.time() - t > 60: raise TimeoutError('t4')
        pg.wait_for_timeout(100)
    pg.wait_for_timeout(700)
with sync_playwright() as p:
    b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1500, 'height': 1000}); pg = ctx.new_page()
    pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') and 'willReadFrequently' not in m.text else None)
    pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
    pg.goto('file://' + HTML); js = pg.evaluate; js("window.__CC.reset()")
    # ---- load every tab ----
    pg.set_input_files('#fileIn', '/workspace/in-cylinder-reader-test/sample-in-cylinder.mat'); pg.wait_for_timeout(2500)
    tab(pg, 2); pg.set_input_files('#k_fileIn', '/workspace/ckp-cmp-test/ckp-cmp-sync.mat'); pg.wait_for_timeout(3500)
    tab(pg, 3); pg.set_input_files('#w_fileIn', T + 'synthetic-8ch.mat'); pg.wait_for_timeout(1500)
    tab(pg, 4); js("(()=>{const e=document.getElementById('p_eng');e.value='6.0';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.set_input_files('#p_fileIn', ROBBY); wait_t4(pg)
    tab(pg, 6); pg.set_input_files('#c_fileIn', '/workspace/ids-inspect/review/can-samples/synthetic-savvycan.csv'); pg.wait_for_timeout(900)
    tab(pg, 5); pg.wait_for_timeout(300)
    # ---- 1. every card has a chevron ----
    for n in range(1, 7):
        r = js("""(n)=>{const t=document.getElementById('tab'+n);const cs=window.__CC.cards(t);const miss=cs.filter(c=>c.tagName==='DIV'&&!c.firstElementChild.querySelector(':scope>.cc-btn')).length;
          const noh=[...t.querySelectorAll('.card')].filter(c=>c.tagName==='DIV'&&c.firstElementChild&&c.firstElementChild.tagName==='H2'&&!c.firstElementChild.querySelector('.cc-btn')).length;return {cards:cs.length,div:cs.filter(c=>c.tagName==='DIV').length,miss,noh,btn:t.querySelectorAll('.cc-btn').length}}""", n)
        chk('Tab %d: every card header has a chevron button (%d cards: %d with chevron, rest native <details>)' % (n, r['cards'], r['div']), r['miss'] == 0 and r['noh'] == 0 and r['btn'] == r['div'] and r['cards'] >= 4, r)
    chk('chevron adds no text to headers (h2 text unchanged)', js("[...document.querySelectorAll('h2.cc-h')].every(h=>!/[▾▸]/.test(h.textContent))"))
    chk('Collapse all / Expand all buttons (2.5.2: now in Settings > App & units)', js("!!document.getElementById('ccCollapseAll')&&!!document.getElementById('ccExpandAll')&&document.getElementById('dtaSetPageapp').contains(document.getElementById('ccCollapseAll'))"))
    # ---- 2. Tab 4: collapse/expand a chart card, plot intact ----
    tab(pg, 4)
    cid = card(pg, 'tab4', 'CMP-to-CKP timing'); chk('found CMP-to-CKP timing card', cid)
    before = js(INK, '#' + cid); v0 = vis(pg, cid)
    chk('Tab 4 CMP-to-CKP card has a plot with ink', before['ink'] > 500 and before['c'] >= 1, before)
    pg.click('#%s > h2 > .cc-btn' % cid); pg.wait_for_timeout(200)
    v1 = vis(pg, cid)
    chk('chevron collapses: body hidden, header stays, card shrinks', v1['collapsed'] and v1['kids'] == 0 and v1['h2'] > 10 and v1['h'] < v0['h'] * 0.3, (v0, v1))
    chk('chevron state: aria-expanded=false, title says Expand', js("(id)=>{const b=document.querySelector('#'+id+'>h2>.cc-btn');return b.getAttribute('aria-expanded')==='false'&&/^Expand /.test(b.title)}", cid))
    pg.click('#%s > h2 > .cc-btn' % cid); pg.wait_for_timeout(500)
    after = js(INK, '#' + cid); v2 = vis(pg, cid)
    chk('re-expand restores the card and redraws the plot (same canvas size, ink ≥ 90%)', not v2['collapsed'] and after['w'] == before['w'] and after['ink'] >= before['ink'] * 0.9, (before, after))
    # title click toggles; clicking a control inside the header does not
    pg.click('#%s > h2' % cid, position={'x': 90, 'y': 8}); pg.wait_for_timeout(150)
    chk('clicking the header title collapses', vis(pg, cid)['collapsed'])
    pg.click('#%s > h2' % cid, position={'x': 90, 'y': 8}); pg.wait_for_timeout(450)
    chk('clicking the title again expands, plot redrawn', (not vis(pg, cid)['collapsed']) and js(INK, '#' + cid)['ink'] >= before['ink'] * 0.9)
    btn = js("(id)=>{const h=document.getElementById(id).firstElementChild;const b=[...h.querySelectorAll('button')].filter(x=>!x.classList.contains('cc-btn'))[0];if(!b)return null;b.id=b.id||'cc_probe';return b.id}", cid)
    if btn:
        pg.click('#' + btn); pg.wait_for_timeout(200)
        chk('clicking a button inside the header (e.g. next CMP event) does NOT toggle the card', not vis(pg, cid)['collapsed'])
    # ---- 3. left-pane cards ----
    for t_, rx in [('tab4', '^Engine'), ('tab4', '^Capture')]:
        c = card(pg, t_, rx); pg.click('#%s > h2 > .cc-btn' % c); pg.wait_for_timeout(120)
        chk('Tab 4 left pane "%s" collapses' % rx, vis(pg, c)['collapsed'] and vis(pg, c)['kids'] == 0)
    # native details cards: Channels & Math + Advanced Settings
    d = js("(()=>{const a=document.getElementById('adv4'),c=document.getElementById('cs4');return {adv:a.open,cs:c.open}})()")
    pg.click('#cs4 > summary'); pg.wait_for_timeout(150)  # v2.4 change 22: Advanced Settings (adv4) is no longer a collapsible left-pane card
    d2 = js("(()=>{const a=document.getElementById('adv4'),c=document.getElementById('cs4');return {adv:a.open,cs:c.open}})()")
    chk('Tab 4 Channels & Math (details card) toggles from its header; Advanced Settings lives in the Settings panel (v2.4)', d2['cs'] != d['cs'] and js("!!document.getElementById('adv4').closest('#dtaSetPage4')"), (d, d2))
    st = js("window.__CC.state()")
    chk('state remembered per tab in localStorage (tab4 has entries, tab1 none yet)', len(st.get('tab4', {})) >= 3 and not st.get('tab1'), st.get('tab4'))
    # ---- 4. persist across reload, incl. after loading a capture ----
    pg.reload(); pg.wait_for_timeout(600); tab(pg, 4); js("(()=>{const e=document.getElementById('p_eng');e.value='6.0';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.set_input_files('#p_fileIn', ROBBY); wait_t4(pg)
    cid2 = card(pg, 'tab4', 'Engine'); cid3 = card(pg, 'tab4', '^Capture')
    d3 = js("(()=>{const a=document.getElementById('adv4'),c=document.getElementById('cs4');return {adv:a.open,cs:c.open}})()")
    chk('after reload: Engine + Capture cards still collapsed; Channels&Math / Advanced keep their state', vis(pg, cid2)['collapsed'] and vis(pg, cid3)['collapsed'] and d3 == d2, d3)
    cid = card(pg, 'tab4', 'CMP-to-CKP timing'); chk('after reload: CMP-to-CKP card (expanded earlier) is expanded', not vis(pg, cid)['collapsed'])
    # collapse a chart, then load another capture while collapsed, then expand
    pg.click('#%s > h2 > .cc-btn' % cid); pg.wait_for_timeout(150)
    pg.set_input_files('#p_fileIn', T + 'ps60-cranking-cyl3-weak.mat'); pg.wait_for_timeout(2500)
    cid = card(pg, 'tab4', 'CMP-to-CKP timing')
    chk('collapsed state survives a re-render (new capture loaded)', vis(pg, cid)['collapsed'], vis(pg, cid))
    pg.click('#%s > h2 > .cc-btn' % cid); pg.wait_for_timeout(600)
    w = js(INK, '#' + cid); chk('expanding after a hidden re-render draws a full-size plot', w['ink'] > 500 and w['w'] > 800, w)
    # ---- 5. Collapse all / Expand all (per tab) ----
    js('window.__CC.reset()'); pg.reload(); pg.wait_for_timeout(500)
    pg.set_input_files('#fileIn', '/workspace/in-cylinder-reader-test/sample-in-cylinder.mat'); pg.wait_for_timeout(2500)
    tab(pg, 2); pg.set_input_files('#k_fileIn', '/workspace/ckp-cmp-test/ckp-cmp-sync.mat'); pg.wait_for_timeout(3500)
    tab(pg, 3); pg.set_input_files('#w_fileIn', T + 'synthetic-8ch.mat'); pg.wait_for_timeout(1500)
    tab(pg, 6); pg.set_input_files('#c_fileIn', '/workspace/ids-inspect/review/can-samples/synthetic-savvycan.csv'); pg.wait_for_timeout(900)
    tab(pg, 3)
    tab(pg, 3); n3 = js("window.__CC.cards(document.getElementById('tab3')).length")
    pg.evaluate("document.getElementById('ccCollapseAll').click()"); pg.wait_for_timeout(250)
    s3 = js("(()=>{const t=document.getElementById('tab3');return window.__CC.cards(t).filter(c=>c.classList.contains('cc-closed')).length})()")
    chk('Tab 3 Collapse all closes every card on the tab (%d/%d)' % (s3, n3), s3 == n3 and n3 >= 6, (s3, n3))
    chk('Collapse all on Tab 3 does not touch Tab 4 cards', js("window.__CC.cards(document.getElementById('tab4')).filter(c=>c.classList.contains('cc-closed')).length") < js("window.__CC.cards(document.getElementById('tab4')).length"))
    pg.screenshot(path=SH + 'cards-collapse-all-tab3.png')
    pg.evaluate("document.getElementById('ccExpandAll').click()"); pg.wait_for_timeout(800)
    s3b = js("window.__CC.cards(document.getElementById('tab3')).filter(c=>c.classList.contains('cc-closed')).length")
    sc = card(pg, 'tab3', 'Scope time view'); ink = js(INK, '#' + sc)
    chk('Tab 3 Expand all reopens all cards and the scope plot redraws', s3b == 0 and ink['ink'] > 500 and ink['w'] > 800, (s3b, ink))
    pg.click('#%s > h2 > .cc-btn' % sc); pg.wait_for_timeout(100); pg.click('#%s > h2 > .cc-btn' % sc); pg.wait_for_timeout(600)
    ink2 = js(INK, '#' + sc); chk('Tab 3 scope view: collapse + expand keeps the plot (ink ≥ 90%)', ink2['ink'] >= ink['ink'] * 0.9 and ink2['w'] == ink['w'], (ink, ink2))
    # Tab 1 & Tab 2 charts
    for n, rx in [(1, 'Full capture'), (2, 'Crank speed'), (2, '720° engine-position'), (1, 'Cycle view')]:
        tab(pg, n); c = card(pg, 'tab%d' % n, rx); a = js(INK, '#' + c)
        pg.click('#%s > h2 > .cc-btn' % c); pg.wait_for_timeout(100); pg.click('#%s > h2 > .cc-btn' % c); pg.wait_for_timeout(600); a2 = js(INK, '#' + c)
        chk('Tab %d "%s": collapse/expand redraws plot' % (n, rx), a['ink'] > 100 and a2['ink'] >= a['ink'] * 0.9 and a2['w'] == a['w'], (a, a2))
    # per-tab persistence of Collapse all
    tab(pg, 6); pg.evaluate("document.getElementById('ccCollapseAll').click()"); pg.wait_for_timeout(200); pg.reload(); pg.wait_for_timeout(500); tab(pg, 6); pg.set_input_files('#c_fileIn', '/workspace/ids-inspect/review/can-samples/synthetic-savvycan.csv'); pg.wait_for_timeout(900)
    chk('Tab 6 Collapse all persists across reload', js("(()=>{const cs=window.__CC.cards(document.getElementById('tab6'));return cs.length>=4&&cs.every(c=>c.classList.contains('cc-closed'))})()"))
    pg.evaluate("document.getElementById('ccExpandAll').click()"); pg.wait_for_timeout(200); tab(pg, 5)
    chk('Tab 5 unaffected by Tab 6 collapse', js("window.__CC.cards(document.getElementById('tab5')).every(c=>!c.classList.contains('cc-collapsed'))"))
    # keyboard: chevron button is focusable and Enter toggles
    tab(pg, 6); c = card(pg, 'tab6', 'CAN Signal Plots') or card(pg, 'tab6', 'Math Channels'); pg.focus('#%s > h2 > .cc-btn' % c); pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    chk('chevron works from the keyboard (Enter)', vis(pg, c)['collapsed'])
    pg.keyboard.press('Enter'); pg.wait_for_timeout(100)
    # ---- screenshot with some cards collapsed (Tab 4) ----
    js("window.__CC.reset()"); pg.reload(); pg.wait_for_timeout(500); tab(pg, 4); js("(()=>{const e=document.getElementById('p_eng');e.value='6.0';e.dispatchEvent(new Event('change',{bubbles:true}))})()"); pg.set_input_files('#p_fileIn', ROBBY); wait_t4(pg)
    for t_, rx in [('tab4', '^Engine'), ('tab4', '^Capture'), ('tab4', 'Injector'), ('tab4', 'Analog'), ('tab4', 'Power balance')]:
        c = card(pg, t_, rx)
        if c: pg.click('#%s > h2 > .cc-btn' % c)
    js("document.getElementById('adv4').open=false")  # v2.4: card is inside the Settings panel
    pg.wait_for_timeout(500); pg.evaluate("window.scrollTo(0,0)"); pg.screenshot(path=SH + 'cards-some-collapsed-tab4.png')
    chk('no console errors/warnings', not errs, errs[:3])
    b.close()
bad = [c for c in checks if not c[1]]; print('\n%d/%d passed' % (len(checks) - len(bad), len(checks))); sys.exit(1 if bad else 0)
