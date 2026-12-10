'use client';

export type AvatarMood = 'idle' | 'speaking' | 'thinking' | 'done' | 'error';

interface Props {
  seed: string;
  color: string;
  size?: number;
  mood?: AvatarMood;
  framed?: boolean;
}

const EYE_DARK = '#1f2937';
const SKIN = '#e6c8a8';
const HAIR_HIGHLIGHT = '#f5f7fa';

function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const FRAME_BADGE: Record<Exclude<AvatarMood, 'idle'>, { label: string; text: string }> = {
  speaking: { label: 'TALK', text: 'text-[var(--aw-accent-sky)]' },
  thinking: { label: '...', text: 'text-[var(--aw-accent-gold)]' },
  done: { label: 'OK', text: 'text-[var(--aw-accent-jade-text)]' },
  error: { label: 'ERR', text: 'text-[var(--aw-accent-crimson-text)]' },
};

function Hair({ variant, color }: { variant: number; color: string }) {
  switch (variant) {
    case 1:
      return (
        <>
          <rect x={2} y={1} width={6} height={1} fill={color} />
          <rect x={2} y={2} width={1} height={1} fill={color} />
          <rect x={7} y={2} width={1} height={1} fill={color} />
        </>
      );
    case 2:
      return (
        <>
          <rect x={2} y={1} width={6} height={1} fill={color} />
          <rect x={3} y={1} width={2} height={1} fill={HAIR_HIGHLIGHT} />
          <rect x={3} y={2} width={4} height={1} fill={color} />
        </>
      );
    case 3:
      return (
        <>
          <rect x={2} y={2} width={6} height={1} fill={color} />
          <rect x={2} y={1} width={1} height={1} fill={color} />
          <rect x={4} y={1} width={1} height={1} fill={color} />
          <rect x={6} y={1} width={1} height={1} fill={color} />
        </>
      );
    default:
      return <rect x={2} y={1} width={6} height={2} fill={color} />;
  }
}

function MoodFace({ mood }: { mood: AvatarMood }) {
  switch (mood) {
    case 'thinking':
      return (
        <>
          <rect x={7} y={0} width={1} height={1} fill="#ff9e00" className="rpg-think-dot-1" />
          <rect x={8} y={0} width={1} height={1} fill="#ff9e00" className="rpg-think-dot-2" />
          <rect x={9} y={0} width={1} height={1} fill="#ff9e00" className="rpg-think-dot-3" />
          <rect x={4} y={3} width={1} height={1} fill={EYE_DARK} />
          <rect x={6} y={3} width={1} height={1} fill={EYE_DARK} />
          <rect x={5} y={6} width={1} height={1} fill={EYE_DARK} />
        </>
      );
    case 'speaking':
      return (
        <>
          <rect x={3} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={6} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={4} y={6} width={2} height={1} fill={EYE_DARK} className="rpg-mouth-closed" />
          <rect x={4} y={6} width={2} height={2} fill="#111827" className="rpg-mouth-open" />
          <rect x={4} y={6} width={2} height={1} fill="#f87171" className="rpg-mouth-open" />
        </>
      );
    case 'done':
      return (
        <>
          <rect x={3} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={6} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={3} y={5} width={1} height={1} fill={EYE_DARK} />
          <rect x={6} y={5} width={1} height={1} fill={EYE_DARK} />
          <rect x={4} y={6} width={2} height={1} fill={EYE_DARK} />
        </>
      );
    case 'error':
      return (
        <>
          <rect x={3} y={3} width={1} height={1} fill="#ef4444" />
          <rect x={4} y={4} width={1} height={1} fill="#ef4444" />
          <rect x={6} y={3} width={1} height={1} fill="#ef4444" />
          <rect x={5} y={4} width={1} height={1} fill="#ef4444" />
          <rect x={4} y={6} width={2} height={1} fill="#ef4444" />
        </>
      );
    default:
      return (
        <>
          <rect x={3} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={6} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={4} y={6} width={2} height={1} fill={EYE_DARK} />
        </>
      );
  }
}

export function PixelAvatar({ seed, color, size = 16, mood = 'idle', framed = false }: Props) {
  const h = hashSeed(seed);
  const hairVariant = h & 3;
  const hasGlasses = ((h >>> 2) & 1) === 1;

  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 10 10"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={`shrink-0 ${mood === 'speaking' ? 'rpg-talk-bounce' : ''} ${mood === 'done' ? 'rpg-done-pop' : ''} ${
        framed ? '' : 'rounded-none border border-[var(--aw-border-strong)]'
      }`}
    >
      <rect x={0} y={0} width={10} height={10} fill="#000000" />
      <Hair variant={hairVariant} color={color} />
      <rect x={3} y={3} width={4} height={4} fill={SKIN} />
      {hasGlasses && (
        <>
          <rect x={2} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={7} y={4} width={1} height={1} fill={EYE_DARK} />
          <rect x={2} y={3} width={1} height={1} fill={EYE_DARK} />
          <rect x={7} y={3} width={1} height={1} fill={EYE_DARK} />
        </>
      )}
      <MoodFace mood={mood} />
      <rect x={2} y={8} width={6} height={2} fill={color} />
      <rect x={4} y={8} width={2} height={2} fill={HAIR_HIGHLIGHT} />
    </svg>
  );

  if (!framed) return svg;

  const frameCls =
    mood === 'error'
      ? 'border-[var(--aw-accent-crimson)]'
      : mood === 'thinking'
        ? 'border-[var(--aw-accent-gold)]'
        : mood === 'done'
          ? 'border-[var(--aw-accent-jade)]'
          : mood === 'idle'
            ? 'border-[var(--aw-border-dim)] opacity-60'
            : '';

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-none border-2 bg-[var(--aw-bg-void)] p-1 ${frameCls}`}
      style={mood === 'speaking' ? { borderColor: color } : undefined}
    >
      {svg}
      {mood !== 'idle' && (
        <span
          className={`absolute -right-1 -top-1 rounded-none border border-[var(--aw-border-strong)] bg-[var(--aw-bg-void)] px-1 text-[9px] font-bold leading-tight tabular-nums-mono ${FRAME_BADGE[mood].text}`}
        >
          {FRAME_BADGE[mood].label}
        </span>
      )}
    </span>
  );
}
