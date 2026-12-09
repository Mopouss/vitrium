// Re-amping: a take's clean input (DI, recorded next to the amp's sound) played through Vitrium's chain as it is set
// now – the same chain as the live sound (LiveChain), with the page's settings, cab IRs and NAM capture. Runs on its own
// thread so the engine keeps playing while a long take is rendered.
// Copyright (C) 2026 the Vitrium authors. GNU GPL v3 or later (see LICENSE).
import { Worker, isMainThread, parentPort, workerData } from 'worker_threads';

// job: { src (worklet source), params, ir: { sim, user }, nam, rate, d (interleaved stereo DI) } -> Float32Array (stereo)
export function renderReamp(job) {
  return new Promise((resolve, reject) => {
    const d = new Float32Array(job.d); // its own buffer, handed over to the thread
    const w = new Worker(new URL(import.meta.url), { workerData: { vitriumReamp: true, ...job, d }, transferList: [d.buffer] });
    w.once('message', (m) => { if (m.error) reject(new Error(m.error)); else resolve(m.out); w.terminate(); });
    w.once('error', reject);
    w.once('exit', (c) => { if (c) reject(new Error('re-amp stopped (' + c + ')')); });
  });
}

if (!isMainThread && workerData && workerData.vitriumReamp) {
  // the convolver prepares a cab IR in setImmediate steps: here they all run before the audio does
  const later = [];
  globalThis.setImmediate = (fn, ...a) => { later.push(() => fn(...a)); return 0; };
  const flush = () => { for (let k = 0; later.length && k < 1e6; k++) later.shift()(); };
  try {
    const { LiveChain } = await import('./dsp_host.mjs');
    const { resampleIRTo } = await import('./plugin_bridge.mjs');
    const { src, params, ir, nam, rate, d } = workerData;
    const chain = new LiveChain(src, rate);
    chain.onMeter = null;
    if (params) chain.setParams(params);
    const sim = ir && resampleIRTo(ir.sim, rate), user = ir && resampleIRTo(ir.user, rate);
    if (sim) chain.setSimIR(sim);
    if (user) chain.setUserIR(user);
    if (nam) chain.setNam(nam);
    flush();
    const n = d.length >> 1, B = 512, out = new Float32Array(2 * n), o = new Float32Array(2 * B);
    for (let at = 0; at < n; at += B) {
      const m = Math.min(B, n - at);
      chain.process(d.subarray(2 * at, 2 * (at + m)), 2, o, 2, m);
      for (let i = 0; i < 2 * m; i++) { const v = o[i]; out[2 * at + i] = v === v ? v : 0; }
      if (later.length) flush();
    }
    parentPort.postMessage({ out }, [out.buffer]);
  } catch (e) { parentPort.postMessage({ error: e.message }); }
}
