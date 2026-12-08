// v2.3.0: the word "tab" (Tab 1…Tab 6, "tab bar", …) must not appear in anything a user can read.
// Scans (1) HTML text nodes + title/placeholder/aria-label/alt/value/label attributes, (2) every JavaScript string / template literal in
// the inline scripts (comments are ignored by the parser), for the built web page and the desktop copy. "table", "tablet" are fine.
// Internal ids/selectors (data-tab, #tabs, main#tabN, state.tab, ...) are listed in ALLOW and printed so they can be reviewed.
import fs from 'fs'; import { createRequire } from 'module'; import path from 'path';
const require = createRequire(import.meta.url); const here = path.dirname(new URL(import.meta.url).pathname);
const acorn = require(path.join(here, 'acorn.js'));
const targets = [process.argv[2] || '/workspace/in-cylinder-reader/index.html', '/workspace/scope-analyzer-desktop/app/index.html', '/workspace/scope-analyzer-desktop/app/desktop-bridge.js', '/workspace/scope-analyzer-desktop/main.js', '/workspace/scope-analyzer-desktop/preload.js'].filter(f => fs.existsSync(f));
const RE = /\btabs?\b|\btab(?=\d)/i;
const ALLOW = [/^data-tab$/, /^tabs?$/, /^#tabs\b/, /\[data-tab/, /^main\[id\^="tab"\]/, /^main\[id\^='tab'\]/, /^main#tab/, /^tab$/, /#tabs button/, /^\.tab\b/, /^dsk-t\d$/, /^tab(\d|' ?\+)/, /^tab-?\d$/, /^#tab\d/, /^btn-tab/, /\.tabs\b/, /^tabs? hide$/, /^tab hide$/, /^on$/];
let bad = 0, allowed = new Map();
function check(file, kind, text, line) { if (!RE.test(text)) return; if (ALLOW.some(a => a.test(text.trim())) ) { allowed.set(text.trim().slice(0, 60), (allowed.get(text.trim().slice(0, 60)) || 0) + 1); return; } bad++; console.log('FAIL', path.basename(file) + ':' + line, kind, JSON.stringify(text.slice(0, 160))); }
for (const f of targets) {
  const src = fs.readFileSync(f, 'utf8');
  const scripts = [];
  if (/\.html$/.test(f)) {
    let html = src.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (m, js, off) => { scripts.push({ js, line: src.slice(0, off).split('\n').length }); return ''; });
    html = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
    const attrRe = /\s(title|placeholder|aria-label|alt|value|label)\s*=\s*("([^"]*)"|'([^']*)')/gi; let m;
    while ((m = attrRe.exec(html))) check(f, 'attr ' + m[1], (m[3] ?? m[4]).replace(/&amp;/g, '&'), html.slice(0, m.index).split('\n').length);
    const text = html.replace(/<[^>]*>/g, '\n'); text.split('\n').forEach((t, i) => check(f, 'text', t.replace(/&[a-z]+;/g, ' '), i + 1));
    // <option>/<button> text are covered by the text pass; the document <title> too
  } else scripts.push({ js: src, line: 1 });
  for (const s of scripts) {
    let ast; try { ast = acorn.parse(s.js, { ecmaVersion: 'latest', sourceType: 'script', locations: true, allowHashBang: true }); } catch (e) { console.log('FAIL parse', path.basename(f), e.message); bad++; continue; }
    (function walk(n) { if (!n || typeof n.type !== 'string') return; if (n.type === 'Literal' && typeof n.value === 'string') check(f, 'js string', n.value, s.line + n.loc.start.line - 1); if (n.type === 'TemplateElement') check(f, 'js template', n.value.cooked || '', s.line + n.loc.start.line - 1);
      for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); } })(ast);
  }
  console.log('scanned', path.basename(f));
}
console.log('internal ids/selectors allowed (reviewed): ' + [...allowed.entries()].map(([k, v]) => k + ' ×' + v).join('; '));
console.log(bad ? bad + ' user-visible "tab" string(s) found' : 'PASS no user-visible "tab" wording');
process.exit(bad ? 1 : 0);
