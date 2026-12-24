// 🖨️ node scripts/render.mjs still <outDir> <quality> t1 t2 ...      preview frames
//    node scripts/render.mjs film  <outDir> <quality> [from] [to]     PNG sequence, resumable
import {bundle} from '@remotion/bundler';
import {ensureBrowser, openBrowser, renderFrames, selectComposition} from '@remotion/renderer';
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [mode, out, quality, ...rest] = process.argv.slice(2), FPS = 30;
const exe = process.env.CHROME ?? '/opt/pw-browsers/chromium';
const serveUrl = process.env.BUNDLE && fs.existsSync(process.env.BUNDLE + '/index.html') ? process.env.BUNDLE : await bundle({outDir: process.env.BUNDLE, entryPoint: path.join(root, 'src/Film.jsx'), publicDir: path.join(root, 'public')});
const inputProps = {spp: Number(quality)}, chromiumOptions = {gl: 'swangle'};
const common = {serveUrl, inputProps, chromiumOptions, browserExecutable: exe, timeoutInMilliseconds: 600000, chromeMode: 'chrome-for-testing', logLevel: 'error'};
if (mode === 'bundle') process.exit(0);
const composition = await selectComposition({...common, id: 'film'});
fs.mkdirSync(out, {recursive: true});
const name = (f) => path.join(out, `${String(f).padStart(4, '0')}.png`);
const all = mode === 'still' ? rest.map((s) => Math.round(Number(s) * FPS)) : Array.from({length: Number(rest[1] ?? 899) - Number(rest[0] ?? 0) + 1}, (_, i) => i + Number(rest[0] ?? 0)).filter((f) => !fs.existsSync(name(f)));
const frames = [...new Set(all)].sort((a, b) => a - b);
let last = Date.now();
if (frames.length) await renderFrames({...common, composition, frameRange: frames.reduce((a, f) => { const l = a.at(-1); if (l && l[1] === f - 1) l[1] = f; else a.push([f, f]); return a; }, []), imageFormat: 'png', concurrency: 1, outputDir: null, onStart: () => {}, onFrameUpdate: () => {},
  onFrameBuffer: (buf, f) => { fs.writeFileSync(name(f) + '.tmp', buf); fs.renameSync(name(f) + '.tmp', name(f)); console.log(f, `${((Date.now() - last) / 1000).toFixed(1)}s`); last = Date.now(); },
  onBrowserLog: (l) => { if (l.type === 'error' || l.type === 'warning') console.log(l.type, l.text.slice(0, 600)); }});
process.exit(0);
