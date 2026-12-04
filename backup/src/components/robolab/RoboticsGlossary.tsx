import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookOpen, Search, X } from 'lucide-react';
import {
  GLOSSARY_CATEGORY_LABELS,
  GLOSSARY_CATEGORY_ORDER,
  ROBOLAB_GLOSSARY_TERMS,
} from './content/glossary';
import type { RoboticsGlossaryProps, RobolabGlossaryCategory } from './types';

export function RoboticsGlossary({ open, highlightTermId, onClose }: RoboticsGlossaryProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pointerStartedOutsideRef = useRef(false);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<RobolabGlossaryCategory | 'all'>('all');
  const [flashedId, setFlashedId] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.setAttribute('closedby', 'any');
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (highlightTermId) {
        setQuery('');
        setCategory('all');
      }
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, highlightTermId]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };

    const supportsClosedBy = 'closedBy' in HTMLDialogElement.prototype;
    const isOutside = (event: PointerEvent) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (supportsClosedBy) return;
      pointerStartedOutsideRef.current = event.target === dialog && isOutside(event);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (supportsClosedBy) return;
      if (pointerStartedOutsideRef.current && event.target === dialog && isOutside(event)) {
        dialog.close('backdrop');
      }
      pointerStartedOutsideRef.current = false;
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dialog.open) {
        event.preventDefault();
        event.stopPropagation();
        dialog.close('escape');
      }
    };

    dialog.addEventListener('close', handleClose);
    dialog.addEventListener('keydown', handleKeyDown, true);
    dialog.addEventListener('pointerdown', handlePointerDown);
    dialog.addEventListener('pointerup', handlePointerUp);
    return () => {
      dialog.removeEventListener('close', handleClose);
      dialog.removeEventListener('keydown', handleKeyDown, true);
      dialog.removeEventListener('pointerdown', handlePointerDown);
      dialog.removeEventListener('pointerup', handlePointerUp);
    };
  }, [onClose]);

  useEffect(() => {
    if (!open || !highlightTermId) {
      setFlashedId(null);
      return;
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const frame = window.requestAnimationFrame(() => {
      const node = itemRefs.current[highlightTermId];
      if (node) {
        node.scrollIntoView({
          block: 'center',
          behavior: reduced ? 'auto' : 'smooth',
        });
        setFlashedId(highlightTermId);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, highlightTermId]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ROBOLAB_GLOSSARY_TERMS.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false;
      if (!needle) return true;
      return (
        entry.term.toLowerCase().includes(needle) ||
        entry.fullForm.toLowerCase().includes(needle) ||
        entry.plainEnglish.toLowerCase().includes(needle) ||
        entry.usedIn.some((code) => code.includes(needle))
      );
    });
  }, [query, category]);

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className="robolab-glossary-dialog">
      <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="min-w-0">
          <h2
            id={titleId}
            className="flex items-center gap-2 font-display text-lg font-bold text-slate-900 dark:text-white"
          >
            <BookOpen className="h-5 w-5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
            Plain-English robotics glossary
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {ROBOLAB_GLOSSARY_TERMS.length} terms across ROS 2 Jazzy, Gazebo Harmonic, Nav2, MoveIt 2, and grading.
          </p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close('button')}
          aria-label="Close glossary"
          className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/40">
        <label className="relative block">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by term, acronym, topic, or lab (e.g. TF2, s4, Nav2)..."
            className="w-full rounded-full border border-slate-200 bg-white py-2 pl-9 pr-4 text-sm text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </label>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              category === 'all'
                ? 'bg-brand-600 text-white dark:bg-brand-600'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            All ({ROBOLAB_GLOSSARY_TERMS.length})
          </button>
          {GLOSSARY_CATEGORY_ORDER.map((cat) => (
            <button
              key={cat}
              type="button"
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                category === cat
                  ? 'bg-brand-600 text-white dark:bg-brand-600'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700 dark:hover:bg-slate-800'
              }`}
            >
              {GLOSSARY_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>
      </div>

      <div className="robolab-scroll-well min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No glossary entries matched your filter. Try clearing the search box.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {filtered.map((entry, idx) => {
              const highlighted = flashedId === entry.id;
              const deferredClass = idx >= 4 ? 'robolab-deferred-row' : '';
              return (
                <li
                  key={entry.id}
                  ref={(el) => {
                    itemRefs.current[entry.id] = el;
                  }}
                  className={`${deferredClass} ${
                    highlighted ? 'robolab-glossary-highlight ring-2 ring-brand-400' : ''
                  } rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {entry.term}
                      </span>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        {entry.fullForm}
                      </span>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {GLOSSARY_CATEGORY_LABELS[entry.category]}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm leading-6 text-slate-700 dark:text-slate-200">
                    {entry.plainEnglish}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-slate-400">Used in:</span>
                    {entry.usedIn.map((code) => (
                      <span
                        key={code}
                        className="rounded-full bg-brand-50 px-2 py-0.5 font-mono text-xs font-medium text-brand-800 dark:bg-brand-600/15 dark:text-brand-200"
                      >
                        {code}
                      </span>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </dialog>
  );
}
