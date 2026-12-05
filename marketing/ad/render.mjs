// renders ad.html frame by frame with Edge (Playwright) and encodes with ffmpeg
// node render.mjs <w> <h> <out.mp4|stills:dir> [fps] [times for stills, comma separated]
import { createRequire } from 'module';
import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process'; import { pathToFileURL } from 'url';
const require = createRequire(new URL('../../tests/test_app.mjs', import.meta.url));
const { chromium } = require('playwright');
const [, , w = '1920', h = '1080', out = 'ad.mp4', fpsA = '30', timesA = ''] = process.argv;
const W = +w, H = +h, FPS = +fpsA;
const browser = await chromium.launch({ channel: 'msedge', args: ['--allow-file-access-from-files', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await page.goto(pathToFileURL(path.resolve(process.env.PAGE || 'ad.html')).href + `?w=${W}&h=${H}`); // PAGE=themes.html for the second ad
await page.evaluate(() => window.AD.ready);
const draw = (t) => page.evaluate(async (t) => { window.AD.render(t); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }, t);
if (out.startsWith('stills:')) {
  const dir = out.slice(7); fs.mkdirSync(dir, { recursive: true });
  for (const t of timesA.split(',').map(Number)) { await draw(t); await page.screenshot({ path: path.join(dir, `t${t.toFixed(2)}.png`) }); }
} else {
  const dur = await page.evaluate(() => window.AD.DURATION), N = Math.round(dur * FPS);
  const ff = spawn(process.env.FFMPEG || 'ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  const t0 = Date.now();
  for (let f = 0; f < N; f++) {
    await draw(f / FPS);
    const buf = await page.screenshot({ type: 'png' });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    if (f % 90 === 0) console.log(`frame ${f}/${N} ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  ff.stdin.end(); await new Promise((r) => ff.on('close', r));
  console.log('done', out, ((Date.now() - t0) / 1000).toFixed(0), 's');
}
await browser.close();
