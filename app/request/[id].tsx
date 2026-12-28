import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, ErrorState, errorParts, Loading, Pill, Screen, Section } from "../../src/components/ui";
import { AskSheet } from "../../src/components/AskSheet";
import { conversationFor } from "../../src/lib/ask";
import { api, errorText, fmtTime, modelName, OPEN_STATUSES } from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { colors, hairline, space, type as t } from "../../src/theme";

/* Screen 6 — Request detail.
 *
 * Three things, in the order people ask about them: what was said, how it
 * moved through the system, and what it cost. The trace is last because it is
 * the part only an engineer reads. */
export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: keys.request(id), queryFn: () => api.request(id), enabled: !!id });
  const me = useQuery({ queryKey: keys.me, queryFn: () => api.me(), staleTime: 1000 * 60 * 10 });
  const [again, setAgain] = useState<string | null>(null);
  const [sure, setSure] = useState(false);

  /* Workflow 18, step 5 — taking a question back.
   *
   * Only the person who asked can withdraw, and only while the colleague has
   * not answered: the server checks both (`request.employeId !== actor.id` is
   * a 404, a question past answering is REQUEST_NOT_CANCELLABLE). The button
   * is drawn under the same two conditions rather than offered and refused,
   * and the request list is re-read afterwards because the status becomes
   * Cancelled. */
  const withdraw = useMutation({
    mutationFn: () => api.withdraw(id),
    onSuccess: () => {
      setSure(false);
      void qc.invalidateQueries({ queryKey: keys.request(id) });
      void qc.invalidateQueries({ queryKey: ["requests"] });
    },
  });

  const r = q.data?.request;
  const canWithdraw =
    !!r &&
    !!me.data &&
    r.asker?.id === me.data.me.id &&
    r.allocatedTo.kind === "EMPLOYE" &&
    OPEN_STATUSES.includes(r.status);
  // Only for a request this phone sent - see ask.ts. Anything else has no
  // thread we can name, so the button is absent rather than broken.
  const conv = conversationFor(id);

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Request",
          headerBackTitle: "Requests",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />
          }
        >
          <View style={{ padding: space.lg }}>
            <Pill
              label={q.data!.request.statusLabel}
              tone={
                q.data!.request.status === "FAILED"
                  ? "warn"
                  : OPEN_STATUSES.includes(q.data!.request.status)
                    ? "accent"
                    : "ok"
              }
            />
            <Text style={[t.h2, { marginTop: space.md }]}>{q.data!.request.description}</Text>
            <Text style={[t.small, { marginTop: space.xs }]}>
              {[
                q.data!.request.ref,
                q.data!.request.asker?.fullName,
                q.data!.request.allocatedTo.label,
                fmtTime(q.data!.request.sentAt),
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {q.data!.request.statusDetail ? (
              <Text style={[t.small, { marginTop: space.sm, color: colors.accent }]}>
                {q.data!.request.statusDetail}
              </Text>
            ) : null}
          </View>

          {q.data!.messages.length ? (
            <Section label="Conversation">
              {q.data!.messages.map((m) => (
                <View key={m.id} style={s.block}>
                  <Text style={t.label}>
                    {m.senderType === "USER" ? "Asked" : (m.senderName ?? modelName(m.aiModel) ?? "Vega")}
                  </Text>
                  <Text style={[t.body, { marginTop: space.xs }]}>{m.body}</Text>
                  <Text style={[t.label, { marginTop: space.xs }]}>{fmtTime(m.createdAt)}</Text>
                </View>
              ))}
            </Section>
          ) : null}

          {q.data!.timeline.length ? (
            <Section label="What happened">
              {q.data!.timeline.map((step, i) => (
                <View key={`${step.at}-${i}`} style={s.block}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md }}>
                    <Text style={[t.h3, { flex: 1 }]}>{step.label}</Text>
                    <Text style={t.label}>{fmtTime(step.at)}</Text>
                  </View>
                  {step.by ? <Text style={[t.small, { marginTop: 2 }]}>{step.by}</Text> : null}
                  {step.note ? <Text style={[t.small, { marginTop: 2 }]}>{step.note}</Text> : null}
                </View>
              ))}
            </Section>
          ) : null}

          <Section label="Cost">
            <View style={s.block}>
              <Line label="Tokens" value={q.data!.request.tokensTotal.toLocaleString()} />
              <Line
                label="Spend"
                value={q.data!.request.costUsd != null ? `$${q.data!.request.costUsd.toFixed(4)}` : "—"}
              />
              <Line label="Took" value={q.data!.request.took ?? "—"} />
            </View>
            {/* The in/out split, per model call. The rolled-up figure above
                hides a request answered by two models; this does not. Cache
                tokens are shown only when there are some, which on a first
                ask there are not. */}
            {q.data!.usage.map((u, i) => (
              <View key={`${u.at}-${i}`} style={s.block}>
                <Text style={t.label}>{modelName(u.model) || u.model}</Text>
                <View style={{ marginTop: space.xs }}>
                  <Line
                    label="Tokens"
                    value={`${u.inputTokens.toLocaleString()} in / ${u.outputTokens.toLocaleString()} out`}
                  />
                  {u.cacheReadTokens + u.cacheWriteTokens > 0 ? (
                    <Line
                      label="Cache"
                      value={`${u.cacheReadTokens.toLocaleString()} read / ${u.cacheWriteTokens.toLocaleString()} written`}
                    />
                  ) : null}
                  <Line label="Cost" value={u.costUsd != null ? `$${u.costUsd.toFixed(6)}` : "no price set"} />
                  {u.durationMs != null ? <Line label="Took" value={`${u.durationMs} ms`} /> : null}
                </View>
              </View>
            ))}
          </Section>

          {q.data!.trace ? (
            <Section label="Trace">
              <View style={s.block}>
                <Line label="Route" value={q.data!.trace.route ?? "—"} />
                <Line label="Model" value={modelName(q.data!.trace.model) || "—"} />
                <Line label="Outcome" value={q.data!.trace.outcome} />
                <Line label="Total" value={`${q.data!.trace.totalMs} ms`} />
                {q.data!.trace.tools.length ? <Line label="Tools" value={q.data!.trace.tools.join(", ")} /> : null}
                {q.data!.trace.sources.length ? (
                  <Line label="Sources" value={q.data!.trace.sources.join(", ")} />
                ) : null}
              </View>
            </Section>
          ) : null}

          {/* A question with somebody's name on it, still waiting. Two taps,
              because a withdrawal cannot be undone — the request is cancelled
              and the colleague is told it was taken back. */}
          {canWithdraw ? (
            <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, gap: space.sm }}>
              <Button
                label={sure ? "Yes, take it back" : "Withdraw the question"}
                variant={sure ? "quiet" : "secondary"}
                icon={sure ? "cross" : undefined}
                loading={withdraw.isPending}
                onPress={() => (sure ? withdraw.mutate() : setSure(true))}
              />
              {sure ? (
                <Text style={[t.small, { textAlign: "center" }]}>
                  {q.data!.request.allocatedTo.label} is told it was taken back, and the request is cancelled.
                </Text>
              ) : null}
              {withdraw.isError ? (
                <Text style={[t.small, { color: colors.accent, textAlign: "center" }]}>
                  {errorText(withdraw.error)}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Workflow 1, step 5. Two ways on: ask it again, or read the thread
              the answer was written in. */}
          <View style={{ flexDirection: "row", gap: space.sm, padding: space.lg }}>
            <View style={{ flex: 1 }}>
              <Button label="Ask again" icon="spark" onPress={() => setAgain(q.data!.request.description)} />
            </View>
            {conv ? (
              <Button
                label="Open chat"
                variant="secondary"
                onPress={() => router.push({ pathname: "/chat/[id]", params: { id: conv } })}
              />
            ) : null}
          </View>
        </ScrollView>
      )}

      <AskSheet
        visible={again !== null}
        initialText={again ?? ""}
        onClose={() => setAgain(null)}
        onSent={(sent) => {
          setAgain(null);
          router.replace({
            pathname: "/(tabs)/requests",
            params: { sent: sent.requestId, conv: sent.conversationId, ref: sent.ref },
          });
        }}
      />
    </Screen>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md, paddingVertical: 3 }}>
      <Text style={t.small}>{label}</Text>
      <Text style={[t.mono, { flex: 1, textAlign: "right" }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  block: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
});
