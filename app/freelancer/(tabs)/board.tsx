import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Empty, ErrorState, errorParts, LargeTitle, OfflineBar, Pill, Row, Screen, Skeleton } from "../../../src/components/ui";
import { Bell } from "../../../src/components/Bell";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { api, errorText, fmtDay, type BoardTicket } from "../../../src/lib/api";
import { useAuth } from "../../../src/lib/auth";
import { keys } from "../../../src/lib/query";
import { useOnline } from "../../../src/lib/useOnline";
import { budgetText } from "../../tickets";
import { colors, hairline, radius, space } from "../../../src/theme";

/* The board — work open to this freelancer.
 *
 * The server has already filtered it to the categories they were approved
 * for, so there is no "all tickets" to fall back to and no empty state that
 * means "widen your search". When it is empty, it is empty.
 *
 * Search and the budget floor are the server's (it reads `q` and `minBudget`),
 * but the category and application chips filter what came back. The response
 * carries both lists with it, so the chips are the server's own words rather
 * than a guess, and switching one costs nothing. */
export default function BoardScreen() {
  const online = useOnline();
  const { freelancer } = useAuth();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [application, setApplication] = useState<string | null>(null);

  const board = useQuery({
    queryKey: keys.board,
    queryFn: () => api.freelancerBoard(),
  });

  const all = useMemo(() => board.data?.tickets ?? [], [board.data]);
  const shown = useMemo(
    () =>
      all.filter(
        (x) =>
          (!category || x.categories.includes(category)) &&
          (!application || x.application?.id === application) &&
          (!q.trim() || `${x.title} ${x.brief}`.toLowerCase().includes(q.trim().toLowerCase())),
      ),
    [all, category, application, q],
  );

  /* Approval is the one thing that stops this screen working, and the server
     answers it with a flat 403. Saying so here, with what is still wanted, is
     better than an error that reads like a fault. */
  if (freelancer && !freelancer.boardOpen) {
    return (
      <Screen>
        <LargeTitle title="The board" kicker="NOT YET" right={<Bell />} />
        <Empty
          title={freelancer.status === "SUSPENDED" ? "Your account is stopped" : "Waiting on a leader"}
          body={
            freelancer.status === "SUSPENDED"
              ? freelancer.suspendedReason ?? "Ask a leader what is needed."
              : "A leader reviews every new freelancer before the board opens. Profile shows what is still wanted from you."
          }
          action={{ label: "See your standing", onPress: () => router.push("/freelancer/account") }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <LargeTitle title="Open tickets" kicker="WORK OPEN TO YOU" right={<Bell />} />

      <View style={{ paddingHorizontal: space.xl, marginBottom: space.md }}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search tickets"
          placeholderTextColor={colors.dim}
          autoCorrect={false}
          style={{
            height: 44,
            paddingHorizontal: space.md,
            backgroundColor: colors.surface,
            borderWidth: hairline,
            borderColor: colors.line,
            borderRadius: radius.button,
            fontFamily: "Inter_400Regular",
            fontSize: 15,
            color: colors.ink,
          }}
        />
      </View>

      {board.data?.categories.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[chipRow, { paddingHorizontal: space.xl, paddingBottom: space.md }]}
        >
          <Chip small label="All my categories" on={category === null} onPress={() => setCategory(null)} />
          {board.data.categories.map((c) => (
            <Chip key={c} small label={c} on={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>
      ) : null}

      {(board.data?.applications.length ?? 0) > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[chipRow, { paddingHorizontal: space.xl, paddingBottom: space.md }]}
        >
          <Chip small label="All applications" on={application === null} onPress={() => setApplication(null)} />
          {board.data!.applications.map((a) => (
            <Chip key={a.id} small label={a.name ?? "Unnamed"} on={application === a.id} onPress={() => setApplication(a.id)} />
          ))}
        </ScrollView>
      ) : null}

      {board.isPending ? (
        <Skeleton />
      ) : board.isError ? (
        <ErrorState message={errorText(board.error)} {...errorParts(board.error)} onRetry={() => void board.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={board.isRefetching} onRefresh={() => void board.refetch()} tintColor={colors.accent} />
          }
        >
          {shown.length === 0 ? (
            <Empty
              title={all.length ? "Nothing matches" : "No open tickets right now"}
              body={all.length ? "Try another category, or clear the search." : "New tickets in your categories show up here."}
            />
          ) : (
            shown.map((x, i) => <Ticket key={x.id} x={x} first={i === 0} />)
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

function Ticket({ x, first }: { x: BoardTicket; first: boolean }) {
  const meta = [budgetText(x.budget), x.dueAt ? `due ${fmtDay(x.dueAt)}` : null, x.application?.name ?? null]
    .filter(Boolean)
    .join(" · ");

  return (
    <Row
      first={first}
      title={x.title}
      meta={meta}
      meta2={x.categories.join(", ") || undefined}
      right={x.forYou ? <Pill label="FOR YOU" tone="accent" /> : null}
      onPress={() => router.push({ pathname: "/freelancer/ticket/[id]", params: { id: x.id } })}
    />
  );
}
