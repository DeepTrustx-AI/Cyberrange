import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Copy,
  FileCode2,
  FlaskConical,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  TerminalSquare,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import { SegmentedBar } from '../ui/SegmentedBar';
import { StuckHints } from '../workspace/StuckHints';
import { CLAY } from '../three/clay';
import { liteMode } from '../../utils/webgl';
import { compareResultsNewestFirst } from './api';
import { ROBOLAB_GLOSSARY_BY_ID } from './content/glossary';
import { getNextRobolabModuleCode, getRobolabLabContent } from './content/labs';
import type {
  MissionPanelProps,
  RobolabCheckItem,
  RobolabLimitItem,
  RobolabMissionTab,
  RobolabResultRecord,
  RobolabRunKind,
} from './types';

const CONFETTI_COLORS = [CLAY.peach, CLAY.mint, CLAY.butter, CLAY.sky, CLAY.blush];

function formatRelativeTime(isoValue?: string | null): string {
  if (!isoValue) return '';
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(isoValue)
    ? isoValue
    : `${isoValue.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) return '';
  const diffS = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffS < 60) return 'just now';
  if (diffS < 3600) return `${Math.floor(diffS / 60)} min ago`;
  if (diffS < 86400) return `${Math.floor(diffS / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}

function formatLimitNumber(value: number): string {
  if (!Number.isFinite(value)) return 'n/a';
  if (Math.abs(value) >= 100) return value.toFixed(1);
  if (Math.abs(value) >= 10) return value.toFixed(2);
  return value.toFixed(3);
}

function evaluateLimitPassed(item: RobolabLimitItem): boolean {
  const op = item.op.trim();
  if (op === '<=') return item.value <= item.limit;
  if (op === '<') return item.value < item.limit;
  if (op === '>=') return item.value >= item.limit;
  if (op === '>') return item.value > item.limit;
  if (op === '==' || op === '=') return Math.abs(item.value - item.limit) < 1e-6;
  return true;
}

function DockedGradingCard({
  labCode,
  practice,
  startedAt,
}: {
  labCode: string;
  practice: boolean;
  startedAt: number | null;
}) {
  const [now, setNow] = useState(() => Date.now());
  const trackRef = useRef<HTMLDivElement>(null);
  const [trackWidth, setTrackWidth] = useState(240);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) {
        setNow(Date.now());
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setTrackWidth(w);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const elapsedS = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
  const strideRatio = Math.max(0.08, 0.86 * (1 - Math.exp(-elapsedS / 38)));
  const mascotX = Math.max(0, Math.min(trackWidth - 44, strideRatio * trackWidth - 20));

  return (
    <div
      role="status"
      aria-live="polite"
      className="robolab-dock-card sheet-up rounded-3xl border border-amber-200 bg-white p-4 shadow-lg dark:border-amber-500/30 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
            {practice
              ? `Practice check on ${labCode}: watch Kavach-3 live in 3D`
              : `Grading seat ${labCode}: watch Kavach-3 live in 3D`}
          </p>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Shell paused while Kavach-3 runs simulator checks ·{' '}
            <span className="tabular font-medium">{elapsedS}s elapsed</span>
          </p>
        </div>
      </div>

      <div ref={trackRef} className="relative mt-4 h-12" aria-hidden="true">
        <div className="absolute inset-x-0 bottom-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full w-full origin-left rounded-full bg-gradient-to-r from-[#F6C6A6] via-[#FFE08A] to-[#9BE3C8] transition-transform duration-700 ease-out"
            style={{ transform: `scaleX(${strideRatio.toFixed(4)})` }}
          />
        </div>
        <div
          className="absolute bottom-3 left-0 transition-transform duration-700 ease-out"
          style={{ transform: `translate3d(${mascotX.toFixed(1)}px, 0, 0)` }}
        >
          <Mascot pose="walk" size={44} interactive={false} />
        </div>
      </div>
    </div>
  );
}

function DockedClearedCard({
  labTitle,
  score,
  maxScore,
  firstTry,
  isNewClear,
  clearedCount,
  nextLabTitle,
  onNext,
  onDismiss,
}: {
  labTitle: string;
  score: number;
  maxScore: number;
  firstTry: boolean;
  isNewClear: boolean;
  clearedCount: number;
  nextLabTitle: string | null;
  onNext: (() => void) | null;
  onDismiss: () => void;
}) {
  const reduced = useMemo(
    () =>
      liteMode() ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    [],
  );

  const burst = useMemo(
    () =>
      Array.from({ length: reduced ? 0 : 14 }, (_, idx) => {
        const angle = (idx / 14) * Math.PI * 2;
        const dist = 42 + ((idx * 19) % 34);
        return {
          dx: Math.cos(angle) * dist,
          dy: Math.sin(angle) * dist * 0.7 - 16,
          size: 6 + (idx % 4),
          color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
          spin: ((idx * 53) % 240) - 120,
          round: idx % 3 === 0,
        };
      }),
    [reduced],
  );

  return (
    <div
      role="status"
      aria-live="polite"
      className="robolab-dock-card celebrate-pop relative mt-10 rounded-3xl border border-emerald-200 bg-white px-5 pb-5 pt-11 text-center shadow-xl dark:border-emerald-500/30 dark:bg-slate-900"
    >
      <div
        className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2"
        aria-hidden="true"
      >
        <div className="absolute left-1/2 top-1/2">
          {burst.map((piece, idx) => (
            <span
              key={idx}
              className="burst-piece"
              style={{
                width: piece.size,
                height: piece.round ? piece.size : piece.size * 0.65,
                borderRadius: piece.round ? 999 : 2,
                background: piece.color,
                ['--dx' as string]: `${piece.dx}px`,
                ['--dy' as string]: `${piece.dy}px`,
                ['--spin' as string]: `${piece.spin}deg`,
                animationDelay: `${0.08 + (idx % 4) * 0.03}s`,
              }}
            />
          ))}
        </div>
        <Mascot pose="cheer" size={64} interactive={false} />
      </div>

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss cleared card"
        className="absolute right-3 top-3 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-100"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>

      <h3 className="font-display text-xl font-extrabold text-slate-900 dark:text-white">
        Mission cleared
      </h3>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{labTitle}</p>
      <p className="mt-2 font-display text-3xl font-extrabold tabular text-slate-900 dark:text-white">
        {score}
        <span className="text-lg font-semibold text-slate-400">/{maxScore}</span>
      </p>

      <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
        {isNewClear && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            New clear
          </span>
        )}
        {firstTry && (
          <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-200">
            First try
          </span>
        )}
      </div>

      <div className="mt-4 text-left">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-200">
            {clearedCount} of 10 cleared
          </span>
          <span className="tabular text-slate-500 dark:text-slate-400">
            {Math.max(0, 10 - clearedCount)} remaining
          </span>
        </div>
        <SegmentedBar done={clearedCount} total={10} className="mt-1.5" />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-full px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Stay here
        </button>
        {onNext && nextLabTitle && (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 dark:bg-brand-600 dark:hover:bg-brand-700"
          >
            Next: {nextLabTitle}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function MissionPanel({
  labCode,
  activeTab,
  onTabChange,
  seatStatus,
  frozenBy,
  thawing,
  onThawSeat,
  onStartSeat,
  startingSeat = false,
  grading,
  results,
  passedModules,
  clearedBanner,
  onDismissCleared,
  onNextLab,
  onOpenGlossaryTerm,
  onRunCommand,
  onOpenFileInEditor,
  onSyncResults,
  syncingResults,
  collapsed = false,
  onToggleCollapse,
  dragHandle,
}: MissionPanelProps) {
  const lab = getRobolabLabContent(labCode);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [dismissedGuide, setDismissedGuide] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const actionLockRef = useRef<number>(0);
  const tabRefs = useRef<Record<RobolabMissionTab, HTMLButtonElement | null>>({
    brief: null,
    checks: null,
    attempts: null,
  });

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setDismissedGuide(false);
  }, [labCode]);

  useEffect(() => {
    const computeLeft = () => {
      if (!grading.cooldownUntil) return 0;
      return Math.max(0, Math.ceil((grading.cooldownUntil - Date.now()) / 1000));
    };
    setCooldownLeft(computeLeft());
    if (!grading.cooldownUntil) return;
    const id = window.setInterval(() => {
      const left = computeLeft();
      setCooldownLeft(left);
      if (left <= 0) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, [grading.cooldownUntil]);

  const labResults = useMemo(
    () =>
      results
        .filter((rec) => String(rec.lab).toLowerCase() === labCode)
        .sort(compareResultsNewestFirst),
    [results, labCode],
  );

  const latestSigned: RobolabResultRecord | null = labResults[0] ?? null;
  const practiceVerdict =
    grading.lastPracticeVerdict && grading.lastPracticeVerdict.lab === labCode
      ? grading.lastPracticeVerdict
      : null;

  const showPracticeAsLatest = useMemo(() => {
    if (!practiceVerdict) return false;
    if (!latestSigned) return true;
    return Date.parse(practiceVerdict.recordedAt) >= Date.parse(latestSigned.recorded_at);
  }, [practiceVerdict, latestSigned]);

  const activeChecks: RobolabCheckItem[] = showPracticeAsLatest
    ? (practiceVerdict?.checks ?? [])
    : (latestSigned?.checks ?? []);
  const activeLimits: RobolabLimitItem[] = latestSigned?.limits ?? [];
  const passedChecksCount = activeChecks.filter((item) => item.ok).length;
  const passRate = activeChecks.length > 0 ? passedChecksCount / activeChecks.length : 0;

  const clearedSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of passedModules) {
      set.add(item.trim().toLowerCase().replace(/^robolab-lime_/, ''));
    }
    return set;
  }, [passedModules]);

  const isLabCleared = clearedSet.has(labCode);
  const nextLabCode = getNextRobolabModuleCode(labCode);
  const nextLabContent = nextLabCode ? getRobolabLabContent(nextLabCode) : null;

  const hasAttemptedCheck = Boolean(practiceVerdict) || labResults.length > 0;
  const practicePassed = Boolean(practiceVerdict?.passed) || isLabCleared;
  const isSeatLive = seatStatus === 'RUNNING';
  const showStartHereCallout = !dismissedGuide && !hasAttemptedCheck && !isLabCleared;

  const workflowStages = [
    {
      id: 'launch',
      label: '1. Launch',
      status: isSeatLive ? 'complete' : 'active',
    },
    {
      id: 'edit',
      label: '2. Edit',
      status: hasAttemptedCheck || isLabCleared ? 'complete' : isSeatLive ? 'active' : 'upcoming',
    },
    {
      id: 'practice',
      label: '3. Test',
      status: practicePassed ? 'complete' : hasAttemptedCheck ? 'active' : 'upcoming',
    },
    {
      id: 'grade',
      label: '4. Grade',
      status: isLabCleared ? 'complete' : practicePassed ? 'active' : 'upcoming',
    },
  ] as const;

  const handleCopyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedCmd((curr) => (curr === cmd ? null : curr));
      }, 1600);
    } catch {
      void 0;
    }
  };

  const handleRunCommandGuarded = (cmd: string, kind: RobolabRunKind) => {
    const now = performance.now();
    if (now - actionLockRef.current < 400) return;
    actionLockRef.current = now;
    onRunCommand(cmd, kind);
  };

  if (collapsed) {
    return (
      <div className="flex h-full flex-col items-center justify-between px-2 py-3">
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Expand mission panel"
            title="Expand mission panel"
            className="rounded-full p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
        <div className="flex flex-col items-center gap-2">
          <span className="rounded-full bg-brand-100 px-2 py-1 font-mono text-xs font-bold text-brand-900 dark:bg-brand-600/20 dark:text-brand-200">
            {labCode}
          </span>
          {isLabCleared && (
            <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-label="Lab cleared" />
          )}
        </div>
        <span className="text-xs font-medium tabular text-slate-400">
          {clearedSet.size}/10
        </span>
      </div>
    );
  }

  const tabs: ReadonlyArray<{ id: RobolabMissionTab; label: string; badge?: string }> = [
    { id: 'brief', label: 'Brief' },
    {
      id: 'checks',
      label: 'Checks',
      badge: activeChecks.length > 0 ? `${passedChecksCount}/${activeChecks.length}` : undefined,
    },
    {
      id: 'attempts',
      label: 'Attempts',
      badge: labResults.length > 0 ? String(labResults.length) : undefined,
    },
  ];

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = -1;
    if (event.key === 'ArrowRight') {
      nextIdx = (idx + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = tabs.length - 1;
    }
    if (nextIdx >= 0) {
      event.preventDefault();
      const targetId = tabs[nextIdx].id;
      onTabChange(targetId);
      tabRefs.current[targetId]?.focus();
    }
  };

  const canRunCheck = isSeatLive && !grading.active;
  const gradedDisabled = !canRunCheck || cooldownLeft > 0;
  const practiceCmd = `seat-check ${labCode} --practice`;

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-1.5">
          {dragHandle}
          <div
            role="tablist"
            aria-label="Mission sections"
            className="inline-flex items-center rounded-full bg-slate-100 p-0.5 dark:bg-slate-950"
          >
            {tabs.map((tab, idx) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => onTabChange(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.badge && (
                    <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-xs tabular text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="Collapse mission panel"
            title="Collapse mission panel ([)"
            className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="robolab-scroll-well relative min-h-0 flex-1 overflow-y-auto p-5">
        {activeTab === 'brief' && (
          <div className="space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold text-brand-900 dark:bg-brand-600/20 dark:text-brand-200">
                  {lab.trackLabel} · {lab.code}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {lab.tutorialRef} · ~{lab.minutes} min
                </span>
                {isLabCleared && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Cleared
                  </span>
                )}
              </div>
              <h2 className="mt-2 font-display text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-slate-900 dark:text-white">
                {lab.title}
              </h2>

              <ol
                aria-label="Mission workflow progress"
                className="mt-3 flex flex-wrap gap-1.5"
              >
                {workflowStages.map((stage) => {
                  const chipClass =
                    stage.status === 'complete'
                      ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-200'
                      : stage.status === 'active'
                        ? 'border-brand-300 bg-brand-50 text-brand-900 dark:border-brand-500/40 dark:bg-brand-600/20 dark:text-brand-100'
                        : 'border-slate-200 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-400';
                  return (
                    <li
                      key={stage.id}
                      className={`inline-flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold ${chipClass}`}
                    >
                      {stage.status === 'complete' && (
                        <Check className="h-3 w-3 shrink-0" aria-hidden="true" />
                      )}
                      <span>{stage.label}</span>
                    </li>
                  );
                })}
              </ol>
            </div>

            {showStartHereCallout && (
              <div className="flex items-start justify-between gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/90 px-3.5 py-3 dark:border-slate-800 dark:bg-slate-950/60">
                <div className="flex min-w-0 items-start gap-2">
                  <Compass className="mt-0.5 h-4 w-4 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                  <p className="text-xs leading-5 text-slate-700 dark:text-slate-300">
                    <strong className="font-semibold text-slate-900 dark:text-white">Where to begin:</strong>{' '}
                    {isSeatLive
                      ? 'Click any Edit file chip below to open starter code in the built-in editor, inspect Kavach-3 in 3D, then click Run practice in the footer.'
                      : 'Launch your seat in the 3D pane, click any Edit file chip below to open starter code, then test freely with Run practice.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedGuide(true)}
                  aria-label="Dismiss starter tip"
                  className="-mr-1 -mt-1 shrink-0 rounded-full p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            <section
              aria-label="Mission context"
              className="rounded-2xl border border-slate-200/90 bg-slate-50/85 px-4 py-3.5 dark:border-slate-800 dark:bg-slate-950/55"
            >
              <p className="text-xs font-semibold text-brand-700 dark:text-brand-300">
                Mission context · {lab.dispatch.role} {lab.dispatch.speaker}
              </p>
              <p className="mt-1 text-sm leading-6 text-slate-700 dark:text-slate-200">
                {lab.dispatch.message}
              </p>
            </section>

            <section aria-label="Goal">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Mission goal
              </h3>
              <p className="mt-1 text-sm leading-6 text-slate-800 dark:text-slate-100">
                {lab.goal}
              </p>
            </section>

            <section aria-label="Steps">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Steps
              </h3>
              <ol className="relative mt-2.5 space-y-3">
                {lab.steps.map((step, index) => (
                  <li
                    key={step.title}
                    className="relative rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    {index < lab.steps.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-3 left-[23px] top-9 w-px bg-slate-200 dark:bg-slate-800"
                      />
                    )}
                    <div className="flex items-start gap-2.5">
                      <span className="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold tabular text-white dark:bg-brand-600">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {step.title}
                        </p>
                        <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
                          {step.body}
                        </p>
                        {step.details && step.details.length > 0 && (
                          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-6 text-slate-600 marker:text-brand-500 dark:text-slate-300">
                            {step.details.map((detail) => (
                              <li key={detail}>{detail}</li>
                            ))}
                          </ul>
                        )}
                        {(step.file || step.command || step.shell) && (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                            {step.file && (
                              <button
                                type="button"
                                title="Open in built-in Code Editor"
                                onClick={() => onOpenFileInEditor(step.file!)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs font-medium text-slate-800 transition-transform hover:-translate-y-px hover:border-brand-300 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-brand-500/40 dark:hover:bg-slate-800"
                              >
                                <FileCode2 className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                                <span className="font-sans font-semibold text-brand-700 dark:text-brand-300">
                                  Edit
                                </span>
                                <span>~/{step.file}</span>
                              </button>
                            )}
                            {step.command && (
                              <button
                                type="button"
                                disabled={step.command.includes('--practice') ? !canRunCheck : gradedDisabled}
                                onClick={() => {
                                  const isPractice = step.command!.includes('--practice');
                                  onRunCommand(
                                    isPractice ? `seat-check ${labCode} --practice` : `seat-check ${labCode}`,
                                    isPractice ? 'practice' : 'graded',
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 font-mono text-xs font-medium text-emerald-900 hover:bg-emerald-100/70 disabled:opacity-45 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
                              >
                                <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{step.command}</span>
                              </button>
                            )}
                            {step.shell && (
                              <button
                                type="button"
                                disabled={!canRunCheck}
                                title="Type this command into the terminal"
                                onClick={() => handleRunCommandGuarded(step.shell!, 'shell')}
                                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 font-mono text-xs font-medium text-emerald-900 hover:bg-emerald-100/70 disabled:opacity-45 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
                              >
                                <TerminalSquare className="h-3 w-3 shrink-0" aria-hidden="true" />
                                <span>{step.shell}</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {lab.checkRules && lab.checkRules.length > 0 && (
              <section aria-labelledby="robolab-check-rules-heading">
                <h3 id="robolab-check-rules-heading" className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  What the check requires
                </h3>
                <ul className="mt-2 list-disc space-y-1 rounded-2xl border border-slate-200/90 bg-slate-50/70 py-3 pl-8 pr-3.5 text-sm leading-6 text-slate-700 marker:text-brand-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-200">
                  {lab.checkRules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-label="Key robotics terms">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Key terms (click for plain English)
              </h3>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {lab.keyTerms.map((termId) => {
                  const entry = ROBOLAB_GLOSSARY_BY_ID[termId];
                  if (!entry) return null;
                  return (
                    <button
                      key={termId}
                      type="button"
                      onClick={() => onOpenGlossaryTerm(termId)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-brand-500/40 dark:hover:bg-brand-600/15"
                    >
                      <BookOpen className="h-3 w-3 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                      {entry.term}
                    </button>
                  );
                })}
              </div>
            </section>

            <section
              aria-label="Practice and graded checks"
              className="rounded-2xl border border-emerald-200/90 bg-emerald-50/50 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]"
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-white/80 px-3 py-2 dark:bg-slate-900/70">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 dark:text-emerald-200">
                    <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Practice: free
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                    Zero cooldown, never touches graded marks.
                  </p>
                </div>
                <div className="rounded-xl bg-white/80 px-3 py-2 dark:bg-slate-900/70">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    <Send className="h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-400" aria-hidden="true" />
                    Graded: signed
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                    Official physics marks, 60 s cooldown.
                  </p>
                </div>
              </div>
              <p className="mt-2.5 text-xs leading-5 text-emerald-950/80 dark:text-emerald-100/80">
                {lab.practiceNote}{' '}
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                  <RotateCcw className="inline h-3 w-3" aria-hidden="true" />
                  Run <code className="whitespace-nowrap font-mono">seat-reset</code> anytime to back up and restore starters.
                </span>
              </p>
            </section>

            <StuckHints labId={labCode} hints={lab.hints} />
          </div>
        )}

        {activeTab === 'checks' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-slate-50 px-4 py-3.5 dark:bg-slate-800/50">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {showPracticeAsLatest
                      ? 'Latest practice run (unscored)'
                      : latestSigned
                        ? `Signed graded attempt #${latestSigned.attempt}`
                        : 'No checks run yet'}
                  </p>
                  <p className="mt-0.5 font-display text-2xl font-bold tabular text-slate-900 dark:text-white">
                    {showPracticeAsLatest
                      ? practiceVerdict?.score ?? 0
                      : latestSigned
                        ? latestSigned.score
                        : 0}
                    <span className="text-base font-semibold text-slate-400">
                      /{showPracticeAsLatest ? practiceVerdict?.maxScore ?? 100 : latestSigned?.max_score ?? 100}
                    </span>
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <button
                    type="button"
                    disabled={syncingResults}
                    onClick={onSyncResults}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncingResults ? 'animate-spin' : ''}`} aria-hidden="true" />
                    Sync
                  </button>
                  {activeChecks.length > 0 && (
                    <span className="text-xs tabular text-slate-500 dark:text-slate-400">
                      {passedChecksCount} of {activeChecks.length} checks pass
                    </span>
                  )}
                </div>
              </div>
              {activeChecks.length > 0 && (
                <div
                  className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
                  aria-hidden="true"
                >
                  <div
                    className={`h-full w-full origin-left rounded-full transition-transform duration-500 ease-out ${
                      passedChecksCount === activeChecks.length ? 'bg-emerald-500' : 'bg-brand-500'
                    }`}
                    style={{ transform: `scaleX(${passRate.toFixed(4)})` }}
                  />
                </div>
              )}
            </div>

            {activeChecks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-5 text-center dark:border-slate-800">
                <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  No check breakdown recorded for {labCode} yet.
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-500 dark:text-slate-400">
                  Run <code className="font-mono">seat-check {labCode} --practice</code> or submit a graded run to inspect each physics check here.
                </p>
              </div>
            ) : (
              <ul className="space-y-1.5">
                {activeChecks.map((check, index) => (
                  <li
                    key={`${check.name}-${index}`}
                    className={`${index >= 4 ? 'robolab-deferred-row' : ''} rounded-xl border px-3 py-2.5 ${
                      check.ok
                        ? 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]'
                        : 'border-rose-200/80 bg-rose-50/70 dark:border-rose-500/25 dark:bg-rose-500/[0.08]'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {check.ok ? (
                        <CheckCircle2
                          className="tick-in mt-0.5 h-[18px] w-[18px] shrink-0 text-emerald-500"
                          style={{ animationDelay: `${index * 60}ms` }}
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="tick-in mt-0.5 h-[18px] w-[18px] shrink-0 text-rose-500"
                          style={{ animationDelay: `${index * 60}ms` }}
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                          {check.name.replace(/_/g, ' ')}
                        </p>
                        {check.detail && (
                          <p className="mt-0.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                            {check.detail}
                          </p>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <details
              open={limitsOpen}
              onToggle={(e) => setLimitsOpen(e.currentTarget.open)}
              className="group rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <summary
                aria-expanded={limitsOpen}
                className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100"
              >
                <span>Limits and tolerances</span>
                <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="mt-3 space-y-3">
                <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {lab.passSummary}
                </p>
                {activeLimits.length > 0 && (
                  <div className="space-y-1.5 overflow-x-auto">
                    {showPracticeAsLatest && latestSigned && (
                      <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                        Observed limits from graded attempt #{latestSigned.attempt}
                      </p>
                    )}
                    <table className="w-full text-left text-xs tabular">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                          <th className="pb-1.5 pr-2 font-medium">Metric</th>
                          <th className="pb-1.5 pr-2 font-medium">Observed</th>
                          <th className="pb-1.5 font-medium">Pass limit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                        {activeLimits.map((item, idx) => {
                          const ok = evaluateLimitPassed(item);
                          return (
                            <tr key={`${item.check}-${item.metric}-${idx}`}>
                              <td className="py-1.5 pr-2 text-slate-800 dark:text-slate-200">
                                {item.metric || item.check}
                              </td>
                              <td
                                className={`py-1.5 pr-2 font-semibold ${
                                  ok
                                    ? 'text-emerald-700 dark:text-emerald-300'
                                    : 'text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {formatLimitNumber(item.value)} {item.unit}
                              </td>
                              <td className="py-1.5 text-slate-600 dark:text-slate-300">
                                {item.op} {formatLimitNumber(item.limit)} {item.unit}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </details>
          </div>
        )}

        {activeTab === 'attempts' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Signed graded history for {labCode}
              </p>
              <button
                type="button"
                disabled={syncingResults}
                onClick={onSyncResults}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingResults ? 'animate-spin' : ''}`} aria-hidden="true" />
                Sync
              </button>
            </div>

            {labResults.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
                No signed attempts yet. Submit with seat-check when ready.
              </p>
            ) : (
              <ul className="space-y-2">
                {labResults.map((record) => (
                  <li
                    key={record.result_id}
                    className="robolab-deferred-row rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-center gap-3 px-3.5 py-3">
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            record.passed ? 'bg-emerald-500' : 'bg-rose-400'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {record.passed ? 'Passed' : 'Not passed'} · Attempt #{record.attempt}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">
                            {formatRelativeTime(record.recorded_at)}
                            {typeof record.duration_s === 'number' && (
                              <> · <span className="tabular">{record.duration_s.toFixed(1)}s</span></>
                            )}
                          </span>
                        </span>
                        <span className="shrink-0 font-display text-sm font-bold tabular text-slate-800 dark:text-slate-100">
                          {record.score}
                          <span className="text-slate-400">/{record.max_score}</span>
                        </span>
                        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
                      </summary>

                      <div className="border-t border-slate-200/80 px-3.5 py-3 dark:border-slate-800">
                        {record.message && (
                          <p className="mb-2 text-xs text-slate-600 dark:text-slate-300">
                            {record.message}
                          </p>
                        )}
                        {record.checks.length > 0 ? (
                          <ul className="space-y-1.5">
                            {record.checks.map((chk, idx) => (
                              <li
                                key={`${record.result_id}-${chk.name}-${idx}`}
                                className="flex items-start gap-2 text-xs"
                              >
                                {chk.ok ? (
                                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                                ) : (
                                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" aria-hidden="true" />
                                )}
                                <span className="text-slate-700 dark:text-slate-200">
                                  <strong className="font-semibold">{chk.name.replace(/_/g, ' ')}</strong>
                                  {chk.detail ? `: ${chk.detail}` : ''}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Signed receipt recorded without per-check details.
                          </p>
                        )}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {seatStatus === 'FROZEN' && (
          <div
            role="status"
            aria-live="polite"
            className="robolab-dock-card rounded-3xl border border-amber-200 bg-amber-50/90 p-4 shadow-md dark:border-amber-500/30 dark:bg-slate-900"
          >
            <div className="flex items-start gap-3">
              <Mascot pose="sleep" size={48} interactive={false} />
              <div className="min-w-0 flex-1">
                <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                  Seat paused during break to save resources
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">
                  {frozenBy === 'instructor'
                    ? 'Your instructor paused seats for a break. Resume unlocks when your instructor resumes the lab.'
                    : 'Your files and simulator state are safely preserved. Click Resume to wake Kavach-3 in under 10 seconds.'}
                </p>
                {frozenBy !== 'instructor' && (
                  <button
                    type="button"
                    disabled={thawing}
                    onClick={onThawSeat}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50 dark:bg-brand-600 dark:hover:bg-brand-700"
                  >
                    {thawing ? 'Waking Kavach-3...' : 'Resume Kavach-3'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {grading.active && (
          <DockedGradingCard
            labCode={grading.lab}
            practice={grading.practice}
            startedAt={grading.startedAt}
          />
        )}

        {clearedBanner && clearedBanner.lab === labCode && !grading.active && seatStatus !== 'FROZEN' && (
          <DockedClearedCard
            labTitle={getRobolabLabContent(clearedBanner.lab).title}
            score={clearedBanner.score}
            maxScore={clearedBanner.maxScore}
            firstTry={clearedBanner.firstTry}
            isNewClear={clearedBanner.isNewClear}
            clearedCount={clearedSet.size}
            nextLabTitle={nextLabContent ? `${nextLabContent.code}: ${nextLabContent.shortTitle}` : null}
            onNext={nextLabCode ? () => onNextLab(nextLabCode) : null}
            onDismiss={onDismissCleared}
          />
        )}
      </div>

      {(activeTab === 'brief' || activeTab === 'checks' || activeTab === 'attempts') && (
        <div
          aria-label="Run checks footer"
          className="shrink-0 border-t border-slate-200 bg-white/95 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/95"
        >
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canRunCheck}
              onClick={() => handleRunCommandGuarded(practiceCmd, 'practice')}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-45 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              Run practice
            </button>
            <button
              type="button"
              disabled={gradedDisabled}
              onClick={() => handleRunCommandGuarded(`seat-check ${labCode}`, 'graded')}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-brand-600 px-3 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-45 dark:bg-brand-600 dark:hover:bg-brand-700"
            >
              {cooldownLeft > 0 ? (
                <>
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="tabular">Cooldown {cooldownLeft}s</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Run graded
                </>
              )}
            </button>
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50 px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-950/70">
            <code className="truncate font-mono text-xs text-slate-700 dark:text-slate-300">
              {practiceCmd}
            </code>
            <div className="flex shrink-0 items-center gap-1">
              {!isSeatLive && seatStatus !== 'FROZEN' && seatStatus !== 'QUEUED' && seatStatus !== 'PROVISIONING' && onStartSeat && (
                <button
                  type="button"
                  disabled={startingSeat}
                  onClick={onStartSeat}
                  className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold text-brand-900 hover:bg-brand-200 disabled:opacity-50 dark:bg-brand-600/25 dark:text-brand-100 dark:hover:bg-brand-600/35"
                >
                  {startingSeat ? 'Launching...' : 'Launch seat'}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopyCommand(practiceCmd)}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {copiedCmd === practiceCmd ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
