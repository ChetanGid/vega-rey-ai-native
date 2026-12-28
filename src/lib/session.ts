/**
 * The token, held outside React.
 *
 * api.ts is a plain module: it has no hooks and no access to context, but every
 * request needs the bearer token and the caller's time zone. On the web the
 * browser solved this with an httpOnly cookie that it attached by itself. Here
 * AuthProvider writes into this module, and call() reads it.
 */
type Session = { token: string | null; employeId: string | null };

let current: Session = { token: null, employeId: null };

export const getSession = () => current;
export const setSession = (next: Session) => { current = next; };
export const clearSession = () => { current = { token: null, employeId: null }; };

/** Called when the API answers 401, so the app can drop to the sign-in screen. */
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => { onUnauthorized = fn; };
export const reportUnauthorized = () => onUnauthorized?.();
