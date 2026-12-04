// Small sign-in storage rules, kept apart from AuthContext so they can be tested in Node.

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

export const LAST_USER_KEY = 'cr-last-user';

// On the live site (https) the server keeps the refresh token in a cookie that page
// scripts cannot read, so it is never copied into localStorage there. Local and test
// setups run over plain http, where that secure cookie cannot exist, so they keep a copy.
export function keepRefreshTokenInStorage(protocol: string): boolean {
  return protocol !== 'https:';
}

// A short hash, so the marker does not leave the last user's email in the browser.
export function hashSub(sub: string): string {
  let h = 2166136261;
  for (let i = 0; i < sub.length; i++) {
    h ^= sub.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

// Lab drafts are kept when a session simply runs out, so nobody loses work to an expired
// sign-in. They are removed on a real sign-out, or when a different person signs in on
// this browser, which is checked here against the last signed-in user.
export function noteSignedInUser(sub: string | null, store: KeyValueStore, clearDrafts: () => void): void {
  if (!sub) return;
  try {
    const marker = hashSub(sub);
    const previous = store.getItem(LAST_USER_KEY);
    if (previous && previous !== marker) clearDrafts();
    store.setItem(LAST_USER_KEY, marker);
  } catch {
    // Storage blocked: nothing to compare against.
  }
}
