import sys, os, json
sys.path.insert(0, '/workspace/dta-2.4/tests24'); sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from shots_common import tab
from common import until, FILES, INPUT, READY
from playwright.sync_api import sync_playwright
HTML=os.environ.get('DTA_HTML','/workspace/dta-2.5.1/dev/index.html')
MAT=FILES[2][0]
FIND = """(()=>{const out=[]; const seen=new Set(), bufs=new Map();
 function walk(o,p,d){ if(!o||typeof o!=='object'||d>9) return; if(ArrayBuffer.isView(o)){ if(o.buffer.byteLength>2e6 && !bufs.has(o.buffer)){bufs.set(o.buffer,p);} return;} if(o instanceof ArrayBuffer){ if(o.byteLength>2e6&&!bufs.has(o)) bufs.set(o,p); return;}
  if(seen.has(o)||o.nodeType||o===window) return; seen.add(o);
  if(Array.isArray(o)){ for(let i=0;i<o.length&&i<300;i++) walk(o[i],p+'['+i+']',d+1); return;}
  if(o instanceof Map||o instanceof Set){ let i=0; o.forEach((v,k)=>{ if(i++<300) walk(v,p+'<'+String(k).slice(0,20)+'>',d+1);}); return;}
  let ks; try{ks=Object.keys(o);}catch(e){return;} for(const k of ks){ let v; try{v=o[k];}catch(e){continue;} if(v&&typeof v==='object') walk(v,p+'.'+k,d+1);} }
 for (const k of Object.keys(window)) { if(/^(webkit|on|chrome|document|location|navigator|performance|frames|self|top|parent|window|caches|crypto|indexedDB|localStorage|sessionStorage|visualViewport|speechSynthesis|customElements|history|screen|clientInformation|styleMedia|trustedTypes|scheduler|cookieStore|launchQueue|navigation|external|origin)/.test(k)) continue; let v; try{v=window[k];}catch(e){continue;} if(v&&typeof v==='object') walk(v,'window.'+k,0); }
 try{walk(state,'state',0);}catch(e){} try{walk(K,'K',0);}catch(e){}
 let tot=0; bufs.forEach((p,b)=>{tot+=b.byteLength; out.push([Math.round(b.byteLength/1e6),p]);}); out.sort((a,b)=>b[0]-a[0]); return {MB:Math.round(tot/1e6), top:out.slice(0,25)};})()"""
def heap(pg):
    pg.evaluate("window.gc && gc()"); pg.wait_for_timeout(300); pg.evaluate("window.gc && gc()")
    return round(pg.evaluate("performance.memory.usedJSHeapSize")/1e6)
with sync_playwright() as p:
    b=p.chromium.launch(args=['--js-flags=--expose-gc','--enable-precise-memory-info']); ctx=b.new_context(viewport={'width':1500,'height':1000}, accept_downloads=True); pg=ctx.new_page()
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('file://'+HTML); pg.wait_for_timeout(800)
    print('baseline heap MB', heap(pg), 'est', round(pg.evaluate("DTAMemMon.estimate()")/1e6))
    C18='/home/box/agent-data/agents/4f3da069-3a8f-45ed-a466-8ef996bc452e/attachments/41b6b604548b3d0e591fe4518eceffde65751417cbacd81e7e9d886966562933.mat'
    from common import READY
    steps=[(1,'#fileIn',READY[1]%1),(3,'#w_fileIn',READY[3]%1),(4,'#p_fileIn',"__T4.files.length>=1"),(2,'#k_fileIn',"__K.files.length>=1"),(8,'#ig_file',"IgnUI.state.res"),(9,'#e_file',"ElecUI.state.cap")]
    only=os.environ.get('PAGES')
    if only: steps=[x for x in steps if str(x[0]) in only.split(',')]
    for n,inp,rd in steps:
        tab(pg,n); pg.set_input_files(inp, C18 if n in (8,9) else MAT)
        if n==8:
            pg.wait_for_selector('#igs_done', state='visible', timeout=60000); pg.click('#igs_done')
        until(pg,rd,240); pg.wait_for_timeout(3000)
        print('after load p%d heap'%n, heap(pg), 'est', round(pg.evaluate("DTAMemMon.estimate()")/1e6), flush=True)
    for n,_,_ in steps:
        tab(pg,n); pg.click('#dtaTabXo' if n>=6 else '#dtaTabX%d'%n); pg.wait_for_selector('#dtaAsk [data-ask="ok"]', state='visible', timeout=5000); pg.click('#dtaAsk [data-ask="ok"]'); pg.wait_for_timeout(800)
        for _ in range(5):
            if pg.is_visible('#dtaDlg .btns button'):
                bt=pg.locator('#dtaDlg .btns button'); txts=bt.all_inner_texts(); i=[k for k,t in enumerate(txts) if 'lose' in t]; bt.nth(i[0] if i else 0).click(); pg.wait_for_timeout(500)
        print('closed p%d items'%n, pg.evaluate("CapBar.models[%d]?CapBar.models[%d].items().length:-1"%(n,n)), flush=True)
    pg.wait_for_timeout(1500); tab(pg,1); pg.wait_for_timeout(500)
    print('after close all heap', heap(pg), 'est', round(pg.evaluate("DTAMemMon.estimate()")/1e6), 'meter', pg.evaluate("DTAMemMon.last"))
    r=pg.evaluate(FIND); print('retained >2MB buffers', r['MB'], 'MB'); [print('  ',x) for x in r['top']]
    if os.environ.get('SNAP'):
        cdp=ctx.new_cdp_session(pg); chunks=[]
        cdp.on('HeapProfiler.addHeapSnapshotChunk', lambda e: chunks.append(e['chunk']))
        cdp.send('HeapProfiler.takeHeapSnapshot', {'reportProgress': False}); open(os.environ['SNAP'],'w').write(''.join(chunks)); print('snap saved')
    print('errs', errs[:3])
