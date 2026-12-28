import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  Loading,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Section,
  Skeleton,
  SplitBar,
  Stat,
} from "../src/components/ui";
import { api, errorText, fmtNum, fmtTime, modelName, type EngineId, type MonitoringDashboard } from "../src/lib/api";
import { routingLabel } from "../src/lib/agent";
import {
  ENGINE_LABEL,
  ENGINE_ROLE,
  INTENT_LABEL,
  moneyMap,
  ms,
  NO_MODEL,
  pct,
  seconds,
  uptime,
  usd,
} from "../src/lib/monitoring";
import { Bars, Columns, perDay } from "../src/components/Chart";
import { useAuth, useRoles } from "../src/lib/auth";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, hairline, radius, space, type as t } from "../src/theme";

/* Monitoring — the "Paper · monitoring" board, all six screens.
 *
 * On a phone these are sections of one scroll rather than six separate
 * screens: monitoring is read top to bottom when something looks wrong, and
 * putting "is it up" behind a different tab from "what did it do" means
 * answering one question requires navigating to the other.
 *
 * Leaders only, the same gate the web page applies. The server scopes the
 * numbers too — a founder sees "all companies", a CEO sees their own — and
 * that scope is printed rather than assumed. */
const RANGES = [7, 30, 90] as const;

export default function Monitoring() {
  const { isLeader } = useRoles();
  const { me, status } = useAuth();
  const [days, setDays] = useState<number>(30);
  const online = useOnline();

  const q = useQuery({
    queryKey: keys.monitoring(days),
    queryFn: () => api.monitoring(days),
    enabled: isLeader,
    placeholderData: (prev) => prev,
  });

  /* Wait for the answer before acting on it. useRoles() reads `me`, which is
     null while the session is still loading, so this guard used to fire on
     every cold open — a leader who opened Monitoring from a link, or after a
     reload, was bounced to More before the app knew who they were. */
  if (status === "loading") return <Loading />;
  if (!isLeader) return <Redirect href="/(tabs)/more" />;

  const d = q.data;

  return (
    <Screen>
      {/* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */}
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}

      <LargeTitle title="Monitoring" kicker={d ? `${d.scope} · last ${d.days} days` : undefined} />

      <View style={s.filters}>
        {RANGES.map((n) => {
          const on = n === days;
          return (
            <Pressable key={n} onPress={() => setDays(n)} style={[s.chip, on ? s.chipOn : null]}>
              <Text style={[t.small, on ? { color: colors.accentInk } : null]}>{n} days</Text>
            </Pressable>
          );
        })}
      </View>

      {q.isPending ? (
        <Skeleton rows={7} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : !d ? (
        <Empty title="Nothing to show" />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />
          }
        >
          <ServiceBlock service={d.service} />
          <IntakeBlock totals={d.totals} />
          <DailyBlock daily={d.daily} connected={d.service.connected} days={d.days} />
          <IntentBlock rows={d.byIntent} />
          <EnginesBlock rows={d.byEngine} />
          <IndustryBlock rows={d.byIndustry} />
          <RecentBlock rows={d.recent} />
          <LeaderBlock approvals={d.approvals} scope={d.scope} roles={me?.roles ?? []} />
        </ScrollView>
      )}
    </Screen>
  );
}

/* 1 · Service — is it up, which mode, which model, how fast. */
function ServiceBlock({ service }: { service: MonitoringDashboard["service"] }) {
  const live = service.live;
  const tone = !service.connected ? "warn" : service.up ? "ok" : "warn";
  const label = !service.connected ? "Not connected" : service.up ? "Up" : "Down";

  return (
    <Section label="Service">
      <View style={s.hero}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
          <Pill label={label} tone={tone} />
          {service.mode ? <Pill label={service.mode === "model" ? "Model" : "Rules"} /> : null}
          {service.version ? <Text style={t.label}>v{service.version}</Text> : null}
        </View>
        {!service.connected ? (
          <Text style={[t.small, { marginTop: space.sm }]}>
            The classifier service is not reachable. Requests still arrive — they are routed by rules
            or held — but nothing below will move until it is back.
          </Text>
        ) : null}
      </View>

      <Stat first label="Model" value={modelName(service.model) || "—"} />
      <Stat label="Uptime" value={live ? uptime(live.uptimeSeconds) : "—"} />
      <Stat label="Classified (live)" value={live ? fmtNum(live.classified) : "—"} />
      <Stat label="Errors (live)" value={live ? fmtNum(live.errors) : "—"} />
      <Stat label="Median" value={live ? ms(live.p50) : "—"} />
      <Stat label="95th percentile" value={live ? ms(live.p95) : "—"} />
      <Stat
        label="Tokens in · out"
        value={live ? `${fmtNum(live.tokens.input)} · ${fmtNum(live.tokens.output)}` : "—"}
      />
    </Section>
  );
}

/* 2 · Intake — one bar splits model, rules and unavailable. */
function IntakeBlock({ totals }: { totals: MonitoringDashboard["totals"] }) {
  return (
    <Section label={`Intake · ${fmtNum(totals.classified)} classified`}>
      <SplitBar
        parts={[
          { label: "Model", value: totals.byModel, color: colors.accent },
          { label: "Rules", value: totals.byRules, color: colors.warn },
          { label: "Unavailable", value: totals.unavailable, color: colors.dim },
        ]}
      />
      <Stat label="Fallback rate" value={pct(totals.fallbackRate)} />
      <Stat label="Held for approval" value={fmtNum(totals.heldForApproval)} />
      <Stat label="Unclassified" value={fmtNum(totals.unclassified)} />
      <Stat label="Low confidence" value={fmtNum(totals.lowConfidence)} />
      <Stat label="Average confidence" value={pct(totals.avgConfidence)} />
      <Stat label="Average latency" value={ms(totals.avgLatencyMs)} />
      <Stat label="95th percentile" value={ms(totals.p95LatencyMs)} />
    </Section>
  );
}

/* 2b · Per day — the one thing the feed sent that this page never drew.
 *
 * The server returns daily[] as one row per day *per industry*, so it has to
 * be summed before it is a series; drawn straight it would plot whichever
 * industry happened to come last. Empty is not one case but two, and they
 * need different sentences: a classifier that is not connected has nothing
 * to say about traffic, while a connected one with a flat chart is telling
 * you something true. */
function DailyBlock({
  daily,
  connected,
  days,
}: {
  daily: MonitoringDashboard["daily"];
  connected: boolean;
  days: number;
}) {
  const rows = perDay(daily);
  const total = rows.reduce((a, r) => a + r.value, 0);
  return (
    <Section label={`Per day · last ${days} days`}>
      {total === 0 ? (
        <Empty
          title={connected ? "Nothing classified yet" : "Not connected"}
          body={
            connected
              ? "The classifier is up and has not been given anything in this window. Widen the range, or check that requests are arriving."
              : "There is no traffic to chart because the classifier service is not reachable. The chart fills in once it is back and requests start arriving."
          }
        />
      ) : (
        <Columns rows={rows} />
      )}
    </Section>
  );
}

/* 2c · By intent — what the classifier decided each request was for. */
function IntentBlock({ rows }: { rows: MonitoringDashboard["byIntent"] }) {
  return (
    <Section label="By intent">
      <Bars
        rows={[...rows]
          .sort((a, b) => b.count - a.count)
          .map((i) => ({ key: i.intent, label: INTENT_LABEL[i.intent] ?? i.intent, value: i.count }))}
        empty="Nothing has been given an intent yet."
      />
    </Section>
  );
}

/* 3 · Engines — six rows with their real role, dashes where there is no model. */
function EnginesBlock({ rows }: { rows: MonitoringDashboard["byEngine"] }) {
  return (
    <Section label="Engines">
      {rows.map((e, i) => {
        const noModel = NO_MODEL.has(e.id as EngineId);
        const dash = (v: string) => (noModel ? "—" : v);
        return (
          <Row
            key={e.id}
            first={i === 0}
            title={ENGINE_LABEL[e.id as EngineId] ?? e.id}
            meta={ENGINE_ROLE[e.id as EngineId]}
            /* The web's table has two more columns here: how much work this
               engine refused, and the tokens the model itself burned as
               against the total it was charged for. Both are already in
               `work`; the second line is where they fit on a phone. */
            meta2={
              noModel
                ? undefined
                : [
                    e.work.blocked ? `${fmtNum(e.work.blocked)} failed` : null,
                    e.work.modelTokens ? `${fmtNum(e.work.modelTokens)} model tokens` : null,
                    e.work.avgLatencyMs != null ? `${Math.round(e.work.avgLatencyMs)} ms average` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || undefined
            }
            right={
              <View style={{ alignItems: "flex-end", gap: 2 }}>
                <Text style={[t.body, { fontVariant: ["tabular-nums"] }]}>{dash(fmtNum(e.count))}</Text>
                <Text style={t.label}>{dash(usd(e.work.costUsd))}</Text>
              </View>
            }
          />
        );
      })}
    </Section>
  );
}

/* 4 · By industry — counts, held, and budget in its own currency. */
function IndustryBlock({ rows }: { rows: MonitoringDashboard["byIndustry"] }) {
  return (
    <Section label="By industry">
      {/* Bars rather than rows: these are one measure — how much of the
          classified work each industry is — and the proportions are the
          point. Nothing is lost in the change; held and the budget ride
          along in the figure beside each bar, each currency kept apart. */}
      <Bars
        rows={[...rows]
          .sort((a, b) => b.count - a.count)
          .map((r) => ({
            key: r.industryId ?? r.name,
            label: r.name,
            value: r.count,
            note: [r.held ? `${fmtNum(r.held)} held` : null, moneyMap(r.budget) || null]
              .filter(Boolean)
              .join(" · "),
          }))}
        empty="Industries appear here once requests have been classified."
      />
    </Section>
  );
}

/* 5 · Recent — the intake stream, with what happened to each one. */
function RecentBlock({ rows }: { rows: MonitoringDashboard["recent"] }) {
  return (
    <Section label="Recent">
      {rows.length === 0 ? (
        <Empty title="Nothing through yet" body="Each request appears here with what the classifier made of it." />
      ) : (
        rows.slice(0, 25).map((r, i) => (
          <Row
            key={r.requestId}
            first={i === 0}
            title={r.question}
            meta={[
              r.ref,
              r.asker,
              r.primaryIndustry,
              INTENT_LABEL[r.intent] ?? r.intent,
              /* The web puts the classifier's own latency beside how it
                 decided, and shows the fallback reason when it had to fall
                 back. Both were in the row already and neither was drawn. */
              [
                r.decidedBy === "MODEL" ? modelName(r.model) : r.decidedBy === "RULES" ? "by rules" : "unavailable",
                r.latencyMs != null ? `${(r.latencyMs / 1000).toFixed(1)}s` : null,
              ]
                .filter(Boolean)
                .join(" "),
              r.fallbackReason,
              fmtTime(r.at),
            ]
              .filter(Boolean)
              .join(" · ")}
            right={
              <View style={{ alignItems: "flex-end", gap: 4 }}>
                <Pill
                  label={r.requestStatus}
                  tone={r.requestStatus === "COMPLETED" ? "ok" : r.requestStatus === "FAILED" ? "warn" : "default"}
                />
                {/* Where the request sits in routing, which is the web's own
                    Status column. requestStatus above says whether the work
                    finished; this says who has it — the two disagree often
                    enough (COMPLETED and REJECTED at once) to be worth both. */}
                {r.routingStatus ? <Text style={t.label}>{routingLabel(r.routingStatus)}</Text> : null}
                {r.approvalState ? <Text style={t.label}>{r.approvalState}</Text> : null}
              </View>
            }
          />
        ))
      )}
    </Section>
  );
}

/* 6 · Leader — your own decisions, and what you lead. */
function LeaderBlock({
  approvals,
  scope,
  roles,
}: {
  approvals: MonitoringDashboard["approvals"];
  scope: string;
  roles: { role: string; scopeType: string; scopeId: string | null }[];
}) {
  return (
    <Section label="Your decisions">
      <Stat first label="Waiting on you" value={fmtNum(approvals.pending)} />
      <Stat label="Approved" value={fmtNum(approvals.approved)} />
      <Stat label="Rejected" value={fmtNum(approvals.rejected)} />
      <Stat label="Cancelled" value={fmtNum(approvals.cancelled)} />
      <Stat label="Average time to decide" value={seconds(approvals.avgDecisionSeconds)} />
      <Stat label="You see" value={scope} />
      {roles.map((r, i) => (
        <Stat
          key={`${r.role}-${i}`}
          label={r.role.replace(/_/g, " ").toLowerCase()}
          value={r.scopeType.toLowerCase()}
        />
      ))}
    </Section>
  );
}

const s = StyleSheet.create({
  filters: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  hero: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
});
