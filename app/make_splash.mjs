// Renders splash.html into splash.bmp: the picture Windows shows while Vitrium.exe unpacks itself
// (before the app can draw anything). run: node make_splash.mjs   (needs Playwright + Python Pillow)
import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', 'tests', 'test_app.mjs'));
const { chromium } = require('playwright');
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 420, height: 380 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(here, 'splash.html')).href + '?still=1');
await page.waitForTimeout(500);
const png = path.join(here, 'splash.png');
await page.screenshot({ path: png });
await browser.close();
execFileSync('python', ['-c', `from PIL import Image; Image.open(r'${png}').convert('RGB').save(r'${path.join(here, 'splash.bmp')}')`]);
(await import('fs')).unlinkSync(png); // only the .bmp is needed
console.log('wrote splash.bmp');
