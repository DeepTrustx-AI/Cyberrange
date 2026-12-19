import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Compass,
  Cpu,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import { webglAvailable } from '../../utils/webgl';
import type {
  FrozenByRole,
  LichtblickLayoutFile,
  RobolabFocusMode,
  RobolabModuleCode,
  RobolabNormalizedStatus,
} from './types';
import {
  isAllowedLichtblickLayout,
  resolveLabLayout,
  ROBOLAB_DEFAULT_LAYOUT,
} from './types';
import { buildTrustedLichtblickUrl, seedLichtblickViewerDefaults } from './api';
import { LichtblickGuide, LichtblickIntroPrompt } from './LichtblickGuide';
import { RoboticsDrivePad } from './RoboticsDrivePad';

const BOOT_SLOW_MS = 5 * 60 * 1000;

export interface LichtblickStageProps {
  labCode: RobolabModuleCode;
  pendingLabCode?: RobolabModuleCode | null;
  userId?: number | null;
  seatStatus: RobolabNormalizedStatus;
  frozenBy: FrozenByRole;
  focusMode: RobolabFocusMode;
  paused3d: boolean;
  onTogglePaused3d: () => void;
  onThawSeat: () => void;
  thawing: boolean;
  onStartSeat: () => void;
  startingSeat: boolean;
  mintFoxgloveUrl: () => Promise<string>;
  mintTerminalWsUrl?: () => Promise<string>;
  isGrading?: boolean;
  onUserActivity?: () => void;
  pointerShieldActive: boolean;
  previewStandin: boolean;
  compactHeader?: boolean;
  suppressIntroPrompt?: boolean;
  guideTriggerNonce?: number;
  dragHandle: React.ReactNode;
}

const LAYOUT_OPTIONS: Array<{
  file: LichtblickLayoutFile;
  label: string;
  hint: string;
}> = [
  { file: 'base.json', label: 'Base 3D', hint: '3D robot + LiDAR scan · recommended for s1 to s3, a2' },
  { file: 'camera.json', label: 'Camera', hint: '3D + live RGB-D camera feed · recommended for s4' },
  { file: 'nav.json', label: 'Nav Map', hint: '3D + map, costmap & path · recommended for s5, a4; whole-room view in a3, a5' },
  { file: 'detection.json', label: 'Vision', hint: '3D + YOLOX object boxes · recommended for a1' },
  { file: 'manip.json', label: 'Arm & Grip', hint: '3D + camera + arm trajectory · recommended for a3, a5' },
];

const STANDBY_CAPABILITIES = ['360° LiDAR', 'RGB-D Camera', '6-DOF Arm'] as const;

const HIDDEN_SLEEP_MS = 15_000;

function readLichtblickIntroSeen(userId: number | null | undefined): boolean {
  try {
    const key = `robolab_lichtblick_intro_seen_v1:${userId ?? 'guest'}`;
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeLichtblickIntroSeen(userId: number | null | undefined): void {
  try {
    const key = `robolab_lichtblick_intro_seen_v1:${userId ?? 'guest'}`;
    window.localStorage.setItem(key, '1');
  } catch {
    return;
  }
}

export const LichtblickStage: React.FC<LichtblickStageProps> = ({
  labCode,
  pendingLabCode = null,
  userId = null,
  seatStatus,
  frozenBy,
  focusMode,
  paused3d,
  onTogglePaused3d,
  onThawSeat,
  thawing,
  onStartSeat,
  startingSeat,
  mintFoxgloveUrl,
  mintTerminalWsUrl,
  isGrading = false,
  onUserActivity,
  pointerShieldActive,
  previewStandin,
  compactHeader = false,
  suppressIntroPrompt = false,
  guideTriggerNonce = 0,
  dragHandle,
}) => {
  const [layoutFile, setLayoutFile] = useState<LichtblickLayoutFile>(
    ROBOLAB_DEFAULT_LAYOUT[labCode],
  );
  const [iframeSrc, setIframeSrc] = useState<string | null>(null);
  const [loadingTicket, setLoadingTicket] = useState<boolean>(false);
  const [ticketError, setTicketError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);
  const [hiddenSlept, setHiddenSlept] = useState<boolean>(false);
  const [dismissedSwTip, setDismissedSwTip] = useState<boolean>(false);
  const [dismissedControlsHint, setDismissedControlsHint] = useState<boolean>(false);
  const [viewerReady, setViewerReady] = useState<boolean>(false);
  const [introPromptOpen, setIntroPromptOpen] = useState<boolean>(false);
  const [guideOpen, setGuideOpen] = useState<boolean>(false);
  const [pendingGuideOpen, setPendingGuideOpen] = useState<boolean>(false);
  const [introSeen, setIntroSeen] = useState<boolean>(() => readLichtblickIntroSeen(userId));
  const isSoftwareWebgl = useMemo(() => !webglAvailable(), []);
  const recommendedLayout = ROBOLAB_DEFAULT_LAYOUT[labCode];

  const sleepTimerRef = useRef<number | null>(null);
  const readyPollRef = useRef<number | null>(null);
  const ticketReqRef = useRef<number>(0);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const presetsRef = useRef<HTMLDivElement | null>(null);
  const lastTriggerNonceRef = useRef<number>(guideTriggerNonce);

  useEffect(() => {
    setIntroSeen(readLichtblickIntroSeen(userId));
  }, [userId]);

  useEffect(() => {
    setLayoutFile(ROBOLAB_DEFAULT_LAYOUT[labCode]);
  }, [labCode]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        if (sleepTimerRef.current !== null) {
          window.clearTimeout(sleepTimerRef.current);
        }
        sleepTimerRef.current = window.setTimeout(() => {
          sleepTimerRef.current = null;
          setHiddenSlept(true);
        }, HIDDEN_SLEEP_MS);
      } else {
        if (sleepTimerRef.current !== null) {
          window.clearTimeout(sleepTimerRef.current);
          sleepTimerRef.current = null;
        }
        setHiddenSlept(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (sleepTimerRef.current !== null) {
        window.clearTimeout(sleepTimerRef.current);
        sleepTimerRef.current = null;
      }
    };
  }, []);

  const shouldMountIframe =
    seatStatus === 'RUNNING' &&
    focusMode !== 'terminal' &&
    !paused3d &&
    !hiddenSlept;

  const refreshIframeTicket = useCallback(async () => {
    const seq = ++ticketReqRef.current;
    setLoadingTicket(true);
    setTicketError(null);
    try {
      const wsUrl = await mintFoxgloveUrl();
      if (seq !== ticketReqRef.current) return;
      const nextSrc = buildTrustedLichtblickUrl(
        wsUrl,
        resolveLabLayout(layoutFile, labCode),
        window.location.origin,
      );
      seedLichtblickViewerDefaults();
      setIframeSrc(nextSrc);
    } catch (err) {
      if (seq !== ticketReqRef.current) return;
      const message =
        err instanceof Error ? err.message : 'Could not open live 3D stream.';
      setTicketError(message);
      setIframeSrc(null);
    } finally {
      if (seq === ticketReqRef.current) {
        setLoadingTicket(false);
      }
    }
  }, [labCode, layoutFile, mintFoxgloveUrl]);

  useEffect(() => {
    if (!shouldMountIframe) {
      ticketReqRef.current += 1;
      setIframeSrc(null);
      setLoadingTicket(false);
      setTicketError(null);
      setViewerReady(false);
      setIntroPromptOpen(false);
      setGuideOpen(false);
      return;
    }
    setViewerReady(false);
    void refreshIframeTicket();
  }, [shouldMountIframe, reloadNonce, refreshIframeTicket]);

  const stopReadyPoll = useCallback(() => {
    if (readyPollRef.current !== null) {
      window.clearInterval(readyPollRef.current);
      readyPollRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopReadyPoll();
  }, [stopReadyPoll]);

  const handleIframeLoad = useCallback(() => {
    stopReadyPoll();
    let checks = 0;
    let settled = false;
    const markReady = () => {
      settled = true;
      stopReadyPoll();
      setViewerReady(true);
    };
    const checkReady = () => {
      checks += 1;
      try {
        const doc = iframeRef.current?.contentDocument;
        if (!doc) {
          markReady();
          return;
        }
        const hasPanel = Boolean(
          doc.querySelector(
            '[data-testid="panel-mouseenter-container 3D!robot"], [data-testid^="panel-mouseenter-container 3D"]',
          ),
        );
        if (hasPanel || checks >= 28) {
          markReady();
        }
      } catch {
        markReady();
      }
    };
    checkReady();
    if (!settled && readyPollRef.current === null) {
      readyPollRef.current = window.setInterval(checkReady, 350);
    }
  }, [stopReadyPoll]);

  useEffect(() => {
    if (
      shouldMountIframe &&
      viewerReady &&
      !introSeen &&
      !suppressIntroPrompt &&
      !guideOpen
    ) {
      setIntroPromptOpen(true);
    } else if (suppressIntroPrompt || !shouldMountIframe) {
      setIntroPromptOpen(false);
    }
  }, [guideOpen, introSeen, shouldMountIframe, suppressIntroPrompt, viewerReady]);

  useEffect(() => {
    if (seatStatus !== 'RUNNING') {
      setPendingGuideOpen(false);
    }
  }, [seatStatus]);

  useEffect(() => {
    if (guideTriggerNonce === lastTriggerNonceRef.current) return;
    lastTriggerNonceRef.current = guideTriggerNonce;
    if (guideTriggerNonce > 0) {
      if (shouldMountIframe && viewerReady) {
        setPendingGuideOpen(false);
        setIntroPromptOpen(false);
        setGuideOpen(true);
      } else {
        setPendingGuideOpen(true);
      }
    }
  }, [guideTriggerNonce, shouldMountIframe, viewerReady]);

  useEffect(() => {
    if (pendingGuideOpen && shouldMountIframe && viewerReady) {
      setPendingGuideOpen(false);
      setIntroPromptOpen(false);
      setGuideOpen(true);
    }
  }, [pendingGuideOpen, shouldMountIframe, viewerReady]);

  const handleAcceptIntro = useCallback(() => {
    writeLichtblickIntroSeen(userId);
    setIntroSeen(true);
    setIntroPromptOpen(false);
    setGuideOpen(true);
  }, [userId]);

  const handleDeclineIntro = useCallback(() => {
    writeLichtblickIntroSeen(userId);
    setIntroSeen(true);
    setIntroPromptOpen(false);
  }, [userId]);

  const handleCloseGuide = useCallback(() => {
    writeLichtblickIntroSeen(userId);
    setIntroSeen(true);
    setPendingGuideOpen(false);
    setGuideOpen(false);
  }, [userId]);

  const handleOpenGuideNow = useCallback(() => {
    setIntroPromptOpen(false);
    if (shouldMountIframe && viewerReady) {
      setPendingGuideOpen(false);
      setGuideOpen(true);
    } else {
      setPendingGuideOpen(true);
    }
  }, [shouldMountIframe, viewerReady]);

  const handleSelectLayout = (next: LichtblickLayoutFile) => {
    if (!isAllowedLichtblickLayout(next)) return;
    setLayoutFile(next);
  };

  const handleReloadViewport = () => {
    if (paused3d) {
      onTogglePaused3d();
      return;
    }
    setReloadNonce((n) => n + 1);
  };

  const booting = seatStatus === 'QUEUED' || seatStatus === 'PROVISIONING';
  const [bootSlow, setBootSlow] = useState(false);
  useEffect(() => {
    if (!booting) return undefined;
    const timer = window.setTimeout(() => setBootSlow(true), BOOT_SLOW_MS);
    return () => {
      window.clearTimeout(timer);
      setBootSlow(false);
    };
  }, [booting]);

  const statusPill = (() => {
    if (seatStatus === 'FROZEN') {
      return { dot: 'bg-sky-400', text: 'Frozen' };
    }
    if (seatStatus === 'QUEUED' || seatStatus === 'PROVISIONING') {
      return { dot: 'bg-amber-400', text: 'Booting' };
    }
    if (seatStatus !== 'RUNNING') {
      return { dot: 'bg-slate-500', text: 'Standby' };
    }
    if (paused3d || hiddenSlept || focusMode === 'terminal') {
      return { dot: 'bg-amber-400', text: '3D paused' };
    }
    if (loadingTicket) {
      return { dot: 'bg-amber-400', text: 'Connecting' };
    }
    if (ticketError) {
      return { dot: 'bg-rose-400', text: 'Reconnect' };
    }
    return { dot: 'bg-emerald-400', text: previewStandin ? 'Preview' : 'Live' };
  })();

  return (
    <div
      ref={stageRef}
      style={{ colorScheme: 'only dark' }}
      className="flex h-full min-h-0 w-full flex-col bg-[#15151A] text-slate-100"
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-1.5 border-b border-[#2B2724] bg-[#191716] px-2.5 select-none">
        <div className="flex shrink-0 items-center gap-1.5">
          {dragHandle}
          <Box className="h-3.5 w-3.5 shrink-0 text-[#9BE3C8]" aria-hidden="true" />
          <span className="min-w-[76px] whitespace-nowrap text-xs font-semibold text-slate-200">
            Kavach-3 3D
          </span>
          {previewStandin && !compactHeader && (
            <span className="hidden whitespace-nowrap rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-200 2xl:inline">
              Local Preview Stand-In
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 items-center overflow-x-auto">
          <div
            ref={presetsRef}
            role="group"
            aria-label="3D viewport layout preset"
            className="ml-auto flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.06] p-0.5"
          >
            {LAYOUT_OPTIONS.map((opt) => {
              const active = layoutFile === opt.file;
              const isRecommended = opt.file === recommendedLayout;
              return (
                <button
                  key={opt.file}
                  type="button"
                  onClick={() => handleSelectLayout(opt.file)}
                  aria-pressed={active}
                  title={opt.hint}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#F6C6A6] text-[#1A1614]'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <span>{opt.label}</span>
                  {isRecommended && !active && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#9BE3C8]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={handleOpenGuideNow}
            disabled={!shouldMountIframe || !iframeSrc}
            title="Start interactive live walkthrough of the 3D viewer"
            aria-label="Start 3D Viewer Live Guide"
            className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white/[0.07] px-2 py-0.5 text-xs font-medium text-[#F6C6A6] transition-colors hover:bg-[#F6C6A6]/20 hover:text-white disabled:opacity-40"
          >
            <Compass className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className={compactHeader ? 'hidden 2xl:inline' : 'hidden xl:inline'}>
              3D Guide
            </span>
          </button>

          <button
            type="button"
            onClick={onTogglePaused3d}
            disabled={seatStatus !== 'RUNNING'}
            aria-pressed={paused3d}
            aria-label={paused3d ? 'Resume 3D viewport' : 'Pause 3D viewport'}
            title={
              paused3d
                ? 'Resume live 3D WebGL viewport'
                : 'Pause 3D viewport to save CPU and battery while coding'
            }
            className={`inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium transition-colors disabled:opacity-40 ${
              paused3d
                ? 'bg-[#9BE3C8] text-[#191716]'
                : 'bg-white/[0.07] text-slate-200 hover:bg-white/15'
            }`}
          >
            {paused3d ? (
              <>
                <Play className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Resume 3D</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className={compactHeader ? 'hidden 2xl:inline' : 'hidden xl:inline'}>
                  Pause 3D
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleReloadViewport}
            disabled={seatStatus !== 'RUNNING'}
            title="Reset 3D camera and reconnect stream"
            aria-label="Reset 3D camera and reconnect stream"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <span
            title={statusPill.text}
            className="inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.06] px-2 py-0.5 text-xs font-medium text-slate-200"
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusPill.dot}`} aria-hidden="true" />
            <span className={compactHeader ? 'hidden 2xl:inline' : 'hidden xl:inline'}>
              {statusPill.text}
            </span>
          </span>
        </div>
      </div>

      {isSoftwareWebgl && !dismissedSwTip && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 border-b border-[#2B2724] bg-[#211D1B] px-3 py-1.5 text-xs text-slate-200"
        >
          <div className="flex items-center gap-2">
            <Cpu className="h-3.5 w-3.5 shrink-0 text-[#FFE08A]" aria-hidden="true" />
            <span>
              Software 3D detected: use Terminal focus (Alt+3) while coding and 3D focus (Alt+1) when watching Kavach-3.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDismissedSwTip(true)}
            aria-label="Dismiss graphics tip"
            className="rounded-full p-1 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        className={`relative min-h-0 flex-1 bg-[#15151A] ${
          pointerShieldActive ? 'pointer-events-none select-none' : ''
        }`}
        style={{ contain: 'layout style paint' }}
      >
        {shouldMountIframe && iframeSrc ? (
          <>
            <iframe
              ref={iframeRef}
              key={`${layoutFile}:${reloadNonce}`}
              src={iframeSrc}
              onLoad={handleIframeLoad}
              title={`Kavach-3 3D viewport (${labCode.toUpperCase()})`}
              sandbox="allow-scripts allow-same-origin"
              className="h-full w-full border-0 bg-[#15151A]"
            />
            <LichtblickIntroPrompt
              open={introPromptOpen}
              onAccept={handleAcceptIntro}
              onDecline={handleDeclineIntro}
            />
            <LichtblickGuide
              open={guideOpen}
              iframeRef={iframeRef}
              stageRef={stageRef}
              presetsRef={presetsRef}
              onClose={handleCloseGuide}
            />
            {labCode === 's5' && mintTerminalWsUrl && !introPromptOpen && !guideOpen && (
              <RoboticsDrivePad
                enabled={viewerReady}
                blockedReason={isGrading ? 'Driving is paused while a check runs' : null}
                mintTerminalWsUrl={mintTerminalWsUrl}
                iframeRef={iframeRef}
                stageRef={stageRef}
                onUserActivity={onUserActivity}
              />
            )}
            {!dismissedControlsHint && !introPromptOpen && !guideOpen && (
              <div className="pointer-events-auto absolute top-12 right-2.5 z-10 inline-flex max-w-[calc(100%-20px)] items-center gap-2 rounded-full border border-[#2B2724] bg-[#191716]/95 px-2.5 py-1 text-xs text-slate-300 shadow-sm">
                <span className="truncate">Drag: Orbit · Right-drag: Pan · Scroll: Zoom</span>
                <button
                  type="button"
                  onClick={() => setDismissedControlsHint(true)}
                  aria-label="Dismiss 3D controls hint"
                  className="shrink-0 rounded-full p-0.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            )}
          </>
        ) : seatStatus === 'FROZEN' ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Mascot pose="sleep" size={56} interactive={false} />
            <div className="max-w-sm space-y-1.5">
              <h2 className="font-display text-base font-bold text-slate-100">
                Kavach-3 is paused for a break
              </h2>
              <p className="text-xs leading-5 text-slate-300">
                {frozenBy === 'instructor'
                  ? 'Your instructor paused this seat. Your files and world state stay intact until resumed.'
                  : '3D rendering and simulator CPU are sleeping while you take a break. Your workspace files stay intact.'}
              </p>
            </div>
            {frozenBy !== 'instructor' && (
              <button
                type="button"
                onClick={onThawSeat}
                disabled={thawing}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#F6C6A6] px-4 py-2 text-xs font-semibold text-[#1A1614] transition-colors hover:bg-[#f2b890] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{thawing ? 'Waking Kavach-3...' : 'Resume Kavach-3'}</span>
              </button>
            )}
          </div>
        ) : seatStatus === 'QUEUED' || seatStatus === 'PROVISIONING' ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(246,198,166,0.18), transparent 68%)',
              }}
            >
              <Mascot pose="carry" size={56} interactive={false} />
            </div>
            <div className="max-w-sm space-y-1">
              <h2 className="font-display text-base font-bold text-slate-100">
                Booting Kavach-3 ({(pendingLabCode ?? labCode).toUpperCase()})
              </h2>
              <p className="text-xs leading-5 text-slate-300">
                Read your Mission Brief on the left while Gazebo Harmonic and ROS 2 Jazzy start up.
              </p>
              <p role="status" className="text-xs leading-5 text-[#F6C6A6]">
                {bootSlow
                  ? 'Still booting after 5 minutes? Press End seat at the top, then launch the seat again.'
                  : ''}
              </p>
            </div>
            <ol className="w-full max-w-xs space-y-1.5 rounded-2xl border border-[#2B2724] bg-[#191716] p-3 text-left text-xs">
              <li className="flex items-center gap-2 text-[#9BE3C8]">
                {seatStatus === 'PROVISIONING' ? (
                  <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#F6C6A6]" aria-hidden="true" />
                )}
                <span>Allocating isolated seat</span>
              </li>
              <li
                className={`flex items-center gap-2 ${
                  seatStatus === 'PROVISIONING' ? 'text-[#F6C6A6]' : 'text-slate-400'
                }`}
              >
                {seatStatus === 'PROVISIONING' ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
                ) : (
                  <span className="h-3.5 w-3.5 shrink-0 text-center font-mono text-[10px] text-slate-500">
                    2
                  </span>
                )}
                <span>Starting Gazebo physics &amp; ROS 2</span>
              </li>
              <li className="flex items-center gap-2 text-slate-400">
                <span className="h-3.5 w-3.5 shrink-0 text-center font-mono text-[10px] text-slate-500">
                  3
                </span>
                <span>Connecting 3D &amp; shell streams</span>
              </li>
            </ol>
          </div>
        ) : seatStatus !== 'RUNNING' ? (
          <div className="flex h-full flex-col items-center justify-center gap-3.5 p-6 text-center">
            <div
              className="flex h-20 w-20 items-center justify-center rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(246,198,166,0.18), transparent 68%)',
              }}
            >
              <Mascot pose="wave" size={58} interactive={false} />
            </div>
            <div className="max-w-sm space-y-1.5">
              <h2 className="font-display text-base font-bold text-slate-100">
                Ready to boot Kavach-3 ({(pendingLabCode ?? labCode).toUpperCase()})
              </h2>
              <p className="text-xs leading-5 text-slate-300">
                Launch your isolated robotics seat to stream live Gazebo physics, ROS 2 topics, and interactive 3D telemetry.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {STANDBY_CAPABILITIES.map((cap) => (
                <span
                  key={cap}
                  className="rounded-full border border-[#2B2724] bg-[#191716] px-2.5 py-0.5 text-xs font-medium text-slate-300"
                >
                  {cap}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={onStartSeat}
              disabled={startingSeat}
              className="mt-0.5 inline-flex items-center gap-1.5 rounded-full bg-[#F6C6A6] px-4 py-2 text-xs font-semibold text-[#1A1614] shadow-sm transition-colors hover:bg-[#f2b890] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {startingSeat ? 'Launching seat...' : `Launch Kavach-3 (${labCode.toUpperCase()})`}
              </span>
            </button>
          </div>
        ) : paused3d || hiddenSlept ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Mascot pose="sleep" size={52} interactive={false} />
            <div className="max-w-sm space-y-1.5">
              <h2 className="font-display text-base font-bold text-slate-100">
                3D viewport paused to save CPU
              </h2>
              <p className="text-xs leading-5 text-slate-300">
                WebGL and Foxglove streaming are suspended while paused. Your simulator and shell keep running untouched.
              </p>
            </div>
            <button
              type="button"
              onClick={paused3d ? onTogglePaused3d : () => setHiddenSlept(false)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#9BE3C8] px-4 py-2 text-xs font-semibold text-[#191716] transition-colors hover:bg-[#82d9b9]"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Resume live 3D view</span>
            </button>
          </div>
        ) : ticketError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Mascot pose="think" size={52} interactive={false} />
            <div className="max-w-sm space-y-1.5">
              <h2 className="font-display text-base font-bold text-slate-100">
                3D stream disconnected
              </h2>
              <p className="text-xs leading-5 text-slate-300">{ticketError}</p>
            </div>
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reconnect 3D</span>
            </button>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <Mascot pose="carry" size={48} interactive={false} />
            <p className="text-xs font-medium text-slate-300">
              Connecting secure Foxglove 3D stream...
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
