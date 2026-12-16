import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Check, ChevronDown, CirclePlay, Columns2, Map as MapIcon, Moon, Power, Route, Search, SquareTerminal, Sun } from 'lucide-react';
import { Mascot } from '../mascot/Mascot';
import { SegmentedBar } from '../ui/SegmentedBar';
import { ClusterMap } from './ClusterMap';
import type { CheckResult, SeatClient, SeatStatus } from './client';
import { AREAS, GLOSSARY, MODULES, TOTAL_POINTS, type AreaId } from './content';
import { MissionPane, ProgressList, type MissionTab } from './MissionPane';
import { Opening } from './Opening';
import { Button, Dialog } from './parts';
import { Split } from './Split';
import { TerminalPane, type TerminalHandle } from './TerminalPane';
import { Tour } from './Tour';
import './k8sWorkshop.css';

type Layout = 'split' | 'map' | 'terminal';
type Small = 'mission' | 'map' | 'terminal';

interface WorkspaceProps {
  client: SeatClient;
  dark: boolean;
  onToggleTheme: () => void;
  onLeave?: () => void;
  moduleId?: string;
  onModule?: (id: string) => void;
}

const SEEN = 'k8s-workshop:opening-seen';
const remembered = () => { try { return localStorage.getItem(SEEN) === '1'; } catch { return false; } };

const useNarrow = () => {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1023px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1023px)');
    const change = () => setNarrow(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return narrow;
};

export function Workspace({ client, dark, onToggleTheme, onLeave, moduleId, onModule }: WorkspaceProps) {
  const [status, setStatus] = useState<SeatStatus>({ state: 'checking', passed: [] });
  const [currentId, setCurrentId] = useState(() => (MODULES.some((m) => m.id === moduleId) ? moduleId! : MODULES[0].id));
  const [focus, setFocus] = useState<AreaId | null>(null);
  const [tab, setTab] = useState<MissionTab>('mission');
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [fresh, setFresh] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [layout, setLayout] = useState<Layout>('split');
  const [small, setSmall] = useState<Small>('mission');
  const [dialog, setDialog] = useState<'modules' | 'glossary' | 'end' | null>(null);
  const [help, setHelp] = useState(false);
  const [opening, setOpening] = useState(() => !remembered());
  const [tour, setTour] = useState(false);
  /** After a pass the camera visits the building while its block drops in. */
  const [spotlight, setSpotlight] = useState<AreaId | null>(null);
  const terminal = useRef<TerminalHandle>(null);
  const helpBox = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();

  const module = MODULES.find((m) => m.id === currentId)!;
  const passedKey = status.passed.join(',');
  const done = useMemo(() => new Set(passedKey ? passedKey.split(',') : []), [passedKey]);
  const points = MODULES.reduce((sum, m) => sum + (done.has(m.id) ? m.points : 0), 0);

  const refresh = useCallback(async () => {
    try {
      setStatus(await client.status());
    } catch {
      setStatus((now) => ({ ...now, state: 'failed', detail: 'This page lost contact with the lab.' }));
    }
  }, [client]);

  useEffect(() => { void refresh(); }, [refresh]);

  // Starting and stopping take a while, so ask again until they settle.
  const settling = status.state === 'starting' || status.state === 'stopping';
  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), settling ? 1500 : 15000);
    return () => window.clearInterval(timer);
  }, [refresh, settling]);

  useEffect(() => {
    if (!spotlight) return;
    const timer = window.setTimeout(() => setSpotlight(null), 3600);
    return () => window.clearTimeout(timer);
  }, [spotlight]);

  useEffect(() => {
    if (!help) return;
    const away = (event: PointerEvent) => { if (!helpBox.current?.contains(event.target as Node)) setHelp(false); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setHelp(false); };
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', key);
    };
  }, [help]);

  const openModule = useCallback((id: string) => {
    setCurrentId(id);
    setTab('mission');
    setFresh(null);
    setDialog(null);
    setSmall('mission');
    onModule?.(id);
    setFocus((now) => (now ? MODULES.find((m) => m.id === id)!.area : now));
  }, [onModule]);

  const pick = useCallback((area: AreaId) => {
    if (focus === area) { setFocus(null); return; }
    setFocus(area);
    const list = MODULES.filter((m) => m.area === area);
    if (module.area !== area) {
      const next = list.find((m) => !done.has(m.id)) ?? list[0];
      setCurrentId(next.id);
      setTab('mission');
      setFresh(null);
      onModule?.(next.id);
    }
  }, [done, focus, module.area, onModule]);

  const start = async () => {
    setStatus((now) => ({ ...now, state: 'starting', detail: undefined, passed: [] }));
    setResults({});
    try { await client.start(); } catch (error) {
      setStatus({ state: 'failed', passed: [], detail: error instanceof Error ? error.message : undefined });
      return;
    }
    void refresh();
  };

  const end = async () => {
    setDialog(null);
    setStatus((now) => ({ ...now, state: 'stopping' }));
    try { await client.stop(); } finally { void refresh(); }
  };

  const check = async () => {
    if (checking) return;
    const id = module.id;
    setChecking(true);
    try {
      if (module.handIn && !(await terminal.current?.save())) return;
      const result = await client.check(id);
      setResults((now) => ({ ...now, [id]: result }));
      setFresh(id);
      if (result.passed && !done.has(id)) setSpotlight(module.area);
      if (result.passed) setStatus((now) => ({ ...now, passed: now.passed.includes(id) ? now.passed : [...now.passed, id] }));
    } catch (error) {
      setResults((now) => ({ ...now, [id]: { passed: false, feedback: error instanceof Error ? error.message : 'The checker did not answer. Try again in a moment.' } }));
      setFresh(id);
    } finally {
      setChecking(false);
      setTab('mission');
      setSmall('mission');
    }
  };

  const closeOpening = useCallback((withTour: boolean) => {
    try { localStorage.setItem(SEEN, '1'); } catch { /* it will simply play again next time */ }
    setOpening(false);
    setTour(withTour);
  }, []);
  const skipOpening = useCallback(() => closeOpening(false), [closeOpening]);
  const closeTour = useCallback(() => { setTour(false); setSmall('mission'); }, []);
  const tourStep = useCallback((target: string) => {
    setFocus(null);
    setLayout('split');
    if (target === 'map') setSmall('map');
    if (target === 'mission' || target === 'picker' || target === 'help') { setSmall('mission'); setTab('mission'); }
    if (target === 'terminal' || target === 'check') setSmall('terminal');
  }, []);

  const running = status.state === 'running';
  // While the story or the tour is up, the page behind it takes no clicks or keys.
  const covered = opening || tour;

  const map = (
    <section data-tour="map" aria-label="Map of the lab" className="kw-stage relative h-full min-h-0 overflow-hidden rounded-3xl shadow-sm ring-1 ring-slate-200/70 dark:ring-slate-800">
      {!opening && <ClusterMap dark={dark} focus={spotlight ?? focus ?? (narrow ? module.area : null)} chips={narrow} done={done} current={module.id} onPick={pick} lift={narrow ? 0.12 : -0.07} className="h-full w-full" />}
      {focus && !spotlight && !narrow && (
        <div className="fade-in absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-2xl bg-white/92 px-4 py-2.5 shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-900/92 dark:ring-slate-700">
          <p className="min-w-0 flex-1 truncate text-[13px] text-slate-600 dark:text-slate-300"><span className="font-semibold text-slate-900 dark:text-white">{AREAS.find((a) => a.id === focus)!.name}.</span> {AREAS.find((a) => a.id === focus)!.blurb}</p>
          <Button small onClick={() => setFocus(null)}>Whole map</Button>
        </div>
      )}
    </section>
  );

  const mission = (
    <MissionPane
      module={module} done={done} tab={tab} onTab={setTab} canType={running}
      result={results[module.id] ?? null} fresh={fresh === module.id}
      onOpen={openModule}
      onType={(command) => { setSmall('terminal'); if (layout === 'map') setLayout('split'); terminal.current?.type(command); }}
    />
  );

  const shell = (
    <TerminalPane ref={terminal} client={client} state={status.state} detail={status.detail} module={module} checking={checking} onStart={() => void start()} onCheck={() => void check()} />
  );

  return (
    <div className="range-wash flex h-dvh flex-col overflow-hidden bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header inert={covered} className="flex h-16 shrink-0 items-center gap-2 px-3 sm:px-4">
        {onLeave && <Button small ghost onClick={onLeave} label="Back to labs"><ArrowLeft size={17} /></Button>}
        <p className="font-display hidden truncate pl-1 text-[17px] font-semibold text-slate-900 xl:block dark:text-white">Kubernetes security workshop</p>
        <button
          type="button" data-tour="picker" onClick={() => setDialog('modules')} aria-haspopup="dialog"
          className="flex h-10 min-w-0 items-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-slate-800 shadow-xs ring-1 ring-slate-200 transition-colors hover:bg-slate-50 xl:ml-3 dark:bg-slate-900 dark:text-slate-100 dark:ring-slate-700 dark:hover:bg-slate-800"
        >
          {done.has(module.id) && <Check size={15} strokeWidth={3} className="shrink-0 text-emerald-600 dark:text-emerald-400" />}
          <span className="truncate">{module.title}</span>
          <ChevronDown size={15} className="shrink-0 opacity-60" />
        </button>

        <div className="ml-auto hidden items-center gap-3 pr-2 md:flex">
          <span className="tabular whitespace-nowrap text-[13px] font-medium text-slate-600 dark:text-slate-300">{points.toLocaleString('en')} of {TOTAL_POINTS.toLocaleString('en')} points</span>
          <SegmentedBar done={done.size} total={MODULES.length} label={`${done.size} of ${MODULES.length} modules cleared`} className="!w-40 xl:!w-56" maxSegments={24} />
        </div>

        {!narrow && (
          <div role="group" aria-label="Layout" className="flex items-center rounded-full bg-white p-1 shadow-xs ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700">
            {([['map', MapIcon, 'Map and mission'], ['split', Columns2, 'Everything'], ['terminal', SquareTerminal, 'Terminal only']] as const).map(([id, Icon, name]) => (
              <button key={id} type="button" aria-label={name} title={name} aria-pressed={layout === id} onClick={() => setLayout(id)} className={`flex h-8 w-9 items-center justify-center rounded-full transition-colors ${layout === id ? 'bg-brand-100 text-slate-900 dark:bg-brand-400/15 dark:text-brand-300' : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100'}`}><Icon size={16} /></button>
            ))}
          </div>
        )}

        <div ref={helpBox} className="relative ml-auto md:ml-0">
          <button
            type="button" data-tour="help" aria-expanded={help} aria-haspopup="menu" onClick={() => setHelp((h) => !h)}
            className="flex h-10 items-center gap-1 rounded-full bg-white pl-1.5 pr-3.5 text-sm font-medium text-slate-700 shadow-xs ring-1 ring-slate-200 transition-colors hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
          >
            <span className="flex h-8 w-8 items-center justify-center overflow-hidden"><Mascot pose="idle" size={30} interactive={false} /></span>
            Help
          </button>
          {help && (
            <div role="menu" className="rise-in absolute right-0 top-12 z-30 w-60 rounded-3xl bg-white p-2 shadow-2xl ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-700">
              {([
                [Route, 'Show me around', () => setTour(true)],
                [CirclePlay, 'Watch the opening', () => setOpening(true)],
                [BookOpen, 'Look up a word', () => setDialog('glossary')],
                [dark ? Sun : Moon, dark ? 'Light theme' : 'Dark theme', onToggleTheme],
                ...(running ? [[Power, 'End lab', () => setDialog('end')] as const] : []),
              ] as const).map(([Icon, name, run]) => (
                <button key={name} type="button" role="menuitem" onClick={() => { setHelp(false); run(); }} className="flex h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><Icon size={17} className="text-slate-500 dark:text-slate-400" />{name}</button>
              ))}
            </div>
          )}
        </div>
      </header>

      <main inert={covered} className="min-h-0 flex-1 px-3 pb-3 sm:px-4 sm:pb-4">
        {narrow ? (
          <div className="flex h-full min-h-0 flex-col gap-2.5">
            <div className="min-h-0 flex-1">
              <div className={small === 'mission' ? 'h-full' : 'hidden'}>{mission}</div>
              <div className={small === 'map' ? 'h-full' : 'hidden'}>{map}</div>
              <div className={small === 'terminal' ? 'h-full' : 'hidden'}>{shell}</div>
            </div>
            <div role="tablist" aria-label="Show" className="grid shrink-0 grid-cols-3 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-200/70 dark:bg-slate-900 dark:ring-slate-800">
              {([['mission', 'Mission'], ['map', 'Map'], ['terminal', 'Terminal']] as const).map(([id, name]) => (
                <button key={id} type="button" role="tab" aria-selected={small === id} onClick={() => setSmall(id)} className={`h-11 rounded-full text-sm font-medium transition-colors ${small === id ? 'bg-brand-100 text-slate-900 dark:bg-brand-400/15 dark:text-brand-300' : 'text-slate-500 dark:text-slate-400'}`}>{name}</button>
              ))}
            </div>
          </div>
        ) : (
          <Split
            direction="row" initial={44} min={30} max={64} storageKey="k8s-workshop:columns" label="Resize the map and the terminal"
            only={layout === 'map' ? 'first' : layout === 'terminal' ? 'second' : null}
            first={<Split direction={layout === 'map' ? 'row' : 'column'} initial={layout === 'map' ? 62 : 42} min={20} max={78} storageKey={layout === 'map' ? 'k8s-workshop:wide' : 'k8s-workshop:rows'} key={layout === 'map' ? 'wide' : 'rows'} label="Resize the map and the mission" first={map} second={mission} />}
            second={shell}
          />
        )}
      </main>

      {dialog === 'modules' && <Dialog title="Choose a module" onClose={() => setDialog(null)}><ProgressList done={done} current={module.id} onOpen={openModule} /></Dialog>}
      {dialog === 'glossary' && <Glossary onClose={() => setDialog(null)} />}
      {dialog === 'end' && (
        <Dialog title="End this lab?" onClose={() => setDialog(null)} footer={<><Button onClick={() => setDialog(null)}>Keep working</Button><Button primary onClick={() => void end()}>End lab</Button></>}>
          <p className="text-[15px] leading-relaxed text-slate-600 dark:text-slate-300">The cluster and everything you changed in it are deleted. The next start gives you a clean one.</p>
        </Dialog>
      )}
      {tour && <Tour onClose={closeTour} onStep={tourStep} />}
      {opening && <Opening dark={dark} onSkip={skipOpening} onTour={() => closeOpening(true)} />}
    </div>
  );
}

function Glossary({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const found = GLOSSARY.filter((entry) => `${entry.term} ${entry.meaning}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Dialog title="Look up a word" onClose={onClose} wide>
      <label className="sticky top-0 z-10 flex h-11 items-center gap-2 rounded-full bg-slate-100 px-4 text-slate-500 focus-within:ring-2 focus-within:ring-brand-400 dark:bg-slate-800 dark:text-slate-400">
        <Search size={16} aria-hidden="true" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search words" placeholder="Pod, service account, seccomp" className="h-full w-full bg-transparent text-[15px] text-slate-900 outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-slate-400" />
      </label>
      <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {found.map((entry) => (
          <div key={entry.term}>
            <dt className="font-display text-[15px] font-semibold text-slate-900 dark:text-white">{entry.term}</dt>
            <dd className="mt-0.5 text-[14px] leading-relaxed text-slate-600 dark:text-slate-300">{entry.meaning}</dd>
          </div>
        ))}
      </dl>
      {!found.length && <p className="py-8 text-center text-[15px] text-slate-500 dark:text-slate-400">No entry for that word yet.</p>}
    </Dialog>
  );
}
