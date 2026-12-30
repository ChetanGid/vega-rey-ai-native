import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Skeleton,
} from "../src/components/ui";
import { Chip, chipRow } from "../src/components/Sheet";
import { api, errorText, fmtDay, fmtMoney, type ListingStatus, type Ticket } from "../src/lib/api";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, space, type as t } from "../src/theme";

/* Tickets — work put out to freelancers.
 *
 * Nine statuses is too many chips for a phone, and most of them are one
 * stretch of the same life: awarded, started, handed in, accepted. They are
 * grouped into the four questions someone actually opens this screen with —
 * what is still a draft, what is taking bids, what is being worked on, and
 * what is finished. The server filters one status at a time, so the grouping
 * is done here, over one unfiltered request. */

type Group = "DRAFT" | "OPEN" | "WORKING" | "CLOSED";

const GROUPS: { key: Group; label: string; has: ListingStatus[] }[] = [
  { key: "OPEN", label: "Taking bids", has: ["OPEN", "BUDGET_PENDING"] },
  { key: "WORKING", label: "Being done", has: ["AWARDED", "IN_PROGRESS", "SUBMITTED", "ACCEPTED"] },
  { key: "DRAFT", label: "Drafts", has: ["DRAFT"] },
  { key: "CLOSED", label: "Closed", has: ["PAID", "CANCELLED"] },
];

const TONE: Record<ListingStatus, "default" | "accent" | "ok" | "warn"> = {
  DRAFT: "default",
  OPEN: "accent",
  BUDGET_PENDING: "warn",
  AWARDED: "warn",
  IN_PROGRESS: "accent",
  SUBMITTED: "warn",
  ACCEPTED: "ok",
  PAID: "ok",
  CANCELLED: "default",
};

/** The server's word, in the app's voice. */
const WORD: Record<ListingStatus, string> = {
  DRAFT: "DRAFT",
  OPEN: "OPEN",
  BUDGET_PENDING: "APPROVAL",
  AWARDED: "AWARDED",
  IN_PROGRESS: "BEING DONE",
  SUBMITTED: "HANDED IN",
  ACCEPTED: "ACCEPTED",
  PAID: "PAID",
  CANCELLED: "CANCELLED",
};

/** "₹48,000", or the range when the price is still open. */
export const budgetText = (b: { min: number | null; max: number | null; currency: string; fixed: boolean }) => {
  if (b.min === null && b.max === null) return "No budget set";
  if (b.fixed || b.min === b.max) return fmtMoney(b.min ?? b.max ?? 0, b.currency);
  if (b.min === null) return `Up to ${fmtMoney(b.max!, b.currency)}`;
  if (b.max === null) return `From ${fmtMoney(b.min, b.currency)}`;
  return `${fmtMoney(b.min, b.currency)}–${fmtMoney(b.max, b.currency)}`;
};

export default function Tickets() {
  const online = useOnline();
  const [tab, setTab] = useState<Group>("OPEN");

  const list = useQuery({ queryKey: keys.tickets("all"), queryFn: () => api.tickets() });
  const all = useMemo(() => list.data?.tickets ?? [], [list.data]);

  const group = GROUPS.find((g) => g.key === tab)!;
  const shown = useMemo(() => all.filter((x) => group.has.includes(x.status)), [all, group]);
  /* Questions nobody has answered hold up every bid on the ticket, so the
     count is worth carrying to the chip. */
  const asking = all.reduce((n, x) => n + x.unansweredQuestions, 0);

  const meta = (x: Ticket) => {
    const parts = [budgetText(x.budget)];
    if (x.application?.name) parts.push(x.application.name);
    if (x.dueAt) parts.push(`due ${fmtDay(x.dueAt)}`);
    if (x.freelancer?.fullName) parts.push(x.freelancer.fullName);
    else if (x.assignedFreelancer?.fullName) parts.push(`only ${x.assignedFreelancer.fullName}`);
    return parts.join(" · ");
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="Tickets"
        kicker="WORK PUT OUT"
        right={<Button label="New" icon="plus" onPress={() => router.push("/ticket/new")} />}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={s.chips}
        contentContainerStyle={[chipRow, { flexWrap: "nowrap", paddingHorizontal: space.lg }]}
      >
        {GROUPS.map((g) => (
          <Chip
            key={g.key}
            label={`${g.label}${count(all, g.has)}`}
            small
            on={tab === g.key}
            onPress={() => setTab(g.key)}
          />
        ))}
      </ScrollView>

      {asking > 0 ? (
        <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.md, color: colors.warn }]}>
          {asking === 1 ? "One question is unanswered." : `${asking} questions are unanswered.`} Freelancers wait for
          those before they bid.
        </Text>
      ) : null}

      {list.isPending ? (
        <Skeleton rows={6} />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingTop: space.lg, paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching}
              onRefresh={() => void list.refetch()}
              tintColor={colors.accent}
            />
          }
        >
          {shown.length === 0 ? (
            <Empty
              title={`Nothing ${group.label.toLowerCase()}`}
              body={all.length ? "The other chips above hold the rest." : "A ticket is made from a task, on the web."}
            />
          ) : (
            shown.map((x, i) => (
              <Row
                key={x.id}
                first={i === 0}
                title={x.title}
                meta={meta(x)}
                meta2={x.ownerLeft ? "Its owner has left — hand it on before anything else" : undefined}
                right={
                  <View style={{ alignItems: "flex-end" }}>
                    <Pill label={WORD[x.status]} tone={TONE[x.status]} />
                    {x.unansweredQuestions > 0 ? (
                      <Text style={[t.small, { marginTop: 4, color: colors.warn }]}>
                        {x.unansweredQuestions} to answer
                      </Text>
                    ) : null}
                  </View>
                }
                onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: x.id } })}
              />
            ))
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const count = (all: Ticket[], has: ListingStatus[]) => {
  const n = all.filter((x) => has.includes(x.status)).length;
  return n ? ` ${n}` : "";
};

const s = StyleSheet.create({
  /* The row must not give up its height when the list below it is long:
     flexShrink defaults to 1 and collapsed the chips to nothing. */
  chips: { flexGrow: 0, flexShrink: 0, paddingTop: space.md },
});
