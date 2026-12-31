import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { UndoBar, useUnderTabs } from "./ui";
import { api, OPEN_STATUSES } from "../lib/api";
import { notifyRequestDone } from "../lib/notify";
import { keys } from "../lib/query";
import { colors, space, type as t } from "../theme";

/* Workflow 1, steps 3 and 4 — the five-second undo, then the outcome.
 *
 * Two things the boards get wrong, corrected here rather than drawn over:
 *
 * 1. Undo is not a retraction. POST /conversations/:id/requests/:rid/stop
 *    answers {stopping: true} and nothing more — it is an acknowledgement that
 *    the stop was asked for, not that it happened. Measured: a short question
 *    finished in 253 ms, so by the time a thumb reaches Undo the answer is
 *    usually already written. So the bar waits for the request's real status
 *    and says which it was: stopped, or too late.
 *
 * 2. The push does not exist. See notifyRequestDone. The bar is therefore the
 *    guaranteed path for step 4 and the notification is a bonus; the latency
 *    and token count in both are the server's own numbers, read back from the
 *    request once it settles. */
export function SentBar({
  requestId,
  conversationId,
  requestRef,
  onDismiss,
}: {
  requestId: string;
  conversationId: string;
  requestRef?: string;
  onDismiss: () => void;
}) {
  const qc = useQueryClient();
  /* Absolutely positioned, so Screen's bottom padding does not lift it.
   * Today this bar only appears on the Requests tab, where the tab bar
   * already holds the inset, but it reads the flag rather than assume. */
  const insets = useSafeAreaInsets();
  const underTabs = useUnderTabs();
  const [phase, setPhase] = useState<"undo" | "watching">("undo");
  /* A ref, not state: telling you once is a fact about this component's life,
     not something the screen is drawn from, and writing it as state would put
     a render between the request settling and the notification going out. */
  const told = useRef(false);

  // Only once the undo window has closed, so a poll cannot race the stop.
  const q = useQuery({
    queryKey: keys.request(requestId),
    queryFn: () => api.request(requestId),
    enabled: phase === "watching",
    refetchInterval: (query) => {
      const s = query.state.data?.request.status;
      return s && !OPEN_STATUSES.includes(s) ? false : 1500;
    },
  });

  const r = q.data?.request;
  const settled = !!r && !OPEN_STATUSES.includes(r.status);

  useEffect(() => {
    if (!settled || told.current || !r) return;
    told.current = true;
    // The row behind the bar is still drawn as Pending: this poll watched the
    // request, not the list it sits in. Refetch it once, here, rather than
    // polling the whole list alongside.
    void qc.invalidateQueries({ queryKey: ["requests"] });
    /* The metrics, and deliberately not the question.
       The board's step 4 quotes it back - "summarise the Northwind status -
       1.4 s" - and on a phone that string is drawn on the lock screen, where
       it is readable by anyone holding the handset and by anyone standing
       behind them. The question is the one part of a request that is actually
       about the business. Latency and a token count give the same signal
       ("is it worth opening?") and give nothing away; the question itself is
       one tap further in, behind the lock. */
    const parts = [r.took, r.tokensTotal ? `${r.tokensTotal.toLocaleString()} tokens` : null].filter(Boolean);
    void notifyRequestDone(
      r.status === "FAILED" ? "Vega Rey could not answer" : "Your request finished",
      parts.join(" · ") || "Tap to read it.",
      /* Where "tap to read it" goes. The conversation, not the request:
         it is where the answer is written, and it is the link the server's
         own outbox uses for every other request event (request.answered,
         .accepted, .failed all link to /chat/:conversationId). */
      `/chat/${conversationId}`,
    );
  }, [settled, r, qc, conversationId]);

  if (phase === "undo") {
    return (
      <UndoBar
        label={requestRef ? `Sent · ${requestRef}` : "Sent"}
        onUndo={async () => {
          await api.stop(conversationId, requestId);
          // stop() only acknowledges. Give the worker a moment, then read the
          // request itself: CANCELLED means it really stopped.
          await new Promise((done) => setTimeout(done, 900));
          try {
            const after = await api.request(requestId);
            return after.request.status === "CANCELLED";
          } catch {
            return false;
          }
        }}
        onDone={() => setPhase("watching")}
      />
    );
  }

  if (!settled) {
    return (
      <View style={[s.bar, { bottom: space.lg + (underTabs ? 0 : insets.bottom) }]}>
        <View style={s.spinner} />
        <Text style={[t.body, { flex: 1, color: colors.accentInk }]} numberOfLines={1}>
          {r?.statusDetail ?? "Working on it"}
        </Text>
      </View>
    );
  }

  const failed = r.status === "FAILED" || r.status === "CANCELLED";
  return (
    <View style={[s.bar, { bottom: space.lg + (underTabs ? 0 : insets.bottom) }]}>
      <Text style={[t.body, { flex: 1, color: colors.accentInk }]} numberOfLines={2}>
        {failed
          ? (r.statusDetail ?? r.statusLabel)
          : [r.took, r.tokensTotal ? `${r.tokensTotal.toLocaleString()} tokens` : null].filter(Boolean).join(" · ") ||
            r.statusLabel}
      </Text>
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => {
          onDismiss();
          router.push({ pathname: "/request/[id]", params: { id: requestId } });
        }}
      >
        <Text style={[t.body, { fontFamily: "Inter_600SemiBold", color: colors.wash }]}>Read it</Text>
      </Pressable>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={onDismiss}>
        <Text style={[t.body, { color: colors.line }]}>Close</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    position: "absolute",
    left: space.lg,
    right: space.lg,
    bottom: space.lg,
    backgroundColor: colors.ink,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
  },
  spinner: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "rgba(255,249,242,0.35)",
    borderTopColor: colors.accentInk,
  },
});
