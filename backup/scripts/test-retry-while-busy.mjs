import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/lib/retryWhileBusy.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { retryWhileBusy } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

const noWait = [0, 0, 0, 0];

function server(statuses) {
  const seen = [];
  return {
    seen,
    request: async () => {
      const next = statuses[Math.min(seen.length, statuses.length - 1)];
      seen.push(next);
      if (next === 'down') throw new TypeError('Failed to fetch');
      return new Response(null, { status: next });
    },
  };
}

test('a busy server is asked again until it answers', async () => {
  const s = server([503, 503, 200]);
  const response = await retryWhileBusy(s.request, () => true, noWait);
  assert.equal(response.status, 200);
  assert.deepEqual(s.seen, [503, 503, 200]);
});

test('an unreachable server is asked again until it answers', async () => {
  const s = server(['down', 'down', 200]);
  const response = await retryWhileBusy(s.request, () => true, noWait);
  assert.equal(response.status, 200);
});

test('a signed-out answer is returned at once so the sign-in page still opens', async () => {
  const s = server([401, 200]);
  const response = await retryWhileBusy(s.request, () => true, noWait);
  assert.equal(response.status, 401);
  assert.equal(s.seen.length, 1);
});

test('it gives up after the last wait and returns the busy answer', async () => {
  const s = server([503]);
  const response = await retryWhileBusy(s.request, () => true, noWait);
  assert.equal(response.status, 503);
  assert.equal(s.seen.length, 5);
});

test('it stops asking once the answer is no longer wanted', async () => {
  const s = server([503, 200]);
  const response = await retryWhileBusy(s.request, () => false, noWait);
  assert.equal(response.status, 503);
  assert.equal(s.seen.length, 1);
});

test('the default waits add up to about fifteen seconds', async () => {
  const { SESSION_CHECK_RETRY_MS } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  assert.equal(SESSION_CHECK_RETRY_MS.reduce((a, b) => a + b, 0), 15000);
});

test('a request that never answers is cut off and asked again', async () => {
  let calls = 0;
  const request = (signal) => {
    calls += 1;
    if (calls === 1) {
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }
    return Promise.resolve(new Response(null, { status: 200 }));
  };
  const response = await retryWhileBusy(request, () => true, noWait, 20);
  assert.equal(response.status, 200);
  assert.equal(calls, 2);
});

test('the default wait for one answer is ten seconds', async () => {
  const { SESSION_CHECK_TIMEOUT_MS } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  assert.equal(SESSION_CHECK_TIMEOUT_MS, 10000);
});
