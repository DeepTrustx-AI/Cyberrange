import { useCallback, useEffect, useId, useRef } from 'react';
import {
  BookOpen,
  Box,
  Compass,
  Download,
  Film,
  Monitor,
  Snowflake,
  X,
} from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import type { HelpMascotDockProps } from './types';

export function HelpMascotDock({
  beaconActive,
  arrivalNotice,
  onDismissArrival,
  onOpenGlossary,
  graphicsChoice,
  onToggleGraphics,
  seatStatus,
  freezing,
  onFreezeBreak,
  downloadEnabled,
  downloadFeatureEnabled = false,
  downloadUrl,
  onDownloadWork,
  downloadingWork = false,
  onReplayStory,
  onReplayTour,
  onOpen3dGuide,
  registerPopover,
}: HelpMascotDockProps) {
  const popoverId = useId();
  const popoverRef = useRef<HTMLDivElement>(null);

  const setPopoverNode = useCallback(
    (node: HTMLDivElement | null) => {
      popoverRef.current = node;
      registerPopover?.(node);
    },
    [registerPopover],
  );

  const hidePopover = useCallback(() => {
    const el = popoverRef.current;
    if (!el || !('hidePopover' in el)) return;
    try {
      if (el.matches(':popover-open')) {
        el.hidePopover();
      }
    } catch {
      void 0;
    }
  }, []);

  useEffect(() => {
    if (registerPopover) return;
    const onWindowBlur = () => hidePopover();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hidePopover();
    };
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [hidePopover, registerPopover]);

  const graphicsLabel =
    graphicsChoice === 'lite' ? 'Lite' : graphicsChoice === 'full' ? 'Full' : 'Auto';

  return (
    <div className="relative flex items-center">
      <button
        type="button"
        data-tour="help-dock"
        popoverTarget={popoverId}
        onClick={() => onDismissArrival?.()}
        className={`robolab-help-trigger inline-flex h-9 items-center gap-1.5 rounded-full border border-brand-300/90 bg-brand-50 pl-2 pr-3.5 text-xs font-semibold text-brand-900 shadow-xs hover:bg-brand-100 dark:border-brand-500/45 dark:bg-brand-600/20 dark:text-brand-100 dark:hover:bg-brand-600/30 ${
          beaconActive ? 'robolab-help-beacon border-brand-500 ring-2 ring-brand-400/60' : ''
        }`}
      >
        <Mascot pose="idle" size={24} interactive={false} />
        <span>Help</span>
      </button>

      {arrivalNotice && (
        <div
          role="status"
          aria-live="polite"
          onPointerEnter={() => onDismissArrival?.()}
          className="robolab-help-arrival inline-flex items-center gap-1.5"
        >
          <span>{arrivalNotice}</span>
          <button
            type="button"
            onClick={() => onDismissArrival?.()}
            aria-label="Dismiss arrival tip"
            className="inline-flex rounded-full p-0.5 opacity-80 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        id={popoverId}
        ref={setPopoverNode}
        popover="auto"
        className="robolab-help-popover"
      >
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
          <div className="rounded-2xl bg-brand-50 p-1.5 dark:bg-brand-600/15">
            <Mascot pose="wave" size={42} interactive={false} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Kavach-3 guide
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Quick workflow, glossary, and seat utilities
            </p>
          </div>
        </div>

        <div className="space-y-4 p-4">
          <section aria-label="Quick workflow tips">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Quick workflow
            </p>
            <ul className="mt-2 space-y-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
              <li>
                Test freely: run <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800 dark:bg-slate-800 dark:text-slate-100">seat-check --practice</code> as often as you like
              </li>
              <li>
                Focus one pane: press <kbd className="rounded border border-slate-200 px-1 py-0.5 font-mono text-xs dark:border-slate-700">Alt+1</kbd>, <kbd className="rounded border border-slate-200 px-1 py-0.5 font-mono text-xs dark:border-slate-700">Alt+2</kbd>, or <kbd className="rounded border border-slate-200 px-1 py-0.5 font-mono text-xs dark:border-slate-700">Alt+3</kbd>
              </li>
              <li>
                Edit starter files: click any <strong className="font-semibold text-slate-800 dark:text-slate-100">Edit</strong> chip in Brief or type <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800 dark:bg-slate-800 dark:text-slate-100">nano</code>
              </li>
            </ul>
          </section>

          <section aria-label="Reference and seat utilities" className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                hidePopover();
                onOpenGlossary();
              }}
              className="col-span-2 inline-flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <span className="inline-flex items-center gap-2">
                <BookOpen className="h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                <span>Plain-English Glossary</span>
              </span>
              <span className="text-xs font-normal text-slate-600 dark:text-slate-400">21 terms</span>
            </button>

            {onOpen3dGuide && (
              <button
                type="button"
                disabled={seatStatus !== 'RUNNING'}
                onClick={() => {
                  hidePopover();
                  onOpen3dGuide();
                }}
                title={
                  seatStatus === 'RUNNING'
                    ? 'Walk through the live Lichtblick 3D controls step by step'
                    : 'Launch your Kavach-3 seat first to start the live 3D viewer guide'
                }
                className="col-span-2 inline-flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <span className="inline-flex min-w-0 items-center gap-2 truncate">
                  <Box className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="truncate">3D Viewer Live Guide</span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-xs font-normal text-slate-600 dark:text-slate-400">
                  {seatStatus === 'RUNNING' ? '7 steps' : 'Launch seat first'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleGraphics}
              className={`inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:bg-slate-800 ${
                seatStatus === 'RUNNING' ? '' : 'col-span-2'
              }`}
            >
              <Monitor className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
              <span>Graphics: {graphicsLabel}</span>
            </button>

            {seatStatus === 'RUNNING' && (
              <button
                type="button"
                disabled={freezing}
                onClick={() => {
                  hidePopover();
                  onFreezeBreak();
                }}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-left text-xs font-semibold text-amber-900 hover:bg-amber-100/70 disabled:opacity-50 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20"
              >
                <Snowflake className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{freezing ? 'Pausing...' : 'Freeze break'}</span>
              </button>
            )}

            {downloadEnabled && onDownloadWork ? (
              <button
                type="button"
                disabled={downloadingWork}
                onClick={() => {
                  hidePopover();
                  onDownloadWork();
                }}
                className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/70 disabled:opacity-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{downloadingWork ? 'Preparing archive...' : 'Download my work (.tar.gz)'}</span>
              </button>
            ) : downloadEnabled && downloadUrl ? (
              <a
                href={downloadUrl}
                download
                onClick={() => hidePopover()}
                className="col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100/70 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Download my work (.tar.gz)</span>
              </a>
            ) : downloadFeatureEnabled && seatStatus !== 'RUNNING' && seatStatus !== 'FROZEN' ? (
              <button
                type="button"
                disabled
                title="Launch your Kavach-3 seat to download your ~/labs workspace (.tar.gz)"
                className="col-span-2 inline-flex cursor-not-allowed items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 opacity-75 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400"
              >
                <span className="inline-flex min-w-0 items-center gap-2 truncate">
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Download work (.tar.gz)</span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-[11px] font-normal">Launch seat first</span>
              </button>
            ) : null}
          </section>

          <div className="flex items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                hidePopover();
                onReplayStory();
              }}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              Replay briefing
            </button>
            <button
              type="button"
              onClick={() => {
                hidePopover();
                onReplayTour();
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 dark:bg-brand-600 dark:hover:bg-brand-700"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              Replay tour
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
