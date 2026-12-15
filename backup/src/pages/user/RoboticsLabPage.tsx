import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Columns2,
  Copy,
  Download,
  GripVertical,
  LayoutGrid,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  RotateCcw,
  Square,
  Sun,
  Terminal as TerminalIcon,
  X,
} from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context';
import { useTheme } from '../../context/ThemeContext';
import { SegmentedBar } from '../../components/ui/SegmentedBar';
import {
  graphicsChoice as readGraphicsChoice,
  setGraphicsChoice,
  useRichGraphics,
} from '../../utils/webgl';
import {
  compareResultsNewestFirst,
  createRobolabApi,
  extractSessionDownloadEnabled,
  extractSessionFrozenBy,
  extractSessionGeneration,
  extractSessionModuleCode,
  extractSessionPreviewStandin,
  extractSessionRemainingSeconds,
  normalizeSeatStatus,
  RobolabApiError,
  type ParsedSeatCheckCommand,
  type TerminalGradingOutcome,
} from '../../components/robolab/api';
import { FlipGrid } from '../../components/robolab/FlipGrid';
import { LichtblickStage } from '../../components/robolab/LichtblickStage';
import {
  RoboticsTerminalPane,
  type RoboticsTerminalHandle,
} from '../../components/robolab/RoboticsTerminalPane';
import { MissionPanel } from '../../components/robolab/MissionPanel';
import { HelpMascotDock } from '../../components/robolab/HelpMascotDock';
import { detectRobolabBrowser } from '../../components/robolab/browserCompat';
import { ROBOLAB_LABS } from '../../components/robolab/content/labs';

const LazyStoryColdOpen = lazy(() =>
  import('../../components/robolab/StoryColdOpen').then((m) => ({ default: m.StoryColdOpen })),
);
const LazyRoboticsTour = lazy(() =>
  import('../../components/robolab/RoboticsTour').then((m) => ({ default: m.RoboticsTour })),
);
const LazyRoboticsGlossary = lazy(() =>
  import('../../components/robolab/RoboticsGlossary').then((m) => ({ default: m.RoboticsGlossary })),
);
import type {
  FlipGridHandle,
  RobolabClearedBanner,
  RobolabFocusMode,
  RobolabGradingState,
  RobolabLayoutPreset,
  RobolabMissionTab,
  RobolabModuleCode,
  RobolabPreferences,
  RobolabResultRecord,
  RobolabRunKind,
  RobolabSessionInfo,
  RobolabSlotMap,
  RobolabTerminalTab,
} from '../../components/robolab/types';
import {
  isRobolabModuleCode,
  normalizeRobolabModuleCode,
  ROBOLAB_MODULE_CODES,
} from '../../components/robolab/types';
import '../../components/robolab/robolab.css';

const DEFAULT_SLOT_MAP: RobolabSlotMap = {
  'slot-a': 'mission',
  'slot-b': 'stage',
  'slot-c': 'terminal',
};

type ConfirmKind =
  | { type: 'end-seat' }
  | { type: 'reset-workspace' }
  | { type: 'switch-lab'; target: RobolabModuleCode };

function parseAssignmentId(raw: string | null): number | null {
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function formatRemaining(seconds: number | null): string {
  if (seconds === null) return '';
  const mins = Math.max(0, Math.ceil(seconds / 60));
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m left`;
  }
  return `${mins}m left`;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  if (target.closest('.cm-editor') || target.closest('.xterm')) return true;
  return false;
}

function defaultLayoutPresetForViewport(): RobolabLayoutPreset {
  if (typeof window !== 'undefined' && window.innerWidth >= 1536) {
    return 'three-col';
  }
  return 'mission-left';
}

function normalizeLayoutPreset(raw: string | undefined): RobolabLayoutPreset {
  if (raw === 'wide-top' || raw === 'three-col' || raw === 'mission-left') return raw;
  return defaultLayoutPresetForViewport();
}

function localPrefKey(userId: number | null): string | null {
  if (userId === null) return null;
  return `cg_u${userId}_robolab_prefs`;
}

export const RoboticsLabPage: React.FC = () => {
  const navigate = useNavigate();
  const params = useParams<{ moduleId?: string }>();
  const [searchParams] = useSearchParams();
  const assignmentId = parseAssignmentId(searchParams.get('assignment_id'));

  const { apiFetch, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  useRichGraphics();
  const api = useMemo(() => createRobolabApi(apiFetch), [apiFetch]);

  const initialLab: RobolabModuleCode = isRobolabModuleCode(params.moduleId)
    ? params.moduleId.toLowerCase() as RobolabModuleCode
    : 's1';

  const [activeLab, setActiveLab] = useState<RobolabModuleCode>(initialLab);
  const [session, setSession] = useState<RobolabSessionInfo | null>(null);
  const [results, setResults] = useState<RobolabResultRecord[]>([]);
  const [passedModules, setPassedModules] = useState<string[]>([]);
  const [loadingInitial, setLoadingInitial] = useState<boolean>(true);
  const [starting, setStarting] = useState<boolean>(false);
  const [stopping, setStopping] = useState<boolean>(false);
  const [switchingToLab, setSwitchingToLab] = useState<RobolabModuleCode | null>(null);
  const [freezing, setFreezing] = useState<boolean>(false);
  const [thawing, setThawing] = useState<boolean>(false);
  const [downloadingWork, setDownloadingWork] = useState<boolean>(false);
  const [serverDownloadEnabled, setServerDownloadEnabled] = useState<boolean>(false);
  const [syncingResults, setSyncingResults] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string>('');

  const [focusMode, setFocusMode] = useState<RobolabFocusMode>('split');
  const [layoutPreset, setLayoutPreset] = useState<RobolabLayoutPreset>(() =>
    defaultLayoutPresetForViewport(),
  );
  const [slotMap, setSlotMap] = useState<RobolabSlotMap>(DEFAULT_SLOT_MAP);
  const [missionCollapsed, setMissionCollapsed] = useState<boolean>(false);
  const [missionTab, setMissionTab] = useState<RobolabMissionTab>('brief');
  const [terminalTab, setTerminalTab] = useState<RobolabTerminalTab>('terminal');
  const [paused3d, setPaused3d] = useState<boolean>(false);
  const [draggingGrid, setDraggingGrid] = useState<boolean>(false);

  const [coldOpenVisible, setColdOpenVisible] = useState<boolean>(false);
  const [tourOpen, setTourOpen] = useState<boolean>(false);
  const [workspaceInert, setWorkspaceInert] = useState<boolean>(false);
  const [beaconActive, setBeaconActive] = useState<boolean>(false);
  const [arrivalNotice, setArrivalNotice] = useState<string | null>(null);
  const [browserBannerDismissed, setBrowserBannerDismissed] = useState<boolean>(false);
  const [copiedDeepLink, setCopiedDeepLink] = useState<boolean>(false);
  const browserInfo = useMemo(() => detectRobolabBrowser(), []);
  const [glossaryOpen, setGlossaryOpen] = useState<boolean>(false);
  const [glossaryHighlight, setGlossaryHighlight] = useState<string | null>(null);
  const [lichtblickGuideNonce, setLichtblickGuideNonce] = useState<number>(0);
  const [clearedBanner, setClearedBanner] = useState<RobolabClearedBanner | null>(null);
  const [confirmKind, setConfirmKind] = useState<ConfirmKind | null>(null);
  const [graphicsChoiceState, setGraphicsChoiceState] = useState<'auto' | 'full' | 'lite'>(() =>
    readGraphicsChoice(),
  );

  const [grading, setGrading] = useState<RobolabGradingState>({
    active: false,
    practice: false,
    lab: initialLab,
    startedAt: null,
    lastPracticeVerdict: null,
    cooldownUntil: null,
  });

  const flipGridRef = useRef<FlipGridHandle | null>(null);
  const terminalRef = useRef<RoboticsTerminalHandle | null>(null);
  const workspaceShellRef = useRef<HTMLDivElement | null>(null);
  const labSwitcherPopoverRef = useRef<HTMLDivElement | null>(null);
  const layoutPopoverRef = useRef<HTMLDivElement | null>(null);
  const helpPopoverRef = useRef<HTMLElement | null>(null);
  const confirmDialogRef = useRef<HTMLDialogElement | null>(null);
  const confirmPointerOutsideRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const sessionSeqRef = useRef<number>(0);
  const sessionMutatingRef = useRef<number>(0);
  const switchSeqRef = useRef<number>(0);
  const actionInFlightRef = useRef({
    start: false,
    stop: false,
    freeze: false,
    thaw: false,
    download: false,
    pause3dAt: 0,
    runCmdAt: 0,
  });
  const lastActivitySentRef = useRef<number>(0);
  const beaconTimerRef = useRef<number | null>(null);
  const arrivalTimerRef = useRef<number | null>(null);
  const copiedDeepLinkTimerRef = useRef<number | null>(null);
  const revokeTimersRef = useRef<Set<number>>(new Set());
  const prefsRef = useRef<RobolabPreferences>({
    tour_seen: false,
    intro_seen: false,
    layout_preset: 'mission-left',
    notes_text: '',
  });
  const passedRef = useRef<string[]>(passedModules);
  passedRef.current = passedModules;
  const gradingActiveRef = useRef<boolean>(grading.active);
  const lastCheckErrorRef = useRef<string>('');
  gradingActiveRef.current = grading.active;
  const syncingResultsRef = useRef<boolean>(false);
  const syncAgainRef = useRef<{ lab?: RobolabModuleCode } | null>(null);

  const seatStatus = normalizeSeatStatus(session);
  const sessionModule = extractSessionModuleCode(session);
  const sessionGen = extractSessionGeneration(session);
  const downloadEnabled = extractSessionDownloadEnabled(session);
  const frozenBy = extractSessionFrozenBy(session);
  const previewStandin = extractSessionPreviewStandin(session);
  const remainingSeconds = extractSessionRemainingSeconds(session);

  const registerHelpPopover = useCallback((el: HTMLElement | null) => {
    helpPopoverRef.current = el;
  }, []);

  const dismissOpenPopovers = useCallback(() => {
    for (const pop of [
      labSwitcherPopoverRef.current,
      layoutPopoverRef.current,
      helpPopoverRef.current,
    ]) {
      if (!pop) continue;
      try {
        if (pop.matches(':popover-open')) {
          pop.hidePopover();
        }
      } catch {
        continue;
      }
    }
  }, []);

  useEffect(() => {
    const onBlur = () => {
      dismissOpenPopovers();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dismissOpenPopovers();
      }
    };
    window.addEventListener('blur', onBlur);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [dismissOpenPopovers]);

  useEffect(() => {
    const el = workspaceShellRef.current;
    if (!el) return;
    el.inert = workspaceInert || coldOpenVisible;
  }, [workspaceInert, coldOpenVisible]);

  useEffect(() => {
    if (isRobolabModuleCode(params.moduleId)) {
      setActiveLab(params.moduleId.toLowerCase() as RobolabModuleCode);
    }
  }, [params.moduleId]);

  const persistPrefs = useCallback(
    (patch: Partial<RobolabPreferences>) => {
      const next: RobolabPreferences = {
        ...prefsRef.current,
        ...patch,
      };
      prefsRef.current = next;
      const key = localPrefKey(user?.id ?? null);
      if (key) {
        try {
          window.localStorage.setItem(key, JSON.stringify(next));
        } catch {
          void 0;
        }
      }
      void api.savePreferences(next).catch(() => undefined);
    },
    [api, user?.id],
  );

  const mergePassedModules = useCallback((incoming?: string[]) => {
    if (!incoming || incoming.length === 0) return;
    setPassedModules((prev) => {
      const merged = new Set(prev);
      for (const raw of incoming) {
        merged.add(normalizeRobolabModuleCode(raw));
      }
      return Array.from(merged);
    });
  }, []);

  const refreshSession = useCallback(async (): Promise<RobolabSessionInfo | null> => {
    if (sessionMutatingRef.current > 0) return null;
    const seq = ++sessionSeqRef.current;
    try {
      const current = await api.getCurrentSession(assignmentId);
      if (seq !== sessionSeqRef.current || sessionMutatingRef.current > 0) return null;
      setSession(current);
      if (current?.passed_modules) {
        mergePassedModules(current.passed_modules);
      }
      const mod = extractSessionModuleCode(current);
      if (mod && !params.moduleId) {
        setActiveLab(mod);
      }
      return current;
    } catch (err) {
      if (seq !== sessionSeqRef.current || sessionMutatingRef.current > 0) return null;
      if (err instanceof RobolabApiError && err.status === 401) {
        setErrorBanner('Your sign-in session expired. Sign in again to keep working.');
      } else if (!gradingActiveRef.current) {
        const msg =
          err instanceof Error ? err.message : 'Could not check robotics seat status.';
        setErrorBanner(msg);
      }
      return null;
    }
  }, [api, assignmentId, mergePassedModules, params.moduleId]);

  const refreshResults = useCallback(async () => {
    try {
      const res = await api.getResults(assignmentId);
      setResults(res.results);
      mergePassedModules(res.passed_modules);
    } catch {
      return;
    }
  }, [api, assignmentId, mergePassedModules]);

  useEffect(() => {
    let mounted = true;
    void (async () => {
      const [, resData, prefsData, healthzData] = await Promise.all([
        refreshSession(),
        api.getResults(assignmentId).catch(() => null),
        api.getPreferences().catch(() => null),
        api.getHealthz().catch(() => null),
      ]);
      if (!mounted) return;
      if (typeof healthzData?.download_work_enabled === 'boolean') {
        setServerDownloadEnabled(healthzData.download_work_enabled);
      }
      if (resData) {
        setResults(resData.results);
        mergePassedModules(resData.passed_modules);
      }

      let resolvedPrefs: RobolabPreferences = {
        tour_seen: false,
        intro_seen: false,
        layout_preset: '',
        notes_text: '',
      };
      const localKey = localPrefKey(user?.id ?? null);
      if (localKey) {
        try {
          const cached = window.localStorage.getItem(localKey);
          if (cached) {
            const parsed = JSON.parse(cached) as Partial<RobolabPreferences>;
            resolvedPrefs = { ...resolvedPrefs, ...parsed };
          }
        } catch {
          void 0;
        }
      }
      if (prefsData) {
        resolvedPrefs = {
          tour_seen: Boolean(prefsData.tour_seen || resolvedPrefs.tour_seen),
          intro_seen: Boolean(prefsData.intro_seen || resolvedPrefs.intro_seen),
          layout_preset: prefsData.layout_preset || resolvedPrefs.layout_preset,
          notes_text: prefsData.notes_text ?? resolvedPrefs.notes_text,
        };
      }
      prefsRef.current = resolvedPrefs;
      setLayoutPreset(normalizeLayoutPreset(resolvedPrefs.layout_preset));
      if (!resolvedPrefs.intro_seen) {
        setColdOpenVisible(true);
      }
      setLoadingInitial(false);
    })();
    return () => {
      mounted = false;
    };
  }, [api, assignmentId, mergePassedModules, params.moduleId, refreshSession, user?.id]);

  useEffect(() => {
    if (seatStatus !== 'QUEUED' && seatStatus !== 'PROVISIONING' && seatStatus !== 'STOPPING') {
      return undefined;
    }
    let timerId: number | null = null;
    const schedule = () => {
      const delay = document.hidden ? 10_000 : 3_000;
      timerId = window.setTimeout(() => {
        void refreshSession().finally(() => {
          if (timerId !== null) schedule();
        });
      }, delay);
    };
    schedule();
    const onVis = () => {
      if (!document.hidden) {
        void refreshSession();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = null;
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [seatStatus, refreshSession]);

  useEffect(() => {
    if (seatStatus !== 'RUNNING') return undefined;
    const intervalId = window.setInterval(() => {
      if (document.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return;
      }
      void refreshSession();
    }, 15_000);
    const onVis = () => {
      if (!document.hidden) {
        void refreshSession();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [seatStatus, refreshSession]);

  const handleSyncResults = useCallback(
    async (expectLab?: RobolabModuleCode) => {
      if (syncingResultsRef.current) {
        syncAgainRef.current = { lab: expectLab };
        return;
      }
      syncingResultsRef.current = true;
      setSyncingResults(true);
      try {
        const synced = await api.syncResults(assignmentId);
        const freshList = await api.getResults(assignmentId).catch(() => null);
        const allResults = freshList?.results ?? synced.results ?? [];
        if (allResults.length > 0 || freshList) {
          setResults(allResults);
        }
        const mergedPassed = new Set(passedRef.current);
        for (const p of synced.passed_modules ?? []) {
          mergedPassed.add(normalizeRobolabModuleCode(p));
        }
        for (const p of freshList?.passed_modules ?? []) {
          mergedPassed.add(normalizeRobolabModuleCode(p));
        }
        const prevHad = expectLab ? passedRef.current.includes(expectLab) : false;
        setPassedModules(Array.from(mergedPassed));

        const targetLab = expectLab ?? activeLab;
        const labAttempts = allResults
          .filter((r) => normalizeRobolabModuleCode(String(r.lab)) === targetLab)
          .sort(compareResultsNewestFirst);
        const latestForLab = labAttempts[0] ?? synced.latest ?? null;

        if (
          synced.inserted &&
          synced.inserted > 0 &&
          latestForLab &&
          latestForLab.lab === targetLab
        ) {
          setGrading((prev) => ({
            ...prev,
            active: false,
            startedAt: null,
            cooldownUntil: Date.now() + 60_000,
            lastPracticeVerdict:
              prev.lastPracticeVerdict?.lab === targetLab ? null : prev.lastPracticeVerdict,
          }));
          setMissionTab('checks');
          if (latestForLab.passed) {
            setClearedBanner({
              lab: targetLab,
              score: latestForLab.score,
              maxScore: latestForLab.max_score,
              firstTry: labAttempts.length <= 1,
              isNewClear: !prevHad,
            });
          }
        }
      } catch {
        void refreshResults();
      } finally {
        syncingResultsRef.current = false;
        setSyncingResults(false);
        const again = syncAgainRef.current;
        if (again && mountedRef.current) {
          syncAgainRef.current = null;
          void handleSyncResults(again.lab);
        }
      }
    },
    [activeLab, api, assignmentId, refreshResults],
  );

  useEffect(() => {
    if (!grading.active || grading.practice || seatStatus !== 'RUNNING') return undefined;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void handleSyncResults(grading.lab);
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [grading.active, grading.practice, grading.lab, seatStatus, handleSyncResults]);

  const handleUserActivity = useCallback(() => {
    if (seatStatus !== 'RUNNING' || document.hidden) return;
    const now = Date.now();
    if (now - lastActivitySentRef.current < 30_000) return;
    lastActivitySentRef.current = now;
    void api.pingActivity(assignmentId).catch(() => undefined);
  }, [api, assignmentId, seatStatus]);

  useEffect(() => {
    if (seatStatus !== 'RUNNING') return undefined;
    const onInput = () => handleUserActivity();
    window.addEventListener('pointerdown', onInput, { passive: true });
    window.addEventListener('keydown', onInput, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onInput);
      window.removeEventListener('keydown', onInput);
    };
  }, [seatStatus, handleUserActivity]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (coldOpenVisible || tourOpen || glossaryOpen || confirmKind !== null) {
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          setFocusMode('3d');
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          setFocusMode('split');
          return;
        }
        if (e.key === '3') {
          e.preventDefault();
          setFocusMode('terminal');
          return;
        }
      }
      if (
        e.key === '[' &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !isEditableElement(e.target) &&
        focusMode === 'split'
      ) {
        e.preventDefault();
        setMissionCollapsed((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [coldOpenVisible, confirmKind, focusMode, glossaryOpen, tourOpen]);

  const prevFocusModeRef = useRef<RobolabFocusMode>(focusMode);
  useEffect(() => {
    const prev = prevFocusModeRef.current;
    prevFocusModeRef.current = focusMode;
    if (prev !== '3d' || focusMode === '3d' || terminalTab !== 'terminal') return;
    if (isEditableElement(document.activeElement)) return;
    const frame = requestAnimationFrame(() => terminalRef.current?.focusTerminal());
    return () => cancelAnimationFrame(frame);
  }, [focusMode, terminalTab]);

  const handleStartSeat = useCallback(
    async (targetLab: RobolabModuleCode = activeLab) => {
      if (
        actionInFlightRef.current.start ||
        actionInFlightRef.current.stop ||
        starting ||
        stopping ||
        switchingToLab !== null
      ) {
        return;
      }
      actionInFlightRef.current.start = true;
      sessionMutatingRef.current += 1;
      sessionSeqRef.current += 1;
      setStarting(true);
      setErrorBanner('');
      try {
        const started = await api.startSession(targetLab, assignmentId);
        if (!mountedRef.current) return;
        sessionSeqRef.current += 1;
        setSession(started);
        setActiveLab(targetLab);
        setPaused3d(false);
        const nextUrl = assignmentId
          ? `/labs/robolab-lime/${targetLab}?assignment_id=${assignmentId}`
          : `/labs/robolab-lime/${targetLab}`;
        navigate(nextUrl, { replace: true });
      } catch (err) {
        if (!mountedRef.current) return;
        const msg =
          err instanceof Error ? err.message : `Could not launch seat ${targetLab}.`;
        setErrorBanner(msg);
      } finally {
        actionInFlightRef.current.start = false;
        sessionMutatingRef.current = Math.max(0, sessionMutatingRef.current - 1);
        if (mountedRef.current) setStarting(false);
      }
    },
    [activeLab, api, assignmentId, navigate, starting, stopping, switchingToLab],
  );

  const handleStopSeat = useCallback(async () => {
    if (actionInFlightRef.current.stop || stopping) return;
    actionInFlightRef.current.stop = true;
    sessionMutatingRef.current += 1;
    sessionSeqRef.current += 1;
    setStopping(true);
    setErrorBanner('');
    try {
      const stopRes = await api.stopSession(assignmentId);
      if (!mountedRef.current) return;
      sessionSeqRef.current += 1;
      const nextStatus = String(stopRes?.status ?? '').toUpperCase();
      if (nextStatus === 'STOPPING') {
        setSession((prev) =>
          prev ? { ...prev, status: 'STOPPING' } : { status: 'STOPPING' },
        );
      } else {
        setSession(null);
      }
      setGrading((prev) => ({ ...prev, active: false, startedAt: null }));
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Could not stop robotics seat.';
      setErrorBanner(msg);
    } finally {
      actionInFlightRef.current.stop = false;
      sessionMutatingRef.current = Math.max(0, sessionMutatingRef.current - 1);
      if (mountedRef.current) setStopping(false);
    }
  }, [api, assignmentId, stopping]);

  const handleFreezeBreak = useCallback(async () => {
    if (actionInFlightRef.current.freeze || freezing || seatStatus !== 'RUNNING') return;
    actionInFlightRef.current.freeze = true;
    sessionMutatingRef.current += 1;
    sessionSeqRef.current += 1;
    setFreezing(true);
    setErrorBanner('');
    try {
      const updated = await api.freezeSession(assignmentId);
      if (!mountedRef.current) return;
      sessionSeqRef.current += 1;
      setSession(updated);
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Could not pause seat for break.';
      setErrorBanner(msg);
    } finally {
      actionInFlightRef.current.freeze = false;
      sessionMutatingRef.current = Math.max(0, sessionMutatingRef.current - 1);
      if (mountedRef.current) setFreezing(false);
    }
  }, [api, assignmentId, freezing, seatStatus]);

  const handleThawSeat = useCallback(async () => {
    if (actionInFlightRef.current.thaw || thawing || seatStatus !== 'FROZEN') return;
    actionInFlightRef.current.thaw = true;
    sessionMutatingRef.current += 1;
    sessionSeqRef.current += 1;
    setThawing(true);
    setErrorBanner('');
    try {
      const updated = await api.thawSession(assignmentId);
      if (!mountedRef.current) return;
      sessionSeqRef.current += 1;
      setSession(updated);
    } catch (err) {
      if (!mountedRef.current) return;
      const msg = err instanceof Error ? err.message : 'Could not resume Kavach-3.';
      setErrorBanner(msg);
    } finally {
      actionInFlightRef.current.thaw = false;
      sessionMutatingRef.current = Math.max(0, sessionMutatingRef.current - 1);
      if (mountedRef.current) setThawing(false);
    }
  }, [api, assignmentId, seatStatus, thawing]);

  const handleDownloadWork = useCallback(async () => {
    if (actionInFlightRef.current.download || downloadingWork || !downloadEnabled) return;
    actionInFlightRef.current.download = true;
    setDownloadingWork(true);
    setErrorBanner('');
    try {
      const { blob, filename } = await api.downloadWorkArchive(assignmentId, activeLab);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      const revokeId = window.setTimeout(() => {
        revokeTimersRef.current.delete(revokeId);
        URL.revokeObjectURL(url);
      }, 1000);
      revokeTimersRef.current.add(revokeId);
    } catch (err) {
      if (!mountedRef.current) return;
      const msg =
        err instanceof Error ? err.message : 'Could not download workspace archive.';
      setErrorBanner(msg);
    } finally {
      actionInFlightRef.current.download = false;
      if (mountedRef.current) setDownloadingWork(false);
    }
  }, [activeLab, api, assignmentId, downloadEnabled, downloadingWork]);

  const handleTogglePaused3d = useCallback(() => {
    const now = performance.now();
    if (now - actionInFlightRef.current.pause3dAt < 250) return;
    actionInFlightRef.current.pause3dAt = now;
    setPaused3d((v) => !v);
  }, []);

  const handleRunMissionCommand = useCallback(
    (cmd: string, kind: RobolabRunKind) => {
      const now = performance.now();
      if (now - actionInFlightRef.current.runCmdAt < 400) return;
      if (gradingActiveRef.current) return;
      actionInFlightRef.current.runCmdAt = now;
      if (seatStatus !== 'RUNNING') {
        void handleStartSeat(activeLab);
        return;
      }
      terminalRef.current?.runCommand(cmd, kind);
    },
    [activeLab, handleStartSeat, seatStatus],
  );

  const mintFoxgloveUrl = useCallback(async (): Promise<string> => {
    const ticketRes = await api.mintWsTicket('foxglove', assignmentId);
    return api.foxgloveWebSocketUrl(ticketRes.ticket, assignmentId);
  }, [api, assignmentId]);

  const mintTerminalWsUrl = useCallback(async (): Promise<string> => {
    const ticketRes = await api.mintWsTicket('terminal', assignmentId);
    return api.terminalWebSocketUrl(ticketRes.ticket, assignmentId);
  }, [api, assignmentId]);

  const handleGradingStarted = useCallback((info: ParsedSeatCheckCommand) => {
    gradingActiveRef.current = true;
    setClearedBanner(null);
    const staleCheckError = lastCheckErrorRef.current;
    if (staleCheckError) {
      lastCheckErrorRef.current = '';
      setErrorBanner((prev) => (prev === staleCheckError ? '' : prev));
    }
    setGrading((prev) => ({
      ...prev,
      active: true,
      practice: info.practice,
      lab: info.lab,
      startedAt: Date.now(),
    }));
  }, []);

  const handleGradingCompleted = useCallback(
    (outcome: TerminalGradingOutcome) => {
      if (outcome.practice) {
        setGrading((prev) => ({
          ...prev,
          active: false,
          startedAt: null,
          lastPracticeVerdict: {
            lab: outcome.lab,
            passed: outcome.passed,
            inconclusive: outcome.inconclusive,
            score: outcome.score,
            maxScore: outcome.maxScore,
            durationS: outcome.durationS,
            checks: outcome.checks,
            message: outcome.message,
            recordedAt: new Date().toISOString(),
          },
        }));
        setMissionTab('checks');
        return;
      }

      setGrading((prev) => ({
        ...prev,
        active: false,
        startedAt: null,
        cooldownUntil: outcome.inconclusive ? prev.cooldownUntil : Date.now() + 60_000,
      }));
      setMissionTab('checks');
      void handleSyncResults(outcome.lab);
    },
    [handleSyncResults],
  );

  const handleGradingAborted = useCallback((reason: string) => {
    const cooldownMatch = reason.match(/cooldown[^0-9]*(\d+)\s*s/i);
    const cooldownSec = cooldownMatch ? Number(cooldownMatch[1]) : 0;
    setGrading((prev) => ({
      ...prev,
      active: false,
      startedAt: null,
      cooldownUntil:
        cooldownSec > 0 ? Date.now() + cooldownSec * 1000 : prev.cooldownUntil,
    }));
    lastCheckErrorRef.current = reason;
    setErrorBanner(reason);
  }, []);

  const currentSeatLab = sessionModule ?? switchingToLab ?? activeLab;
  const seatForOtherLab =
    switchingToLab === null &&
    sessionModule !== null &&
    sessionModule !== activeLab &&
    (seatStatus === 'QUEUED' || seatStatus === 'PROVISIONING' || seatStatus === 'RUNNING' || seatStatus === 'FROZEN');

  const handleReturnToSeatLab = () => {
    if (!sessionModule) return;
    dismissOpenPopovers();
    setActiveLab(sessionModule);
    setClearedBanner(null);
    navigate(
      assignmentId
        ? `/labs/robolab-lime/${sessionModule}?assignment_id=${assignmentId}`
        : `/labs/robolab-lime/${sessionModule}`,
      { replace: true },
    );
  };

  const handleSelectLabFromSwitcher = (nextLab: RobolabModuleCode) => {
    dismissOpenPopovers();
    if (nextLab === activeLab && switchingToLab === null) return;
    const hasActiveOrBootingSeat =
      seatStatus === 'QUEUED' ||
      seatStatus === 'PROVISIONING' ||
      seatStatus === 'RUNNING' ||
      seatStatus === 'FROZEN' ||
      seatStatus === 'STOPPING' ||
      starting ||
      actionInFlightRef.current.start ||
      switchingToLab !== null;
    if (hasActiveOrBootingSeat && currentSeatLab !== nextLab) {
      setConfirmKind({ type: 'switch-lab', target: nextLab });
      return;
    }
    setActiveLab(nextLab);
    setClearedBanner(null);
    const nextUrl = assignmentId
      ? `/labs/robolab-lime/${nextLab}?assignment_id=${assignmentId}`
      : `/labs/robolab-lime/${nextLab}`;
    navigate(nextUrl, { replace: true });
  };

  useEffect(() => {
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    if (confirmKind && !dialog.open) {
      dialog.returnValue = '';
      if ('closedBy' in HTMLDialogElement.prototype) {
        dialog.setAttribute('closedby', 'any');
      }
      dialog.showModal();
    } else if (!confirmKind && dialog.open) {
      dialog.close('');
    }
  }, [confirmKind]);

  const handleSwitchLabSeat = useCallback(
    async (targetLab: RobolabModuleCode) => {
      const mySwitchSeq = ++switchSeqRef.current;
      sessionMutatingRef.current += 1;
      sessionSeqRef.current += 1;
      setSwitchingToLab(targetLab);
      setErrorBanner('');
      try {
        await handleStopSeat();
        if (!mountedRef.current || mySwitchSeq !== switchSeqRef.current) return;

        const deadline = Date.now() + 60_000;
        let oldSeatGone = false;
        while (Date.now() < deadline) {
          if (!mountedRef.current || mySwitchSeq !== switchSeqRef.current) return;
          let current: RobolabSessionInfo | null = null;
          let readOk = true;
          try {
            current = await api.getCurrentSession(assignmentId);
          } catch {
            readOk = false;
          }
          if (!mountedRef.current || mySwitchSeq !== switchSeqRef.current) return;
          if (readOk) {
            const st = normalizeSeatStatus(current);
            if (!current || st === 'IDLE' || st === 'STOPPED' || st === 'FAILED') {
              oldSeatGone = true;
              break;
            }
          }
          await new Promise((r) => window.setTimeout(r, 750));
        }

        if (!mountedRef.current || mySwitchSeq !== switchSeqRef.current) return;
        if (!oldSeatGone) {
          setErrorBanner('Your current seat is still stopping. Wait a moment, then switch again.');
          return;
        }
        sessionSeqRef.current += 1;
        setStarting(true);
        try {
          while (true) {
            if (!mountedRef.current || mySwitchSeq !== switchSeqRef.current) return;
            try {
              const started = await api.startSession(targetLab, assignmentId);
              if (!mountedRef.current || mySwitchSeq !== switchSeqRef.current) return;
              sessionSeqRef.current += 1;
              setSession(started);
              setActiveLab(targetLab);
              setPaused3d(false);
              const nextUrl = assignmentId
                ? `/labs/robolab-lime/${targetLab}?assignment_id=${assignmentId}`
                : `/labs/robolab-lime/${targetLab}`;
              navigate(nextUrl, { replace: true });
              return;
            } catch (err) {
              if (
                err instanceof RobolabApiError &&
                err.status === 409 &&
                Date.now() < deadline &&
                mountedRef.current &&
                mySwitchSeq === switchSeqRef.current
              ) {
                await new Promise((r) => window.setTimeout(r, 800));
                continue;
              }
              throw err;
            }
          }
        } catch (err) {
          if (!mountedRef.current || mySwitchSeq !== switchSeqRef.current) return;
          const msg =
            err instanceof Error ? err.message : `Could not launch seat ${targetLab}.`;
          setErrorBanner(msg);
        } finally {
          if (mountedRef.current && mySwitchSeq === switchSeqRef.current) {
            setStarting(false);
          }
        }
      } finally {
        sessionMutatingRef.current = Math.max(0, sessionMutatingRef.current - 1);
        if (mountedRef.current && mySwitchSeq === switchSeqRef.current) {
          setSwitchingToLab(null);
        }
      }
    },
    [api, assignmentId, handleStopSeat, navigate],
  );

  const executeConfirmedAction = useCallback(
    async (kind: ConfirmKind) => {
      if (kind.type === 'end-seat') {
        await handleStopSeat();
      } else if (kind.type === 'reset-workspace') {
        terminalRef.current?.runCommand('seat-reset', 'practice');
      } else if (kind.type === 'switch-lab') {
        await handleSwitchLabSeat(kind.target);
      }
    },
    [handleStopSeat, handleSwitchLabSeat],
  );

  const handleConfirmDialogClose = () => {
    const dialog = confirmDialogRef.current;
    const verdict = dialog?.returnValue ?? '';
    if (dialog) {
      dialog.returnValue = '';
    }
    const pending = confirmKind;
    setConfirmKind(null);
    if (verdict === 'confirm' && pending) {
      void executeConfirmedAction(pending);
    }
  };

  const handleConfirmBackdropPointerDown = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = confirmDialogRef.current;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    confirmPointerOutsideRef.current = !inside;
  };

  const handleConfirmBackdropPointerUp = (e: React.PointerEvent<HTMLDialogElement>) => {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const dialog = confirmDialogRef.current;
    if (!dialog || !confirmPointerOutsideRef.current) return;
    confirmPointerOutsideRef.current = false;
    const rect = dialog.getBoundingClientRect();
    const inside =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom;
    if (!inside) {
      dialog.close('cancel');
    }
  };

  const triggerHelpArrival = useCallback(() => {
    setBeaconActive(true);
    setArrivalNotice('Need a hand? Open Help anytime.');
    if (beaconTimerRef.current !== null) window.clearTimeout(beaconTimerRef.current);
    if (arrivalTimerRef.current !== null) window.clearTimeout(arrivalTimerRef.current);
    beaconTimerRef.current = window.setTimeout(() => {
      beaconTimerRef.current = null;
      setBeaconActive(false);
    }, 2400);
    arrivalTimerRef.current = window.setTimeout(() => {
      arrivalTimerRef.current = null;
      setArrivalNotice(null);
    }, 3200);
  }, []);

  const handleDismissArrival = useCallback(() => {
    setArrivalNotice(null);
    if (arrivalTimerRef.current !== null) {
      window.clearTimeout(arrivalTimerRef.current);
      arrivalTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const revokeTimers = revokeTimersRef.current;
    return () => {
      mountedRef.current = false;
      switchSeqRef.current += 1;
      if (beaconTimerRef.current !== null) window.clearTimeout(beaconTimerRef.current);
      if (arrivalTimerRef.current !== null) window.clearTimeout(arrivalTimerRef.current);
      if (copiedDeepLinkTimerRef.current !== null) {
        window.clearTimeout(copiedDeepLinkTimerRef.current);
      }
      for (const id of revokeTimers) {
        window.clearTimeout(id);
      }
      revokeTimers.clear();
    };
  }, []);

  const handleToggleGraphics = () => {
    const next: 'auto' | 'lite' = graphicsChoiceState === 'lite' ? 'auto' : 'lite';
    setGraphicsChoice(next);
    setGraphicsChoiceState(next);
  };

  const handleChangeLayout = (preset: RobolabLayoutPreset) => {
    dismissOpenPopovers();
    setFocusMode('split');
    setMissionCollapsed(false);
    setLayoutPreset(preset);
    persistPrefs({ layout_preset: preset });
  };

  const handleResetLayout = () => {
    dismissOpenPopovers();
    const defaultPreset: RobolabLayoutPreset = 'mission-left';
    setFocusMode('split');
    setMissionCollapsed(false);
    setSlotMap(DEFAULT_SLOT_MAP);
    setLayoutPreset(defaultPreset);
    persistPrefs({ layout_preset: defaultPreset });
  };

  const handleCopyDeepLink = () => {
    if (typeof window === 'undefined' || !navigator.clipboard?.writeText) return;
    void navigator.clipboard
      .writeText(window.location.href)
      .then(() => {
        if (!mountedRef.current) return;
        setCopiedDeepLink(true);
        if (copiedDeepLinkTimerRef.current !== null) {
          window.clearTimeout(copiedDeepLinkTimerRef.current);
        }
        copiedDeepLinkTimerRef.current = window.setTimeout(() => {
          copiedDeepLinkTimerRef.current = null;
          if (mountedRef.current) setCopiedDeepLink(false);
        }, 2600);
      })
      .catch(() => undefined);
  };

  const handleLayoutSettled = useCallback(() => {
    terminalRef.current?.scheduleFit();
  }, []);

  const handleToggleMissionCollapsed = useCallback(() => {
    setMissionCollapsed((v) => !v);
  }, []);

  const handleTourCancelFlip = useCallback(() => {
    flipGridRef.current?.cancelFlip();
  }, []);

  const handleTourPreviewSwap = useCallback(() => {
    flipGridRef.current?.previewSwap();
  }, []);

  const handleTourRestorePreviewSwap = useCallback(() => {
    flipGridRef.current?.restorePreviewSwap();
  }, []);

  const handleTourClose = useCallback(
    (completed: boolean) => {
      setTourOpen(false);
      setWorkspaceInert(false);
      if (completed) {
        persistPrefs({ tour_seen: true });
      }
    },
    [persistPrefs],
  );

  const handleColdOpenStartTour = useCallback(() => {
    setColdOpenVisible(false);
    persistPrefs({ intro_seen: true });
    setFocusMode('split');
    setMissionCollapsed(false);
    setTourOpen(true);
  }, [persistPrefs]);

  const handleColdOpenExploreOwn = useCallback(() => {
    setColdOpenVisible(false);
    persistPrefs({ intro_seen: true, tour_seen: true });
    triggerHelpArrival();
  }, [persistPrefs, triggerHelpArrival]);

  const handleColdOpenSkip = useCallback(() => {
    setColdOpenVisible(false);
    persistPrefs({ intro_seen: true });
  }, [persistPrefs]);

  const handleGlossaryClose = useCallback(() => {
    setGlossaryOpen(false);
  }, []);

  const labResults = useMemo(
    () =>
      results
        .filter((r) => normalizeRobolabModuleCode(String(r.lab)) === activeLab)
        .sort(compareResultsNewestFirst),
    [activeLab, results],
  );

  const activeLabInfo = ROBOLAB_LABS[activeLab];
  const foundationLabs = ROBOLAB_MODULE_CODES.filter((c) => c.startsWith('s'));
  const advancedLabs = ROBOLAB_MODULE_CODES.filter((c) => c.startsWith('a'));
  const remainingLabel = formatRemaining(remainingSeconds);
  const seatHasActiveRuntime = seatStatus === 'RUNNING' || seatStatus === 'FROZEN';
  const showDownloadControl = seatHasActiveRuntime ? downloadEnabled : serverDownloadEnabled;
  const canDownloadWork = downloadEnabled && seatHasActiveRuntime && !downloadingWork;

  return (
    <div className="robolab-shell flex min-h-dvh w-full flex-col overflow-y-auto lg:h-dvh lg:overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div ref={workspaceShellRef} className="flex min-h-0 flex-1 flex-col">
        <header className="z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-3 dark:border-slate-800 dark:bg-slate-900/95 sm:px-4 2xl:grid 2xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigate('/labs')}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-brand-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Labs</span>
            </button>

            <div
              data-tour="lab-switcher"
              className="flex min-w-0 items-center gap-2.5 rounded-xl px-1 py-0.5"
            >
              <button
                type="button"
                popoverTarget="robolab-lab-switcher-popover"
                className="robolab-switcher-trigger inline-flex h-9 min-w-0 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <span className="rounded-full bg-brand-200/80 px-1.5 py-0.5 font-mono text-xs font-bold uppercase text-slate-900 dark:bg-brand-600/35 dark:text-brand-200">
                  {activeLab}
                </span>
                <span className="max-w-[118px] truncate 2xl:max-w-[172px]">
                  {activeLabInfo.shortTitle}
                </span>
                {passedModules.includes(activeLab) && (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full bg-emerald-500"
                    aria-hidden="true"
                  />
                )}
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
              </button>

              <div
                id="robolab-lab-switcher-popover"
                popover="auto"
                ref={labSwitcherPopoverRef}
                className="robolab-switcher-popover w-[min(360px,calc(100vw-24px))] rounded-[22px] border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <div className="p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-display text-sm font-bold">
                      Kavach-3 missions
                    </span>
                    <span className="tabular text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {passedModules.length}/10 cleared
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="mb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Foundation track (s1 to s5)
                      </div>
                      <div className="space-y-1">
                        {foundationLabs.map((code) => {
                          const info = ROBOLAB_LABS[code];
                          const cleared = passedModules.includes(code);
                          const isCurrent = code === activeLab;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => handleSelectLabFromSwitcher(code)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                                isCurrent
                                  ? 'bg-brand-100 font-semibold text-slate-900 dark:bg-brand-600/25 dark:text-white'
                                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="font-mono font-bold uppercase text-slate-500 dark:text-slate-400">
                                  {code}
                                </span>
                                <span className="truncate">{info.title}</span>
                              </span>
                              {cleared && (
                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Advanced track (a1 to a5)
                      </div>
                      <div className="space-y-1">
                        {advancedLabs.map((code) => {
                          const info = ROBOLAB_LABS[code];
                          const cleared = passedModules.includes(code);
                          const isCurrent = code === activeLab;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => handleSelectLabFromSwitcher(code)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                                isCurrent
                                  ? 'bg-brand-100 font-semibold text-slate-900 dark:bg-brand-600/25 dark:text-white'
                                  : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="font-mono font-bold uppercase text-slate-500 dark:text-slate-400">
                                  {code}
                                </span>
                                <span className="truncate">{info.title}</span>
                              </span>
                              {cleared && (
                                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                                  <Check className="h-3 w-3" aria-hidden="true" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="hidden w-24 shrink-0 lg:block 2xl:w-32">
                <div className="mb-1 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <span>Progress</span>
                  <span className="tabular">{passedModules.length}/10</span>
                </div>
                <SegmentedBar
                  done={passedModules.length}
                  total={10}
                  label={`${passedModules.length} of 10 robotics missions cleared`}
                />
              </div>
            </div>

            {(remainingLabel || seatStatus !== 'IDLE') && (
              <span className="tabular hidden shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200 xl:inline-flex">
                <span
                  className={`h-2 w-2 rounded-full ${
                    seatStatus === 'RUNNING'
                      ? 'bg-emerald-500'
                      : seatStatus === 'FROZEN'
                        ? 'bg-sky-400'
                        : seatStatus === 'QUEUED' || seatStatus === 'PROVISIONING'
                          ? 'bg-amber-400'
                          : 'bg-slate-400'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {seatStatus === 'RUNNING'
                    ? remainingLabel || (previewStandin ? 'Preview' : 'Live')
                    : seatStatus === 'FROZEN'
                      ? 'Paused'
                      : seatStatus === 'QUEUED' || seatStatus === 'PROVISIONING'
                        ? 'Booting'
                        : seatStatus === 'STOPPING'
                          ? 'Stopping'
                          : 'Standby'}
                </span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center justify-center gap-2">
            <div
              data-tour="focus-controls"
              role="group"
              aria-label="Workspace focus mode"
              className="flex h-9 shrink-0 items-center gap-0.5 rounded-full bg-slate-100 p-1 dark:bg-slate-800/90"
            >
              {(
                [
                  { mode: '3d', label: '3D', title: '3D focus (Alt+1)', icon: Monitor },
                  { mode: 'split', label: 'Split', title: 'Split workspace (Alt+2)', icon: Columns2 },
                  { mode: 'terminal', label: 'Terminal', title: 'Terminal focus (Alt+3)', icon: TerminalIcon },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = focusMode === item.mode;
                return (
                  <button
                    key={item.mode}
                    type="button"
                    onClick={() => setFocusMode(item.mode)}
                    aria-pressed={active}
                    title={item.title}
                    className={`inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-brand-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div data-tour="layout-control" className="relative flex shrink-0 items-center">
              <button
                type="button"
                popoverTarget="robolab-layout-popover"
                title="Arrange workspace panels and presets"
                className="robolab-layout-trigger inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-800 transition-colors hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
                <span>Layout</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              </button>

              <div
                id="robolab-layout-popover"
                popover="auto"
                ref={layoutPopoverRef}
                className="robolab-layout-popover w-[min(340px,calc(100vw-24px))] rounded-[22px] border border-slate-200 bg-white text-slate-900 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <div className="p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        Workspace layout
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Switches smoothly without reloading 3D or shell
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetLayout}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'mission-left', label: 'Mission Left', desc: 'Stacked 3D + shell' },
                        { id: 'three-col', label: '3-Column', desc: 'Side-by-side wide' },
                        { id: 'wide-top', label: 'Wide 3D Top', desc: 'Full-width 3D view' },
                      ] as const
                    ).map((preset) => {
                      const active = layoutPreset === preset.id && focusMode === 'split';
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleChangeLayout(preset.id)}
                          aria-pressed={active}
                          className={`flex flex-col items-stretch rounded-2xl border p-2.5 text-left transition-colors ${
                            active
                              ? 'border-brand-400 bg-brand-50/85 dark:border-brand-500/60 dark:bg-brand-500/15'
                              : 'border-slate-200 bg-slate-50/70 hover:border-slate-300 hover:bg-slate-100/70 dark:border-slate-700/80 dark:bg-slate-800/60 dark:hover:border-slate-600'
                          }`}
                        >
                          <div className="mb-2 h-10 w-full rounded-lg bg-slate-200/70 p-1 dark:bg-slate-950/80">
                            {preset.id === 'mission-left' && (
                              <div className="grid h-full grid-cols-[1fr_1.7fr] gap-1">
                                <span className="rounded bg-brand-300/80 dark:bg-brand-500/50" />
                                <div className="grid grid-rows-2 gap-1">
                                  <span className="rounded bg-emerald-400/75 dark:bg-emerald-500/45" />
                                  <span className="rounded bg-slate-400/75 dark:bg-slate-600" />
                                </div>
                              </div>
                            )}
                            {preset.id === 'three-col' && (
                              <div className="grid h-full grid-cols-3 gap-1">
                                <span className="rounded bg-brand-300/80 dark:bg-brand-500/50" />
                                <span className="rounded bg-emerald-400/75 dark:bg-emerald-500/45" />
                                <span className="rounded bg-slate-400/75 dark:bg-slate-600" />
                              </div>
                            )}
                            {preset.id === 'wide-top' && (
                              <div className="grid h-full grid-rows-[1.4fr_1fr] gap-1">
                                <span className="rounded bg-emerald-400/75 dark:bg-emerald-500/45" />
                                <div className="grid grid-cols-2 gap-1">
                                  <span className="rounded bg-brand-300/80 dark:bg-brand-500/50" />
                                  <span className="rounded bg-slate-400/75 dark:bg-slate-600" />
                                </div>
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {preset.label}
                          </span>
                          <span className="mt-0.5 text-[11px] leading-tight text-slate-500 dark:text-slate-400">
                            {preset.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      dismissOpenPopovers();
                      if (focusMode !== 'split') setFocusMode('split');
                      setMissionCollapsed((v) => !v);
                    }}
                    className="mt-3 flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <span className="inline-flex items-center gap-2">
                      {missionCollapsed ? (
                        <PanelLeftOpen className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
                      ) : (
                        <PanelLeftClose className="h-3.5 w-3.5 text-brand-600 dark:text-brand-300" aria-hidden="true" />
                      )}
                      <span>{missionCollapsed ? 'Show mission panel' : 'Collapse mission panel'}</span>
                    </span>
                    <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300">
                      [
                    </kbd>
                  </button>

                  <p className="mt-2.5 flex items-start gap-1.5 text-xs leading-4 text-slate-500 dark:text-slate-400">
                    <GripVertical className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600 dark:text-brand-300" aria-hidden="true" />
                    <span>Drag any 6-dot handle on a panel header to swap slots live.</span>
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            {showDownloadControl && (
              <button
                type="button"
                onClick={() => void handleDownloadWork()}
                disabled={!canDownloadWork}
                aria-label={
                  downloadingWork
                    ? 'Preparing workspace archive'
                    : canDownloadWork
                      ? 'Download my work (.tar.gz)'
                      : 'Launch seat to download my work (.tar.gz)'
                }
                title={
                  downloadingWork
                    ? 'Preparing workspace archive...'
                    : canDownloadWork
                      ? 'Download your ~/labs workspace (.tar.gz)'
                      : 'Launch your Kavach-3 seat to download workspace files (.tar.gz)'
                }
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-brand-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline">
                  {downloadingWork ? 'Saving...' : 'Download'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label={theme === 'dark' ? 'Switch to Soft Daylight' : 'Switch to Ember dark'}
              title={theme === 'dark' ? 'Switch to Soft Daylight' : 'Switch to Ember dark'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-700 transition-colors hover:bg-brand-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-300" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" aria-hidden="true" />
              )}
            </button>

            <HelpMascotDock
              beaconActive={beaconActive}
              arrivalNotice={arrivalNotice}
              onDismissArrival={handleDismissArrival}
              onOpenGlossary={() => {
                setGlossaryHighlight(null);
                setGlossaryOpen(true);
              }}
              graphicsChoice={graphicsChoiceState}
              onToggleGraphics={handleToggleGraphics}
              seatStatus={seatStatus}
              freezing={freezing}
              onFreezeBreak={() => void handleFreezeBreak()}
              downloadEnabled={downloadEnabled}
              downloadFeatureEnabled={showDownloadControl}
              downloadUrl={downloadEnabled ? api.downloadWorkUrl(assignmentId) : null}
              onDownloadWork={() => void handleDownloadWork()}
              downloadingWork={downloadingWork}
              onReplayStory={() => setColdOpenVisible(true)}
              onReplayTour={() => {
                setFocusMode('split');
                setMissionCollapsed(false);
                setTourOpen(true);
              }}
              onOpen3dGuide={() => {
                if (focusMode === 'terminal') setFocusMode('split');
                if (paused3d) setPaused3d(false);
                setLichtblickGuideNonce((n) => n + 1);
              }}
              registerPopover={registerHelpPopover}
            />

            <span className="h-5 w-px bg-slate-200 dark:bg-slate-800" aria-hidden="true" />

            {seatStatus === 'FROZEN' ? (
              <button
                type="button"
                onClick={() => void handleThawSeat()}
                disabled={thawing || frozenBy === 'instructor'}
                title={
                  frozenBy === 'instructor'
                    ? 'Paused by instructor'
                    : 'Wake Kavach-3 seat from break freeze'
                }
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{thawing ? 'Waking...' : 'Resume Kavach-3'}</span>
              </button>
            ) : seatStatus === 'RUNNING' ||
              seatStatus === 'QUEUED' ||
              seatStatus === 'PROVISIONING' ? (
              <button
                type="button"
                onClick={() => setConfirmKind({ type: 'end-seat' })}
                disabled={stopping}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-rose-950/50 dark:hover:text-rose-200 disabled:opacity-50"
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                <span>{stopping ? 'Ending...' : 'End seat'}</span>
              </button>
            ) : seatStatus === 'STOPPING' ? (
              <button
                type="button"
                disabled
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-slate-200 px-3.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                <span>Stopping...</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleStartSeat(activeLab)}
                disabled={starting || loadingInitial}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-brand-300 bg-brand-50 px-3.5 text-xs font-semibold text-brand-900 transition-colors hover:bg-brand-100 dark:border-brand-500/45 dark:bg-brand-500/15 dark:text-brand-100 dark:hover:bg-brand-500/25 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{starting ? 'Launching...' : 'Launch seat'}</span>
              </button>
            )}
          </div>
        </header>

        {!browserInfo.supported && !browserBannerDismissed && (
          <div
            role="status"
            className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/90 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/45 dark:text-amber-100 sm:mx-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>
                For the best live 3D simulation, open Kavach-3 in Google Chrome, Microsoft Edge, or another Chromium-based browser ({browserInfo.label} detected).
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyDeepLink}
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
              >
                {copiedDeepLink ? (
                  <>
                    <Check className="h-3 w-3" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setBrowserBannerDismissed(true)}
                aria-label="Dismiss browser notice"
                className="rounded-full p-1 transition-colors hover:bg-amber-200/70 dark:hover:bg-amber-900/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {seatForOtherLab && sessionModule && (
          <div
            role="alert"
            className="mx-3 mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/90 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/45 dark:text-amber-100 sm:mx-4"
          >
            <div className="flex min-w-0 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>
                Your running seat is for {sessionModule.toUpperCase()}, but this page is {activeLab.toUpperCase()}. Checks for {activeLab.toUpperCase()} will not run in it.
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmKind({ type: 'switch-lab', target: activeLab })}
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
              >
                Switch seat to {activeLab.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={handleReturnToSeatLab}
                className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-900/40 dark:text-amber-100 dark:hover:bg-amber-900/60"
              >
                Back to {sessionModule.toUpperCase()}
              </button>
            </div>
          </div>
        )}

        {switchingToLab && (
          <div
            role="status"
            aria-live="polite"
            className="mx-3 mt-2 flex items-center gap-2 rounded-2xl border border-amber-300/90 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/45 dark:text-amber-100 sm:mx-4"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
            <span>
              Stopping current seat before launching {switchingToLab.toUpperCase()}...
            </span>
          </div>
        )}

        {errorBanner && !grading.active && (
          <div
            role="alert"
            className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-900 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200 sm:mx-4"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner('')}
              aria-label="Dismiss alert"
              className="rounded-full p-1 transition-colors hover:bg-rose-200/60 dark:hover:bg-rose-900/60"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <main className="flex min-h-0 flex-1 flex-col p-3 sm:p-3.5">
          <FlipGrid
            ref={flipGridRef}
            layoutPreset={layoutPreset}
            focusMode={focusMode}
            missionCollapsed={missionCollapsed}
            onToggleMissionCollapsed={handleToggleMissionCollapsed}
            slotMap={slotMap}
            onSlotMapChange={setSlotMap}
            onDraggingChange={setDraggingGrid}
            onLayoutSettled={handleLayoutSettled}
            renderMission={(dragHandle) => (
              <MissionPanel
                labCode={activeLab}
                activeTab={missionTab}
                onTabChange={setMissionTab}
                seatStatus={seatStatus}
                frozenBy={frozenBy}
                thawing={thawing}
                onThawSeat={() => void handleThawSeat()}
                grading={grading}
                results={labResults}
                passedModules={passedModules}
                clearedBanner={clearedBanner}
                onDismissCleared={() => setClearedBanner(null)}
                onNextLab={(next) => handleSelectLabFromSwitcher(next)}
                onOpenGlossaryTerm={(termId) => {
                  setGlossaryHighlight(termId);
                  setGlossaryOpen(true);
                }}
                onRunCommand={handleRunMissionCommand}
                onOpenFileInEditor={(relPath) => {
                  terminalRef.current?.openFileInEditor(relPath);
                }}
                onSyncResults={() => void handleSyncResults(activeLab)}
                syncingResults={syncingResults}
                onStartSeat={() => void handleStartSeat(activeLab)}
                startingSeat={starting || switchingToLab !== null}
                collapsed={missionCollapsed}
                onToggleCollapse={() => setMissionCollapsed((v) => !v)}
                dragHandle={dragHandle}
              />
            )}
            renderStage={(dragHandle) => (
              <LichtblickStage
                key={sessionGen || 'standby'}
                labCode={activeLab}
                pendingLabCode={switchingToLab}
                userId={user?.id ?? null}
                seatStatus={seatStatus}
                frozenBy={frozenBy}
                focusMode={focusMode}
                paused3d={paused3d}
                onTogglePaused3d={handleTogglePaused3d}
                onThawSeat={() => void handleThawSeat()}
                thawing={thawing}
                onStartSeat={() => void handleStartSeat(activeLab)}
                startingSeat={starting || switchingToLab !== null}
                mintFoxgloveUrl={mintFoxgloveUrl}
                mintTerminalWsUrl={mintTerminalWsUrl}
                isGrading={grading.active}
                onUserActivity={handleUserActivity}
                pointerShieldActive={draggingGrid}
                previewStandin={previewStandin}
                compactHeader={layoutPreset === 'three-col'}
                suppressIntroPrompt={
                  coldOpenVisible || tourOpen || glossaryOpen || confirmKind !== null
                }
                guideTriggerNonce={lichtblickGuideNonce}
                dragHandle={dragHandle}
              />
            )}
            renderTerminal={(dragHandle) => (
              <RoboticsTerminalPane
                key={sessionGen || 'standby'}
                ref={terminalRef}
                labCode={activeLab}
                userId={user?.id ?? null}
                seatStatus={seatStatus}
                activeTab={terminalTab}
                onTabChange={setTerminalTab}
                isGrading={grading.active}
                gradingPractice={grading.practice}
                canExpandEditor={focusMode === 'split'}
                onExpandEditor={() => setFocusMode('terminal')}
                isEditorExpanded={focusMode === 'terminal'}
                onRestoreEditor={() => setFocusMode('split')}
                compactHeader={layoutPreset === 'three-col'}
                onRequestResetWorkspace={() => setConfirmKind({ type: 'reset-workspace' })}
                mintTerminalWsUrl={mintTerminalWsUrl}
                onGradingStarted={handleGradingStarted}
                onGradingCompleted={handleGradingCompleted}
                onGradingAborted={handleGradingAborted}
                onUserActivity={handleUserActivity}
                dragHandle={dragHandle}
              />
            )}
          />
        </main>
      </div>

      {coldOpenVisible && (
        <Suspense fallback={null}>
          <LazyStoryColdOpen
            open={coldOpenVisible}
            onStartTour={handleColdOpenStartTour}
            onExploreOwn={handleColdOpenExploreOwn}
            onSkip={handleColdOpenSkip}
          />
        </Suspense>
      )}

      {tourOpen && (
        <Suspense fallback={null}>
          <LazyRoboticsTour
            open={tourOpen}
            onClose={handleTourClose}
            onArriveHelpDock={triggerHelpArrival}
            cancelFlip={handleTourCancelFlip}
            onPreviewSwap={handleTourPreviewSwap}
            onRestorePreviewSwap={handleTourRestorePreviewSwap}
            onWorkspaceInertChange={setWorkspaceInert}
          />
        </Suspense>
      )}

      {glossaryOpen && (
        <Suspense fallback={null}>
          <LazyRoboticsGlossary
            open={glossaryOpen}
            highlightTermId={glossaryHighlight}
            onClose={handleGlossaryClose}
          />
        </Suspense>
      )}

      <dialog
        ref={confirmDialogRef}
        onClose={handleConfirmDialogClose}
        onPointerDown={handleConfirmBackdropPointerDown}
        onPointerUp={handleConfirmBackdropPointerUp}
        style={{ width: 'min(440px, calc(100vw - 28px))' }}
        className="robolab-glossary-dialog"
      >
        {confirmKind && (
          <div className="p-6">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {confirmKind.type === 'end-seat'
                ? 'End this Kavach-3 seat?'
                : confirmKind.type === 'reset-workspace'
                  ? `Restore starter files for ${activeLab.toUpperCase()}?`
                  : `Switch seat to ${confirmKind.target.toUpperCase()}?`}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
              {confirmKind.type === 'end-seat'
                ? 'All submitted scores stay recorded in CyberRange. Unsaved files inside the seat container are discarded when the seat stops.'
                : confirmKind.type === 'reset-workspace'
                  ? 'Running seat-reset backs up your current folder before restoring clean starter files for this lab.'
                  : `This stops ${currentSeatLab.toUpperCase()} and boots a fresh seat for ${confirmKind.target.toUpperCase()}, which takes about a minute. All submitted scores stay recorded in CyberRange. Unsaved files inside the seat container are discarded when the seat stops.`}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => confirmDialogRef.current?.close('cancel')}
                className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {confirmKind.type === 'end-seat' ? 'Keep seat running' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => confirmDialogRef.current?.close('confirm')}
                className={`rounded-full px-4 py-2 text-xs font-semibold text-white transition-colors ${
                  confirmKind.type === 'end-seat'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-brand-600 hover:bg-brand-700'
                }`}
              >
                {confirmKind.type === 'end-seat'
                  ? 'End seat'
                  : confirmKind.type === 'reset-workspace'
                    ? 'Run seat-reset'
                    : `Launch ${confirmKind.target.toUpperCase()}`}
              </button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};
