import { Appearance, Platform } from "react-native";
import { storage } from "../lib/storage";

/**
 * Paper & Oxblood — the palette the design boards are drawn in.
 *
 * Deliberately flat: no shadows, hairline rules instead of cards, radii of 2
 * and 3 rather than the 12–16 a default RN app lands on. The look depends on
 * those restraints, so they are tokens, not inline values.
 */
export const light = {
  bg: "#f6f1e8",
  surface: "#fffcf6",
  line: "#ded3c0",
  ink: "#1d1714",
  muted: "#6b6056",
  dim: "#a79c8e",
  accent: "#7a1f24",
  accentInk: "#fff9f2",
  wash: "#efe0dc",
  ok: "#3d6b3f",
  okWash: "#e8efe8",
  warn: "#8d5a10",
  warnWash: "#f6eedd",
  danger: "#7a1f24",
  scrim: "rgba(29, 23, 20, 0.44)",
} as const;

/**
 * Ink & Oxblood — the dark ground.
 *
 * Not an inversion. Oxblood (#7a1f24) on a dark ground reads as dried
 * rust and, measured, carries 2.4:1 against this background — unreadable.
 * So the accent is its lighter sibling, #c9666c, which keeps the hue and
 * measures 4.97:1 on the background and 4.65:1 on a surface. The text that
 * sits *on* the accent flips with it: light text on #c9666c is only 3.6:1,
 * dark text is 4.92:1, so accentInk goes near-black. Every value below was
 * checked against both grounds rather than picked by eye.
 *
 * The ground is warm, not neutral: a pure grey behind this type reads as a
 * different product. #16120f is the ink's own hue taken to near-black.
 */
export const dark = {
  bg: "#16120f",
  surface: "#1e1915",
  line: "#39302a",
  ink: "#f3ece1", // 15.9 on bg
  muted: "#b5a897", // 8.0 on bg
  dim: "#8d8173", // 4.8 on bg — lifted from the light theme's dim, which is
  // deliberately recessive at 2.4 and would vanish here
  /* #c9666c was the first pick — 5.0 on the background — but the accent is
     also printed *on* the wash below (the pill that says PENDING), and there
     it fell to 4.1. Darkening the wash to fix that made it indistinguishable
     from the background, so the accent moved one step lighter instead. It is
     a shade pinker than oxblood; it is also legible everywhere it is used. */
  accent: "#d4797e", // 6.1 on bg, 5.7 on surface, 4.8 on wash
  accentInk: "#1a1210", // 6.0 on the accent
  wash: "#332422", // the accent's ground: bar tracks, chips, quiet blocks
  ok: "#6fae72", // 7.1 on bg
  okWash: "#1d281e", // ok reads 5.8 on it
  warn: "#d79f46", // 7.9 on bg
  warnWash: "#2b2416", // warn reads 6.5 on it
  danger: "#d4797e",
  scrim: "rgba(0, 0, 0, 0.62)",
} as const;

export type ThemeName = "light" | "dark" | "system";
/* The two palettes are `as const`, so each has its own literal types and
   neither is assignable to the other. The shared shape is the key set with
   plain strings. */
export type Palette = { readonly [K in keyof typeof light]: string };

export const THEME_KEY = "vega.theme";

/** What was chosen, or "system" if nothing has been. */
export function savedTheme(): ThemeName {
  const v = storage.get(THEME_KEY);
  return v === "light" || v === "dark" ? v : "system";
}

/** The one actually in force: "system" resolved against the phone. */
export function resolveTheme(name: ThemeName = savedTheme()): "light" | "dark" {
  if (name !== "system") return name;
  return Appearance.getColorScheme() === "dark" ? "dark" : "light";
}

/* Read once, at import.
 *
 * Everything below — and the 70-odd style objects across the app that are
 * built from it — is evaluated when its module first loads, so the palette
 * has to be settled before any of that runs. That is also why switching
 * themes reloads the app rather than re-rendering it: a StyleSheet built at
 * import cannot be rebuilt by a state change, and pretending otherwise
 * would leave half the screen in the old colours. storage.get is
 * synchronous (expo-sqlite/kv-store), which is what makes this possible at
 * module scope. */
export const scheme = resolveTheme();
export const isDark = scheme === "dark";
export const colors: Palette = isDark ? dark : light;

export const radius = { card: 2, button: 3, pill: 999 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** One hairline, not a 1px line scaled by density. */
export const hairline = Platform.select({ ios: 0.5, default: 1 }) as number;

export const fonts = {
  display: "Fraunces_600SemiBold",
  displayMedium: "Fraunces_500Medium",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodySemi: "Inter_600SemiBold",
  bodyBold: "Inter_700Bold",
  mono: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) as string,
} as const;

export const type = {
  h1: { fontFamily: fonts.display, fontSize: 28, lineHeight: 34, color: colors.ink },
  h2: { fontFamily: fonts.display, fontSize: 21, lineHeight: 27, color: colors.ink },
  h3: { fontFamily: fonts.bodySemi, fontSize: 16, lineHeight: 22, color: colors.ink },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.ink },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  label: {
    fontFamily: fonts.bodySemi,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
    textTransform: "uppercase" as const,
    /* `muted`, not `dim`. dim is 2.40 on the page and 2.10 on the wash — a
       deliberate recession that works for a hairline or a decorative mark and
       fails for text. This is the style on nearly every section heading in
       the app, and a heading is read. muted is 5.44 on the page, 5.97 on a
       card and 4.77 on the wash, so it clears AA at this weight everywhere it
       is printed. */
    color: colors.muted,
  },
  mono: { fontFamily: fonts.mono, fontSize: 13, lineHeight: 18, color: colors.muted },
} as const;

export const theme = { colors, radius, space, hairline, fonts, type } as const;
export type Theme = typeof theme;
