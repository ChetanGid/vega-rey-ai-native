/* Web stand-in for the keychain.
 *
 * A browser has no keychain, so the token goes in localStorage. That is NOT
 * equivalent — any script on the origin can read it. The web build exists so
 * screens can be developed without a phone attached; it is not a shipping
 * target. If it ever becomes one, this must move to an httpOnly cookie, the
 * way the Next.js client already does it. */
const read = (key: string): string | null => {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

export const secure = {
  get: (key: string) => Promise.resolve(read(key)),
  set: (key: string, value: string) => {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      /* private mode, or storage full — the session simply will not survive a reload */
    }
    return Promise.resolve();
  },
  remove: (key: string) => {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      /* nothing to undo */
    }
    return Promise.resolve();
  },
};
