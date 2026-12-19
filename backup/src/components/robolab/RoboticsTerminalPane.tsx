import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import {
  FileCode2,
  RefreshCw,
  RotateCcw,
  Terminal as TerminalIcon,
} from 'lucide-react';
import { RoboticsCodeEditor } from './RoboticsCodeEditor';
import {
  buildRobolabLoadCommand,
  buildRobolabSaveCommands,
  isValidRobolabEditorPath,
  matchInterceptedRobolabFile,
  parseSeatCheckCommand,
  parseSeatCheckTranscript,
  PTY_B64_PACE_MS,
  stripAnsiEscapes,
  type ParsedSeatCheckCommand,
  type TerminalGradingOutcome,
} from './api';
import type {
  RobolabModuleCode,
  RobolabNormalizedStatus,
  RobolabRunKind,
  RobolabTerminalTab,
} from './types';
import { ROBOLAB_ALLOWED_FILES } from './types';

const FRAME_WRITE_CAP_BYTES = 65_536;
const MAX_WRITE_QUEUE_BYTES = 512 * 1024;

function base64ToUtf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

type PtyCapture = {
  mode: 'load' | 'save';
  buffer: string;
  timer: number;
  done: (output: string | null, refreshPrompt?: boolean) => void;
};

export interface RoboticsTerminalHandle {
  runCommand: (command: string, kind: RobolabRunKind) => void;
  openFileInEditor: (relPath: string) => void;
  scheduleFit: () => void;
  focusTerminal: () => void;
}

export interface RoboticsTerminalPaneProps {
  labCode: RobolabModuleCode;
  userId: number | null;
  seatStatus: RobolabNormalizedStatus;
  activeTab: RobolabTerminalTab;
  onTabChange: (tab: RobolabTerminalTab) => void;
  isGrading: boolean;
  gradingPractice: boolean;
  canExpandEditor: boolean;
  onExpandEditor: () => void;
  isEditorExpanded: boolean;
  onRestoreEditor: () => void;
  compactHeader?: boolean;
  onRequestResetWorkspace: () => void;
  mintTerminalWsUrl: () => Promise<string>;
  onGradingStarted: (info: ParsedSeatCheckCommand) => void;
  onGradingCompleted: (outcome: TerminalGradingOutcome) => void;
  onGradingAborted: (reason: string) => void;
  onUserActivity: () => void;
  dragHandle: React.ReactNode;
}

export const RoboticsTerminalPane = forwardRef<
  RoboticsTerminalHandle,
  RoboticsTerminalPaneProps
>(function RoboticsTerminalPane(
  {
    labCode,
    userId,
    seatStatus,
    activeTab,
    onTabChange,
    isGrading,
    gradingPractice,
    canExpandEditor,
    onExpandEditor,
    isEditorExpanded,
    onRestoreEditor,
    compactHeader = false,
    onRequestResetWorkspace,
    mintTerminalWsUrl,
    onGradingStarted,
    onGradingCompleted,
    onGradingAborted,
    onUserActivity,
    dragHandle,
  },
  ref,
) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const lastSentSizeRef = useRef<{ rows: number; cols: number } | null>(null);
  const connectSeqRef = useRef<number>(0);
  const retryTimerRef = useRef<number | null>(null);
  const retryDelayRef = useRef<number>(2500);
  const fitRafRef = useRef<number | null>(null);
  const writeRafRef = useRef<number | null>(null);
  const writeQueueRef = useRef<string[]>([]);
  const writeQueueBytesRef = useRef<number>(0);
  const decoderRef = useRef<TextDecoder>(new TextDecoder());
  const commandBufRef = useRef<string>('');
  const transcriptTailRef = useRef<string>('');
  const lastOutcomeKeyRef = useRef<string>('');
  const outcomeFlushTimerRef = useRef<number | null>(null);
  const captureRef = useRef<PtyCapture | null>(null);
  const disposedRef = useRef<boolean>(false);

  const labCodeRef = useRef<RobolabModuleCode>(labCode);
  const isGradingRef = useRef<boolean>(isGrading);
  const seatStatusRef = useRef<RobolabNormalizedStatus>(seatStatus);
  const mintUrlRef = useRef(mintTerminalWsUrl);
  const onGradingStartedRef = useRef(onGradingStarted);
  const onGradingCompletedRef = useRef(onGradingCompleted);
  const onGradingAbortedRef = useRef(onGradingAborted);
  const onUserActivityRef = useRef(onUserActivity);

  labCodeRef.current = labCode;
  isGradingRef.current = isGrading;
  seatStatusRef.current = seatStatus;
  mintUrlRef.current = mintTerminalWsUrl;
  onGradingStartedRef.current = onGradingStarted;
  onGradingCompletedRef.current = onGradingCompleted;
  onGradingAbortedRef.current = onGradingAborted;
  onUserActivityRef.current = onUserActivity;

  const [connState, setConnState] = useState<
    'idle' | 'connecting' | 'connected' | 'disconnected'
  >('idle');
  const [selectedFile, setSelectedFile] = useState<string>(
    ROBOLAB_ALLOWED_FILES[labCode][0],
  );
  const [interceptBanner, setInterceptBanner] = useState<string | null>(null);
  const [busyRun, setBusyRun] = useState<{ command: string; kind: RobolabRunKind } | null>(null);
  const [stoppingBusy, setStoppingBusy] = useState<boolean>(false);

  useEffect(() => {
    setSelectedFile(ROBOLAB_ALLOWED_FILES[labCode][0]);
    setInterceptBanner(null);
    setBusyRun(null);
  }, [labCode]);

  const scheduleFit = useCallback(() => {
    if (fitRafRef.current !== null || disposedRef.current) return;
    fitRafRef.current = window.requestAnimationFrame(() => {
      fitRafRef.current = null;
      if (
        disposedRef.current ||
        !fitAddonRef.current ||
        !termRef.current ||
        !hostRef.current ||
        hostRef.current.offsetParent === null
      ) {
        return;
      }
      try {
        fitAddonRef.current.fit();
      } catch {
        return;
      }
    });
  }, []);

  const flushWriteQueue = useCallback(() => {
    const term = termRef.current;
    if (!term || writeQueueRef.current.length === 0) return;

    let budget = FRAME_WRITE_CAP_BYTES;
    let batch = '';
    while (writeQueueRef.current.length > 0 && budget > 0) {
      const head = writeQueueRef.current[0];
      if (head.length <= budget) {
        batch += head;
        budget -= head.length;
        writeQueueRef.current.shift();
        writeQueueBytesRef.current = Math.max(0, writeQueueBytesRef.current - head.length);
      } else {
        batch += head.slice(0, budget);
        writeQueueRef.current[0] = head.slice(budget);
        writeQueueBytesRef.current = Math.max(0, writeQueueBytesRef.current - budget);
        budget = 0;
      }
    }

    if (batch) {
      term.write(batch);
    }

    if (writeQueueRef.current.length > 0 && !disposedRef.current) {
      writeRafRef.current = window.requestAnimationFrame(() => {
        writeRafRef.current = null;
        flushWriteQueue();
      });
    }
  }, []);

  const enqueueWrite = useCallback(
    (text: string) => {
      if (!text || disposedRef.current) return;
      writeQueueRef.current.push(text);
      writeQueueBytesRef.current += text.length;
      while (
        writeQueueBytesRef.current > MAX_WRITE_QUEUE_BYTES &&
        writeQueueRef.current.length > 1
      ) {
        const dropped = writeQueueRef.current.shift();
        if (dropped) {
          writeQueueBytesRef.current = Math.max(
            0,
            writeQueueBytesRef.current - dropped.length,
          );
        }
      }
      if (writeRafRef.current === null) {
        writeRafRef.current = window.requestAnimationFrame(() => {
          writeRafRef.current = null;
          flushWriteQueue();
        });
      }
    },
    [flushWriteQueue],
  );

  const finalizeGradingOutcome = useCallback((tailSnapshot: string) => {
    if (outcomeFlushTimerRef.current !== null) {
      window.clearTimeout(outcomeFlushTimerRef.current);
      outcomeFlushTimerRef.current = null;
    }
    const outcome = parseSeatCheckTranscript(tailSnapshot);
    if (!outcome) return;
    const sigKey = `${outcome.lab}:${outcome.practice}:${outcome.score}:${outcome.checks.length}:${outcome.resultId ?? outcome.durationS ?? ''}`;
    if (sigKey !== lastOutcomeKeyRef.current) {
      lastOutcomeKeyRef.current = sigKey;
      transcriptTailRef.current = '';
      onGradingCompletedRef.current(outcome);
    }
  }, []);

  const inspectOutputForGrading = useCallback(
    (chunk: string) => {
      transcriptTailRef.current = (transcriptTailRef.current + chunk).slice(-8192);
      const tail = transcriptTailRef.current;

      if (
        /\[[AS][1-5]\s+(?:SCORED|PRACTICE)\]/i.test(tail) ||
        /result_id:\s*[a-f0-9]{8,64}/i.test(tail)
      ) {
        const outcome = parseSeatCheckTranscript(tail);
        if (outcome) {
          const cleanTail = stripAnsiEscapes(tail).replace(/\r/g, '');
          const scoredComplete =
            !outcome.practice &&
            !outcome.inconclusive &&
            (Boolean(outcome.resultId) || /sig:\s*[a-f0-9]{8}/i.test(cleanTail));
          const inconclusiveComplete =
            outcome.inconclusive && /retryable telemetry diagnostic/i.test(cleanTail);
          const practicePromptSeen =
            outcome.practice &&
            outcome.checks.length > 0 &&
            /(?:^|\n)[^\n]*[$#]\s*$/.test(cleanTail);

          if (scoredComplete || inconclusiveComplete || practicePromptSeen) {
            finalizeGradingOutcome(tail);
          } else {
            if (outcomeFlushTimerRef.current !== null) {
              window.clearTimeout(outcomeFlushTimerRef.current);
            }
            outcomeFlushTimerRef.current = window.setTimeout(() => {
              outcomeFlushTimerRef.current = null;
              if (!disposedRef.current && transcriptTailRef.current) {
                finalizeGradingOutcome(transcriptTailRef.current);
              }
            }, 260);
          }
        }
        return;
      }

      if (isGradingRef.current) {
        const errMatch = stripAnsiEscapes(tail).match(
          /(?:^|\n)(ERROR:\s*[^\n]+|checker unavailable:[^\n]+)/i,
        );
        if (errMatch) {
          if (outcomeFlushTimerRef.current !== null) {
            window.clearTimeout(outcomeFlushTimerRef.current);
            outcomeFlushTimerRef.current = null;
          }
          transcriptTailRef.current = '';
          onGradingAbortedRef.current(errMatch[1].trim());
        }
      }
    },
    [finalizeGradingOutcome],
  );

  const abortPendingCapture = useCallback(() => {
    const pending = captureRef.current;
    if (!pending) return;
    captureRef.current = null;
    window.clearTimeout(pending.timer);
    pending.done(null, false);
  }, []);

  const sendResizeIfChanged = useCallback((sock: WebSocket | null, rows: number, cols: number) => {
    if (!sock || sock.readyState !== WebSocket.OPEN || rows <= 0 || cols <= 0) return;
    const prev = lastSentSizeRef.current;
    if (prev && prev.rows === rows && prev.cols === cols) return;
    lastSentSizeRef.current = { rows, cols };
    sock.send(JSON.stringify({ type: 'resize', rows, cols }));
  }, []);

  const closeSocketCleanly = useCallback(
    (isUnload = false) => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      lastSentSizeRef.current = null;
      abortPendingCapture();
      const sock = socketRef.current;
      socketRef.current = null;
      if (!sock) return;
      sock.onopen = null;
      sock.onmessage = null;
      sock.onerror = null;
      sock.onclose = null;
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.close(1000, isUnload ? 'page unload' : 'closing');
        } catch {
          return;
        }
      } else if (sock.readyState === WebSocket.CONNECTING) {
        if (isUnload) {
          try {
            sock.close(1000, 'page unload');
          } catch {
            return;
          }
        } else {
          sock.onopen = () => {
            try {
              sock.close(1000, 'closing');
            } catch {
              return;
            }
          };
        }
      }
    },
    [abortPendingCapture],
  );

  const connectSocket = useCallback(async () => {
    if (disposedRef.current) return;
    if (seatStatusRef.current !== 'RUNNING') {
      closeSocketCleanly(false);
      setConnState('idle');
      return;
    }

    const seq = ++connectSeqRef.current;
    closeSocketCleanly(false);
    setConnState('connecting');

    let wsUrl: string;
    try {
      wsUrl = await mintUrlRef.current();
    } catch {
      if (seq !== connectSeqRef.current || disposedRef.current) return;
      setConnState('disconnected');
      if (seatStatusRef.current === 'RUNNING' && !isGradingRef.current) {
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          void connectSocket();
        }, retryDelayRef.current);
        retryDelayRef.current = Math.min(12_000, Math.round(retryDelayRef.current * 1.6));
      }
      return;
    }

    if (seq !== connectSeqRef.current || disposedRef.current) return;

    let sock: WebSocket;
    try {
      sock = new WebSocket(wsUrl);
    } catch {
      setConnState('disconnected');
      return;
    }
    sock.binaryType = 'arraybuffer';
    socketRef.current = sock;

    sock.onopen = () => {
      if (socketRef.current !== sock || disposedRef.current) {
        try {
          sock.close(1000, 'stale');
        } catch {
          return;
        }
        return;
      }
      retryDelayRef.current = 2500;
      setConnState('connected');
      if (
        fitAddonRef.current &&
        termRef.current &&
        hostRef.current &&
        hostRef.current.offsetParent !== null
      ) {
        try {
          fitAddonRef.current.fit();
        } catch {
          void 0;
        }
      }
      if (termRef.current) {
        sendResizeIfChanged(sock, termRef.current.rows, termRef.current.cols);
      }
    };

    sock.onmessage = (event) => {
      if (socketRef.current !== sock || disposedRef.current) return;
      const text =
        typeof event.data === 'string'
          ? event.data
          : decoderRef.current.decode(new Uint8Array(event.data as ArrayBuffer), {
              stream: true,
            });
      if (!text) return;

      const capture = captureRef.current;
      if (capture) {
        capture.buffer += text;
        const done =
          capture.mode === 'load'
            ? /__CR_ROBO_B64__([A-Za-z0-9+/=]*)__CR_ROBO_END__/.test(capture.buffer)
            : capture.buffer.includes('__CR_ROBO_SAVED__') ||
              capture.buffer.includes('__CR_ROBO_FAILED__');
        if (done) {
          window.clearTimeout(capture.timer);
          captureRef.current = null;
          capture.done(capture.buffer, true);
        }
        return;
      }

      enqueueWrite(text);
      inspectOutputForGrading(text);
    };

    sock.onerror = () => {
      if (socketRef.current !== sock || disposedRef.current) return;
      if (!isGradingRef.current) {
        setConnState('disconnected');
      }
    };

    sock.onclose = () => {
      if (socketRef.current !== sock || disposedRef.current) return;
      socketRef.current = null;
      lastSentSizeRef.current = null;
      abortPendingCapture();
      if (seatStatusRef.current === 'FROZEN') {
        setConnState('idle');
        return;
      }
      setConnState('disconnected');
      if (seatStatusRef.current === 'RUNNING') {
        const delay = isGradingRef.current ? 4000 : retryDelayRef.current;
        retryTimerRef.current = window.setTimeout(() => {
          retryTimerRef.current = null;
          void connectSocket();
        }, delay);
        retryDelayRef.current = Math.min(12_000, Math.round(retryDelayRef.current * 1.6));
      }
    };
  }, [abortPendingCapture, closeSocketCleanly, enqueueWrite, inspectOutputForGrading, sendResizeIfChanged]);

  useEffect(() => {
    disposedRef.current = false;
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily:
        '"JetBrains Mono Variable", "JetBrains Mono", Menlo, Monaco, Consolas, monospace',
      fontSize: 13,
      lineHeight: 1.28,
      scrollback: 2500,
      theme: {
        background: '#11100F',
        foreground: '#F2F4F7',
        cursor: '#9BE3C8',
        selectionBackground: 'rgba(246, 198, 166, 0.28)',
        black: '#262832',
        red: '#EF4444',
        green: '#10B981',
        yellow: '#F59E0B',
        blue: '#F2A47A',
        magenta: '#F7C9D6',
        cyan: '#7DD3FC',
        white: '#F9FAFB',
        brightBlack: '#64748B',
        brightRed: '#F87171',
        brightGreen: '#9BE3C8',
        brightYellow: '#FFE08A',
        brightBlue: '#F6C6A6',
        brightMagenta: '#F7C9D6',
        brightCyan: '#B7DCF5',
        brightWhite: '#FFFFFF',
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(host);
    termRef.current = term;
    fitAddonRef.current = fitAddon;
    scheduleFit();

    const dataDisposable = term.onData((data) => {
      onUserActivityRef.current();
      const sock = socketRef.current;

      if ((data === '\r' || data === '\n') && term.buffer.active.type === 'normal') {
        const intercepted = matchInterceptedRobolabFile(
          commandBufRef.current,
          labCodeRef.current,
        );
        if (intercepted) {
          setInterceptBanner(intercepted);
          return;
        }
      }

      if (sock && sock.readyState === WebSocket.OPEN) {
        sock.send(data);
      }

      const tracking = stripAnsiEscapes(data);
      for (const ch of tracking) {
        if (ch === '\r' || ch === '\n') {
          const parsed = parseSeatCheckCommand(commandBufRef.current, labCodeRef.current);
          commandBufRef.current = '';
          if (parsed) {
            transcriptTailRef.current = '';
            lastOutcomeKeyRef.current = '';
            onGradingStartedRef.current(parsed);
          }
        } else if (ch === '\x7f' || ch === '\b') {
          commandBufRef.current = commandBufRef.current.slice(0, -1);
        } else if (ch === '\x15' || ch === '\x03') {
          commandBufRef.current = '';
        } else if (ch === '\x17') {
          commandBufRef.current = commandBufRef.current.replace(/\S+\s*$/, '');
        } else if (ch.charCodeAt(0) >= 32) {
          commandBufRef.current += ch;
        }
      }
    });

    const resizeDisposable = term.onResize(({ rows, cols }) => {
      sendResizeIfChanged(socketRef.current, rows, cols);
    });

    const ro = new ResizeObserver(() => scheduleFit());
    ro.observe(host);

    const onResize = () => scheduleFit();
    const onUnload = () => closeSocketCleanly(true);
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('pagehide', onUnload);

    return () => {
      disposedRef.current = true;
      connectSeqRef.current += 1;
      window.removeEventListener('resize', onResize);
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('pagehide', onUnload);
      ro.disconnect();
      dataDisposable.dispose();
      resizeDisposable.dispose();
      closeSocketCleanly(false);
      if (fitRafRef.current !== null) window.cancelAnimationFrame(fitRafRef.current);
      if (writeRafRef.current !== null) window.cancelAnimationFrame(writeRafRef.current);
      if (outcomeFlushTimerRef.current !== null) {
        window.clearTimeout(outcomeFlushTimerRef.current);
        outcomeFlushTimerRef.current = null;
      }
      abortPendingCapture();
      term.dispose();
      termRef.current = null;
      fitAddonRef.current = null;
    };
  }, [abortPendingCapture, closeSocketCleanly, scheduleFit, sendResizeIfChanged]);

  useEffect(() => {
    if (seatStatus === 'RUNNING') {
      scheduleFit();
      const timer = window.setTimeout(() => {
        void connectSocket();
      }, 0);
      return () => window.clearTimeout(timer);
    }
    connectSeqRef.current += 1;
    closeSocketCleanly(false);
    setConnState('idle');
    return undefined;
  }, [seatStatus, connectSocket, closeSocketCleanly, scheduleFit]);

  useEffect(() => {
    if (activeTab === 'terminal') {
      scheduleFit();
    }
  }, [activeTab, scheduleFit]);

  const sendRawToPty = useCallback((payload: string): boolean => {
    const sock = socketRef.current;
    if (!sock || sock.readyState !== WebSocket.OPEN) return false;
    sock.send(payload);
    return true;
  }, []);

  const runPacedCaptured = useCallback(
    async (
      mode: 'load' | 'save',
      lines: string[],
      timeoutMs: number,
    ): Promise<string | null> => {
      if (captureRef.current && mode === 'load') {
        const waitDeadline = Date.now() + 6500;
        while (captureRef.current && Date.now() < waitDeadline && !disposedRef.current) {
          await new Promise((r) => window.setTimeout(r, 40));
        }
      }
      if (
        captureRef.current ||
        !socketRef.current ||
        socketRef.current.readyState !== WebSocket.OPEN ||
        termRef.current?.buffer.active.type !== 'normal' ||
        isGradingRef.current ||
        seatStatusRef.current === 'FROZEN'
      ) {
        return null;
      }
      return new Promise((resolve) => {
        let settled = false;
        const finish = (output: string | null, refreshPrompt = true) => {
          if (settled) return;
          settled = true;
          if (
            refreshPrompt &&
            !disposedRef.current &&
            socketRef.current?.readyState === WebSocket.OPEN
          ) {
            sendRawToPty('\r');
          }
          resolve(output);
        };
        const timer = window.setTimeout(() => {
          captureRef.current = null;
          finish(null, true);
        }, timeoutMs);
        const ownCapture: PtyCapture = { mode, buffer: '', timer, done: finish };
        const ownSocket = socketRef.current;
        captureRef.current = ownCapture;

        void (async () => {
          for (let i = 0; i < lines.length; i += 1) {
            if (
              captureRef.current !== ownCapture ||
              socketRef.current !== ownSocket ||
              disposedRef.current
            ) {
              break;
            }
            if (!sendRawToPty(lines[i])) {
              abortPendingCapture();
              break;
            }
            if (i + 1 < lines.length) {
              await new Promise((r) => window.setTimeout(r, PTY_B64_PACE_MS));
            }
          }
        })();
      });
    },
    [abortPendingCapture, sendRawToPty],
  );

  const handleLoadFileFromSeat = useCallback(
    async (relPath: string): Promise<string | null> => {
      const cmd = buildRobolabLoadCommand(labCodeRef.current, relPath);
      if (!cmd) return null;
      const out = await runPacedCaptured('load', [cmd], 6000);
      if (out === null) return null;
      const match = out.match(/__CR_ROBO_B64__([A-Za-z0-9+/=]*)__CR_ROBO_END__/);
      if (!match) return null;
      try {
        return match[1] ? base64ToUtf8(match[1]) : '';
      } catch {
        return null;
      }
    },
    [runPacedCaptured],
  );

  const handleSaveFileToSeat = useCallback(
    async (relPath: string, text: string): Promise<'saved' | 'failed' | 'timeout'> => {
      const tag = Math.random().toString(36).slice(2, 10);
      const lines = buildRobolabSaveCommands(labCodeRef.current, relPath, text, tag);
      if (!lines) return 'failed';
      const timeoutMs = Math.max(15_000, lines.length * (PTY_B64_PACE_MS + 40) + 6000);
      const out = await runPacedCaptured('save', lines, timeoutMs);
      if (out === null) return 'timeout';
      if (out.includes('__CR_ROBO_SAVED__')) return 'saved';
      return 'failed';
    },
    [runPacedCaptured],
  );

  const shellAtPrompt = useCallback((): boolean => {
    const term = termRef.current;
    if (!term) return true;
    const buf = term.buffer.active;
    let row = buf.baseY + buf.cursorY;
    let text = buf.getLine(row)?.translateToString(false, 0, buf.cursorX) ?? '';
    while (row > 0 && buf.getLine(row)?.isWrapped) {
      row -= 1;
      text = (buf.getLine(row)?.translateToString(false) ?? '') + text;
    }
    return /[$#] /.test(text) || /[$#]$/.test(text.trimEnd());
  }, []);

  const runCommand = useCallback(
    (command: string, kind: RobolabRunKind) => {
      const trimmed = command.trim();
      if (!trimmed) return;
      onTabChange('terminal');
      onUserActivityRef.current();
      if (captureRef.current) return;
      const parsed = kind === 'shell' ? null : parseSeatCheckCommand(trimmed, labCodeRef.current);
      if ((parsed || kind === 'shell') && !shellAtPrompt()) {
        setBusyRun({ command: trimmed, kind });
        termRef.current?.focus();
        return;
      }
      setBusyRun(null);
      commandBufRef.current = '';
      if (!sendRawToPty(`\x15${trimmed}\r`)) return;
      if (parsed) {
        transcriptTailRef.current = '';
        lastOutcomeKeyRef.current = '';
        onGradingStartedRef.current({
          lab: parsed.lab,
          practice: kind === 'practice' || parsed.practice,
        });
      }
      termRef.current?.focus();
    },
    [onTabChange, sendRawToPty, shellAtPrompt],
  );

  const handleStopBusyAndRun = useCallback(async () => {
    const pending = busyRun;
    if (!pending || stoppingBusy) return;
    setStoppingBusy(true);
    sendRawToPty('');
    for (let i = 0; i < 12 && !shellAtPrompt(); i += 1) {
      await new Promise((r) => window.setTimeout(r, 250));
    }
    setStoppingBusy(false);
    if (!shellAtPrompt()) return;
    setBusyRun(null);
    runCommand(pending.command, pending.kind);
  }, [busyRun, runCommand, sendRawToPty, shellAtPrompt, stoppingBusy]);

  const openFileInEditor = useCallback(
    (relPath: string) => {
      const cleaned = relPath.trim().replace(/^~\//, '');
      if (isValidRobolabEditorPath(labCodeRef.current, cleaned)) {
        setSelectedFile(cleaned);
        onTabChange('editor');
      }
    },
    [onTabChange],
  );

  useImperativeHandle(
    ref,
    () => ({
      runCommand,
      openFileInEditor,
      scheduleFit,
      focusTerminal: () => termRef.current?.focus(),
    }),
    [openFileInEditor, runCommand, scheduleFit],
  );

  const handleInterceptAnswer = (openEditor: boolean) => {
    const target = interceptBanner;
    setInterceptBanner(null);
    if (openEditor && target) {
      sendRawToPty('\x15');
      commandBufRef.current = '';
      setSelectedFile(target);
      onTabChange('editor');
      return;
    }
    sendRawToPty('\r');
    commandBufRef.current = '';
    termRef.current?.focus();
  };

  const activeFilename = selectedFile.split('/').pop() ?? selectedFile;
  const showStandbyCard = seatStatus !== 'RUNNING' && seatStatus !== 'FROZEN';

  return (
    <div
      style={{ colorScheme: 'only dark' }}
      className="flex h-full min-h-0 w-full flex-col bg-[#11100F] text-slate-100"
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-1.5 border-b border-[#2B2724] bg-[#191716] px-2.5 select-none">
        <div className="flex min-w-0 items-center gap-1.5">
          {dragHandle}
          <div
            role="tablist"
            aria-label="Workspace shell views"
            className="flex shrink-0 items-center gap-0.5 rounded-full bg-white/[0.06] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'terminal'}
              onClick={() => onTabChange('terminal')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                activeTab === 'terminal'
                  ? 'bg-[#F6C6A6] text-[#1A1614]'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <TerminalIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Terminal</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'editor'}
              onClick={() => onTabChange('editor')}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                activeTab === 'editor'
                  ? 'bg-[#F6C6A6] text-[#1A1614]'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <FileCode2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Code editor</span>
              {!compactHeader && (
                <span
                  className={`hidden font-mono text-[11px] 2xl:inline ${
                    activeTab === 'editor' ? 'text-[#1A1614]/75' : 'text-slate-400'
                  }`}
                >
                  · {activeFilename}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="flex min-w-0 shrink-0 items-center gap-1.5">
          {isGrading ? (
            <span
              role="status"
              className="max-w-[260px] truncate rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-medium text-[#FFE08A]"
              title="Shell paused while Kavach-3 grades: watch live in 3D"
            >
              {gradingPractice
                ? 'Practice check running: watch Kavach-3 live in 3D'
                : 'Shell paused while Kavach-3 grades: watch live in 3D'}
            </span>
          ) : seatStatus === 'FROZEN' ? (
            <span
              title="Seat paused"
              aria-label="Seat paused"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-medium text-[#B7DCF5]"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#B7DCF5]" aria-hidden="true" />
              <span className={compactHeader ? 'hidden 2xl:inline' : 'inline'}>Seat paused</span>
            </span>
          ) : connState === 'connected' ? (
            <span
              title="Terminal connected"
              aria-label="Terminal connected"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-[#9BE3C8]"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#9BE3C8]" aria-hidden="true" />
              <span className={compactHeader ? 'hidden 2xl:inline' : 'hidden sm:inline'}>
                Connected
              </span>
            </span>
          ) : connState === 'connecting' ? (
            <span
              title="Connecting"
              aria-label="Connecting"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-[#FFE08A]"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#FFE08A]" aria-hidden="true" />
              <span className={compactHeader ? 'hidden 2xl:inline' : 'inline'}>Connecting...</span>
            </span>
          ) : (
            <span
              title={seatStatus === 'RUNNING' ? 'Reconnecting' : 'Standby'}
              aria-label={seatStatus === 'RUNNING' ? 'Reconnecting' : 'Standby'}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-white/[0.08] px-2 py-0.5 text-xs font-medium text-slate-300"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" aria-hidden="true" />
              <span className={compactHeader ? 'hidden 2xl:inline' : 'inline'}>
                {seatStatus === 'RUNNING' ? 'Reconnecting' : 'Standby'}
              </span>
            </span>
          )}

          <button
            type="button"
            onClick={onRequestResetWorkspace}
            disabled={seatStatus !== 'RUNNING' || isGrading}
            title="Restore starter files with backup (seat-reset)"
            aria-label="Restore starter files with backup"
            className="inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white/[0.07] px-2 py-0.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className={compactHeader ? 'hidden 2xl:inline' : 'hidden md:inline'}>Reset</span>
          </button>

          <button
            type="button"
            onClick={() => void connectSocket()}
            disabled={seatStatus !== 'RUNNING' || isGrading}
            title="Reconnect shell stream"
            aria-label="Reconnect shell stream"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {busyRun && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2B2724] bg-[#211D1B] px-3 py-1.5 text-xs text-slate-200"
        >
          <span>
            {busyRun.kind === 'shell'
              ? <>The terminal is still running another program, so <code className="font-mono text-[#F6C6A6]">{busyRun.command}</code> did not start. Stop it first.</>
              : `The terminal is still running another program, so the ${busyRun.kind} check did not start. Stop it first.`}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBusyRun(null)}
              className="rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200 transition-colors hover:bg-white/20 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6C6A6]"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => void handleStopBusyAndRun()}
              disabled={stoppingBusy}
              className="inline-flex items-center gap-1 rounded-full bg-[#F6C6A6] px-2.5 py-0.5 font-semibold text-[#1A1614] transition-colors hover:bg-[#f2b890] active:scale-95 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F6C6A6]"
            >
              {stoppingBusy ? 'Stopping...' : busyRun.kind === 'shell' ? 'Stop it and run' : 'Stop it and run the check'}
            </button>
          </div>
        </div>
      )}

      {interceptBanner && (
        <div
          role="region"
          aria-label="Built-in code editor suggestion"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2B2724] bg-[#211D1B] px-3 py-1.5 text-xs text-slate-200"
        >
          <span>
            Open <code className="font-mono text-[#F6C6A6]">~/{interceptBanner}</code> in the built-in Code Editor instead of terminal nano/vim?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleInterceptAnswer(false)}
              className="rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200 transition-colors hover:bg-white/20"
            >
              Stay in terminal
            </button>
            <button
              type="button"
              onClick={() => handleInterceptAnswer(true)}
              className="rounded-full bg-[#F6C6A6] px-2.5 py-0.5 font-semibold text-[#1A1614] transition-colors hover:bg-[#f2b890]"
            >
              Open editor
            </button>
          </div>
        </div>
      )}

      <div
        className={`min-h-0 flex-1 flex-col ${activeTab === 'terminal' ? 'flex' : 'hidden'}`}
        style={{ contain: 'layout style paint' }}
      >
        {seatStatus === 'FROZEN' && (
          <div className="border-b border-[#2B2724] bg-[#191716] px-3 py-2 text-xs text-slate-300">
            Shell paused while seat is frozen. Click Resume Kavach-3 to wake the terminal.
          </div>
        )}
        {showStandbyCard && (
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[#2B2724] bg-[#191716] text-[#9BE3C8]">
              <TerminalIcon className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="max-w-md space-y-1.5">
              <h3 className="font-display text-sm font-bold text-slate-100">
                ROS 2 Jazzy Shell &amp; Code Editor
              </h3>
              <p className="text-xs leading-5 text-slate-300">
                {seatStatus === 'QUEUED' || seatStatus === 'PROVISIONING'
                  ? 'Waiting for your Kavach-3 seat to finish booting before attaching the live shell. You can preview the built-in Code editor tab right now.'
                  : 'Once your seat launches, run commands like ros2 topic list and seat-check --practice here, or switch to Code editor for syntax-highlighted editing with Ctrl+S save.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <code className="rounded-full border border-[#2B2724] bg-[#191716] px-2.5 py-1 font-mono text-xs text-[#9BE3C8]">
                ros2 topic list
              </code>
              <code className="rounded-full border border-[#2B2724] bg-[#191716] px-2.5 py-1 font-mono text-xs text-[#F6C6A6]">
                seat-check --practice
              </code>
              <button
                type="button"
                onClick={() => onTabChange('editor')}
                className="inline-flex items-center gap-1 rounded-full border border-[#38332F] bg-[#191716] px-2.5 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-[#F6C6A6]/60 hover:text-white"
              >
                <FileCode2 className="h-3 w-3 text-[#F6C6A6]" aria-hidden="true" />
                <span>Open Code editor</span>
              </button>
            </div>
          </div>
        )}
        <div
          ref={hostRef}
          onClick={() => termRef.current?.focus()}
          className={`min-h-0 flex-1 cursor-text overflow-hidden bg-[#11100F] p-2 ${
            showStandbyCard ? 'hidden' : ''
          }`}
        />
      </div>

      {activeTab === 'editor' && (
        <RoboticsCodeEditor
          labCode={labCode}
          userId={userId}
          selectedFile={selectedFile}
          onSelectFile={setSelectedFile}
          terminalConnected={connState === 'connected'}
          isGrading={isGrading}
          isFrozen={seatStatus === 'FROZEN'}
          canExpandEditor={canExpandEditor}
          onExpandEditor={onExpandEditor}
          isEditorExpanded={isEditorExpanded}
          onRestoreEditor={onRestoreEditor}
          onLoadFileFromSeat={handleLoadFileFromSeat}
          onSaveFileToSeat={handleSaveFileToSeat}
        />
      )}
    </div>
  );
});
