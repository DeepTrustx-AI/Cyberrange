/** Assignment-scoped transport for the AWS/GCP workshop runtime. */
export const API = '/api/v1/cloud-workshop';
export const LABS = ['aws-security-workshop', 'gcp-security-workshop'] as const;
export type LabId = typeof LABS[number];
export type ModuleId = 'aws-iam' | 'aws-data' | 'aws-incident' | 'gcp-iam' | 'gcp-data' | 'gcp-incident';
export type Catalog = {
  schema_version: 1;
  lab_id: LabId;
  title: string;
  provider: 'aws' | 'gcp';
  duration_minutes: number;
  modules: Array<{
    id: ModuleId; title: string; duration_minutes: number; mode: 'live-cloud' | 'recorded-evidence';
    scenario: string; objectives: string[]; tasks: Array<{ title: string; instruction: string }>;
  }>;
};
export type Check = { id: string; title: string; passed: boolean; feedback: string };
export type Session = {
  session_id: string; assignment_id: number; lab_id: LabId; module_id: ModuleId; revision: number;
  state: 'PROVISIONING' | 'READY' | 'GRADING' | 'PASSED' | 'CLEANING' | 'TERMINATED' | 'EXPIRED' | 'FAILED';
  mode: 'live-cloud' | 'recorded-evidence'; expires_at: string;
  resources: Array<{ kind: string; name: string; scope: string }>;
  result: null | {
    passed: boolean; score: number; maximum: number; checks: Check[]; observed_at: string;
    completion: { points_awarded: number; already_completed: boolean } | null;
  };
};
export type Fetch = (path: string, init?: RequestInit) => Promise<Response>;
export class WorkshopError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
export function assignmentId(value: string | null): number | null {
  if (!value || !/^[1-9][0-9]*$/.test(value)) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : null;
}
export function sessionId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}
export function labId(value: string | undefined): value is LabId {
  return LABS.some(id => id === value);
}
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function strings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}
export function catalogValid(value: unknown, expected: LabId): value is Catalog {
  if (!object(value) || value.schema_version !== 1 || value.lab_id !== expected || typeof value.title !== 'string') return false;
  const prefix = expected === LABS[0] ? 'aws' : 'gcp';
  if (value.provider !== prefix || value.duration_minutes !== 165 || !Array.isArray(value.modules) || value.modules.length !== 3) return false;
  const modules = value.modules;
  return ['iam', 'data', 'incident'].every((suffix, index) => {
    const item = modules[index];
    return object(item) && item.id === `${prefix}-${suffix}` && typeof item.title === 'string'
      && item.duration_minutes === (index === 2 ? 45 : 60)
      && item.mode === (index === 2 ? 'recorded-evidence' : 'live-cloud')
      && typeof item.scenario === 'string' && strings(item.objectives) && item.objectives.length > 0
      && Array.isArray(item.tasks) && item.tasks.length > 0
      && item.tasks.every(task => object(task) && typeof task.title === 'string' && typeof task.instruction === 'string');
  });
}
export function sessionValid(value: unknown, scope: { assignment: number; lab: LabId; module: ModuleId }): value is Session {
  if (!object(value) || !sessionId(value.session_id) || value.assignment_id !== scope.assignment
      || value.lab_id !== scope.lab || value.module_id !== scope.module
      || !Number.isSafeInteger(value.revision) || (value.revision as number) < 0
      || !['PROVISIONING','READY','GRADING','PASSED','CLEANING','TERMINATED','EXPIRED','FAILED'].includes(String(value.state))
      || !['live-cloud','recorded-evidence'].includes(String(value.mode))
      || typeof value.expires_at !== 'string' || !Number.isFinite(Date.parse(value.expires_at))
      || !Array.isArray(value.resources) || !value.resources.every(item => object(item)
        && typeof item.kind === 'string' && typeof item.name === 'string' && typeof item.scope === 'string')) return false;
  if (value.mode !== (scope.module.endsWith('-incident') ? 'recorded-evidence' : 'live-cloud')) return false;
  if (value.result === null) return value.state !== 'PASSED';
  const result = value.result;
  if (!object(result) || typeof result.passed !== 'boolean' || !Number.isSafeInteger(result.score)
      || !Number.isSafeInteger(result.maximum) || (result.maximum as number) < 1
      || (result.score as number) < 0 || (result.score as number) > (result.maximum as number)
      || typeof result.observed_at !== 'string' || !Number.isFinite(Date.parse(result.observed_at))
      || !Array.isArray(result.checks) || result.checks.length !== result.maximum
      || !result.checks.every(item => object(item) && typeof item.id === 'string' && typeof item.title === 'string'
        && typeof item.passed === 'boolean' && typeof item.feedback === 'string')) return false;
  if (new Set(result.checks.map(item => item.id)).size !== result.checks.length) return false;
  if (result.score !== result.checks.filter(item => item.passed).length
      || result.passed !== result.checks.every(item => item.passed)) return false;
  if (result.completion !== null && (!object(result.completion) || !Number.isSafeInteger(result.completion.points_awarded)
      || (result.completion.points_awarded as number) < 0 || typeof result.completion.already_completed !== 'boolean'
      || !result.passed)) return false;
  return value.state !== 'PASSED' || result.passed;
}
export const terminalPath = (id: string, assignment: number) => {
  if (!sessionId(id)) throw new WorkshopError('Invalid session reference.', 400);
  return `${API}/sessions/${id}/terminal?assignment_id=${assignment}`;
};
export function workshopClient(apiFetch: Fetch, assignment: number, lab: LabId) {
  if (!assignmentId(String(assignment)) || !labId(lab)) throw new WorkshopError('Invalid assignment context.', 400);
  async function request(path: string, body?: Record<string, unknown>, method = 'GET'): Promise<unknown> {
    let response: Response;
    try {
      response = await apiFetch(`${API}${path}`, { method,
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    } catch { throw new WorkshopError('Cannot reach the workshop service. Retry after checking your connection.', 0); }
    const value: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const detail = object(value) && typeof value.detail === 'string' && value.detail.length < 350 ? value.detail : null;
      throw new WorkshopError(detail || (response.status === 503 ? 'The workshop runtime is not available yet.'
        : response.status === 409 ? 'This session changed. Refresh its status before trying again.'
        : 'The workshop service could not complete this request.'), response.status);
    }
    if (!object(value)) throw new WorkshopError('The workshop service returned an incompatible response.', 502);
    return value;
  }
  function path(id: string) {
    if (!sessionId(id)) throw new WorkshopError('Invalid session reference.', 400);
    return `/sessions/${id}`;
  }
  const identity = { assignment_id: assignment, lab_id: lab };
  const query = `assignment_id=${assignment}&lab_id=${lab}`;
  return {
    catalog: () => request(`/catalog?${query}`),
    start: (module: ModuleId) => request('/sessions', { ...identity, module_id: module }, 'POST'),
    session: (id: string) => request(`${path(id)}?${query}`),
    verify: (id: string, revision: number) => request(`${path(id)}/verify`, { ...identity, expected_revision: revision }, 'POST'),
    stop: (id: string, revision: number) => request(`${path(id)}/stop`, { ...identity, expected_revision: revision }, 'POST'),
    ticket: async (id: string) => {
      const value = await request(`${path(id)}/terminal-ticket`, identity, 'POST');
      if (!object(value) || value.session_id !== id || typeof value.ticket !== 'string'
          || !/^[A-Za-z0-9_-]{32,256}$/.test(value.ticket)) throw new WorkshopError('No valid terminal ticket is available.', 502);
      return value.ticket;
    },
  };
}
