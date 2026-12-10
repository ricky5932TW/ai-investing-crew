/**
 * 8-Channel Hybrid Chip-Synth BGM Workstation（純 Web Audio，零依賴、無外部音檔）。
 * 與 sfx.ts 完全分離，兩者可獨立靜音 / 調整音量。
 *
 * 8 聲部通道（Channels）：
 * 1. PLS — 自訂 Fourier PeriodicWave 脈衝主音（12.5% / 25% / 50% / VRC6），含滑音與延遲顫音
 * 2. ECH — 3-step（stepSec * 3）暖暗磁帶影子回音，接入 Sidechain 泵浦匯流排
 * 3. BAS — 雙振盪器髒感 Funk / Synth Bass（WaveShaper 非對稱過載 + 共振掃頻 + Slap/Ghost/Slide）
 * 4. BRS — 《太空戰士 Cobra》多聲部大樂隊合成銅管（-48c Lip-Slur 滑音起音 + 濾波張開）
 * 5. RHD — ChiliChill 11ms 微掃弦九/十三和弦 Rhodes / 法式濾波墊音（隨大鼓呼吸泵浦）
 * 6. VOC — Daft Punk 機器人 Talkbox / 雙帶通共振峰（Formant）母音掃頻主音
 * 7. ARP — 雙模態琶音（12.5% 合成波閃爍琶音 / 50Hz 紅白機三音急速顫音和弦）
 * 8. DRM — 80s LinnDrum / 2A03 混血鼓組（側鏈大鼓、80s Gated/Tight 小鼓、開合鈸、過門通鼓）
 */
import type { BgmCartridgeId, BgmSettings } from '@/lib/storage';
import { DEFAULT_BGM_SETTINGS } from '@/lib/storage';

export type BgmTrackId = 'desk' | 'research' | 'debate' | 'summary';
export type BgmIntensity = 1 | 2 | 3;
export type BgmSectionId = 'A' | 'A2' | 'B' | 'TURN';
export type BgmChannelId = 'PLS' | 'ECH' | 'BAS' | 'BRS' | 'RHD' | 'VOC' | 'ARP' | 'DRM';

export interface BgmTelemetry {
  playing: boolean;
  cartridge: BgmCartridgeId;
  track: BgmTrackId;
  intensity: BgmIntensity;
  beat: number; // 0..3（4 拍節拍燈）
  bar: number; // 0..15
  section: BgmSectionId;
  fillActive: boolean;
  activeChannels: readonly BgmChannelId[];
}

export const BGM_CHANNELS: readonly BgmChannelId[] = [
  'PLS',
  'ECH',
  'BAS',
  'BRS',
  'RHD',
  'VOC',
  'ARP',
  'DRM',
];

const LOOKAHEAD_SEC = 0.12;
const TICK_MS = 40;
const MASTER_SCALE = 0.28;
const TOTAL_STEPS = 256; // 16 小節 × 16 步

type LeadWaveKind = 'p12' | 'p25' | 'p50' | 'vrc6';
type BassArt = 'root' | 'slap' | 'ghost' | 'slide';
type VowelKind = 'AO' | 'EA' | 'WAH';
type ArpMode = 'shimmer' | 'chip50hz';
type SnareStyle = 'gated' | 'tight';
type HatKind = 'closed' | 'ghost' | 'open' | 'crash';
type TomPitch = 'hi' | 'mid' | 'lo';

interface LeadEvent {
  midi: number;
  dur: number;
  wave?: LeadWaveKind;
  slideFrom?: number;
  echo?: boolean;
  gain?: number;
}

interface BassEvent {
  midi: number;
  art: BassArt;
  dur: number;
  slideFrom?: number;
}

interface BrassEvent {
  notes: readonly number[];
  dur: number;
  accent?: boolean;
}

interface ChordEvent {
  notes: readonly number[];
  dur: number;
  style?: 'rhodes' | 'pad' | 'clav';
}

interface VocEvent {
  midi: number;
  dur: number;
  vowel: VowelKind;
  slideFrom?: number;
}

interface ArpEvent {
  notes: readonly number[];
  mode: ArpMode;
}

interface DrumEvent {
  kick?: boolean;
  snare?: SnareStyle;
  hat?: HatKind;
  tom?: TomPitch;
}

interface TrackPattern {
  bpm: number;
  swing: number; // 0..0.18，奇數 16 分音符微延遲比例
  pumpDepth: number; // 0.56..0.85，大鼓觸發 chordPumpGain 下壓深度
  bassDriveAmt: number; // 0.55..1.15
  snareStyle: SnareStyle;
  chordStyle: 'rhodes' | 'pad' | 'clav';
  leadWave: LeadWaveKind;
  arpMode: ArpMode;
  lead: readonly (LeadEvent | null)[];
  counterLead: readonly (LeadEvent | null)[];
  bass: readonly (BassEvent | null)[];
  brass: readonly (BrassEvent | null)[];
  chords: readonly (ChordEvent | null)[];
  voc: readonly (VocEvent | null)[];
  arp: readonly (ArpEvent | null)[];
  drums: readonly (DrumEvent | null)[];
}

// ============================================================================
// Web Audio Singleton & DSP Graph
// ============================================================================

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let masterCompressor: DynamicsCompressorNode | null = null;
let chordPumpGain: GainNode | null = null;
let bassDrive: WaveShaperNode | null = null;
let bassCabFilter: BiquadFilterNode | null = null;
let leadFilter: BiquadFilterNode | null = null;
let echoFilter: BiquadFilterNode | null = null;
let rhodesFilter: BiquadFilterNode | null = null;
let brassBusFilter: BiquadFilterNode | null = null;
let arpFilter: BiquadFilterNode | null = null;

let pulse12Wave: PeriodicWave | null = null;
let pulse25Wave: PeriodicWave | null = null;
let pulse50Wave: PeriodicWave | null = null;
let vrc6Wave: PeriodicWave | null = null;
let rhodesWave: PeriodicWave | null = null;

let hatNoiseBuffer: AudioBuffer | null = null;
let snareNoiseBuffer: AudioBuffer | null = null;

let timerId: number | null = null;
let settings: BgmSettings = { ...DEFAULT_BGM_SETTINGS };
let currentCartridge: BgmCartridgeId = DEFAULT_BGM_SETTINGS.cartridge;
let currentTrack: BgmTrackId = 'desk';
let pendingTrack: BgmTrackId | null = null;
let currentIntensity: BgmIntensity = 1;
let stepIndex = 0;
let nextStepTime = 0;
let visibilityBound = false;

const listeners = new Set<(telemetry: BgmTelemetry) => void>();

export const SERVER_BGM_TELEMETRY: BgmTelemetry = {
  playing: false,
  cartridge: DEFAULT_BGM_SETTINGS.cartridge,
  track: 'desk',
  intensity: 1,
  beat: 0,
  bar: 0,
  section: 'A',
  fillActive: false,
  activeChannels: [],
};

let telemetrySnapshot: BgmTelemetry = { ...SERVER_BGM_TELEMETRY };

function safeExp(v: number): number {
  return Math.max(0.0001, v);
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function sectionForBar(bar: number): BgmSectionId {
  if (bar < 4) return 'A';
  if (bar < 8) return 'A2';
  if (bar < 12) return 'B';
  return 'TURN';
}

function createPulseWave(context: AudioContext, duty: number): PeriodicWave {
  const harmonics = 32;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let n = 1; n <= harmonics; n += 1) {
    real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
  }
  return context.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createVrc6Wave(context: AudioContext): PeriodicWave {
  const harmonics = 32;
  const real = new Float32Array(harmonics + 1);
  const imag = new Float32Array(harmonics + 1);
  for (let n = 1; n <= harmonics; n += 1) {
    // 混合 VRC6 sawtooth 與 25% 脈衝諧波，保有冷冽金屬顆粒感
    const saw = (n % 2 === 0 ? -1 : 1) / n;
    const pulse = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * 0.25);
    real[n] = pulse * 0.65;
    imag[n] = saw * 0.55;
  }
  return context.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createRhodesWave(context: AudioContext): PeriodicWave {
  const real = new Float32Array(9);
  const imag = new Float32Array(9);
  imag[1] = 1.0;
  imag[2] = 0.4;
  imag[3] = 0.18;
  imag[4] = 0.075;
  imag[6] = 0.045;
  imag[8] = 0.02;
  return context.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createBassSaturationCurve(): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const buffer = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    // 非對稱類比管機過載：正半波厚實、負半波帶偶次諧波髒感
    curve[i] = x >= 0 ? Math.tanh(x * 3.6) : Math.tanh(x * 2.7) * 0.92;
  }
  return curve;
}

function createNoiseBuffer(context: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(context.sampleRate * durationSec));
  const buf = context.createBuffer(1, length, context.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function effectiveGain(): number {
  if (typeof document !== 'undefined' && document.hidden) return 0;
  if (!settings.enabled || settings.volume <= 0) return 0;
  return settings.volume * MASTER_SCALE;
}

function syncMasterGain(): void {
  if (!ctx || !masterGain) return;
  masterGain.gain.setTargetAtTime(effectiveGain(), ctx.currentTime, 0.05);
}

function ensureContext(): void {
  if (typeof window === 'undefined' || ctx) return;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  ctx = new Ctor();

  masterGain = ctx.createGain();
  masterGain.gain.value = effectiveGain();
  masterGain.connect(ctx.destination);

  masterCompressor = ctx.createDynamicsCompressor();
  masterCompressor.threshold.setValueAtTime(-12, ctx.currentTime);
  masterCompressor.knee.setValueAtTime(10, ctx.currentTime);
  masterCompressor.ratio.setValueAtTime(3.2, ctx.currentTime);
  masterCompressor.attack.setValueAtTime(0.004, ctx.currentTime);
  masterCompressor.release.setValueAtTime(0.14, ctx.currentTime);
  masterCompressor.connect(masterGain);

  chordPumpGain = ctx.createGain();
  chordPumpGain.gain.setValueAtTime(1, ctx.currentTime);
  chordPumpGain.connect(masterCompressor);

  bassCabFilter = ctx.createBiquadFilter();
  bassCabFilter.type = 'lowpass';
  bassCabFilter.frequency.setValueAtTime(2500, ctx.currentTime);
  bassCabFilter.Q.setValueAtTime(0.8, ctx.currentTime);
  bassCabFilter.connect(masterCompressor);

  bassDrive = ctx.createWaveShaper();
  bassDrive.curve = createBassSaturationCurve();
  bassDrive.oversample = '2x';
  bassDrive.connect(bassCabFilter);

  leadFilter = ctx.createBiquadFilter();
  leadFilter.type = 'lowpass';
  leadFilter.frequency.setValueAtTime(2800, ctx.currentTime);
  leadFilter.Q.setValueAtTime(0.75, ctx.currentTime);
  leadFilter.connect(masterCompressor);

  echoFilter = ctx.createBiquadFilter();
  echoFilter.type = 'lowpass';
  echoFilter.frequency.setValueAtTime(1450, ctx.currentTime);
  echoFilter.Q.setValueAtTime(0.7, ctx.currentTime);
  echoFilter.connect(chordPumpGain);

  rhodesFilter = ctx.createBiquadFilter();
  rhodesFilter.type = 'lowpass';
  rhodesFilter.frequency.setValueAtTime(2700, ctx.currentTime);
  rhodesFilter.Q.setValueAtTime(0.65, ctx.currentTime);
  rhodesFilter.connect(chordPumpGain);

  brassBusFilter = ctx.createBiquadFilter();
  brassBusFilter.type = 'lowpass';
  brassBusFilter.frequency.setValueAtTime(4200, ctx.currentTime);
  brassBusFilter.Q.setValueAtTime(0.7, ctx.currentTime);
  brassBusFilter.connect(masterCompressor);

  arpFilter = ctx.createBiquadFilter();
  arpFilter.type = 'lowpass';
  arpFilter.frequency.setValueAtTime(3900, ctx.currentTime);
  arpFilter.Q.setValueAtTime(0.85, ctx.currentTime);
  arpFilter.connect(chordPumpGain);

  pulse12Wave = createPulseWave(ctx, 0.125);
  pulse25Wave = createPulseWave(ctx, 0.25);
  pulse50Wave = createPulseWave(ctx, 0.5);
  vrc6Wave = createVrc6Wave(ctx);
  rhodesWave = createRhodesWave(ctx);

  hatNoiseBuffer = createNoiseBuffer(ctx, 0.06);
  snareNoiseBuffer = createNoiseBuffer(ctx, 0.18);

  if (!visibilityBound && typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', syncMasterGain);
    visibilityBound = true;
  }
}

function resolveWave(kind: LeadWaveKind): PeriodicWave | null {
  switch (kind) {
    case 'p12':
      return pulse12Wave;
    case 'p25':
      return pulse25Wave;
    case 'p50':
      return pulse50Wave;
    case 'vrc6':
      return vrc6Wave;
  }
}

function getActiveChannelsForState(
  pattern: TrackPattern,
  intensity: BgmIntensity,
  fillActive: boolean,
): BgmChannelId[] {
  const ch: BgmChannelId[] = [];
  if (pattern.lead.some(Boolean) || (intensity === 3 && pattern.counterLead.some(Boolean))) {
    ch.push('PLS', 'ECH');
  }
  if (pattern.bass.some(Boolean)) ch.push('BAS');
  if (intensity >= 2 && pattern.brass.some(Boolean)) ch.push('BRS');
  if (pattern.chords.some(Boolean)) ch.push('RHD');
  if (intensity >= 2 && pattern.voc.some(Boolean)) ch.push('VOC');
  if (intensity >= 3 && pattern.arp.some(Boolean)) ch.push('ARP');
  if (fillActive || pattern.drums.some(Boolean)) ch.push('DRM');
  return ch;
}

function emitTelemetry(step: number, pattern: TrackPattern): void {
  const bar = Math.floor((step % TOTAL_STEPS) / 16);
  const beat = Math.floor((step % 16) / 4);
  const fillActive = pendingTrack !== null || (bar % 4 === 3 && step % 16 >= 12);
  telemetrySnapshot = {
    playing: timerId !== null && settings.enabled,
    cartridge: currentCartridge,
    track: currentTrack,
    intensity: currentIntensity,
    beat,
    bar,
    section: sectionForBar(bar),
    fillActive,
    activeChannels: getActiveChannelsForState(pattern, currentIntensity, fillActive),
  };
  listeners.forEach((fn) => fn(telemetrySnapshot));
}

// ============================================================================
// 8-Channel DSP Synthesis Functions
// ============================================================================

/** CH 1 & CH 2: Duty-Cycle Lead + 3-Step Tape Echo */
function schedulePulseLead(
  ev: LeadEvent,
  time: number,
  stepSec: number,
  defaultWave: LeadWaveKind,
  isCounter = false,
): void {
  if (!ctx || !leadFilter) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);
  const dur = Math.max(0.05, ev.dur * stepSec);
  const wave = resolveWave(ev.wave ?? defaultWave);
  const peak = (ev.gain ?? (isCounter ? 0.11 : 0.17)) * (currentIntensity === 3 ? 1.08 : 1);

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  if (wave) osc.setPeriodicWave(wave);
  else osc.type = 'square';

  const targetHz = midiToHz(ev.midi);
  if (ev.slideFrom && ev.slideFrom > 0) {
    osc.frequency.setValueAtTime(midiToHz(ev.slideFrom), t0);
    osc.frequency.exponentialRampToValueAtTime(safeExp(targetHz), t0 + 0.038);
  } else {
    osc.frequency.setValueAtTime(targetHz, t0);
  }

  let lfo: OscillatorNode | null = null;
  let lfoGain: GainNode | null = null;
  if (dur >= 0.22) {
    lfo = ctx.createOscillator();
    lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.3, t0);
    lfoGain.gain.setValueAtTime(0, t0);
    lfoGain.gain.setValueAtTime(0, t0 + 0.11);
    lfoGain.gain.linearRampToValueAtTime(targetHz * 0.0055, t0 + 0.2);
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfo.start(t0);
    lfo.stop(t0 + dur + 0.03);
  }

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + 0.008);
  gain.gain.exponentialRampToValueAtTime(safeExp(peak * 0.58), t0 + dur * 0.65);
  gain.gain.linearRampToValueAtTime(0.0001, t0 + dur);

  osc.connect(gain);
  gain.connect(leadFilter);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
    lfo?.disconnect();
    lfoGain?.disconnect();
  };
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);

  // CH 2: 3-Step Sunlit Tape Echo
  if (ev.echo !== false && echoFilter && !isCounter) {
    const echoTime = t0 + stepSec * 3;
    const echoDur = Math.max(0.045, dur * 0.72);
    const echoOsc = ctx.createOscillator();
    const echoGain = ctx.createGain();
    if (pulse50Wave) echoOsc.setPeriodicWave(pulse50Wave);
    else echoOsc.type = 'triangle';
    echoOsc.frequency.setValueAtTime(targetHz, echoTime);
    echoGain.gain.setValueAtTime(0.0001, echoTime);
    echoGain.gain.linearRampToValueAtTime(peak * 0.26, echoTime + 0.008);
    echoGain.gain.linearRampToValueAtTime(0.0001, echoTime + echoDur);
    echoOsc.connect(echoGain);
    echoGain.connect(echoFilter);
    echoOsc.onended = () => {
      echoOsc.disconnect();
      echoGain.disconnect();
    };
    echoOsc.start(echoTime);
    echoOsc.stop(echoTime + echoDur + 0.02);
  }
}

/** CH 3: Dirty Funk / Synthwave Slap Bass */
function scheduleDirtyBass(
  ev: BassEvent,
  time: number,
  stepSec: number,
  driveAmt: number,
): void {
  if (!ctx || !bassDrive) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);
  const dur = Math.max(0.038, (ev.art === 'ghost' ? 0.36 : ev.dur) * stepSec);
  const targetHz = midiToHz(ev.midi);

  const mainOsc = ctx.createOscillator();
  const subOsc = ctx.createOscillator();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();

  mainOsc.type = 'sawtooth';
  subOsc.type = 'square';

  if (ev.art === 'slide' && ev.slideFrom) {
    const fromHz = midiToHz(ev.slideFrom);
    mainOsc.frequency.setValueAtTime(fromHz, t0);
    mainOsc.frequency.exponentialRampToValueAtTime(safeExp(targetHz), t0 + 0.046);
    subOsc.frequency.setValueAtTime(fromHz * 0.5, t0);
    subOsc.frequency.exponentialRampToValueAtTime(safeExp(targetHz * 0.5), t0 + 0.046);
  } else {
    mainOsc.frequency.setValueAtTime(targetHz, t0);
    subOsc.frequency.setValueAtTime(ev.art === 'slap' ? targetHz * 2 : targetHz * 0.5, t0);
  }

  filter.type = 'lowpass';
  filter.Q.setValueAtTime(ev.art === 'slap' ? 4.4 : 3.7, t0);
  const biteBoost = currentIntensity >= 2 ? 380 : 0;
  if (ev.art === 'slap') {
    filter.frequency.setValueAtTime(2850 + biteBoost, t0);
    filter.frequency.exponentialRampToValueAtTime(290, t0 + 0.07);
  } else if (ev.art === 'ghost') {
    filter.frequency.setValueAtTime(950, t0);
    filter.frequency.exponentialRampToValueAtTime(210, t0 + 0.036);
  } else {
    filter.frequency.setValueAtTime(1650 + biteBoost, t0);
    filter.frequency.exponentialRampToValueAtTime(230, t0 + Math.min(0.11, dur));
  }

  const peak = (ev.art === 'ghost' ? 0.14 : ev.art === 'slap' ? 0.28 : 0.25) * driveAmt;
  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(ev.art === 'slap' ? 0.55 : 0.48, t0);
  if (ev.art === 'slap') {
    subGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.034);
  }

  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peak, t0 + 0.004);
  gain.gain.exponentialRampToValueAtTime(safeExp(peak * 0.52), t0 + dur * 0.6);
  gain.gain.linearRampToValueAtTime(0.0001, t0 + dur);

  mainOsc.connect(filter);
  subOsc.connect(subGain);
  subGain.connect(filter);
  filter.connect(gain);
  gain.connect(bassDrive);

  mainOsc.onended = () => {
    mainOsc.disconnect();
    subOsc.disconnect();
    subGain.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  mainOsc.start(t0);
  subOsc.start(t0);
  mainOsc.stop(t0 + dur + 0.02);
  subOsc.stop(t0 + dur + 0.02);
}

/** CH 4: Space Adventure Cobra Big-Band Synth Brass */
function scheduleCobraBrass(ev: BrassEvent, time: number, stepSec: number): void {
  if (!ctx || !brassBusFilter || ev.notes.length === 0) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);
  const dur = Math.max(0.07, ev.dur * stepSec);
  const peak = (ev.accent ? 0.11 : 0.085) / Math.max(1, Math.sqrt(ev.notes.length));

  const stabFilter = ctx.createBiquadFilter();
  stabFilter.type = 'lowpass';
  stabFilter.Q.setValueAtTime(1.75, t0);
  stabFilter.frequency.setValueAtTime(520, t0);
  stabFilter.frequency.linearRampToValueAtTime(ev.accent ? 4250 : 3700, t0 + 0.032);
  stabFilter.frequency.exponentialRampToValueAtTime(1850, t0 + Math.min(0.14, dur));

  const stabGain = ctx.createGain();
  stabGain.gain.setValueAtTime(0.0001, t0);
  stabGain.gain.linearRampToValueAtTime(peak, t0 + 0.012);
  stabGain.gain.exponentialRampToValueAtTime(safeExp(peak * 0.65), t0 + dur * 0.55);
  stabGain.gain.linearRampToValueAtTime(0.0001, t0 + dur);

  stabFilter.connect(stabGain);
  stabGain.connect(brassBusFilter);

  const oscList: OscillatorNode[] = [];
  const extraNodes: AudioNode[] = [];

  for (let i = 0; i < ev.notes.length; i += 1) {
    const hz = midiToHz(ev.notes[i]);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.type = 'sawtooth';
    if (pulse25Wave) oscB.setPeriodicWave(pulse25Wave);
    else oscB.type = 'square';

    // 銅管招牌 -48 cents Lip-Slur 上滑起音 + 雙音微失諧（±9 cents）
    const hzA = hz * 0.9948;
    const hzB = hz * 1.0052;
    oscA.frequency.setValueAtTime(hzA * 0.972, t0);
    oscA.frequency.exponentialRampToValueAtTime(safeExp(hzA), t0 + 0.024);
    oscB.frequency.setValueAtTime(hzB * 0.972, t0);
    oscB.frequency.exponentialRampToValueAtTime(safeExp(hzB), t0 + 0.024);

    if (dur >= 0.25 && i === 0) {
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(5.6, t0);
      lfoG.gain.setValueAtTime(0, t0);
      lfoG.gain.setValueAtTime(0, t0 + 0.11);
      lfoG.gain.linearRampToValueAtTime(hz * 0.005, t0 + 0.2);
      lfo.connect(lfoG);
      lfoG.connect(oscA.frequency);
      lfoG.connect(oscB.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.03);
      extraNodes.push(lfo, lfoG);
    }

    oscA.connect(stabFilter);
    oscB.connect(stabFilter);
    oscA.start(t0);
    oscB.start(t0);
    oscA.stop(t0 + dur + 0.02);
    oscB.stop(t0 + dur + 0.02);
    oscList.push(oscA, oscB);
  }

  oscList[0].onended = () => {
    oscList.forEach((o) => o.disconnect());
    extraNodes.forEach((n) => n.disconnect());
    stabFilter.disconnect();
    stabGain.disconnect();
  };
}

/** CH 5: ChiliChill Sunlit Rhodes / French-Touch Pad */
function scheduleLushChord(ev: ChordEvent, time: number, stepSec: number): void {
  if (!ctx || !rhodesFilter || ev.notes.length === 0) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);
  const style = ev.style ?? 'rhodes';
  const dur = Math.max(0.08, (style === 'clav' ? Math.min(ev.dur, 1.4) : ev.dur) * stepSec);
  const strum = style === 'rhodes' ? 0.011 : 0.003;
  const perVoicePeak = (style === 'pad' ? 0.052 : 0.068) / Math.max(1, Math.sqrt(ev.notes.length));

  for (let i = 0; i < ev.notes.length; i += 1) {
    const voiceTime = t0 + i * strum;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    if (style === 'pad') {
      osc.type = 'sawtooth';
    } else if (style === 'clav' && pulse25Wave) {
      osc.setPeriodicWave(pulse25Wave);
    } else if (rhodesWave) {
      osc.setPeriodicWave(rhodesWave);
    } else {
      osc.type = 'triangle';
    }
    osc.frequency.setValueAtTime(midiToHz(ev.notes[i]), voiceTime);

    gain.gain.setValueAtTime(0.0001, voiceTime);
    gain.gain.linearRampToValueAtTime(perVoicePeak, voiceTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(
      safeExp(perVoicePeak * (style === 'clav' ? 0.28 : 0.62)),
      voiceTime + dur * 0.55,
    );
    gain.gain.linearRampToValueAtTime(0.0001, voiceTime + dur);

    osc.connect(gain);
    gain.connect(rhodesFilter);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(voiceTime);
    osc.stop(voiceTime + dur + 0.02);
  }
}

/** CH 6: Daft Punk Robotic Talkbox / Dual-Formant Vowel Sweep */
function scheduleDaftFormant(ev: VocEvent, time: number, stepSec: number): void {
  if (!ctx || !masterCompressor) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);
  const dur = Math.max(0.08, ev.dur * stepSec);
  const hz = midiToHz(ev.midi);

  const oscA = ctx.createOscillator();
  const oscB = ctx.createOscillator();
  oscA.type = 'sawtooth';
  oscB.type = 'sawtooth';
  if (ev.slideFrom) {
    const f0 = midiToHz(ev.slideFrom);
    oscA.frequency.setValueAtTime(f0 * 0.9965, t0);
    oscA.frequency.exponentialRampToValueAtTime(safeExp(hz * 0.9965), t0 + 0.042);
    oscB.frequency.setValueAtTime(f0 * 1.0035, t0);
    oscB.frequency.exponentialRampToValueAtTime(safeExp(hz * 1.0035), t0 + 0.042);
  } else {
    oscA.frequency.setValueAtTime(hz * 0.9965, t0);
    oscB.frequency.setValueAtTime(hz * 1.0035, t0);
  }

  const f1 = ctx.createBiquadFilter();
  const f2 = ctx.createBiquadFilter();
  f1.type = 'bandpass';
  f2.type = 'bandpass';
  f1.Q.setValueAtTime(5.8, t0);
  f2.Q.setValueAtTime(5.8, t0);

  if (ev.vowel === 'AO') {
    f1.frequency.setValueAtTime(780, t0);
    f1.frequency.exponentialRampToValueAtTime(460, t0 + dur * 0.85);
    f2.frequency.setValueAtTime(1260, t0);
    f2.frequency.exponentialRampToValueAtTime(880, t0 + dur * 0.85);
  } else if (ev.vowel === 'EA') {
    f1.frequency.setValueAtTime(520, t0);
    f1.frequency.exponentialRampToValueAtTime(790, t0 + dur * 0.85);
    f2.frequency.setValueAtTime(1980, t0);
    f2.frequency.exponentialRampToValueAtTime(1280, t0 + dur * 0.85);
  } else {
    f1.frequency.setValueAtTime(360, t0);
    f1.frequency.exponentialRampToValueAtTime(1950, t0 + dur * 0.45);
    f1.frequency.exponentialRampToValueAtTime(500, t0 + dur * 0.9);
    f2.frequency.setValueAtTime(780, t0);
    f2.frequency.exponentialRampToValueAtTime(2800, t0 + dur * 0.45);
    f2.frequency.exponentialRampToValueAtTime(950, t0 + dur * 0.9);
  }

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(0.16, t0 + 0.014);
  gain.gain.exponentialRampToValueAtTime(0.11, t0 + dur * 0.72);
  gain.gain.linearRampToValueAtTime(0.0001, t0 + dur);

  oscA.connect(f1);
  oscA.connect(f2);
  oscB.connect(f1);
  oscB.connect(f2);
  f1.connect(gain);
  f2.connect(gain);
  gain.connect(masterCompressor);

  oscA.onended = () => {
    oscA.disconnect();
    oscB.disconnect();
    f1.disconnect();
    f2.disconnect();
    gain.disconnect();
  };
  oscA.start(t0);
  oscB.start(t0);
  oscA.stop(t0 + dur + 0.02);
  oscB.stop(t0 + dur + 0.02);
}

/** CH 7: Shimmer Arp OR 50Hz NES/Capcom Chip-Chord Trill */
function scheduleArpOrTrill(ev: ArpEvent, time: number, stepSec: number): void {
  if (!ctx || !arpFilter || ev.notes.length === 0) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  if (ev.mode === 'chip50hz') {
    if (pulse25Wave) osc.setPeriodicWave(pulse25Wave);
    else osc.type = 'square';
    const dur = stepSec * 1.45;
    const frameSec = 0.021;
    const ticks = Math.max(3, Math.floor(dur / frameSec));
    for (let i = 0; i < ticks; i += 1) {
      const n = ev.notes[i % ev.notes.length];
      osc.frequency.setValueAtTime(midiToHz(n), t0 + i * frameSec);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.095, t0 + 0.004);
    gain.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(arpFilter);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  } else {
    if (pulse12Wave) osc.setPeriodicWave(pulse12Wave);
    else osc.type = 'square';
    const dur = stepSec * 0.72;
    osc.frequency.setValueAtTime(midiToHz(ev.notes[0]), t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.08, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.015, t0 + dur * 0.65);
    gain.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(arpFilter);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
}

/** CH 8: LinnDrum / 2A03 Hybrid Drums + Sidechain Trigger */
function scheduleKick(time: number, pumpDepth: number): void {
  if (!ctx || !masterCompressor) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(165, t0);
  body.frequency.exponentialRampToValueAtTime(44, t0 + 0.044);
  bodyGain.gain.setValueAtTime(0.0001, t0);
  bodyGain.gain.linearRampToValueAtTime(0.46, t0 + 0.003);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
  body.connect(bodyGain);
  bodyGain.connect(masterCompressor);

  const click = ctx.createOscillator();
  const clickGain = ctx.createGain();
  click.type = 'sine';
  click.frequency.setValueAtTime(900, t0);
  click.frequency.exponentialRampToValueAtTime(170, t0 + 0.009);
  clickGain.gain.setValueAtTime(0.24, t0);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.014);
  click.connect(clickGain);
  clickGain.connect(masterCompressor);

  body.onended = () => {
    body.disconnect();
    bodyGain.disconnect();
    click.disconnect();
    clickGain.disconnect();
  };
  body.start(t0);
  click.start(t0);
  body.stop(t0 + 0.15);
  click.stop(t0 + 0.02);

  // Sidechain Groove Pump on Rhodes / Pad / Echo / Arp
  if (chordPumpGain) {
    chordPumpGain.gain.cancelScheduledValues(t0);
    chordPumpGain.gain.setValueAtTime(1, t0);
    chordPumpGain.gain.linearRampToValueAtTime(pumpDepth, t0 + 0.01);
    chordPumpGain.gain.exponentialRampToValueAtTime(1, t0 + 0.125);
  }
}

function scheduleSnare(time: number, style: SnareStyle): void {
  if (!ctx || !snareNoiseBuffer || !masterCompressor) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);

  const body = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  body.type = 'triangle';
  body.frequency.setValueAtTime(195, t0);
  body.frequency.exponentialRampToValueAtTime(125, t0 + 0.055);
  bodyGain.gain.setValueAtTime(0.22, t0);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.075);
  body.connect(bodyGain);
  bodyGain.connect(masterCompressor);

  const noise = ctx.createBufferSource();
  noise.buffer = snareNoiseBuffer;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(style === 'gated' ? 1850 : 2200, t0);
  bp.Q.setValueAtTime(0.85, t0);

  const nGain = ctx.createGain();
  const dur = style === 'gated' ? 0.145 : 0.065;
  nGain.gain.setValueAtTime(0.0001, t0);
  nGain.gain.linearRampToValueAtTime(style === 'gated' ? 0.24 : 0.18, t0 + 0.003);
  if (style === 'gated') {
    nGain.gain.setValueAtTime(0.16, t0 + 0.105);
    nGain.gain.linearRampToValueAtTime(0.0001, t0 + dur);
  } else {
    nGain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  noise.connect(bp);
  bp.connect(nGain);
  nGain.connect(masterCompressor);

  noise.onended = () => {
    body.disconnect();
    bodyGain.disconnect();
    noise.disconnect();
    bp.disconnect();
    nGain.disconnect();
  };
  body.start(t0);
  noise.start(t0);
  body.stop(t0 + 0.085);
  noise.stop(t0 + dur + 0.01);
}

function scheduleHat(time: number, kind: HatKind): void {
  if (!ctx || !masterCompressor) return;
  const buf = kind === 'open' || kind === 'crash' ? snareNoiseBuffer : hatNoiseBuffer;
  if (!buf) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);

  const src = ctx.createBufferSource();
  src.buffer = buf;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(
    kind === 'open' ? 5800 : kind === 'crash' ? 4600 : 7400,
    t0,
  );

  const gain = ctx.createGain();
  const dur =
    kind === 'crash' ? 0.17 : kind === 'open' ? 0.135 : kind === 'ghost' ? 0.022 : 0.032;
  const peak =
    kind === 'crash' ? 0.12 : kind === 'open' ? 0.095 : kind === 'ghost' ? 0.032 : 0.062;
  gain.gain.setValueAtTime(peak, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

  src.connect(hp);
  hp.connect(gain);
  gain.connect(masterCompressor);
  src.onended = () => {
    src.disconnect();
    hp.disconnect();
    gain.disconnect();
  };
  src.start(t0);
  src.stop(t0 + dur + 0.01);
}

function scheduleTom(time: number, pitch: TomPitch): void {
  if (!ctx || !masterCompressor) return;
  const t0 = Math.max(ctx.currentTime + 0.002, time);
  const startHz = pitch === 'hi' ? 340 : pitch === 'mid' ? 250 : 180;
  const endHz = pitch === 'hi' ? 190 : pitch === 'mid' ? 135 : 92;

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(startHz, t0);
  osc.frequency.exponentialRampToValueAtTime(endHz, t0 + 0.09);
  gain.gain.setValueAtTime(0.24, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);

  osc.connect(gain);
  gain.connect(masterCompressor);
  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
  };
  osc.start(t0);
  osc.stop(t0 + 0.13);
}

// ============================================================================
// 16-Bar (256-Step) Pattern Compiler & Chord Dictionaries
// ============================================================================

type BassTemplateStep = readonly [number, number, BassArt, number?]; // [stepInBar, offsetFromRoot, art, slideFromOffset?]

interface SectionBuildSpec {
  chords: readonly (readonly [number, readonly number[], number])[]; // [bar0..3, chordNotes, durSteps] or 2 per bar
  halfBarChords?: readonly (readonly [number, number, readonly number[], number])[]; // [bar0..3, step0..15, notes, dur]
  bassRoots: readonly number[]; // 4 roots (or 8 half-bar roots)
  bassPattern: readonly BassTemplateStep[];
  lead: readonly (readonly [number, number, number, number?])[]; // [step0..63, midi, durSteps, slideFrom?]
  counterLead?: readonly (readonly [number, number, number])[]; // [step0..63, midi, durSteps]
  brass?: readonly (readonly [number, readonly number[], number, boolean?])[]; // [step0..63, notes, durSteps, accent?]
  voc?: readonly (readonly [number, number, number, VowelKind, number?])[]; // [step0..63, midi, durSteps, vowel, slideFrom?]
  arpPattern: 'up4' | 'syncopated' | 'ticker16' | 'trill8';
  drumStyle: 'city_cruise' | 'city_funk' | 'city_drive' | 'french_house' | 'baroque_2a03' | 'lofi_swing';
}

function buildSectionArrays(spec: SectionBuildSpec, trackCfg: Pick<TrackPattern, 'snareStyle' | 'chordStyle' | 'leadWave' | 'arpMode'>) {
  const lead = new Array<LeadEvent | null>(64).fill(null);
  const counterLead = new Array<LeadEvent | null>(64).fill(null);
  const bass = new Array<BassEvent | null>(64).fill(null);
  const brass = new Array<BrassEvent | null>(64).fill(null);
  const chords = new Array<ChordEvent | null>(64).fill(null);
  const voc = new Array<VocEvent | null>(64).fill(null);
  const arp = new Array<ArpEvent | null>(64).fill(null);
  const drums = new Array<DrumEvent | null>(64).fill(null);

  // 1. Chords + Chord-mapped Arp
  const barChordMap: (readonly number[])[] = [[], [], [], []];
  for (const [bar, notes, dur] of spec.chords) {
    const s = bar * 16;
    chords[s] = { notes, dur, style: trackCfg.chordStyle };
    barChordMap[bar] = notes;
  }
  if (spec.halfBarChords) {
    for (const [bar, stepInBar, notes, dur] of spec.halfBarChords) {
      chords[bar * 16 + stepInBar] = { notes, dur, style: trackCfg.chordStyle };
      if (stepInBar === 0) barChordMap[bar] = notes;
    }
  }

  // 2. Bass (支援每小節 1 個根音或每半小節 1 個根音)
  const useHalfRoots = spec.bassRoots.length === 8;
  for (let b = 0; b < 4; b += 1) {
    for (const [stepInBar, offset, art, slideOff] of spec.bassPattern) {
      const root = useHalfRoots
        ? spec.bassRoots[b * 2 + (stepInBar >= 8 ? 1 : 0)]
        : spec.bassRoots[b];
      const idx = b * 16 + stepInBar;
      bass[idx] = {
        midi: root + offset,
        art,
        dur: art === 'ghost' ? 0.36 : 1.35,
        slideFrom: slideOff !== undefined ? root + slideOff : undefined,
      };
    }
  }

  // 3. Lead & CounterLead
  for (const [s, midi, dur, slideFrom] of spec.lead) {
    if (s >= 0 && s < 64) {
      lead[s] = { midi, dur, wave: trackCfg.leadWave, slideFrom, echo: true };
    }
  }
  if (spec.counterLead) {
    for (const [s, midi, dur] of spec.counterLead) {
      if (s >= 0 && s < 64) {
        counterLead[s] = { midi, dur, wave: 'p12', echo: false };
      }
    }
  }

  // 4. Brass & VOC
  if (spec.brass) {
    for (const [s, notes, dur, accent] of spec.brass) {
      if (s >= 0 && s < 64) brass[s] = { notes, dur, accent };
    }
  }
  if (spec.voc) {
    for (const [s, midi, dur, vowel, slideFrom] of spec.voc) {
      if (s >= 0 && s < 64) voc[s] = { midi, dur, vowel, slideFrom };
    }
  }

  // 5. Arp Pattern
  for (let b = 0; b < 4; b += 1) {
    const notes = barChordMap[b];
    if (notes.length === 0) continue;
    for (let st = 0; st < 16; st += 1) {
      const idx = b * 16 + st;
      if (spec.arpPattern === 'up4' && st % 2 === 0) {
        const n = notes[(st / 2) % notes.length] + (st >= 8 ? 12 : 0);
        arp[idx] = { notes: [n], mode: trackCfg.arpMode };
      } else if (spec.arpPattern === 'syncopated' && (st === 2 || st === 6 || st === 10 || st === 14 || st === 15)) {
        const n = notes[st % notes.length] + 12;
        arp[idx] = { notes: [n], mode: trackCfg.arpMode };
      } else if (spec.arpPattern === 'ticker16') {
        const n = notes[st % notes.length] + (st % 8 >= 4 ? 12 : 0);
        arp[idx] = { notes: [n], mode: trackCfg.arpMode };
      } else if (spec.arpPattern === 'trill8' && st % 2 === 0) {
        arp[idx] = { notes: [notes[0] + 12, notes[1 % notes.length] + 12, notes[2 % notes.length] + 12], mode: 'chip50hz' };
      }
    }
  }

  // 6. Drums + Bar-4 Turnaround Fill
  for (let b = 0; b < 4; b += 1) {
    for (let st = 0; st < 16; st += 1) {
      const idx = b * 16 + st;
      const ev: DrumEvent = {};
      if (spec.drumStyle === 'city_cruise') {
        if (st === 0 || st === 10) ev.kick = true;
        if (st === 4 || st === 12) ev.snare = trackCfg.snareStyle;
        if (st % 2 === 0) ev.hat = st === 14 ? 'open' : 'closed';
        else if (st === 7 || st === 15) ev.hat = 'ghost';
      } else if (spec.drumStyle === 'city_funk') {
        if (st === 0 || st === 3 || st === 10) ev.kick = true;
        if (st === 4 || st === 12) ev.snare = trackCfg.snareStyle;
        if (st % 2 === 0) ev.hat = st === 6 || st === 14 ? 'open' : 'closed';
        else ev.hat = 'ghost';
      } else if (spec.drumStyle === 'city_drive' || spec.drumStyle === 'french_house') {
        if (st === 0 || st === 4 || st === 8 || st === 12) ev.kick = true;
        if (st === 4 || st === 12) ev.snare = trackCfg.snareStyle;
        if (st % 2 === 0) ev.hat = st % 4 === 2 ? 'open' : 'closed';
        else ev.hat = 'ghost';
      } else if (spec.drumStyle === 'baroque_2a03') {
        if (st === 0 || st === 6 || st === 8 || st === 14) ev.kick = true;
        if (st === 4 || st === 12) ev.snare = 'tight';
        ev.hat = st % 4 === 2 ? 'open' : st % 2 === 0 ? 'closed' : 'ghost';
      } else {
        if (st === 0 || st === 7 || st === 10) ev.kick = true;
        if (st === 4 || st === 12) ev.snare = 'tight';
        if (st % 2 === 0) ev.hat = st === 14 ? 'open' : 'closed';
      }
      // 小節 4 尾拍固定過門鼓花（bar === 3, steps 12..15）
      if (b === 3 && st >= 12) {
        if (st === 12) {
          ev.snare = trackCfg.snareStyle;
          ev.tom = 'hi';
        } else if (st === 13) {
          ev.tom = 'hi';
        } else if (st === 14) {
          ev.tom = 'mid';
        } else if (st === 15) {
          ev.tom = 'lo';
        }
      }
      if (ev.kick || ev.snare || ev.hat || ev.tom) {
        drums[idx] = ev;
      }
    }
  }

  return { lead, counterLead, bass, brass, chords, voc, arp, drums };
}

function compileTrack(
  meta: Pick<
    TrackPattern,
    'bpm' | 'swing' | 'pumpDepth' | 'bassDriveAmt' | 'snareStyle' | 'chordStyle' | 'leadWave' | 'arpMode'
  >,
  sections: readonly [SectionBuildSpec, SectionBuildSpec, SectionBuildSpec, SectionBuildSpec],
): TrackPattern {
  const lead: (LeadEvent | null)[] = [];
  const counterLead: (LeadEvent | null)[] = [];
  const bass: (BassEvent | null)[] = [];
  const brass: (BrassEvent | null)[] = [];
  const chords: (ChordEvent | null)[] = [];
  const voc: (VocEvent | null)[] = [];
  const arp: (ArpEvent | null)[] = [];
  const drums: (DrumEvent | null)[] = [];

  for (const sec of sections) {
    const built = buildSectionArrays(sec, meta);
    lead.push(...built.lead);
    counterLead.push(...built.counterLead);
    bass.push(...built.bass);
    brass.push(...built.brass);
    chords.push(...built.chords);
    voc.push(...built.voc);
    arp.push(...built.arp);
    drums.push(...built.drums);
  }
  return { ...meta, lead, counterLead, bass, brass, chords, voc, arp, drums };
}

// ============================================================================
// 共享 Bass Groove 律動模板（Dirty Funk / Disco Octave / Baroque）
// ============================================================================

const BASS_NOON_LAZY: readonly BassTemplateStep[] = [
  [0, 0, 'root'],
  [3, 0, 'ghost'],
  [6, 7, 'slap'],
  [8, 12, 'slap'],
  [10, 0, 'root'],
  [13, 10, 'ghost'],
  [14, 7, 'slide', 5],
];

const BASS_FUNK_SLAP: readonly BassTemplateStep[] = [
  [0, 0, 'root'],
  [2, 12, 'slap'],
  [3, 0, 'ghost'],
  [5, 7, 'root'],
  [6, 12, 'slap'],
  [8, 0, 'root'],
  [10, 10, 'slap'],
  [11, 0, 'ghost'],
  [13, 7, 'root'],
  [14, 12, 'slide', 10],
];

const BASS_DISCO_OCTAVE: readonly BassTemplateStep[] = [
  [0, 0, 'root'],
  [2, 12, 'slap'],
  [4, 0, 'root'],
  [6, 12, 'slap'],
  [8, 0, 'root'],
  [10, 12, 'slap'],
  [12, 0, 'root'],
  [14, 10, 'slide', 7],
  [15, 12, 'ghost'],
];

const BASS_GALLOP_2A03: readonly BassTemplateStep[] = [
  [0, 0, 'root'],
  [2, 12, 'root'],
  [3, 7, 'ghost'],
  [4, 0, 'root'],
  [6, 12, 'root'],
  [8, 0, 'root'],
  [10, 7, 'root'],
  [12, 0, 'root'],
  [14, 12, 'root'],
  [15, 7, 'ghost'],
];

// ============================================================================
// CARTRIDGE 1: 灣岸 '84（BAYSHORE NOON '84 — City Pop × Synthwave × Cobra Brass）
// 調性：Eb Major / C Minor（含 Mayonaka no Door 標誌性 IVmaj7 -> ivm6 和聲）
// ============================================================================

const EB_CHORDS = {
  Abmaj9: [56, 60, 63, 67, 70],
  Abm6: [56, 59, 63, 65],
  G7b9: [55, 59, 62, 65, 68],
  Cm9: [58, 62, 63, 67],
  Bbm9: [56, 60, 61, 65],
  Eb13: [58, 63, 65, 69],
  Fm9: [56, 60, 63, 67],
  Bb13sus: [56, 60, 63, 68],
  Ebmaj9: [58, 62, 63, 67],
  Gm7: [58, 62, 65, 67],
  C7b9: [55, 58, 61, 64],
  Dm7b5: [56, 60, 62, 65],
} as const;

const NOON_HWY_TRACKS: Record<BgmTrackId, TrackPattern> = {
  // 1. 待機：正午灣岸慵懶巡航（98 BPM / 15% Swing）
  desk: compileTrack(
    {
      bpm: 98,
      swing: 0.15,
      pumpDepth: 0.78,
      bassDriveAmt: 0.9,
      snareStyle: 'gated',
      chordStyle: 'rhodes',
      leadWave: 'p25',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.G7b9, 15],
          [2, EB_CHORDS.Cm9, 15],
          [3, EB_CHORDS.Eb13, 15],
        ],
        bassRoots: [44, 43, 36, 39],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 79, 3, 77], [4, 75, 2], [7, 74, 3], [12, 72, 4],
          [18, 74, 2], [22, 75, 4], [28, 79, 3],
          [34, 82, 4, 79], [40, 79, 2], [44, 77, 4],
          [50, 75, 3], [54, 74, 2], [58, 72, 5],
        ],
        brass: [
          [14, [67, 70, 75], 2], [30, [68, 71, 74], 2, true], [60, [67, 70, 74], 3],
        ],
        arpPattern: 'syncopated',
        drumStyle: 'city_cruise',
      },
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.G7b9, 15],
          [2, EB_CHORDS.Cm9, 15],
          [3, EB_CHORDS.Bbm9, 7],
        ],
        halfBarChords: [[3, 8, EB_CHORDS.Eb13, 7]],
        bassRoots: [44, 44, 43, 43, 36, 36, 46, 39],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 82, 3, 79], [4, 79, 2], [8, 77, 3], [12, 75, 4],
          [18, 77, 2], [22, 79, 3], [27, 83, 4],
          [32, 82, 4], [38, 79, 3], [43, 75, 4],
          [50, 77, 3], [55, 79, 3], [60, 75, 3],
        ],
        counterLead: [[16, 86, 4], [32, 87, 4], [48, 86, 4]],
        brass: [[28, [67, 71, 77], 3, true], [56, [68, 72, 75], 4]],
        arpPattern: 'syncopated',
        drumStyle: 'city_cruise',
      },
      // Section B: Stay With Me 惆悵感核心橋段（Abmaj7 -> Abm6 -> Gm7 -> C7b9）
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.Abm6, 15],
          [2, EB_CHORDS.Gm7, 15],
          [3, EB_CHORDS.C7b9, 15],
        ],
        bassRoots: [44, 44, 43, 36],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 84, 5, 82], [6, 82, 3], [10, 79, 5],
          [16, 83, 5], [22, 80, 3], [26, 77, 5],
          [32, 82, 4, 79], [38, 79, 3], [43, 75, 4],
          [48, 79, 4], [54, 76, 4], [59, 73, 4],
        ],
        counterLead: [[0, 87, 6], [16, 87, 6], [32, 86, 6], [48, 85, 6]],
        brass: [[12, [68, 72, 75], 3], [28, [68, 71, 75], 3, true], [60, [67, 70, 76], 3]],
        arpPattern: 'up4',
        drumStyle: 'city_cruise',
      },
      // TURN: Fm9 -> Bb13sus4 -> Ebmaj9 -> G7b9
      {
        chords: [
          [0, EB_CHORDS.Fm9, 15],
          [1, EB_CHORDS.Bb13sus, 15],
          [2, EB_CHORDS.Ebmaj9, 15],
          [3, EB_CHORDS.G7b9, 15],
        ],
        bassRoots: [41, 46, 39, 43],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 79, 4], [6, 77, 3], [10, 75, 4],
          [16, 77, 5, 75], [24, 75, 4],
          [32, 79, 6], [40, 77, 3], [44, 75, 3],
          [48, 74, 4], [54, 75, 3], [58, 77, 4],
        ],
        brass: [[28, [68, 72, 77], 3, true], [48, [67, 71, 74], 4]],
        arpPattern: 'syncopated',
        drumStyle: 'city_cruise',
      },
    ],
  ),

  // 2. 研究員蒐證：熱浪雷達（108 BPM / 11% Swing）
  research: compileTrack(
    {
      bpm: 108,
      swing: 0.11,
      pumpDepth: 0.72,
      bassDriveAmt: 1.05,
      snareStyle: 'gated',
      chordStyle: 'clav',
      leadWave: 'p12',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, EB_CHORDS.Cm9, 15],
          [1, EB_CHORDS.Fm9, 15],
          [2, EB_CHORDS.Dm7b5, 15],
          [3, EB_CHORDS.G7b9, 15],
        ],
        bassRoots: [36, 41, 38, 43],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 79, 2], [3, 82, 2], [6, 79, 2], [10, 75, 3],
          [16, 77, 2], [19, 80, 2], [22, 77, 2], [26, 74, 3],
          [32, 75, 2], [35, 77, 2], [38, 79, 3], [44, 77, 2],
          [48, 74, 3], [54, 75, 2], [58, 79, 3],
        ],
        brass: [
          [6, [67, 70, 75], 2, true], [22, [68, 72, 77], 2], [38, [65, 68, 74], 2], [54, [67, 71, 77], 3, true],
        ],
        arpPattern: 'ticker16',
        drumStyle: 'city_funk',
      },
      {
        chords: [
          [0, EB_CHORDS.Cm9, 15],
          [1, EB_CHORDS.Fm9, 15],
          [2, EB_CHORDS.Abmaj9, 15],
          [3, EB_CHORDS.G7b9, 15],
        ],
        bassRoots: [36, 41, 44, 43],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 84, 2, 82], [4, 82, 2], [8, 79, 2], [12, 77, 3],
          [16, 80, 2], [20, 79, 2], [24, 77, 2], [28, 75, 3],
          [32, 79, 3], [37, 82, 2], [42, 84, 3],
          [48, 83, 4], [54, 79, 3], [59, 77, 3],
        ],
        counterLead: [[0, 87, 3], [16, 89, 3], [32, 91, 4], [48, 89, 4]],
        brass: [[12, [70, 74, 79], 2], [44, [68, 72, 75], 2, true], [60, [67, 71, 74], 2]],
        arpPattern: 'ticker16',
        drumStyle: 'city_funk',
      },
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.Abm6, 15],
          [2, EB_CHORDS.Cm9, 15],
          [3, EB_CHORDS.C7b9, 15],
        ],
        bassRoots: [44, 44, 36, 36],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 82, 4], [6, 79, 2], [10, 75, 4],
          [16, 80, 4], [22, 77, 2], [26, 75, 4],
          [32, 79, 3], [36, 82, 3], [42, 84, 4],
          [48, 82, 4], [54, 79, 3], [59, 76, 3],
        ],
        brass: [[28, [68, 71, 75], 3, true], [56, [67, 70, 76], 4]],
        arpPattern: 'syncopated',
        drumStyle: 'city_funk',
      },
      {
        chords: [
          [0, EB_CHORDS.Fm9, 15],
          [1, EB_CHORDS.Bb13sus, 15],
          [2, EB_CHORDS.Dm7b5, 15],
          [3, EB_CHORDS.G7b9, 15],
        ],
        bassRoots: [41, 46, 38, 43],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 77, 3], [4, 80, 3], [8, 84, 4],
          [16, 82, 4], [22, 79, 3], [27, 77, 3],
          [32, 75, 3], [37, 77, 3], [42, 79, 4],
          [48, 83, 4], [54, 79, 3], [59, 74, 3],
        ],
        brass: [[14, [68, 72, 77], 2], [30, [68, 72, 75], 2], [58, [67, 71, 77], 4, true]],
        arpPattern: 'ticker16',
        drumStyle: 'city_funk',
      },
    ],
  ),

  // 3. 平行分析：灣岸追擊（118 BPM / 8% Swing — Cobra Brass × 髒 Slap Bass × 高張力加速）
  debate: compileTrack(
    {
      bpm: 118,
      swing: 0.08,
      pumpDepth: 0.65,
      bassDriveAmt: 1.15,
      snareStyle: 'gated',
      chordStyle: 'rhodes',
      leadWave: 'p25',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.G7b9, 15],
          [2, EB_CHORDS.Cm9, 15],
          [3, EB_CHORDS.Eb13, 15],
        ],
        bassRoots: [44, 43, 36, 39],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 79, 2], [3, 82, 2], [6, 84, 4, 82], [12, 82, 3],
          [16, 83, 3], [20, 79, 2], [24, 77, 3], [28, 75, 3],
          [32, 79, 3, 77], [36, 82, 2], [40, 84, 3], [44, 87, 3],
          [48, 86, 4], [54, 84, 2], [58, 82, 4],
        ],
        counterLead: [[0, 91, 3], [16, 89, 3], [32, 91, 3], [48, 94, 4]],
        brass: [
          [0, [68, 72, 75], 3, true],
          [10, [68, 72, 75], 2],
          [16, [67, 71, 77], 3, true],
          [28, [67, 71, 74], 2],
          [32, [67, 70, 75], 3, true],
          [46, [67, 70, 74], 2],
          [54, [69, 73, 77], 4, true],
        ],
        arpPattern: 'ticker16',
        drumStyle: 'city_drive',
      },
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.G7b9, 15],
          [2, EB_CHORDS.Cm9, 15],
          [3, EB_CHORDS.Bb13sus, 15],
        ],
        bassRoots: [44, 43, 36, 46],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 84, 3, 82], [4, 82, 2], [8, 79, 3], [12, 82, 3],
          [16, 83, 3], [20, 86, 3], [24, 83, 2], [28, 79, 3],
          [32, 84, 4, 82], [38, 82, 2], [42, 79, 3], [46, 77, 2],
          [48, 80, 3], [52, 82, 3], [56, 84, 5],
        ],
        counterLead: [[8, 91, 4], [24, 89, 4], [40, 91, 4], [56, 92, 5]],
        brass: [
          [6, [70, 74, 79], 2],
          [14, [71, 74, 79], 2, true],
          [30, [67, 71, 77], 2],
          [44, [67, 70, 75], 2],
          [56, [68, 72, 77], 4, true],
        ],
        arpPattern: 'ticker16',
        drumStyle: 'city_drive',
      },
      // Section B: 副歌推進（Abmaj7 -> Abm6 -> Gm7 -> C7b9）
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.Abm6, 15],
          [2, EB_CHORDS.Gm7, 15],
          [3, EB_CHORDS.C7b9, 15],
        ],
        bassRoots: [44, 44, 43, 36],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 87, 4, 84], [6, 84, 2], [10, 82, 4],
          [16, 87, 4], [22, 83, 2], [26, 80, 4],
          [32, 86, 4, 84], [38, 82, 2], [42, 79, 4],
          [48, 85, 4], [54, 82, 3], [58, 79, 4],
        ],
        counterLead: [[0, 91, 4], [16, 91, 4], [32, 91, 4], [48, 88, 4]],
        brass: [
          [0, [68, 72, 79], 4, true],
          [16, [68, 71, 77], 4, true],
          [32, [67, 70, 74], 4],
          [48, [67, 70, 76], 4, true],
        ],
        arpPattern: 'up4',
        drumStyle: 'city_drive',
      },
      // TURN: Fm9 -> Bb13sus4 -> Cm9 -> G7b9
      {
        chords: [
          [0, EB_CHORDS.Fm9, 15],
          [1, EB_CHORDS.Bb13sus, 15],
          [2, EB_CHORDS.Cm9, 15],
          [3, EB_CHORDS.G7b9, 15],
        ],
        bassRoots: [41, 46, 36, 43],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 84, 3], [4, 82, 3], [8, 80, 3], [12, 79, 3],
          [16, 82, 4, 80], [22, 79, 3], [27, 77, 3],
          [32, 79, 3], [36, 82, 3], [40, 84, 4],
          [48, 86, 4], [54, 83, 3], [58, 79, 4],
        ],
        brass: [
          [12, [68, 72, 77], 3],
          [28, [68, 72, 75], 3, true],
          [44, [67, 70, 75], 2],
          [56, [67, 71, 77], 5, true],
        ],
        arpPattern: 'ticker16',
        drumStyle: 'city_drive',
      },
    ],
  ),

  // 4. 主持人總結：跨海大橋夕照（104 BPM / 13% Swing）
  summary: compileTrack(
    {
      bpm: 104,
      swing: 0.13,
      pumpDepth: 0.74,
      bassDriveAmt: 0.85,
      snareStyle: 'gated',
      chordStyle: 'rhodes',
      leadWave: 'p50',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.Gm7, 15],
          [2, EB_CHORDS.Fm9, 15],
          [3, EB_CHORDS.Ebmaj9, 15],
        ],
        bassRoots: [44, 43, 41, 39],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 84, 4, 82], [6, 82, 3], [10, 79, 4],
          [16, 82, 4], [22, 79, 3], [26, 77, 4],
          [32, 79, 4, 77], [38, 77, 3], [42, 75, 4],
          [48, 79, 6], [56, 82, 4],
        ],
        counterLead: [[0, 87, 4], [16, 86, 4], [32, 84, 4], [48, 87, 6]],
        brass: [[12, [68, 72, 75], 3], [28, [67, 70, 74], 3], [48, [67, 70, 74], 6, true]],
        arpPattern: 'up4',
        drumStyle: 'city_cruise',
      },
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.Gm7, 15],
          [2, EB_CHORDS.Fm9, 15],
          [3, EB_CHORDS.Bb13sus, 15],
        ],
        bassRoots: [44, 43, 41, 46],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 87, 4, 84], [6, 84, 3], [10, 82, 4],
          [16, 86, 4], [22, 82, 3], [26, 79, 4],
          [32, 84, 4], [38, 80, 3], [42, 77, 4],
          [48, 82, 6, 80], [58, 84, 4],
        ],
        brass: [[28, [67, 70, 74], 3], [48, [68, 72, 77], 6, true]],
        arpPattern: 'up4',
        drumStyle: 'city_cruise',
      },
      {
        chords: [
          [0, EB_CHORDS.Abmaj9, 15],
          [1, EB_CHORDS.Abm6, 15],
          [2, EB_CHORDS.Gm7, 15],
          [3, EB_CHORDS.C7b9, 15],
        ],
        bassRoots: [44, 44, 43, 36],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 84, 5], [6, 82, 3], [10, 79, 4],
          [16, 83, 5], [22, 80, 3], [26, 77, 4],
          [32, 82, 4], [38, 79, 3], [42, 75, 4],
          [48, 79, 4], [54, 76, 4], [59, 75, 4],
        ],
        counterLead: [[0, 87, 5], [16, 87, 5], [32, 86, 5], [48, 85, 5]],
        brass: [[12, [68, 72, 75], 3], [28, [68, 71, 75], 3, true], [58, [67, 70, 76], 4]],
        arpPattern: 'up4',
        drumStyle: 'city_cruise',
      },
      {
        chords: [
          [0, EB_CHORDS.Fm9, 15],
          [1, EB_CHORDS.Bb13sus, 15],
          [2, EB_CHORDS.Ebmaj9, 15],
          [3, EB_CHORDS.Eb13, 15],
        ],
        bassRoots: [41, 46, 39, 39],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 80, 4], [6, 79, 3], [10, 77, 4],
          [16, 79, 4, 77], [22, 77, 3], [26, 75, 4],
          [32, 79, 8], [44, 82, 3],
          [48, 84, 4], [54, 82, 3], [58, 79, 4],
        ],
        brass: [[28, [68, 72, 77], 3], [32, [67, 70, 74], 6, true], [56, [69, 73, 77], 4]],
        arpPattern: 'syncopated',
        drumStyle: 'city_cruise',
      },
    ],
  ),
};

// ============================================================================
// CARTRIDGE 2: 華爾街（WALL ST. '87 × DAFT PUNK — 冷冽金融合成 × 法式 Filter-House）
// 調性：F# Minor / A Major（重 Sidechain 泵浦 + Talkbox VOC + Ticker Arp）
// ============================================================================

const FSM_CHORDS = {
  Fsm9: [57, 61, 64, 68],
  Bm9: [57, 61, 62, 66],
  Dmaj9: [57, 61, 64, 66],
  Csus: [59, 61, 66, 68],
  Cs7b9: [59, 61, 65, 68],
  Emaj9: [59, 63, 66, 68],
  Aadd9: [57, 61, 64, 69],
  Csm7: [59, 62, 64, 68],
} as const;

const WALL_ST_TRACKS: Record<BgmTrackId, TrackPattern> = {
  desk: compileTrack(
    {
      bpm: 102,
      swing: 0.06,
      pumpDepth: 0.62,
      bassDriveAmt: 1.05,
      snareStyle: 'gated',
      chordStyle: 'pad',
      leadWave: 'vrc6',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, FSM_CHORDS.Fsm9, 14],
          [1, FSM_CHORDS.Bm9, 14],
          [2, FSM_CHORDS.Dmaj9, 14],
          [3, FSM_CHORDS.Cs7b9, 14],
        ],
        bassRoots: [42, 47, 38, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 78, 3], [6, 81, 3], [12, 80, 3],
          [16, 78, 4], [24, 76, 3],
          [32, 78, 3], [38, 81, 3], [44, 83, 3],
          [48, 80, 5], [58, 76, 4],
        ],
        voc: [
          [2, 69, 4, 'AO'], [18, 73, 4, 'EA'], [34, 74, 4, 'WAH', 73], [50, 73, 5, 'AO'],
        ],
        brass: [[14, [69, 73, 76], 2], [46, [69, 73, 78], 2, true]],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Fsm9, 14],
          [1, FSM_CHORDS.Bm9, 14],
          [2, FSM_CHORDS.Emaj9, 14],
          [3, FSM_CHORDS.Csus, 14],
        ],
        bassRoots: [42, 47, 40, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 81, 3], [6, 85, 3], [12, 83, 3],
          [16, 81, 4], [24, 78, 4],
          [32, 80, 3], [38, 83, 3], [44, 81, 3],
          [48, 80, 6], [58, 78, 4],
        ],
        voc: [[8, 73, 4, 'EA'], [26, 74, 4, 'WAH'], [40, 76, 4, 'AO'], [56, 73, 4, 'EA']],
        brass: [[30, [71, 75, 80], 2], [60, [68, 73, 78], 3, true]],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Dmaj9, 14],
          [1, FSM_CHORDS.Emaj9, 14],
          [2, FSM_CHORDS.Csm7, 14],
          [3, FSM_CHORDS.Fsm9, 14],
        ],
        bassRoots: [38, 40, 37, 42],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 85, 4], [6, 83, 3], [10, 81, 4],
          [16, 83, 4], [22, 81, 3], [26, 80, 4],
          [32, 81, 4], [38, 80, 3], [42, 76, 4],
          [48, 78, 6], [56, 81, 4],
        ],
        counterLead: [[0, 90, 4], [16, 92, 4], [32, 88, 4], [48, 90, 5]],
        voc: [[0, 74, 5, 'WAH'], [16, 76, 5, 'EA'], [32, 73, 5, 'AO'], [48, 78, 6, 'WAH']],
        arpPattern: 'up4',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Bm9, 14],
          [1, FSM_CHORDS.Emaj9, 14],
          [2, FSM_CHORDS.Aadd9, 14],
          [3, FSM_CHORDS.Cs7b9, 14],
        ],
        bassRoots: [47, 40, 45, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 81, 3], [6, 78, 3], [12, 81, 3],
          [16, 80, 4], [24, 76, 3],
          [32, 81, 4], [38, 85, 3], [44, 83, 3],
          [48, 80, 5], [56, 77, 4],
        ],
        brass: [[28, [71, 75, 78], 3], [56, [68, 73, 77], 4, true]],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
    ],
  ),

  research: compileTrack(
    {
      bpm: 114,
      swing: 0.05,
      pumpDepth: 0.6,
      bassDriveAmt: 1.1,
      snareStyle: 'tight',
      chordStyle: 'clav',
      leadWave: 'p12',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, FSM_CHORDS.Fsm9, 12],
          [1, FSM_CHORDS.Csus, 12],
          [2, FSM_CHORDS.Bm9, 12],
          [3, FSM_CHORDS.Cs7b9, 12],
        ],
        bassRoots: [42, 37, 47, 37],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 78, 2], [4, 81, 2], [8, 85, 2], [12, 81, 2],
          [16, 80, 2], [20, 83, 2], [24, 80, 2], [28, 78, 2],
          [32, 74, 2], [36, 78, 2], [40, 81, 2], [44, 78, 2],
          [48, 80, 3], [54, 77, 2], [58, 73, 3],
        ],
        voc: [[2, 73, 3, 'EA'], [18, 71, 3, 'AO'], [34, 74, 3, 'WAH'], [50, 73, 4, 'AO']],
        brass: [[6, [69, 73, 78], 2], [22, [68, 73, 76], 2], [54, [68, 73, 77], 3, true]],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Fsm9, 12],
          [1, FSM_CHORDS.Dmaj9, 12],
          [2, FSM_CHORDS.Emaj9, 12],
          [3, FSM_CHORDS.Cs7b9, 12],
        ],
        bassRoots: [42, 38, 40, 37],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 85, 2], [4, 81, 2], [8, 78, 2], [12, 81, 2],
          [16, 86, 2], [20, 85, 2], [24, 81, 2], [28, 78, 2],
          [32, 83, 2], [36, 80, 2], [40, 76, 2], [44, 80, 2],
          [48, 85, 3], [54, 80, 3], [59, 77, 3],
        ],
        voc: [[10, 74, 4, 'WAH'], [42, 76, 4, 'EA']],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Dmaj9, 12],
          [1, FSM_CHORDS.Bm9, 12],
          [2, FSM_CHORDS.Emaj9, 12],
          [3, FSM_CHORDS.Cs7b9, 12],
        ],
        bassRoots: [38, 47, 40, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 85, 3], [6, 83, 2], [10, 81, 3],
          [16, 86, 3], [22, 83, 2], [26, 81, 3],
          [32, 83, 3], [38, 81, 2], [42, 80, 3],
          [48, 80, 4], [54, 77, 3], [59, 73, 3],
        ],
        voc: [[0, 74, 4, 'AO'], [16, 74, 4, 'WAH'], [32, 76, 4, 'EA'], [48, 73, 4, 'AO']],
        arpPattern: 'up4',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Bm9, 12],
          [1, FSM_CHORDS.Csus, 12],
          [2, FSM_CHORDS.Fsm9, 12],
          [3, FSM_CHORDS.Cs7b9, 12],
        ],
        bassRoots: [47, 37, 42, 37],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 78, 2], [4, 81, 2], [8, 83, 3],
          [16, 85, 3], [22, 83, 2], [26, 80, 3],
          [32, 81, 3], [38, 85, 3], [44, 83, 2],
          [48, 80, 4], [54, 77, 3], [59, 76, 3],
        ],
        brass: [[28, [68, 73, 78], 3], [58, [68, 73, 77], 4, true]],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
    ],
  ),

  debate: compileTrack(
    {
      bpm: 123,
      swing: 0.04,
      pumpDepth: 0.56,
      bassDriveAmt: 1.15,
      snareStyle: 'gated',
      chordStyle: 'pad',
      leadWave: 'vrc6',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, FSM_CHORDS.Fsm9, 14],
          [1, FSM_CHORDS.Bm9, 14],
          [2, FSM_CHORDS.Dmaj9, 14],
          [3, FSM_CHORDS.Cs7b9, 14],
        ],
        bassRoots: [42, 47, 38, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 81, 2], [3, 85, 2], [6, 83, 2], [10, 81, 3],
          [16, 86, 2], [20, 83, 2], [24, 81, 2], [28, 78, 3],
          [32, 85, 2], [36, 81, 2], [40, 78, 2], [44, 81, 3],
          [48, 80, 3], [52, 83, 3], [56, 85, 4],
        ],
        counterLead: [[0, 90, 3], [16, 90, 3], [32, 93, 3], [48, 92, 4]],
        voc: [
          [0, 69, 3, 'WAH'], [8, 73, 3, 'EA'], [16, 74, 3, 'AO'], [24, 73, 3, 'WAH'],
          [32, 74, 4, 'EA'], [48, 73, 5, 'WAH', 71],
        ],
        brass: [
          [0, [69, 73, 78], 3, true],
          [14, [69, 73, 76], 2],
          [30, [71, 74, 78], 2, true],
          [48, [68, 73, 77], 4, true],
        ],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Fsm9, 14],
          [1, FSM_CHORDS.Emaj9, 14],
          [2, FSM_CHORDS.Dmaj9, 14],
          [3, FSM_CHORDS.Csus, 14],
        ],
        bassRoots: [42, 40, 38, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 85, 3], [4, 83, 2], [8, 81, 3], [12, 78, 2],
          [16, 83, 3], [20, 81, 2], [24, 80, 3], [28, 76, 2],
          [32, 81, 3], [36, 85, 3], [40, 86, 3], [44, 85, 2],
          [48, 83, 4], [54, 80, 3], [58, 78, 4],
        ],
        counterLead: [[8, 90, 3], [24, 92, 3], [40, 93, 3], [56, 92, 4]],
        voc: [[4, 73, 4, 'AO'], [20, 76, 4, 'EA'], [36, 74, 4, 'WAH'], [52, 73, 5, 'AO']],
        brass: [[12, [69, 73, 78], 2], [28, [71, 75, 80], 2], [56, [68, 73, 78], 4, true]],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Dmaj9, 14],
          [1, FSM_CHORDS.Emaj9, 14],
          [2, FSM_CHORDS.Csm7, 14],
          [3, FSM_CHORDS.Fsm9, 14],
        ],
        bassRoots: [38, 40, 37, 42],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 86, 4, 85], [6, 85, 2], [10, 81, 4],
          [16, 88, 4, 86], [22, 83, 2], [26, 80, 4],
          [32, 85, 4], [38, 83, 2], [42, 80, 4],
          [48, 81, 4], [54, 85, 3], [58, 88, 4],
        ],
        voc: [[0, 74, 5, 'WAH'], [16, 76, 5, 'EA'], [32, 73, 5, 'AO'], [48, 78, 6, 'WAH']],
        brass: [[0, [69, 74, 78], 4, true], [16, [71, 75, 80], 4, true], [32, [68, 73, 76], 4], [48, [69, 73, 78], 4, true]],
        arpPattern: 'up4',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Bm9, 14],
          [1, FSM_CHORDS.Emaj9, 14],
          [2, FSM_CHORDS.Aadd9, 14],
          [3, FSM_CHORDS.Cs7b9, 14],
        ],
        bassRoots: [47, 40, 45, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 86, 3], [4, 83, 3], [8, 81, 3], [12, 78, 2],
          [16, 83, 3], [20, 80, 3], [24, 76, 3], [28, 80, 2],
          [32, 81, 3], [36, 85, 3], [40, 88, 4],
          [48, 85, 4], [54, 80, 3], [58, 77, 4],
        ],
        voc: [[12, 74, 3, 'EA'], [28, 76, 3, 'AO'], [44, 76, 3, 'WAH'], [56, 73, 5, 'WAH']],
        brass: [[28, [71, 75, 80], 2], [44, [69, 73, 76], 2], [56, [68, 73, 77], 5, true]],
        arpPattern: 'ticker16',
        drumStyle: 'french_house',
      },
    ],
  ),

  summary: compileTrack(
    {
      bpm: 110,
      swing: 0.06,
      pumpDepth: 0.68,
      bassDriveAmt: 0.95,
      snareStyle: 'gated',
      chordStyle: 'rhodes',
      leadWave: 'p50',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, FSM_CHORDS.Dmaj9, 15],
          [1, FSM_CHORDS.Emaj9, 15],
          [2, FSM_CHORDS.Fsm9, 15],
          [3, FSM_CHORDS.Aadd9, 15],
        ],
        bassRoots: [38, 40, 42, 45],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 85, 4], [6, 81, 3], [10, 78, 4],
          [16, 83, 4], [22, 80, 3], [26, 76, 4],
          [32, 81, 4], [38, 85, 3], [42, 88, 4],
          [48, 85, 6], [58, 81, 4],
        ],
        voc: [[0, 74, 4, 'AO'], [16, 76, 4, 'EA'], [32, 78, 4, 'WAH'], [48, 76, 6, 'AO']],
        brass: [[12, [69, 74, 78], 3], [28, [71, 75, 80], 3], [48, [69, 73, 76], 6, true]],
        arpPattern: 'up4',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Dmaj9, 15],
          [1, FSM_CHORDS.Emaj9, 15],
          [2, FSM_CHORDS.Csm7, 15],
          [3, FSM_CHORDS.Fsm9, 15],
        ],
        bassRoots: [38, 40, 37, 42],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 86, 4], [6, 85, 3], [10, 81, 4],
          [16, 88, 4], [22, 83, 3], [26, 80, 4],
          [32, 85, 4], [38, 83, 3], [42, 80, 4],
          [48, 81, 6], [58, 85, 4],
        ],
        counterLead: [[0, 90, 4], [16, 92, 4], [32, 88, 4], [48, 90, 6]],
        arpPattern: 'up4',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Bm9, 15],
          [1, FSM_CHORDS.Cs7b9, 15],
          [2, FSM_CHORDS.Fsm9, 15],
          [3, FSM_CHORDS.Emaj9, 15],
        ],
        bassRoots: [47, 37, 42, 40],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 81, 4], [6, 78, 3], [10, 74, 4],
          [16, 80, 4], [22, 77, 3], [26, 73, 4],
          [32, 78, 4], [38, 81, 3], [42, 85, 4],
          [48, 83, 6], [58, 80, 4],
        ],
        voc: [[0, 71, 4, 'WAH'], [16, 73, 4, 'AO'], [32, 78, 4, 'EA'], [48, 76, 6, 'WAH']],
        arpPattern: 'syncopated',
        drumStyle: 'french_house',
      },
      {
        chords: [
          [0, FSM_CHORDS.Dmaj9, 15],
          [1, FSM_CHORDS.Csus, 15],
          [2, FSM_CHORDS.Aadd9, 15],
          [3, FSM_CHORDS.Cs7b9, 15],
        ],
        bassRoots: [38, 37, 45, 37],
        bassPattern: BASS_DISCO_OCTAVE,
        lead: [
          [0, 81, 4], [6, 85, 3], [10, 86, 4],
          [16, 85, 4], [22, 83, 3], [26, 80, 4],
          [32, 81, 8], [44, 85, 3],
          [48, 83, 4], [54, 80, 3], [58, 77, 4],
        ],
        brass: [[28, [68, 73, 78], 3], [32, [69, 73, 76], 6, true], [56, [68, 73, 77], 4]],
        arpPattern: 'up4',
        drumStyle: 'french_house',
      },
    ],
  ),
};

// ============================================================================
// CARTRIDGE 3: 詰問席（COURT PURSUIT — 逆轉裁判 × Capcom 2A03 巴洛克追擊）
// 調性：C Harmonic Minor（0% Swing 精準節拍 + 50Hz 晶片和弦顫音 + 雙聲部對位）
// ============================================================================

const CM_CHORDS = {
  Cm: [60, 63, 67],
  Abmaj7: [56, 60, 63, 67],
  Fm6: [56, 60, 62, 65],
  G7b9: [59, 62, 65, 68],
  Dm7b5: [56, 60, 62, 65],
  Ebmaj7: [58, 62, 63, 67],
  Bb: [58, 62, 65],
} as const;

const ACE_COURT_TRACKS: Record<BgmTrackId, TrackPattern> = {
  desk: compileTrack(
    {
      bpm: 96,
      swing: 0,
      pumpDepth: 0.85,
      bassDriveAmt: 0.8,
      snareStyle: 'tight',
      chordStyle: 'clav',
      leadWave: 'p25',
      arpMode: 'chip50hz',
    },
    [
      {
        chords: [
          [0, CM_CHORDS.Cm, 12],
          [1, CM_CHORDS.Fm6, 12],
          [2, CM_CHORDS.Dm7b5, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [36, 41, 38, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 72, 3], [4, 75, 3], [8, 79, 4], [14, 77, 2],
          [16, 77, 3], [20, 75, 3], [24, 74, 4], [30, 72, 2],
          [32, 74, 3], [36, 77, 3], [40, 80, 4], [46, 79, 2],
          [48, 79, 4], [54, 74, 3], [59, 71, 4],
        ],
        counterLead: [[0, 67, 4], [16, 68, 4], [32, 68, 4], [48, 67, 4]],
        brass: [[14, [67, 72, 75], 2], [58, [67, 71, 74], 4, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Cm, 12],
          [1, CM_CHORDS.Abmaj7, 12],
          [2, CM_CHORDS.Fm6, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [36, 44, 41, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 79, 2], [2, 80, 2], [4, 79, 2], [8, 75, 4],
          [16, 80, 2], [18, 82, 2], [20, 80, 2], [24, 77, 4],
          [32, 77, 3], [36, 79, 3], [40, 80, 4],
          [48, 83, 4], [54, 79, 3], [58, 74, 4],
        ],
        counterLead: [[0, 72, 4], [16, 75, 4], [32, 74, 4], [48, 74, 4]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Abmaj7, 12],
          [1, CM_CHORDS.Bb, 12],
          [2, CM_CHORDS.Ebmaj7, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [44, 46, 39, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 84, 4], [6, 82, 3], [10, 80, 4],
          [16, 82, 4], [22, 80, 3], [26, 79, 4],
          [32, 79, 4], [38, 77, 3], [42, 75, 4],
          [48, 79, 4], [54, 74, 3], [58, 71, 4],
        ],
        brass: [[12, [68, 72, 75], 3], [28, [70, 74, 77], 3], [58, [67, 71, 77], 4, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Fm6, 12],
          [1, CM_CHORDS.Cm, 12],
          [2, CM_CHORDS.Dm7b5, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [41, 36, 38, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 80, 3], [4, 77, 3], [8, 75, 4],
          [16, 79, 3], [20, 75, 3], [24, 72, 4],
          [32, 74, 3], [36, 77, 3], [40, 80, 4],
          [48, 83, 4], [54, 79, 3], [58, 74, 4],
        ],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
    ],
  ),

  research: compileTrack(
    {
      bpm: 112,
      swing: 0,
      pumpDepth: 0.82,
      bassDriveAmt: 0.9,
      snareStyle: 'tight',
      chordStyle: 'clav',
      leadWave: 'p12',
      arpMode: 'chip50hz',
    },
    [
      {
        chords: [
          [0, CM_CHORDS.Cm, 10],
          [1, CM_CHORDS.G7b9, 10],
          [2, CM_CHORDS.Abmaj7, 10],
          [3, CM_CHORDS.G7b9, 10],
        ],
        bassRoots: [36, 43, 44, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 72, 2], [2, 75, 2], [4, 79, 2], [8, 75, 2], [12, 79, 2],
          [16, 74, 2], [18, 77, 2], [20, 83, 2], [24, 79, 2], [28, 74, 2],
          [32, 75, 2], [34, 79, 2], [36, 84, 2], [40, 80, 2], [44, 79, 2],
          [48, 83, 3], [52, 79, 2], [56, 77, 2], [60, 74, 3],
        ],
        brass: [[14, [67, 72, 75], 2], [46, [68, 72, 75], 2], [58, [67, 71, 77], 3, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Cm, 10],
          [1, CM_CHORDS.Fm6, 10],
          [2, CM_CHORDS.Dm7b5, 10],
          [3, CM_CHORDS.G7b9, 10],
        ],
        bassRoots: [36, 41, 38, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 84, 2], [3, 82, 2], [6, 80, 2], [10, 79, 3],
          [16, 80, 2], [19, 79, 2], [22, 77, 2], [26, 75, 3],
          [32, 77, 2], [35, 75, 2], [38, 74, 2], [42, 72, 3],
          [48, 74, 3], [52, 77, 2], [56, 83, 4],
        ],
        counterLead: [[0, 75, 4], [16, 72, 4], [32, 68, 4], [48, 71, 4]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Abmaj7, 10],
          [1, CM_CHORDS.Ebmaj7, 10],
          [2, CM_CHORDS.Fm6, 10],
          [3, CM_CHORDS.G7b9, 10],
        ],
        bassRoots: [44, 39, 41, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 80, 3], [4, 84, 3], [8, 87, 4],
          [16, 86, 3], [20, 82, 3], [24, 79, 4],
          [32, 80, 3], [36, 77, 3], [40, 74, 4],
          [48, 79, 4], [54, 74, 3], [58, 71, 4],
        ],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Dm7b5, 10],
          [1, CM_CHORDS.G7b9, 10],
          [2, CM_CHORDS.Cm, 10],
          [3, CM_CHORDS.G7b9, 10],
        ],
        bassRoots: [38, 43, 36, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 77, 2], [3, 80, 2], [6, 84, 3],
          [16, 83, 2], [19, 79, 2], [22, 74, 3],
          [32, 79, 3], [36, 75, 3], [40, 72, 4],
          [48, 79, 4], [54, 83, 3], [58, 86, 4],
        ],
        brass: [[56, [67, 71, 77], 5, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
    ],
  ),

  // 3. 追求コーナー！高速對位追擊（132 BPM）
  debate: compileTrack(
    {
      bpm: 132,
      swing: 0,
      pumpDepth: 0.78,
      bassDriveAmt: 1.0,
      snareStyle: 'tight',
      chordStyle: 'clav',
      leadWave: 'vrc6',
      arpMode: 'chip50hz',
    },
    [
      {
        chords: [
          [0, CM_CHORDS.Cm, 12],
          [1, CM_CHORDS.Abmaj7, 12],
          [2, CM_CHORDS.Fm6, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [36, 44, 41, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 79, 2], [2, 84, 2], [4, 87, 2], [8, 84, 2], [10, 82, 2], [12, 84, 3],
          [16, 80, 2], [18, 84, 2], [20, 87, 2], [24, 84, 2], [26, 80, 2], [28, 79, 3],
          [32, 77, 2], [34, 80, 2], [36, 84, 2], [40, 86, 2], [42, 84, 2], [44, 80, 3],
          [48, 83, 3], [52, 79, 2], [56, 83, 3], [60, 86, 3],
        ],
        counterLead: [[0, 72, 3], [8, 75, 3], [16, 75, 3], [24, 72, 3], [32, 74, 3], [40, 77, 3], [48, 74, 3], [56, 79, 3]],
        brass: [[0, [67, 72, 75], 3, true], [16, [68, 72, 75], 3, true], [32, [68, 72, 77], 3], [48, [67, 71, 77], 4, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Cm, 12],
          [1, CM_CHORDS.Bb, 12],
          [2, CM_CHORDS.Abmaj7, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [36, 46, 44, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 84, 2], [2, 86, 2], [4, 87, 3], [8, 84, 2], [12, 79, 3],
          [16, 82, 2], [18, 84, 2], [20, 86, 3], [24, 82, 2], [28, 77, 3],
          [32, 80, 2], [34, 82, 2], [36, 84, 3], [40, 87, 2], [44, 84, 3],
          [48, 86, 4], [54, 83, 3], [58, 79, 4],
        ],
        counterLead: [[0, 75, 4], [16, 74, 4], [32, 75, 4], [48, 74, 4]],
        brass: [[12, [67, 72, 75], 2], [28, [70, 74, 77], 2], [44, [68, 72, 75], 2], [56, [67, 71, 77], 4, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Abmaj7, 12],
          [1, CM_CHORDS.Bb, 12],
          [2, CM_CHORDS.Cm, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [44, 46, 36, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 87, 4], [6, 84, 2], [10, 82, 4],
          [16, 86, 4], [22, 82, 2], [26, 79, 4],
          [32, 84, 4], [38, 82, 2], [42, 79, 4],
          [48, 83, 4], [54, 86, 3], [58, 89, 4],
        ],
        counterLead: [[0, 79, 4], [16, 77, 4], [32, 75, 4], [48, 79, 4]],
        brass: [[0, [68, 72, 79], 3, true], [16, [70, 74, 77], 3, true], [32, [67, 72, 75], 3], [48, [67, 71, 77], 4, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Dm7b5, 12],
          [1, CM_CHORDS.G7b9, 12],
          [2, CM_CHORDS.Abmaj7, 12],
          [3, CM_CHORDS.G7b9, 12],
        ],
        bassRoots: [38, 43, 44, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 80, 2], [2, 84, 2], [4, 86, 3], [10, 80, 3],
          [16, 83, 2], [18, 86, 2], [20, 89, 3], [26, 83, 3],
          [32, 87, 3], [36, 84, 3], [40, 80, 3], [44, 79, 3],
          [48, 83, 4], [54, 79, 3], [58, 74, 4],
        ],
        brass: [[56, [67, 71, 77], 5, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
    ],
  ),

  summary: compileTrack(
    {
      bpm: 106,
      swing: 0,
      pumpDepth: 0.8,
      bassDriveAmt: 0.85,
      snareStyle: 'gated',
      chordStyle: 'rhodes',
      leadWave: 'p50',
      arpMode: 'chip50hz',
    },
    [
      {
        chords: [
          [0, CM_CHORDS.Abmaj7, 15],
          [1, CM_CHORDS.Bb, 15],
          [2, CM_CHORDS.Ebmaj7, 15],
          [3, CM_CHORDS.Cm, 15],
        ],
        bassRoots: [44, 46, 39, 36],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 84, 4], [6, 82, 3], [10, 80, 4],
          [16, 82, 4], [22, 80, 3], [26, 79, 4],
          [32, 87, 6], [42, 84, 4],
          [48, 82, 4], [54, 79, 4], [59, 75, 4],
        ],
        brass: [[0, [68, 72, 75], 4], [16, [70, 74, 77], 4], [32, [67, 70, 75], 6, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Fm6, 15],
          [1, CM_CHORDS.Bb, 15],
          [2, CM_CHORDS.Ebmaj7, 15],
          [3, CM_CHORDS.G7b9, 15],
        ],
        bassRoots: [41, 46, 39, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 80, 4], [6, 77, 3], [10, 75, 4],
          [16, 77, 4], [22, 79, 3], [26, 82, 4],
          [32, 84, 4], [38, 82, 3], [42, 79, 4],
          [48, 83, 6], [58, 79, 4],
        ],
        counterLead: [[0, 75, 4], [16, 74, 4], [32, 79, 4], [48, 74, 6]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Abmaj7, 15],
          [1, CM_CHORDS.G7b9, 15],
          [2, CM_CHORDS.Cm, 15],
          [3, CM_CHORDS.Fm6, 15],
        ],
        bassRoots: [44, 43, 36, 41],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 84, 5], [6, 80, 3], [10, 79, 4],
          [16, 83, 5], [22, 79, 3], [26, 74, 4],
          [32, 79, 4], [38, 82, 3], [42, 84, 4],
          [48, 80, 6], [58, 77, 4],
        ],
        arpPattern: 'up4',
        drumStyle: 'baroque_2a03',
      },
      {
        chords: [
          [0, CM_CHORDS.Dm7b5, 15],
          [1, CM_CHORDS.G7b9, 15],
          [2, CM_CHORDS.Cm, 15],
          [3, CM_CHORDS.G7b9, 15],
        ],
        bassRoots: [38, 43, 36, 43],
        bassPattern: BASS_GALLOP_2A03,
        lead: [
          [0, 77, 4], [6, 80, 3], [10, 79, 4],
          [16, 74, 4], [22, 77, 3], [26, 79, 4],
          [32, 84, 6], [42, 79, 4],
          [48, 83, 4], [54, 79, 3], [58, 74, 4],
        ],
        brass: [[32, [67, 72, 75], 6, true], [56, [67, 71, 77], 5, true]],
        arpPattern: 'trill8',
        drumStyle: 'baroque_2a03',
      },
    ],
  ),
};

// ============================================================================
// CARTRIDGE 4: 深夜桌（MIDNIGHT DESK — PC-98 FM 爵士晶片 × VA-11 Hall-A）
// 調性：F Major / D Dorian（深 14–16% Swing + 九/十三和弦微醺夜話）
// ============================================================================

const F_JAZZ_CHORDS = {
  Fmaj9: [57, 60, 64, 67],
  A7b13: [57, 61, 65, 69],
  Dm9: [57, 60, 64, 65],
  Cm9: [58, 62, 63, 67],
  F13: [57, 63, 67, 70],
  Bbmaj9: [57, 60, 62, 65],
  Bbm6: [56, 58, 62, 65],
  Gm9: [57, 58, 62, 65],
  C13sus: [58, 60, 65, 69],
} as const;

const MIDNIGHT_LOFI_TRACKS: Record<BgmTrackId, TrackPattern> = {
  desk: compileTrack(
    {
      bpm: 86,
      swing: 0.16,
      pumpDepth: 0.84,
      bassDriveAmt: 0.72,
      snareStyle: 'tight',
      chordStyle: 'rhodes',
      leadWave: 'p50',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, F_JAZZ_CHORDS.Fmaj9, 15],
          [1, F_JAZZ_CHORDS.A7b13, 15],
          [2, F_JAZZ_CHORDS.Dm9, 15],
          [3, F_JAZZ_CHORDS.Cm9, 7],
        ],
        halfBarChords: [[3, 8, F_JAZZ_CHORDS.F13, 7]],
        bassRoots: [41, 41, 45, 45, 38, 38, 36, 41],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 77, 4], [6, 76, 3], [10, 72, 4],
          [16, 73, 4], [22, 76, 3], [26, 79, 4],
          [32, 77, 5], [40, 74, 4],
          [48, 75, 4], [54, 72, 3], [58, 69, 4],
        ],
        brass: [[12, [69, 72, 76], 3], [58, [69, 72, 77], 3]],
        arpPattern: 'syncopated',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Bbmaj9, 15],
          [1, F_JAZZ_CHORDS.Bbm6, 15],
          [2, F_JAZZ_CHORDS.Fmaj9, 15],
          [3, F_JAZZ_CHORDS.C13sus, 15],
        ],
        bassRoots: [46, 46, 41, 36],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 81, 4, 79], [6, 77, 3], [10, 74, 4],
          [16, 80, 4], [22, 77, 3], [26, 74, 4],
          [32, 79, 5], [40, 76, 4],
          [48, 77, 4], [54, 74, 3], [58, 72, 4],
        ],
        counterLead: [[0, 84, 4], [16, 82, 4], [32, 84, 4], [48, 82, 4]],
        arpPattern: 'up4',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Gm9, 15],
          [1, F_JAZZ_CHORDS.C13sus, 15],
          [2, F_JAZZ_CHORDS.Fmaj9, 15],
          [3, F_JAZZ_CHORDS.Dm9, 15],
        ],
        bassRoots: [43, 36, 41, 38],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 77, 4], [6, 79, 3], [10, 81, 4],
          [16, 82, 5, 81], [24, 79, 4],
          [32, 81, 4], [38, 77, 3], [42, 76, 4],
          [48, 74, 5], [56, 72, 4],
        ],
        brass: [[28, [67, 70, 74], 3], [48, [69, 72, 76], 4]],
        arpPattern: 'syncopated',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Gm9, 15],
          [1, F_JAZZ_CHORDS.Bbm6, 15],
          [2, F_JAZZ_CHORDS.Fmaj9, 15],
          [3, F_JAZZ_CHORDS.C13sus, 15],
        ],
        bassRoots: [43, 46, 41, 36],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 74, 4], [6, 77, 3], [10, 79, 4],
          [16, 80, 4], [22, 77, 3], [26, 74, 4],
          [32, 77, 6], [42, 76, 4],
          [48, 74, 4], [54, 72, 3], [58, 70, 4],
        ],
        arpPattern: 'syncopated',
        drumStyle: 'lofi_swing',
      },
    ],
  ),

  research: compileTrack(
    {
      bpm: 94,
      swing: 0.14,
      pumpDepth: 0.8,
      bassDriveAmt: 0.82,
      snareStyle: 'tight',
      chordStyle: 'clav',
      leadWave: 'p12',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, F_JAZZ_CHORDS.Dm9, 12],
          [1, F_JAZZ_CHORDS.Gm9, 12],
          [2, F_JAZZ_CHORDS.C13sus, 12],
          [3, F_JAZZ_CHORDS.A7b13, 12],
        ],
        bassRoots: [38, 43, 36, 45],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 74, 3], [4, 77, 2], [8, 81, 3], [12, 77, 2],
          [16, 79, 3], [20, 77, 2], [24, 74, 3], [28, 72, 2],
          [32, 74, 3], [36, 76, 2], [40, 79, 3], [44, 77, 2],
          [48, 76, 4], [54, 73, 3], [59, 69, 3],
        ],
        brass: [[14, [69, 72, 76], 2], [46, [69, 73, 77], 2]],
        arpPattern: 'ticker16',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Dm9, 12],
          [1, F_JAZZ_CHORDS.Bbmaj9, 12],
          [2, F_JAZZ_CHORDS.Gm9, 12],
          [3, F_JAZZ_CHORDS.A7b13, 12],
        ],
        bassRoots: [38, 46, 43, 45],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 81, 3], [6, 79, 2], [10, 77, 3],
          [16, 81, 3], [22, 77, 2], [26, 74, 3],
          [32, 79, 3], [38, 77, 2], [42, 74, 3],
          [48, 76, 4], [54, 73, 3], [59, 74, 3],
        ],
        arpPattern: 'syncopated',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Bbmaj9, 12],
          [1, F_JAZZ_CHORDS.Bbm6, 12],
          [2, F_JAZZ_CHORDS.Fmaj9, 12],
          [3, F_JAZZ_CHORDS.A7b13, 12],
        ],
        bassRoots: [46, 46, 41, 45],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 81, 4], [6, 77, 3], [10, 74, 4],
          [16, 80, 4], [22, 77, 3], [26, 74, 4],
          [32, 79, 4], [38, 76, 3], [42, 72, 4],
          [48, 76, 4], [54, 73, 3], [59, 76, 3],
        ],
        arpPattern: 'up4',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Gm9, 12],
          [1, F_JAZZ_CHORDS.C13sus, 12],
          [2, F_JAZZ_CHORDS.Dm9, 12],
          [3, F_JAZZ_CHORDS.A7b13, 12],
        ],
        bassRoots: [43, 36, 38, 45],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 77, 3], [4, 79, 3], [8, 82, 4],
          [16, 81, 4], [22, 79, 3], [26, 76, 3],
          [32, 77, 4], [38, 74, 3], [42, 72, 3],
          [48, 76, 4], [54, 73, 3], [59, 69, 3],
        ],
        arpPattern: 'ticker16',
        drumStyle: 'lofi_swing',
      },
    ],
  ),

  debate: compileTrack(
    {
      bpm: 104,
      swing: 0.12,
      pumpDepth: 0.74,
      bassDriveAmt: 0.95,
      snareStyle: 'gated',
      chordStyle: 'rhodes',
      leadWave: 'p25',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, F_JAZZ_CHORDS.Dm9, 14],
          [1, F_JAZZ_CHORDS.Gm9, 14],
          [2, F_JAZZ_CHORDS.C13sus, 14],
          [3, F_JAZZ_CHORDS.A7b13, 14],
        ],
        bassRoots: [38, 43, 36, 45],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 77, 3], [4, 81, 2], [8, 84, 3], [12, 81, 3],
          [16, 82, 3], [20, 79, 2], [24, 77, 3], [28, 74, 3],
          [32, 79, 3], [36, 81, 2], [40, 84, 3], [44, 81, 3],
          [48, 81, 4], [54, 76, 3], [58, 73, 4],
        ],
        counterLead: [[0, 86, 3], [16, 86, 3], [32, 88, 3], [48, 85, 4]],
        brass: [[0, [69, 72, 77], 3, true], [16, [67, 70, 74], 3], [48, [69, 73, 77], 4, true]],
        arpPattern: 'up4',
        drumStyle: 'city_funk',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Bbmaj9, 14],
          [1, F_JAZZ_CHORDS.C13sus, 14],
          [2, F_JAZZ_CHORDS.Fmaj9, 14],
          [3, F_JAZZ_CHORDS.A7b13, 14],
        ],
        bassRoots: [46, 36, 41, 45],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 81, 3], [4, 84, 2], [8, 86, 3], [12, 84, 3],
          [16, 82, 3], [20, 79, 2], [24, 77, 3], [28, 74, 3],
          [32, 81, 4], [38, 77, 2], [42, 76, 3],
          [48, 79, 4], [54, 76, 3], [58, 73, 4],
        ],
        brass: [[28, [69, 72, 76], 2], [56, [69, 73, 77], 4, true]],
        arpPattern: 'ticker16',
        drumStyle: 'city_funk',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Bbmaj9, 14],
          [1, F_JAZZ_CHORDS.Bbm6, 14],
          [2, F_JAZZ_CHORDS.Fmaj9, 14],
          [3, F_JAZZ_CHORDS.Dm9, 14],
        ],
        bassRoots: [46, 46, 41, 38],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 84, 4], [6, 81, 2], [10, 77, 4],
          [16, 82, 4], [22, 80, 2], [26, 77, 4],
          [32, 81, 4], [38, 79, 2], [42, 76, 4],
          [48, 77, 4], [54, 74, 3], [58, 72, 4],
        ],
        counterLead: [[0, 89, 4], [16, 89, 4], [32, 88, 4], [48, 86, 4]],
        arpPattern: 'up4',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Gm9, 14],
          [1, F_JAZZ_CHORDS.C13sus, 14],
          [2, F_JAZZ_CHORDS.Dm9, 14],
          [3, F_JAZZ_CHORDS.A7b13, 14],
        ],
        bassRoots: [43, 36, 38, 45],
        bassPattern: BASS_FUNK_SLAP,
        lead: [
          [0, 79, 3], [4, 82, 3], [8, 84, 4],
          [16, 82, 4], [22, 79, 3], [26, 76, 3],
          [32, 77, 4], [38, 74, 3], [42, 72, 3],
          [48, 79, 4], [54, 76, 3], [58, 73, 4],
        ],
        brass: [[56, [69, 73, 77], 5, true]],
        arpPattern: 'ticker16',
        drumStyle: 'city_funk',
      },
    ],
  ),

  summary: compileTrack(
    {
      bpm: 90,
      swing: 0.15,
      pumpDepth: 0.82,
      bassDriveAmt: 0.78,
      snareStyle: 'tight',
      chordStyle: 'rhodes',
      leadWave: 'p50',
      arpMode: 'shimmer',
    },
    [
      {
        chords: [
          [0, F_JAZZ_CHORDS.Bbmaj9, 15],
          [1, F_JAZZ_CHORDS.C13sus, 15],
          [2, F_JAZZ_CHORDS.Fmaj9, 15],
          [3, F_JAZZ_CHORDS.Dm9, 15],
        ],
        bassRoots: [46, 36, 41, 38],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 81, 4], [6, 79, 3], [10, 77, 4],
          [16, 79, 4], [22, 77, 3], [26, 76, 4],
          [32, 77, 6], [42, 76, 4],
          [48, 74, 5], [56, 72, 4],
        ],
        brass: [[12, [69, 72, 77], 3], [32, [69, 72, 76], 5]],
        arpPattern: 'up4',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Gm9, 15],
          [1, F_JAZZ_CHORDS.C13sus, 15],
          [2, F_JAZZ_CHORDS.Fmaj9, 15],
          [3, F_JAZZ_CHORDS.F13, 15],
        ],
        bassRoots: [43, 36, 41, 41],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 77, 4], [6, 79, 3], [10, 81, 4],
          [16, 82, 4], [22, 79, 3], [26, 76, 4],
          [32, 81, 6], [42, 77, 4],
          [48, 75, 4], [54, 77, 4], [59, 79, 4],
        ],
        arpPattern: 'syncopated',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Bbmaj9, 15],
          [1, F_JAZZ_CHORDS.Bbm6, 15],
          [2, F_JAZZ_CHORDS.Fmaj9, 15],
          [3, F_JAZZ_CHORDS.A7b13, 15],
        ],
        bassRoots: [46, 46, 41, 45],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 84, 5], [6, 81, 3], [10, 77, 4],
          [16, 82, 5], [22, 80, 3], [26, 77, 4],
          [32, 81, 4], [38, 77, 3], [42, 76, 4],
          [48, 79, 4], [54, 76, 3], [59, 73, 4],
        ],
        counterLead: [[0, 89, 5], [16, 89, 5], [32, 88, 5], [48, 85, 5]],
        arpPattern: 'up4',
        drumStyle: 'lofi_swing',
      },
      {
        chords: [
          [0, F_JAZZ_CHORDS.Gm9, 15],
          [1, F_JAZZ_CHORDS.C13sus, 15],
          [2, F_JAZZ_CHORDS.Fmaj9, 15],
          [3, F_JAZZ_CHORDS.Fmaj9, 15],
        ],
        bassRoots: [43, 36, 41, 41],
        bassPattern: BASS_NOON_LAZY,
        lead: [
          [0, 74, 4], [6, 77, 3], [10, 79, 4],
          [16, 76, 4], [22, 77, 3], [26, 79, 4],
          [32, 77, 8], [44, 81, 3],
          [48, 79, 4], [54, 77, 3], [58, 76, 4],
        ],
        brass: [[32, [69, 72, 76], 6, true]],
        arpPattern: 'syncopated',
        drumStyle: 'lofi_swing',
      },
    ],
  ),
};

const CARTRIDGES: Record<BgmCartridgeId, Record<BgmTrackId, TrackPattern>> = {
  noon_hwy: NOON_HWY_TRACKS,
  wall_st: WALL_ST_TRACKS,
  ace_court: ACE_COURT_TRACKS,
  midnight_lofi: MIDNIGHT_LOFI_TRACKS,
};

// ============================================================================
// Scheduler Step Execution & Quantized Transitions
// ============================================================================

function scheduleStep(step: number, time: number, stepSec: number): void {
  const pattern = CARTRIDGES[currentCartridge][currentTrack];
  // Micro-Swing（僅作用在奇數 16 分音符，保持 4 拍母格線不漂移）
  const swingOffset = step % 2 === 1 ? pattern.swing * stepSec : 0;
  const t = time + swingOffset;

  // 若等待切換曲目，於半小節最後 4 步自動插入 LinnDrum/Tom Pickup Fill
  const inPendingFill = pendingTrack !== null && step % 8 >= 4;

  // CH 1 & CH 2: 主旋律 + 3-Step Echo
  const leadEv = pattern.lead[step];
  if (leadEv) {
    schedulePulseLead(leadEv, t, stepSec, pattern.leadWave, false);
  }
  if (currentIntensity >= 3) {
    const cEv = pattern.counterLead[step];
    if (cEv) schedulePulseLead(cEv, t, stepSec, 'p12', true);
  }

  // CH 3: Dirty Bass（LV.1+ 常駐）
  const bassEv = pattern.bass[step];
  if (bassEv) {
    scheduleDirtyBass(bassEv, t, stepSec, pattern.bassDriveAmt);
  }

  // CH 4: Space Adventure Cobra Brass（LV.2+ 解鎖；或轉場點綴）
  if (currentIntensity >= 2) {
    const brassEv = pattern.brass[step];
    if (brassEv) scheduleCobraBrass(brassEv, t, stepSec);
  }

  // CH 5: Rhodes / Pad（LV.1+ 常駐）
  const chordEv = pattern.chords[step];
  if (chordEv) scheduleLushChord(chordEv, t, stepSec);

  // CH 6: Daft Punk Formant VOC（LV.2+ 解鎖）
  if (currentIntensity >= 2) {
    const vocEv = pattern.voc[step];
    if (vocEv) scheduleDaftFormant(vocEv, t, stepSec);
  }

  // CH 7: Shimmer Arp / 50Hz Chip Trill（LV.3 解鎖）
  if (currentIntensity >= 3) {
    const arpEv = pattern.arp[step];
    if (arpEv) scheduleArpOrTrill(arpEv, t, stepSec);
  }

  // CH 8: 鼓組（若在待切換過門中，優先打上行/下行過門鼓花）
  if (inPendingFill) {
    const fillPos = step % 4;
    scheduleSnare(t, pattern.snareStyle);
    scheduleTom(t, fillPos === 0 ? 'hi' : fillPos === 1 ? 'hi' : fillPos === 2 ? 'mid' : 'lo');
    if (fillPos === 3) scheduleHat(t, 'open');
  } else {
    const drumEv = pattern.drums[step];
    if (drumEv) {
      if (drumEv.kick) scheduleKick(t, pattern.pumpDepth);
      if (drumEv.snare) scheduleSnare(t, drumEv.snare);
      if (drumEv.hat) scheduleHat(t, drumEv.hat);
      if (drumEv.tom) scheduleTom(t, drumEv.tom);
    }
    if (currentIntensity >= 3 && step % 64 === 0) {
      scheduleHat(t, 'crash');
    }
  }

  if (step % 4 === 0) {
    emitTelemetry(step, pattern);
  }
}

function tick(): void {
  if (!ctx) return;
  if (typeof document !== 'undefined' && document.hidden) {
    nextStepTime = ctx.currentTime + 0.05;
    return;
  }
  if (!settings.enabled) return;

  while (nextStepTime < ctx.currentTime + LOOKAHEAD_SEC) {
    if (pendingTrack && stepIndex % 8 === 0) {
      currentTrack = pendingTrack;
      pendingTrack = null;
      stepIndex = 0;
      const newPat = CARTRIDGES[currentCartridge][currentTrack];
      scheduleHat(nextStepTime, 'crash');
      emitTelemetry(0, newPat);
    }
    const pattern = CARTRIDGES[currentCartridge][currentTrack];
    const stepSec = 60 / pattern.bpm / 4;
    scheduleStep(stepIndex % TOTAL_STEPS, nextStepTime, stepSec);
    nextStepTime += stepSec;
    stepIndex = (stepIndex + 1) % TOTAL_STEPS;
  }
}

// ============================================================================
// Public Controls
// ============================================================================

export function startBgm(track: BgmTrackId, initialSettings: BgmSettings): void {
  currentTrack = track;
  pendingTrack = null;
  currentCartridge = initialSettings.cartridge ?? DEFAULT_BGM_SETTINGS.cartridge;
  settings = { ...initialSettings };
  if (!settings.enabled) {
    emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
    return;
  }
  if (typeof window === 'undefined') return;
  ensureContext();
  if (!ctx) return;
  void ctx.resume().catch(() => {});
  if (timerId === null) {
    stepIndex = 0;
    nextStepTime = ctx.currentTime + 0.05;
    timerId = window.setInterval(tick, TICK_MS);
  }
  syncMasterGain();
  emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
}

export function stopBgm(): void {
  if (timerId !== null && typeof window !== 'undefined') {
    window.clearInterval(timerId);
  }
  timerId = null;
  pendingTrack = null;
  settings = { ...settings, enabled: false };
  syncMasterGain();
  emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
}

export function setBgmTrack(track: BgmTrackId): void {
  if (timerId === null || !settings.enabled) {
    currentTrack = track;
    pendingTrack = null;
    emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
    return;
  }
  if (track === currentTrack) {
    pendingTrack = null;
    return;
  }
  pendingTrack = track;
  emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
}

export function setBgmCartridge(cartridge: BgmCartridgeId): void {
  if (currentCartridge === cartridge) return;
  currentCartridge = cartridge;
  settings = { ...settings, cartridge };
  emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
}

export function setBgmIntensity(intensity: BgmIntensity): void {
  if (currentIntensity === intensity) return;
  currentIntensity = intensity;
  if (ctx && leadFilter) {
    const cutoff = intensity === 1 ? 2350 : intensity === 2 ? 2950 : 3650;
    leadFilter.frequency.setTargetAtTime(cutoff, ctx.currentTime, 0.08);
  }
  emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
}

/** 主持人結束輪次（round_done）時觸發：依卡匣調性奏出 City-Pop / Cobra 收盤終止式 */
export function triggerBgmCadence(): void {
  if (!ctx || !settings.enabled || !timerId) return;
  if (typeof document !== 'undefined' && document.hidden) return;
  const now = ctx.currentTime + 0.02;
  const stepSec = 0.14;

  const cadenceByCartridge: Record<
    BgmCartridgeId,
    { pre: readonly number[]; resolve: readonly number[]; bass: [number, number] }
  > = {
    noon_hwy: {
      pre: EB_CHORDS.Bb13sus,
      resolve: EB_CHORDS.Ebmaj9,
      bass: [46, 39],
    },
    wall_st: {
      pre: FSM_CHORDS.Cs7b9,
      resolve: FSM_CHORDS.Aadd9,
      bass: [37, 45],
    },
    ace_court: {
      pre: CM_CHORDS.G7b9,
      resolve: CM_CHORDS.Cm,
      bass: [43, 36],
    },
    midnight_lofi: {
      pre: F_JAZZ_CHORDS.C13sus,
      resolve: F_JAZZ_CHORDS.Fmaj9,
      bass: [36, 41],
    },
  };

  const c = cadenceByCartridge[currentCartridge];
  scheduleLushChord({ notes: c.pre, dur: 2, style: 'rhodes' }, now, stepSec);
  scheduleDirtyBass({ midi: c.bass[0], art: 'slap', dur: 1.5 }, now, stepSec, 0.9);

  scheduleLushChord({ notes: c.resolve, dur: 5.5, style: 'rhodes' }, now + stepSec * 2, stepSec);
  scheduleCobraBrass({ notes: c.resolve.slice(0, 3).map((n) => n + 12), dur: 4, accent: true }, now + stepSec * 2, stepSec);
  scheduleDirtyBass({ midi: c.bass[1], art: 'root', dur: 4 }, now + stepSec * 2, stepSec, 0.9);
  scheduleHat(now + stepSec * 2, 'crash');
}

export function setBgmSettings(next: BgmSettings): void {
  currentCartridge = next.cartridge ?? currentCartridge;
  settings = {
    ...next,
    cartridge: currentCartridge,
    volume: Math.min(1, Math.max(0, next.volume)),
  };
  syncMasterGain();
  if (next.enabled && timerId === null) {
    startBgm(currentTrack, settings);
  } else if (!next.enabled && timerId !== null) {
    stopBgm();
  } else {
    emitTelemetry(stepIndex, CARTRIDGES[currentCartridge][currentTrack]);
  }
}

export function isBgmPlaying(): boolean {
  return timerId !== null;
}

export function getBgmTelemetry(): BgmTelemetry {
  return telemetrySnapshot;
}

export function subscribeBgmTelemetry(listener: (telemetry: BgmTelemetry) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
