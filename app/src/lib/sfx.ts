import type { SfxSettings } from '@/lib/storage';
import { DEFAULT_SFX_SETTINGS } from '@/lib/storage';

export type SfxCue =
  | 'ui_click'
  | 'ui_toggle_on'
  | 'ui_toggle_off'
  | 'settings_open'
  | 'settings_close'
  | 'mission_launch'
  | 'subagent_start'
  | 'subagent_blip'
  | 'thinking_blip'
  | 'subagent_done'
  | 'subagent_error'
  | 'orchestrator_start'
  | 'orchestrator_blip'
  | 'round_done'
  | 'round_abort';

interface FreqStep {
  hz: number;
  ms: number;
}

interface ToneOptions {
  type: OscillatorType;
  freqSteps: FreqStep[];
  attackMs: number;
  decayMs: number;
  sustainRatio: number;
  releaseMs: number;
  peak: number;
  lowpassHz?: number;
}

const DIALOGUE_BLIP_COOLDOWN_MS = 75;
const SKILL_SEMITONES = [-5, -3, 0, 2, 4, 7] as const;

const CUE_COOLDOWNS_MS: Partial<Record<SfxCue, number>> = {
  ui_click: 40,
  ui_toggle_on: 40,
  ui_toggle_off: 40,
  settings_open: 60,
  settings_close: 60,
  mission_launch: 100,
  subagent_start: 50,
  subagent_done: 50,
  subagent_error: 80,
  orchestrator_start: 100,
  round_done: 150,
  round_abort: 120,
};

let ctx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let settings: SfxSettings = { ...DEFAULT_SFX_SETTINGS };
let lastBlipAt = 0;
let blipStep = 0;
const lastCueAt = new Map<string, number>();

function getAudioContextCtor(): typeof AudioContext | undefined {
  if (typeof window === 'undefined') return undefined;
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  );
}

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SFX_SETTINGS.volume;
  return Math.min(1, Math.max(0, value));
}

function pitchMult(skillId?: string): number {
  if (!skillId) return 1;
  let semitone: number;
  if (skillId === 'skill-architect') {
    semitone = 0;
  } else if (skillId === 'skill-pm') {
    semitone = 4;
  } else if (skillId === 'skill-devil') {
    semitone = -5;
  } else {
    let sum = 0;
    for (let i = 0; i < skillId.length; i += 1) {
      sum += skillId.charCodeAt(i);
    }
    semitone = SKILL_SEMITONES[sum % SKILL_SEMITONES.length];
  }
  return Math.pow(2, semitone / 12);
}

function scheduleTone(opts: ToneOptions): void {
  if (!ctx || !masterGain) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  let filter: BiquadFilterNode | null = null;

  osc.type = opts.type;

  let cursor = now;
  for (let i = 0; i < opts.freqSteps.length; i += 1) {
    const step = opts.freqSteps[i];
    osc.frequency.setValueAtTime(step.hz, cursor);
    cursor += step.ms / 1000;
  }

  const end = cursor;
  const attack = opts.attackMs / 1000;
  const decay = opts.decayMs / 1000;
  const release = opts.releaseMs / 1000;
  const sustainLevel = Math.max(0.0001, opts.peak * opts.sustainRatio);
  const decayEnd = Math.min(end, now + attack + decay);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(opts.peak, now + attack);
  gain.gain.linearRampToValueAtTime(sustainLevel, decayEnd);
  if (end > decayEnd) {
    gain.gain.setValueAtTime(sustainLevel, end);
  }
  gain.gain.linearRampToValueAtTime(0.0001, end + release);

  if (opts.lowpassHz) {
    filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.lowpassHz, now);
    filter.Q.setValueAtTime(1, now);
    osc.connect(filter);
    filter.connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(masterGain);

  osc.onended = () => {
    osc.disconnect();
    gain.disconnect();
    filter?.disconnect();
  };

  osc.start(now);
  osc.stop(end + release + 0.015);
}

export function setSfxSettings(next: SfxSettings): void {
  if (typeof window === 'undefined') return;
  settings = {
    muted: Boolean(next.muted),
    volume: clampVolume(next.volume),
  };
  if (masterGain && ctx) {
    const target = settings.muted ? 0 : settings.volume * 0.25;
    masterGain.gain.setTargetAtTime(target, ctx.currentTime, 0.015);
  }
}

export function unlockSfx(): void {
  if (typeof window === 'undefined') return;
  const AudioCtor = getAudioContextCtor();
  if (!AudioCtor) return;

  if (!ctx) {
    ctx = new AudioCtor();
    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(settings.muted ? 0 : settings.volume * 0.25, ctx.currentTime);
    masterGain.connect(ctx.destination);
  }

  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

export function playSfx(cue: SfxCue, skillId?: string): void {
  if (typeof window === 'undefined') return;
  if (settings.muted || settings.volume <= 0) return;
  if (!ctx || !masterGain || ctx.state !== 'running') return;

  const now = performance.now();
  const isBlip = cue === 'subagent_blip' || cue === 'thinking_blip' || cue === 'orchestrator_blip';

  if (isBlip) {
    if (now - lastBlipAt < DIALOGUE_BLIP_COOLDOWN_MS) return;
    lastBlipAt = now;
  } else {
    const key = `${cue}:${skillId ?? ''}`;
    const cooldown = CUE_COOLDOWNS_MS[cue] ?? 40;
    const prev = lastCueAt.get(key) ?? 0;
    if (now - prev < cooldown) return;
    lastCueAt.set(key, now);
  }

  const mult = pitchMult(skillId);

  switch (cue) {
    case 'ui_click':
      scheduleTone({
        type: 'square',
        freqSteps: [
          { hz: 660, ms: 15 },
          { hz: 880, ms: 17 },
        ],
        attackMs: 2,
        decayMs: 20,
        sustainRatio: 0,
        releaseMs: 10,
        peak: 0.38,
      });
      break;

    case 'ui_toggle_on':
      scheduleTone({
        type: 'square',
        freqSteps: [
          { hz: 523.25, ms: 30 },
          { hz: 659.25, ms: 45 },
        ],
        attackMs: 2,
        decayMs: 35,
        sustainRatio: 0.2,
        releaseMs: 20,
        peak: 0.42,
      });
      break;

    case 'ui_toggle_off':
      scheduleTone({
        type: 'triangle',
        freqSteps: [
          { hz: 523.25, ms: 28 },
          { hz: 392.0, ms: 42 },
        ],
        attackMs: 2,
        decayMs: 35,
        sustainRatio: 0.1,
        releaseMs: 18,
        peak: 0.42,
      });
      break;

    case 'settings_open':
      scheduleTone({
        type: 'triangle',
        freqSteps: [
          { hz: 440, ms: 25 },
          { hz: 659.25, ms: 40 },
        ],
        attackMs: 2,
        decayMs: 30,
        sustainRatio: 0.15,
        releaseMs: 15,
        peak: 0.35,
      });
      break;

    case 'settings_close':
      scheduleTone({
        type: 'triangle',
        freqSteps: [
          { hz: 659.25, ms: 25 },
          { hz: 440, ms: 40 },
        ],
        attackMs: 2,
        decayMs: 30,
        sustainRatio: 0.15,
        releaseMs: 15,
        peak: 0.35,
      });
      break;

    case 'mission_launch': {
      const steps: FreqStep[] = [
        { hz: 523.25, ms: 50 },
        { hz: 659.25, ms: 50 },
        { hz: 783.99, ms: 70 },
      ];
      scheduleTone({
        type: 'square',
        freqSteps: steps,
        attackMs: 3,
        decayMs: 40,
        sustainRatio: 0.3,
        releaseMs: 30,
        peak: 0.58,
      });
      scheduleTone({
        type: 'triangle',
        freqSteps: steps.map((s) => ({ hz: s.hz * 0.5, ms: s.ms })),
        attackMs: 3,
        decayMs: 40,
        sustainRatio: 0.3,
        releaseMs: 30,
        peak: 0.29,
      });
      break;
    }

    case 'subagent_start':
      scheduleTone({
        type: 'square',
        freqSteps: [
          { hz: 440 * mult, ms: 40 },
          { hz: 587.33 * mult, ms: 55 },
        ],
        attackMs: 2,
        decayMs: 35,
        sustainRatio: 0.2,
        releaseMs: 25,
        peak: 0.42,
      });
      break;

    case 'subagent_blip': {
      const factor = blipStep++ % 2 === 0 ? 1 : 1.08;
      scheduleTone({
        type: 'square',
        freqSteps: [{ hz: 480 * mult * factor, ms: 26 }],
        attackMs: 2,
        decayMs: 24,
        sustainRatio: 0,
        releaseMs: 10,
        peak: 0.26,
        lowpassHz: 2400,
      });
      break;
    }

    case 'thinking_blip': {
      const factor = blipStep++ % 2 === 0 ? 1 : 0.94;
      scheduleTone({
        type: 'triangle',
        freqSteps: [{ hz: 310 * mult * factor, ms: 25 }],
        attackMs: 3,
        decayMs: 22,
        sustainRatio: 0,
        releaseMs: 10,
        peak: 0.2,
      });
      break;
    }

    case 'subagent_done':
      scheduleTone({
        type: 'square',
        freqSteps: [
          { hz: 659.25 * mult, ms: 45 },
          { hz: 987.77 * mult, ms: 85 },
        ],
        attackMs: 2,
        decayMs: 55,
        sustainRatio: 0.2,
        releaseMs: 35,
        peak: 0.48,
      });
      break;

    case 'subagent_error':
      scheduleTone({
        type: 'sawtooth',
        freqSteps: [
          { hz: 369.99, ms: 55 },
          { hz: 261.63, ms: 110 },
        ],
        attackMs: 2,
        decayMs: 80,
        sustainRatio: 0.15,
        releaseMs: 40,
        peak: 0.5,
      });
      break;

    case 'orchestrator_start': {
      const steps: FreqStep[] = [
        { hz: 392.0, ms: 60 },
        { hz: 587.33, ms: 60 },
        { hz: 783.99, ms: 80 },
      ];
      scheduleTone({
        type: 'triangle',
        freqSteps: steps,
        attackMs: 4,
        decayMs: 45,
        sustainRatio: 0.3,
        releaseMs: 35,
        peak: 0.26,
      });
      scheduleTone({
        type: 'square',
        freqSteps: steps,
        attackMs: 4,
        decayMs: 45,
        sustainRatio: 0.3,
        releaseMs: 35,
        peak: 0.26,
      });
      break;
    }

    case 'orchestrator_blip': {
      const factor = blipStep++ % 2 === 0 ? 1 : 1.12;
      scheduleTone({
        type: 'triangle',
        freqSteps: [{ hz: 330 * factor, ms: 30 }],
        attackMs: 2,
        decayMs: 28,
        sustainRatio: 0,
        releaseMs: 10,
        peak: 0.34,
      });
      break;
    }

    case 'round_done': {
      const steps: FreqStep[] = [
        { hz: 523.25, ms: 65 },
        { hz: 659.25, ms: 65 },
        { hz: 783.99, ms: 65 },
        { hz: 1046.5, ms: 180 },
      ];
      scheduleTone({
        type: 'square',
        freqSteps: steps,
        attackMs: 3,
        decayMs: 75,
        sustainRatio: 0.35,
        releaseMs: 70,
        peak: 0.42,
      });
      scheduleTone({
        type: 'triangle',
        freqSteps: steps.map((s) => ({ hz: s.hz * 0.5, ms: s.ms })),
        attackMs: 3,
        decayMs: 75,
        sustainRatio: 0.35,
        releaseMs: 70,
        peak: 0.2,
      });
      break;
    }

    case 'round_abort':
      scheduleTone({
        type: 'sawtooth',
        freqSteps: [
          { hz: 329.63, ms: 50 },
          { hz: 246.94, ms: 50 },
          { hz: 196.0, ms: 120 },
        ],
        attackMs: 2,
        decayMs: 85,
        sustainRatio: 0.1,
        releaseMs: 45,
        peak: 0.52,
      });
      break;
  }
}
