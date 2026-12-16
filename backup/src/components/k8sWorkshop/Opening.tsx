import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronLeft, ChevronRight, CircleHelp, GitCommitHorizontal, Pause, Play, Radio, RotateCcw } from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import { ClusterMap } from './ClusterMap';
import type { AreaId } from './content';
import { Button } from './parts';

// The opening: five short beats told over the same clay model the learner is about
// to work in. Everything it shows is really in the lab: the three workloads in the
// batch namespace, the console that fetches any address, the commits in the repo.

interface Beat { focus: AreaId | null; title: string; text: string; card?: ReactNode }

const paper = 'kw-card w-[min(20rem,82vw)] rounded-3xl bg-[#FBF3E6] p-5 text-left text-[#2A2F3D] shadow-2xl';
const night = 'kw-card w-[min(21rem,84vw)] rounded-3xl bg-[#171A22] p-5 text-left text-[#F2F4F7] shadow-2xl ring-1 ring-white/10';

const BEATS: Beat[] = [
  {
    focus: 'nodes',
    title: 'Something is eating the CPU',
    text: 'The batch namespace is running flat out. Two of its workloads are real jobs. Nobody remembers deploying the third.',
    card: (
      <div className={paper}>
        <p className="text-[13px] font-medium text-[#6B6257]">Batch namespace</p>
        <ul className="mt-3 space-y-2 text-[15px] font-medium">
          {['invoice-sync', 'report-builder'].map((job) => (
            <li key={job} className="flex items-center justify-between gap-4"><code className="text-[14px]">{job}</code><span className="flex items-center gap-1 rounded-full bg-[#C9F3E2] px-2 py-0.5 text-[12px] text-[#12553F]"><Check size={12} strokeWidth={3} />Real job</span></li>
          ))}
          <li className="flex items-center justify-between gap-4 border-t border-dashed border-[#D9C7B0] pt-2.5"><span>One more</span><span className="flex items-center gap-1 rounded-full bg-[#FBD3C6] px-2 py-0.5 text-[12px] text-[#8A2C12]"><CircleHelp size={12} strokeWidth={2.5} />Whose is it?</span></li>
        </ul>
      </div>
    ),
  },
  {
    focus: 'front',
    title: 'The front door fetches anything',
    text: 'The public console opens any address you hand it, including the ones that only exist inside the cluster.',
    card: (
      <div className={night}>
        <p className="text-[13px] font-medium text-[#A9AFBC]">CloudGate console</p>
        <pre className="mt-3 whitespace-pre-wrap text-[14px] leading-relaxed"><code><span className="text-[#9BE3C8]">GET</span> /fetch?url=<span className="text-[#F7B98F]">http://…</span></code></pre>
        <p className="mt-3 text-[14px] leading-relaxed text-[#C9CDD6]">It never asks where the address leads.</p>
      </div>
    ),
  },
  {
    focus: 'code',
    title: 'Deleted is not gone',
    text: 'Someone committed a settings file with a token in it, then took it out again. The history kept every line.',
    card: (
      <div className={paper}>
        <p className="text-[13px] font-medium text-[#6B6257]">build-code, latest commits</p>
        <ul className="mt-3 space-y-2 text-[14px] font-medium">
          {['Bump build image', 'Remove .env from the repository', 'Add deploy settings', 'Initial build service'].map((c, i) => (
            <li key={c} className={`flex items-center gap-2 ${i === 1 ? '-mx-2 rounded-xl bg-[#FBD3C6] px-2 py-1 text-[#7A2810]' : ''}`}><GitCommitHorizontal size={15} className="shrink-0 opacity-70" />{c}</li>
          ))}
        </ul>
      </div>
    ),
  },
  {
    focus: null,
    title: 'One key opens the next door',
    text: 'From the build yard to the cloud account, every weak spot leads to another. The dashed line is the way through.',
  },
  {
    focus: null,
    title: 'Walk the path, then close it',
    text: 'You will work as the intruder first, then as the engineer who has to fix it.',
    card: (
      <div className="kw-card w-[min(30rem,90vw)] rounded-[32px] bg-white p-6 text-left shadow-2xl ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-700">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#C9F3E2] text-[15px] font-semibold text-[#12553F]">MI</span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">Meera Iyer</p>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">Platform lead, CloudGate</p>
          </div>
          <Mascot pose="phone" size={64} />
        </div>
        <p className="mt-4 flex items-center gap-1.5 text-[13px] font-medium text-slate-500 dark:text-brand-300"><Radio size={14} />On-call channel</p>
        <p className="mt-1.5 text-[17px] font-medium leading-relaxed text-slate-900 dark:text-slate-100">“Something is mining on our cluster, and I can’t tell how far in they got. Show me every door they could have used. Then help me shut them.”</p>
      </div>
    ),
  },
];

const HOLD = 7000;
const NONE = new Set<string>();

export function Opening({ dark, onTour, onSkip }: { dark: boolean; onTour: () => void; onSkip: () => void }) {
  const [beat, setBeat] = useState(0);
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [wide, setWide] = useState(() => window.innerWidth >= 900);
  const left = useRef(HOLD);
  const last = beat === BEATS.length - 1;
  const { focus, title, text, card } = BEATS[beat];

  const go = (to: number) => {
    left.current = HOLD;
    setBeat(Math.max(0, Math.min(BEATS.length - 1, to)));
  };

  useEffect(() => {
    if (paused || last) return;
    const started = performance.now();
    const timer = window.setTimeout(() => { left.current = HOLD; setBeat((b) => b + 1); }, left.current);
    return () => {
      window.clearTimeout(timer);
      left.current = Math.max(400, left.current - (performance.now() - started));
    };
  }, [beat, paused, last]);

  useEffect(() => {
    const size = () => setWide(window.innerWidth >= 900);
    const key = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(beat + 1);
      if (event.key === 'ArrowLeft') go(beat - 1);
      if (event.key === 'Escape') onSkip();
    };
    window.addEventListener('resize', size);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('resize', size);
      window.removeEventListener('keydown', key);
    };
  }, [beat, onSkip]);

  const beside = wide && !last && Boolean(card);

  return (
    <div className="kw-open fixed inset-0 z-40 overflow-hidden" role="dialog" aria-modal="true" aria-label="Opening story">
      <ClusterMap dark={dark} focus={focus} done={NONE} labels={false} lift={wide ? 0.2 : 0.34} shift={beside ? 0.3 : 0} className={`h-full w-full transition-opacity duration-700 ${last ? 'opacity-25' : 'opacity-100'}`} />

      <div className="absolute inset-x-0 top-0 flex items-center gap-3 p-4 sm:p-5">
        <span className="tabular hidden rounded-full bg-white/85 sm:block px-3 py-1.5 text-[13px] font-medium text-slate-700 shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-900/85 dark:text-slate-200 dark:ring-slate-700">Night shift, 02:40</span>
        <div className="flex items-center gap-1 sm:mx-auto">
          <Button small ghost onClick={() => go(beat - 1)} disabled={beat === 0} label="Previous scene"><ChevronLeft size={16} /></Button>
          <div className="flex w-28 items-center gap-1 sm:w-56" role="progressbar" aria-label="Opening" aria-valuemin={1} aria-valuemax={BEATS.length} aria-valuenow={beat + 1}>
            {BEATS.map((b, i) => (
              <button key={b.title} type="button" onClick={() => go(i)} aria-label={`Scene ${i + 1}: ${b.title}`} className="flex h-6 flex-1 items-center">
                <span className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-300/70 dark:bg-slate-700">
                  {i < beat || (last && i === beat) ? <span className="absolute inset-0 rounded-full bg-brand-600 dark:bg-brand-400" /> : null}
                  {i === beat && !last ? <span key={`${beat}`} data-paused={paused} className="kw-beat absolute inset-0 rounded-full bg-brand-600 dark:bg-brand-400" style={{ animationDuration: `${HOLD}ms` }} /> : null}
                </span>
              </button>
            ))}
          </div>
          <Button small ghost onClick={() => go(beat + 1)} disabled={last} label="Next scene"><ChevronRight size={16} /></Button>
        </div>
        <div className="ml-auto flex gap-2 sm:ml-0">
          {last ? <Button small onClick={() => go(0)} icon={<RotateCcw size={14} />}><span className="hidden sm:inline">Replay</span></Button>
            : <Button small onClick={() => setPaused((p) => !p)} icon={paused ? <Play size={14} /> : <Pause size={14} />}><span className="hidden sm:inline">{paused ? 'Play' : 'Pause'}</span></Button>}
          <Button small onClick={onSkip}>Skip</Button>
        </div>
      </div>

      {card && (
        <div key={beat} className={`pointer-events-none absolute flex ${last ? 'inset-x-0 top-[12%] justify-center sm:top-[20%]' : beside ? 'left-[57%] top-[26%]' : 'inset-x-0 top-[13%] justify-center'}`}>{card}</div>
      )}

      <div className="kw-open-foot absolute inset-x-0 bottom-0 px-6 pb-8 pt-20 text-center sm:pb-12">
        <div key={beat} className="rise-in">
          <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl dark:text-white">{title}</h1>
          <p className="mx-auto mt-3 max-w-xl text-[16px] leading-relaxed text-slate-600 dark:text-slate-300">{text}</p>
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Button onClick={onSkip}>Explore on my own</Button>
          <Button primary onClick={onTour}>Show me around</Button>
        </div>
      </div>
    </div>
  );
}
