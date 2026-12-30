import { useMemo, useState } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Empty, ErrorState, errorParts, LargeTitle, OfflineBar, Pill, Row, Screen, Skeleton } from "../../../src/components/ui";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { api, errorText, fmtDay, fmtMoney, type MyBidListed } from "../../../src/lib/api";
import { keys } from "../../../src/lib/query";
import { useOnline } from "../../../src/lib/useOnline";
import { colors, space } from "../../../src/theme";

/* My bids.
 *
 * Three questions, not eight statuses: what needs me, what is still out
 * there, and what is finished. An award with a clock on it and a counter
 * waiting for an answer are the only two things on this screen that go stale
 * if ignored, so they share the first group and sit at the top of it. */

type Group = "YOU" | "OUT" | "DONE";

const GROUPS: { key: Group; label: string }[] = [
  { key: "YOU", label: "Needs you" },
  { key: "OUT", label: "Waiting on them" },
  { key: "DONE", label: "Finished" },
];

const needsYou = (b: MyBidListed) => !!b.award || !!b.counterOffer;
const finished = (b: MyBidListed) =>
  ["REJECTED", "WITHDRAWN", "DECLINED", "EXPIRED"].includes(b.status) || b.listingStatus === "CANCELLED";

const TONE: Record<string, "default" | "accent" | "ok" | "warn"> = {
  SUBMITTED: "accent",
  UNDER_REVIEW: "warn",
  AWARDED: "warn",
  ACCEPTED: "ok",
  REJECTED: "default",
  WITHDRAWN: "default",
  DECLINED: "default",
  EXPIRED: "default",
};

export default function MyBids() {
  const online = useOnline();
  const [tab, setTab] = useState<Group>("YOU");

  const q = useQuery({ queryKey: keys.myBids, queryFn: () => api.freelancerMyBids() });
  const all = useMemo(() => q.data?.bids ?? [], [q.data]);

  const group = (b: MyBidListed): Group => (needsYou(b) ? "YOU" : finished(b) ? "DONE" : "OUT");
  const shown = useMemo(() => all.filter((b) => group(b) === tab), [all, tab]);
  const waiting = all.filter(needsYou).length;

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="My bids"
        kicker="WHAT YOU ASKED FOR"
        right={waiting ? <Pill label={`${waiting} NEED${waiting === 1 ? "S" : ""} YOU`} tone="warn" /> : undefined}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[chipRow, { paddingHorizontal: space.xl, paddingBottom: space.md }]}
      >
        {GROUPS.map((g) => (
          <Chip
            key={g.key}
            small
            label={g.label}
            on={tab === g.key}
            onPress={() => setTab(g.key)}
          />
        ))}
      </ScrollView>

      {q.isPending ? (
        <Skeleton />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
        >
          {shown.length === 0 ? (
            <Empty
              title={
                tab === "YOU" ? "Nothing waiting on you" : tab === "OUT" ? "Nothing out there" : "Nothing finished yet"
              }
              body={
                all.length === 0
                  ? "Bids you send show up here."
                  : tab === "YOU"
                    ? "Awards and counter-offers land here when they come."
                    : undefined
              }
              action={all.length === 0 ? { label: "See the board", onPress: () => router.push("/freelancer/board") } : undefined}
            />
          ) : (
            shown.map((b, i) => <BidRow key={b.id} b={b} first={i === 0} />)
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function BidRow({ b, first }: { b: MyBidListed; first: boolean }) {
  /* The award's clock is the one fact worth putting ahead of the money: a bid
     you meant to accept and did not is the only way to lose work you won. */
  const lead = b.award
    ? b.award.expiresAt
      ? `Yours until ${fmtDay(b.award.expiresAt)}`
      : "Yours if you accept"
    : b.counterOffer
      ? `They countered: ${fmtMoney(b.counterOffer.amount, b.currency)} over ${b.counterOffer.timelineDays} days`
      : `${fmtMoney(b.amount, b.currency)} over ${b.timelineDays} days`;

  return (
    <Row
      first={first}
      title={b.title}
      meta={lead}
      meta2={b.counterOffer || b.award ? `You asked ${fmtMoney(b.amount, b.currency)}` : undefined}
      highlight={needsYou(b)}
      right={<Pill label={b.status.replace(/_/g, " ")} tone={TONE[b.status] ?? "default"} />}
      onPress={() => router.push({ pathname: "/freelancer/ticket/[id]", params: { id: b.listingId } })}
    />
  );
}
