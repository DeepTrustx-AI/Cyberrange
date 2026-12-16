import { useCallback, useRef, useState, type CSSProperties, type ReactNode } from 'react';

interface SplitProps {
  direction: 'row' | 'column';
  /** Share of the space the first pane gets, in percent. */
  initial: number;
  min?: number;
  max?: number;
  storageKey: string;
  label: string;
  first: ReactNode;
  second: ReactNode;
  /** Show only one side; the other stays mounted, so a terminal keeps its session. */
  only?: 'first' | 'second' | null;
}

const read = (key: string, fallback: number) => {
  try {
    const n = Number(localStorage.getItem(key));
    return n > 0 && n < 100 ? n : fallback;
  } catch { return fallback; }
};

// Two panes with a handle between them: drag it, or focus it and use the arrow keys.
// Double-click puts it back.
export function Split({ direction, initial, min = 25, max = 75, storageKey, label, first, second, only = null }: SplitProps) {
  const box = useRef<HTMLDivElement>(null);
  const [share, setShare] = useState(() => read(storageKey, initial));
  const row = direction === 'row';

  const set = useCallback((value: number) => {
    const next = Math.round(Math.min(max, Math.max(min, value)) * 10) / 10;
    setShare(next);
    try { localStorage.setItem(storageKey, String(next)); } catch { /* storage is off: the size just is not kept */ }
  }, [max, min, storageKey]);

  const pane = (side: 'first' | 'second'): CSSProperties => {
    if (only) return only === side ? { flex: '1 1 0%' } : { display: 'none' };
    return side === 'first' ? { flex: `0 0 calc(${share}% - 5px)` } : { flex: '1 1 0%' };
  };

  return (
    <div ref={box} className={`flex h-full min-h-0 w-full min-w-0 ${row ? 'flex-row' : 'flex-col'}`}>
      <div className="min-h-0 min-w-0" style={pane('first')}>{first}</div>
      {!only && (
        <div
          role="separator" tabIndex={0} aria-label={label} aria-orientation={row ? 'vertical' : 'horizontal'}
          aria-valuenow={Math.round(share)} aria-valuemin={min} aria-valuemax={max}
          className={`group flex shrink-0 touch-none items-center justify-center rounded-full ${row ? 'w-2.5 cursor-col-resize' : 'h-2.5 cursor-row-resize'}`}
          onDoubleClick={() => set(initial)}
          onKeyDown={(event) => {
            const step = { ArrowLeft: row ? -2 : 0, ArrowRight: row ? 2 : 0, ArrowUp: row ? 0 : -2, ArrowDown: row ? 0 : 2 }[event.key];
            if (step) { event.preventDefault(); set(share + step); }
          }}
          onPointerDown={(event) => {
            event.preventDefault();
            const handle = event.currentTarget;
            handle.setPointerCapture(event.pointerId);
            const move = (e: PointerEvent) => {
              const r = box.current!.getBoundingClientRect();
              set(row ? ((e.clientX - r.left) / r.width) * 100 : ((e.clientY - r.top) / r.height) * 100);
            };
            const up = () => {
              handle.removeEventListener('pointermove', move);
              handle.removeEventListener('pointerup', up);
              handle.removeEventListener('pointercancel', up);
            };
            handle.addEventListener('pointermove', move);
            handle.addEventListener('pointerup', up);
            handle.addEventListener('pointercancel', up);
          }}
        >
          <span className={`rounded-full bg-slate-300 transition-colors group-hover:bg-brand-400 group-focus-visible:bg-brand-400 dark:bg-slate-700 ${row ? 'h-9 w-1' : 'h-1 w-9'}`} />
        </div>
      )}
      <div className="min-h-0 min-w-0" style={pane('second')}>{second}</div>
    </div>
  );
}
