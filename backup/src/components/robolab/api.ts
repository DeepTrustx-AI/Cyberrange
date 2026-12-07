import { apiUrl, apiWebSocketUrl, parseApiErrorMessage } from '../../lib/api';
import type {
  FrozenByRole,
  LichtblickLayoutFile,
  RobolabCheckItem,
  RobolabLimitItem,
  RobolabModuleCode,
  RobolabNormalizedStatus,
  RobolabPreferences,
  RobolabResultRecord,
  RobolabResultsResponse,
  RobolabSessionInfo,
  RobolabSyncResultsResponse,
  RobolabWsTicketResponse,
} from './types';
import {
  isAllowedLichtblickLayout,
  isAllowedRobolabWorkspaceFile,
  isRobolabModuleCode,
  normalizeRobolabModuleCode,
  ROBOLAB_ALLOWED_FILES,
} from './types';

export type ApiFetchFn = (path: string, options?: RequestInit) => Promise<Response>;

export const MAX_EDITOR_BYTES = 262_144;
export const PTY_B64_CHUNK_CHARS = 768;
export const PTY_B64_PACE_MS = 18;

const SAFE_ROBOLAB_RELPATH = /^labs\/[as][1-5]\/[A-Za-z0-9_.-]+$/;
const SEAT_CHECK_RE = /^\s*seat-check\b(.*)$/;
const EDITOR_INTERCEPT_RE = /^(?:sudo\s+)?(?:nano|vim|vi|nvim)\s+(?:-\S+\s+)*(\S+)\s*$/;
const HOME_STRIP_RE = /^(?:~\/|\$HOME\/|\/home\/student\/|\.\/)/;
const ESC_CHAR = String.fromCharCode(27);
const BEL_CHAR = String.fromCharCode(7);
const ANSI_ESCAPE_RE = new RegExp(
  `${ESC_CHAR}(?:\\[[0-?]*[ -/]*[@-~]|\\][^${BEL_CHAR}]*(?:${BEL_CHAR}|${ESC_CHAR}\\\\))`,
  'g',
);

const LICHTBLICK_COLOR_SCHEME_KEY = 'studio.app-configuration.colorScheme';
const LICHTBLICK_WORKSPACE_KEY = 'fox.workspace';
const LICHTBLICK_DEFAULT_WORKSPACE = JSON.stringify({
  state: {
    sidebars: {
      left: { item: 'panel-settings', open: false },
      right: { open: false },
    },
  },
  version: 1,
});

export function seedLichtblickViewerDefaults(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null,
): void {
  const target =
    storage === undefined
      ? typeof window !== 'undefined'
        ? window.localStorage
        : null
      : storage;
  if (!target) return;
  try {
    if (target.getItem(LICHTBLICK_COLOR_SCHEME_KEY) === null) {
      target.setItem(LICHTBLICK_COLOR_SCHEME_KEY, JSON.stringify('dark'));
    }
    if (target.getItem(LICHTBLICK_WORKSPACE_KEY) === null) {
      target.setItem(LICHTBLICK_WORKSPACE_KEY, LICHTBLICK_DEFAULT_WORKSPACE);
    }
  } catch {
    return;
  }
}

export function resolveLichtblickViewerOrigin(
  configuredOrigin?: string | null,
): string | null {
  const raw =
    configuredOrigin !== undefined
      ? configuredOrigin
      : (import.meta as { env?: Record<string, string | undefined> }).env
          ?.VITE_ROBOLAB_VIEWER_ORIGIN;
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    if (!parsed.hostname) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function robolabWebSocketUrl(
  path: string,
  configuredOrigin?: string | null,
): string {
  const fallback = apiWebSocketUrl(path);
  const raw =
    configuredOrigin !== undefined
      ? configuredOrigin
      : (import.meta as { env?: Record<string, string | undefined> }).env
          ?.VITE_ROBOLAB_WS_ORIGIN;
  if (!raw || !raw.trim()) return fallback;
  try {
    const target = new URL(raw.trim());
    if (
      target.protocol !== 'wss:' ||
      !target.hostname ||
      target.username ||
      target.password ||
      target.pathname !== '/' ||
      target.search ||
      target.hash
    ) return fallback;
    const url = new URL(fallback);
    url.protocol = 'wss:';
    url.host = target.host;
    return url.toString();
  } catch {
    return fallback;
  }
}

export function buildTrustedLichtblickUrl(
  foxgloveWsUrl: string,
  layoutFile: LichtblickLayoutFile,
  origin: string,
  viewerOriginOverride?: string | null,
): string {
  const safeLayout: LichtblickLayoutFile = isAllowedLichtblickLayout(layoutFile)
    ? layoutFile
    : 'base.json';
  const isolatedOrigin = resolveLichtblickViewerOrigin(viewerOriginOverride);
  const layoutBase = isolatedOrigin ?? origin;
  const layoutUrl = `${layoutBase}/robolab-viewer/layouts/${safeLayout}`;
  const qs = new URLSearchParams();
  qs.set('ds', 'foxglove-websocket');
  qs.set('ds.url', foxgloveWsUrl);
  qs.set('layoutUrl', layoutUrl);
  const viewerBase = isolatedOrigin
    ? `${isolatedOrigin}/robolab-viewer/index.html`
    : '/robolab-viewer/index.html';
  return `${viewerBase}?${qs.toString()}`;
}

export function isValidRobolabEditorPath(lab: RobolabModuleCode, relPath: string): boolean {
  const cleaned = relPath.trim().replace(/^~\//, '');
  if (!SAFE_ROBOLAB_RELPATH.test(cleaned)) return false;
  if (cleaned.includes('..')) return false;
  return isAllowedRobolabWorkspaceFile(lab, cleaned);
}

export function normalizeRobolabText(raw: string): string {
  return raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

export function tidyRobolabIndentation(raw: string): string {
  const normalized = normalizeRobolabText(raw);
  const lines = normalized.split('\n').map((line) => {
    const lead = line.match(/^[ \t]*/)?.[0] ?? '';
    return (lead.replace(/\t/g, '    ') + line.slice(lead.length)).replace(/[ \t]+$/, '');
  });
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return `${lines.join('\n')}\n`;
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function robolabDraftStorageKey(
  userId: number | null,
  lab: RobolabModuleCode,
  relPath: string,
): string {
  const userSeg = userId !== null ? `cg_u${userId}_robolab_draft` : 'robolab_session_draft';
  return `${userSeg}:${lab}:${relPath}`;
}

export function readRobolabDraft(
  userId: number | null,
  lab: RobolabModuleCode,
  relPath: string,
): string | null {
  try {
    const key = robolabDraftStorageKey(userId, lab, relPath);
    if (userId !== null) {
      return window.localStorage.getItem(key);
    }
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeRobolabDraft(
  userId: number | null,
  lab: RobolabModuleCode,
  relPath: string,
  text: string,
): void {
  try {
    const key = robolabDraftStorageKey(userId, lab, relPath);
    if (userId !== null) {
      window.localStorage.setItem(key, text);
    } else {
      window.sessionStorage.setItem(key, text);
    }
  } catch {
    return;
  }
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function buildRobolabLoadCommand(lab: RobolabModuleCode, relPath: string): string | null {
  const cleaned = relPath.trim().replace(/^~\//, '');
  if (!isValidRobolabEditorPath(lab, cleaned)) return null;
  return ` printf '__CR_ROBO_B64__%s__CR_ROBO_END__\\n' "$(base64 -w0 -- "$HOME/${cleaned}" 2>/dev/null)"\r`;
}

export function buildRobolabSaveCommands(
  lab: RobolabModuleCode,
  relPath: string,
  text: string,
  tag: string,
): string[] | null {
  const cleaned = relPath.trim().replace(/^~\//, '');
  if (!isValidRobolabEditorPath(lab, cleaned)) return null;
  const normalized = normalizeRobolabText(text);
  if (utf8ByteLength(normalized) > MAX_EDITOR_BYTES) return null;
  const safeTag = tag.replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'save';
  const tmp = `/tmp/.cr_robo_${safeTag}.b64`;
  const b64 = utf8ToBase64(normalized);
  const lines = [` : > ${tmp}\r`];
  for (let i = 0; i < b64.length; i += PTY_B64_CHUNK_CHARS) {
    lines.push(` printf '%s' '${b64.slice(i, i + PTY_B64_CHUNK_CHARS)}' >> ${tmp}\r`);
  }
  lines.push(
    ` if base64 -d ${tmp} > "$HOME/${cleaned}"; then rm -f ${tmp}; printf '__CR_ROBO_%s__\\n' SAVED; else rm -f ${tmp}; printf '__CR_ROBO_%s__\\n' FAILED; fi\r`,
  );
  return lines;
}

export interface ParsedSeatCheckCommand {
  practice: boolean;
  lab: RobolabModuleCode;
}

export function parseSeatCheckCommand(
  cmd: string,
  activeLab: RobolabModuleCode,
): ParsedSeatCheckCommand | null {
  const match = cmd.trim().match(SEAT_CHECK_RE);
  if (!match) return null;
  const rest = match[1] ?? '';
  const practice = /(?:^|\s)--practice(?:\s|$)/.test(rest);
  const labMatch = rest.match(/(?:^|\s)([as][1-5])(?:\s|$)/i);
  const lab =
    labMatch && isRobolabModuleCode(labMatch[1].toLowerCase())
      ? (labMatch[1].toLowerCase() as RobolabModuleCode)
      : activeLab;
  return { practice, lab };
}

export function matchInterceptedRobolabFile(
  cmd: string,
  lab: RobolabModuleCode,
): string | null {
  const match = cmd.trim().match(EDITOR_INTERCEPT_RE);
  if (!match) return null;
  const raw = match[1].replace(HOME_STRIP_RE, '');
  const allowed = ROBOLAB_ALLOWED_FILES[lab];
  for (const candidate of allowed) {
    if (raw === candidate || raw === candidate.split('/').pop()) {
      return candidate;
    }
  }
  return null;
}

export interface TerminalGradingOutcome {
  lab: RobolabModuleCode;
  practice: boolean;
  passed: boolean;
  inconclusive: boolean;
  score: number;
  maxScore: number;
  durationS?: number;
  resultId?: string;
  checks: RobolabCheckItem[];
  message: string;
}

export function parseSeatCheckTranscript(
  transcript: string,
): TerminalGradingOutcome | null {
  const clean = transcript.replace(ANSI_ESCAPE_RE, '').replace(/\r/g, '');
  const headerRe =
    /\[([AS][1-5])\s+(SCORED|PRACTICE)\]\s+(PASS|FAIL|INCONCLUSIVE)\s+(\d+)\/(\d+)(?:\s+\(([0-9.]+)s\))?/g;
  let lastMatch: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = headerRe.exec(clean)) !== null) {
    lastMatch = m;
  }
  if (!lastMatch) return null;

  const labRaw = lastMatch[1].toLowerCase();
  if (!isRobolabModuleCode(labRaw)) return null;
  const practice = lastMatch[2] === 'PRACTICE';
  const statusWord = lastMatch[3];
  const score = Number(lastMatch[4]) || 0;
  const maxScore = Number(lastMatch[5]) || 100;
  const durationS = lastMatch[6] ? Number(lastMatch[6]) : undefined;

  const afterHeader = clean.slice(lastMatch.index + lastMatch[0].length);
  const lines = afterHeader.split('\n');
  const checks: RobolabCheckItem[] = [];
  let resultId: string | undefined;
  let summaryMessage = '';

  for (const line of lines) {
    const chk = line.match(/^\s*\[(OK\s*|FAIL)\]\s+([^:]+):\s*(.*)$/);
    if (chk) {
      checks.push({
        name: chk[2].trim(),
        ok: chk[1].trim() === 'OK',
        detail: chk[3].trim(),
      });
      continue;
    }
    const rid = line.match(/result_id:\s*([a-f0-9]{8,64})/i);
    if (rid) {
      resultId = rid[1];
      continue;
    }
    if (
      !summaryMessage &&
      line.trim() &&
      !line.trim().startsWith('sig:') &&
      !line.trim().startsWith('retryable') &&
      !/^\S+@\S+.*[$#]\s*$/.test(line.trim())
    ) {
      summaryMessage = line.trim();
    }
  }

  return {
    lab: labRaw,
    practice,
    passed: statusWord === 'PASS',
    inconclusive: statusWord === 'INCONCLUSIVE',
    score,
    maxScore,
    durationS,
    resultId,
    checks,
    message:
      summaryMessage ||
      (statusWord === 'PASS'
        ? 'All checks passed.'
        : statusWord === 'INCONCLUSIVE'
          ? 'Simulator telemetry retryable diagnostic.'
          : 'Review the check details and try again.'),
  };
}

export function stripAnsiEscapes(text: string): string {
  return text.replace(ANSI_ESCAPE_RE, '');
}

export class RobolabApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  errorCode?: string;

  constructor(
    message: string,
    status: number,
    retryAfterSeconds?: number,
    errorCode?: string,
  ) {
    super(message);
    this.name = 'RobolabApiError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
    this.errorCode = errorCode;
  }
}

async function readJsonOrThrow<T>(response: Response, fallback: string): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const retryHeader = response.headers.get('Retry-After');
    let retryAfter =
      retryHeader && /^\d+$/.test(retryHeader) ? Number(retryHeader) : undefined;
    let message = parseApiErrorMessage(data, fallback);
    let errorCode: string | undefined;
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      const rec = data as Record<string, unknown>;
      if (typeof rec.error === 'string' && rec.error.trim()) {
        message = rec.error.trim();
        errorCode = rec.error.trim();
      }
      if (!errorCode && typeof rec.code === 'string' && rec.code.trim()) {
        errorCode = rec.code.trim();
      }
      if (
        retryAfter === undefined &&
        typeof rec.retry_after_s === 'number' &&
        Number.isFinite(rec.retry_after_s) &&
        rec.retry_after_s > 0
      ) {
        retryAfter = Math.ceil(rec.retry_after_s);
      }
    }
    throw new RobolabApiError(message, response.status, retryAfter, errorCode);
  }
  return data as T;
}

function withQuery(path: string, params: Record<string, string | number | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      qs.set(k, String(v));
    }
  }
  const encoded = qs.toString();
  if (!encoded) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}${encoded}`;
}

export function normalizeSeatStatus(session: RobolabSessionInfo | null): RobolabNormalizedStatus {
  if (!session) return 'IDLE';
  if (session.frozen) return 'FROZEN';
  const raw = String(session.status ?? '').trim().toUpperCase();
  if (raw === 'QUEUED') return 'QUEUED';
  if (raw === 'PROVISIONING' || raw === 'STARTING') return 'PROVISIONING';
  if (raw === 'RUNNING') return 'RUNNING';
  if (raw === 'FROZEN') return 'FROZEN';
  if (raw === 'STOPPING' || raw === 'CANCEL_REQUESTED') return 'STOPPING';
  if (raw === 'STOPPED') return 'STOPPED';
  if (raw === 'FAILED' || session.stopped_unexpectedly) return 'FAILED';
  return 'IDLE';
}

export function extractSessionModuleCode(session: RobolabSessionInfo | null): RobolabModuleCode | null {
  if (!session) return null;
  const raw =
    session.lab_module_code ??
    session.module_id ??
    session.session?.lab_module_code ??
    session.session?.module_id;
  return raw ? normalizeRobolabModuleCode(String(raw)) : null;
}

export function extractSessionGeneration(session: RobolabSessionInfo | null): string {
  if (!session) return '';
  return String(session.generation ?? session.session?.generation ?? '');
}

export function extractSessionDownloadEnabled(session: RobolabSessionInfo | null): boolean {
  if (!session) return false;
  return Boolean(session.download_enabled ?? session.session?.download_enabled ?? false);
}

export function extractSessionFrozenBy(session: RobolabSessionInfo | null): FrozenByRole {
  if (!session) return null;
  const val = session.frozen_by ?? session.session?.frozen_by ?? null;
  if (val === 'student' || val === 'instructor') return val;
  return null;
}

export function extractSessionPreviewStandin(session: RobolabSessionInfo | null): boolean {
  if (!session) return false;
  return Boolean(session.preview_standin ?? session.session?.preview_standin ?? false);
}

export function extractSessionRemainingSeconds(session: RobolabSessionInfo | null): number | null {
  if (!session) return null;
  const direct = session.remaining_seconds ?? session.session?.remaining_seconds;
  if (typeof direct === 'number' && Number.isFinite(direct)) {
    return Math.max(0, Math.floor(direct));
  }
  const exp = session.lease_expires_at ?? session.session?.lease_expires_at;
  if (typeof exp === 'string' && exp.trim()) {
    const ms = Date.parse(exp);
    if (!Number.isNaN(ms)) {
      return Math.max(0, Math.floor((ms - Date.now()) / 1000));
    }
  }
  return null;
}

function normalizeChecks(raw: unknown): RobolabCheckItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: String(item.name ?? 'check'),
      ok: Boolean(item.ok),
      detail: String(item.detail ?? ''),
    }));
}

function normalizeLimits(raw: unknown): RobolabLimitItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      check: String(item.check ?? ''),
      metric: String(item.metric ?? ''),
      value: Number(item.value ?? 0),
      limit: Number(item.limit ?? 0),
      op: String(item.op ?? '<='),
      unit: String(item.unit ?? ''),
    }))
    .filter((item) => Number.isFinite(item.value) && Number.isFinite(item.limit));
}

export function normalizeResultRecord(raw: unknown): RobolabResultRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const resultId = String(r.result_id ?? '').trim();
  const labRaw = String(r.lab ?? r.lab_code ?? r.module_id ?? '').trim();
  if (!resultId || !labRaw) return null;
  const checksRaw = r.checks ?? r.checks_json;
  const limitsRaw = r.limits ?? r.limits_json;
  let checks: unknown = checksRaw;
  let limits: unknown = limitsRaw;
  if (typeof checksRaw === 'string') {
    try {
      checks = JSON.parse(checksRaw);
    } catch {
      checks = [];
    }
  }
  if (typeof limitsRaw === 'string') {
    try {
      limits = JSON.parse(limitsRaw);
    } catch {
      limits = [];
    }
  }
  return {
    result_id: resultId,
    lab: normalizeRobolabModuleCode(labRaw),
    module_id: typeof r.module_id === 'string' ? r.module_id : undefined,
    attempt: Number(r.attempt ?? 1) || 1,
    passed: Boolean(r.passed),
    score: Number(r.score ?? 0) || 0,
    max_score: Number(r.max_score ?? 100) || 100,
    duration_s:
      typeof r.duration_s === 'number' && Number.isFinite(r.duration_s) ? r.duration_s : undefined,
    message: typeof r.message === 'string' ? r.message : undefined,
    image_digest: typeof r.image_digest === 'string' ? r.image_digest : undefined,
    recorded_at: String(r.recorded_at ?? r.ingested_at ?? new Date().toISOString()),
    ingested_at: typeof r.ingested_at === 'string' ? r.ingested_at : undefined,
    checks: normalizeChecks(checks),
    limits: normalizeLimits(limits),
  };
}

function parseResultTimestampMs(raw?: string | null): number {
  if (!raw) return 0;
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)
    ? raw
    : `${raw.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? 0 : ms;
}

export function compareResultsNewestFirst(
  a: RobolabResultRecord,
  b: RobolabResultRecord,
): number {
  const timeDiff = parseResultTimestampMs(b.recorded_at) - parseResultTimestampMs(a.recorded_at);
  if (timeDiff !== 0) return timeDiff;
  return b.attempt - a.attempt;
}

export function createRobolabApi(apiFetch: ApiFetchFn) {
  return {
    async getHealthz(): Promise<{ download_work_enabled?: boolean } | null> {
      try {
        const res = await apiFetch('/api/v1/robolab/healthz');
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as {
          download_work_enabled?: boolean;
        } | null;
      } catch {
        return null;
      }
    },

    async getCurrentSession(assignmentId: number | null): Promise<RobolabSessionInfo | null> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/sessions/current', { assignment_id: assignmentId }),
      );
      if (res.status === 404) return null;
      return readJsonOrThrow<RobolabSessionInfo>(res, 'Could not check active robotics seat.');
    },

    async startSession(
      moduleCode: RobolabModuleCode,
      assignmentId: number | null,
    ): Promise<RobolabSessionInfo> {
      const res = await apiFetch('/api/v1/robolab/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          module_id: moduleCode,
          assignment_id: assignmentId,
        }),
      });
      return readJsonOrThrow<RobolabSessionInfo>(res, `Could not launch seat ${moduleCode}.`);
    },

    async stopSession(assignmentId: number | null): Promise<{ status: string }> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/sessions/current', { assignment_id: assignmentId }),
        { method: 'DELETE' },
      );
      return readJsonOrThrow<{ status: string }>(res, 'Could not stop robotics seat.');
    },

    async freezeSession(assignmentId: number | null): Promise<RobolabSessionInfo> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/sessions/current/freeze', { assignment_id: assignmentId }),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignment_id: assignmentId }),
        },
      );
      return readJsonOrThrow<RobolabSessionInfo>(res, 'Could not pause seat for break.');
    },

    async thawSession(assignmentId: number | null): Promise<RobolabSessionInfo> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/sessions/current/thaw', { assignment_id: assignmentId }),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignment_id: assignmentId }),
        },
      );
      return readJsonOrThrow<RobolabSessionInfo>(res, 'Could not wake Kavach-3 seat.');
    },

    async pingActivity(assignmentId: number | null): Promise<void> {
      await apiFetch(
        withQuery('/api/v1/robolab/sessions/current/activity', { assignment_id: assignmentId }),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignment_id: assignmentId }),
        },
      );
    },

    async syncResults(assignmentId: number | null): Promise<RobolabSyncResultsResponse> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/sessions/current/sync-results', { assignment_id: assignmentId }),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignment_id: assignmentId }),
        },
      );
      const data = await readJsonOrThrow<Record<string, unknown>>(
        res,
        'Could not sync graded results.',
      );
      const rawResults = Array.isArray(data.results) ? data.results : [];
      const normalized = rawResults
        .map(normalizeResultRecord)
        .filter((item): item is RobolabResultRecord => item !== null);
      const passed = Array.isArray(data.passed_modules)
        ? data.passed_modules.map((m) => normalizeRobolabModuleCode(String(m)))
        : undefined;
      return {
        fetched: typeof data.fetched === 'number' ? data.fetched : undefined,
        inserted: typeof data.inserted === 'number' ? data.inserted : undefined,
        duplicates: typeof data.duplicates === 'number' ? data.duplicates : undefined,
        invalid: typeof data.invalid === 'number' ? data.invalid : undefined,
        acked: Array.isArray(data.acked) ? data.acked.map(String) : undefined,
        results: normalized,
        passed_modules: passed,
        latest: normalizeResultRecord(data.latest),
      };
    },

    async getResults(
      assignmentId: number | null,
      lab?: RobolabModuleCode,
    ): Promise<RobolabResultsResponse> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/results', {
          assignment_id: assignmentId,
          lab,
        }),
      );
      const data = await readJsonOrThrow<Record<string, unknown>>(
        res,
        'Could not load graded attempts.',
      );
      const rawList = Array.isArray(data.results)
        ? data.results
        : Array.isArray(data)
          ? data
          : [];
      const results = rawList
        .map(normalizeResultRecord)
        .filter((item): item is RobolabResultRecord => item !== null);
      const passed = Array.isArray(data.passed_modules)
        ? data.passed_modules.map((m) => normalizeRobolabModuleCode(String(m)))
        : Array.from(new Set(results.filter((r) => r.passed).map((r) => String(r.lab))));
      return {
        results,
        passed_modules: passed,
        best_scores:
          data.best_scores && typeof data.best_scores === 'object'
            ? (data.best_scores as Record<string, number>)
            : undefined,
      };
    },

    async mintWsTicket(
      scope: 'foxglove' | 'terminal',
      assignmentId: number | null,
    ): Promise<RobolabWsTicketResponse> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/ws-ticket', { assignment_id: assignmentId }),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scope, assignment_id: assignmentId }),
        },
      );
      return readJsonOrThrow<RobolabWsTicketResponse>(
        res,
        `Could not open ${scope} stream ticket.`,
      );
    },

    async getPreferences(): Promise<RobolabPreferences> {
      const res = await apiFetch('/api/v1/robolab/preferences');
      const data = await readJsonOrThrow<Record<string, unknown>>(
        res,
        'Could not read workspace preferences.',
      );
      return {
        tour_seen: Boolean(data.tour_seen),
        intro_seen: Boolean(data.intro_seen ?? data.cold_open_seen),
        layout_preset:
          typeof data.layout_preset === 'string' ? data.layout_preset.trim() : '',
        notes_text: typeof data.notes_text === 'string' ? data.notes_text : '',
      };
    },

    async savePreferences(prefs: Partial<RobolabPreferences>): Promise<RobolabPreferences> {
      const res = await apiFetch('/api/v1/robolab/preferences', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prefs),
      });
      const data = await readJsonOrThrow<Record<string, unknown>>(
        res,
        'Could not save workspace preferences.',
      );
      return {
        tour_seen: Boolean(data.tour_seen),
        intro_seen: Boolean(data.intro_seen ?? data.cold_open_seen),
        layout_preset:
          typeof data.layout_preset === 'string' ? data.layout_preset.trim() : '',
        notes_text: typeof data.notes_text === 'string' ? data.notes_text : '',
      };
    },

    foxgloveWebSocketUrl(ticket: string, assignmentId: number | null): string {
      return robolabWebSocketUrl(
        withQuery('/api/v1/robolab/proxy/ws/foxglove', {
          ticket,
          assignment_id: assignmentId,
        }),
      );
    },

    terminalWebSocketUrl(ticket: string, assignmentId: number | null): string {
      return robolabWebSocketUrl(
        withQuery('/api/v1/robolab/proxy/ws/terminal', {
          ticket,
          assignment_id: assignmentId,
        }),
      );
    },

    downloadWorkUrl(assignmentId: number | null): string {
      return apiUrl(
        withQuery('/api/v1/robolab/sessions/current/download-work', {
          assignment_id: assignmentId,
        }),
      );
    },

    async downloadWorkArchive(
      assignmentId: number | null,
      labCode: RobolabModuleCode,
    ): Promise<{ blob: Blob; filename: string }> {
      const res = await apiFetch(
        withQuery('/api/v1/robolab/sessions/current/download-work', {
          assignment_id: assignmentId,
        }),
      );
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new RobolabApiError(
          parseApiErrorMessage(data, 'Could not download workspace archive.'),
          res.status,
        );
      }
      const disp = res.headers.get('Content-Disposition') ?? '';
      const fnMatch = disp.match(/filename="?([A-Za-z0-9_.-]+\.tar\.gz)"?/i);
      const filename = fnMatch ? fnMatch[1] : `robolab-${labCode}-work.tar.gz`;
      const blob = await res.blob();
      return { blob, filename };
    },
  };
}
