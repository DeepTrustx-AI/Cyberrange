import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import ts from 'typescript';

const source = await readFile(new URL('../src/context/authStorage.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
});
const { keepRefreshTokenInStorage, noteSignedInUser, LAST_USER_KEY } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

function memoryStore() {
  const data = new Map();
  return {
    data,
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
  };
}

test('the live site (https) never keeps the refresh token in browser storage', () => {
  assert.equal(keepRefreshTokenInStorage('https:'), false);
  assert.equal(keepRefreshTokenInStorage('http:'), true);
});

test('the same person signing in again keeps their drafts', () => {
  const store = memoryStore();
  let cleared = 0;
  noteSignedInUser('student@college.edu', store, () => { cleared += 1; });
  noteSignedInUser('student@college.edu', store, () => { cleared += 1; });
  assert.equal(cleared, 0);
});

test('a different person signing in on the same browser clears the drafts', () => {
  const store = memoryStore();
  let cleared = 0;
  noteSignedInUser('first@college.edu', store, () => { cleared += 1; });
  noteSignedInUser('second@college.edu', store, () => { cleared += 1; });
  assert.equal(cleared, 1);
});

test('the marker does not store the email address', () => {
  const store = memoryStore();
  noteSignedInUser('student@college.edu', store, () => {});
  assert.ok(!store.data.get(LAST_USER_KEY).includes('@'));
});

test('blocked storage never throws', () => {
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.doesNotThrow(() => noteSignedInUser('a@b.c', blocked, () => {}));
});

test('AuthContext keeps drafts when a session runs out and clears them on sign-out', async () => {
  const auth = await readFile(new URL('../src/context/AuthContext.tsx', import.meta.url), 'utf8');
  const expiredSlice = auth.slice(auth.indexOf("response.status === 401 && url.includes('/auth/me')"), auth.indexOf('const publicPaths'));
  assert.ok(!expiredSlice.includes('clearLabLocalStorage'), 'an expired session must not delete drafts');
  const logoutSlice = auth.slice(auth.indexOf('const logout ='), auth.indexOf('const apiFetch ='));
  assert.ok(logoutSlice.includes('clearLabLocalStorage') && logoutSlice.includes('LAST_USER_KEY'));
  assert.ok(!/safeSetItem\(REFRESH_TOKEN_KEY/.test(auth.replace(/function storeRefreshToken[\s\S]*?\n}\n/, '')),
    'refresh tokens are only written through storeRefreshToken');
});
