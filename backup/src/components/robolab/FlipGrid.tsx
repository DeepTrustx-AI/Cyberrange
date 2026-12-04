import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { GripVertical, PanelLeftOpen } from 'lucide-react';
import type {
  FlipGridHandle,
  RobolabFocusMode,
  RobolabLayoutPreset,
  RobolabPaneId,
  RobolabSlotId,
  RobolabSlotMap,
} from './types';

export interface FlipGridProps {
  layoutPreset: RobolabLayoutPreset;
  focusMode: RobolabFocusMode;
  missionCollapsed: boolean;
  onToggleMissionCollapsed: () => void;
  slotMap: RobolabSlotMap;
  onSlotMapChange: (next: RobolabSlotMap) => void;
  onDraggingChange: (dragging: boolean) => void;
  onLayoutSettled?: () => void;
  renderMission: (dragHandle: React.ReactNode) => React.ReactNode;
  renderStage: (dragHandle: React.ReactNode) => React.ReactNode;
  renderTerminal: (dragHandle: React.ReactNode) => React.ReactNode;
}

const SLOT_IDS: readonly RobolabSlotId[] = ['slot-a', 'slot-b', 'slot-c'];
const PANE_LABELS: Record<RobolabPaneId, string> = {
  mission: 'Mission panel',
  stage: '3D viewport',
  terminal: 'Terminal and editor',
};

function findSlotOfPane(map: RobolabSlotMap, pane: RobolabPaneId): RobolabSlotId {
  for (const slot of SLOT_IDS) {
    if (map[slot] === pane) return slot;
  }
  return 'slot-a';
}

function isReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const lite = document.documentElement.classList.contains('lite');
  return reduced || lite;
}

export const FlipGrid = forwardRef<FlipGridHandle, FlipGridProps>(function FlipGrid(
  {
    layoutPreset,
    focusMode,
    missionCollapsed,
    onToggleMissionCollapsed,
    slotMap,
    onSlotMapChange,
    onDraggingChange,
    onLayoutSettled,
    renderMission,
    renderStage,
    renderTerminal,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const paneRefs = useRef<Record<RobolabPaneId, HTMLElement | null>>({
    mission: null,
    stage: null,
    terminal: null,
  });

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );
  const [splitPct, setSplitPct] = useState<number>(58);
  const [dragSource, setDragSource] = useState<RobolabPaneId | null>(null);
  const [dragTarget, setDragTarget] = useState<RobolabPaneId | null>(null);
  const [resizingSplit, setResizingSplit] = useState<boolean>(false);

  const firstRectsRef = useRef<Map<RobolabPaneId, DOMRect> | null>(null);
  const flipRafRef = useRef<number | null>(null);
  const flipTimerRef = useRef<number | null>(null);
  const flipGenRef = useRef<number>(0);
  const previewSnapshotRef = useRef<RobolabSlotMap | null>(null);
  const slotMapRef = useRef<RobolabSlotMap>(slotMap);
  slotMapRef.current = slotMap;

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const cancelFlip = useCallback(() => {
    flipGenRef.current += 1;
    if (flipRafRef.current !== null) {
      window.cancelAnimationFrame(flipRafRef.current);
      flipRafRef.current = null;
    }
    if (flipTimerRef.current !== null) {
      window.clearTimeout(flipTimerRef.current);
      flipTimerRef.current = null;
    }
    firstRectsRef.current = null;
    const nodes = Object.values(paneRefs.current).filter(
      (n): n is HTMLElement => n !== null,
    );
    for (const node of nodes) {
      if (typeof node.getAnimations === 'function') {
        for (const anim of node.getAnimations()) anim.cancel();
      }
      node.style.transition = 'none';
      node.style.transform = 'none';
      node.style.removeProperty('transform-origin');
      node.style.removeProperty('will-change');
    }
    if (containerRef.current) {
      void containerRef.current.offsetWidth;
    }
    for (const node of nodes) {
      node.style.removeProperty('transition');
      node.style.removeProperty('transform');
    }
  }, []);

  const captureFirstRects = useCallback(() => {
    cancelFlip();
    if (isReducedMotion() || viewportWidth < 960) {
      firstRectsRef.current = null;
      return;
    }
    const map = new Map<RobolabPaneId, DOMRect>();
    (['mission', 'stage', 'terminal'] as RobolabPaneId[]).forEach((id) => {
      const node = paneRefs.current[id];
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        map.set(id, rect);
      }
    });
    firstRectsRef.current = map.size > 0 ? map : null;
  }, [cancelFlip, viewportWidth]);

  useLayoutEffect(() => {
    const firstMap = firstRectsRef.current;
    firstRectsRef.current = null;
    if (!firstMap || isReducedMotion() || viewportWidth < 960) {
      cancelFlip();
      onLayoutSettled?.();
      return;
    }
    const gen = ++flipGenRef.current;
    const animated: HTMLElement[] = [];

    (['mission', 'stage', 'terminal'] as RobolabPaneId[]).forEach((id) => {
      const node = paneRefs.current[id];
      const first = firstMap.get(id);
      if (!node || !first) return;
      const last = node.getBoundingClientRect();
      if (last.width <= 0 || last.height <= 0) return;
      const dx = first.left - last.left;
      const dy = first.top - last.top;
      const sx = first.width / last.width;
      const sy = first.height / last.height;
      if (
        Math.abs(dx) < 1 &&
        Math.abs(dy) < 1 &&
        Math.abs(sx - 1) < 0.01 &&
        Math.abs(sy - 1) < 0.01
      ) {
        return;
      }
      node.style.transition = 'none';
      node.style.transformOrigin = 'top left';
      node.style.willChange = 'transform';
      node.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
      animated.push(node);
    });

    if (animated.length === 0) {
      onLayoutSettled?.();
      return;
    }

    if (containerRef.current) {
      void containerRef.current.offsetWidth;
    }

    flipRafRef.current = window.requestAnimationFrame(() => {
      flipRafRef.current = null;
      if (gen !== flipGenRef.current) return;
      for (const node of animated) {
        node.style.transition = 'transform 380ms cubic-bezier(0.25, 1, 0.5, 1)';
        node.style.transform = 'none';
      }
    });

    flipTimerRef.current = window.setTimeout(() => {
      flipTimerRef.current = null;
      if (gen !== flipGenRef.current) return;
      for (const node of animated) {
        node.style.removeProperty('transition');
        node.style.removeProperty('transform');
        node.style.removeProperty('transform-origin');
        node.style.removeProperty('will-change');
      }
      onLayoutSettled?.();
    }, 410);

    return () => {
      if (flipRafRef.current !== null) {
        window.cancelAnimationFrame(flipRafRef.current);
        flipRafRef.current = null;
      }
    };
  }, [cancelFlip, slotMap, layoutPreset, missionCollapsed, focusMode, viewportWidth, onLayoutSettled]);

  useEffect(() => {
    return () => {
      cancelFlip();
    };
  }, [cancelFlip]);

  const swapPanes = useCallback(
    (paneA: RobolabPaneId, paneB: RobolabPaneId) => {
      if (paneA === paneB) return;
      const current = slotMapRef.current;
      const slotA = findSlotOfPane(current, paneA);
      const slotB = findSlotOfPane(current, paneB);
      if (slotA === slotB) return;
      captureFirstRects();
      onSlotMapChange({
        ...current,
        [slotA]: paneB,
        [slotB]: paneA,
      });
    },
    [captureFirstRects, onSlotMapChange],
  );

  const cyclePanePosition = useCallback(
    (pane: RobolabPaneId) => {
      const current = slotMapRef.current;
      const curSlot = findSlotOfPane(current, pane);
      const idx = SLOT_IDS.indexOf(curSlot);
      const nextSlot = SLOT_IDS[(idx + 1) % SLOT_IDS.length];
      const otherPane = current[nextSlot];
      swapPanes(pane, otherPane);
    },
    [swapPanes],
  );

  useImperativeHandle(
    ref,
    () => ({
      cancelFlip,
      previewSwap: () => {
        if (!previewSnapshotRef.current) {
          previewSnapshotRef.current = { ...slotMapRef.current };
        }
        swapPanes('stage', 'terminal');
      },
      restorePreviewSwap: () => {
        const snap = previewSnapshotRef.current;
        previewSnapshotRef.current = null;
        if (!snap) return;
        captureFirstRects();
        onSlotMapChange(snap);
      },
    }),
    [cancelFlip, captureFirstRects, onSlotMapChange, swapPanes],
  );

  const showStackedSplitter =
    focusMode === 'split' &&
    layoutPreset === 'mission-left' &&
    !missionCollapsed &&
    viewportWidth >= 1024;

  const hitTestPane = useCallback(
    (clientX: number, clientY: number, source: RobolabPaneId): RobolabPaneId | null => {
      for (const id of ['mission', 'stage', 'terminal'] as RobolabPaneId[]) {
        if (id === source) continue;
        const node = paneRefs.current[id];
        if (!node) continue;
        const rect = node.getBoundingClientRect();
        if (
          rect.width > 0 &&
          rect.height > 0 &&
          clientX >= rect.left &&
          clientX <= rect.right &&
          clientY >= rect.top &&
          clientY <= rect.bottom
        ) {
          return id;
        }
      }
      return null;
    },
    [],
  );

  const beginDrag = useCallback(
    (paneId: RobolabPaneId, e: React.PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0 || focusMode !== 'split') return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragSource(paneId);
      setDragTarget(null);
      onDraggingChange(true);
    },
    [focusMode, onDraggingChange],
  );

  const moveDrag = useCallback(
    (paneId: RobolabPaneId, e: React.PointerEvent<HTMLButtonElement>) => {
      if (dragSource !== paneId) return;
      setDragTarget(hitTestPane(e.clientX, e.clientY, paneId));
    },
    [dragSource, hitTestPane],
  );

  const finishDrag = useCallback(
    (paneId: RobolabPaneId, e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
      if (dragSource !== paneId) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const target = cancelled ? null : hitTestPane(e.clientX, e.clientY, paneId);
      setDragSource(null);
      setDragTarget(null);
      onDraggingChange(false);
      if (target && target !== paneId) {
        swapPanes(paneId, target);
      }
    },
    [dragSource, hitTestPane, onDraggingChange, swapPanes],
  );

  const beginSplitterDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setResizingSplit(true);
      onDraggingChange(true);
    },
    [onDraggingChange],
  );

  const moveSplitterDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!resizingSplit || !containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      if (rect.height <= 0) return;
      const rawPct = ((e.clientY - rect.top) / rect.height) * 100;
      const clamped = Math.max(30, Math.min(72, Math.round(rawPct)));
      setSplitPct(clamped);
    },
    [resizingSplit],
  );

  const endSplitterDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!resizingSplit) return;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setResizingSplit(false);
      onDraggingChange(false);
      onLayoutSettled?.();
    },
    [resizingSplit, onDraggingChange, onLayoutSettled],
  );

  const makeDragHandle = (paneId: RobolabPaneId, darkSurface: boolean) => (
    <button
      type="button"
      data-flip-handle={paneId}
      aria-label={`Rearrange ${PANE_LABELS[paneId]}. Drag to swap or press Enter to cycle slot.`}
      title="Drag to swap panels or press Enter to cycle position"
      onPointerDown={(e) => beginDrag(paneId, e)}
      onPointerMove={(e) => moveDrag(paneId, e)}
      onPointerUp={(e) => finishDrag(paneId, e, false)}
      onPointerCancel={(e) => finishDrag(paneId, e, true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (focusMode === 'split') {
            cyclePanePosition(paneId);
          }
        }
      }}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md transition-colors ${
        focusMode !== 'split'
          ? 'cursor-default opacity-35'
          : 'cursor-grab active:cursor-grabbing'
      } ${
        darkSurface
          ? 'text-slate-400 hover:bg-white/10 hover:text-slate-100'
          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200'
      }`}
    >
      <GripVertical className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );

  let gridStyle: React.CSSProperties;
  if (focusMode === '3d' || focusMode === 'terminal') {
    gridStyle = {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr)',
      gridTemplateRows: 'minmax(0, 1fr)',
      gridTemplateAreas: '"focus"',
      gap: '12px',
    };
  } else if (viewportWidth < 1024) {
    gridStyle = {
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr)',
      gridTemplateRows: 'minmax(380px, auto) minmax(340px, 46vh) minmax(320px, 44vh)',
      gridTemplateAreas: '"slot-a" "slot-b" "slot-c"',
      gap: '12px',
    };
  } else if (missionCollapsed) {
    gridStyle = {
      display: 'grid',
      gridTemplateColumns: '44px minmax(0, 1.15fr) minmax(0, 1fr)',
      gridTemplateRows: 'minmax(0, 1fr)',
      gridTemplateAreas: '"rail slot-b slot-c"',
      gap: '12px',
    };
  } else if (layoutPreset === 'three-col') {
    gridStyle = {
      display: 'grid',
      gridTemplateColumns: 'clamp(280px, 26vw, 350px) minmax(0, 1.15fr) minmax(0, 1fr)',
      gridTemplateRows: 'minmax(0, 1fr)',
      gridTemplateAreas: '"slot-a slot-b slot-c"',
      gap: '12px',
    };
  } else if (layoutPreset === 'wide-top') {
    gridStyle = {
      display: 'grid',
      gridTemplateColumns: 'minmax(320px, 0.95fr) minmax(0, 1.05fr)',
      gridTemplateRows: 'minmax(260px, 1.15fr) minmax(240px, 0.85fr)',
      gridTemplateAreas: '"slot-b slot-b" "slot-a slot-c"',
      gap: '12px',
    };
  } else {
    gridStyle = {
      display: 'grid',
      gridTemplateColumns: 'clamp(328px, 28vw, 396px) minmax(0, 1fr)',
      gridTemplateRows: `minmax(220px, ${splitPct}fr) 10px minmax(200px, ${100 - splitPct}fr)`,
      gridTemplateAreas: '"slot-a slot-b" "slot-a split" "slot-a slot-c"',
      gap: '0 12px',
    };
  }

  const slotFor = (paneId: RobolabPaneId): React.CSSProperties => {
    if (focusMode === '3d') {
      return paneId === 'stage'
        ? { gridArea: 'focus', contain: 'layout style' }
        : { display: 'none' };
    }
    if (focusMode === 'terminal') {
      return paneId === 'terminal'
        ? { gridArea: 'focus', contain: 'layout style' }
        : { display: 'none' };
    }
    if (missionCollapsed && paneId === 'mission') {
      return { display: 'none' };
    }
    const slot = findSlotOfPane(slotMap, paneId);
    if (missionCollapsed && slot === 'slot-a') {
      const takenB = slotMap['slot-b'] !== 'mission';
      return {
        gridArea: takenB ? 'slot-c' : 'slot-b',
        contain: 'layout style',
      };
    }
    return {
      gridArea: slot,
      contain: 'layout style',
    };
  };

  const ringClass = (paneId: RobolabPaneId) => {
    if (dragTarget === paneId) {
      return 'ring-2 ring-brand-400 ring-offset-2 ring-offset-slate-100 dark:ring-offset-slate-950';
    }
    if (dragSource === paneId) {
      return 'opacity-80 ring-2 ring-brand-400';
    }
    return '';
  };

  return (
    <div
      ref={containerRef}
      style={gridStyle}
      className="robolab-flip-grid min-h-0 flex-1 w-full"
    >
      {missionCollapsed && focusMode === 'split' && viewportWidth >= 1024 && (
        <div
          style={{ gridArea: 'rail', boxShadow: 'var(--rl-card-shadow)' }}
          className="flex flex-col items-center justify-start rounded-[22px] border border-slate-200/80 bg-white py-3 dark:border-slate-800 dark:bg-slate-900"
        >
          <button
            type="button"
            onClick={() => {
              captureFirstRects();
              onToggleMissionCollapsed();
            }}
            title="Expand mission panel ([)"
            aria-label="Expand mission panel"
            className="flex flex-col items-center gap-2 rounded-full p-2 text-slate-600 transition-colors hover:bg-brand-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            <span
              className="text-xs font-semibold tracking-wide"
              style={{ writingMode: 'vertical-rl' }}
            >
              Mission
            </span>
          </button>
        </div>
      )}

      <section
        ref={(el) => {
          paneRefs.current.mission = el;
        }}
        data-tour="mission"
        data-pane="mission"
        aria-label="Mission brief, checks, and attempts"
        style={{ ...slotFor('mission'), boxShadow: 'var(--rl-card-shadow)' }}
        className={`robolab-grid-slot flex min-h-[380px] min-w-0 flex-col overflow-hidden rounded-[22px] border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900 lg:min-h-0 ${ringClass('mission')}`}
      >
        {renderMission(makeDragHandle('mission', false))}
      </section>

      <section
        ref={(el) => {
          paneRefs.current.stage = el;
        }}
        data-tour="stage"
        data-pane="stage"
        aria-label="Kavach-3 3D viewport"
        style={{ ...slotFor('stage'), boxShadow: 'var(--rl-card-shadow)' }}
        className={`robolab-grid-slot flex min-h-[340px] min-w-0 flex-col overflow-hidden rounded-[22px] border border-[#2B2724] bg-[#15151A] lg:min-h-0 ${ringClass('stage')}`}
      >
        {renderStage(makeDragHandle('stage', true))}
      </section>

      {showStackedSplitter && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize 3D viewport and terminal height"
          aria-valuenow={splitPct}
          aria-valuemin={30}
          aria-valuemax={72}
          tabIndex={0}
          style={{ gridArea: 'split' }}
          onPointerDown={beginSplitterDrag}
          onPointerMove={moveSplitterDrag}
          onPointerUp={endSplitterDrag}
          onPointerCancel={endSplitterDrag}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setSplitPct((v) => Math.max(30, v - 4));
              onLayoutSettled?.();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setSplitPct((v) => Math.min(72, v + 4));
              onLayoutSettled?.();
            }
          }}
          className="group flex cursor-row-resize items-center justify-center py-1 select-none"
        >
          <span
            className={`rounded-full transition-[width,height,background-color] duration-150 ${
              resizingSplit
                ? 'h-1.5 w-20 bg-brand-500'
                : 'h-1 w-12 bg-slate-300 group-hover:h-1.5 group-hover:w-20 group-hover:bg-brand-400 dark:bg-slate-700 dark:group-hover:bg-brand-500'
            }`}
          />
        </div>
      )}

      <section
        ref={(el) => {
          paneRefs.current.terminal = el;
        }}
        data-tour="terminal"
        data-pane="terminal"
        aria-label="Workspace terminal and code editor"
        style={{ ...slotFor('terminal'), boxShadow: 'var(--rl-card-shadow)' }}
        className={`robolab-grid-slot flex min-h-[320px] min-w-0 flex-col overflow-hidden rounded-[22px] border border-[#2B2724] bg-[#11100F] lg:min-h-0 ${ringClass('terminal')}`}
      >
        {renderTerminal(makeDragHandle('terminal', true))}
      </section>
    </div>
  );
});
