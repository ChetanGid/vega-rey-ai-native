import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack } from "expo-router";
import { Button, Empty, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton, Stat } from "../../src/components/ui";
import { useOnline } from "../../src/lib/useOnline";
import { Sheet } from "../../src/components/Sheet";
import { errorText, fmtTime, modelName, type Trace } from "../../src/lib/api";
import { useTrace, useTraces } from "../../src/lib/vega";
import { colors, hairline, space, type as t } from "../../src/theme";

/* Workflow 11, step 5 — what actually happened.
 *
 * One row per answer, and the whole trace underneath: intent, route, guard,
 * model, cache, sources, tools, redactions, tokens, latency. The guard and
 * the outcome are separate pills because they are separate facts — an answer
 * the guard allowed can still have failed in the model call, which is exactly
 * what the live data shows. */
export default function VegaTraces() {
  const online = useOnline();
  const q = useTraces();
  const [open, setOpen] = useState<Trace | null>(null);
  const full = useTrace(open?.id ?? null);
  /* The row we already have, with the detail folded over it once it lands —
     so the sheet opens instantly and the steps appear a beat later rather
     than the whole sheet waiting on a second request. */
  const shown = open ? { ...open, ...(full.data?.trace ?? {}) } : null;
  const traces = q.data?.traces ?? [];

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Recent answers",
          headerBackTitle: "Vega",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            tintColor={colors.accent}
            onRefresh={() => void q.refetch()}
          />
        }
      >
        {q.isPending ? (
          <Skeleton rows={6} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : traces.length === 0 ? (
          <Empty title="No answers yet" body="Every answer Vega Rey gives leaves a trace here." />
        ) : (
        
          <>
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingVertical: space.sm }]}>
              {traces.length} {traces.length === 1 ? "trace" : "traces"}
            </Text>
            {traces.map((tr, i) => (
              <Row
                key={tr.id}
                first={i === 0}
                title={tr.employe ?? "Someone"}
                /* A blocked answer never reached a model, so it has no route
                   and no model name. Joining the empties would leave the row
                   starting with a stray separator. */
                meta={[tr.route, tr.model ? modelName(tr.model) : null, fmtTime(tr.createdAt)]
                  .filter(Boolean)
                  .join(" · ")}
                onPress={() => setOpen(tr)}
                right={
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <Pill label={title(tr.outcome)} tone={outcomeTone(tr.outcome)} />
                    <Text style={t.small}>{tr.totalMs} ms</Text>
                  </View>
                }
              />
            ))}
        
          </>
        
        )}
      </ScrollView>

      <Sheet
        visible={open !== null}
        onClose={() => setOpen(null)}
        title="Trace"
        subtitle={open ? `${open.employe ?? "Someone"} · ${fmtTime(open.createdAt)}` : undefined}
      >
        {shown ? <Detail tr={shown} onClose={() => setOpen(null)} /> : null}
      </Sheet>
    </Screen>
  );
}

function Detail({ tr, onClose }: { tr: Trace; onClose: () => void }) {
  return (
    <View>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <Pill label={title(tr.outcome)} tone={outcomeTone(tr.outcome)} />
        {tr.guard ? <Pill label={title(tr.guard)} tone={tr.guard === "ALLOW" ? "ok" : "warn"} /> : null}
      </View>
      {/* Only when they actually disagree. An EVAL or an ANSWERED trace with
          an ALLOW guard is two facts that agree, and saying "the model call
          failed" over it would be a lie. */}
      {tr.guard === "ALLOW" && tr.outcome === "FAILED" ? (
        <Text style={[t.small, { marginTop: space.sm }]}>
          The guard allowed it; the model call itself failed. Both are recorded.
        </Text>
      ) : null}

      <View style={{ marginTop: space.md }}>
        <Stat first label="Intent" value={tr.intent ?? "—"} />
        <Stat label="Route" value={tr.route ?? "—"} />
        <Stat label="Model" value={tr.model ? modelName(tr.model) : "—"} />
        <Stat label="Cache hit" value={tr.cacheHit ? "Yes" : "No"} />
        <Stat label="Sources" value={tr.sources.length ? tr.sources.join(", ") : "None"} />
        <Stat label="Tools" value={tr.tools.length ? tr.tools.join(", ") : "None"} />
        <Stat label="Redactions" value={String(tr.redactions)} />
        <Stat label="Tokens" value={tr.tokens.toLocaleString("en-IN")} />
        <Stat label="Total" value={`${tr.totalMs.toLocaleString("en-IN")} ms`} />
      </View>

      {/* Where the time went.
       *
       * The total was the only timing on this sheet, which answers "was it
       * slow" and never "slow at what". The server has sent the per-layer
       * breakdown all along — guardrails, rbac, retrieval, the model call —
       * and the web lists it. Numbered, because the order is the pipeline,
       * and right-aligned milliseconds so the long pole is findable by eye
       * rather than by reading every line. */}
      {tr.steps?.length ? (
        <View style={{ marginTop: space.lg }}>
          <Text style={[t.label, { marginBottom: 6 }]}>Steps</Text>
          {tr.steps.map((st, i) => (
            <View key={`${st.layer}-${i}`} style={stepRow}>
              <Text style={[t.small, { flex: 1 }]} numberOfLines={1}>
                {i + 1}. {st.layer.replace(/_/g, " ")}
              </Text>
              <Text style={[t.mono, { color: colors.ink }]}>{st.ms.toLocaleString("en-IN")} ms</Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Worth a line of prose: a number nobody can interpret is not a
          disclosure. This is the only place redactions are visible at all. */}
      <Text style={[t.small, { marginTop: space.md }]}>
        Redactions counts what was stripped before the prompt left the building. A non-zero number
        here is the only place you will see it.
      </Text>

      <View style={{ marginTop: space.lg }}>
        <Button label="Close" onPress={onClose} />
      </View>
    </View>
  );
}

const title = (s: string) => s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

/* Live outcomes are ANSWERED, EVAL, BLOCKED and FAILED. Only the last two are
   worth a warm colour; an eval run is neither good news nor bad. */
const outcomeTone = (o: string): "ok" | "warn" | "default" =>
  o === "ANSWERED" || o === "OK" ? "ok" : o === "FAILED" || o === "BLOCKED" ? "warn" : "default";

const stepRow = {
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: space.md,
  paddingVertical: 5,
  borderTopWidth: hairline,
  borderTopColor: colors.line,
};
