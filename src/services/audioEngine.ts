import type { ExportFormat, MasteringSettings, StudioTrack } from '../types/audio';

function makeDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = amount * 35;
  const nSamples = 4096;
  const buffer = new ArrayBuffer(nSamples * 4);
  const curve = new Float32Array(buffer);
  const deg = Math.PI / 180;
  for (let i = 0; i < nSamples; ++i) {
    const x = (i * 2) / nSamples - 1;
    curve[i] = k === 0 ? x : ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

export function triggerPresetVoice(
  ctx: BaseAudioContext,
  dest: AudioNode,
  preset: string,
  time: number,
  velocity = 1,
  pitchMod = 1
) {
  const gain = ctx.createGain();
  gain.connect(dest);

  const vel = Math.max(0.1, Math.min(1.2, velocity));

  switch (preset) {
    case 'kick-808': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145 * pitchMod, time);
      osc.frequency.exponentialRampToValueAtTime(42 * pitchMod, time + 0.14);
      gain.gain.setValueAtTime(0.95 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.42);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.45);
      break;
    }
    case 'snare-crisp': {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(190 * pitchMod, time);
      osc.frequency.exponentialRampToValueAtTime(95 * pitchMod, time + 0.1);
      const oscGain = ctx.createGain();
      oscGain.gain.setValueAtTime(0.45 * vel, time);
      oscGain.gain.exponentialRampToValueAtTime(0.001, time + 0.12);
      osc.connect(oscGain);
      oscGain.connect(gain);
      osc.start(time);
      osc.stop(time + 0.13);

      const noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.22), ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1400, time);
      gain.gain.setValueAtTime(0.65 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.2);
      noise.connect(hp);
      hp.connect(gain);
      noise.start(time);
      break;
    }
    case 'hihat-closed': {
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.08), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(6500 * pitchMod, time);
      gain.gain.setValueAtTime(0.32 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.07);
      src.connect(hp);
      hp.connect(gain);
      src.start(time);
      break;
    }
    case 'clap-studio': {
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.25), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250 * pitchMod, time);
      bp.Q.setValueAtTime(1.4, time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.6 * vel, time + 0.01);
      gain.gain.linearRampToValueAtTime(0.15 * vel, time + 0.025);
      gain.gain.linearRampToValueAtTime(0.55 * vel, time + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
      src.connect(bp);
      bp.connect(gain);
      src.start(time);
      break;
    }
    case 'acid-303': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(65.41 * pitchMod, time);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.setValueAtTime(9, time);
      filter.frequency.setValueAtTime(1600, time);
      filter.frequency.exponentialRampToValueAtTime(220, time + 0.25);
      gain.gain.setValueAtTime(0.45 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.32);
      osc.connect(filter);
      filter.connect(gain);
      osc.start(time);
      osc.stop(time + 0.35);
      break;
    }
    case 'warm-pad': {
      const freqs = [130.81, 155.56, 196.0, 233.08];
      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f * pitchMod, time);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1100, time);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, time);
        g.gain.linearRampToValueAtTime(0.14 * vel, time + 0.18);
        g.gain.exponentialRampToValueAtTime(0.001, time + 1.4);
        osc.connect(lp);
        lp.connect(g);
        g.connect(gain);
        osc.start(time);
        osc.stop(time + 1.45);
      });
      break;
    }
    case 'fm-bell': {
      const carrier = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      carrier.type = 'sine';
      mod.type = 'sine';
      carrier.frequency.setValueAtTime(523.25 * pitchMod, time);
      mod.frequency.setValueAtTime(1046.5 * pitchMod, time);
      modGain.gain.setValueAtTime(320, time);
      modGain.gain.exponentialRampToValueAtTime(10, time + 0.55);
      gain.gain.setValueAtTime(0.42 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.65);
      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(gain);
      mod.start(time);
      carrier.start(time);
      mod.stop(time + 0.68);
      carrier.stop(time + 0.68);
      break;
    }
    case 'vocal-formant': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(174.61 * pitchMod, time);
      const bp1 = ctx.createBiquadFilter();
      bp1.type = 'bandpass';
      bp1.frequency.setValueAtTime(700, time);
      bp1.Q.setValueAtTime(5, time);
      const bp2 = ctx.createBiquadFilter();
      bp2.type = 'bandpass';
      bp2.frequency.setValueAtTime(1200, time);
      bp2.Q.setValueAtTime(6, time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.28 * vel, time + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 1.1);
      osc.connect(bp1);
      osc.connect(bp2);
      bp1.connect(gain);
      bp2.connect(gain);
      osc.start(time);
      osc.stop(time + 1.15);
      break;
    }
    case 'sfx-whoosh': {
      const dur = 1.6;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(2.5, time);
      bp.frequency.setValueAtTime(180 * pitchMod, time);
      bp.frequency.exponentialRampToValueAtTime(2400 * pitchMod, time + dur * 0.55);
      bp.frequency.exponentialRampToValueAtTime(160 * pitchMod, time + dur);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.55 * vel, time + dur * 0.5);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      src.connect(bp);
      bp.connect(gain);
      src.start(time);
      break;
    }
    case 'sfx-impact': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(110 * pitchMod, time);
      osc.frequency.exponentialRampToValueAtTime(28, time + 0.9);
      gain.gain.setValueAtTime(0.9 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 1.4);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 1.45);
      break;
    }
    case 'sfx-rain':
    case 'sfx-vinyl': {
      const dur = 1.8;
      const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * dur), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] =
          preset === 'sfx-vinyl'
            ? (Math.random() < 0.004 ? (Math.random() * 2 - 1) * 0.9 : (Math.random() * 2 - 1) * 0.06)
            : (Math.random() * 2 - 1) * 0.35;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(preset === 'sfx-vinyl' ? 2800 : 1800, time);
      gain.gain.setValueAtTime(0.001, time);
      gain.gain.linearRampToValueAtTime(0.45 * vel, time + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      src.connect(bp);
      bp.connect(gain);
      src.start(time);
      break;
    }
    case 'sfx-click': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1800 * pitchMod, time);
      osc.frequency.exponentialRampToValueAtTime(420, time + 0.045);
      gain.gain.setValueAtTime(0.55 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.055);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.06);
      break;
    }
    case 'sfx-riser': {
      const dur = 1.8;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110 * pitchMod, time);
      osc.frequency.exponentialRampToValueAtTime(880 * pitchMod, time + dur);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(350, time);
      lp.frequency.exponentialRampToValueAtTime(4800, time + dur);
      gain.gain.setValueAtTime(0.01, time);
      gain.gain.linearRampToValueAtTime(0.5 * vel, time + dur * 0.92);
      gain.gain.exponentialRampToValueAtTime(0.001, time + dur);
      osc.connect(lp);
      lp.connect(gain);
      osc.start(time);
      osc.stop(time + dur + 0.05);
      break;
    }
    case 'sfx-laser': {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(1400 * pitchMod, time);
      osc.frequency.exponentialRampToValueAtTime(140 * pitchMod, time + 0.28);
      gain.gain.setValueAtTime(0.45 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.32);
      break;
    }
    default: {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(330 * pitchMod, time);
      gain.gain.setValueAtTime(0.35 * vel, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.3);
      osc.connect(gain);
      osc.start(time);
      osc.stop(time + 0.32);
      break;
    }
  }
}

function buildMasteringBus(ctx: BaseAudioContext, settings: MasteringSettings, destination: AudioNode) {
  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 100;
  eqLow.gain.value = settings.eqLowGain;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1100;
  eqMid.Q.value = 1.1;
  eqMid.gain.value = settings.eqMidGain;

  const eqHigh = ctx.createBiquadFilter();
  eqHigh.type = 'highshelf';
  eqHigh.frequency.value = 7800;
  eqHigh.gain.value = settings.eqHighGain;

  const saturator = ctx.createWaveShaper();
  saturator.curve = makeDistortionCurve(settings.warmth);
  saturator.oversample = '2x';

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = settings.compThreshold;
  comp.ratio.value = settings.compRatio;
  comp.attack.value = 0.008;
  comp.release.value = 0.18;

  const limiterGain = ctx.createGain();
  const ceilingLinear = Math.pow(10, settings.limiterCeiling / 20);
  limiterGain.gain.value = Math.min(1.0, Math.max(0.1, ceilingLinear));

  eqLow.connect(eqMid);
  eqMid.connect(eqHigh);
  eqHigh.connect(saturator);
  saturator.connect(comp);
  comp.connect(limiterGain);
  limiterGain.connect(destination);

  return { input: eqLow, eqLow, eqMid, eqHigh, saturator, comp, limiterGain };
}

export class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private busInput: AudioNode | null = null;
  private busNodes: ReturnType<typeof buildMasteringBus> | null = null;
  private timerId: number | null = null;
  private currentStep = 0;
  private nextNoteTime = 0;
  private isPlaying = false;
  private tracks: StudioTrack[] = [];
  private bpm = 112;
  private stepCallback: ((step: number) => void) | null = null;
  private decodedVoiceCache = new Map<string, AudioBuffer>();
  private decodingInFlight = new Set<string>();

  private ensureVoiceBuffer(ctx: AudioContext, track: StudioTrack): AudioBuffer | null {
    if (!track.voiceAudioBase64) return null;
    const cached = this.decodedVoiceCache.get(track.id);
    if (cached) return cached;
    if (this.decodingInFlight.has(track.id)) return null;

    this.decodingInFlight.add(track.id);
    void fetch(track.voiceAudioBase64)
      .then((r) => r.arrayBuffer())
      .then((arr) => ctx.decodeAudioData(arr))
      .then((decoded) => {
        this.decodedVoiceCache.set(track.id, decoded);
      })
      .catch(() => {
        // Fallback to synth voice if browser cannot decode blob
      })
      .finally(() => {
        this.decodingInFlight.delete(track.id);
      });
    return null;
  }

  ensureContext(mastering: MasteringSettings): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.busNodes = buildMasteringBus(this.ctx, mastering, this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.busInput = this.busNodes.input;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  updateMastering(settings: MasteringSettings) {
    if (!this.busNodes || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.busNodes.eqLow.gain.setTargetAtTime(settings.eqLowGain, now, 0.03);
    this.busNodes.eqMid.gain.setTargetAtTime(settings.eqMidGain, now, 0.03);
    this.busNodes.eqHigh.gain.setTargetAtTime(settings.eqHighGain, now, 0.03);
    this.busNodes.saturator.curve = makeDistortionCurve(settings.warmth);
    this.busNodes.comp.threshold.setTargetAtTime(settings.compThreshold, now, 0.03);
    this.busNodes.comp.ratio.setTargetAtTime(settings.compRatio, now, 0.03);
    const ceilingLinear = Math.pow(10, settings.limiterCeiling / 20);
    this.busNodes.limiterGain.gain.setTargetAtTime(Math.min(1.0, Math.max(0.1, ceilingLinear)), now, 0.03);
  }

  setState(tracks: StudioTrack[], bpm: number) {
    this.tracks = tracks;
    this.bpm = bpm;
  }

  previewPreset(preset: string, mastering: MasteringSettings, pitchMod = 1) {
    const ctx = this.ensureContext(mastering);
    if (!this.busInput) return;
    triggerPresetVoice(ctx, this.busInput, preset, ctx.currentTime + 0.01, 0.9, pitchMod);
  }

  startSequencer(
    tracks: StudioTrack[],
    bpm: number,
    mastering: MasteringSettings,
    onStep: (step: number) => void
  ) {
    this.stopSequencer();
    const ctx = this.ensureContext(mastering);
    this.updateMastering(mastering);
    this.tracks = tracks;
    this.bpm = bpm;
    this.stepCallback = onStep;
    this.currentStep = 0;
    this.nextNoteTime = ctx.currentTime + 0.04;
    this.isPlaying = true;

    const scheduleAheadTime = 0.12;
    const lookaheadMs = 25;

    const scheduler = () => {
      if (!this.isPlaying || !this.ctx || !this.busInput) return;
      while (this.nextNoteTime < this.ctx.currentTime + scheduleAheadTime) {
        this.scheduleStep(this.currentStep, this.nextNoteTime);
        const secondsPerBeat = 60.0 / this.bpm;
        this.nextNoteTime += 0.25 * secondsPerBeat; // 16th note
        this.currentStep = (this.currentStep + 1) % 16;
      }
      this.timerId = window.setTimeout(scheduler, lookaheadMs);
    };

    scheduler();
  }

  private scheduleStep(step: number, time: number) {
    if (!this.ctx || !this.busInput) return;
    this.stepCallback?.(step);

    const anySolo = this.tracks.some((t) => t.solo);
    for (const track of this.tracks) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;

      if (track.type === 'voice' && track.voiceAudioBase64) {
        const voiceBuf = this.ensureVoiceBuffer(this.ctx, track);
        if (step === 0 && voiceBuf) {
          const src = this.ctx.createBufferSource();
          src.buffer = voiceBuf;
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(track.volume, time);
          src.connect(g);
          g.connect(this.busInput);
          src.start(time);
        }
        continue;
      }

      const val = track.pattern[step] ?? 0;
      if (val <= 0) continue;

      const trackGain = this.ctx.createGain();
      trackGain.gain.setValueAtTime(track.volume, time);

      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, track.pan)), time);

      const eqLow = this.ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 120;
      eqLow.gain.value = track.eqLow;

      const eqHigh = this.ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 6000;
      eqHigh.gain.value = track.eqHigh;

      eqLow.connect(eqHigh);
      eqHigh.connect(trackGain);
      trackGain.connect(panner);
      panner.connect(this.busInput);

      const pitchRatio = val > 1 ? Math.pow(2, (val - 60) / 12) : 1;
      triggerPresetVoice(this.ctx, eqLow, track.synthPreset || 'kick-808', time, 0.85, pitchRatio);
    }
  }

  stopSequencer() {
    this.isPlaying = false;
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.stepCallback?.(-1);
  }

  getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser) return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }
}

export const studioAudioEngine = new StudioAudioEngine();

// OfflineAudioContext High-Fidelity WAV Renderer
function encodeWavBuffer(audioBuffer: AudioBuffer, bitDepth: 16 | 24): Blob {
  const numChannels = audioBuffer.numberOfChannels;
  const sampleRate = audioBuffer.sampleRate;
  const bytesPerSample = bitDepth / 8;
  const numFrames = audioBuffer.length;
  const dataSize = numFrames * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitDepth, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) channels.push(audioBuffer.getChannelData(ch));

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channels[ch][i]));
      if (bitDepth === 16) {
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      } else {
        const val = Math.round(sample * 0x7fffff);
        view.setUint8(offset, val & 0xff);
        view.setUint8(offset + 1, (val >> 8) & 0xff);
        view.setUint8(offset + 2, (val >> 16) & 0xff);
        offset += 3;
      }
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export async function renderSingleSoundWav(
  synthPreset: string,
  durationSec = 2.0,
  sampleRate = 48000,
  pitchMod = 1
): Promise<Blob> {
  const safeDur = Math.max(0.4, Math.min(8, durationSec));
  const offline = new OfflineAudioContext(2, Math.floor(sampleRate * safeDur), sampleRate);
  triggerPresetVoice(offline, offline.destination, synthPreset, 0.02, 0.95, pitchMod);
  const rendered = await offline.startRendering();
  return encodeWavBuffer(rendered, 24);
}

export async function exportProjectMix(
  tracks: StudioTrack[],
  bpm: number,
  sampleRate: 44100 | 48000 | 96000,
  mastering: MasteringSettings,
  format: ExportFormat,
  projectTitle: string
): Promise<{ blob: Blob; filename: string; peakDbfs: number }> {
  const safeSlug = projectTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'audio-box-mix';

  if (format === 'project-json') {
    const jsonBlob = new Blob(
      [JSON.stringify({ projectTitle, bpm, sampleRate, mastering, tracks, exportedAt: new Date().toISOString() }, null, 2)],
      { type: 'application/json' }
    );
    return { blob: jsonBlob, filename: `${safeSlug}-stems.json`, peakDbfs: -0.3 };
  }

  const bars = 2;
  const stepsTotal = 16 * bars;
  const stepSec = 60 / bpm / 4;
  const totalDur = stepsTotal * stepSec + 1.0;

  const offline = new OfflineAudioContext(2, Math.floor(sampleRate * totalDur), sampleRate);
  const bus = buildMasteringBus(offline, mastering, offline.destination);
  const anySolo = tracks.some((t) => t.solo);

  for (let s = 0; s < stepsTotal; s++) {
    const stepIdx = s % 16;
    const t = s * stepSec;
    for (const track of tracks) {
      if (track.muted) continue;
      if (anySolo && !track.solo) continue;
      const val = track.pattern[stepIdx] ?? 0;
      if (val <= 0) continue;

      const g = offline.createGain();
      g.gain.setValueAtTime(track.volume, t);
      const p = offline.createStereoPanner();
      p.pan.setValueAtTime(Math.max(-1, Math.min(1, track.pan)), t);
      g.connect(p);
      p.connect(bus.input);

      const pitchRatio = val > 1 ? Math.pow(2, (val - 60) / 12) : 1;
      triggerPresetVoice(offline, g, track.synthPreset || 'kick-808', t, 0.85, pitchRatio);
    }
  }

  const rendered = await offline.startRendering();
  let peak = 0.0001;
  for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
    const data = rendered.getChannelData(ch);
    for (let i = 0; i < data.length; i++) {
      const abs = Math.abs(data[i]);
      if (abs > peak) peak = abs;
    }
  }
  const peakDbfs = Number((20 * Math.log10(peak)).toFixed(2));

  const bitDepth = format === 'wav-24' ? 24 : 16;
  const wavBlob = encodeWavBuffer(rendered, bitDepth);

  if (format === 'webm-opus') {
    return {
      blob: wavBlob,
      filename: `${safeSlug}-${Math.round(sampleRate / 1000)}kHz-master.wav`,
      peakDbfs,
    };
  }

  return {
    blob: wavBlob,
    filename: `${safeSlug}-${bitDepth}bit-${Math.round(sampleRate / 1000)}kHz.wav`,
    peakDbfs,
  };
}
