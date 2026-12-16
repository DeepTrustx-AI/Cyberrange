import { useEffect, useRef, type ReactNode } from 'react';

// Small pieces the workspace shares, in the platform's own shapes: pill buttons,
// pill tabs, and a dialog that keeps focus and closes on Escape.

interface ButtonProps {
  children: ReactNode;
  onClick?: () => void;
  primary?: boolean;
  ghost?: boolean;
  small?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  label?: string;
  expanded?: boolean;
  tour?: string;
  autoFocus?: boolean;
}

export function Button({ children, onClick, primary, ghost, small, disabled, icon, label, expanded, tour, autoFocus }: ButtonProps) {
  const size = small ? 'h-8 px-3 text-[13px]' : 'h-10 px-4 text-sm';
  const look = primary
    ? 'bg-brand-600 text-white shadow-md shadow-brand-600/20 hover:bg-brand-700 font-semibold'
    : ghost
      ? 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 font-medium'
      : 'bg-white text-slate-700 ring-1 ring-slate-200 shadow-xs hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800 font-medium';
  return (
    <button
      type="button" onClick={onClick} disabled={disabled} aria-label={label} aria-expanded={expanded} data-tour={tour} autoFocus={autoFocus}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full transition-[background-color,transform,opacity] duration-150 enabled:active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 ${size} ${look}`}
    >
      {icon}
      {children}
    </button>
  );
}

export function Tab({ selected, onClick, children, icon, disabled }: { selected: boolean; onClick: () => void; children: ReactNode; icon?: ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button" role="tab" aria-selected={selected} onClick={onClick} disabled={disabled}
      className={`flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition-colors disabled:opacity-50 ${
        selected ? 'bg-brand-100 text-slate-900 dark:bg-brand-400/15 dark:text-brand-300' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

export function Dialog({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); close.current(); }
      if (event.key !== 'Tab' || !box.current) return;
      const stops = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, [href], [tabindex="0"]')];
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      before?.focus?.();
    };
  }, []);
  return (
    <div className="fade-in fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 p-4 dark:bg-slate-950/70" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`rise-in flex max-h-[86vh] w-full flex-col overflow-hidden rounded-[32px] bg-white shadow-2xl ring-1 ring-slate-200/70 outline-none dark:bg-slate-900 dark:ring-slate-800 ${wide ? 'max-w-4xl' : 'max-w-lg'}`}>
        <h2 className="px-6 pb-3 pt-5 text-xl font-bold text-slate-900 dark:text-white">{title}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-slate-200/70 px-6 py-4 dark:border-slate-800">{footer}</div>}
      </div>
    </div>
  );
}
