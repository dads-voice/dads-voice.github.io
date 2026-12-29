// English text to the sounds the Kokoro voice model was trained on.
// The word list and the rules for word endings are from misaki (github.com/hexgrad/misaki, Apache License 2.0),
// rewritten for the browser. Names and other words that aren't in the list go to a small network trained on that list.
const VOWELS = new Set('AIOQWYaiuæɑɒɔəɛɜɪʊʌᵻ');
const CONSONANTS = new Set('bdfhjklmnpstvwzðŋɡɹTʃʒʤʧθ');
const US_TAUS = new Set('AIOWYiuæɑəɛɪɹʊʌ');
const PAUSE = new Set(';:,.!?—…');
const P1 = 'ˈ', P2 = 'ˌ';
const hasAny = (s, set) => { for (const c of s) if (set.has(c)) return true; return false; };

function stress(ps, n) {
  if (n == null || !ps) return ps;
  const one = ps.includes(P1), two = ps.includes(P2);
  const put = mark => {
    if (!hasAny(ps, VOWELS)) return ps;
    const i = [...ps].findIndex(c => VOWELS.has(c)); const a = [...ps]; a.splice(i, 0, mark); return a.join('');
  };
  if (n < -1) return ps.replaceAll(P1, '').replaceAll(P2, '');
  if (n === -1 || ((n === 0 || n === -0.5) && one)) return ps.replaceAll(P2, '').replaceAll(P1, P2);
  if ((n === 0 || n === 0.5 || n === 1) && !one && !two) return put(P2);
  if (n >= 1 && !one && two) return ps.replaceAll(P2, P1);
  if (n > 1 && !one && !two) return put(P1);
  return ps;
}

// ---------- Numbers, money, times and symbols become words ----------
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = '0 0 twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function cardinal(n) {
  n = Math.floor(n);
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[n / 10 | 0] + (n % 10 ? ' ' + ONES[n % 10] : '');
  if (n < 1000) return ONES[n / 100 | 0] + ' hundred' + (n % 100 ? ' and ' + cardinal(n % 100) : '');
  for (const [size, name] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']])
    if (n >= size) return cardinal(Math.floor(n / size)) + ' ' + name + (n % size ? ' ' + cardinal(n % size) : '');
  return String(n);
}
const ORD = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
export function ordinal(n) {
  const w = cardinal(n).split(' '), last = w.pop();
  w.push(ORD[last] || (last.endsWith('y') ? last.slice(0, -1) + 'ieth' : last + 'th'));
  return w.join(' ');
}
const digits = s => [...s].filter(c => c >= '0' && c <= '9').map(c => c === '0' ? 'oh' : ONES[c]).join(' ');
function year(n) {
  if (n % 1000 < 10) return cardinal(n);
  const a = Math.floor(n / 100), b = n % 100;
  return cardinal(a) + (b === 0 ? ' hundred' : b < 10 ? ' oh ' + ONES[b] : ' ' + cardinal(b));
}
const UNITS = { mg: 'milligram', ml: 'milliliter', mcg: 'microgram', g: 'gram', kg: 'kilogram', lb: 'pound', lbs: 'pound', oz: 'ounce', ft: 'foot', hr: 'hour', hrs: 'hour', min: 'minute', mins: 'minute', mph: 'mile per hour', cm: 'centimeter', mm: 'millimeter', km: 'kilometer' };
const plural = (w, n) => n === 1 ? w : w === 'foot' ? 'feet' : w.startsWith('mile ') ? w.replace('mile', 'miles') : w + 's';
const num = s => { s = s.replace(/,/g, ''); const [a, b] = s.split('.'); return (a ? cardinal(Number(a)) : '') + (b ? ' point ' + [...b].map(c => ONES[c]).join(' ') : ''); };
export function words(text) {
  let t = ' ' + text.normalize('NFKC') + ' ';
  t = t.replace(/[\u2018\u2019\u02BC`]/g, "'").replace(/[\u201C\u201D"]/g, ' ').replace(/\.{2,}/g, '…').replace(/\s[-\u2013]\s|\u2013|--+/g, ' — ');
  t = t.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ');
  t = t.replace(/\bhttps?:\/\/(www\.)?/gi, '').replace(/\b([a-z0-9]+)\.(com|org|net|gov|edu|io)\b/gi, '$1 dot $2');
  t = t.replace(/\$\s?(\d[\d,]*)(?:\.(\d\d))?(?!\d)/g, (m, d, c) => {
    const n = Number(d.replace(/,/g, '')), k = c ? Number(c) : 0;
    return [n || !k ? cardinal(n) + plural(' dollar', n) : '', k ? cardinal(k) + plural(' cent', k) : ''].filter(Boolean).join(' and ');
  });
  t = t.replace(/\b(\d{1,2}):(\d\d)(?!\d)(\s*[ap]\.?m\b\.?)?/gi, (m, h, mi, ap) => cardinal(Number(h)) + (mi === '00' ? (ap ? '' : " o'clock") : mi[0] === '0' ? ' oh ' + ONES[mi[1]] : ' ' + cardinal(Number(mi))) + (ap ? ' ' + (/a/i.test(ap) ? 'A.M.' : 'P.M.') : ''));
  t = t.replace(/\b(\d{1,2})\s*([ap])\.?m\b\.?/gi, (m, h, ap) => cardinal(Number(h)) + ' ' + ap.toUpperCase() + '.M.');
  t = t.replace(/\b(?:\(?\d{3}\)?[-. ])?\d{3}[-.]\d{4}\b/g, m => m.replace(/[()]/g, '').split(/[-. ]/).map(digits).join(', '));
  t = t.replace(/\b(911|988|411|311|211)\b/g, m => digits(m));
  t = t.replace(/\b24\/7\b/g, 'twenty four seven').replace(/\b1\/2\b/g, 'one half').replace(/\b1\/4\b/g, 'one quarter').replace(/\b3\/4\b/g, 'three quarters').replace(/\b1\/3\b/g, 'one third').replace(/\b2\/3\b/g, 'two thirds');
  t = t.replace(/\b(\d[\d,]*)(st|nd|rd|th)\b/gi, (m, n) => ordinal(Number(n.replace(/,/g, ''))));
  t = t.replace(/\b(\d[\d,]*(?:\.\d+)?)\s?(mg|ml|mcg|kg|g|lbs?|oz|ft|hrs?|mins?|mph|cm|mm|km)\b/gi, (m, n, u) => num(n) + ' ' + plural(UNITS[u.toLowerCase()], Number(n.replace(/,/g, ''))));
  t = t.replace(/(\d)\s?%/g, '$1 percent').replace(/°\s?F\b/g, ' degrees').replace(/°\s?C\b/g, ' degrees Celsius').replace(/°/g, ' degrees');
  t = t.replace(/\b(1[1-9]\d\d|20\d\d)(s)?\b/g, (m, y, s) => { const w = year(Number(y)); return !s ? w : w.endsWith('y') ? w.slice(0, -1) + 'ies' : w + 's'; });
  t = t.replace(/(^|\s)-(\d)/g, '$1minus $2').replace(/\d[\d,]*(?:\.\d+)?|\.\d+/g, m => { const c = (m.match(/,$/) || [''])[0]; return ' ' + num(c ? m.slice(0, -1) : m) + c + ' '; });
  t = t.replace(/\bw\/(?=\s)/gi, 'with').replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/@/g, ' at ').replace(/=/g, ' equals ').replace(/\b(\w+)\/(\w+)\b/g, '$1 or $2').replace(/#/g, ' number ');
  t = t.replace(/\b(Mr|Mrs|Ms|Dr|Jr|Sr|vs)\./g, '$1').replace(/\bSt\.?(?=\s+[A-Z])/g, 'Saint').replace(/\bSt\b\.?/g, 'street');
  return t.replace(/\s+/g, ' ').trim();
}

// ---------- The small network for words that aren't in the list ----------
class Net {
  // meta: { L, P, UP, H, tensors: { name: { shape, at, scale } } }, bytes: int8 weights
  constructor(meta, bytes) {
    this.m = meta; this.w = {};
    const all = new Int8Array(bytes);
    for (const k of Object.keys(meta.tensors)) {
      const t = meta.tensors[k], n = t.shape.reduce((a, b) => a * b, 1), cols = n / t.scale.length, out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = all[t.at + i] * t.scale[i / cols | 0];
      this.w[k] = out;
    }
  }
  // One direction of one GRU layer, the same arithmetic PyTorch uses
  gru(x, T, I, name, back) {
    const H = this.m.H, wi = this.w['weight_ih_' + name], wh = this.w['weight_hh_' + name], bi = this.w['bias_ih_' + name], bh = this.w['bias_hh_' + name];
    const out = new Float32Array(T * H), a = new Float32Array(3 * H), b = new Float32Array(3 * H); let h = new Float32Array(H);
    for (let s = 0; s < T; s++) {
      const t = back ? T - 1 - s : s;
      for (let r = 0; r < 3 * H; r++) {
        let u = bi[r], v = bh[r];
        for (let c = 0, o = r * I, q = t * I; c < I; c++) u += wi[o + c] * x[q + c];
        for (let c = 0, o = r * H; c < H; c++) v += wh[o + c] * h[c];
        a[r] = u; b[r] = v;
      }
      const n = new Float32Array(H);
      for (let c = 0; c < H; c++) {
        const r = 1 / (1 + Math.exp(-a[c] - b[c])), z = 1 / (1 + Math.exp(-a[H + c] - b[H + c]));
        n[c] = (1 - z) * Math.tanh(a[2 * H + c] + r * b[2 * H + c]) + z * h[c];
      }
      out.set(n, t * H); h = n;
    }
    return out;
  }
  both(x, T, I, name) {
    const H = this.m.H, f = this.gru(x, T, I, name, false), b = this.gru(x, T, I, name + '_reverse', true), o = new Float32Array(T * 2 * H);
    for (let t = 0; t < T; t++) { o.set(f.subarray(t * H, t * H + H), t * 2 * H); o.set(b.subarray(t * H, t * H + H), t * 2 * H + H); }
    return o;
  }
  say(word, british) {
    const { L, P, UP, H } = this.m, ids = [...word].map(c => L.indexOf(c) + 1).filter(Boolean), T = ids.length, E = 64;
    if (!T) return '';
    const x = new Float32Array(T * E), e = this.w.e, a = this.w.a;
    ids.forEach((id, t) => { for (let c = 0; c < E; c++) x[t * E + c] = e[id * E + c] + a[(british ? E : 0) + c]; });
    let h = this.both(this.both(x, T, E, 'g1_l0'), T, 2 * H, 'g1_l1');
    const U = new Float32Array(T * UP * 2 * H);
    for (let t = 0; t < T; t++) for (let u = 0; u < UP; u++) for (let c = 0; c < 2 * H; c++) U[(t * UP + u) * 2 * H + c] = h[t * 2 * H + c] + this.w.o[u * 2 * H + c];
    h = this.both(U, T * UP, 2 * H, 'g2_l0');
    const K = P.length + 1, fw = this.w.fw, fb = this.w.fb; let out = '', last = 0;
    for (let t = 0; t < T * UP; t++) {
      let best = 0, bv = -Infinity;
      for (let k = 0; k < K; k++) { let v = fb[k]; for (let c = 0; c < 2 * H; c++) v += fw[k * 2 * H + c] * h[t * 2 * H + c]; if (v > bv) { bv = v; best = k; } }
      if (best && best !== last) out += P[best - 1];
      last = best;
    }
    return out;
  }
}

// ---------- Which way to say "read", "live", "close": a guess from the words around it ----------
const NOUNISH = new Set("a an the this that these those my your his her its our their some any no every each another one's in on of for with from at".split(' '));
const VERBISH = new Set("to i you we they he she it can can't could will won't would wouldn't should shouldn't must may might do don't does doesn't did didn't please let's i'll you'll we'll they'll he'll she'll i'd not never always just who".split(' '));
const PASTISH = new Set("have has had i've you've we've they've was were been be is are i'm he's she's it's already yesterday got".split(' '));
const BE = new Set("is are was were be been i'm you're we're they're he's she's it's so very too more really feel feels".split(' '));

export class G2P {
  constructor(opts) {
    this.gb = !!opts.british;
    this.d = new Map();
    for (const line of opts.dict.split('\n')) { const i = line.indexOf('\t'); if (i > 0) this.d.set(line.slice(0, i), line.slice(i + 1)); }
    for (const line of (opts.names || '').split('\n')) { const i = line.indexOf('\t'); if (i > 0) this.d.set(line.slice(0, i), line.slice(i + 1)); }
    this.net = opts.net ? new Net(opts.net, opts.weights) : null;
    this.made = new Map();
  }
  entry(w, tag, end) {
    const v = this.d.get(w);
    if (v == null) return null;
    if (!v.includes('=')) return v;
    const o = Object.fromEntries(v.split('|').map(x => x.split('=')));
    if (end && o.None) return o.None;
    return o[tag] || (/^VB/.test(tag) && o.VERB) || o.DEFAULT;
  }
  known(w) { return this.d.has(w); }
  spell(letters) {
    const ps = [...letters].filter(c => /[a-z]/i.test(c)).map(c => this.d.get('letter ' + c.toLowerCase()) || '').join('');
    const q = stress(ps, 0), i = q.lastIndexOf(P2);
    return i < 0 ? q : q.slice(0, i) + P1 + q.slice(i + 1);
  }
  s(p) { return !p ? null : 'ptkfθ'.includes(p.at(-1)) ? p + 's' : 'szʃʒʧʤ'.includes(p.at(-1)) ? p + (this.gb ? 'ɪ' : 'ᵻ') + 'z' : p + 'z'; }
  ed(p) {
    if (!p) return null;
    const z = p.at(-1), i = this.gb ? 'ɪ' : 'ᵻ';
    if ('pkfθʃsʧ'.includes(z)) return p + 't';
    if (z === 'd') return p + i + 'd';
    if (z !== 't') return p + 'd';
    if (this.gb || p.length < 2) return p + 'ɪd';
    return US_TAUS.has(p.at(-2)) ? p.slice(0, -1) + 'Tᵻd' : p + 'ᵻd';
  }
  ing(p) {
    if (!p) return null;
    if (!this.gb && p.length > 1 && p.at(-1) === 't' && US_TAUS.has(p.at(-2))) return p.slice(0, -1) + 'Tɪŋ';
    return (this.gb && /[əː]$/.test(p) ? p + 'ɹ' : p) + 'ɪŋ';
  }
  stem(w, tag) {
    const k = x => this.known(x) ? this.entry(x, tag) : null;
    let p;
    if (w.length > 2 && w.endsWith('s')) {
      if (!w.endsWith('ss') && (p = k(w.slice(0, -1)))) return this.s(p);
      if ((w.endsWith("'s") || (w.length > 4 && w.endsWith('es') && !w.endsWith('ies'))) && (p = k(w.slice(0, -2)))) return this.s(p);
      if (w.length > 4 && w.endsWith('ies') && (p = k(w.slice(0, -3) + 'y'))) return this.s(p);
    }
    if (w.length > 3 && w.endsWith('d')) {
      if (!w.endsWith('dd') && w.endsWith('ed') && (p = k(w.slice(0, -1)))) return this.ed(p);
      if (w.length > 4 && w.endsWith('ed') && !w.endsWith('eed') && (p = k(w.slice(0, -2)))) return this.ed(p);
      if (/([bcdgklmnprstvxz])\1ed$/.test(w) && (p = k(w.slice(0, -3)))) return this.ed(p);
    }
    if (w.length > 4 && w.endsWith('ing')) {
      if (w.length > 5 && (p = k(w.slice(0, -3)))) return this.ing(p);
      if ((p = k(w.slice(0, -3) + 'e'))) return this.ing(p);
      if (w.length > 5 && /([bcdgklmnprstvxz])\1ing$|cking$/.test(w) && (p = k(w.slice(0, -4)))) return this.ing(p);
    }
    return null;
  }
  tag(i, ws) {
    const w = ws[i].toLowerCase(), prev = (ws[i - 1] || '').toLowerCase(), prev2 = (ws[i - 2] || '').toLowerCase(), next = (ws[i + 1] || '').toLowerCase();
    if (w === 'read') return PASTISH.has(prev) || PASTISH.has(prev2) || /\b(yesterday|last|ago|already)\b/i.test(ws.join(' ')) ? 'VBD' : 'VERB';
    if (w === 'live') return BE.has(prev) || NOUNISH.has(prev) ? 'ADJ' : 'VERB';
    if (w === 'close') return BE.has(prev) || next === 'to' || next === 'by' ? 'ADJ' : NOUNISH.has(prev) ? 'ADJ' : 'VERB';
    if (w === 'use') return NOUNISH.has(prev) ? 'NOUN' : 'VERB';
    if (w === 'lead' && NOUNISH.has(prev)) return 'VERB';
    if (VERBISH.has(prev)) return 'VERB';
    if (NOUNISH.has(prev)) return 'NOUN';
    if (i === 0 && next && !PAUSE.has(next)) return 'VERB';
    return 'NN';
  }
  // ctx.vowel: whether the next sound is a vowel (null at a pause)
  word(raw, i, ws, ctx) {
    const w = raw.toLowerCase().replace(/^'+|'+$/g, ''), end = ctx.vowel == null;
    if (/^([a-z]\.){1,}[a-z]?\.?$/i.test(raw)) return this.spell(raw);
    if (w === 'a') return raw === 'A' && ws.length === 1 ? 'ˈA' : end ? 'ˈA' : 'ɐ';
    if (w === 'an') return 'ɐn';
    if (w === 'i') return ws.length === 1 ? 'ˈI' : P2 + 'I';
    if (w === 'am' && !end) return 'ɐm';
    if (w === 'to') return end ? 'tu' : ctx.vowel ? 'tʊ' : 'tə';
    if (w === 'the') return ctx.vowel ? 'ði' : 'ðə';
    if (w === 'in') return end ? 'ˈɪn' : 'ɪn';
    if (w === 'us') return raw === 'US' && NOUNISH.has((ws[i - 1] || '').toLowerCase()) ? this.spell('us') : stress(this.entry('us'), null) || 'ˌʌs';
    if (w === 'used' && ctx.to) return this.entry('used', 'VBD');
    if (/^(tv|dvd|cd|ac|pc|tvs|dvds|pt|ot|er|icu|mri|usa|uk|nfl|nba|mlb|nhl|cnn|abc|nbc|cbs|pbs|hbo|bbc|espn|fbi|cpap|adhd|ems|gps|usb|atm|bbq|pj|pjs|jp|aj|cj|dj|tj|rj|iv|ivs|uti|ekg|bp)$/.test(w) && (raw !== w || /^(tvs?|dvds?|cds?|pc|usa|nfl|nba|bbq|gps|usb|atm|pjs?|icu|mri|ekg)$/.test(w))) return /[a-z]s$/.test(raw) && w !== 'pbs' && w !== 'cbs' && w !== 'ems' && w !== 'gps' ? this.s(this.spell(w.slice(0, -1))) : this.spell(w);
    const tag = this.tag(i, ws), caps = raw === w ? null : raw.length > 1 && raw === raw.toUpperCase() ? 2 : 0.5;
    let p = this.entry(w, tag, end);
    if (p != null) return stress(p, caps);
    p = this.stem(w, tag);
    if (p) return p;
    // iPad, iPhone, FaceTime, McDonald: say the parts
    const parts = raw.match(/^i(?=[A-Z])|[A-Z]?[a-z']+|[A-Z]+(?![a-z])/g);
    if (parts && parts.length > 1 && !/^(Mc|Mac|O'|De|La|Le|Di|Van)/.test(raw)) return parts.map((x, n) => x === 'i' ? 'ˈI' : stress(this.word(x, 0, [x, ''], { vowel: false }), n && parts[0] !== 'i' ? -0.5 : n ? -0.5 : null)).join('');
    if (raw.length > 1 && raw.length < 5 && raw === raw.toUpperCase() && !/[AEIOUY]/.test(raw)) return this.spell(raw);
    const bare = w.replace(/'s$/, ''), possessive = bare !== w;
    p = this.known(bare) ? this.entry(bare, tag) : this.guess(bare);
    return possessive ? this.s(p) : p;
  }
  guess(w) {
    if (!/[a-z]/.test(w)) return '';
    if (!/[aeiouy]/.test(w)) return w.length < 5 ? this.spell(w) : '';
    if (this.made.has(w)) return this.made.get(w);
    let p = this.net ? this.net.say(w.replace(/[^a-z']/g, ''), this.gb) : '';
    if (p && !p.includes(P1)) p = stress(p, 2);
    this.made.set(w, p);
    return p;
  }
  phonemes(text) {
    const t = words(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const toks = t.match(/(?:[A-Za-z]\.){2,}|[A-Za-z]+(?:'[A-Za-z]+)*'?|[.,!?;:…—]|-/g) || [];
    const ws = toks.filter(x => /[A-Za-z]/.test(x)), out = [];
    let ctx = { vowel: null, to: false }, wi = ws.length;
    for (let i = toks.length - 1; i >= 0; i--) {
      const k = toks[i];
      if (k === '-') continue;
      if (!/[A-Za-z]/.test(k)) { out.unshift(k); ctx = { vowel: null, to: false }; continue; }
      wi--;
      const p = this.word(k, wi, ws, ctx) || '';
      const first = [...p].find(c => VOWELS.has(c) || CONSONANTS.has(c));
      ctx = { vowel: first ? VOWELS.has(first) : ctx.vowel, to: k.toLowerCase() === 'to' };
      if (p) out.unshift(p);
    }
    let r = '';
    out.forEach(x => { r += PAUSE.has(x) ? x : (r ? ' ' : '') + x; });
    r = r.replace(/ɾ/g, 'T').replace(/ʔ/g, 't').replace(/([.,!?;:…—])[.,;:…—]+/g, '$1').replace(/^[\s.,!?;:…—]+/, '').trim();
    return r && !/[.!?…]$/.test(r) ? r.replace(/[,;:—]$/, '') + '.' : r;
  }
}
