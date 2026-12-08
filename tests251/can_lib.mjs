import fs from 'fs';
const html = fs.readFileSync(process.env.DTA_HTML || '/workspace/dta-2.5.1/dev/index.html', 'utf8');
for (const id of ['icp-engine', 'dsp-module', 'dspx-module', 'elec-engine']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); if (m) { try { new Function(m[1])(); } catch (e) { console.error(id, e.message); } } }
export const { ICP, ELEC } = globalThis;
export async function loadCap(f) { return ICP.parseMatFile(await fs.openAsBlob(f), { name: f.split('/').pop() }); }
export const FUS = n => `/workspace/fusion-hscan2/13 Fusion_HSCAN2_${String(n).padStart(2, '0')}.mat`;
