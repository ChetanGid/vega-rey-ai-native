/**
 * "It worked" — said once, in one place.
 *
 * Measured before this existed: of eleven sheets that create or change
 * something, nine closed with no confirmation at all. The list behind them
 * refetches, so the thing really is there — but on a phone the list is
 * usually scrolled somewhere else and the new row lands off screen. What
 * the person sees is a sheet closing and nothing happening, which is also
 * exactly what a silent failure looks like.
 *
 * So: one bar, mounted once at the root, above every screen and every tab
 * bar. Three shapes, in order of how much the server will let us promise:
 *
 *   say("Task given to Priya")                        — it happened
 *   say("Task given", { undo: () => api.delete(id) }) — and it can be taken back
 *   say("Proposal sent", { action: { label: "Open", onPress } })
 *                                                     — it cannot, so offer
 *                                                       the next useful thing
 *
 * Undo is offered only where the server really has an inverse. A bar that
 * says Undo and then fails is worse than no bar, so the three shapes are
 * deliberately not interchangeable: an action link is the honest fallback.
 *
 * Nothing here is persisted and nothing here is queued. A flash is about the
 * tap that just happened; if the app restarts, it is gone, which is right.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { colors, radius, space, type as t } from "../theme";

type Action = { label: string; onPress: () => void };

export type FlashOptions = {
  /** Runs when Undo is pressed. Resolve to undo it; throw to say it could not be. */
  undo?: () => Promise<unknown>;
  /** Shown when there is no undo — usually "Open". */
  action?: Action;
  /** How long the bar stays. Longer when there is something to decide. */
  seconds?: number;
};

type Flash = { id: number; message: string } & FlashOptions;

const Ctx = createContext<(message: string, options?: FlashOptions) => void>(() => {});

/** say("Saved") from anywhere under the provider. */
export function useFlash() {
  return useContext(Ctx);
}

export function FlashProvider({ children }: { children: React.ReactNode }) {
  const [flash, setFlash] = useState<Flash | null>(null);
  const next = useRef(0);

  /* Stable across renders so the sheets can call it from inside a mutation's
     onSuccess without that callback changing identity every render. */
  const say = useCallback((message: string, options?: FlashOptions) => {
    next.current += 1;
    setFlash({ id: next.current, message, ...options });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, []);

  const value = useMemo(() => say, [say]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {flash ? <Bar key={flash.id} flash={flash} onDone={() => setFlash(null)} /> : null}
    </Ctx.Provider>
  );
}

function Bar({ flash, onDone }: { flash: Flash; onDone: () => void }) {
  /* 96 was measured against the tab bar, which itself grows by the
   * navigation inset on an edge-to-edge Android screen. Add the same inset
   * so the bar keeps its distance instead of landing on the tabs. */
  const insets = useSafeAreaInsets();
  const hasUndo = !!flash.undo;
  const [state, setState] = useState<"waiting" | "working" | "undone" | "failed">("waiting");
  const [left, setLeft] = useState(flash.seconds ?? (hasUndo ? 7 : 4));

  useEffect(() => {
    if (state !== "waiting") return;
    if (left <= 0) {
      onDone();
      return;
    }
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left, state, onDone]);

  const press = () => {
    if (!flash.undo) return;
    setState("working");
    void Haptics.selectionAsync();
    flash
      .undo()
      .then(() => {
        setState("undone");
        setTimeout(onDone, 1800);
      })
      .catch(() => {
        setState("failed");
        setTimeout(onDone, 2600);
      });
  };

  const text =
    state === "undone"
      ? "Taken back."
      : state === "failed"
        ? "Could not take that back — open it and change it there."
        : state === "working"
          ? "Taking it back…"
          : flash.message;

  return (
    <View style={[s.bar, { bottom: 96 + insets.bottom }]} pointerEvents="box-none" accessibilityLiveRegion="polite">
      <Text style={[t.small, { color: colors.accentInk, flex: 1 }]} numberOfLines={2}>
        {text}
      </Text>
      {state !== "waiting" ? null : hasUndo ? (
        <Pressable onPress={press} hitSlop={12} accessibilityRole="button" accessibilityLabel="Undo">
          <Text style={[t.small, { color: colors.accentInk, fontFamily: "Inter_600SemiBold" }]}>Undo {left}</Text>
        </Pressable>
      ) : flash.action ? (
        <Pressable
          onPress={() => {
            flash.action?.onPress();
            onDone();
          }}
          hitSlop={12}
          accessibilityRole="button"
        >
          <Text style={[t.small, { color: colors.accentInk, fontFamily: "Inter_600SemiBold" }]}>
            {flash.action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    position: "absolute",
    /* Clear of the tab bar on the five tab screens, and of the gesture bar
       everywhere else. One number, because the bar is mounted once and does
       not know which kind of screen is under it, plus the navigation inset
       the component adds at render. */
    bottom: 96,
    left: space.lg,
    right: space.lg,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: colors.ink,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: radius.button,
  },
});
