/**
 * Chatly persona voices: a free, offline voice changer (no API, no key, no limit).
 * Runs in the browser on the recorded voice note before it is sent (Chatly only; the super admin
 * picks the voice per user in Super admin -> Voice changer).
 *
 *   1. Anti-alias low-pass, then formant shift: everything raised by `formant` (a smaller,
 *      younger vocal tract).
 *   2. TD-PSOLA: pitch moved to `pitch` Hz with a sub-sample, smoothed pitch track (no
 *      "auto-tune" stepping); the speaker's melody is kept, livelier or calmer by `expressive`;
 *      speed set by `speed`.
 *   3. Tone: `brightness` > 0 crisper, < 0 warmer/softer; then volume and a soft limit.
 * The accent is the speaker's own: an Urdu speaker stays desi. Output pitch is the same whoever
 * records, so a persona sounds consistent.
 * Browser: window.AlishbaVoice. Node (tests): module.exports.
 */
(function (root) {
  'use strict';
  const DEFAULTS = { pitch: 270, formant: 1.2, expressive: 1.2, brightness: 0.12, speed: 1.03, volume: 1.0 };
  const LIMITS = { pitch: [150, 340], formant: [1.0, 1.35], expressive: [0.5, 1.8], brightness: [-0.6, 0.8], speed: [0.85, 1.2], volume: [0.5, 1.6] };
  const PRESETS = [
    { id: 'alishba', name: 'Alishba', note: 'Teenage girl, lively',       pitch: 270, formant: 1.21, expressive: 1.25, brightness: 0.12,  speed: 1.03, volume: 1.0 },
    { id: 'zara',    name: 'Zara',    note: 'Young teen, bubbly & fast',  pitch: 305, formant: 1.27, expressive: 1.55, brightness: 0.3,   speed: 1.09, volume: 1.0 },
    { id: 'hira',    name: 'Hira',    note: 'Young woman, calm & warm',   pitch: 220, formant: 1.13, expressive: 0.85, brightness: -0.2,  speed: 0.97, volume: 1.0 },
    { id: 'ayesha',  name: 'Ayesha',  note: 'Soft, mature, slow',         pitch: 192, formant: 1.07, expressive: 0.7,  brightness: -0.45, speed: 0.93, volume: 1.0 }
  ];

  function clean(opts) {
    const o = Object.assign({}, DEFAULTS);
    for (const k of Object.keys(LIMITS)) {
      const v = Number(opts && opts[k]);
      if (Number.isFinite(v)) o[k] = Math.min(LIMITS[k][1], Math.max(LIMITS[k][0], v));
    }
    return o;
  }

  // RBJ biquad low-pass (in place, run twice = 4th order).
  function lowpass(x, sr, fc) {
    const w = 2 * Math.PI * Math.min(fc, sr * 0.49) / sr, q = Math.SQRT1_2;
    const a = Math.sin(w) / (2 * q), cw = Math.cos(w);
    const b0 = (1 - cw) / 2, b1 = 1 - cw, b2 = b0, a0 = 1 + a, a1 = -2 * cw, a2 = 1 - a;
    const y = new Float32Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
    }
    return y;
  }

  function resample(x, factor) {          // cubic (Catmull-Rom) read at speed `factor`
    const n = Math.max(1, Math.floor(x.length / factor));
    const y = new Float32Array(n);
    const at = k => x[Math.min(x.length - 1, Math.max(0, k))] || 0;
    for (let i = 0; i < n; i++) {
      const p = i * factor, k = Math.floor(p), t = p - k;
      const p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
      y[i] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
    }
    return y;
  }

  // Pitch track (Hz, 0 = unvoiced) every `hop` samples: normalised autocorrelation on an 8 kHz
  // copy with parabolic peak interpolation (sub-sample lag: smooth pitch, no stepping), then a
  // median-5 + short moving average, and tiny unvoiced gaps bridged.
  function trackPitch(x, sr, hop) {
    const dsF = Math.max(1, Math.round(sr / 8000)), dsr = sr / dsF;
    const lp = lowpass(lowpass(x, sr, 1500), sr, 1500);
    const d = new Float32Array(Math.floor(x.length / dsF));
    for (let i = 0; i < d.length; i++) d[i] = lp[i * dsF] || 0;
    const minLag = Math.floor(dsr / 500), maxLag = Math.ceil(dsr / 60), win = maxLag * 2;
    let peak = 0; for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
    const silence = Math.max(1e-4, peak * 0.03);
    const frames = Math.ceil(x.length / hop), f0 = new Float32Array(frames);
    const r = new Float32Array(maxLag + 2);
    for (let fi = 0; fi < frames; fi++) {
      const c = Math.floor((fi * hop) / dsF), s0 = c - (win >> 1);
      if (s0 < 0 || s0 + win + maxLag + 1 >= d.length) continue;
      let e0 = 0, amp = 0;
      for (let i = 0; i < win; i++) { e0 += d[s0 + i] * d[s0 + i]; amp = Math.max(amp, Math.abs(d[s0 + i])); }
      if (amp < silence) continue;
      let best = 0, bestLag = 0;
      for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
        let s = 0, e1 = 0;
        for (let i = 0; i < win; i++) { const b = d[s0 + i + lag]; s += d[s0 + i] * b; e1 += b * b; }
        r[lag] = s / Math.sqrt(e0 * e1 + 1e-12);
        if (lag >= minLag && lag <= maxLag && r[lag] > best) { best = r[lag]; bestLag = lag; }
      }
      if (best > 0.6 && bestLag) {
        const a = r[bestLag - 1], b = r[bestLag], cc = r[bestLag + 1], den = a - 2 * b + cc;
        const shift = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - cc) / den)) : 0;
        f0[fi] = dsr / (bestLag + shift);
      }
    }
    // median-5 (kills octave jumps)
    const med = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      if (!f0[i]) continue;
      const w = []; for (let k = -2; k <= 2; k++) { const v = f0[i + k]; if (v) w.push(v); }
      w.sort((p, q) => p - q); med[i] = w[w.length >> 1];
    }
    // bridge unvoiced gaps up to 3 frames inside voiced speech
    for (let i = 1; i < frames - 1; i++) {
      if (med[i]) continue;
      let j = i; while (j < frames && !med[j] && j - i < 4) j++;
      if (j < frames && med[j] && med[i - 1] && j - i <= 3) { for (let k = i; k < j; k++) med[k] = med[i - 1] + (med[j] - med[i - 1]) * (k - i + 1) / (j - i + 1); i = j; }
    }
    // 5-tap moving average over voiced frames (a smooth, natural contour)
    const out = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      if (!med[i]) continue;
      let s = 0, n = 0; for (let k = -2; k <= 2; k++) { const v = med[i + k]; if (v) { s += v; n++; } }
      out[i] = s / n;
    }
    return out;
  }

  function median(arr) { const v = Array.from(arr).filter(x => x > 0).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : 0; }

  /** transform(samples Float32Array mono, sampleRate, options?) -> Float32Array (same rate). */
  function transform(input, sr, options) {
    const o = clean(options);
    const FORMANT = o.formant;
    // 1. Anti-alias, then raise formants (and pitch) by FORMANT.
    const y = resample(lowpass(lowpass(input, sr, (sr * 0.46) / FORMANT), sr, (sr * 0.46) / FORMANT), FORMANT);
    const hop = Math.round(sr * 0.005);
    const f0 = trackPitch(y, sr, hop);
    const med = median(f0) || 0;
    const fAt = t => {                                       // interpolated between frames
      const p = t / hop, i = Math.floor(p), fr = p - i;
      const a = f0[Math.min(f0.length - 1, Math.max(0, i))] || 0, b = f0[Math.min(f0.length - 1, i + 1)] || 0;
      return a && b ? a + (b - a) * fr : (a || b);
    };
    // Slow melody (~55 ms average): `expressive` scales only these rises and falls, never the
    // tiny frame-to-frame wobble (amplifying that is what sounded robotic).
    const slow = new Float32Array(f0.length);
    for (let i = 0; i < f0.length; i++) {
      if (!f0[i]) continue;
      let s = 0, n = 0; for (let k = -5; k <= 5; k++) { const v = f0[i + k]; if (v) { s += v; n++; } }
      slow[i] = s / n;
    }
    const slowAt = t => slow[Math.min(slow.length - 1, Math.max(0, Math.round(t / hop)))] || 0;
    const wantAt = (f, t) => {
      if (!med || !f) return 0;
      const fs = slowAt(t) || f;
      return o.pitch * Math.pow(fs / med, o.expressive) * (f / fs);
    };
    const unvoicedT = Math.round(sr * 0.008);
    const glot = lowpass(y, sr, 900);                       // marks lock to the same (positive) peak

    const marks = [];
    for (let t = unvoicedT; t < y.length - 1;) {
      const f = fAt(t), T = f ? sr / f : 0;
      let m = t;
      if (T) {
        const rr = Math.floor(T / 3); let best = -Infinity;
        for (let k = Math.max(0, t - rr); k <= Math.min(y.length - 1, t + rr); k++) if (glot[k] > best) { best = glot[k]; m = k; }
      }
      marks.push({ at: m, T: T ? Math.round(T) : unvoicedT, f });
      t = m + (T ? Math.max(8, Math.round(T)) : unvoicedT);
    }
    const outLen = Math.max(1, Math.round(input.length / o.speed));
    if (!marks.length) return new Float32Array(outLen);

    // 2. Overlap-add Hann grains at the new pitch; fractional spacing (no rounding drift).
    const out = new Float32Array(outLen), norm = new Float32Array(outLen);
    const timeScale = o.speed / FORMANT;
    let mi = 0;
    for (let to = 0; to < outLen;) {
      const ti = to * timeScale;
      while (mi + 1 < marks.length && Math.abs(marks[mi + 1].at - ti) <= Math.abs(marks[mi].at - ti)) mi++;
      const mk = marks[mi], c = Math.round(to);
      const want = mk.f ? wantAt(mk.f, mk.at) : 0;
      const step = want ? Math.max(sr / 600, sr / want) : mk.T;
      // Grain = two NEW periods long (not two old ones): raising the pitch a lot otherwise
      // stacks 3-4 overlapping grains that clash and sound robotic / "auto-tuned".
      const T = want ? Math.max(8, Math.min(mk.T, Math.round(step))) : mk.T;
      for (let k = -T; k < T; k++) {
        const src = mk.at + k, dst = c + k;
        if (src < 0 || src >= y.length || dst < 0 || dst >= outLen) continue;
        const w = 0.5 - 0.5 * Math.cos(Math.PI * (k + T) / T);
        out[dst] += y[src] * w; norm[dst] += w;
      }
      to += step;
    }
    for (let i = 0; i < outLen; i++) if (norm[i] > 0.05) out[i] /= norm[i];

    // 3. Tone: brightness > 0 = crisper (high shelf), < 0 = warmer (gentle low-pass blend).
    const lowBand = lowpass(out, sr, 3000);
    let peak = 0;
    for (let i = 0; i < outLen; i++) {
      const high = out[i] - lowBand[i];
      const v = o.brightness >= 0 ? out[i] + o.brightness * high : out[i] + o.brightness * high * 0.9;
      out[i] = v * o.volume;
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
