'use strict';

const el = id => document.getElementById(id);
const DSP = window.AudioDSP;
const LANG_KEY = 'audio-trim.language';
const PREF_KEY = 'audio-trim.prefs';
const PUBLIC_URL = 'https://peterkuo.github.io/audio-trim/';

const language = el('language');
const dialog = document.querySelector('dialog');
const toast = el('toast');
const canvas = el('waveform');
const waveWrap = el('waveWrap');
const selBox = el('selBox');
const playhead = el('playhead');
const startHandle = el('startHandle');
const endHandle = el('endHandle');
const startInput = el('startInput');
const endInput = el('endInput');
const fadeInSlider = el('fadeIn');
const fadeOutSlider = el('fadeOut');
const normalizeToggle = el('normalizeToggle');
const fileInput = el('fileInput');
const dropOverlay = el('dropOverlay');
const playBtn = el('playBtn');
const loopBtn = el('loopBtn');

let toastTimer = 0;
function showToast(message, durationMs = 1800) {
  if (!toast) return;
  clearTimeout(toastTimer);
  toast.textContent = String(message ?? '');
  if (typeof toast.showPopover === 'function') {
    try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    try { toast.showPopover(); } catch {}
  }
  toast.classList.add('show');
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  }, durationMs);
}

let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}

function tr(key, vars) {
  const code = currentLang();
  const dict = messages[code] || messages.en;
  let text = dict[key] ?? messages.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      text = text.replaceAll('{' + k + '}', String(v));
    }
  }
  return text;
}

el('version').textContent = RELEASE + ' · Beta';
language.add(new Option('', 'auto'));
for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

// Preferences (non-audio flags only; safe fallback if storage is blocked or corrupted)
function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREF_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({
      loop: state.loop,
      normalize: state.normalize
    }));
  } catch {}
}

const initialPrefs = loadPrefs();
const state = {
  channels: [],
  sampleRate: 44100,
  duration: 0,
  sourceName: 'audio-trim-demo',
  isDemo: true,
  startSec: 0,
  endSec: 0,
  fadeInSec: 0,
  fadeOutSec: 0,
  normalize: Boolean(initialPrefs.normalize),
  loop: Boolean(initialPrefs.loop),
  waveBins: null,
  peakStats: { peak: 0, gain: 1, gainDb: '0.0 dB', canNormalize: false },
  playing: false,
  playStartCtxTime: 0,
  playStartOffset: 0,
  rafId: 0,
  resizeObserver: null
};

let audioCtx = null;
let activeSource = null;

function hasUserAudio() {
  return !state.isDemo && state.duration > 0;
}
window.hasUserAudio = hasUserAudio;

function ensureAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctx();
  }
  return audioCtx;
}

function stopPlayback(resetPlayhead = true) {
  if (state.rafId) {
    cancelAnimationFrame(state.rafId);
    state.rafId = 0;
  }
  if (activeSource) {
    try { activeSource.onended = null; activeSource.stop(); } catch {}
    try { activeSource.disconnect(); } catch {}
    activeSource = null;
  }
  state.playing = false;
  playBtn.classList.remove('playing');
  el('playIcon').hidden = false;
  el('stopIcon').hidden = true;
  el('playText').textContent = tr('play');
  el('playText').dataset.text = 'play';
  if (resetPlayhead) {
    playhead.hidden = true;
  }
}

function updatePlayhead() {
  if (!state.playing || !audioCtx || state.duration <= 0) return;
  const elapsed = Math.max(0, audioCtx.currentTime - state.playStartCtxTime);
  const selLen = Math.max(0.05, state.endSec - state.startSec);
  const posInSel = state.loop ? (elapsed % selLen) : Math.min(selLen, elapsed);
  const currentSec = state.startSec + posInSel;
  const pct = DSP.clamp((currentSec / state.duration) * 100, 0, 100);
  playhead.style.left = pct + '%';
  playhead.hidden = false;
  state.rafId = requestAnimationFrame(updatePlayhead);
}

function startPlayback() {
  if (!state.channels.length || state.duration <= 0) {
    showToast(tr('noAudio'));
    return;
  }
  const ctx = ensureAudioContext();
  if (!ctx) {
    showToast(tr('audioUnavailable'));
    return;
  }
  stopPlayback(false);

  const resumeAndPlay = () => {
    const processed = DSP.applyProcessing(state.channels, state.sampleRate, {
      startSec: state.startSec,
      endSec: state.endSec,
      normalize: state.normalize,
      fadeInSec: state.fadeInSec,
      fadeOutSec: state.fadeOutSec
    });
    const outLen = processed.channels[0].length;
    const buffer = ctx.createBuffer(processed.channels.length, outLen, state.sampleRate);
    processed.channels.forEach((ch, idx) => buffer.copyToChannel(ch, idx));

    const sourceNode = ctx.createBufferSource();
    sourceNode.buffer = buffer;
    sourceNode.loop = state.loop;
    sourceNode.connect(ctx.destination);
    activeSource = sourceNode;
    state.playing = true;
    state.playStartCtxTime = ctx.currentTime;
    state.playStartOffset = state.startSec;

    playBtn.classList.add('playing');
    el('playIcon').hidden = true;
    el('stopIcon').hidden = false;
    el('playText').textContent = tr('stop');
    el('playText').dataset.text = 'stop';

    sourceNode.onended = () => {
      if (activeSource === sourceNode) {
        stopPlayback(true);
      }
    };

    try {
      sourceNode.start(0);
      updatePlayhead();
    } catch {
      stopPlayback(true);
      showToast(tr('audioUnavailable'));
    }
  };

  if (ctx.state === 'suspended') {
    ctx.resume().then(resumeAndPlay, () => showToast(tr('audioUnavailable')));
  } else {
    resumeAndPlay();
  }
}

function computeBinsForWidth() {
  const rect = waveWrap.getBoundingClientRect();
  const count = Math.max(120, Math.min(720, Math.floor(rect.width / 2.5) || 280));
  state.waveBins = DSP.buildWaveformBins(state.channels, count);
}

function drawWaveform() {
  const rect = waveWrap.getBoundingClientRect();
  const width = Math.max(1, Math.floor(rect.width));
  const height = Math.max(1, Math.floor(rect.height));
  const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));

  if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const midY = height / 2;
  const maxAmp = height * 0.44;
  const dur = state.duration || 1;
  const startFrac = DSP.clamp(state.startSec / dur, 0, 1);
  const endFrac = DSP.clamp(state.endSec / dur, startFrac, 1);
  const xStart = startFrac * width;
  const xEnd = endFrac * width;

  // Selected region background tint
  ctx.fillStyle = '#34574712';
  ctx.fillRect(xStart, 0, Math.max(0, xEnd - xStart), height);

  // Subtle center zero line & normalize ceiling guide
  ctx.strokeStyle = '#dcdbd2';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, midY + 0.5);
  ctx.lineTo(width, midY + 0.5);
  ctx.stroke();

  if (state.normalize && state.peakStats.canNormalize) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#34574740';
    const guideY = DSP.MAX_PEAK_TARGET * maxAmp;
    ctx.beginPath();
    ctx.moveTo(xStart, midY - guideY);
    ctx.lineTo(xEnd, midY - guideY);
    ctx.moveTo(xStart, midY + guideY);
    ctx.lineTo(xEnd, midY + guideY);
    ctx.stroke();
    ctx.restore();
  }

  // Draw bars
  if (!state.waveBins) computeBinsForWidth();
  const { mins, maxs } = state.waveBins;
  const count = mins.length;
  const selLen = Math.max(0.001, state.endSec - state.startSec);
  const normGain = state.normalize && state.peakStats.canNormalize ? state.peakStats.gain : 1;

  for (let i = 0; i < count; i++) {
    const frac = (i + 0.5) / count;
    const x = frac * width;
    const timeAt = frac * dur;
    const inside = frac >= startFrac && frac <= endFrac;

    let env = 1;
    if (inside) {
      const fromStart = timeAt - state.startSec;
      const fromEnd = state.endSec - timeAt;
      if (state.fadeInSec > 0 && fromStart < state.fadeInSec) {
        env *= Math.sin(DSP.clamp(fromStart / state.fadeInSec, 0, 1) * Math.PI * 0.5);
      }
      if (state.fadeOutSec > 0 && fromEnd < state.fadeOutSec) {
        env *= Math.sin(DSP.clamp(fromEnd / state.fadeOutSec, 0, 1) * Math.PI * 0.5);
      }
    }

    const scale = inside ? normGain * env : 1;
    const yTop = midY - DSP.clamp(maxs[i] * scale, -1, 1) * maxAmp;
    const yBot = midY - DSP.clamp(mins[i] * scale, -1, 1) * maxAmp;
    const barH = Math.max(2, yBot - yTop);
    const barW = Math.max(1.2, (width / count) * 0.62);

    ctx.fillStyle = inside ? '#345747' : '#c7c6bc';
    ctx.fillRect(x - barW / 2, Math.min(yTop, midY - 1), barW, barH);
  }

  // Subtle fade envelope curve overlays inside the selection
  if (state.fadeInSec > 0 && xEnd > xStart) {
    const fx = Math.min(xEnd, xStart + (state.fadeInSec / dur) * width);
    ctx.strokeStyle = '#b84a32cc';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let s = 0; s <= 16; s++) {
      const t = s / 16;
      const px = xStart + (fx - xStart) * t;
      const py = height - Math.sin(t * Math.PI * 0.5) * (height * 0.92);
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  if (state.fadeOutSec > 0 && xEnd > xStart) {
    const fx = Math.max(xStart, xEnd - (state.fadeOutSec / dur) * width);
    ctx.strokeStyle = '#b84a32cc';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let s = 0; s <= 16; s++) {
      const t = s / 16;
      const px = xEnd - (xEnd - fx) * t;
      const py = height - Math.sin(t * Math.PI * 0.5) * (height * 0.92);
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  void selLen;
}

function updateSourceLabels() {
  const chCount = state.channels.length || 1;
  const chLabel = chCount === 1
    ? tr('metaChannelsMono')
    : chCount === 2
      ? tr('metaChannelsStereo')
      : tr('metaChannelsN', { n: chCount });
  const khz = (state.sampleRate / 1000).toFixed(state.sampleRate % 1000 === 0 ? 0 : 1);
  el('sourceName').textContent = state.isDemo ? tr('demoBadge') : state.sourceName;
  el('sourceMeta').textContent = `${khz} kHz · ${chLabel} · ${DSP.formatTime(state.duration)}`;
}

function syncUI() {
  const bounds = DSP.getSelectionBounds(state.duration, state.startSec, state.endSec);
  state.startSec = bounds.start;
  state.endSec = bounds.end;

  const fades = DSP.clampFades(bounds.length, state.fadeInSec, state.fadeOutSec);
  state.fadeInSec = fades.fadeIn;
  state.fadeOutSec = fades.fadeOut;

  fadeInSlider.max = String(fades.maxFade);
  fadeOutSlider.max = String(fades.maxFade);
  fadeInSlider.value = String(state.fadeInSec);
  fadeOutSlider.value = String(state.fadeOutSec);
  el('fadeInVal').textContent = state.fadeInSec.toFixed(1) + ' ' + tr('secondsShort');
  el('fadeOutVal').textContent = state.fadeOutSec.toFixed(1) + ' ' + tr('secondsShort');

  const dur = state.duration || 1;
  const startPct = (state.startSec / dur) * 100;
  const endPct = (state.endSec / dur) * 100;

  startHandle.style.left = startPct + '%';
  endHandle.style.left = endPct + '%';
  selBox.style.left = startPct + '%';
  selBox.style.width = Math.max(0, endPct - startPct) + '%';

  startHandle.setAttribute('aria-valuemin', '0');
  startHandle.setAttribute('aria-valuemax', String(Math.max(0, DSP.roundTenth(state.duration - DSP.MIN_SELECTION_SEC))));
  startHandle.setAttribute('aria-valuenow', String(state.startSec));
  startHandle.setAttribute('aria-valuetext', DSP.formatTime(state.startSec));

  endHandle.setAttribute('aria-valuemin', String(Math.min(state.duration, DSP.roundTenth(state.startSec + DSP.MIN_SELECTION_SEC))));
  endHandle.setAttribute('aria-valuemax', String(DSP.roundTenth(state.duration)));
  endHandle.setAttribute('aria-valuenow', String(state.endSec));
  endHandle.setAttribute('aria-valuetext', DSP.formatTime(state.endSec));

  if (document.activeElement !== startInput) startInput.value = DSP.formatTime(state.startSec);
  if (document.activeElement !== endInput) endInput.value = DSP.formatTime(state.endSec);
  el('selLength').textContent = DSP.formatTime(bounds.length);

  for (let i = 0; i < 5; i++) {
    el('ruler' + i).textContent = DSP.formatTime((state.duration * i) / 4);
  }

  state.peakStats = DSP.computeRangePeak(state.channels, state.sampleRate, state.startSec, state.endSec);
  normalizeToggle.checked = state.normalize;
  loopBtn.setAttribute('aria-pressed', String(state.loop));

  const peakDb = state.peakStats.peak > 1e-5
    ? (20 * Math.log10(state.peakStats.peak)).toFixed(1)
    : '−∞';
  el('peakNote').textContent = 'Peak ' + peakDb.replace('-', '−') + ' dBFS';

  if (state.normalize) {
    el('normGainLabel').textContent = state.peakStats.canNormalize
      ? state.peakStats.gainDb
      : tr('normalizeSilent');
  } else {
    el('normGainLabel').textContent = tr('normalizeReady');
  }

  updateSourceLabels();
  drawWaveform();
}

function loadPcmData(channels, sampleRate, meta) {
  stopPlayback(true);
  state.channels = channels;
  state.sampleRate = sampleRate;
  state.duration = channels[0].length / sampleRate;
  state.sourceName = meta.name;
  state.isDemo = Boolean(meta.isDemo);
  state.startSec = meta.defaultStart ?? 0;
  state.endSec = meta.defaultEnd ?? DSP.roundTenth(state.duration);
  state.fadeInSec = meta.defaultFadeIn ?? 0;
  state.fadeOutSec = meta.defaultFadeOut ?? 0;
  state.waveBins = null;
  syncUI();
}

function loadDemoAudio(notify = false) {
  const demo = DSP.synthesizeDemoPcm(44100);
  loadPcmData(demo.channels, demo.sampleRate, {
    name: 'audio-trim-demo',
    isDemo: true,
    defaultStart: 0.2,
    defaultEnd: 6.8,
    defaultFadeIn: 0.2,
    defaultFadeOut: 0.6
  });
  if (notify) showToast(tr('demoLoaded'));
}

async function loadAudioFile(file) {
  if (!file) return;
  const ctx = ensureAudioContext();
  if (!ctx) {
    showToast(tr('decodeFailed'));
    return;
  }
  showToast(tr('loading'), 2500);
  try {
    const arrBuf = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrBuf.slice(0));
    const channels = [];
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      channels.push(new Float32Array(decoded.getChannelData(c)));
    }
    if (!channels.length || !channels[0].length) throw Error('Empty audio');
    loadPcmData(channels, decoded.sampleRate, {
      name: file.name || 'audio',
      isDemo: false,
      defaultStart: 0,
      defaultEnd: DSP.roundTenth(decoded.duration),
      defaultFadeIn: 0,
      defaultFadeOut: 0
    });
    showToast(tr('fileLoaded', { name: file.name || 'audio', dur: DSP.formatTime(decoded.duration) }));
  } catch {
    showToast(tr('decodeFailed'), 2800);
  }
}

function exportWavFile() {
  if (!state.channels.length || state.duration <= 0) {
    showToast(tr('noAudio'));
    return;
  }
  try {
    const processed = DSP.applyProcessing(state.channels, state.sampleRate, {
      startSec: state.startSec,
      endSec: state.endSec,
      normalize: state.normalize,
      fadeInSec: state.fadeInSec,
      fadeOutSec: state.fadeOutSec
    });
    const wavBuf = DSP.encodeWav(processed.channels, processed.sampleRate);
    const blob = new Blob([wavBuf], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.download = state.isDemo ? 'audio-trim-demo.wav' : DSP.safeFileName(state.sourceName);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast(tr('exported', { dur: DSP.formatTime(processed.duration), size: DSP.formatBytes(wavBuf.byteLength) }), 2400);
  } catch {
    showToast(tr('exportFailed'));
  }
}

function applyTimeRange(nextStart, nextEnd) {
  if (state.playing) stopPlayback(true);
  state.startSec = nextStart;
  state.endSec = nextEnd;
  syncUI();
}

// Drag interaction for handles & panning selection box
function pointerSec(clientX) {
  const rect = waveWrap.getBoundingClientRect();
  const frac = DSP.clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  return DSP.roundTenth(frac * state.duration);
}

let dragState = null;
function attachHandleDrag(handleEl, mode) {
  handleEl.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    e.stopPropagation();
    handleEl.focus();
    handleEl.setPointerCapture(e.pointerId);
    dragState = {
      mode,
      pointerId: e.pointerId,
      originX: e.clientX,
      origStart: state.startSec,
      origEnd: state.endSec
    };
  });
  handleEl.addEventListener('pointermove', e => {
    if (!dragState || dragState.pointerId !== e.pointerId) return;
    const sec = pointerSec(e.clientX);
    if (dragState.mode === 'start') {
      const maxS = Math.max(0, state.endSec - DSP.MIN_SELECTION_SEC);
      applyTimeRange(Math.min(sec, maxS), state.endSec);
    } else if (dragState.mode === 'end') {
      const minE = Math.min(state.duration, state.startSec + DSP.MIN_SELECTION_SEC);
      applyTimeRange(state.startSec, Math.max(sec, minE));
    }
  });
  const endDrag = e => {
    if (dragState && dragState.pointerId === e.pointerId) {
      dragState = null;
    }
  };
  handleEl.addEventListener('pointerup', endDrag);
  handleEl.addEventListener('pointercancel', endDrag);
}

attachHandleDrag(startHandle, 'start');
attachHandleDrag(endHandle, 'end');

selBox.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.pointerType === 'mouse') return;
  e.preventDefault();
  selBox.setPointerCapture(e.pointerId);
  dragState = {
    mode: 'pan',
    pointerId: e.pointerId,
    originX: e.clientX,
    origStart: state.startSec,
    origEnd: state.endSec
  };
});
selBox.addEventListener('pointermove', e => {
  if (!dragState || dragState.mode !== 'pan' || dragState.pointerId !== e.pointerId) return;
  const rect = waveWrap.getBoundingClientRect();
  const deltaSec = DSP.roundTenth(((e.clientX - dragState.originX) / Math.max(1, rect.width)) * state.duration);
  const len = dragState.origEnd - dragState.origStart;
  const nextStart = DSP.clamp(dragState.origStart + deltaSec, 0, Math.max(0, state.duration - len));
  applyTimeRange(nextStart, nextStart + len);
});
selBox.addEventListener('pointerup', e => {
  if (dragState && dragState.pointerId === e.pointerId) dragState = null;
});
selBox.addEventListener('pointercancel', e => {
  if (dragState && dragState.pointerId === e.pointerId) dragState = null;
});

// Clicking outside selection snaps the nearest handle cleanly
canvas.addEventListener('pointerdown', e => {
  if (state.duration <= 0) return;
  const sec = pointerSec(e.clientX);
  if (Math.abs(sec - state.startSec) <= Math.abs(sec - state.endSec)) {
    applyTimeRange(Math.min(sec, Math.max(0, state.endSec - DSP.MIN_SELECTION_SEC)), state.endSec);
  } else {
    applyTimeRange(state.startSec, Math.max(sec, Math.min(state.duration, state.startSec + DSP.MIN_SELECTION_SEC)));
  }
});

// Keyboard accessibility for handles
function bindHandleKeys(handleEl, isStart) {
  handleEl.addEventListener('keydown', e => {
    const step = e.shiftKey ? 1.0 : 0.1;
    let delta = 0;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') delta = -step;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') delta = step;
    else if (e.key === 'Home') {
      e.preventDefault();
      if (isStart) applyTimeRange(0, state.endSec);
      else applyTimeRange(state.startSec, Math.min(state.duration, state.startSec + DSP.MIN_SELECTION_SEC));
      return;
    } else if (e.key === 'End') {
      e.preventDefault();
      if (isStart) applyTimeRange(Math.max(0, state.endSec - DSP.MIN_SELECTION_SEC), state.endSec);
      else applyTimeRange(state.startSec, state.duration);
      return;
    } else return;
    e.preventDefault();
    if (isStart) {
      applyTimeRange(DSP.clamp(state.startSec + delta, 0, Math.max(0, state.endSec - DSP.MIN_SELECTION_SEC)), state.endSec);
    } else {
      applyTimeRange(state.startSec, DSP.clamp(state.endSec + delta, Math.min(state.duration, state.startSec + DSP.MIN_SELECTION_SEC), state.duration));
    }
  });
}
bindHandleKeys(startHandle, true);
bindHandleKeys(endHandle, false);

// Stepper buttons & manual inputs
el('startDec').onclick = () => applyTimeRange(state.startSec - 0.1, state.endSec);
el('startInc').onclick = () => applyTimeRange(Math.min(state.startSec + 0.1, Math.max(0, state.endSec - DSP.MIN_SELECTION_SEC)), state.endSec);
el('endDec').onclick = () => applyTimeRange(state.startSec, Math.max(state.endSec - 0.1, Math.min(state.duration, state.startSec + DSP.MIN_SELECTION_SEC)));
el('endInc').onclick = () => applyTimeRange(state.startSec, state.endSec + 0.1);

function commitTimeInput(inputEl, isStart) {
  const parsed = DSP.parseTimeInput(inputEl.value, state.duration);
  if (parsed === null) {
    inputEl.value = DSP.formatTime(isStart ? state.startSec : state.endSec);
    return;
  }
  if (isStart) applyTimeRange(Math.min(parsed, Math.max(0, state.endSec - DSP.MIN_SELECTION_SEC)), state.endSec);
  else applyTimeRange(state.startSec, Math.max(parsed, Math.min(state.duration, state.startSec + DSP.MIN_SELECTION_SEC)));
}
startInput.addEventListener('change', () => commitTimeInput(startInput, true));
endInput.addEventListener('change', () => commitTimeInput(endInput, false));
startInput.addEventListener('blur', () => commitTimeInput(startInput, true));
endInput.addEventListener('blur', () => commitTimeInput(endInput, false));

// Effects & Transport
fadeInSlider.addEventListener('input', () => {
  state.fadeInSec = Number(fadeInSlider.value) || 0;
  if (state.playing) stopPlayback(true);
  syncUI();
});
fadeOutSlider.addEventListener('input', () => {
  state.fadeOutSec = Number(fadeOutSlider.value) || 0;
  if (state.playing) stopPlayback(true);
  syncUI();
});
normalizeToggle.addEventListener('change', () => {
  state.normalize = normalizeToggle.checked;
  savePrefs();
  if (state.playing) stopPlayback(true);
  syncUI();
});
playBtn.onclick = () => {
  if (state.playing) stopPlayback(true);
  else startPlayback();
};
loopBtn.onclick = () => {
  state.loop = !state.loop;
  savePrefs();
  if (activeSource) activeSource.loop = state.loop;
  syncUI();
};
el('resetBtn').onclick = () => applyTimeRange(0, DSP.roundTenth(state.duration));
el('openBtn').onclick = () => fileInput.click();
fileInput.addEventListener('change', () => {
  const file = fileInput.files && fileInput.files[0];
  if (file) loadAudioFile(file);
  fileInput.value = '';
});
el('demoBtn').onclick = () => loadDemoAudio(true);
el('exportBtn').onclick = exportWavFile;

// Global Drag & Drop
let dragDepth = 0;
const isFileDrag = e => Array.from(e.dataTransfer?.types || []).includes('Files');
document.addEventListener('dragenter', e => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth++;
  dropOverlay.hidden = false;
});
document.addEventListener('dragover', e => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
});
document.addEventListener('dragleave', e => {
  if (!isFileDrag(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.hidden = true;
});
document.addEventListener('drop', e => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.hidden = true;
  const file = e.dataTransfer?.files && e.dataTransfer.files[0];
  if (file) loadAudioFile(file);
});

// Spacebar play/stop when focus isn't inside text inputs or dialogs
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.ctrlKey || e.metaKey || e.altKey) return;
  if (dialog.open) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON' || tag === 'A') return;
  e.preventDefault();
  if (state.playing) stopPlayback(true);
  else startPlayback();
});

// R053 Share button inside Help dialog (public link only, never includes audio data)
el('shareBtn').onclick = async () => {
  const shareData = { title: tr('appTitle'), url: PUBLIC_URL };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(PUBLIC_URL);
      showToast(tr('shareCopied'));
      return;
    }
  } catch {}
  try {
    const tmp = document.createElement('textarea');
    tmp.value = PUBLIC_URL;
    tmp.setAttribute('readonly', '');
    tmp.style.position = 'fixed';
    tmp.style.opacity = '0';
    document.body.appendChild(tmp);
    tmp.select();
    const ok = document.execCommand('copy');
    tmp.remove();
    showToast(tr(ok ? 'shareCopied' : 'shareFailed'));
  } catch {
    showToast(tr('shareFailed'));
  }
};

// Localization
function translate() {
  const code = currentLang();
  const t = messages[code] || messages.en;
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  language.options[0].textContent = t.auto;
  language.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', t[id]);
  startHandle.setAttribute('aria-label', tr('trimStartAria'));
  endHandle.setAttribute('aria-label', tr('trimEndAria'));
  el('startDec').setAttribute('aria-label', tr('decStartAria'));
  el('startInc').setAttribute('aria-label', tr('incStartAria'));
  el('endDec').setAttribute('aria-label', tr('decEndAria'));
  el('endInc').setAttribute('aria-label', tr('incEndAria'));
  startInput.setAttribute('aria-label', tr('startInputAria'));
  endInput.setAttribute('aria-label', tr('endInputAria'));

  for (const node of document.querySelectorAll('[data-text]')) {
    const key = node.dataset.text;
    if (t[key] || messages.en[key]) node.textContent = tr(key);
  }
  const fb = el('feedback');
  if (fb) {
    const ver = typeof RELEASE === 'string' ? RELEASE : '';
    const params = new URLSearchParams({ app: 'audio-trim', v: ver, lang: code });
    fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
  }
  if (state.channels.length) syncUI();
}

language.onchange = () => {
  choice = matchLanguage(language.value);
  try {
    if (choice) localStorage.setItem(LANG_KEY, choice);
    else localStorage.removeItem(LANG_KEY);
  } catch {}
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};

window.addEventListener('languagechange', () => { if (!choice) translate(); });
el('help').onclick = () => dialog.showModal();

// Resource & audio lifecycle cleanup
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopPlayback(false);
    if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }
});
window.addEventListener('pagehide', () => {
  stopPlayback(true);
  if (audioCtx && audioCtx.state !== 'closed') {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
  if (state.resizeObserver) {
    state.resizeObserver.disconnect();
    state.resizeObserver = null;
  }
});
window.addEventListener('resize', () => {
  state.waveBins = null;
  drawWaveform();
});
if (typeof ResizeObserver === 'function') {
  state.resizeObserver = new ResizeObserver(() => {
    state.waveBins = null;
    drawWaveform();
  });
  state.resizeObserver.observe(waveWrap);
}

// Boot
translate();
loadDemoAudio(false);
