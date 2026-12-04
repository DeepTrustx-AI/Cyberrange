import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Sparkles,
  X,
} from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import {
  LICHTBLICK_GUIDE_STEPS,
  type LichtblickGuideAction,
  type LichtblickGuideStep,
} from './content/lichtblickGuide';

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

export interface LichtblickIntroPromptProps {
  open: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export function LichtblickIntroPrompt({
  open,
  onAccept,
  onDecline,
}: LichtblickIntroPromptProps) {
  if (!open) return null;

  return (
    <div
      role="region"
      aria-label="3D viewer live walkthrough invitation"
      className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex justify-center sm:inset-x-4 sm:bottom-4"
    >
      <div className="robolab-lb-prompt pointer-events-auto flex w-full max-w-[460px] items-start gap-3 rounded-2xl border border-[#3a342e] bg-[#191716]/96 p-3.5 text-left text-slate-100 shadow-2xl backdrop-blur-sm">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-[#F6C6A6]/30 bg-[#F6C6A6]/12"
          aria-hidden="true"
        >
          <Mascot pose="wave" size={34} interactive={false} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-display text-sm font-bold text-white">
              New to this 3D viewer?
            </h3>
            <button
              type="button"
              onClick={onDecline}
              aria-label="Dismiss 3D viewer walkthrough prompt"
              className="-mr-1 -mt-1 shrink-0 rounded-full p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-0.5 text-xs leading-5 text-slate-300">
            Want a quick 60-second live intro? We will click through each key control with you.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onAccept}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#F6C6A6] px-3.5 py-1.5 text-xs font-semibold text-[#1A1614] transition-colors hover:bg-[#f2b890]"
            >
              <span>Yes, show me around</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onDecline}
              className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/12 hover:text-white"
            >
              No thanks
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface LichtblickGuideProps {
  open: boolean;
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  stageRef: React.RefObject<HTMLDivElement | null>;
  presetsRef: React.RefObject<HTMLDivElement | null>;
  onClose: (completed: boolean) => void;
}

function getIframeDoc(
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
): Document | null {
  try {
    return iframeRef.current?.contentDocument ?? null;
  } catch {
    return null;
  }
}

function isCrossOriginViewerIframe(
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
): boolean {
  const iframe = iframeRef.current;
  if (!iframe || !iframe.src) return false;
  try {
    const parsed = new URL(iframe.src, window.location.origin);
    if (parsed.origin !== window.location.origin) return true;
    return iframe.contentDocument === null;
  } catch {
    return true;
  }
}

function find3dRoot(doc: Document): HTMLElement | null {
  return (
    (doc.querySelector('[data-testid="panel-mouseenter-container 3D!robot"]') as HTMLElement | null) ??
    (doc.querySelector('[data-testid^="panel-mouseenter-container 3D"]') as HTMLElement | null)
  );
}

function find3dToggleButton(doc: Document): HTMLButtonElement | null {
  const root = find3dRoot(doc);
  if (!root) return null;
  const buttons = Array.from(root.querySelectorAll('button'));
  return (
    (buttons.find((btn) => {
      const txt = btn.textContent?.trim();
      return txt === '3D' || txt === '2D';
    }) as HTMLButtonElement | undefined) ?? null
  );
}

function is3dModeActive(btn: HTMLButtonElement): boolean {
  return btn.classList.contains('MuiIconButton-colorInfo');
}

function clickIframeEl(el: Element | null | undefined): boolean {
  if (!el) return false;
  const target = el as HTMLElement;
  if (typeof target.click !== 'function') return false;
  target.click();
  return true;
}

function findInspectCollapseButton(doc: Document): HTMLElement | null {
  const root = find3dRoot(doc);
  if (!root) return null;
  const tab = Array.from(root.querySelectorAll('[role="tab"]')).find((el) =>
    /selected object/i.test(el.textContent ?? ''),
  );
  if (!tab) return null;
  const tabRect = tab.getBoundingClientRect();
  if (tabRect.width <= 0) return null;
  const match = Array.from(root.querySelectorAll('button')).find((b) => {
    if (b.getAttribute('role') === 'tab' || b.textContent?.trim()) return false;
    const br = b.getBoundingClientRect();
    return (
      br.width > 0 &&
      br.height > 0 &&
      Math.abs(br.top - tabRect.top) < 10 &&
      br.left >= tabRect.right
    );
  });
  return (match as HTMLElement | undefined) ?? null;
}

function closeInspectIfOpen(doc: Document): void {
  if (doc.querySelector('[data-testid="ExpandingToolbar-Inspect objects"]')) return;
  clickIframeEl(findInspectCollapseButton(doc));
}

function closeLeftSidebarIfOpen(doc: Document): void {
  const closeBtn = doc.querySelector('[data-testid="sidebar-close-left"]');
  if (clickIframeEl(closeBtn)) {
    return;
  }
  const toggleBtn = doc.querySelector('[data-testid="left-sidebar-button"]');
  if (
    toggleBtn &&
    /hide left sidebar/i.test(toggleBtn.getAttribute('aria-label') ?? '')
  ) {
    clickIframeEl(toggleBtn);
  }
}

function ensure3dMode(doc: Document, want3d: boolean): boolean {
  const btn = find3dToggleButton(doc);
  if (!btn) return false;
  const currently3d = is3dModeActive(btn);
  if (currently3d !== want3d) {
    btn.click();
    return true;
  }
  return false;
}

function restoreLichtblickDefaults(doc: Document | null): void {
  if (!doc) return;
  try {
    closeInspectIfOpen(doc);
    closeLeftSidebarIfOpen(doc);
    ensure3dMode(doc, true);
  } catch {
    return;
  }
}

function rectFromParentEl(el: HTMLElement | null, pad = 5): RectBox | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const style = window.getComputedStyle(el);
  const rawRadius = Number.parseFloat(style.borderTopLeftRadius) || 0;
  const left = Math.max(8, r.left - pad);
  const top = Math.max(4, r.top - pad);
  const right = Math.min(window.innerWidth - 8, r.right + pad);
  const bottom = Math.min(window.innerHeight - 8, r.bottom + pad);
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  const isPill = rawRadius >= 999 || (rawRadius > 0 && rawRadius >= r.height / 2 - 1);
  return {
    left,
    top,
    width,
    height,
    radius: isPill ? Math.round(height / 2) : Math.min(18, (rawRadius > 0 ? rawRadius : 10) + 4),
  };
}

function rectFromIframeEls(
  iframe: HTMLIFrameElement | null,
  els: Array<HTMLElement | null>,
  pad = 6,
): RectBox | null {
  if (!iframe) return null;
  const iRect = iframe.getBoundingClientRect();
  if (iRect.width <= 0 || iRect.height <= 0) return null;

  let minL = Number.POSITIVE_INFINITY;
  let minT = Number.POSITIVE_INFINITY;
  let maxR = Number.NEGATIVE_INFINITY;
  let maxB = Number.NEGATIVE_INFINITY;

  for (const el of els) {
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    minL = Math.min(minL, iRect.left + r.left);
    minT = Math.min(minT, iRect.top + r.top);
    maxR = Math.max(maxR, iRect.left + r.right);
    maxB = Math.max(maxB, iRect.top + r.bottom);
  }

  if (!Number.isFinite(minL)) return null;

  const left = Math.max(iRect.left + 2, minL - pad);
  const top = Math.max(iRect.top + 2, minT - pad);
  const right = Math.min(iRect.right - 2, maxR + pad);
  const bottom = Math.min(iRect.bottom - 2, maxB + pad);
  const width = Math.max(0, right - left);
  const height = Math.max(0, bottom - top);
  if (width <= 0 || height <= 0) return null;
  return { left, top, width, height, radius: 14 };
}

function measureStepTarget(
  action: LichtblickGuideAction,
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
  stageRef: React.RefObject<HTMLDivElement | null>,
  presetsRef: React.RefObject<HTMLDivElement | null>,
): RectBox | null {
  const iframe = iframeRef.current;
  const doc = getIframeDoc(iframeRef);

  if (action === 'presets') {
    return rectFromParentEl(presetsRef.current, 5) ?? rectFromParentEl(stageRef.current, 4);
  }

  if (doc && iframe) {
    if (action === 'clean-3d') {
      const box = rectFromIframeEls(iframe, [find3dRoot(doc)], 2);
      if (box) return box;
    }
    if (action === 'toggle-2d') {
      const btn = find3dToggleButton(doc);
      const box = rectFromIframeEls(iframe, [btn], 8);
      if (box) return box;
    }
    if (action === 'open-inspect') {
      const root = find3dRoot(doc);
      const tab = root
        ? (Array.from(root.querySelectorAll('[role="tab"]')).find((el) =>
            /selected object/i.test(el.textContent ?? ''),
          ) as HTMLElement | undefined) ?? null
        : null;
      const collapseBtn = findInspectCollapseButton(doc);
      const inspBtn = doc.querySelector(
        '[data-testid="ExpandingToolbar-Inspect objects"]',
      ) as HTMLElement | null;
      const measureBtn = doc.querySelector(
        '[data-testid="measure-button"]',
      ) as HTMLElement | null;
      const box = rectFromIframeEls(
        iframe,
        [tab, collapseBtn, inspBtn, measureBtn],
        8,
      );
      if (box) return box;
    }
    if (action === 'open-settings' || action === 'open-topics') {
      const sidebar = doc.querySelector('[data-testid="sidebar-left"]') as HTMLElement | null;
      const box = rectFromIframeEls(iframe, [sidebar], 4);
      if (box) return box;
    }
    if (action === 'status-feed') {
      const raw = doc.querySelector(
        '[data-testid="panel-mouseenter-container RawMessages!status"]',
      ) as HTMLElement | null;
      const box = rectFromIframeEls(iframe, [raw], 4);
      if (box) return box;
    }
  }

  return rectFromParentEl(stageRef.current, 4);
}

function clampCard(left: number, top: number, width: number, height: number): PopoverCoords {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  return {
    left: Math.min(Math.max(14, left), Math.max(14, vw - width - 14)),
    top: Math.min(Math.max(66, top), Math.max(66, vh - height - 14)),
  };
}

function overlapArea(
  a: { left: number; top: number; width: number; height: number },
  b: { left: number; top: number; width: number; height: number },
): number {
  const x = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  return x * y;
}

function pickGuideCardPosition(
  step: LichtblickGuideStep,
  target: RectBox | null,
  stageEl: HTMLDivElement | null,
  cardWidth: number,
  cardHeight: number,
): PopoverCoords {
  const stageRect = stageEl?.getBoundingClientRect() ?? null;
  if (!target) {
    if (stageRect) {
      return clampCard(
        stageRect.left + 16,
        stageRect.bottom - cardHeight - 16,
        cardWidth,
        cardHeight,
      );
    }
    return clampCard(20, 96, cardWidth, cardHeight);
  }

  const gap = 16;
  const leftOf = clampCard(target.left - cardWidth - gap, target.top, cardWidth, cardHeight);
  const rightOf = clampCard(target.left + target.width + gap, target.top, cardWidth, cardHeight);
  const below = clampCard(
    target.left + target.width / 2 - cardWidth / 2,
    target.top + target.height + gap,
    cardWidth,
    cardHeight,
  );
  const above = clampCard(
    target.left + target.width / 2 - cardWidth / 2,
    target.top - cardHeight - gap,
    cardWidth,
    cardHeight,
  );

  const preferredOrder: PopoverCoords[] =
    step.action === 'presets' || step.action === 'status-feed'
      ? [below, leftOf, rightOf, above]
      : [leftOf, rightOf, below, above];

  if (stageRect) {
    preferredOrder.push(
      clampCard(stageRect.left + 16, stageRect.bottom - cardHeight - 16, cardWidth, cardHeight),
      clampCard(
        stageRect.right - cardWidth - 16,
        stageRect.bottom - cardHeight - 16,
        cardWidth,
        cardHeight,
      ),
    );
  }

  let best = preferredOrder[0];
  let bestScore = Number.POSITIVE_INFINITY;
  for (const cand of preferredOrder) {
    const area = overlapArea(
      { left: cand.left, top: cand.top, width: cardWidth, height: cardHeight },
      target,
    );
    if (area < bestScore) {
      bestScore = area;
      best = cand;
      if (area === 0) break;
    }
  }
  return best;
}

export function LichtblickGuide({
  open,
  iframeRef,
  stageRef,
  presetsRef,
  onClose,
}: LichtblickGuideProps) {
  const maskId = useId().replace(/:/g, '');
  const titleId = useId();
  const [stepIndex, setStepIndex] = useState(0);
  const [targetBox, setTargetBox] = useState<RectBox | null>(null);
  const [coords, setCoords] = useState<PopoverCoords>({ left: 24, top: 100 });
  const [viewport, setViewport] = useState({ width: 1280, height: 720 });
  const [liveTriggered, setLiveTriggered] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);
  const primaryBtnRef = useRef<HTMLButtonElement>(null);
  const timersRef = useRef<number[]>([]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  }, []);

  const refreshMeasurement = useCallback(
    (index: number) => {
      const step = LICHTBLICK_GUIDE_STEPS[index] ?? LICHTBLICK_GUIDE_STEPS[0];
      setViewport({ width: window.innerWidth, height: window.innerHeight });
      const measured = measureStepTarget(step.action, iframeRef, stageRef, presetsRef);
      setTargetBox(measured);
      const cardWidth = Math.min(352, window.innerWidth - 28);
      const cardHeight = popoverRef.current?.offsetHeight || 228;
      setCoords(
        pickGuideCardPosition(step, measured, stageRef.current, cardWidth, cardHeight),
      );
    },
    [iframeRef, presetsRef, stageRef],
  );

  const closeGuide = useCallback(
    (completed: boolean) => {
      clearTimers();
      restoreLichtblickDefaults(getIframeDoc(iframeRef));
      const el = popoverRef.current;
      if (el && 'hidePopover' in el) {
        try {
          if (el.matches(':popover-open')) {
            el.hidePopover();
          }
        } catch {
          void 0;
        }
      }
      onCloseRef.current(completed);
    },
    [clearTimers, iframeRef],
  );

  useEffect(() => {
    if (!open) {
      clearTimers();
      return;
    }
    setStepIndex(0);
    setLiveTriggered(false);
    return () => {
      clearTimers();
      restoreLichtblickDefaults(getIframeDoc(iframeRef));
    };
  }, [clearTimers, iframeRef, open]);

  useEffect(() => {
    if (!open) return;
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
    const focusId = window.setTimeout(() => {
      primaryBtnRef.current?.focus();
    }, 35);
    return () => {
      window.clearTimeout(focusId);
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
  }, [open]);

  useEffect(() => {
    if (!open) return;
    clearTimers();
    setLiveTriggered(false);
    const step = LICHTBLICK_GUIDE_STEPS[stepIndex] ?? LICHTBLICK_GUIDE_STEPS[0];
    const doc = getIframeDoc(iframeRef);

    const runAction = () => {
      if (!doc) {
        refreshMeasurement(stepIndex);
        return;
      }

      if (step.action === 'clean-3d' || step.action === 'presets' || step.action === 'status-feed') {
        restoreLichtblickDefaults(doc);
        if (step.action === 'status-feed') {
          setLiveTriggered(true);
        }
      } else if (step.action === 'toggle-2d') {
        closeInspectIfOpen(doc);
        closeLeftSidebarIfOpen(doc);
        ensure3dMode(doc, false);
        setLiveTriggered(true);
      } else if (step.action === 'open-inspect') {
        const switched3d = ensure3dMode(doc, true);
        closeLeftSidebarIfOpen(doc);
        const clickInspect = () => {
          const insp = doc.querySelector('[data-testid="ExpandingToolbar-Inspect objects"]');
          clickIframeEl(insp);
          setLiveTriggered(true);
          scheduleTimer(() => refreshMeasurement(stepIndex), 200);
          scheduleTimer(() => refreshMeasurement(stepIndex), 480);
        };
        if (switched3d) {
          scheduleTimer(clickInspect, 240);
        } else {
          clickInspect();
        }
        return;
      } else if (step.action === 'open-settings') {
        ensure3dMode(doc, true);
        closeInspectIfOpen(doc);
        scheduleTimer(() => {
          const root = find3dRoot(doc);
          const settingsBtn = root?.querySelector('button[title="Settings"]');
          if (clickIframeEl(settingsBtn)) {
            setLiveTriggered(true);
          }
          scheduleTimer(() => refreshMeasurement(stepIndex), 200);
          scheduleTimer(() => refreshMeasurement(stepIndex), 480);
        }, 120);
        return;
      } else if (step.action === 'open-topics') {
        ensure3dMode(doc, true);
        closeInspectIfOpen(doc);
        const openTopicsTab = () => {
          const topicsTab = doc.querySelector('[data-testid="topics-left"]');
          if (clickIframeEl(topicsTab)) {
            setLiveTriggered(true);
          }
          scheduleTimer(() => refreshMeasurement(stepIndex), 200);
        };
        if (doc.querySelector('[data-testid="sidebar-left"]')) {
          openTopicsTab();
        } else {
          const leftBtn = doc.querySelector('[data-testid="left-sidebar-button"]');
          if (clickIframeEl(leftBtn)) {
            scheduleTimer(openTopicsTab, 220);
          }
        }
        return;
      }

      scheduleTimer(() => refreshMeasurement(stepIndex), 220);
      scheduleTimer(() => refreshMeasurement(stepIndex), 520);
    };

    scheduleTimer(runAction, 90);
    return () => {
      clearTimers();
    };
  }, [clearTimers, iframeRef, open, refreshMeasurement, scheduleTimer, stepIndex]);

  useLayoutEffect(() => {
    if (!open) return;
    refreshMeasurement(stepIndex);
    const onResize = () => refreshMeasurement(stepIndex);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, refreshMeasurement, stepIndex]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeGuide(false);
      } else if (event.key === 'ArrowRight') {
        if (stepIndex < LICHTBLICK_GUIDE_STEPS.length - 1) {
          event.preventDefault();
          setStepIndex((i) => i + 1);
        }
      } else if (event.key === 'ArrowLeft') {
        if (stepIndex > 0) {
          event.preventDefault();
          setStepIndex((i) => i - 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeGuide, open, stepIndex]);

  if (!open || typeof document === 'undefined') return null;

  const step = LICHTBLICK_GUIDE_STEPS[stepIndex] ?? LICHTBLICK_GUIDE_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === LICHTBLICK_GUIDE_STEPS.length - 1;
  const crossOriginViewer = isCrossOriginViewerIframe(iframeRef);

  return createPortal(
    <>
      <svg
        className="robolab-tour-scrim"
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <mask id={`rl-lb-guide-mask-${maskId}`}>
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
          fill="rgba(16, 13, 11, 0.48)"
          mask={`url(#rl-lb-guide-mask-${maskId})`}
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
        className="robolab-lb-guide-popover"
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
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-brand-200/70 bg-brand-50/90 dark:border-brand-500/30 dark:bg-brand-600/15"
                aria-hidden="true"
              >
                <Mascot pose={step.pose} size={34} interactive={false} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold tabular text-brand-800 dark:bg-brand-600/20 dark:text-brand-200">
                    3D Guide · {stepIndex + 1}/{LICHTBLICK_GUIDE_STEPS.length}
                  </span>
                  <div className="flex items-center gap-1" aria-hidden="true">
                    {LICHTBLICK_GUIDE_STEPS.map((item, idx) => (
                      <span
                        key={item.id}
                        className={`h-1.5 rounded-full transition-transform ${
                          idx === stepIndex
                            ? 'w-3.5 bg-brand-600 dark:bg-brand-400'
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
                  {step.title}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => closeGuide(false)}
              aria-label="Close 3D viewer guide"
              className="-mr-1 -mt-1 shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {step.liveBadge && liveTriggered && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50/75 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-200">
              <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{step.liveBadge}</span>
            </div>
          )}

          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
            {step.body}
          </p>

          {crossOriginViewer && (
            <p className="mt-2.5 rounded-xl border border-amber-200/80 bg-amber-50/90 px-3 py-1.5 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/12 dark:text-amber-200">
              Isolated 3D viewer origin active: in-canvas spotlight highlights are disabled across origins, so follow the camera and toolbar tips below directly inside the 3D pane.
            </p>
          )}

          <p className="mt-2.5 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            {step.tip}
          </p>

          <div className="mt-3.5 flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => closeGuide(false)}
              className="rounded-full px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              Skip
            </button>

            <div className="flex items-center gap-1.5">
              {!isFirst && (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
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
                    closeGuide(true);
                  } else {
                    setStepIndex((i) => Math.min(LICHTBLICK_GUIDE_STEPS.length - 1, i + 1));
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
    </>,
    document.body,
  );
}
