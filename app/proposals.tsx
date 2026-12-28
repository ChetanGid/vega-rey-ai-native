import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  Skeleton,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Section,
} from "../src/components/ui";
import { Chip, chipRow } from "../src/components/Sheet";
import { Icon } from "../src/components/Icon";
import { NewProposal } from "../src/components/NewProposal";
import { api, errorText, fmtMoney, fmtTime, type Proposal, type ProposalStatus } from "../src/lib/api";
import { useAuth } from "../src/lib/auth";
import { amountOf } from "../src/lib/proposals";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, space, type as t } from "../src/theme";

/* Proposals — "what is waiting on you, then what you already signed off".
 *
 * The board splits those two groups by date ("approved this month"); the real
 * split is by status, because a proposal sits in one of five and the money
 * means something different in each. Everything is fetched once and grouped
 * here rather than per-status, so switching groups costs no request — the
 * same reason the three chips filter in memory instead of refetching. */
const LABEL: Record<ProposalStatus, string> = {
  SUBMITTED: "Submitted",
  NEGOTIATING: "Negotiating",
  PENDING_VERIFICATION: "To verify",
  VERIFIED_AND_CREDITED: "Paid",
  REJECTED: "Rejected",
};

const TONE: Record<ProposalStatus, "default" | "accent" | "ok" | "warn"> = {
  SUBMITTED: "default",
  NEGOTIATING: "accent",
  PENDING_VERIFICATION: "warn",
  VERIFIED_AND_CREDITED: "ok",
  REJECTED: "warn",
};

const OPEN: ProposalStatus[] = ["SUBMITTED", "NEGOTIATING", "PENDING_VERIFICATION"];

/* The server's five, in the order a proposal moves through them. */
const STATUSES: ProposalStatus[] = [
  "SUBMITTED",
  "NEGOTIATING",
  "PENDING_VERIFICATION",
  "VERIFIED_AND_CREDITED",
  "REJECTED",
];

type Lens = "all" | "mine" | "review";

export default function Proposals() {
  const online = useOnline();
  const { me } = useAuth();
  /* The one just decided, so coming back from the receipt lands you on it
     rather than making you find the row again. Read from the route, not
     mirrored into state: there is nothing to keep in sync. */
  const { decided } = useLocalSearchParams<{ decided?: string }>();
  const q = useQuery({ queryKey: keys.proposals, queryFn: () => api.proposals() });
  const [lens, setLens] = useState<Lens>("all");
  /* The second question. The chips above answer "whose is it"; these answer
     "where has it got to", which is what the web screen is built around and
     what the phone has never been able to ask.

     Both filter in memory. GET /proposals does take a status parameter, but
     using it would mean a request per chip and a cache entry per chip, and
     the counts on the chips could then only come from the set the server
     last sent — so a chip would never be able to say how many are behind
     it until you had already pressed it. */
  const [status, setStatus] = useState<ProposalStatus | "">("");
  const [raising, setRaising] = useState(false);

  const all = useMemo(() => q.data?.proposals ?? [], [q.data]);

  /* "Waiting for me" is the server's own answer, not this screen's guess:
     every row carries needsMe, and the list carries the count. It was worked
     out here until the backend started sending it, and the two disagreed in
     one place — while the founder's offer is the last one written, the move
     belongs to the proposer alone, not to both of them. */
  const mine = useMemo(() => all.filter((p) => p.createdBy.id === me?.id), [all, me?.id]);
  const review = useMemo(() => all.filter((p) => p.needsMe), [all]);

  const lensed = lens === "mine" ? mine : lens === "review" ? review : all;
  /* Counted before the status filter is applied, so each chip says how many
     it would give rather than how many are left after it. */
  const counts = useMemo(() => {
    const by = {} as Record<ProposalStatus, number>;
    for (const st of STATUSES) by[st] = 0;
    for (const p of lensed) by[p.status] = (by[p.status] ?? 0) + 1;
    return by;
  }, [lensed]);

  const shown = useMemo(
    () => (status ? lensed.filter((p) => p.status === status) : lensed),
    [lensed, status],
  );
  const { open, settled } = useMemo(
    () => ({
      open: shown.filter((p) => OPEN.includes(p.status)),
      settled: shown.filter((p) => !OPEN.includes(p.status)),
    }),
    [shown],
  );

  const total = all.length;

  return (
    <Screen>
      {/* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */}
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="Proposals"
        kicker={total ? `${total} in all` : undefined}
        /* Shown to everyone, unlike the + on People, because the server's
           rule is not a flag you can read: canCreate is false for an ordinary
           employee, yet POST /proposals accepts theirs if they raise it as a
           freelancer. Hiding the button would hide a door that is open. */
        right={
          <Pressable
            onPress={() => setRaising(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Raise a proposal"
          >
            <Icon name="plus" size={22} color={colors.accent} />
          </Pressable>
        }
      />

      {total ? (
        <View style={[chipRow, { paddingHorizontal: space.lg, marginBottom: space.sm }]}>
          <Chip label={`Everything (${all.length})`} small on={lens === "all"} onPress={() => setLens("all")} />
          <Chip label={`Mine (${mine.length})`} small on={lens === "mine"} onPress={() => setLens("mine")} />
          <Chip
            label={`Waiting for me (${review.length})`}
            small
            on={lens === "review"}
            onPress={() => setLens("review")}
          />
        </View>
      ) : null}

      {total ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[chipRow, { paddingHorizontal: space.lg }]}
          style={{ flexGrow: 0, flexShrink: 0, marginBottom: space.sm }}
        >
          <Chip label="Any status" small on={status === ""} onPress={() => setStatus("")} />
          {STATUSES.map((st) => (
            <Chip
              key={st}
              label={`${LABEL[st]} · ${counts[st]}`}
              small
              on={status === st}
              onPress={() => setStatus(status === st ? "" : st)}
            />
          ))}
        </ScrollView>
      ) : null}

      {q.isPending ? (
        <Skeleton rows={4} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : total === 0 ? (
        <Empty title="No proposals" body="Work put forward for approval and payment appears here." />
      ) : shown.length === 0 ? (
        status ? (
          <Empty
            title={`Nothing is ${LABEL[status].toLowerCase()}`}
            body="No proposal in this group has reached that stage."
            action={{ label: "Any status", onPress: () => setStatus("") }}
          />
        ) : (
          <Empty
            title={lens === "mine" ? "You have not raised one" : "Nothing waiting on you"}
            body={
              lens === "mine"
                ? "Tap the plus to put work forward for funding."
                : "Every proposal here is with somebody else."
            }
          />
        )
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />
          }
        >
          {open.length ? (
            <Section label={`Open · ${open.length}`}>
              {open.map((p, i) => (
                <ProposalRow key={p.id} p={p} first={i === 0} highlight={p.id === decided} />
              ))}
            </Section>
          ) : null}

          {settled.length ? (
            <Section label={`Settled · ${settled.length}`}>
              {settled.map((p, i) => (
                <ProposalRow key={p.id} p={p} first={i === 0} highlight={p.id === decided} />
              ))}
            </Section>
          ) : null}
        </ScrollView>
      )}

      <NewProposal
        visible={raising}
        canCreate={!!q.data?.canCreate}
        onClose={() => setRaising(false)}
        onCreated={(p) => router.push({ pathname: "/proposal/[id]", params: { id: p.id } })}
      />
    </Screen>
  );
}

function ProposalRow({ p, first, highlight }: { p: Proposal; first: boolean; highlight?: boolean }) {
  return (
    <Row
      first={first}
      highlight={highlight}
      onPress={() => router.push({ pathname: "/proposal/[id]", params: { id: p.id } })}
      title={p.title}
      meta={[p.ref, p.projectName, p.createdBy.fullName, fmtTime(p.createdAt)].filter(Boolean).join(" · ")}
      right={
        /* maxWidth: the money and the pill are the only things allowed to set
           this column's width, and a label is not a layout. Without it a long
           status pushed the title and meta into a stub. */
        <View style={{ alignItems: "flex-end", gap: 4, maxWidth: 132 }}>
          <Text style={[t.h3, { fontVariant: ["tabular-nums"] }]}>{fmtMoney(amountOf(p), p.currency)}</Text>
          <Pill label={LABEL[p.status]} tone={TONE[p.status]} />
        </View>
      }
    />
  );
}
