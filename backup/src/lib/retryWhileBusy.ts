export const SESSION_CHECK_RETRY_MS = [1000, 2000, 4000, 8000];
export const SESSION_CHECK_TIMEOUT_MS = 10000;

const isTransientFailure = (response: Response) => response.status === 429 || response.status >= 500;

async function attempt(request: (signal: AbortSignal) => Promise<Response>, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await request(controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

export async function retryWhileBusy(
  request: (signal: AbortSignal) => Promise<Response>,
  stillWanted: () => boolean = () => true,
  delaysMs: readonly number[] = SESSION_CHECK_RETRY_MS,
  timeoutMs: number = SESSION_CHECK_TIMEOUT_MS,
): Promise<Response> {
  for (let tries = 0; ; tries += 1) {
    const last = tries >= delaysMs.length;
    try {
      const response = await attempt(request, timeoutMs);
      if (!isTransientFailure(response) || last || !stillWanted()) return response;
    } catch (error) {
      if (last || !stillWanted()) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delaysMs[tries]));
  }
}
