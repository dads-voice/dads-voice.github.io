// Makes speech on this device with the Kokoro voice model, away from the main page so tapping stays quick.
// Nothing is sent anywhere: the files are downloaded once, kept for offline use, and every word is made here.
import { G2P } from './g2p.js';
const CACHE = 'dads-voice-sounds-v1';
const post = (m, move) => self.postMessage(m, move || []);
let files = null, session = null, ort = null, vocab = null;
const g2p = {}, style = {};

const url = name => new URL(name, self.location.href).href;
const list = async () => files || (files = await get('files.json').then(r => r.json()));
// Until everything is here, the list itself may be out of date
async function fresh() { const r = await fetch(url('files.json'), { cache: 'no-cache' }); if (r.ok) { await (await caches.open(CACHE)).put(url('files.json'), r.clone()); files = await r.json(); } return files || list(); }
async function complete() { const f = await list(); for (const x of everything(f)) if (!(await kept(x.name))) return false; return true; }
async function get(name) {
  const c = await caches.open(CACHE), hit = await c.match(url(name));
  if (hit) return hit;
  const r = await fetch(url(name));
  if (!r.ok) throw new Error('Could not load ' + name);
  await c.put(url(name), r.clone());
  return r;
}
const kept = async name => !!(await (await caches.open(CACHE)).match(url(name)));
const everything = f => f.parts.concat(f.engine, f.core);

const rest = ms => new Promise(r => setTimeout(r, ms));
// One file. A dropped or stalled connection is common on home Wi-Fi, so it tries again by itself before giving up.
// "?get" tells sw.js to stay out of the way: passing big files through it made the browser drop about one in ten.
async function piece(x, tell) {
  for (let go = 1; ; go++) {
    const stop = new AbortController(); let quiet;
    const alive = () => { clearTimeout(quiet); quiet = setTimeout(() => stop.abort(), 30000); };
    try {
      alive();
      const r = await fetch(url(x.name) + '?get', { signal: stop.signal });
      if (!r.ok || !r.body) throw new Error('Could not download ' + x.name);
      const rd = r.body.getReader(), bits = []; let n = 0;
      for (;;) { const { value, done: end } = await rd.read(); if (end) break; alive(); bits.push(value); n += value.length; tell(n); }
      if (n !== x.size) throw new Error('The download was cut short');
      return new Blob(bits, { type: r.headers.get('content-type') || 'application/octet-stream' });
    } catch (e) {
      if (go >= 6 || !navigator.onLine) throw e;
      tell(0); await rest(Math.min(8000, 500 * 2 ** go));
    } finally { clearTimeout(quiet); }
  }
}
async function download() {
  const f = await fresh(), all = everything(f), total = all.reduce((a, x) => a + x.size, 0), c = await caches.open(CACHE);
  let done = 0;
  for (const x of all) {
    // A file already here in full isn't fetched again, so a download that was cut off carries on where it stopped
    const have = await c.match(url(x.name));
    if (have && (await have.blob()).size === x.size) { done += x.size; post({ type: 'progress', done, total }); continue; }
    const from = done;
    const file = await piece(x, n => post({ type: 'progress', done: from + n, total }));
    await c.put(url(x.name), new Response(file, { headers: { 'Content-Type': file.type, 'Content-Length': String(x.size) } }));
    done += x.size;
  }
}
async function join(list) {
  const all = new Uint8Array(list.reduce((a, p) => a + p.size, 0)); let at = 0;
  for (const p of list) { all.set(new Uint8Array(await (await get(p.name)).arrayBuffer()), at); at += p.size; }
  return all;
}
async function load() {
  if (session) return;
  const f = await list();
  ort = await import('./ort/ort.wasm.min.mjs');
  ort.env.wasm.wasmPaths = url('ort/');
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = (await join(f.engine)).buffer;
  vocab = f.vocab;
  session = await ort.InferenceSession.create(await join(f.parts), { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableMemPattern: false });
  ort.env.wasm.wasmBinary = undefined;
}
async function speaker(voice) {
  const gb = voice[0] === 'b', k = gb ? 'gb' : 'us';
  if (!g2p[k]) g2p[k] = new G2P({ british: gb, dict: await (await get(k + '.txt')).text(), names: await (await get(gb ? 'names_gb.txt' : 'names.txt')).text(), net: await (await get('net.json')).json(), weights: await (await get('net.bin')).arrayBuffer() });
  if (!style[voice]) style[voice] = new Float32Array(await (await get('voices/' + voice + '.bin')).arrayBuffer());
  return g2p[k];
}
// Cut the silence the model leaves at both ends, and bring every voice up to the same strong level
function finish(a) {
  const R = 24000, F = 240; let from = 0, to = a.length, sum = 0, n = 0;
  const loud = i => { let e = 0; for (let j = i; j < i + F && j < a.length; j++) e += a[j] * a[j]; return Math.sqrt(e / F); };
  while (from < a.length - F && loud(from) < 0.004) from += F;
  while (to > from + F && loud(to - F) < 0.003) to -= F;
  from = Math.max(0, from - R * 0.02 | 0); to = Math.min(a.length, to + R * 0.06 | 0);
  for (let i = from; i < to; i += F) { const e = loud(i); if (e > 0.02) { sum += e * e; n++; } }
  const gain = n ? Math.min(6, 0.17 / Math.sqrt(sum / n)) : 1, out = new Float32Array(to - from), fade = R * 0.008 | 0;
  for (let i = 0; i < out.length; i++) {
    let v = a[from + i] * gain; const m = Math.abs(v);
    if (m > 0.7) v = Math.sign(v) * (0.7 + 0.28 * Math.tanh((m - 0.7) / 0.28));   // rounds off peaks instead of clipping them
    out[i] = v * Math.min(1, i / fade, (out.length - 1 - i) / fade);
  }
  return out;
}
async function make(m) {
  const g = await speaker(m.voice), ps = g.phonemes(m.text), ids = [];
  for (const c of ps) if (c in vocab && ids.length < 508) ids.push(vocab[c]);
  if (ids.length < 2) return { pcm: new Float32Array(0), ps, secs: 0 };
  const n = ids.length, st = style[m.voice], row = Math.min(n, st.length / 256 - 1);
  const o = await session.run({
    input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, n + 2]),
    style: new ort.Tensor('float32', st.slice(row * 256, row * 256 + 256), [1, 256]),
    speed: new ort.Tensor('float32', new Float32Array([m.speed || 1]), [1]),
  });
  const w = o[session.outputNames[0]], secs = w.data.length / 24000, pcm = finish(w.data);
  if (w.dispose) w.dispose();
  return { pcm, ps, secs };
}
let line = Promise.resolve();
self.onmessage = e => {
  const m = e.data;
  line = line.then(async () => {
    try {
      if (m.type === 'check') { const ok = await complete(); const f = ok ? files : await fresh().catch(list); post({ type: 'checked', id: m.id, ready: ok, size: everything(f).reduce((a, x) => a + x.size, 0) }); }
      else if (m.type === 'download') { await download(); post({ type: 'downloaded', id: m.id }); }
      else if (m.type === 'load') { const t = performance.now(); await load(); if (m.voice) await speaker(m.voice); post({ type: 'loaded', id: m.id, ms: performance.now() - t }); }
      else if (m.type === 'make') { await load(); const t = performance.now(), r = await make(m); post({ type: 'made', id: m.id, pcm: r.pcm, ps: r.ps, secs: r.secs, ms: performance.now() - t }, [r.pcm.buffer]); }
      else if (m.type === 'remove') { session = null; await caches.delete(CACHE); files = null; post({ type: 'removed', id: m.id }); }
    } catch (err) { post({ type: 'failed', id: m.id, for: m.type, why: String(err && err.message || err) }); }
  });
};
