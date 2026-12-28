import * as SecureStore from "expo-secure-store";

/* The session token, kept in the device keychain.
 *
 * Kept behind this tiny wrapper for one reason: expo-secure-store has no web
 * implementation and *throws* when called there, so the browser build needs
 * secure.web.ts instead. Metro picks that file automatically on web. */
export const secure = {
  get: (key: string) => SecureStore.getItemAsync(key).catch(() => null),
  set: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  remove: (key: string) => SecureStore.deleteItemAsync(key).catch(() => {}),
};
