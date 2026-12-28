import { SQLiteStorage } from "expo-sqlite/kv-store";

/**
 * Small, synchronous key-value store. Two buckets, so clearing the query cache
 * does not take the user's settings with it.
 *
 * This was react-native-mmkv, which is faster. MMKV v4 is a Nitro module: it
 * needs native code compiled into the app, so it throws on launch in Expo Go
 * ("Failed to get NitroModules"). expo-sqlite ships inside Expo Go and exposes
 * the same synchronous shape, so the app runs on a phone today with no dev
 * build and no Android SDK.
 *
 * Nothing here is performance-critical — three settings values and one cache
 * blob written on a debounce. If that changes, MMKV is a drop-in swap back
 * once there is a dev build to run it in.
 */
export const kv = new SQLiteStorage("vega-rey");

/** Backing store for the react-query persister. */
export const cacheKv = new SQLiteStorage("vega-rey-query");

export const storage = {
  get: (key: string) => kv.getItemSync(key),
  set: (key: string, value: string) => kv.setItemSync(key, value),
  remove: (key: string) => kv.removeItemSync(key),
};

/** MMKV had typed getters; SQLite stores strings, so booleans are encoded here. */
export const getFlag = (key: string) => kv.getItemSync(key) === "true";
export const setFlag = (key: string, on: boolean) => kv.setItemSync(key, on ? "true" : "false");
