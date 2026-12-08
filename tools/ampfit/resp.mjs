// small-signal response of one of our amps at given knobs, relative to 1 kHz (like probe.mjs for the captures)
import { loadAmps, runAmp, multiSine, toneDb, TONES } from './lib.mjs';
const [model, patchS, ...sets] = process.argv.slice(2);
const { Amp, AMPS } = loadAmps();
const patch = patchS && patchS !== '-' ? JSON.parse(patchS) : {};
for (const [path, v] of Object.entries(patch)) { const ks = path.split('.'); let o = AMPS[model]; for (const kk of ks.slice(0, -1)) o = o[kk]; o[ks[ks.length - 1]] = v; }
const x = multiSine(0.0002, 1.25);
for (const s of sets) {
  const k = Object.assign({ model, inDb: 0, gain: 5, bass: 5, mid: 5, treble: 5, presence: 5, depth: 4, master: 5 }, JSON.parse(s));
  const r = toneDb(runAmp(Amp, k, x), x), r1 = r[TONES.findIndex((t) => t >= 1000)], at = (hz) => (r[TONES.findIndex((t) => t >= hz)] - r1).toFixed(1).padStart(6);
  console.log(s.padEnd(40), ' 50', at(50), ' 100', at(100), ' 400', at(400), ' 3k', at(3000), ' 5k', at(5000), ' 8k', at(8000));
}
