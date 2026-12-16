import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Mascot, type MascotPointDir } from '../mascot/Mascot';
import { Button } from './parts';

interface TourStep { target: string; title: string; text: string }

const STEPS: TourStep[] = [
  { target: 'map', title: 'This is your lab', text: 'Each building is a real part of it. The four on the raised platform are inside Kubernetes. Select a building to go closer.' },
  { target: 'mission', title: 'One mission at a time', text: 'What went wrong, what to achieve and where to start. Hints are free, and they sit in the next tab.' },
  { target: 'terminal', title: 'A real terminal', text: 'It opens inside your own cluster, with every tool you need. For some modules a file tab appears beside it.' },
  { target: 'check', title: 'No answers to type in', text: 'When you think you are done, the checker looks at the cluster itself and tells you what is still missing.' },
  { target: 'picker', title: 'Go in any order', text: 'All 24 modules are open from the start. Every one you clear drops a block in front of its building.' },
  { target: 'help', title: 'I will be up here', text: 'Open Help to see the opening again, retake this tour or look up a word.' },
];

const WIDTH = 320;
const GAP = 16;

export function Tour({ onClose, onStep }: { onClose: () => void; onStep: (target: string) => void }) {
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [height, setHeight] = useState(190);
  const bubble = useRef<HTMLDivElement>(null);
  const step = STEPS[index];
  const last = index === STEPS.length - 1;

  useEffect(() => { onStep(step.target); }, [onStep, step.target]);

  useLayoutEffect(() => {
    const measure = () => {
      const el = [...document.querySelectorAll<HTMLElement>(`[data-tour="${step.target}"]`)].find((n) => n.offsetWidth > 0);
      setBox(el ? el.getBoundingClientRect() : null);
      if (bubble.current) setHeight(bubble.current.offsetHeight);
    };
    measure();
    const timer = window.setTimeout(measure, 80);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', measure);
    };
  }, [step.target]);

  useEffect(() => {
    bubble.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowRight' && !last) setIndex((i) => i + 1);
      if (event.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [index, last, onClose]);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(WIDTH, vw - 24);
  let left = (vw - width) / 2;
  let top = (vh - height) / 2;
  let dir: MascotPointDir = 'down';
  if (box) {
    const tall = height + 60;
    if (vw - box.right > width + GAP * 2) { left = box.right + GAP; top = box.top + Math.min(box.height / 2, 260) - height / 2; dir = 'left'; }
    else if (box.left > width + GAP * 2) { left = box.left - width - GAP; top = box.top + Math.min(box.height / 2, 260) - height / 2; dir = 'right'; }
    else if (vh - box.bottom > tall + GAP) { left = box.left + box.width / 2 - width / 2; top = box.bottom + GAP + 52; dir = 'up'; }
    else { left = box.left + box.width / 2 - width / 2; top = box.top - height - GAP; dir = 'down'; }
    if (box.height < 60 && dir !== 'up' && dir !== 'down') top = box.bottom > vh / 2 ? box.bottom - height : box.top + 52;
  }
  left = Math.min(Math.max(12, left), vw - width - 12);
  top = Math.min(Math.max(64, top), vh - height - 12);

  return (
    <div className="fixed inset-0 z-50">
      {box
        ? <div className="kw-ring pointer-events-none absolute rounded-[30px] ring-2 ring-brand-300" style={{ left: box.left - 4, top: box.top - 4, width: box.width + 8, height: box.height + 8, borderRadius: box.height < 60 ? 999 : 30 }} />
        : <div className="absolute inset-0 bg-slate-950/50" />}
      <div
        ref={bubble} tabIndex={-1} role="dialog" aria-modal="true" aria-label={step.title}
        className="absolute rounded-3xl bg-white p-5 shadow-2xl ring-1 ring-slate-200/70 outline-none transition-[left,top] duration-300 ease-[var(--ease-out-expo)] dark:bg-slate-900 dark:ring-slate-700"
        style={{ left, top, width }}
      >
        <div className="absolute -top-[46px] left-4"><Mascot pose={last ? 'wave' : 'point'} dir={dir} size={60} /></div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{step.title}</h2>
          <span className="tabular shrink-0 text-[13px] text-slate-500 dark:text-slate-400">{index + 1} of {STEPS.length}</span>
        </div>
        <p className="mt-1.5 text-[15px] leading-relaxed text-slate-600 dark:text-slate-300" aria-live="polite">{step.text}</p>
        <div className="mt-4 flex items-center gap-2">
          {!last && <Button small ghost onClick={onClose}>Skip tour</Button>}
          <span className="flex-1" />
          {index > 0 && <Button small onClick={() => setIndex((i) => i - 1)}>Back</Button>}
          <Button small primary onClick={() => (last ? onClose() : setIndex((i) => i + 1))}>{last ? 'Start working' : 'Next'}</Button>
        </div>
      </div>
    </div>
  );
}
