/**
 * Web build of the key-value store.
 *
 * Metro picks this file over storage.ts when the platform is web. It exists
 * because expo-sqlite on web runs on wa-sqlite in a worker, which needs WASM
 * wiring in metro.config.js and COOP/COEP headers on the server — a lot of
 * machinery for a browser preview. localStorage has exactly the synchronous
 * shape the rest of the app expects.
 *
 * Web is a convenience target for looking at screens in a browser. The phone
 * is the real one: see storage.ts.
 */
class WebStorage {
  constructor(private readonly prefix: string) {}
  private k(key: string) {
    return `${this.prefix}:${key}`;
  }
  getItemSync(key: string): string | null {
    try {
      return globalThis.localStorage?.getItem(this.k(key)) ?? null;
    } catch {
      return null;
    }
  }
  setItemSync(key: string, value: string): void {
    try {
      globalThis.localStorage?.setItem(this.k(key), value);
    } catch {
      /* private browsing, or quota: treat the store as absent */
    }
  }
  removeItemSync(key: string): boolean {
    try {
      globalThis.localStorage?.removeItem(this.k(key));
      return true;
    } catch {
      return false;
    }
  }
}

export const kv = new WebStorage("vega-rey");
export const cacheKv = new WebStorage("vega-rey-query");

export const storage = {
  get: (key: string) => kv.getItemSync(key),
  set: (key: string, value: string) => kv.setItemSync(key, value),
  remove: (key: string) => kv.removeItemSync(key),
};

export const getFlag = (key: string) => kv.getItemSync(key) === "true";
export const setFlag = (key: string, on: boolean) => kv.setItemSync(key, on ? "true" : "false");
