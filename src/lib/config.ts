import Constants from "expo-constants";

/**
 * Where the Vega Rey API lives.
 *
 * The web app never needed this: next.config.ts rewrites /api/* to the backend,
 * so every call was relative. A phone has no dev server in front of it, so the
 * host has to be explicit — and it must not be "localhost", which on a device
 * means the device itself.
 *
 * Order, first usable wins:
 *   1. EXPO_PUBLIC_API_URL        an explicit override, for staging and builds
 *   2. the machine serving the bundle, on API_PORT
 *                                 so a phone on the same Wi-Fi finds your laptop
 *   3. app.json extra.apiBaseUrl  a configured fallback
 *   4. http://localhost:API_PORT  simulators only
 *
 * 2 comes before 3 on purpose. An earlier version had them the other way round,
 * and because app.json carries localhost, every request from a real device went
 * to the device and failed with "No connection".
 */
const API_PORT = 5100;

/** Blank env vars and blank JSON fields count as unset. `??` alone does not do
 *  this: "" is not nullish, so an empty EXPO_PUBLIC_API_URL would win and leave
 *  every request pointed at a relative path that React Native cannot resolve. */
const usable = (v: string | undefined | null) => {
  const s = v?.trim();
  return s && s.length > 0 ? s.replace(/\/+$/, "") : null;
};

/** The host Metro is served from — your laptop, as the phone sees it. */
function devHost(): string | null {
  const hostUri = Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost ?? null;
  const host = hostUri?.split(":")[0]?.trim();
  if (!host || host === "localhost" || host === "127.0.0.1") return null;
  return `http://${host}:${API_PORT}`;
}

const extra = (Constants.expoConfig?.extra ?? {}) as { apiBaseUrl?: string };

export const API_BASE =
  usable(process.env.EXPO_PUBLIC_API_URL) ??
  devHost() ??
  usable(extra.apiBaseUrl) ??
  `http://localhost:${API_PORT}`;

/** Every endpoint in api.ts is relative to this. */
export const API_ROOT = `${API_BASE}/api/v1`;

/** Which rule won, so "No connection" is one glance to diagnose rather than a guess. */
export const API_SOURCE = usable(process.env.EXPO_PUBLIC_API_URL)
  ? "EXPO_PUBLIC_API_URL"
  : devHost()
    ? "the machine serving the bundle"
    : usable(extra.apiBaseUrl)
      ? "app.json extra.apiBaseUrl"
      : "localhost fallback";

if (__DEV__) console.log(`[vega] API ${API_BASE}  (from ${API_SOURCE})`);
