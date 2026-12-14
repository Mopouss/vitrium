// One worker thread of the instrument separation (live/demucs.mjs): builds the network from the model file once,
// then separates the segments it is given and sends each result back (the main thread cross-fades them).
import { parentPort, workerData } from 'worker_threads';
import { dmRead, Demucs } from './demucs.mjs';

let net = null;
try {
  net = new Demucs(dmRead(new Uint8Array(workerData.model)));
  parentPort.postMessage({ ready: true, bytes: net.bytes, simd: !!net.k, rate: net.rate, seg: net.seg, sources: net.sources });
} catch (e) {
  parentPort.postMessage({ error: e.message });
}
parentPort.on('message', (m) => {
  if (!net || !m || m.si === undefined) return;
  try {
    const L = new Float32Array(m.L), R = new Float32Array(m.R), len = L.length, seg = net.seg;
    const a = new Float32Array(seg), b = new Float32Array(seg);
    for (let i = 0; i < seg; i++) { const j = m.start + i; if (j >= 0 && j < len) { a[i] = L[j]; b[i] = R[j]; } }
    const y = net.forward(a, b);
    parentPort.postMessage({ si: m.si, y }, [y.buffer]);
  } catch (e) {
    parentPort.postMessage({ si: m.si, error: e.message });
  }
});
