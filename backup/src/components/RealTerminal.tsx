import { apiWebSocketUrl } from '../lib/api';
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { RefreshCw, Terminal as TerminalIcon, Maximize2, Minimize2, CheckCircle2, AlertCircle, FileCode2, Loader2, SquareTerminal, Play, RotateCcw, Send } from 'lucide-react';
import {
  isSafeFilename, opensFile, loadCommand, parseLoadOutput, parseSaveOutput, readDraft, saveCommands, writeDraft,
} from './terminalEditor';

const CodeEditorModal = lazy(() => import('./CodeEditorModal'));

type Capture = { mode: 'load' | 'save'; buffer: string; done: (output: string | null) => void; timer: number };

interface RealTerminalProps {
  labId?: string;
  levelNum?: number;
  token?: string;
  height?: string;
  className?: string;
  /** Called every time the user submits a command (presses Enter) */
  onCommand?: (cmd: string) => void | Promise<void>;
  /** Optional WebSocket path override. Auth token is appended automatically. */
  wsPath?: string;
  /** Optional terminal title override. */
  terminalTitle?: string;
  editor?: { file: string };
  /** When false, do not open the terminal WebSocket (e.g. while session is not RUNNING). */
  enabled?: boolean;
  /** The workspace has a `practice` command: show Run practice and Reset sample. */
  practice?: boolean;
  /** Whose editor drafts these are (the signed-in user), so drafts are not shared. */
  draftOwner?: string;
}

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 15000];

export const RealTerminal: React.FC<RealTerminalProps> = ({
  labId = 'puzzle-lab',
  levelNum = 0,
  token,
  height = '450px',
  className = '',
  onCommand,
  wsPath,
  terminalTitle,
  editor,
  enabled = true,
  practice = false,
  draftOwner = 'anonymous',
}) => {
  const terminalRef = useRef<HTMLDivElement>(null);
  const termInstanceRef = useRef<Terminal | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const enabledRef = useRef<boolean>(enabled);
  const tokenRef = useRef<string | undefined>(token);
  useEffect(() => { enabledRef.current = enabled; }, [enabled]);
  useEffect(() => { tokenRef.current = token; }, [token]);
  // Tracks the cancellation token of the current socket so stale async events are silenced
  const cancelTokenRef = useRef<{ cancelled: boolean }>({ cancelled: false });
  // Accumulates the current typed command line for objective detection
  const commandBufferRef = useRef<string>('');
  // Keep a stable ref to the onCommand callback so the onData closure is never stale
  const onCommandRef = useRef(onCommand);
  // Serialize objective callbacks. A pasted multi-line block can produce several
  // completed commands in a single xterm event; without a queue the parent may
  // still be processing the previous command and silently drop the next one.
  const commandDispatchRef = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => { onCommandRef.current = onCommand; }, [onCommand]);

  const dispatchTrackedCommand = useCallback((command: string) => {
    const cmd = command.trim();
    if (!cmd) return;
    commandDispatchRef.current = commandDispatchRef.current
      .then(async () => { await onCommandRef.current?.(cmd); })
      .catch((error) => { console.warn('[RealTerminal] command tracking failed:', error); });
  }, []);

  const editorFileRef = useRef(editor?.file ?? null);
  useEffect(() => { editorFileRef.current = editor?.file ?? null; }, [editor]);
  const captureRef = useRef<Capture | null>(null);
  const decoderRef = useRef(new TextDecoder());
  const [editorOffer, setEditorOffer] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  // A one-time pointer to Run practice, so students notice it the first time.
  const tipKey = `cr-practice-tip-seen:${draftOwner}`;
  const [tipSeen, setTipSeen] = useState(() => {
    try { return window.localStorage.getItem(tipKey) === '1'; } catch { return false; }
  });
  const dismissTip = () => {
    setTipSeen(true);
    try { window.localStorage.setItem(tipKey, '1'); } catch { /* private window: shown again next time */ }
  };
  const [editorBusy, setEditorBusy] = useState(false);
  const [editorSession, setEditorSession] = useState<{ file: string; text: string; note?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'disconnected' | 'error'>('connecting');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const fitTerminal = useCallback(() => {
    if (!fitAddonRef.current || !termInstanceRef.current) return;

    fitAddonRef.current.fit();
  }, []);

  const closeSocketCleanly = useCallback((isUnload = false) => {
    cancelTokenRef.current.cancelled = true;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (connectTimerRef.current !== null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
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
        // Ignore already-closing socket errors.
      }
    } else if (sock.readyState === WebSocket.CONNECTING) {
      if (isUnload) {
        try {
          sock.close(1000, 'page unload');
        } catch {
          // Ignore closing errors during page unload.
        }
      } else {
        // Close once open so Firefox does not log "can't establish a connection" on aborted handshakes.
        sock.onopen = () => {
          try {
            sock.close(1000, 'closing');
          } catch {
            // Ignore detached socket close errors.
          }
        };
      }
    }
  }, []);

  const connectWebSocket = () => {
    if (!enabledRef.current) {
      closeSocketCleanly(false);
      setConnectionState('disconnected');
      return;
    }
    closeSocketCleanly(false);

    // New cancellation token for this socket — captured by the closures below.
    // Renamed to avoid shadowing the `token` prop (the actual auth token string),
    // which was previously never sent to the WebSocket due to the shadowing.
    const cancelToken = { cancelled: false };
    cancelTokenRef.current = cancelToken;

    setConnectionState('connecting');

    const basePath = wsPath || `/api/v1/terminal/ws/${labId}`;
    const [pathOnly, existingQuery = ''] = basePath.split('?', 2);
    const params = new URLSearchParams(existingQuery);
    if (!wsPath) params.set('level', String(levelNum));
    const currentToken = tokenRef.current;
    if (currentToken) params.set('token', currentToken);
    const query = params.toString();
    const wsUrl = apiWebSocketUrl(`${pathOnly}${query ? `?${query}` : ''}`);

    const socket = new WebSocket(wsUrl);
    socket.binaryType = 'arraybuffer';
    socketRef.current = socket;

    socket.onopen = () => {
      if (cancelToken.cancelled) return;
      console.log('[RealTerminal] WebSocket Connected');
      reconnectAttemptsRef.current = 0;
      setConnectionState('connected');

      if (termInstanceRef.current && fitAddonRef.current) {
        fitAddonRef.current.fit();
        termInstanceRef.current.focus();
        const rows = termInstanceRef.current.rows;
        const cols = termInstanceRef.current.cols;
        socket.send(JSON.stringify({ type: 'resize', rows, cols }));
      }
    };

    socket.onmessage = (event) => {
      if (cancelToken.cancelled) return;
      const capture = captureRef.current;
      if (capture) {
        capture.buffer += typeof event.data === 'string'
          ? event.data
          : decoderRef.current.decode(new Uint8Array(event.data as ArrayBuffer), { stream: true });
        const finished = capture.mode === 'load' ? parseLoadOutput(capture.buffer) !== null : parseSaveOutput(capture.buffer) !== null;
        if (finished) {
          window.clearTimeout(capture.timer);
          captureRef.current = null;
          capture.done(capture.buffer);
        }
        return;
      }
      if (termInstanceRef.current) {
        if (typeof event.data === 'string') {
          termInstanceRef.current.write(event.data);
        } else if (event.data instanceof ArrayBuffer) {
          const buffer = new Uint8Array(event.data);
          termInstanceRef.current.write(buffer);
        }
      }
    };

    socket.onerror = () => {
      if (cancelToken.cancelled) return;
      setConnectionState('error');
    };

    socket.onclose = (event) => {
      if (cancelToken.cancelled) return;
      setConnectionState('disconnected');
      const attempt = reconnectAttemptsRef.current;
      if (!enabledRef.current || event.code === 1008 || attempt >= RECONNECT_DELAYS_MS.length) return;
      reconnectAttemptsRef.current = attempt + 1;
      termInstanceRef.current?.write('\r\n\x1b[2m[connection lost, reconnecting...]\x1b[0m\r\n');
      reconnectTimerRef.current = window.setTimeout(() => {
        reconnectTimerRef.current = null;
        if (!cancelToken.cancelled && enabledRef.current) connectWebSocket();
      }, RECONNECT_DELAYS_MS[attempt]);
    };
  };

  const reconnectNow = () => {
    reconnectAttemptsRef.current = 0;
    connectWebSocket();
  };

  useEffect(() => {
    if (!terminalRef.current) return;

    // Initialize xterm.js
    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'block',
      fontFamily: '"JetBrains Mono", Menlo, Monaco, Consolas, "Courier New", monospace',
      fontSize: 13,
      lineHeight: 1.2,
      theme: {
        background: '#0C0E14',
        foreground: '#F2F4F7',
        cursor: '#38BDF8',
        selectionBackground: 'rgba(56, 189, 248, 0.3)',
        black: '#262832',
        red: '#EF4444',
        green: '#10B981',
        yellow: '#F59E0B',
        blue: '#F2A47A',
        magenta: '#EC4899',
        cyan: '#06B6D4',
        white: '#F9FAFB',
        brightBlack: '#4B5563',
        brightRed: '#F87171',
        brightGreen: '#34D399',
        brightYellow: '#FBBF24',
        brightBlue: '#83E8C3',
        brightMagenta: '#F472B6',
        brightCyan: '#22D3EE',
        brightWhite: '#FFFFFF',
      },
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(terminalRef.current);
    fitAddon.fit();

    termInstanceRef.current = term;
    fitAddonRef.current = fitAddon;
    const resizeDisposable = term.onResize(({ rows, cols }) => {
      if (
        socketRef.current &&
        socketRef.current.readyState === WebSocket.OPEN
      ) {
        socketRef.current.send(
          JSON.stringify({
            type: 'resize',
            rows,
            cols,
          }),
        );
      }
    });

    // Auto-focus terminal on mount
    term.focus();

    // Forward xterm input to WebSocket; also track command buffer for objective detection
    term.onData((data) => {
      const editorFile = editorFileRef.current;
      if ((data === '\r' || data === '\n') && editorFile && term.buffer.active.type === 'normal'
          && opensFile(commandBufferRef.current, editorFile)) {
        setEditorOffer(true);
        return;
      }
      if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) {
        socketRef.current.send(data);
      }

      // Track the input stream character-by-character. xterm may deliver a
      // paste (including its trailing Enter) as one multi-character chunk, so
      // comparing the whole event with "\r"/"\n" misses real commands.
      // Strip CSI wrappers such as bracketed-paste and arrow-key sequences from
      // the tracking copy only; the original bytes were already sent to the PTY.
      const trackingData = data.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
      for (const char of trackingData) {
        if (char === '\r' || char === '\n') {
          dispatchTrackedCommand(commandBufferRef.current);
          commandBufferRef.current = '';
        } else if (char === '\x7f' || char === '\b') {
          commandBufferRef.current = commandBufferRef.current.slice(0, -1);
        } else if (char === '\x15' || char === '\x03') {
          // Ctrl-U / Ctrl-C clear the in-progress shell line.
          commandBufferRef.current = '';
        } else if (char === '\x17') {
          // Ctrl-W removes the previous shell word.
          commandBufferRef.current = commandBufferRef.current.replace(/\S+\s*$/, '');
        } else if (char.charCodeAt(0) >= 32) {
          commandBufferRef.current += char;
        }
      }
    });

    // Defer connection by a tick so React StrictMode double-mount does not
    // open and abort a CONNECTING WebSocket (which logs an error in Firefox).
    if (enabled) {
      connectTimerRef.current = window.setTimeout(() => {
        connectTimerRef.current = null;
        if (enabledRef.current) {
          connectWebSocket();
        }
      }, 0);
    } else {
      setConnectionState('disconnected');
    }

    const handleResize = () => {
      fitTerminal();
    };
    const handleUnload = () => {
      closeSocketCleanly(true);
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    const resizeObserver = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        fitTerminal();
      });
    });

    resizeObserver.observe(terminalRef.current);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      resizeObserver.disconnect();
      resizeDisposable.dispose();
      closeSocketCleanly(false);
      term.dispose();
    };
  }, [labId, levelNum, wsPath, enabled, closeSocketCleanly]);

  // Reconnect cleanly without destroying xterm scrollback if token arrives after initial mount while disconnected.
  useEffect(() => {
    if (!token || !enabled || !termInstanceRef.current) return;
    const sock = socketRef.current;
    if (!sock || sock.readyState === WebSocket.CLOSED) {
      connectWebSocket();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(token), enabled]);

  const sendRaw = (data: string) => {
    if (socketRef.current && socketRef.current.readyState === WebSocket.OPEN) socketRef.current.send(data);
  };

  const runCaptured = (mode: 'load' | 'save', lines: string[], timeoutMs: number): Promise<string | null> =>
    new Promise((resolve) => {
      if (captureRef.current || !socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
        resolve(null);
        return;
      }
      const finish = (output: string | null) => {
        termInstanceRef.current?.write(`\r\n\x1b[2m[editor] ${mode === 'load' ? 'opened the file' : 'saved the file'}\x1b[0m\r\n`);
        sendRaw('\r');
        resolve(output);
      };
      const timer = window.setTimeout(() => {
        captureRef.current = null;
        finish(null);
      }, timeoutMs);
      captureRef.current = { mode, buffer: '', done: finish, timer };
      lines.forEach(sendRaw);
    });

  const openEditor = async (file: string) => {
    if (!isSafeFilename(file) || editorBusy) return;
    setEditorBusy(true);
    setSaveMessage(null);
    const output = await runCaptured('load', [loadCommand(file)], 5000);
    const fromWorkspace = output === null ? null : parseLoadOutput(output);
    const draft = readDraft(draftOwner, labId, file);
    let text = fromWorkspace ?? '';
    let note: string | undefined;
    if (fromWorkspace === null) {
      text = draft ?? '';
      note = "Couldn't read the file through the terminal, so this is your last draft. If a command is still running there, stop it and reopen the editor.";
    } else if (!fromWorkspace && draft) {
      text = draft;
      note = 'This file is not in your workspace yet, so your unsaved draft is back. Save to put it there.';
    }
    setEditorSession({ file, text, note });
    setEditorBusy(false);
  };

  const saveEditor = async (text: string): Promise<boolean> => {
    if (!editorSession || saving) return false;
    writeDraft(draftOwner, labId, editorSession.file, text);
    setSaving(true);
    const output = await runCaptured('save', saveCommands(editorSession.file, text, Math.random().toString(36).slice(2, 10)), 15000);
    const result = output === null ? null : parseSaveOutput(output);
    setSaving(false);
    setSaveMessage(result === 'saved'
      ? practice
        ? `Saved ~/${editorSession.file} at ${new Date().toLocaleTimeString()}. Try it on the sample data with Run practice.`
        : `Saved ~/${editorSession.file} at ${new Date().toLocaleTimeString()}. Submit it from any folder with: submit ~/${editorSession.file}`
      : result === 'failed'
        ? 'Could not save: check that the folder exists and the name is right.'
        : 'No reply from the terminal. Is a program still running there? Your draft is kept.');
    return result === 'saved';
  };

  // Types a command into the terminal, as if the student had. An open editor is saved
  // first, so Run practice and Submit always use what is on screen.
  const runInTerminal = async (command: string) => {
    if (editorSession) {
      const text = readDraft(draftOwner, labId, editorSession.file) ?? editorSession.text;
      if (!(await saveEditor(text))) return;
      closeEditor();
    }
    sendRaw('\x15'); // clear anything half-typed on the command line
    sendRaw(`${command}\r`);
    commandBufferRef.current = '';
    dispatchTrackedCommand(command);
    termInstanceRef.current?.focus();
  };

  const answerSubmit = (choice: 'submit' | 'practice' | 'cancel') => {
    setConfirmSubmit(false);
    if (choice === 'cancel' || !editor) {
      termInstanceRef.current?.focus();
      return;
    }
    void runInTerminal(choice === 'submit' ? `submit ~/${editor.file}` : 'practice');
  };

  const closeEditor = () => {
    setEditorSession(null);
    termInstanceRef.current?.focus();
  };

  const answerOffer = (open: boolean) => {
    setEditorOffer(false);
    if (open && editor) {
      sendRaw('\x15');
      commandBufferRef.current = '';
      void openEditor(editor.file);
      return;
    }
    sendRaw('\r');
    const cmd = commandBufferRef.current.trim();
    commandBufferRef.current = '';
    dispatchTrackedCommand(cmd);
    termInstanceRef.current?.focus();
  };

  useEffect(() => {
    const capture = captureRef;
    return () => {
      if (capture.current) window.clearTimeout(capture.current.timer);
      capture.current = null;
    };
  }, []);

  const resolvedTitle = terminalTitle || (labId === 'lab1-recon'
    ? 'SecureGuard Red Team — Kali Linux Shell'
    : `Puzzle Infrastructure Shell — Level ${levelNum} (student${levelNum})`);
  const fillContainer = isFullscreen || height === '100%';

  return (
    <div
      className={`relative flex w-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-xl ${isFullscreen ? 'fixed inset-4 z-50' : height === '100%' ? 'h-full' : ''
        } ${className}`}
    >
      {/* Terminal Header */}
      <div className="@container h-10 bg-slate-900 px-2 @sm:px-4 flex items-center justify-between gap-2 border-b border-slate-800 select-none">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="hidden @sm:flex gap-1.5">
            <div className="w-3 h-3 rounded-full bg-red-500/80"></div>
            <div className="w-3 h-3 rounded-full bg-yellow-500/80"></div>
            <div className="w-3 h-3 rounded-full bg-green-500/80"></div>
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-xs font-mono font-bold text-slate-400 pl-2">
            <TerminalIcon className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            <span className="truncate" title={resolvedTitle}>
              <span className={editor ? 'hidden @4xl:inline' : undefined}>{resolvedTitle}</span>
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 @sm:gap-2">
          {/* Connection Badge */}
          <div className="flex shrink-0 items-center gap-1.5 text-xs font-mono font-semibold whitespace-nowrap">
            {connectionState === 'connected' && (
              <span className="hidden @xs:flex items-center gap-1 text-emerald-400 bg-emerald-950/40 px-2 py-0.5 rounded-md border border-emerald-800/40">
                <CheckCircle2 className="w-3 h-3" aria-label="Connected" /><span className="hidden @5xl:inline">Connected</span>
              </span>
            )}
            {connectionState === 'connecting' && (
              <span className="flex items-center gap-1 text-amber-400 bg-amber-950/40 px-2 py-0.5 rounded-md border border-amber-800/40">
                <RefreshCw className="w-3 h-3 animate-spin" aria-label="Connecting" /><span className="hidden @5xl:inline">Connecting...</span>
              </span>
            )}
            {(connectionState === 'disconnected' || connectionState === 'error') && (
              <span className="flex items-center gap-1 text-rose-400 bg-rose-950/40 px-2 py-0.5 rounded-md border border-rose-800/40">
                <AlertCircle className="w-3 h-3 shrink-0" /> Disconnected
              </span>
            )}
          </div>

          {/* One button in one place switches between the terminal and the editor. */}
          {editor && (
            <button
              type="button"
              onClick={() => { if (editorSession) closeEditor(); else void openEditor(editor.file); }}
              disabled={!editorSession && (editorBusy || connectionState !== 'connected')}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 px-2 py-1 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-40"
              title={editorSession
                ? 'Back to the terminal (your draft is kept)'
                : `Open ~/${editor.file}, the file this challenge grades, in the code editor`}
              aria-label={editorSession ? 'Back to the terminal' : `Edit ~/${editor.file}`}
            >
              {editorSession ? (
                <><SquareTerminal className="h-3.5 w-3.5" />Back to terminal</>
              ) : (
                <>
                  {editorBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileCode2 className="h-3.5 w-3.5" />}
                  <span className="hidden @xl:inline">Edit</span> <span className="hidden font-mono @5xl:inline">{editor.file}</span>
                </>
              )}
            </button>
          )}

          {editor && practice && (
            <>
              <button
                type="button"
                onClick={() => { dismissTip(); void runInTerminal('practice'); }}
                disabled={saving || connectionState !== 'connected'}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-700/60 px-2 py-1 text-xs font-bold text-emerald-300 transition-colors hover:bg-emerald-950/50 hover:text-emerald-200 disabled:opacity-40"
                title={`Run ~/${editor.file} on this challenge's practice data, the way grading does. Not graded.`}
              >
                <Play className="h-3.5 w-3.5" /><span className="@sm:hidden">Practice</span><span className="hidden @sm:inline">Run practice</span>
              </button>
              <button
                type="button"
                onClick={() => { void runInTerminal('practice reset'); }}
                disabled={connectionState !== 'connected'}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 px-2 py-1 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-40"
                title="Put the sample data back as it was. Your script is not touched."
                aria-label="Reset sample data"
              >
                <RotateCcw className="h-3.5 w-3.5" /><span className="hidden @4xl:inline">Reset sample</span>
              </button>
            </>
          )}
          {editor && (
            <button
              type="button"
              onClick={() => setConfirmSubmit(true)}
              disabled={saving || connectionState !== 'connected'}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-700 px-2 py-1 text-xs font-bold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white disabled:opacity-40"
              title={`Submit ~/${editor.file} for grading`}
              aria-label={`Submit ~/${editor.file} for grading`}
            >
              <Send className="h-3.5 w-3.5" /><span className="hidden @2xl:inline @5xl:hidden">Submit</span><span className="hidden @5xl:inline">Submit for grading</span>
            </button>
          )}

          {/* Reconnect Button */}
          <button
            type="button"
            onClick={reconnectNow}
            className="shrink-0 p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
            title="Reconnect Terminal Session"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          {/* Toggle Fullscreen */}
          <button
            type="button"
            onClick={() => {
              setIsFullscreen((current) => !current);
            }}
            className="shrink-0 p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors"
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Terminal'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {editorOffer && editor && (
        <div
          className="fade-in absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4"
          onKeyDown={(event) => { if (event.key === 'Escape') answerOffer(false); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="editor-offer-title"
               className="w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900 p-5 text-sm text-slate-300 shadow-2xl">
            <h3 id="editor-offer-title" className="font-semibold text-white">
              Open <code className="font-mono">{editor.file}</code> in the code editor?
            </h3>
            <p className="mt-2 leading-6">
              It saves to <code className="font-mono text-slate-100">~/{editor.file}</code>, the file this challenge
              grades{editor.file.endsWith('.py') ? ', and keeps Python indentation tidy' : ''}.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => answerOffer(false)}
                      className="rounded-full px-3.5 py-1.5 font-medium text-slate-300 hover:bg-white/5 hover:text-white">
                Stay in the terminal
              </button>
              <button type="button" autoFocus onClick={() => answerOffer(true)}
                      className="rounded-full bg-white px-3.5 py-1.5 font-semibold text-slate-900 hover:bg-slate-200">
                Open in editor
              </button>
            </div>
          </div>
        </div>
      )}

      {practice && editor && !tipSeen && connectionState === 'connected' && !editorSession && (
        <div role="note" className="fade-in absolute inset-x-0 top-10 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-700/40 bg-emerald-950/95 px-4 py-2 text-xs text-emerald-100">
          <span className="flex items-center gap-2">
            <Play className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
            <span><span className="font-semibold text-white">Run practice</span> tries ~/{editor.file} on this challenge's practice data, the way grading does. It is never graded, so use it as often as you like.</span>
          </span>
          <button type="button" onClick={dismissTip}
                  className="rounded-full border border-emerald-600/60 px-3 py-0.5 font-semibold text-emerald-100 hover:bg-emerald-900">
            Got it
          </button>
        </div>
      )}

      {confirmSubmit && editor && (
        <div
          className="fade-in absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4"
          onKeyDown={(event) => { if (event.key === 'Escape') answerSubmit('cancel'); }}
        >
          <div role="dialog" aria-modal="true" aria-labelledby="submit-confirm-title"
               className="w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900 p-5 text-sm text-slate-300 shadow-2xl">
            <h3 id="submit-confirm-title" className="font-semibold text-white">
              Submit <code className="font-mono">{editor.file}</code> for grading?
            </h3>
            <p className="mt-2 leading-6">
              This is a graded attempt on a fresh machine with new values.
              {practice ? ' If you have not tried it yet, Run practice first.' : ''}
              {editorSession ? ' Your open draft is saved first.' : ''}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => answerSubmit('cancel')}
                      className="rounded-full px-3.5 py-1.5 font-medium text-slate-300 hover:bg-white/5 hover:text-white">
                Cancel
              </button>
              {practice && (
                <button type="button" onClick={() => answerSubmit('practice')}
                        className="rounded-full border border-emerald-700/60 px-3.5 py-1.5 font-medium text-emerald-300 hover:bg-emerald-950/50">
                  Run practice first
                </button>
              )}
              <button type="button" autoFocus onClick={() => answerSubmit('submit')}
                      className="rounded-full bg-white px-3.5 py-1.5 font-semibold text-slate-900 hover:bg-slate-200">
                Submit
              </button>
            </div>
          </div>
        </div>
      )}

      {editorSession && (
        <Suspense fallback={null}>
          <CodeEditorModal
            filename={editorSession.file}
            initialText={editorSession.text}
            note={editorSession.note}
            saving={saving}
            saveMessage={saveMessage}
            onSave={(text) => { void saveEditor(text); }}
            onChange={(text) => writeDraft(draftOwner, labId, editorSession.file, text)}
            onClose={closeEditor}
            practice={practice}
          />
        </Suspense>
      )}

      {/* Terminal Viewport */}
      <div
        ref={terminalRef}
        onClick={() => termInstanceRef.current?.focus()}
        style={fillContainer ? undefined : { height }}
        className={`w-full p-2 bg-slate-950 overflow-hidden cursor-text ${fillContainer ? 'min-h-0 flex-1' : ''}`}
      />
    </div>
  );
};
