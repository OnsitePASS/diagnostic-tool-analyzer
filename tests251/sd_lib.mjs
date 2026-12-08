import fs from 'fs';
const html = fs.readFileSync(process.env.DTA_HTML || '/workspace/dta-2.5.1/dev/index.html', 'utf8');
for (const id of ['icp-engine', 'ckp-engine', 'ws-engine', 'ps-engine', 'dta-engine']) { const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>')); if (m) new Function(m[1])(); }
export const { ICP, PS } = globalThis;
export async function loadCap(f = '/workspace/ps-startsdies/CKP CMP_Starts Dies.mat') { return ICP.parseMatFile(await fs.openAsBlob(f), { name: f.split('/').pop() }); }
