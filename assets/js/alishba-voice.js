/**
 * Chatly persona voices: a free, offline voice changer (no API, no key, no limit).
 * Runs in the browser on the recorded voice note before it is sent (Chatly only; the super admin
 * picks the voice per user in Super admin -> Voice changer).
 *
 *   1. Formant shift: everything raised by `formant` (resampling) = a smaller, younger vocal tract.
 *   2. TD-PSOLA: pitch moved to `pitch` Hz; the speaker's melody is kept and can be made livelier
 *      (`expressive`); speed set by `speed`, formants untouched by this step.
 *   3. Brightness (clearer, younger tone) and volume.
 * The accent is the speaker's own: an Urdu speaker stays desi. Output pitch is the same whoever
 * records, so a persona sounds consistent.
 * Browser: window.AlishbaVoice. Node (tests): module.exports.
 */
(function (root) {
  'use strict';
  // Teenage Pakistani girl: high, lively, bright.
  const DEFAULTS = { pitch: 265, formant: 1.2, expressive: 1.25, brightness: 0.25, speed: 1.03, volume: 1.0 };
  const LIMITS = { pitch: [160, 340], formant: [1.0, 1.35], expressive: [0.5, 1.8], brightness: [0, 0.8], speed: [0.85, 1.2], volume: [0.5, 1.6] };
  const PRESETS = [
    { id: 'alishba', name: 'Alishba', note: 'Teenage girl, lively', pitch: 265, formant: 1.2, expressive: 1.25, brightness: 0.25, speed: 1.03, volume: 1.0 },
    { id: 'zara', name: 'Zara', note: 'Teen, extra energetic', pitch: 285, formant: 1.22, expressive: 1.4, brightness: 0.32, speed: 1.07, volume: 1.0 },
    { id: 'hira', name: 'Hira', note: 'Young woman, calm', pitch: 228, formant: 1.16, expressive: 1.0, brightness: 0.15, speed: 1.0, volume: 1.0 },
    { id: 'ayesha', name: 'Ayesha', note: 'Soft, mature', pitch: 205, formant: 1.13, expressive: 0.9, brightness: 0.08, speed: 0.97, volume: 1.0 }
  ];

  function clean(opts) {
    const o = Object.assign({}, DEFAULTS);
    for (const k of Object.keys(LIMITS)) {
      const v = Number(opts && opts[k]);
      if (Number.isFinite(v)) o[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v));
    }
    return o;
  }

  function resample(x, factor) {          // read x at speed `factor` (all frequencies x factor)
    const n = Math.max(1, Math.floor(x.length / factor));
    const y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * factor, k = Math.floor(p), f = p - k;
      const a = x[k] || 0, b = x[k + 1] || 0;
      y[i] = a + (b - a) * f;
    }
    return y;
  }

  // Frame pitch track (Hz, 0 = unvoiced) every `hop` samples: normalised autocorrelation on an
  // 8 kHz copy (fast enough for minutes of audio).
  function trackPitch(x, sr, hop) {
    const dsF = Math.max(1, Math.round(sr / 8000)), dsr = sr / dsF;
    const d = new Float32Array(Math.floor(x.length / dsF));
    for (let i = 0; i < d.length; i++) { let s = 0; for (let j = 0; j < dsF; j++) s += x[i * dsF + j] || 0; d[i] = s / dsF; }
    const minLag = Math.floor(dsr / 500), maxLag = Math.ceil(dsr / 60), win = maxLag * 2;
    let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    const silence = Math.max(1e-4, peak * 0.03);
    const frames = Math.ceil(x.length / hop), f0 = new Float32Array(frames);
    for (let fi = 0; fi < frames; fi++) {
      const c = Math.floor((fi * hop) / dsF), s0 = c - (win >> 1);
      if (s0 < 0 || s0 + win + maxLag >= d.length) continue;
      let e0 = 0, amp = 0;
      for (let i = 0; i < win; i++) { e0 += d[s0 + i] * d[s0 + i]; amp = Math.max(amp, Math.abs(d[s0 + i])); }
      if (amp < silence) continue;
      let best = 0, bestLag = 0;
      for (let lag = minLag; lag <= maxLag; lag++) {
        let r = 0, e1 = 0;
        for (let i = 0; i < win; i++) { const b = d[s0 + i + lag]; r += d[s0 + i] * b; e1 += b * b; }
        const v = r / Math.sqrt(e0 * e1 + 1e-12);
        if (v > best) { best = v; bestLag = lag; }
      }
      if (best > 0.55 && bestLag) f0[fi] = dsr / bestLag;
    }
    const out = new Float32Array(frames);   // median-of-3 removes single-frame octave jumps
    for (let i = 0; i < frames; i++) {
      const a = f0[i - 1] || 0, b = f0[i], c = f0[i + 1] || 0;
      out[i] = b ? [a || b, b, c || b].sort((p, q) => p - q)[1] : 0;
    }
    return out;
  }

  function median(arr) { const v = Array.from(arr).filter(x => x > 0).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; }

  /** transform(samples Float32Array mono, sampleRate, options?) -> Float32Array (same rate). */
  function transform(input, sr, options) {
    const o = clean(options);
    const FORMANT = o.formant;
    const y = resample(input, FORMANT);                      // 1. formants (and pitch) up
    const hop = Math.round(sr * 0.005);
    const f0 = trackPitch(y, sr, hop);
    const med = median(f0) || 0;
    const fAt = t => f0[Math.min(f0.length - 1, Math.max(0, Math.round(t / hop)))] || 0;
    // Pitch ratio at a voiced mark: the speaker's melody around their median, scaled by
    // `expressive`, centred on the persona pitch.
    const ratioAt = f => {
      if (!med || !f) return 1;
      const want = o.pitch * Math.pow(f / med, o.expressive);
      return Math.min(2.8, Math.max(0.8, want / f));
    };
    const unvoicedT = Math.round(sr * 0.008);

    const marks = [];                                       // analysis marks, one per pitch period
    for (let t = unvoicedT; t < y.length - 1;) {
      const f = fAt(t), T = f ? sr / f : 0;
      let m = t;
      if (T) {
        const r = Math.floor(T / 4); let best = -1;
        for (let k = Math.max(0, t - r); k <= Math.min(y.length - 1, t + r); k++) { const a = Math.abs(y[k]); if (a > best) { best = a; m = k; } }
      }
      marks.push({ at: m, T: T ? Math.round(T) : unvoicedT, f });
      t = m + (T ? Math.max(8, Math.round(T)) : unvoicedT);
    }
    const outLen = Math.max(1, Math.round(input.length / o.speed));
    if (!marks.length) return new Float32Array(outLen);

    // 2. Overlap-add Hann grains; the time axis maps back through the formant step and speed.
    const out = new Float32Array(outLen), norm = new Float32Array(outLen);
    const timeScale = o.speed / FORMANT;
    let mi = 0;
    for (let to = 0; to < outLen;) {
      const ti = to * timeScale;
      while (mi + 1 < marks.length && Math.abs(marks[mi + 1].at - ti) <= Math.abs(marks[mi].at - ti)) mi++;
      const mk = marks[mi], T = mk.T;
      for (let k = -T; k < T; k++) {
        const src = mk.at + k, dst = to + k;
        if (src < 0 || src >= y.length || dst < 0 || dst >= outLen) continue;
        const w = 0.5 - 0.5 * Math.cos(Math.PI * (k + T) / T);
        out[dst] += y[src] * w; norm[dst] += w;
      }
      to += Math.max(4, Math.round(mk.f ? T / ratioAt(mk.f) : T));
    }
    // 3. Brightness (gentle high boost: clearer, younger) + volume, with a soft limit.
    let prev = 0, peak = 0;
    for (let i = 0; i < outLen; i++) {
      const v = norm[i] > 0.05 ? out[i] / norm[i] : out[i];
      const b = v + o.brightness * (v - prev);
      prev = v;
      out[i] = b * o.volume;
      peak = Math.max(peak, Math.abs(out[i]));
    }
    const g = peak > 0.97 ? 0.97 / peak : 1;
    if (g !== 1) for (let i = 0; i < outLen; i++) out[i] *= g;
    return out;
  }

  const api = { transform, trackPitch, median, DEFAULTS, LIMITS, PRESETS, clean };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AlishbaVoice = api;
})(typeof window !== 'undefined' ? window : this);
