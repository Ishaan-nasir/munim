// Rebuilds every PNG of the brand from the SVGs (needs puppeteer-core and Google Chrome). node generate.mjs [path to puppeteer-core]
import fs from 'node:fs'; import path from 'node:path'; import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const pc = await import(process.argv[2] ?? 'puppeteer-core'); const puppeteer = pc.default ?? pc;
const read = (f) => fs.readFileSync(path.join(here, f), 'utf8'); fs.mkdirSync(path.join(here, 'png'), { recursive: true });
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new' }); const p = await b.newPage();
const font = '<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400..700&family=Plus+Jakarta+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap" rel="stylesheet">';
async function shot(html, w, h, out, transparent = true) {
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await p.setContent(`<!doctype html><html><head>${font}<style>html,body{margin:0;width:${w}px;height:${h}px;background:transparent}svg{display:block;width:100%;height:100%}</style></head><body>${html}</body></html>`, { waitUntil: 'load', timeout: 60000 });
  await p.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 4000))]));
  await p.screenshot({ path: path.join(here, 'png', out), omitBackground: transparent });
}
for (const [f, s, o] of [['mark-small.svg', 16, 'favicon-16.png'], ['mark-small.svg', 32, 'favicon-32.png'], ['mark.svg', 180, 'apple-touch-icon.png'], ['mark.svg', 192, 'icon-192.png'], ['mark.svg', 512, 'icon-512.png'], ['mark-maskable.svg', 512, 'icon-maskable-512.png'], ['mark-maskable.svg', 432, 'android-foreground-432.png']])
  await shot(read(f), s, s, o);
await shot(read('wordmark.svg'), 1040, 256, 'wordmark-1040.png');
await shot(`<div style="width:1200px;height:630px;box-sizing:border-box;padding:72px 80px;background:#F5EFE6;font-family:'Plus Jakarta Sans',sans-serif;color:#161B17;display:flex;flex-direction:column;justify-content:space-between;position:relative;overflow:hidden">
  <div style="display:flex;align-items:center;gap:20px"><div style="width:72px;height:72px">${read('mark.svg')}</div><span style="font-family:Fraunces,serif;font-size:46px;font-weight:560;letter-spacing:-1px">Munim</span></div>
  <div style="font-family:Fraunces,serif;font-size:84px;line-height:1.0;letter-spacing:-2.5px;max-width:860px;font-weight:520">Stop a bad bill <span style="color:#14532D">before</span> you pay.</div>
  <div style="display:flex;justify-content:space-between;align-items:end;font-size:26px;color:#3D4840"><span>Code checks the money. Gemini explains in Hindi. You decide.</span>
  <span style="font-family:'IBM Plex Mono',monospace;font-size:22px;color:#B3261E;border:2px solid #B3261E;border-radius:8px;padding:6px 12px;white-space:nowrap">07AABCS1429B1Z3 · fake GSTIN</span></div>
  </div>`, 1200, 630, 'og-card.png', false);
await b.close(); console.log(fs.readdirSync(path.join(here, 'png')).join(' '));
