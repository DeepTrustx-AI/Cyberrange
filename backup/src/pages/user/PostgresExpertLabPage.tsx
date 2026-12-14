import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ExternalLink, Play, Square, Database, Info } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context';
import { apiUrl } from '../../lib/api';

type PreviewResponse = {
  status: string;
  urls?: { ui?: string };
  session?: { assignment_id?: number | null };
  detail?: string;
};

function errorMessage(value: PreviewResponse | null, fallback: string) {
  return value?.detail || fallback;
}

export const PostgresExpertLabPage = () => {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { apiFetch } = useAuth();
  const rawAssignment = params.get('assignment_id');
  const assignmentId = rawAssignment && /^\d+$/.test(rawAssignment) && Number.isSafeInteger(Number(rawAssignment))
    ? Number(rawAssignment) : null;
  const assignmentQuery = assignmentId === null ? '' : `?assignment_id=${assignmentId}`;
  const [url, setUrl] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiFetch(`/api/v1/postgres-expert/sessions/current${assignmentQuery}`);
      if (!res.ok) return;
      const body = (await res.json()) as PreviewResponse;
      if (body.urls?.ui) setUrl(apiUrl(body.urls.ui));
    } catch {
      // The empty state is intentional when a preview session does not exist.
    }
  }, [apiFetch, assignmentQuery]);

  useEffect(() => { void load(); }, [load]);

  const start = async () => {
    if (pending || url) return;
    setPending(true); setError('');
    try {
      const res = await apiFetch('/api/v1/postgres-expert/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignment_id: assignmentId }),
      });
      const body = (await res.json().catch(() => null)) as PreviewResponse | null;
      if (!res.ok || !body?.urls?.ui) throw new Error(errorMessage(body, 'Could not launch PostgresExpert.'));
      setUrl(apiUrl(body.urls.ui));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not launch PostgresExpert.');
    } finally {
      setPending(false);
    }
  };

  const stop = async () => {
    if (!url || pending) return;
    setPending(true); setError('');
    try {
      const res = await apiFetch(`/api/v1/postgres-expert/sessions/current${assignmentQuery}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not stop the session.');
      setUrl(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not stop the session.');
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="min-h-screen bg-[var(--canvas)] px-4 py-6 text-slate-900 dark:bg-ember-espresso dark:text-ember-cream sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => navigate('/labs')} className="inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium hover:bg-peach-100 dark:hover:bg-ember-surface">
            <ArrowLeft className="h-4 w-4" /> All labs
          </button>
          <span className="text-sm font-semibold text-slate-600 dark:text-ember-muted">{url ? 'Private preview running' : 'PostgresExpert · RAG engineering'}</span>
        </div>
        <section className="rounded-[28px] border border-[var(--line)] bg-white p-5 shadow-sm dark:border-ember-line dark:bg-ember-surface sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <Database className="h-8 w-8 text-brand-ink dark:text-apricot" />
              <h1 className="mt-3 font-display text-2xl font-extrabold sm:text-3xl">PostgresExpert</h1>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-ember-muted">
                Explore a PostgreSQL documentation RAG pipeline in an isolated AWS Fargate environment.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={pending || Boolean(url)} onClick={() => void start()} className="inline-flex items-center gap-2 rounded-full bg-brand-ink px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                <Play className="h-4 w-4" /> {pending && !url ? 'Launching…' : 'Launch preview'}
              </button>
              <button type="button" disabled={pending || !url} onClick={() => void stop()} className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] px-4 py-2 text-sm font-semibold disabled:opacity-50">
                <Square className="h-4 w-4" /> Stop
              </button>
            </div>
          </div>
          <p className="mt-4 flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            Preview only: source-code editing, a browser terminal, persistent files, live LLM access and grading are not yet available in this deployment.
          </p>
          {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}
        </section>
        {url ? (
          <section className="overflow-hidden rounded-[28px] border border-[var(--line)] bg-white dark:border-ember-line dark:bg-ember-surface">
            <header className="flex items-center justify-between gap-3 border-b border-[var(--line)] p-3 dark:border-ember-line">
              <span className="text-sm font-semibold">RAG workshop UI</span>
              <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-brand-ink dark:text-apricot">
                <ExternalLink className="h-4 w-4" /> Open separately
              </a>
            </header>
            <iframe title="PostgresExpert Streamlit preview" src={url} className="h-[70vh] min-h-[38rem] w-full border-0" sandbox="allow-scripts allow-forms allow-same-origin allow-downloads" />
          </section>
        ) : (
          <div className="rounded-[28px] border border-dashed border-[var(--line)] p-10 text-center text-sm text-slate-600 dark:border-ember-line dark:text-ember-muted">
            Launch an isolated preview session when you are ready.
          </div>
        )}
      </div>
    </main>
  );
};
