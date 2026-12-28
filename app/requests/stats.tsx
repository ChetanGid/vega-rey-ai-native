import { RefreshControl, ScrollView } from "react-native";
import { Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  OfflineBar,
  Screen,
  Section,
  Skeleton,
  Stat,
} from "../../src/components/ui";
import { Bars } from "../../src/components/Chart";
import { api, errorText, fmtNum, modelName, type Stat as StatRow } from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { colors, space } from "../../src/theme";

/* The figures behind the list — GET /requests/stats.
 *
 * One rule runs through this screen: the timings are printed exactly as the
 * server sends them. `avg` and `p95` arrive already formatted ("153 ms",
 * "1.3 s") beside the raw `avgMs` they were made from. Re-rounding the raw
 * number here would mean two places deciding what "fast" looks like, and
 * they would disagree the first time one of them changed. So the strings go
 * straight through and the milliseconds are not read at all.
 *
 * Counts are one series measured three ways — in all, by model, by person —
 * so the bars are one colour and carry no legend. */

export default function RequestStats() {
  const online = useOnline();

  const q = useQuery({
    queryKey: keys.requestStats,
    queryFn: () => api.stats(),
  });

  /* The list screen's own query, same key, so this is normally a cache read
     rather than a second trip. It is here for one thing the stats endpoint
     does not carry: how many are still running. */
  const list = useQuery({
    queryKey: keys.requests({}),
    queryFn: () => api.requests({}),
  });

  const d = q.data;
  const summary = list.data?.summary;

  return (
    <Screen>
      {/* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */}
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Requests" }} />
      {!online ? <OfflineBar /> : null}

      <LargeTitle title="The figures" kicker={d ? `${fmtNum(d.total.count)} questions measured` : undefined} />

      {q.isPending ? (
        <Skeleton rows={7} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : !d ? (
        <Empty title="Nothing to measure yet" />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl
              refreshing={q.isRefetching}
              onRefresh={() => {
                void q.refetch();
                void list.refetch();
              }}
              tintColor={colors.accent}
            />
          }
        >
          <Section label="In all">
            <Stat first label="Questions asked" value={fmtNum(d.total.count)} />
            <Stat label="Average reply" value={d.total.avg ?? "—"} />
            {/* Not "the slowest". A 95th percentile says nineteen of every
                twenty came back inside this, which is the number you want
                when one outlier would otherwise set the tone. */}
            <Stat label="95% came back within" value={d.total.p95 ?? "—"} />
            <Stat label="Tokens" value={fmtNum(d.total.tokens)} />
            <Stat label="Cost" value={usd(d.total.costUsd)} />
          </Section>

          {summary ? (
            <Section label="Where they stand">
              <Stat first label="Still running" value={fmtNum(summary.pending ?? 0)} />
              <Stat label="Answered" value={fmtNum(summary.completed ?? 0)} />
              <Stat label="Failed" value={fmtNum(summary.failed ?? 0)} />
              <Stat label="Stopped" value={fmtNum(summary.cancelled ?? 0)} />
            </Section>
          ) : null}

          <Section label="By model">
            <Bars
              rows={rowsOf(d.byModel, (r, i) => ({
                key: `${r.label ?? i}`,
                label: modelName(r.label) || r.label || "Not chosen",
                value: r.count,
                note: r.avg ?? undefined,
              }))}
              empty="No model has answered anything yet."
            />
          </Section>

          <Section label="By person">
            <Bars
              rows={rowsOf(d.byPerson, (r, i) => ({
                key: `${r.fullName ?? i}`,
                label: r.fullName || "Someone",
                /* withAi is the slice of this person's questions that an
                   engine touched. Printed beside the count rather than
                   stacked into the bar: two numbers in one mark reads as a
                   proportion of the wrong whole. */
                note: r.withAi != null ? `${r.withAi} with AI` : (r.avg ?? undefined),
                value: r.count,
              }))}
              empty="Nobody has asked anything yet."
            />
          </Section>
        </ScrollView>
      )}
    </Screen>
  );
}

/** Biggest first, so the bars read as a ranking rather than as arrival order. */
function rowsOf(
  rows: StatRow[],
  make: (r: StatRow, i: number) => { key: string; label: string; value: number; note?: string },
) {
  return [...rows].sort((a, b) => b.count - a.count).map(make);
}

const usd = (n: number) => (n ? `$${n.toFixed(n < 1 ? 4 : 2)}` : "$0");
