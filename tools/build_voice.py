"""Builds the files in voice/ from the downloaded sources.

  py tools/build_voice.py <folder with kokoro/, misaki/ and ort/> <g2p.pt> <python with torch>

Kokoro-82M (model, voices): Apache 2.0.  misaki (word lists): Apache 2.0.  onnxruntime-web: MIT.  See voice/LICENSES.txt
"""
import json, pathlib, re, shutil, subprocess, sys
SRC, NET, TORCH = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
OUT = pathlib.Path(__file__).resolve().parent.parent / 'voice'
VOICES = 'af_heart af_bella af_sarah af_aoede af_kore bf_emma bf_isabella am_michael am_fenrir am_puck bm_george bm_fable'.split()
for d in ('model', 'voices', 'ort', 'samples'): (OUT / d).mkdir(parents=True, exist_ok=True)

# Big files travel in pieces, because uploads through the browser are limited to 10 MB at a time
STEP = 7_000_000
def split(src, name):
    for old in (OUT / name).parent.glob(pathlib.Path(name).name + '*.bin'): old.unlink()
    b, out = src.read_bytes(), []
    for i in range(0, len(b), STEP):
        n = f'{name}{i // STEP + 1:02d}.bin'; (OUT / n).write_bytes(b[i:i + STEP]); out.append(n)
    return out
for old in (OUT / 'model').glob('*.bin'): old.unlink()
parts = split(SRC / 'kokoro/model_quantized.onnx', 'model/')
engine = split(SRC / 'ort/ort-wasm-simd-threaded.wasm', 'ort/engine-')
for v in VOICES: shutil.copyfile(SRC / f'kokoro/voices/{v}.bin', OUT / f'voices/{v}.bin')
for f in ('ort-wasm-simd-threaded.mjs', 'ort.wasm.min.mjs'): shutil.copyfile(SRC / 'ort' / f, OUT / 'ort' / f)
# It asks for room to grow to 4 GB, which some iPads refuse outright. It never needs more than about 400 MB, so 1 GB is plenty.
g = OUT / 'ort/ort-wasm-simd-threaded.mjs'; t = g.read_text(encoding='utf-8'); assert t.count('maximum:65536') == 1
g.write_text('/* Changed for Found My Voice: smaller memory limit */\n' + t.replace('maximum:65536', 'maximum:16384'), encoding='utf-8', newline='\n')

# Word lists: one word per line, lowercase, the most careful list first
def one(p):
    fix = lambda x: x.replace('ɾ', 'T').replace('ʔ', 't')
    if isinstance(p, str): return fix(p)
    p = {k: fix(v) for k, v in p.items() if v}
    return p['DEFAULT'] if len(p) == 1 else '|'.join(f'{k}={v}' for k, v in p.items())
for r in ('us', 'gb'):
    d = {}
    for kind in ('gold', 'silver'):
        g = json.loads((SRC / f'misaki/{r}_{kind}.json').read_text(encoding='utf-8'))
        for w, p in sorted(g.items(), key=lambda x: x[0] != x[0].lower()):
            if len(w) == 1:
                if w.isalpha() and w.isascii() and w.isupper(): d['letter ' + w.lower()] = one(p)
                continue
            if w.isupper() and len(w) > 1 and w.lower() in g: continue
            d.setdefault(w.lower(), one(p))
    (OUT / f'{r}.txt').write_text('\n'.join(f'{w}\t{p}' for w, p in d.items()), encoding='utf-8', newline='\n')
    print(r, len(d), 'words')

# The network for words that aren't listed, with its numbers stored as single bytes
subprocess.run([TORCH, '-c', '''
import torch, json, sys, numpy as np
c = torch.load(sys.argv[1], map_location="cpu"); sd = c["sd"]; out = sys.argv[2]
name = {"e.weight": "e", "a.weight": "a", "o.weight": "o", "f.weight": "fw", "f.bias": "fb"}
t, blob = {}, b""
for k, v in sd.items():
    if k in name: n = name[k]
    else:
        g, rest = k.split(".", 1); kind, layer = rest.rsplit("_l", 1); n = kind + "_" + g + "_l" + layer
    a = v.numpy().astype(np.float32); rows = a.reshape(a.shape[0], -1) if a.ndim > 1 else a.reshape(1, -1)
    s = np.abs(rows).max(1) / 127 + 1e-12
    t[n] = {"shape": list(a.shape), "at": len(blob), "scale": [float("%.6g" % x) for x in s]}
    blob += np.clip(np.round(rows / s[:, None]), -127, 127).astype(np.int8).tobytes()
json.dump({"L": c["L"], "P": c["P"], "UP": c["UP"], "H": c["H"], "tensors": t}, open(out + "/net.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
open(out + "/net.bin", "wb").write(blob); print("network", len(blob), "bytes")
''', NET, str(OUT)], check=True)

# Common names and brands, written out by hand in tools/names_us.txt. The British voices get the same names in a British accent.
def british(p):
    p = re.sub(r'ɹ(?![ˈˌ]?[AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ])', 'R', p.replace('T', 't'))   # R: an r that isn't followed by a vowel
    for x, y in (('ɜR', 'ɜː'), ('ɜɹ', 'ɜːɹ'), ('ɑR', 'ɑː'), ('ɔR', 'ɔː'), ('ɛR', 'ɛː'), ('ɪR', 'ɪə'), ('əR', 'ə'), ('R', ''), ('O', 'Q'), ('æ', 'a')): p = p.replace(x, y)
    p = re.sub(r'ɑ(?!ː)', 'ɒ', p); p = re.sub(r'ɔ(?!ː)', 'ɔː', p)
    return re.sub(r'([ˈˌ][^AIOQWYaiuɑɒɔəɛɜɪʊʌ]*)([iu])(?!ː)', r'\1\2ː', p)
names = [l.split('\t') for l in (OUT.parent / 'tools/names_us.txt').read_text(encoding='utf-8').split('\n') if l]
(OUT / 'names.txt').write_text('\n'.join('\t'.join(n) for n in names), encoding='utf-8', newline='\n')
listed = {l.split('\t')[0] for l in (OUT / 'gb.txt').read_text(encoding='utf-8').split('\n')}
(OUT / 'names_gb.txt').write_text('\n'.join(f'{w}\t{british(p)}' for w, p in names if w not in listed), encoding='utf-8', newline='\n')

core = ['ort/ort-wasm-simd-threaded.mjs', 'ort/ort.wasm.min.mjs', 'us.txt', 'gb.txt', 'names.txt', 'names_gb.txt', 'net.json', 'net.bin'] + [f'voices/{v}.bin' for v in VOICES]
size = lambda n: {'name': n, 'size': (OUT / n).stat().st_size}
vocab = json.loads((SRC / 'kokoro/tokenizer.json').read_text(encoding='utf-8'))['model']['vocab']
(OUT / 'files.json').write_text(json.dumps({'parts': [size(p) for p in parts], 'engine': [size(p) for p in engine], 'core': [size(c) for c in core], 'vocab': vocab}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print('download', round(sum(size(x)['size'] for x in parts + engine + core) / 1e6, 1), 'MB')
