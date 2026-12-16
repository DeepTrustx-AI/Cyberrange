import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Copy, CornerDownRight, Lightbulb, ShieldCheck, Target, Terminal, UserRound, VenetianMask } from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import type { CheckResult } from './client';
import { AREAS, IDENTITY_COPY, KIND_COPY, MODULES, type WorkshopModule } from './content';
import { Button, Tab } from './parts';

export type MissionTab = 'mission' | 'hints' | 'progress';

interface MissionPaneProps {
  module: WorkshopModule;
  done: Set<string>;
  result: CheckResult | null;
  /** The result just came in from a check, so a pass is worth a cheer. */
  fresh: boolean;
  canType: boolean;
  tab: MissionTab;
  onTab: (tab: MissionTab) => void;
  onOpen: (id: string) => void;
  onType: (command: string) => void;
}

export function MissionPane({ module, done, result, fresh, canType, tab, onTab, onOpen, onType }: MissionPaneProps) {
  const [openHints, setOpenHints] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const index = MODULES.indexOf(module);
  const area = AREAS.find((a) => a.id === module.area)!;
  const cleared = done.has(module.id);
  const next = MODULES.slice(index + 1).concat(MODULES.slice(0, index)).find((m) => !done.has(m.id));
  const hints = openHints[module.id] ?? 0;

  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [module.id, tab, result]);

  const copy = () => {
    void navigator.clipboard?.writeText(module.start).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    }).catch(() => undefined);
  };

  return (
    <section data-tour="mission" className="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800" aria-label="Mission">
      <div role="tablist" aria-label="Mission, hints and progress" className="flex h-12 shrink-0 items-center gap-1 px-3">
        <Tab selected={tab === 'mission'} onClick={() => onTab('mission')}>Mission</Tab>
        <Tab selected={tab === 'hints'} onClick={() => onTab('hints')}>Hints</Tab>
        <Tab selected={tab === 'progress'} onClick={() => onTab('progress')}>
          Progress <span className="tabular opacity-70">{done.size}/{MODULES.length}</span>
        </Tab>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        {tab === 'mission' && (
          <div key={module.id} className="rise-in">
            {result && (
              <div role="status" className={`rise-in mb-4 flex items-center gap-3 rounded-2xl px-4 py-3 ring-1 ${result.passed ? 'bg-emerald-50 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/25' : 'bg-amber-50 ring-amber-200 dark:bg-amber-500/10 dark:ring-amber-500/25'}`}>
                <Mascot pose={result.passed ? (fresh ? 'cheer' : 'idle') : 'think'} size={56} className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className={`font-display text-base font-semibold ${result.passed ? 'text-emerald-800 dark:text-emerald-200' : 'text-amber-900 dark:text-amber-100'}`}>{result.passed ? `Cleared. ${module.points} points` : 'Not yet'}</p>
                  <p className={`text-[14px] leading-snug ${result.passed ? 'text-emerald-800 dark:text-emerald-200/85' : 'text-amber-900 dark:text-amber-100/85'}`}>{result.feedback}</p>
                </div>
                {result.passed && next && <Button small primary onClick={() => onOpen(next.id)} icon={<ArrowRight size={14} />}>Next</Button>}
              </div>
            )}

            <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">{area.name} <span aria-hidden="true">·</span> module {index + 1} of {MODULES.length}</p>
            <h1 className="mt-1 flex items-start gap-2 text-[1.4rem] font-bold leading-tight text-slate-900 dark:text-white">
              {module.title}
              {cleared && <span className="mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white" title="Cleared"><Check size={13} strokeWidth={3} /></span>}
            </h1>
            <div className="mt-3 flex flex-wrap gap-1.5 text-[12px] font-medium">
              <span title={IDENTITY_COPY[module.identity].detail} className="flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {module.identity === 'attacker' ? <VenetianMask size={13} /> : <UserRound size={13} />}{IDENTITY_COPY[module.identity].label}
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{KIND_COPY[module.kind]}</span>
              <span className="tabular rounded-full bg-slate-100 px-2.5 py-1 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{module.points} points</span>
            </div>

            <p className="mt-4 max-w-prose text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">{module.situation}</p>

            <div className="mt-4 flex gap-3 rounded-2xl bg-brand-50 px-4 py-3.5 ring-1 ring-brand-200/70 dark:bg-brand-400/10 dark:ring-brand-400/20">
              <Target size={18} className="mt-0.5 shrink-0 text-slate-700 dark:text-brand-300" aria-hidden="true" />
              <p className="text-[15px] font-medium leading-relaxed text-slate-900 dark:text-slate-100">{module.goal}</p>
            </div>

            <h2 className="mt-5 text-base font-semibold text-slate-900 dark:text-white">Way in</h2>
            <ol className="mt-2 space-y-2">
              {module.steps.map((step, i) => (
                <li key={step} className="flex gap-3 text-[15px] leading-relaxed text-slate-700 dark:text-slate-300">
                  <span className="tabular mt-0.5 flex h-5.5 w-5.5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[12px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{i + 1}</span>
                  {step}
                </li>
              ))}
            </ol>

            <div data-tour="start" className="mt-5 overflow-hidden rounded-2xl bg-[#0C0E14] ring-1 ring-slate-900/5 dark:ring-slate-700/60">
              <pre className="whitespace-pre-wrap break-words px-4 pb-2 pt-3.5 text-[13px] leading-relaxed text-[#F2F4F7]"><code><span className="select-none text-[#9BE3C8]">$ </span>{module.start}</code></pre>
              <div className="flex items-center gap-1 px-2 pb-2">
                <button type="button" onClick={() => onType(module.start)} disabled={!canType} className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-[#F7B98F] transition-colors hover:bg-white/10 disabled:opacity-45 disabled:hover:bg-transparent"><CornerDownRight size={14} />Put it in the terminal</button>
                <button type="button" onClick={copy} className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-[#C9CDD6] transition-colors hover:bg-white/10"><Copy size={13} />{copied ? 'Copied' : 'Copy'}</button>
              </div>
            </div>

            <p className="mt-4 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-500 dark:text-slate-400">
              <Terminal size={14} aria-hidden="true" />Tools
              {module.tools.map((tool) => <code key={tool} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[12px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">{tool}</code>)}
            </p>
            {module.identity === 'engineer' && <p className="mt-2 text-[13px] leading-relaxed text-slate-500 dark:text-slate-400">{IDENTITY_COPY.engineer.detail}</p>}
          </div>
        )}

        {tab === 'hints' && (
          <div key={`${module.id}-hints`} className="rise-in">
            <h1 className="text-[1.4rem] font-bold leading-tight text-slate-900 dark:text-white">Stuck on this one?</h1>
            <p className="mt-1.5 max-w-prose text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">Hints are free. The first points you in the right direction, the second is more direct.</p>
            <ol className="mt-4 space-y-3">
              {module.hints.map((hint, i) => (
                <li key={hint}>
                  {i < hints ? (
                    <div className="rise-in flex gap-3 rounded-2xl bg-brand-50 px-4 py-3.5 ring-1 ring-brand-200/70 dark:bg-brand-400/10 dark:ring-brand-400/20">
                      <Lightbulb size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-brand-300" aria-hidden="true" />
                      <p className="max-w-prose text-[15px] leading-relaxed text-slate-800 dark:text-slate-100">{hint}</p>
                    </div>
                  ) : (
                    <Button disabled={i > hints} onClick={() => setOpenHints((now) => ({ ...now, [module.id]: i + 1 }))} icon={<Lightbulb size={15} />}>{i === 0 ? 'Show the first hint' : 'Show the second hint'}</Button>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {tab === 'progress' && <ProgressList done={done} current={module.id} onOpen={onOpen} />}
      </div>
    </section>
  );
}

export function ProgressList({ done, current, onOpen }: { done: Set<string>; current: string; onOpen: (id: string) => void }) {
  return (
    <div className="rise-in space-y-5">
      {AREAS.map((area) => {
        const list = MODULES.filter((m) => m.area === area.id);
        const count = list.filter((m) => done.has(m.id)).length;
        return (
          <div key={area.id}>
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">{area.name}</h2>
              <span className="tabular flex items-center gap-1 text-[13px] text-slate-500 dark:text-slate-400">{count === list.length && <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />}{count} of {list.length}</span>
            </div>
            <p className="text-[13px] text-slate-500 dark:text-slate-400">{area.blurb}</p>
            <ul className="mt-2">
              {list.map((m) => {
                const passed = done.has(m.id);
                const here = m.id === current;
                return (
                  <li key={m.id}>
                    <button type="button" onClick={() => onOpen(m.id)} aria-current={here ? 'true' : undefined} className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition-colors ${here ? 'bg-brand-100 dark:bg-brand-400/15' : 'hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] ${passed ? 'bg-emerald-500 text-white' : 'ring-2 ring-inset ring-slate-300 dark:ring-slate-600'}`}>{passed && <Check size={13} strokeWidth={3} />}</span>
                      <span className="min-w-0 flex-1 font-medium text-slate-800 dark:text-slate-100">{m.title}</span>
                      <span className="tabular shrink-0 text-[13px] text-slate-500 dark:text-slate-400">{m.points}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </div>
  );
}
