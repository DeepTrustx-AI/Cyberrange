import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import { Mascot, type MascotPose } from '../mascot/Mascot';
import { animateMascotHop } from '../mascot/mascotHop';
import { liteMode } from '../../utils/webgl';
import { ROBOLAB_TOUR_STOPS } from './content/tour';
import type { RoboticsTourProps, RobolabTourStop } from './types';

interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
  radius: number;
}

interface PopoverCoords {
  left: number;
  top: number;
}

function rectsOverlap(a: { left: number; top: number; width: number; height: number }, b: DOMRect): boolean {
  return (
    a.left < b.right + 8 &&
    a.left + a.width > b.left - 8 &&
    a.top < b.bottom + 8 &&
    a.top + a.height > b.top - 8
  );
}

function clampPopover(left: number, top: number, width: number, height: number): PopoverCoords {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const minTop = 68;
  const maxTop = Math.max(minTop, vh - height - 16);
  const maxLeft = Math.max(16, vw - width - 16);
  return {
    left: Math.min(Math.max(16, left), maxLeft),
    top: Math.min(Math.max(minTop, top), maxTop),
  };
}

function pickPopoverPosition(
  stop: RobolabTourStop,
  target: RectBox | null,
  cardWidth: number,
  cardHeight: number,
): PopoverCoords {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const terminalEl = document.querySelector('[data-tour="terminal"]');
  const terminalRect = terminalEl ? terminalEl.getBoundingClientRect() : null;
  const missionEl = document.querySelector('[data-tour="mission"]');
  const missionRect = missionEl ? missionEl.getBoundingClientRect() : null;

  const safeLeftPos = (): PopoverCoords => {
    const baseLeft = missionRect ? missionRect.left + 16 : 20;
    const baseTop = missionRect ? Math.max(76, missionRect.top + 68) : 96;
    return clampPopover(baseLeft, baseTop, cardWidth, cardHeight);
  };

  if (!target) {
    return safeLeftPos();
  }

  const gap = 14;
  const alignedBottomLeft =
    target.left < vw * 0.35
      ? target.left
      : target.left + target.width > vw * 0.65
        ? target.left + target.width - cardWidth
        : target.left + target.width / 2 - cardWidth / 2;

  const candidates: Record<string, PopoverCoords> = {
    bottom: clampPopover(alignedBottomLeft, target.top + target.height + gap, cardWidth, cardHeight),
    top: clampPopover(alignedBottomLeft, target.top - cardHeight - gap, cardWidth, cardHeight),
    right: clampPopover(target.left + target.width + gap, target.top + 16, cardWidth, cardHeight),
    left: clampPopover(target.left - cardWidth - gap, target.top + 16, cardWidth, cardHeight),
    'safe-left': safeLeftPos(),
  };

  const order: string[] =
    stop.placement === 'safe-left'
      ? ['safe-left', 'left', 'top', 'bottom', 'right']
      : [stop.placement, 'safe-left', 'left', 'right', 'bottom', 'top'];

  for (const key of order) {
    const pos = candidates[key];
    if (!pos) continue;
    const box = { left: pos.left, top: pos.top, width: cardWidth, height: cardHeight };
    if (terminalRect && terminalRect.width > 0 && terminalRect.height > 0 && rectsOverlap(box, terminalRect)) {
      continue;
    }
    return pos;
  }

  return clampPopover(16, Math.max(76, vh * 0.16), Math.min(cardWidth, vw - 32), cardHeight);
}

export function RoboticsTour({
  open,
  onClose,
  onArriveHelpDock,
  cancelFlip,
  onPreviewSwap,
  onRestorePreviewSwap,
  onWorkspaceInertChange,
}: RoboticsTourProps) {
  const maskId = useId().replace(/:/g, '');
  const titleId = useId();
  const [stepIndex, setStepIndex] = useState(0);
  const [targetBox, setTargetBox] = useState<RectBox | null>(null);
  const [coords, setCoords] = useState<PopoverCoords>({ left: 24, top: 108 });
  const [viewport, setViewport] = useState({ width: 1280, height: 720 });
  const [poseOverride, setPoseOverride] = useState<MascotPose | null>(null);
  const [gliding, setGliding] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);
  const primaryBtnRef = useRef<HTMLButtonElement>(null);
  const mascotWrapRef = useRef<HTMLDivElement>(null);
  const glideElRef = useRef<HTMLDivElement>(null);
  const prevMascotRectRef = useRef<DOMRect | null>(null);
  const previewActiveRef = useRef(false);
  const previewTimersRef = useRef<number[]>([]);
  const glideAnimRef = useRef<Animation | null>(null);
  const glideRafRef = useRef<number | null>(null);
  const hopAnimRef = useRef<Animation | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (glideRafRef.current !== null) {
        window.cancelAnimationFrame(glideRafRef.current);
        glideRafRef.current = null;
      }
      glideAnimRef.current?.cancel();
      glideAnimRef.current = null;
      hopAnimRef.current?.cancel();
      hopAnimRef.current = null;
    };
  }, []);

  const callbacksRef = useRef({
    onClose,
    onArriveHelpDock,
    cancelFlip,
    onPreviewSwap,
    onRestorePreviewSwap,
    onWorkspaceInertChange,
  });
  callbacksRef.current = {
    onClose,
    onArriveHelpDock,
    cancelFlip,
    onPreviewSwap,
    onRestorePreviewSwap,
    onWorkspaceInertChange,
  };

  const clearPreviewTimers = useCallback(() => {
    for (const id of previewTimersRef.current) {
      window.clearTimeout(id);
    }
    previewTimersRef.current = [];
  }, []);

  const restorePreviewIfNeeded = useCallback(() => {
    clearPreviewTimers();
    if (previewActiveRef.current) {
      previewActiveRef.current = false;
      callbacksRef.current.cancelFlip();
      callbacksRef.current.onRestorePreviewSwap();
    }
  }, [clearPreviewTimers]);

  const measureCurrentStop = useCallback((index: number) => {
    const stop = ROBOLAB_TOUR_STOPS[index];
    if (!stop) return;
    callbacksRef.current.cancelFlip();
    setViewport({ width: window.innerWidth, height: window.innerHeight });

    let targetEl = document.querySelector(stop.target) as HTMLElement | null;
    if (!targetEl && stop.target === '[data-tour="layout-control"]') {
      targetEl = document.querySelector('[data-tour="focus-controls"]') as HTMLElement | null;
    }
    let measured: RectBox | null = null;
    if (targetEl) {
      const rect = targetEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const style = window.getComputedStyle(targetEl);
        const rawRadius = Number.parseFloat(style.borderTopLeftRadius) || 0;
        const pad = 5;
        const left = Math.max(8, rect.left - pad);
        const top = Math.max(4, rect.top - pad);
        const right = Math.min(window.innerWidth - 8, rect.right + pad);
        const bottom = Math.min(window.innerHeight - 8, rect.bottom + pad);
        const width = Math.max(0, right - left);
        const height = Math.max(0, bottom - top);
        const isPill = rawRadius >= 999 || (rawRadius > 0 && rawRadius >= rect.height / 2 - 1);
        const radius = isPill
          ? Math.round(height / 2)
          : Math.min(18, (rawRadius > 0 ? rawRadius : 10) + 4);
        measured = {
          left,
          top,
          width,
          height,
          radius,
        };
      }
    }
    setTargetBox(measured);

    const cardWidth = Math.min(360, window.innerWidth - 24);
    const cardHeight = popoverRef.current?.offsetHeight || 220;
    setCoords(pickPopoverPosition(stop, measured, cardWidth, cardHeight));
  }, []);

  const finishWithGlide = useCallback(
    (completed: boolean) => {
      restorePreviewIfNeeded();
      callbacksRef.current.onWorkspaceInertChange(false);

      const reduced =
        liteMode() || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const helpEl = document.querySelector('[data-tour="help-dock"]') as HTMLElement | null;
      const fromRect = mascotWrapRef.current?.getBoundingClientRect() ?? null;
      const toRect = helpEl?.getBoundingClientRect() ?? null;

      if (popoverRef.current) {
        try {
          if (popoverRef.current.matches(':popover-open')) {
            popoverRef.current.hidePopover();
          }
        } catch {
          void 0;
        }
      }

      if (reduced || !fromRect || !toRect || toRect.width === 0) {
        callbacksRef.current.onArriveHelpDock();
        callbacksRef.current.onClose(completed);
        return;
      }

      setGliding(true);
      if (glideRafRef.current !== null) {
        window.cancelAnimationFrame(glideRafRef.current);
      }
      glideRafRef.current = window.requestAnimationFrame(() => {
        glideRafRef.current = null;
        if (!mountedRef.current) return;
        const clone = glideElRef.current;
        if (!clone || typeof clone.animate !== 'function') {
          setGliding(false);
          callbacksRef.current.onArriveHelpDock();
          callbacksRef.current.onClose(completed);
          return;
        }

        const startX = fromRect.left + fromRect.width / 2 - 24;
        const startY = fromRect.top + fromRect.height / 2 - 24;
        const endX = toRect.left + 18 - 24;
        const endY = toRect.top + toRect.height / 2 - 24;
        const midX = (startX + endX) / 2;
        const ctrlY = Math.max(12, Math.min(startY, endY) - 86);

        const bezier = (t: number) => {
          const u = 1 - t;
          const x = u * u * startX + 2 * u * t * midX + t * t * endX;
          const y = u * u * startY + 2 * u * t * ctrlY + t * t * endY;
          return { x, y };
        };

        const frames = [0, 0.18, 0.38, 0.58, 0.78, 0.92, 1].map((t) => {
          const pt = bezier(t);
          const scale = 1 - 0.45 * t;
          const tilt = Math.sin(t * Math.PI) * -10;
          return {
            transform: `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) scale(${scale.toFixed(3)}) rotate(${tilt.toFixed(1)}deg)`,
            opacity: t > 0.9 ? 0.35 : 1,
            offset: t,
          };
        });

        glideAnimRef.current?.cancel();
        const anim = clone.animate(frames, {
          duration: 1150,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        });
        glideAnimRef.current = anim;
        anim.onfinish = () => {
          glideAnimRef.current = null;
          if (!mountedRef.current) return;
          setGliding(false);
          callbacksRef.current.onArriveHelpDock();
          callbacksRef.current.onClose(completed);
        };
        anim.oncancel = () => {
          glideAnimRef.current = null;
          if (mountedRef.current) setGliding(false);
        };
      });
    },
    [restorePreviewIfNeeded],
  );

  useEffect(() => {
    if (!open) {
      restorePreviewIfNeeded();
      callbacksRef.current.onWorkspaceInertChange(false);
      setPoseOverride(null);
      return;
    }
    setStepIndex(0);
    setGliding(false);
    setPoseOverride(null);
    callbacksRef.current.onWorkspaceInertChange(true);
    return () => {
      restorePreviewIfNeeded();
      callbacksRef.current.onWorkspaceInertChange(false);
      if (glideRafRef.current !== null) {
        window.cancelAnimationFrame(glideRafRef.current);
        glideRafRef.current = null;
      }
      glideAnimRef.current?.cancel();
      glideAnimRef.current = null;
      hopAnimRef.current?.cancel();
      hopAnimRef.current = null;
    };
  }, [open, restorePreviewIfNeeded]);

  useEffect(() => {
    if (!open || gliding) return;
    const el = popoverRef.current;
    if (el && 'showPopover' in el) {
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover();
        }
      } catch {
        void 0;
      }
    }
    const focusTimer = window.setTimeout(() => {
      primaryBtnRef.current?.focus();
    }, 30);
    return () => {
      window.clearTimeout(focusTimer);
      if (el && 'hidePopover' in el) {
        try {
          if (el.matches(':popover-open')) {
            el.hidePopover();
          }
        } catch {
          void 0;
        }
      }
    };
  }, [open, gliding]);

  useLayoutEffect(() => {
    if (!open || gliding) return;
    measureCurrentStop(stepIndex);

    const onResize = () => measureCurrentStop(stepIndex);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, gliding, stepIndex, measureCurrentStop]);

  useEffect(() => {
    if (!open || gliding) return;
    const mascotEl = mascotWrapRef.current;
    const prevRect = prevMascotRectRef.current;
    if (mascotEl && prevRect && !liteMode()) {
      prevMascotRectRef.current = null;
      const nextRect = mascotEl.getBoundingClientRect();
      if (Math.hypot(nextRect.left - prevRect.left, nextRect.top - prevRect.top) > 12) {
        setPoseOverride('hop');
        hopAnimRef.current?.cancel();
        const anim = animateMascotHop(mascotEl, prevRect, nextRect);
        hopAnimRef.current = anim;
        if (anim) {
          anim.onfinish = () => {
            if (hopAnimRef.current === anim) hopAnimRef.current = null;
            if (mountedRef.current) setPoseOverride(null);
          };
          anim.oncancel = () => {
            if (hopAnimRef.current === anim) hopAnimRef.current = null;
          };
        } else {
          setPoseOverride(null);
        }
      }
    }
    return () => {
      hopAnimRef.current?.cancel();
      hopAnimRef.current = null;
    };
  }, [open, gliding, stepIndex, coords.left, coords.top]);

  useEffect(() => {
    if (!open || gliding) return;
    const stop = ROBOLAB_TOUR_STOPS[stepIndex];
    restorePreviewIfNeeded();
    if (!stop || stop.action !== 'swap-preview') return;

    const t1 = window.setTimeout(() => {
      previewActiveRef.current = true;
      setPoseOverride('hop');
      callbacksRef.current.onPreviewSwap();
    }, 480);

    const t2 = window.setTimeout(() => {
      if (previewActiveRef.current) {
        previewActiveRef.current = false;
        callbacksRef.current.onRestorePreviewSwap();
        setPoseOverride('nod');
      }
    }, 1820);

    const t3 = window.setTimeout(() => {
      setPoseOverride(null);
      measureCurrentStop(stepIndex);
    }, 2240);

    previewTimersRef.current = [t1, t2, t3];
    return () => {
      restorePreviewIfNeeded();
    };
  }, [open, gliding, stepIndex, restorePreviewIfNeeded, measureCurrentStop]);

  const goToStep = useCallback(
    (nextIndex: number) => {
      restorePreviewIfNeeded();
      if (mascotWrapRef.current) {
        prevMascotRectRef.current = mascotWrapRef.current.getBoundingClientRect();
      }
      setStepIndex(nextIndex);
    },
    [restorePreviewIfNeeded],
  );

  useEffect(() => {
    if (!open || gliding) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finishWithGlide(false);
      } else if (event.key === 'ArrowRight') {
        if (stepIndex < ROBOLAB_TOUR_STOPS.length - 1) {
          event.preventDefault();
          goToStep(stepIndex + 1);
        }
      } else if (event.key === 'ArrowLeft') {
        if (stepIndex > 0) {
          event.preventDefault();
          goToStep(stepIndex - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, gliding, stepIndex, goToStep, finishWithGlide]);

  if (!open && !gliding) return null;

  const stop = ROBOLAB_TOUR_STOPS[stepIndex] ?? ROBOLAB_TOUR_STOPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === ROBOLAB_TOUR_STOPS.length - 1;
  const activePose: MascotPose = poseOverride ?? stop.pose;

  return (
    <>
      {open && !gliding && (
        <>
          <svg
            className="robolab-tour-scrim"
            viewBox={`0 0 ${viewport.width} ${viewport.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <mask id={`rl-tour-mask-${maskId}`}>
                <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="#ffffff" />
                {targetBox && (
                  <rect
                    x={targetBox.left}
                    y={targetBox.top}
                    width={targetBox.width}
                    height={targetBox.height}
                    rx={targetBox.radius}
                    ry={targetBox.radius}
                    fill="#000000"
                  />
                )}
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width={viewport.width}
              height={viewport.height}
              fill="rgba(16, 13, 11, 0.52)"
              mask={`url(#rl-tour-mask-${maskId})`}
            />
          </svg>

          {targetBox && (
            <div
              className="robolab-tour-glow"
              aria-hidden="true"
              style={{
                left: 0,
                top: 0,
                width: `${targetBox.width}px`,
                height: `${targetBox.height}px`,
                borderRadius: `${targetBox.radius}px`,
                transform: `translate3d(${targetBox.left}px, ${targetBox.top}px, 0)`,
              }}
            />
          )}

          <div
            ref={popoverRef}
            popover="manual"
            role="dialog"
            aria-labelledby={titleId}
            className="robolab-tour-popover"
            style={{
              left: 0,
              top: 0,
              transform: `translate3d(${coords.left}px, ${coords.top}px, 0)`,
            }}
          >
            <div className="robolab-tour-card">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    ref={mascotWrapRef}
                    className="robolab-tour-mascot-badge flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-200/70 bg-brand-50/90 dark:border-brand-500/30 dark:bg-brand-600/15"
                    aria-hidden="true"
                  >
                    <Mascot
                      pose={activePose}
                      dir={stop.dir}
                      size={36}
                      interactive={false}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold tabular text-brand-800 dark:bg-brand-600/20 dark:text-brand-200">
                        Step {stepIndex + 1} of {ROBOLAB_TOUR_STOPS.length}
                      </span>
                      <div className="flex items-center gap-1" aria-hidden="true">
                        {ROBOLAB_TOUR_STOPS.map((item, idx) => (
                          <span
                            key={item.id}
                            className={`h-1.5 rounded-full transition-transform ${
                              idx === stepIndex
                                ? 'w-4 bg-brand-600 dark:bg-brand-400'
                                : idx < stepIndex
                                  ? 'w-1.5 bg-emerald-500'
                                  : 'w-1.5 bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <h2
                      id={titleId}
                      className="mt-1.5 font-display text-base font-bold leading-snug tracking-tight text-slate-900 dark:text-white"
                    >
                      {stop.title}
                    </h2>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => finishWithGlide(false)}
                  aria-label="Skip guided tour"
                  className="-mr-1 -mt-1 shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              <p className="mt-2.5 text-sm leading-6 text-slate-600 dark:text-slate-300">
                {stop.body}
              </p>

              <div className="mt-4 flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => finishWithGlide(false)}
                  className="rounded-full px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  Skip tour
                </button>

                <div className="flex items-center gap-1.5">
                  {!isFirst && (
                    <button
                      type="button"
                      onClick={() => goToStep(stepIndex - 1)}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      Back
                    </button>
                  )}
                  <button
                    ref={primaryBtnRef}
                    type="button"
                    onClick={() => {
                      if (isLast) {
                        finishWithGlide(true);
                      } else {
                        goToStep(stepIndex + 1);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 dark:bg-brand-600 dark:hover:bg-brand-700"
                  >
                    {isLast ? (
                      <>
                        Finish
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        Next
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {gliding && (
        <div ref={glideElRef} className="robolab-tour-glide-clone" aria-hidden="true">
          <Mascot pose="hop" size={48} interactive={false} />
        </div>
      )}
    </>
  );
}
