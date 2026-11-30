/**
 * "Alishba" voice: a free, offline male -> young female voice changer (no API, no key, no limit).
 * Runs in the browser on the recorded voice note before it is sent (Chatly admin only).
 *
 *   1. Formant shift: everything is raised by FORMANT (resampling), i.e. a smaller vocal tract.
 *   2. TD-PSOLA: pitch moved to TARGET_F0 (the speaker's own melody is kept, only shifted) and the
 *      length put back to the original, without changing the formants again.
 * The output pitch is the same whoever speaks, so the persona sounds consistent.
 * Works in the browser (window.AlishbaVoice) and in Node (tests).
 */
(function (root) {
  'use strict';
  const FORMANT = 1.17;      // vocal-tract scale (adult male -> young female ~1.15-1.2)
  const TARGET_F0 = 235;     // Hz, a young female speaking pitch
  const MIN_RATIO = 1.0, MAX_RATIO = 2.4;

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

  // Frame pitch track (Hz, 0 = unvoiced) every `hop` samples, by normalised autocorrelation on an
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
    // median-of-3 smoothing removes single-frame octave jumps
    const out = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      const a = f0[i - 1] || 0, b = f0[i], c = f0[i + 1] || 0;
      out[i] = b ? [a || b, b, c || b].sort((p, q) => p - q)[1] : 0;
    }
    return out;
  }

  function median(arr) { const v = Array.from(arr).filter(x => x > 0).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; }

  /**
   * transform(samples Float32Array mono, sampleRate) -> Float32Array (same rate, same length).
   */
  function transform(input, sr) {
    const y = resample(input, FORMANT);                     // 1. formants (and pitch) up by FORMANT
    const hop = Math.round(sr * 0.005);
    const f0 = trackPitch(y, sr, hop);
    const med = median(f0);
    const ratio = med ? Math.min(MAX_RATIO, Math.max(MIN_RATIO, TARGET_F0 / med)) : 1.25;
    const periodAt = t => { const v = f0[Math.min(f0.length - 1, Math.max(0, Math.round(t / hop)))]; return v > 0 ? sr / v : 0; };
    const unvoicedT = Math.round(sr * 0.008);

    // Analysis marks: one per pitch period (snapped to the local peak), fixed spacing when unvoiced.
    const marks = [];
    for (let t = unvoicedT; t < y.length - 1;) {
      const T = periodAt(t);
      let m = t;
      if (T) {
        const r = Math.floor(T / 4); let best = -1;
        for (let k = Math.max(0, t - r); k <= Math.min(y.length - 1, t + r); k++) { const a = Math.abs(y[k]); if (a > best) { best = a; m = k; } }
      }
      marks.push({ at: m, T: T ? Math.round(T) : unvoicedT, voiced: !!T });
      t = m + (T ? Math.max(8, Math.round(T)) : unvoicedT);
    }
    if (!marks.length) return new Float32Array(input.length);

    // 2. Overlap-add Hann grains: output marks every T/ratio (voiced) and the time axis stretched
    //    back by FORMANT so the note keeps its original length.
    const outLen = input.length, out = new Float32Array(outLen), norm = new Float32Array(outLen);
    let mi = 0;
    for (let to = 0; to < outLen;) {
      const ti = to / FORMANT;
      while (mi + 1 < marks.length && Math.abs(marks[mi + 1].at - ti) <= Math.abs(marks[mi].at - ti)) mi++;
      const mk = marks[mi], T = mk.T;
      for (let k = -T; k < T; k++) {
        const src = mk.at + k, dst = to + k;
        if (src < 0 || src >= y.length || dst < 0 || dst >= outLen) continue;
        const w = 0.5 - 0.5 * Math.cos(Math.PI * (k + T) / T);
        out[dst] += y[src] * w; norm[dst] += w;
      }
      to += Math.max(4, Math.round(mk.voiced ? T / ratio : T));
    }
    let peak = 0;
    for (let i = 0; i < outLen; i++) { out[i] = norm[i] > 0.05 ? out[i] / norm[i] : out[i]; peak = Math.max(peak, Math.abs(out[i])); }
    const g = peak > 0.98 ? 0.98 / peak : 1;
    if (g !== 1) for (let i = 0; i < outLen; i++) out[i] *= g;
    return out;
  }

  const api = { transform, trackPitch, median, FORMANT, TARGET_F0 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AlishbaVoice = api;
})(typeof window !== 'undefined' ? window : this);
