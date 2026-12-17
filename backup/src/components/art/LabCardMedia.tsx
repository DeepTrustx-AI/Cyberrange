import { useEffect, useState } from 'react';
import { LabArtImage } from './LabArtImage';
import { ragEnabled } from '../../utils/ragFeature';
import { RagLabArt } from '../ragLab/RagLabArt';
import { labArtKind, type LabArtKind } from '../../utils/labArtKind';
import { useRichGraphics } from '../../utils/webgl';
import { useTheme } from '../../context/ThemeContext';

// The top band of every lab card, student catalogue and admin marketplace alike:
// a soft tint per lab family, the lab's clay illustration and its difficulty.
// While a card is hovered (`alive`) with full graphics, the scene plays: a short
// looping clip rendered from the same 3D scene (scripts/render-lab-art.mjs), which
// opens on the still's exact frame. A clip is only a picture to the browser, so a
// page of cards never builds a 3D scene or compiles shaders. Light mode and reduced
// motion keep the still.

// URLs only: a clip is downloaded the first time its card is hovered.
const CLIPS = Object.fromEntries(
  Object.entries(import.meta.glob('../../assets/lab-clips/*.webp', { eager: true, query: '?url', import: 'default' })).map(
    ([path, url]) => [path.slice(path.lastIndexOf('/') + 1, -'.webp'.length), url as string],
  ),
);

const FAMILY_TINTS: Record<string, string> = {
  robotics: 'from-[#DDF6EC] to-[#FFF6EE] dark:from-[#1B4237] dark:to-[#2B2018]',
  linux: 'from-[#FFE9DA] to-[#FFF6EE] dark:from-[#5A3420] dark:to-[#2E2019]',
  cloud: 'from-[#DDF6EC] to-[#F2FBF7] dark:from-[#17493A] dark:to-[#1A2722]',
  crypto: 'from-[#FFF3C9] to-[#FFFAEA] dark:from-[#55451A] dark:to-[#2C271B]',
  recon: 'from-[#E7EEF9] to-[#F5F8FD] dark:from-[#22385E] dark:to-[#1E2430]',
  // OT belongs to the clay/industrial family: warm, quiet, and distinct without
  // inventing a second neon-control-room visual language.
  ot: 'from-brand-100 to-slate-50 dark:from-brand-950 dark:to-slate-900',
  puzzle: 'from-[#FFF3C9] to-[#FFFAEA] dark:from-[#55451A] dark:to-[#2C271B]',
};

const DIFFICULTY: Record<string, { dot: string; text: string }> = {
  beginner: { dot: 'bg-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
  intermediate: { dot: 'bg-amber-400', text: 'text-amber-700 dark:text-amber-300' },
  advanced: { dot: 'bg-orange-500', text: 'text-orange-700 dark:text-orange-300' },
  expert: { dot: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-400' },
};

interface LabCardMediaProps {
  labId: string;
  category?: string | null;
  difficulty?: string | null;
  size?: 'card' | 'hero';
  complete?: boolean;
  /** The card is hovered (or the preview is open): play the scene's clip. */
  alive?: boolean;
}

// The clip over the still: shown once it has loaded, faded out when the card is left,
// then removed, so the next hover starts again from the still's frame.
function LabClip({ kind, alive }: { kind: LabArtKind; alive: boolean }) {
  const dark = useTheme().theme === 'dark';
  const rich = useRichGraphics();
  const [mounted, setMounted] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const src = CLIPS[`${kind}-${dark ? 'dark' : 'light'}`];
  const allowed = rich && Boolean(src) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (alive && allowed) setMounted(true);
  }, [alive, allowed]);
  if (!mounted) return null;
  return (
    <img
      src={src}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
      onLoad={() => setLoaded(true)}
      onTransitionEnd={() => {
        if (!alive) {
          setMounted(false);
          setLoaded(false);
        }
      }}
      className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${alive && loaded ? 'opacity-100' : 'opacity-0'}`}
    />
  );
}

function familyTint(category?: string | null) {
  const family = (category ?? '').toLowerCase();
  return FAMILY_TINTS[Object.keys(FAMILY_TINTS).find((name) => family.includes(name)) ?? 'recon'];
}

export function LabCardMedia({ labId, category, difficulty, size = 'card', complete = false, alive = false }: LabCardMediaProps) {
  const level = (difficulty ?? '').toLowerCase();
  const style = DIFFICULTY[level];
  const kind = labArtKind(labId, category ?? '');
  const art = size === 'hero' ? 'h-64 w-[22rem]' : 'h-40 w-56';

  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br ${size === 'hero' ? 'h-72' : 'h-44'} ${familyTint(category)}`}>
      <div className={`relative ${art} transition-transform duration-500 ease-out group-hover:-translate-y-1 group-hover:scale-[1.04]`}>
        {ragEnabled && labId === 'rag-lab' ? (
          <RagLabArt alive={alive} className="absolute inset-0 h-full w-full" />
        ) : <>
          <LabArtImage kind={kind} className="absolute inset-0 h-full w-full" />
          <LabClip kind={kind} alive={alive} />
        </>}
      </div>
      {complete && (
        <span className="stamp-in absolute right-4 top-4 flex items-center gap-1.5 rounded-full bg-emerald-500 py-1 pl-1.5 pr-2.5 text-xs font-semibold text-white shadow-md shadow-emerald-700/20">
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/25">
            <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.2 5 8.5l4.5-5" /></svg>
          </span>
          Complete
        </span>
      )}
      {difficulty && (
        <span className={`absolute left-4 top-4 flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/85 px-2.5 py-1 text-xs font-medium capitalize shadow-xs backdrop-blur-sm dark:bg-slate-950/60 ${style?.text ?? 'text-slate-600 dark:text-slate-300'}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${style?.dot ?? 'bg-slate-400'}`} aria-hidden="true" />
          {level}
        </span>
      )}
    </div>
  );
}
