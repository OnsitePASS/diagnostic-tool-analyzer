import sys, os, json, zipfile, shutil, struct
sys.path.insert(0, '/workspace/in-cylinder-reader/tests23')
from common import *
from playwright.sync_api import sync_playwright
fails = []
def ok(c, m):
    print(('PASS ' if c else 'FAIL ') + m)
    if not c: fails.append(m)
GOOD = '/tmp/roundtrip.scopepkg'
R = '/tmp/rej'; shutil.rmtree(R, ignore_errors=True); os.makedirs(R)
raw = open(GOOD, 'rb').read()
z = zipfile.ZipFile(GOOD)
def data_off(name):
    i = z.getinfo(name); nl, el = struct.unpack('<HH', raw[i.header_offset + 26:i.header_offset + 30]); return i.header_offset + 30 + nl + el, i.file_size
def patched(fn, off, fnb):
    b = bytearray(raw); b[off] = fnb(b[off]); open(fn, 'wb').write(bytes(b))
cases = []  # (file, expected code, expected snippet)
# 1. plain zip, 2. same zip renamed, 3. csv, 4. mat, 5. csv renamed, 6. empty, 7. random text renamed
with zipfile.ZipFile(R + '/plain.zip', 'w', zipfile.ZIP_DEFLATED) as w: w.writestr('hello.txt', 'hello world ' * 200)
shutil.copy(R + '/plain.zip', R + '/plain-renamed.scopepkg')
shutil.copy(FILES[7][0], R + '/log.csv'); shutil.copy(ROBBY, R + '/capture.mat'); shutil.copy(FILES[7][0], R + '/log-renamed.scopepkg')
open(R + '/empty.scopepkg', 'wb').close(); open(R + '/notes.scopepkg', 'w').write('this is not a package at all, just text ' * 10)
# an unrelated archive with a marker-looking name but different content
with zipfile.ZipFile(R + '/fake-marker.scopepkg', 'w', zipfile.ZIP_STORED) as w: w.writestr('onsitepass-scope-package', 'nope'); w.writestr('manifest.json', '{}')
# renamed other archive formats: gzip / tar / 7z-ish header
import gzip, tarfile
open(R + '/archive.tar.gz', 'wb').write(gzip.compress(b'x' * 5000)); shutil.copy(R + '/archive.tar.gz', R + '/archive-renamed.scopepkg')
# tampered capture byte, edited session.json, truncated, newer format, edited manifest kind, marker magic edited, entry removed from manifest
cap = [n for n in z.namelist() if n.startswith('files/p2/')][0]; o, s = data_off(cap); patched(R + '/tampered-capture.scopepkg', o + s // 2, lambda v: v ^ 0x55)
o, s = data_off('session.json'); patched(R + '/tampered-session.scopepkg', o + 5, lambda v: v ^ 0x01)
open(R + '/truncated.scopepkg', 'wb').write(raw[:len(raw) // 2]); open(R + '/truncated-tail.scopepkg', 'wb').write(raw[:-30])
o, s = data_off('manifest.json'); m = raw[o:o + s]; i = m.index(b'"format": 1'); b = bytearray(raw); b[o + i + len(b'"format": ')] = ord('2'); open(R + '/newer.scopepkg', 'wb').write(bytes(b))
b = bytearray(raw); i = m.index(b'onsitepass-scope-analyzer-package'); b[o + i + 2] = ord('X'); open(R + '/kind-edited.scopepkg', 'wb').write(bytes(b))
o2, _ = data_off('onsitepass-scope-package'); patched(R + '/marker-edited.scopepkg', o2 + 3, lambda v: v ^ 0x20)
b = bytearray(raw); i = m.index(b'"appVersion": "2.5.0-pre"'); b[o + i + len(b'"appVersion": "2.')] = ord('9'); open(R + '/manifest-appversion-edited.scopepkg', 'wb').write(bytes(b))  # allowed? app version alone is informational
expect = {
 'plain.zip': 'NOT_PKG', 'plain-renamed.scopepkg': 'NOT_PKG', 'log.csv': 'NOT_PKG', 'capture.mat': 'NOT_PKG', 'log-renamed.scopepkg': 'NOT_PKG', 'empty.scopepkg': 'NOT_PKG', 'notes.scopepkg': 'NOT_PKG',
 'fake-marker.scopepkg': 'NOT_PKG', 'archive.tar.gz': 'NOT_PKG', 'archive-renamed.scopepkg': 'NOT_PKG', 'marker-edited.scopepkg': 'NOT_PKG', 'kind-edited.scopepkg': 'NOT_PKG',
 'tampered-capture.scopepkg': 'TAMPERED', 'tampered-session.scopepkg': 'TAMPERED', 'truncated.scopepkg': 'CORRUPT', 'truncated-tail.scopepkg': 'CORRUPT', 'newer.scopepkg': 'NEWER', 'manifest-appversion-edited.scopepkg': None}
with sync_playwright() as p:
    pg = new_page(p)
    pg.set_input_files('#pkgIn', GOOD); until(pg, "__PKG.lastOk", 180); pg.wait_for_timeout(1500)
    pg.evaluate("__PKG.lastOk=null"); pg.click('[data-pkg-btn="OK"]')
    base = snap(pg)
    first = True
    for fn, code in expect.items():
        if code is None: continue
        pg.evaluate("__PKG.lastError=null")
        pg.set_input_files('#pkgIn', R + '/' + fn); until(pg, "__PKG.lastError", 60)
        e = pg.evaluate("__PKG.lastError"); txt = pg.inner_text('#pkgDlg')
        ok(e['code'] == code, '%s rejected as %s (got %s)' % (fn, code, e['code']))
        ok(e['message'] in txt or e['message'].replace('\u2019', "'") in txt.replace('\u2019', "'"), '%s: message is shown on screen' % fn)
        ok(snap(pg) == base, '%s: session left untouched' % fn)
        if fn == 'plain.zip': pg.screenshot(path=OUT + 'v230-load-package-rejected-plain-zip.png'); print('MSG', e['message'])
        if fn == 'tampered-capture.scopepkg': pg.screenshot(path=OUT + 'v230-load-package-rejected-tampered.png'); print('MSG', e['message'])
        if fn == 'newer.scopepkg': print('MSG', e['message'])
        if fn == 'truncated.scopepkg': print('MSG', e['message'])
        pg.click('[data-pkg-btn="OK"]')
    pg.evaluate("__PKG.lastError=null"); pg.set_input_files('#pkgIn', R + '/log.csv'); until(pg, "__PKG.lastError", 30)
    ok(pg.evaluate("__PKG.lastError.message").startswith("This isn\u2019t a Diagnostic Tool Analyzer package (.scopepkg). Import only opens .scopepkg files made with Export in this app."), 'exact plain-word message for non-package files')
    pg.click('[data-pkg-btn="OK"]')
    # input accepts .scopepkg only
    ok(pg.get_attribute('#pkgIn', 'accept') == '.scopepkg', 'file picker accept is .scopepkg only')
    # the good package still opens afterwards (answers the replace prompt)
    pg.evaluate("__PKG.lastOk=null"); pg.set_input_files('#pkgIn', GOOD); pg.wait_for_selector('[data-pkg-btn="Replace everything"]'); pg.click('[data-pkg-btn="Replace everything"]'); until(pg, "__PKG.lastOk", 180); pg.wait_for_timeout(1200)
    ok(snap(pg) == base, 'valid package still loads identically after the rejections')
    # cancel keeps session
    pg.click('[data-pkg-btn="OK"]'); pg.evaluate("__PKG.lastOk=null")
    pg.set_input_files('#pkgIn', GOOD); pg.wait_for_selector('[data-pkg-btn="Cancel"]'); pg.click('[data-pkg-btn="Cancel"]'); pg.wait_for_timeout(300)
    ok(snap(pg) == base and pg.evaluate("__PKG.lastOk") is None, 'Cancel at the replace prompt leaves the session untouched')
    print('console errors:', pg.errs)
print('FAILS:', fails); sys.exit(1 if fails else 0)
