'use strict';

// Pure local DSP & WAV encoding helpers for audio-trim.
// Works identically in browsers (window.AudioDSP) and Node.js tests (module.exports).
(function initAudioDSP(root) {
  const MAX_PEAK_TARGET = Math.pow(10, -0.3 / 20); // -0.3 dBFS ≈ 0.96605
  const MIN_SELECTION_SEC = 0.1;

  function clamp(val, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  function roundTenth(sec) {
    const n = Number(sec);
    if (!Number.isFinite(n)) return 0;
    return Math.round(n * 10) / 10;
  }

  function formatTime(sec) {
    const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
    const totalTenths = Math.round(safe * 10);
    const mins = Math.floor(totalTenths / 600);
    const remTenths = totalTenths % 600;
    const secs = Math.floor(remTenths / 10);
    const tenths = remTenths % 10;
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0') + '.' + String(tenths);
  }

  function formatBytes(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(b < 10240 ? 1 : 0) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function formatGainDb(gain) {
    if (!Number.isFinite(gain) || gain <= 0) return '0.0 dB';
    const db = 20 * Math.log10(gain);
    const rounded = Math.round(db * 10) / 10;
    return (rounded >= 0 ? '+' : '') + rounded.toFixed(1) + ' dB';
  }

  function parseTimeInput(raw, maxSec) {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (/^\d+(?:\.\d+)?$/.test(text)) {
      return clamp(roundTenth(parseFloat(text)), 0, Math.max(0, maxSec));
    }
    const mmss = /^(\d{1,3}):([0-5]?\d(?:\.\d+)?)$/.exec(text);
    if (mmss) {
      const total = Number(mmss[1]) * 60 + Number(mmss[2]);
      return clamp(roundTenth(total), 0, Math.max(0, maxSec));
    }
    return null;
  }

  function safeFileName(originalName) {
    const raw = String(originalName ?? 'audio').trim();
    const base = raw.replace(/\.[A-Za-z0-9]{1,8}$/, '')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
      .replace(/\s+/g, '-')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 64);
    return (base || 'audio') + '-trim.wav';
  }

  function getSelectionBounds(duration, startSec, endSec) {
    const durTenths = Math.max(0, Math.round((Number.isFinite(duration) ? duration : 0) * 10));
    if (durTenths <= 0) return { start: 0, end: 0, length: 0 };
    const minTenths = Math.min(Math.round(MIN_SELECTION_SEC * 10), durTenths);
    let sTenths = clamp(Math.round((Number.isFinite(startSec) ? startSec : 0) * 10), 0, Math.max(0, durTenths - minTenths));
    let eTenths = clamp(Math.round((Number.isFinite(endSec) ? endSec : 0) * 10), Math.min(durTenths, sTenths + minTenths), durTenths);
    if (eTenths - sTenths < minTenths) {
      if (sTenths + minTenths <= durTenths) eTenths = sTenths + minTenths;
      else sTenths = Math.max(0, eTenths - minTenths);
    }
    return {
      start: sTenths / 10,
      end: eTenths / 10,
      length: (eTenths - sTenths) / 10
    };
  }

  function clampFades(selLength, fadeInSec, fadeOutSec) {
    const len = Math.max(0, Number.isFinite(selLength) ? selLength : 0);
    const maxHalf = Math.floor((len / 2) * 10) / 10;
    const fi = clamp(roundTenth(fadeInSec), 0, maxHalf);
    const fo = clamp(roundTenth(fadeOutSec), 0, maxHalf);
    return { fadeIn: fi, fadeOut: fo, maxFade: maxHalf };
  }

  function computeRangePeak(channels, sampleRate, startSec, endSec) {
    if (!Array.isArray(channels) || !channels.length || !sampleRate) {
      return { peak: 0, gain: 1, gainDb: '0.0 dB', canNormalize: false };
    }
    const totalLen = channels[0].length;
    const startIdx = clamp(Math.floor(Math.max(0, startSec) * sampleRate), 0, totalLen);
    const endIdx = clamp(Math.ceil(Math.max(startSec, endSec) * sampleRate), startIdx, totalLen);
    let peak = 0;
    for (let ch = 0; ch < channels.length; ch++) {
      const data = channels[ch];
      for (let i = startIdx; i < endIdx; i++) {
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
      }
    }
    if (peak < 1e-5) {
      return { peak: 0, gain: 1, gainDb: '0.0 dB', canNormalize: false };
    }
    const gain = MAX_PEAK_TARGET / peak;
    return { peak, gain, gainDb: formatGainDb(gain), canNormalize: true };
  }

  function buildWaveformBins(channels, binCount) {
    const count = Math.max(1, Math.floor(binCount || 0));
    const mins = new Float32Array(count);
    const maxs = new Float32Array(count);
    if (!Array.isArray(channels) || !channels.length || !channels[0].length) {
      return { mins, maxs, peak: 0 };
    }
    const totalLen = channels[0].length;
    const chCount = channels.length;
    let globalPeak = 0;
    for (let b = 0; b < count; b++) {
      const from = Math.floor((b * totalLen) / count);
      const to = Math.max(from + 1, Math.floor(((b + 1) * totalLen) / count));
      let minVal = 1;
      let maxVal = -1;
      const step = Math.max(1, Math.floor((to - from) / 64));
      for (let i = from; i < to; i += step) {
        let sum = 0;
        for (let ch = 0; ch < chCount; ch++) sum += channels[ch][i];
        const v = sum / chCount;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
      if (minVal > maxVal) { minVal = 0; maxVal = 0; }
      mins[b] = minVal;
      maxs[b] = maxVal;
      const localPeak = Math.max(Math.abs(minVal), Math.abs(maxVal));
      if (localPeak > globalPeak) globalPeak = localPeak;
    }
    return { mins, maxs, peak: globalPeak };
  }

  function fadeMultiplier(sampleIdx, totalSamples, fadeInSamples, fadeOutSamples) {
    let gain = 1;
    if (fadeInSamples > 0 && sampleIdx < fadeInSamples) {
      const t = sampleIdx / fadeInSamples;
      gain *= Math.sin(t * Math.PI * 0.5);
    }
    const distFromEnd = totalSamples - 1 - sampleIdx;
    if (fadeOutSamples > 0 && distFromEnd < fadeOutSamples) {
      const t = Math.max(0, distFromEnd) / fadeOutSamples;
      gain *= Math.sin(t * Math.PI * 0.5);
    }
    return gain;
  }

  function applyProcessing(channels, sampleRate, opts) {
    const startSec = Math.max(0, opts?.startSec ?? 0);
    const endSec = Math.max(startSec, opts?.endSec ?? 0);
    const normalize = Boolean(opts?.normalize);
    const fadeInSec = Math.max(0, opts?.fadeInSec ?? 0);
    const fadeOutSec = Math.max(0, opts?.fadeOutSec ?? 0);

    const srcLen = channels[0]?.length || 0;
    const startIdx = clamp(Math.floor(startSec * sampleRate), 0, srcLen);
    const endIdx = clamp(Math.round(endSec * sampleRate), Math.min(srcLen, startIdx + 1), srcLen);
    const outLen = Math.max(1, endIdx - startIdx);

    const stats = computeRangePeak(channels, sampleRate, startSec, endSec);
    const normGain = normalize && stats.canNormalize ? stats.gain : 1;
    const fadeInSamples = Math.min(Math.floor(outLen / 2), Math.round(fadeInSec * sampleRate));
    const fadeOutSamples = Math.min(Math.floor(outLen / 2), Math.round(fadeOutSec * sampleRate));

    const outChannels = channels.map(sourceCh => {
      const dst = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const idx = startIdx + i;
        const raw = idx < srcLen ? sourceCh[idx] : 0;
        const env = fadeMultiplier(i, outLen, fadeInSamples, fadeOutSamples);
        const s = raw * normGain * env;
        dst[i] = s > 1 ? 1 : (s < -1 ? -1 : s);
      }
      return dst;
    });

    return {
      channels: outChannels,
      sampleRate,
      duration: outLen / sampleRate,
      normGain,
      gainDb: formatGainDb(normGain),
      sourcePeak: stats.peak
    };
  }

  function encodeWav(channels, sampleRate) {
    if (!Array.isArray(channels) || !channels.length) throw Error('No audio channels');
    const numChannels = channels.length;
    const numFrames = channels[0].length;
    const bytesPerSample = 2; // 16-bit PCM
    const blockAlign = numChannels * bytesPerSample;
    const byteRate = sampleRate * blockAlign;
    const dataSize = numFrames * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeAscii = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeAscii(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(8, 'WAVE');
    writeAscii(12, 'fmt ');
    view.setUint32(16, 16, true); // PCM chunk size
    view.setUint16(20, 1, true); // PCM format
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, byteRate, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true); // bits per sample
    writeAscii(36, 'data');
    view.setUint32(40, dataSize, true);

    let offset = 44;
    for (let i = 0; i < numFrames; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const s = clamp(channels[ch][i], -1, 1);
        const pcm = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
        view.setInt16(offset, pcm, true);
        offset += 2;
      }
    }
    return buffer;
  }

  // Synthesizes a clean 8.0s stereo warm chime phrase purely in JS so the app
  // always boots with a realistic, pleasing waveform even offline or headless.
  function synthesizeDemoPcm(sampleRate = 44100) {
    const durationSec = 8.0;
    const total = Math.floor(sampleRate * durationSec);
    const left = new Float32Array(total);
    const right = new Float32Array(total);

    // Gentle acoustic-like pentatonic chime notes (Fmaj9 / Cmaj9 mood)
    const notes = [
      { t: 0.25, f: 349.23, d: 2.2, a: 0.24, pan: -0.25 }, // F4
      { t: 0.72, f: 440.00, d: 1.9, a: 0.20, pan: 0.18 },  // A4
      { t: 1.25, f: 523.25, d: 2.3, a: 0.23, pan: -0.1 },  // C5
      { t: 1.85, f: 659.25, d: 2.4, a: 0.19, pan: 0.30 },  // E5
      { t: 2.55, f: 587.33, d: 2.1, a: 0.21, pan: -0.20 }, // D5
      { t: 3.15, f: 523.25, d: 1.8, a: 0.18, pan: 0.12 },  // C5
      { t: 3.80, f: 392.00, d: 2.5, a: 0.24, pan: -0.28 }, // G4
      { t: 4.35, f: 493.88, d: 2.0, a: 0.20, pan: 0.22 },  // B4
      { t: 4.95, f: 659.25, d: 2.6, a: 0.22, pan: -0.05 }, // E5
      { t: 5.55, f: 783.99, d: 2.2, a: 0.18, pan: 0.30 },  // G5
      { t: 6.15, f: 523.25, d: 1.85, a: 0.23, pan: 0.0 }   // C5
    ];

    for (const note of notes) {
      const start = Math.floor(note.t * sampleRate);
      const len = Math.floor(note.d * sampleRate);
      const end = Math.min(total, start + len);
      const panL = Math.cos(((note.pan + 1) * Math.PI) / 4);
      const panR = Math.sin(((note.pan + 1) * Math.PI) / 4);
      const twoPiF = 2 * Math.PI * note.f;
      for (let i = start; i < end; i++) {
        const dt = (i - start) / sampleRate;
        const attack = Math.min(1, dt / 0.012);
        const decay = Math.exp(-dt * 2.15);
        const env = attack * decay * note.a;
        const sample = (
          Math.sin(twoPiF * dt) +
          0.32 * Math.sin(twoPiF * 2 * dt) * Math.exp(-dt * 3.4) +
          0.11 * Math.sin(twoPiF * 3 * dt) * Math.exp(-dt * 6.0)
        ) * env;
        left[i] += sample * panL;
        right[i] += sample * panR;
      }
    }

    // Add a subtle quiet breath lead-in and cap peak around ~0.58 so Normalize visibly boosts.
    let peak = 0;
    for (let i = 0; i < total; i++) {
      const p = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      if (p > peak) peak = p;
    }
    const targetPeak = 0.58;
    const scale = peak > 0 ? targetPeak / peak : 1;
    for (let i = 0; i < total; i++) {
      left[i] *= scale;
      right[i] *= scale;
    }

    return {
      channels: [left, right],
      sampleRate,
      duration: durationSec
    };
  }

  const api = {
    MAX_PEAK_TARGET,
    MIN_SELECTION_SEC,
    clamp,
    roundTenth,
    formatTime,
    formatBytes,
    formatGainDb,
    parseTimeInput,
    safeFileName,
    getSelectionBounds,
    clampFades,
    computeRangePeak,
    buildWaveformBins,
    fadeMultiplier,
    applyProcessing,
    encodeWav,
    synthesizeDemoPcm
  };

  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AudioDSP = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
