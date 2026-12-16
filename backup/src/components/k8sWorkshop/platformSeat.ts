import type { SeatClient, SeatStatus } from './client';

// The Kubernetes Workshop on CyberRange: one lab, `kubernetes-workshop`, whose 24 labs
// are its modules. Which modules a learner has passed comes from the platform's
// completion ledger. Starting a learner's own seat from the site is not built yet
// (the backend has no seat session endpoints), so the calls that need a seat say so
// instead of pretending.

type ApiFetch = (path: string, options?: RequestInit) => Promise<Response>;

const BASE = '/api/v1/kubernetes-workshop';
const NOT_YET = 'Starting the Kubernetes Workshop from CyberRange is not available yet.';

const scoped = (path: string, assignmentId: number | null) =>
  assignmentId ? `${path}?assignment_id=${assignmentId}` : path;

export function platformSeat(apiFetch: ApiFetch, assignmentId: number | null): SeatClient {
  const notYet = () => Promise.reject(new Error(NOT_YET));
  return {
    async status(): Promise<SeatStatus> {
      const res = await apiFetch(scoped(`${BASE}/progress`, assignmentId));
      if (res.status === 503) return { state: 'failed', passed: [], detail: 'The Kubernetes Workshop is not switched on yet.' };
      if (!res.ok) throw new Error(`The lab's progress did not load (${res.status}).`);
      const data = (await res.json()) as { solved?: unknown };
      const passed = Array.isArray(data.solved) ? data.solved.filter((id): id is string => typeof id === 'string') : [];
      return { state: 'off', passed };
    },
    start: notYet,
    stop: async () => {},
    check: notYet,
    readFile: notYet,
    writeFile: notYet,
    openTerminal: (_size, events) => {
      events.onClose();
      return { send() {}, resize() {}, close() {} };
    },
  };
}
