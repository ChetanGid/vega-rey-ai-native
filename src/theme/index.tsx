import { createContext, type ReactNode } from "react";
import { Platform } from "react-native";
import * as Updates from "expo-updates";
import { storage } from "../lib/storage";
import { savedTheme, theme, THEME_KEY, type Theme, type ThemeName } from "./tokens";

/**
 * The palette is chosen at launch, not at render.
 *
 * Paper & Oxblood does not invert — the dark ground has its own palette in
 * tokens.ts, measured rather than flipped. What it cannot have is a live
 * switch: 74 files build their style objects at module scope from `colors`,
 * and a StyleSheet made at import does not change because a context did. A
 * swap that re-rendered would repaint the inline styles and leave every
 * StyleSheet behind — half a screen in each theme, which is worse than
 * either.
 *
 * So the switch writes the choice and reloads. On web that is instant; on a
 * phone expo-updates reloads the JS bundle, which takes about a second and
 * keeps the query cache (it is persisted to disk). If neither is available
 * the setting still takes, and the caller is told to reopen the app.
 */
const ThemeContext = createContext<Theme>(theme);

export function ThemeProvider({ children }: { children: ReactNode }) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}


/**
 * Write the choice and restart into it.
 *
 * Returns true when the app is reloading, false when the caller has to ask
 * the person to reopen it. Choosing what is already chosen does nothing —
 * there is no reason to restart an app to keep it the same.
 */
export async function applyTheme(name: ThemeName): Promise<boolean> {
  if (name === savedTheme()) return true;
  storage.set(THEME_KEY, name);

  if (Platform.OS === "web") {
    if (typeof location !== "undefined") {
      location.reload();
      return true;
    }
    return false;
  }
  try {
    await Updates.reloadAsync();
    return true;
  } catch {
    /* Reload is unavailable in some runtimes. The setting is already
       written, so the next launch is correct either way. */
    return false;
  }
}

// theme itself comes through this re-export, so it is not listed twice.
export * from "./tokens";
