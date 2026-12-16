import { Suspense, forwardRef, lazy, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { FileCode2, Loader2, Play, RefreshCw, RotateCcw, Save, SquareTerminal } from 'lucide-react';
import { MascotLoader } from '../mascot/MascotLoader';
import type { SeatClient, SeatState, TerminalLink } from './client';
import type { WorkshopModule } from './content';
import { Button, Tab } from './parts';

const HandInEditor = lazy(() => import('./HandInEditor'));

const THEME = {
  background: '#0C0E14', foreground: '#F2F4F7', cursor: '#F4A77C', cursorAccent: '#0C0E14',
  selectionBackground: 'rgba(246, 198, 166, 0.28)',
  black: '#262832', red: '#F87171', green: '#83E8C3', yellow: '#FFD98A', blue: '#F2A47A', magenta: '#F7B4C8', cyan: '#8FCBEA', white: '#F2F4F7',
  brightBlack: '#7C808C', brightRed: '#FCA5A5', brightGreen: '#9BE3C8', brightYellow: '#FFE7B0', brightBlue: '#F7B98F', brightMagenta: '#F9C9D8', brightCyan: '#B7DCF5', brightWhite: '#FFFFFF',
};

export interface TerminalHandle { type: (text: string) => void; focus: () => void; save: () => Promise<boolean> }

interface TerminalPaneProps {
  client: SeatClient;
  state: SeatState;
  detail?: string;
  module: WorkshopModule;
  checking: boolean;
  onStart: () => void;
  onCheck: () => void;
}

export const TerminalPane = forwardRef<TerminalHandle, TerminalPaneProps>(function TerminalPane(
  { client, state, detail, module, checking, onStart, onCheck }, ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<Terminal | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const link = useRef<TerminalLink | null>(null);
  const [connected, setConnected] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<'terminal' | 'file'>('terminal');
  const [file, setFile] = useState<{ path: string; text: string; saved: string; key: number } | null>(null);
  const [fileNote, setFileNote] = useState('');
  const [saving, setSaving] = useState(false);
  const running = state === 'running';
  const handIn = module.handIn;

  useEffect(() => {
    if (!running || !host.current) return;
    const t = new Terminal({ cursorBlink: true, fontFamily: '"JetBrains Mono Variable", "JetBrains Mono", Menlo, monospace', fontSize: 13, lineHeight: 1.25, theme: THEME, scrollback: 4000 });
    const f = new FitAddon();
    t.loadAddon(f);
    t.open(host.current);
    f.fit();
    term.current = t;
    fit.current = f;
    const l = client.openTerminal({ cols: t.cols, rows: t.rows }, {
      onOpen: () => setConnected(true),
      onData: (chunk) => t.write(chunk),
      onClose: () => setConnected(false),
    });
    link.current = l;
    const typed = t.onData((data) => l.send(data));
    const resized = t.onResize(({ cols, rows }) => l.resize(cols, rows));
    let timer = 0;
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (host.current && host.current.clientWidth > 40) f.fit(); }, 60);
    });
    observer.observe(host.current);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      typed.dispose();
      resized.dispose();
      l.close();
      link.current = null;
      t.dispose();
      term.current = null;
      setConnected(false);
    };
  }, [client, running, attempt]);

  // Another module was opened: hand-in modules start on their file, the rest in the terminal.
  useEffect(() => {
    setTab('terminal');
    setFile(null);
    setFileNote('');
  }, [module.id]);

  const loadFile = useCallback(async () => {
    if (!handIn) return;
    setFileNote('Opening the file');
    try {
      const text = await client.readFile(handIn.path);
      setFile({ path: handIn.path, text, saved: text, key: Date.now() });
      setFileNote('');
    } catch (error) {
      setFileNote(error instanceof Error ? error.message : 'The file could not be opened.');
    }
  }, [client, handIn]);

  const openFile = () => {
    setTab('file');
    if (!file) void loadFile();
  };

  const save = useCallback(async () => {
    if (!file || file.text === file.saved) return true;
    setSaving(true);
    try {
      await client.writeFile(file.path, file.text);
      setFile((now) => (now ? { ...now, saved: file.text } : now));
      setFileNote('');
      return true;
    } catch (error) {
      setFileNote(error instanceof Error ? error.message : 'The file could not be saved.');
      return false;
    } finally {
      setSaving(false);
    }
  }, [client, file]);

  useImperativeHandle(ref, () => ({
    type: (text) => {
      setTab('terminal');
      link.current?.send(text);
      requestAnimationFrame(() => term.current?.focus());
    },
    focus: () => term.current?.focus(),
    save,
  }), [save]);

  const unsaved = Boolean(file && file.text !== file.saved);

  return (
    <section data-tour="terminal" className="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800" aria-label="Terminal">
      <div className="flex h-12 shrink-0 items-center gap-1 px-3">
        <div role="tablist" aria-label="Terminal and file" className="flex items-center gap-1">
          <Tab selected={tab === 'terminal'} onClick={() => setTab('terminal')} icon={<SquareTerminal size={15} />}>Terminal</Tab>
          {handIn && (
            <Tab selected={tab === 'file'} onClick={openFile} disabled={!running} icon={<FileCode2 size={15} />}>
              {handIn.path.split('/').pop()}
              {unsaved && <span className="ml-1 h-1.5 w-1.5 rounded-full bg-amber-500" title="Not saved" />}
            </Tab>
          )}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {tab === 'file' && file && (
            <Button small onClick={() => void save()} disabled={!unsaved || saving} icon={saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}>{unsaved ? 'Save' : 'Saved'}</Button>
          )}
          {running && (
            <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${connected ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-200'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {connected ? 'Connected' : 'Disconnected'}
            </span>
          )}
          {running && !connected && <Button small onClick={() => setAttempt((n) => n + 1)} icon={<RefreshCw size={14} />}>Reconnect</Button>}
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-[#0C0E14]">
        <div ref={host} className={`kw-term absolute inset-0 ${running && tab === 'terminal' ? '' : 'invisible'}`} />
        {running && tab === 'file' && (
          <div className="absolute inset-0">
            {file ? (
              <Suspense fallback={<p className="p-5 text-sm text-slate-300">Opening the editor</p>}>
                <HandInEditor docKey={`${file.path}:${file.key}`} text={file.text} language={handIn?.language ?? 'text'} label={`Edit ${file.path}`} onChange={(text) => setFile((now) => (now ? { ...now, text } : now))} onSave={() => void save()} />
              </Suspense>
            ) : <p className="p-5 text-sm text-[#C9CDD6]" role="status">{fileNote}</p>}
          </div>
        )}
        {!running && (
          <div className="kw-stage absolute inset-0 flex flex-col items-center justify-center overflow-auto px-6 text-center">
            {state === 'starting' || state === 'stopping' || state === 'checking' ? (
              <div className="[&>div]:min-h-0"><MascotLoader delay={0} label={state === 'checking' ? 'Looking for your lab' : state === 'stopping' ? 'Closing your lab' : (detail ?? 'Starting your cluster')} /></div>
            ) : (
              <>
                <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{state === 'failed' ? 'The lab did not start' : 'Your cluster is ready to start'}</h2>
                <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {state === 'failed' ? (detail ?? 'Something went wrong while starting it.') : 'You get your own cluster, registry and cloud account. Nothing you do here reaches anyone else.'}
                </p>
                <div className="mt-5"><Button primary onClick={onStart} icon={state === 'failed' ? <RotateCcw size={15} /> : <Play size={15} fill="currentColor" />}>{state === 'failed' ? 'Try again' : 'Start lab'}</Button></div>
              </>
            )}
          </div>
        )}
      </div>

      <div data-tour="check" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <p className="min-w-0 flex-1 text-[13px] leading-snug text-slate-500 dark:text-slate-400" role="status">
          {tab === 'file' && fileNote ? <span className="text-rose-600 dark:text-rose-300">{fileNote}</span>
            : checking ? (handIn ? 'Testing your file in the sandbox' : 'Reading your cluster')
              : handIn ? <>Checks <code className="text-[0.92em] text-slate-700 dark:text-slate-200">~/{handIn.path}</code></>
                : 'Checks the cluster itself, so there is nothing to paste in'}
        </p>
        <Button primary onClick={onCheck} disabled={!running || checking} icon={checking ? <Loader2 size={15} className="animate-spin" /> : undefined}>{checking ? 'Checking' : 'Check my work'}</Button>
      </div>
    </section>
  );
});
