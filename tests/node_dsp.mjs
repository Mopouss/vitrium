// Loads the DSP source files into a sandbox (same order as the build) for fast Node tests.
import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const SRC = path.resolve(here, '..', 'src');
export function loadDsp(files, extraGlobals = {}, exportNames = []) {
  const code = files.map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n') +
    `\n;globalThis.__exports = { ${exportNames.join(', ')} };`;
  const registry = {};
  const ctx = {
    sampleRate: 48000, console, Math, Float32Array, Float64Array, Int32Array, Array, Map, Object, JSON, Number, isFinite,
    AudioWorkletProcessor: class { constructor() { this.port = { postMessage() {}, onmessage: null }; } },
    registerProcessor: (name, cls) => { registry[name] = cls; },
    ...extraGlobals,
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx, { filename: 'dsp.js' });
  return { ...ctx.__exports, registry, ctx };
}
