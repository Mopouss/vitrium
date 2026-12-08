// what is in each capture: small-signal response (does it include a cab?), how it compresses, its harmonics
import { loadCapture, runNam, multiSine, toneDb, TONES, sine, harm, rms } from './lib.mjs';
import fs from 'fs';
const dir = process.argv[2];
for (const f of fs.readdirSync(dir)) {
  const spec = loadCapture(dir + '/' + f);
  const lo = toneDb(runNam(spec, multiSine(0.0005)), multiSine(0.0005));
  const r1k = lo[TONES.findIndex((t) => t >= 1000)];
  const at = (hz) => (lo[TONES.findIndex((t) => t >= hz)] - r1k).toFixed(1);
  // level in vs out: a 220 Hz sine from -50 to -6 dBFS
  const curve = [-50, -40, -30, -20, -12, -6].map((d) => { const a = Math.pow(10, d / 20), x = sine(a); return (20 * Math.log10(rms(runNam(spec, x)) / rms(x))).toFixed(1); });
  const h = harm(runNam(spec, sine(0.1)));
  console.log(f.replace('.nam', ''), '| sr', spec.sampleRate || 48000);
  console.log('   response vs 1 kHz:  100 Hz', at(100), ' 400', at(400), ' 3k', at(3000), ' 5k', at(5000), ' 8k', at(8000), '   (gain at 1 kHz small signal', r1k.toFixed(1), 'dB)');
  console.log('   gain dB at -50..-6 dBFS in:', curve.join(' '), '   harmonics @ -20 dBFS H2..H6:', h.map((v) => v.toFixed(0)).join(' '));
}
