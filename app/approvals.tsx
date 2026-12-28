import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Empty, errorParts, ErrorState, OfflineBar, Pill, Screen, Section, Skeleton, Stat } from "../src/components/ui";
import { useOnline } from "../src/lib/useOnline";
import { Bars } from "../src/components/Chart";
import { Icon } from "../src/components/Icon";
import { api, errorText, fmtMoney, fmtNum, fmtTime, type ApprovalItem } from "../src/lib/api";
import { moneyMap } from "../src/lib/monitoring";
import { useAuth } from "../src/lib/auth";
import { keys } from "../src/lib/query";
import { colors, hairline, space, type as t } from "../src/theme";

/* Workflow 6, step 1 — the approvals list.
 *
 * This screen did not exist. `app/approval/[id].tsx` has been in the app since
 * the first pass with nothing linking to it; the only way in was the
 * notification whose link is /approvals?open=<id>.
 *
 * GET /approvals?status=pending|decided|all  (anything else is a 400)
 * returns { items, waiting }. `claim` is the whole point of the screen: an
 * approval is offered to every minister for that industry and the first to
 * take it decides it, so a row says whether it is open, yours, or gone. */

const FILTERS = [
  { key: "pending", label: "Pending" },
  { key: "decided", label: "Decided" },
  { key: "all", label: "All" },
] as const;

type Filter = (typeof FILTERS)[number]["key"];

export default function Approvals() {
  const online = useOnline();
  const [filter, setFilter] = useState<Filter>("pending");

  const q = useQuery({
    queryKey: keys.approvals(filter),
    queryFn: () => api.approvals(filter),
    staleTime: 20_000,
  });

  const items = q.data?.items ?? [];
  /* Open first: those are the ones nobody has picked up, and a minister
     reading this list is deciding whether to pick one up. */
  const open = items.filter((i) => i.claim === "OPEN");
  const mine = items.filter((i) => i.claim === "MINE");
  const taken = items.filter((i) => i.claim === "TAKEN");

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Approvals",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <View style={st.chips}>
        {FILTERS.map((f) => {
          const on = f.key === filter;
          return (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={[st.chip, on ? st.chipOn : null]}
            >
              <Text style={[t.small, on ? { color: colors.accentInk, fontWeight: "700" } : null]}>
                {f.label}
                {f.key === "pending" && q.data?.waiting ? ` · ${q.data.waiting}` : ""}
              </Text>
            </Pressable>
          );
        })}
      </View>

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
          <Skeleton rows={5} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : (
          /* The empty case moved inside the scroll so the panel below it is
             still reachable. "Nothing waiting on you" is the most likely
             state of this screen, and it is exactly when a minister wants to
             see what they decided last month. */
          <>
            {items.length === 0 ? (
              <Empty
                title={filter === "pending" ? "Nothing waiting on you" : "Nothing here"}
                body={
                  filter === "pending"
                    ? "A request is held for review when its industry or its budget needs a minister. You will be told when one is."
                    : "Approvals you have decided will be listed here."
                }
              />
            ) : (
              <>
                <Group label="Open to claim" rows={open} />
                <Group label="Yours to decide" rows={mine} />
                <Group label="Taken by someone else" rows={taken} />
              </>
            )}
            <LeaderPanel />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

/* The leader dashboard — GET /dashboards/leader, which the app has been able
 * to call since workflow 7 and never did.
 *
 * It is gated on me.pages.leaderDashboard rather than on a role test. The
 * server decides what a leader is (and scopes the figures to what this one
 * leads), and a second opinion here would drift from it. Someone without the
 * page simply never sees the panel — no "not your screen", because they did
 * not ask for it.
 *
 * It is the last thing on a list screen, not a screen of its own: the
 * question it answers — how am I doing at this — only comes up while you are
 * looking at the queue. */
const LEADER_DAYS = 30;

function LeaderPanel() {
  const { me } = useAuth();
  const allowed = !!me?.pages.leaderDashboard;

  const q = useQuery({
    queryKey: keys.leader(LEADER_DAYS),
    queryFn: () => api.leaderDashboard(LEADER_DAYS),
    enabled: allowed,
    staleTime: 60_000,
  });

  if (!allowed) return null;

  const d = q.data;

  return (
    <Section label={`Your last ${LEADER_DAYS} days`}>
      {q.isPending ? (
        <Skeleton rows={4} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : !d ? null : (
        <>
          <Stat first label="Waiting on you" value={fmtNum(d.me.waiting)} />
          <Stat label="You approved" value={fmtNum(d.me.approved)} />
          <Stat label="You rejected" value={fmtNum(d.me.rejected)} />
          {/* The server sends seconds, not a formatted string, on this one
              endpoint — so it is formatted here, and only here. */}
          <Stat label="Average time to decide" value={decide(d.me.avgDecisionSeconds)} />
          {d.leads ? <Stat label="You lead" value={d.leads} /> : null}
          {d.industries.length > 0 ? (
            <Bars
              empty="No request in the industries you lead has needed a decision yet."
              rows={[...d.industries]
                .sort((a, b) => b.requests - a.requests)
                .map((i) => ({
                  key: i.industryId,
                  label: i.name,
                  value: i.requests,
                  note: i.waiting ? `${i.waiting} waiting` : i.held ? `${i.held} held` : "",
                  /* The web's per-industry table is eight columns wide:
                     requests, needed approval, waiting, approved, not
                     approved, budget asked, budget approved. The bar carried
                     the first three; the rest were in the same response and
                     were simply never drawn. They go on the line under the
                     track, where there is room for them. */
                  detail:
                    [
                      i.held ? `${i.held} needed approval` : null,
                      i.approved ? `${i.approved} approved` : null,
                      i.rejected ? `${i.rejected} not approved` : null,
                      moneyMap(i.budgetRequested) !== "—" ? `asked ${moneyMap(i.budgetRequested)}` : null,
                      moneyMap(i.budgetApproved) !== "—" ? `approved ${moneyMap(i.budgetApproved)}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || undefined,
                }))}
            />
          ) : null}
        </>
      )}
    </Section>
  );
}

/** Seconds → "4 min", "2 h 10 min". A raw 7 823 tells a reader nothing. */
function decide(secs: number | null) {
  if (secs == null) return "—";
  if (secs < 90) return `${Math.round(secs)} s`;
  const mins = Math.round(secs / 60);
  if (mins < 90) return `${mins} min`;
  const h = Math.floor(mins / 60);
  return `${h} h ${mins % 60} min`;
}

function Group({ label, rows }: { label: string; rows: ApprovalItem[] }) {
  if (!rows.length) return null;
  return (
    <View>
      <Text style={[t.label, st.group]}>{label}</Text>
      {rows.map((item, i) => (
        <Row key={item.requestId} item={item} first={i === 0} />
      ))}
    </View>
  );
}

function Row({ item, first }: { item: ApprovalItem; first: boolean }) {
  const budget = item.classification?.budget ?? null;
  /* `mine` is why it reached me: one entry per sign-off I am a candidate for.
     Shown as its kind and industry, which is the shortest true summary. */
  const why = item.mine
    .map((m) => (m.kind === "BUDGET" ? "Budget" : (m.industry ?? "Industry")))
    .join(" · ");

  return (
    <Pressable
      onPress={() => router.push({ pathname: "/approval/[id]", params: { id: item.requestId } })}
      style={({ pressed }) => [st.row, first ? null : st.rule, pressed ? { opacity: 0.6 } : null]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={st.rowTop}>
          <Text style={t.mono}>{item.ref}</Text>
          <View style={{ flex: 1 }} />
          {item.claim === "OPEN" ? (
            <Pill label="Open" tone="warn" />
          ) : item.claim === "MINE" ? (
            <Pill label="Yours" tone="accent" />
          ) : (
            <Pill label={item.acceptedBy ? `Taken · ${item.acceptedBy}` : "Taken"} />
          )}
        </View>
        <Text style={[t.h3, { marginTop: 4 }]} numberOfLines={2}>
          {item.question}
        </Text>
        <View style={st.rowBottom}>
          <Text style={[t.small, { flex: 1 }]} numberOfLines={1}>
            {[item.asker?.fullName, why, fmtTime(item.askedAt)].filter(Boolean).join(" · ")}
          </Text>
          {budget ? (
            <Text style={[t.mono, { color: colors.ink }]}>{fmtMoney(budget.amount, budget.currency)}</Text>
          ) : null}
        </View>
      </View>
      <Icon name="chevron" size={18} color={colors.dim} />
    </Pressable>
  );
}

const st = {
  chips: {
    flexDirection: "row" as const,
    gap: space.xs,
    backgroundColor: colors.wash,
    borderRadius: 999,
    padding: 3,
    marginHorizontal: space.lg,
    marginVertical: space.md,
  },
  chip: {
    paddingVertical: 7,
    paddingHorizontal: 13,
    borderRadius: 999,
  },
  chipOn: { backgroundColor: colors.accent },
  group: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.sm,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.ink,
  },
  row: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  rule: { borderTopWidth: hairline, borderTopColor: colors.line },
  rowTop: { flexDirection: "row" as const, alignItems: "center" as const, gap: space.sm },
  rowBottom: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    gap: space.sm,
    marginTop: 4,
  },
};
