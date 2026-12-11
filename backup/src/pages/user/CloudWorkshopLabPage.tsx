import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Clock3, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context';
import { RealTerminal } from '../../components/RealTerminal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { assignmentId, catalogValid, labId, sessionId, sessionValid, terminalPath, workshopClient, WorkshopError,
  type Catalog, type ModuleId, type Session } from '../../features/cloudWorkshop/client';

const primary = 'rounded-full bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-600 dark:text-white dark:hover:bg-amber-700';
const secondary = 'rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
const panel = 'min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900';
const usable = (session: Session | null) => !!session && ['READY', 'PASSED'].includes(session.state) && Date.parse(session.expires_at) > Date.now();

export function CloudWorkshopLabPage() {
  const navigate = useNavigate();
  const { workshopId } = useParams();
  const [params] = useSearchParams();
  const assignment = assignmentId(params.get('assignment_id'));
  const { apiFetch, user } = useAuth();
  const validLab = labId(workshopId) ? workshopId : null;
  const enabled = import.meta.env.VITE_CLOUD_WORKSHOP_ENABLED === 'true';
  const api = useMemo(() => validLab && assignment ? workshopClient(apiFetch, assignment, validLab) : null, [apiFetch, assignment, validLab]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [selected, setSelected] = useState<ModuleId | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmStop, setConfirmStop] = useState(false);
  const [tab, setTab] = useState<'brief' | 'checks'>('brief');
  const version = useRef(0);
  const invalidate = useCallback(() => { version.current++; }, []);
  const cacheKey = user?.id && assignment && validLab && selected ? `cloud-workshop:${user.id}:${assignment}:${validLab}:${selected}` : null;
  const active = catalog?.modules.find(item => item.id === selected);

  const accept = useCallback((value: unknown): Session => {
    if (!assignment || !validLab || !selected || !sessionValid(value, { assignment, lab: validLab, module: selected })) {
      throw new WorkshopError('The service returned a different or incompatible session.', 502);
    }
    return value;
  }, [assignment, validLab, selected]);

  useEffect(() => {
    let cancelled = false;
    setCatalog(null); setSelected(null); setSession(null); setTicket(null); setError('');
    if (!enabled || !api || !validLab) { setLoading(false); return; }
    setLoading(true);
    void api.catalog().then(value => {
      if (cancelled) return;
      if (!catalogValid(value, validLab)) throw new WorkshopError('The workshop catalog is incompatible with this page.', 502);
      setCatalog(value); setSelected(value.modules[0].id);
    }).catch(caught => { if (!cancelled) setError(caught instanceof Error ? caught.message : 'Cannot load the workshop.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [api, validLab, enabled]);

  useEffect(() => {
    const generation = ++version.current;
    setSession(null); setTicket(null); setError(''); setTab('brief'); setBusy(false);
    if (!api || !cacheKey) return;
    let stored: string | null = null;
    try { stored = sessionStorage.getItem(cacheKey); } catch { /* Resume storage is optional. */ }
    if (!sessionId(stored)) return;
    setBusy(true);
    void api.session(stored).then(value => {
      if (version.current !== generation) return;
      const resumed = accept(value);
      if (resumed.session_id !== stored) throw new WorkshopError('The service returned a different session.', 502);
      setSession(resumed);
    }).catch(caught => {
      if (version.current !== generation) return;
      if (caught instanceof WorkshopError && caught.status === 404) {
        try { sessionStorage.removeItem(cacheKey); } catch { /* Storage may be unavailable. */ }
      } else setError(caught instanceof Error ? caught.message : 'Cannot resume this session.');
    }).finally(() => { if (version.current === generation) setBusy(false); });
    return invalidate;
  }, [api, cacheKey, accept, invalidate]);

  const refresh = useCallback(async () => {
    if (!api || !session) return;
    const generation = version.current;
    const currentId = session.session_id;
    const raw = await api.session(currentId);
    if (version.current !== generation) return;
    const value = accept(raw);
    if (value.session_id !== currentId) throw new WorkshopError('The service returned a different session.', 502);
    if (version.current === generation) setSession(value);
  }, [api, session, accept]);

  useEffect(() => {
    if (!session || ['TERMINATED','EXPIRED','FAILED'].includes(session.state)) return;
    const interval = window.setInterval(() => {
      const generation = version.current;
      void refresh().catch(caught => { if (version.current === generation) setError(caught instanceof Error ? caught.message : 'Cannot refresh this session.'); });
    }, 5000);
    return () => window.clearInterval(interval);
  }, [session, refresh]);

  useEffect(() => {
    if (!usable(session)) setTicket(null);
  }, [session]);

  async function action(kind: 'start' | 'verify' | 'stop' | 'connect') {
    if (!api || !selected || busy) return;
    const generation = version.current;
    setBusy(true); setError('');
    try {
      if (kind === 'connect') {
        if (!usable(session)) throw new WorkshopError('The session must be ready before connecting.', 409);
        const value = await api.ticket(session!.session_id);
        if (version.current === generation) setTicket(value);
        return;
      }
      if (kind !== 'start' && !session) return;
      const value = accept(await (kind === 'start' ? api.start(selected)
        : kind === 'verify' ? api.verify(session!.session_id, session!.revision)
        : api.stop(session!.session_id, session!.revision)));
      if (kind !== 'start' && value.session_id !== session!.session_id) throw new WorkshopError('The service returned a different session.', 502);
      if (version.current !== generation) return;
      setSession(value); setTicket(null);
      if (kind === 'verify') setTab('checks');
      if (kind === 'stop') setConfirmStop(false);
      if (cacheKey) try { sessionStorage.setItem(cacheKey, value.session_id); } catch { /* Resume storage is optional. */ }
    } catch (caught) {
      if (version.current !== generation) return;
      setError(caught instanceof Error ? caught.message : 'This action failed.');
      if (caught instanceof WorkshopError && caught.status === 409) await refresh().catch(() => {});
    } finally { if (version.current === generation) setBusy(false); }
  }

  const closed = !session || ['TERMINATED','EXPIRED','FAILED'].includes(session.state);
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-800 dark:bg-slate-950 dark:text-slate-100 md:px-8">
    <div className="mx-auto max-w-[1700px]">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <button type="button" onClick={() => navigate('/labs')} className={`${secondary} mb-4 inline-flex items-center gap-2`}><ArrowLeft size={16} />Back to labs</button>
          <h1 className="font-display text-3xl font-extrabold tracking-tight">{catalog?.title || 'AWS and Google Cloud workshop'}</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Investigate, make a scoped correction, and verify the assigned environment.</p>
        </div>
        {catalog && <p className="flex items-center gap-2 text-sm tabular text-slate-500 dark:text-slate-400"><Clock3 size={16} />{catalog.duration_minutes} minutes including lab debriefs</p>}
      </header>
      {!enabled ? <section className={panel}><h2 className="font-semibold">Workshop runtime not enabled</h2><p className="mt-2 text-sm">This course needs a connected CyberRange lab runtime before learners can launch it.</p></section>
        : !api ? <section className={panel}><h2 className="font-semibold">Open your assigned workshop</h2><p className="mt-2 text-sm">Launch this lab from My work so CyberRange can identify your active assignment.</p></section>
        : loading ? <p role="status" className={panel}>Loading your assigned workshop…</p>
        : !catalog ? <section className={panel}><h2 className="font-semibold">Workshop unavailable</h2><p role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">{error || 'No course catalog is available.'}</p></section>
        : <>
          {error && <p role="alert" className="mb-5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">{error}</p>}
          <div className="grid items-start gap-5 xl:grid-cols-[230px_380px_minmax(0,1fr)]">
            <nav aria-label="Workshop modules" className={`${panel} space-y-2`}>
              {catalog.modules.map((module, index) => <button key={module.id} type="button" disabled={busy} aria-current={module.id === selected ? 'step' : undefined}
                onClick={() => setSelected(module.id)} className={`w-full rounded-2xl p-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:opacity-50 ${selected === module.id ? 'bg-brand-50 text-brand-800 dark:bg-brand-950 dark:text-brand-200' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                <span className="block text-xs text-slate-500 dark:text-slate-400">Lab {index + 1} · {module.duration_minutes} min</span>
                <span className="mt-1 block text-sm font-semibold">{module.title}</span>
              </button>)}
              <p className="pt-4 text-xs leading-5 text-slate-500 dark:text-slate-400">All nine core workshop labs total 8 hr 15 min. Extension modules require a separate schedule.</p>
            </nav>
            <section className={panel} aria-label="Lab brief and checks">
              <div className="mb-5 flex gap-5 border-b border-slate-200 dark:border-slate-700">
                {(['brief','checks'] as const).map(value => <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)}
                  className={`border-b-2 pb-3 text-sm font-medium ${tab === value ? 'border-brand-600 text-brand-700 dark:border-amber-400 dark:text-amber-300' : 'border-transparent text-slate-500 dark:text-slate-400'}`}>{value === 'brief' ? 'Brief' : 'Checks'}</button>)}
              </div>
              {active && tab === 'brief' ? <>
                <h2 className="font-display text-xl font-semibold">{active.title}</h2>
                <p className="mt-3 text-sm leading-7 text-slate-600 dark:text-slate-300">{active.scenario}</p>
                <p className="mt-4 text-xs font-medium text-slate-500 dark:text-slate-400">{active.mode === 'live-cloud' ? 'Live cloud state' : 'Recorded incident evidence in your sandbox'}</p>
                <h3 className="mt-6 text-sm font-semibold">Learning objectives</h3>
                <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-6">{active.objectives.map(objective => <li key={objective}>{objective}</li>)}</ul>
                <h3 className="mt-6 text-sm font-semibold">Your tasks</h3>
                <ol className="mt-3 list-decimal space-y-4 pl-5 text-sm leading-6">{active.tasks.map(task => <li key={task.title}><strong>{task.title}</strong><p className="mt-1 text-slate-600 dark:text-slate-300">{task.instruction}</p></li>)}</ol>
              </> : <>
                <h2 className="font-semibold">Latest verification</h2>
                {!session?.result ? <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">No verification report yet. Work in the sandbox, then verify your changes.</p>
                  : <div aria-live="polite"><p className="mt-3 text-sm tabular">{session.result.score} of {session.result.maximum} checks passed</p>
                    <ul className="mt-4 divide-y divide-slate-200 dark:divide-slate-700">{session.result.checks.map(check => <li key={check.id} className="py-3 text-sm"><p className={`font-medium ${check.passed ? 'text-mint-700 dark:text-mint-300' : 'text-rose-700 dark:text-rose-300'}`}>{check.passed ? 'Passed' : 'Needs attention'}: {check.title}</p><p className="mt-1 leading-6 text-slate-600 dark:text-slate-300">{check.feedback}</p></li>)}</ul>
                    {session.result.completion && <p className="mt-4 text-sm text-mint-700 dark:text-mint-300">{session.result.completion.already_completed ? 'Completion already recorded.' : `Completion recorded. ${session.result.completion.points_awarded} points awarded.`}</p>}
                  </div>}
              </>}
              <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-5 dark:border-slate-700">
                {closed ? <button type="button" disabled={busy} className={primary} onClick={() => void action('start')}>{busy ? 'Launching…' : 'Start lab'}</button>
                  : <><button type="button" disabled={busy || !usable(session)} className={primary} onClick={() => void action('verify')}>{session?.state === 'GRADING' ? 'Checking environment…' : 'Verify my work'}</button>
                    <button type="button" disabled={busy || session?.state === 'CLEANING'} className={secondary} onClick={() => setConfirmStop(true)}>End session</button></>}
              </div>
            </section>
            <section className="min-w-0" aria-label="Workshop sandbox">
              {session && <div className={`${panel} mb-4`}><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-medium">Session: {session.state.toLowerCase()}</p><button type="button" disabled={busy} onClick={() => void refresh().catch(caught => setError(caught instanceof Error ? caught.message : 'Cannot refresh.'))} className={`${secondary} inline-flex items-center gap-2`}><RefreshCw size={14} />Refresh</button></div>
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Expires {new Date(session.expires_at).toLocaleString()}</p>
                {session.resources.length > 0 && <ul className="mt-3 space-y-1 text-xs">{session.resources.map(resource => <li key={`${resource.kind}:${resource.name}`} className="break-all"><span className="font-medium">{resource.kind}:</span> {resource.name} <span className="text-slate-500 dark:text-slate-400">({resource.scope})</span></li>)}</ul>}
              </div>}
              {ticket && session && usable(session) && assignment ? <RealTerminal key={`${session.session_id}:${ticket}`} token={ticket}
                wsPath={terminalPath(session.session_id, assignment)} terminalTitle={active?.title || 'Cloud workshop'} height="clamp(460px, 75vh, 900px)" />
                : <div className={`${panel} flex min-h-[420px] flex-col items-start justify-center`}><h2 className="font-display text-xl font-semibold">Your CyberRange sandbox</h2>
                  <p className="mt-3 max-w-prose text-sm leading-7 text-slate-600 dark:text-slate-300">{session?.state === 'PROVISIONING' ? 'CyberRange is preparing the assigned environment. This page will refresh its status.' : session?.state === 'GRADING' ? 'The trusted worker is checking your environment. The report will appear under Checks.' : usable(session) ? 'Your environment is ready. Connect to the browser terminal to begin.' : 'Start the lab to request your assigned environment. The terminal connects only to a ready session.'}</p>
                  {usable(session) && <button type="button" disabled={busy} className={`${primary} mt-6`} onClick={() => void action('connect')}>Connect terminal</button>}
                </div>}
            </section>
          </div>
        </>}
      <ConfirmDialog open={confirmStop} title="End this lab session?" confirmLabel="End session" onCancel={() => setConfirmStop(false)} onConfirm={() => void action('stop')}>
        <p>CyberRange will remove this session’s sandbox resources. Save the evidence you need before ending it.</p>
      </ConfirmDialog>
    </div>
  </main>;
}

export default CloudWorkshopLabPage;
