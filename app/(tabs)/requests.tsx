import { useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  Skeleton,
  OfflineBar,
  PendingRow,
  Pill,
  Row,
  Screen,
} from "../../src/components/ui";
import { AskSheet } from "../../src/components/AskSheet";
import { SentBar } from "../../src/components/SentBar";
import { api, errorText, fmtTime, modelName, OPEN_STATUSES, plainTitle, type RequestRow } from "../../src/lib/api";
import { useAuth } from "../../src/lib/auth";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { colors, hairline, radius, space, type as t } from "../../src/theme";

/* Screen 5 — Requests.
 *
 * Every question that has been asked, and what happened to it. The filter is
 * screen-local state that goes straight into the queryKey, so each tab keeps
 * its own cached page and switching back is instant. */
/* The four the server takes, spelled the way it takes them.
 *
 * These were "ANSWERED" and "FAILED" - the DB's own status values - and both
 * answered 400 VALIDATION_ERROR, so two of the four chips showed an error
 * instead of a list. The query enum is lowercase and its members are not the
 * DB statuses: "completed", not "answered", and "pending" stands for the whole
 * open group (PENDING, ASSIGNED, IN_PROGRESS, WAITING_EMPLOYE, WAITING_AI -
 * requests.service.ts STATUS_GROUPS).
 *
 * The fifth chip was "open=true", which /requests has no such parameter for -
 * the validator dropped it and the chip quietly listed everything. These keys
 * are also exactly the keys of the response's `summary`, so the counts beside
 * each label now resolve instead of coming back undefined. */
const FILTERS = [
  { key: "", label: "All" },
  { key: "pending", label: "Running" },
  { key: "completed", label: "Answered" },
  { key: "failed", label: "Failed" },
  { key: "cancelled", label: "Stopped" },
] as const;

/* The model the question was *sent to*, which is a different column from the
 * one that answered it.
 *
 * The parameter is `modelChoice`, not `model`. /requests has no `model` at
 * all — measured, `?model=claude-sonnet-5-5` and `?model=nope` both come
 * back with the full list, because the validator drops an unknown key in
 * silence. `modelChoice` is an enum and a wrong value is a 400, so these
 * five strings are the server's own, spelled its way. CHATGPT is here with
 * nothing behind it yet; it is a real choice the backend accepts, and a chip
 * that answers "none of those" is worth more than a missing chip. */
const MODELS = [
  { key: "", label: "Any model" },
  { key: "VEGA_REY", label: "Vega Rey" },
  { key: "CLAUDE", label: "Claude" },
  { key: "CHATGPT", label: "ChatGPT" },
  { key: "VEGA_AGENT", label: "Agent" },
] as const;

export default function Requests() {
  const [filter, setFilter] = useState<string>("");
  const [model, setModel] = useState<string>("");
  const [search, setSearch] = useState("");
  const [q2, setQ2] = useState("");
  const online = useOnline();
  const [ask, setAsk] = useState<string | null>(null);

  /* Workflow 1, step 3. Home hands the just-sent request over in the route
     params rather than in a store: the send is a one-off event, it belongs to
     this navigation, and a param dies with it instead of lingering in memory
     after the bar is dismissed. */
  const params = useLocalSearchParams<{ sent?: string; conv?: string; ref?: string }>();
  // A send made from the sheet on this screen; a param cannot carry that one.
  const [here, setHere] = useState<{ id: string; conv: string; ref?: string } | null>(null);
  // Dismissal is remembered by id rather than by clearing the source, because
  // the param is not ours to clear and mirroring it into state would mean a
  // cascading render on every arrival.
  const [dismissed, setDismissed] = useState<string | null>(null);
  const latest =
    here ?? (params.sent && params.conv ? { id: params.sent, conv: params.conv, ref: params.ref } : null);
  const sent = latest && latest.id !== dismissed ? latest : null;

  /* Typing is not a query. Each keystroke would be its own cache entry and
     its own round trip, so the box holds the letters and `q2` holds what the
     server has been asked — settled 350 ms after you stop. The setState is
     inside the timer callback, not in the effect body, which is what
     react-hooks/set-state-in-effect actually forbids. */
  useEffect(() => {
    const id = setTimeout(() => setQ2(search.trim()), 350);
    return () => clearTimeout(id);
  }, [search]);

  const query = {
    ...(filter ? { status: filter } : {}),
    ...(model ? { modelChoice: model } : {}),
    ...(q2 ? { q: q2 } : {}),
  };

  const q = useQuery({
    queryKey: keys.requests(query),
    queryFn: () => api.requests(query),
    placeholderData: (prev) => prev,
  });

  const rows = q.data?.requests ?? [];

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="Requests"
        kicker={
          q.data
            ? q2 || model
              ? `${q.data.total} found`
              : filter
                ? `${q.data.total} ${(FILTERS.find((f) => f.key === filter)?.label ?? "").toLowerCase()}`
                : `${q.data.total} in all`
            : undefined
        }
        right={<Button label="Numbers" variant="quiet" onPress={() => router.push("/requests/stats")} />}
      />

      {/* A labelled Field was the first try and it cost about 160px of a
          812px screen — title, label, box, then two chip rows, and the list
          started below the fold. A search box does not need a label when it
          says "Search questions" inside it, so this is one pill the height
          of a chip. */}
      <View style={s.searchRow}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search questions"
          placeholderTextColor={colors.dim}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[t.body, s.search]}
          accessibilityLabel="Search questions"
        />
        {search ? (
          <Pressable
            onPress={() => setSearch("")}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Clear the search"
          >
            <Text style={[t.small, { color: colors.dim }]}>Clear</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Both rows scroll sideways. Five status chips do not fit across a
          phone — "Stopped" was cut in half at the edge — and a row that
          overflows in silence is a filter nobody knows is there. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.filters}
        style={s.strip}
        keyboardShouldPersistTaps="handled"
      >
        {FILTERS.map((f) => {
          const on = f.key === filter;
          /* The counts are the summary's own keys, so they only mean
             anything while the summary describes the same set the chips
             filter. A search narrows the set, so they come off. */
          const count = f.key && !q2 && !model ? q.data?.summary?.[f.key] : undefined;
          return (
            <Pressable key={f.key || "all"} onPress={() => setFilter(f.key)} style={[s.chip, on ? s.chipOn : null]}>
              <Text style={[t.small, on ? { color: colors.accentInk } : null]}>
                {f.label}
                {count != null ? ` ${count}` : ""}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={s.filters}
        style={s.strip}
        keyboardShouldPersistTaps="handled"
      >
        {MODELS.map((m) => {
          const on = m.key === model;
          return (
            <Pressable key={m.key || "any"} onPress={() => setModel(m.key)} style={[s.chip, on ? s.chipOn : null]}>
              <Text style={[t.small, on ? { color: colors.accentInk } : null]}>{m.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {q.isPending ? (
        <Skeleton rows={6} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : rows.length === 0 ? (
        /* "Nothing matched" and "you have never asked anything" are not the
           same empty, and offering "Ask something" for the first is a
           non-sequitur — the question you want is already typed. */
        q2 || model || filter ? (
          <Empty
            title="Nothing matched"
            body="No question here fits those filters. Try fewer of them, or different words."
            action={{
              label: "Clear the filters",
              onPress: () => {
                setSearch("");
                setQ2("");
                setModel("");
                setFilter("");
              },
            }}
          />
        ) : (
          <Empty
            title="No requests yet"
            body="Everything you ask Vega Rey shows up here, with how long it took and what it cost."
            action={{ label: "Ask something", onPress: () => setAsk("") }}
          />
        )
      ) : (
        /* The longest list in the app — measured at 83 rows — and the only
           one where a ScrollView over .map() was building every row whether
           or not it was ever on screen. FlatList renders the window. */
        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />
          }
          /* The row the server already has but this page has not refetched
              yet. Drawn from what the send returned, replaced the moment the
              real row arrives — not kept in parallel with it. */
          ListHeaderComponent={
            sent && !rows.some((r) => r.id === sent.id) ? (
              <PendingRow title="Sending…" meta={sent.ref} first />
            ) : undefined
          }
          renderItem={({ item, index }) => (
            <RequestRowView row={item} first={index === 0 && !sent} justSent={item.id === sent?.id} />
          )}
          keyboardShouldPersistTaps="handled"
          windowSize={9}
          initialNumToRender={12}
        />
      )}

      {sent ? (
        <SentBar
          requestId={sent.id}
          conversationId={sent.conv}
          requestRef={sent.ref}
          onDismiss={() => setDismissed(sent.id)}
        />
      ) : null}

      <AskSheet
        visible={ask !== null}
        initialText={ask ?? ""}
        onClose={() => setAsk(null)}
        onSent={(s2) => {
          setAsk(null);
          setHere({ id: s2.requestId, conv: s2.conversationId, ref: s2.ref });
        }}
      />
    </Screen>
  );
}

/* The two request kinds the web badges. Anything else is a plain question
   and gets no badge. */
const TYPE_LABEL: Record<string, string | undefined> = { TASK: "Task", MENTION: "@ question" };

function RequestRowView({
  row,
  first,
  /** The one this screen has just put out: a beat of wash, then nothing. */
  justSent,
}: {
  row: RequestRow;
  first: boolean;
  justSent?: boolean;
}) {
  const { me } = useAuth();
  const open = OPEN_STATUSES.includes(row.status);
  /* Your own name on every row of your own questions is a column of "Founder"
     that pushes the model and the timing off the end of the line. */
  const asker = row.asker && row.asker.id !== me?.id ? row.asker.fullName : null;
  const tone = row.status === "FAILED" ? "warn" : open ? "accent" : "ok";
  return (
    <Row
      highlight={justSent}
      first={first}
      title={plainTitle(row.description)}
      /* allocatedTo.label, not modelChoice: the choice is an enum the server
         names elsewhere ("CLAUDE"), while the label is what actually answered
         - "Claude Haiku 5.5", or a person's name. Before anything is picked it
         is empty, so modelName of the choice is the fallback. */
      /* Two lines, the way the web's Who column is two lines: who asked and
         where they sit, then what answered and when. One line held five
         facts and ellipsized the last two on every row; splitting it is what
         lets the department and the reply time be here at all.
         row.took joins the meta rather than sitting under the pill: with two
         different things in the right column, a row without a duration drew
         its pill at a different height from the row above it. */
      meta={[row.ref, asker, asker ? row.asker?.department : null].filter(Boolean).join(" · ")}
      meta2={[
        row.allocatedTo.label || modelName(row.modelChoice),
        `sent ${fmtTime(row.sentAt)}`,
        /* Sent and replied, not one or the other. A question asked at 09:00
           and answered at 16:40 is a different fact from one answered at
           09:02, and the single timestamp hid which you were looking at. */
        row.repliedAt ? `replied ${fmtTime(row.repliedAt)}` : null,
        row.took,
      ]
        .filter(Boolean)
        .join(" · ")}
      right={
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          {/* What kind of thing this is, which the web prints as a badge
              beside the question. Only drawn when it is not an ordinary
              question — a "Question" pill on 80 of 84 rows says nothing. */}
          {TYPE_LABEL[row.requestType] ? <Pill label={TYPE_LABEL[row.requestType]!} /> : null}
          <Pill label={row.statusLabel} tone={tone} />
        </View>
      }
      onPress={() => router.push({ pathname: "/request/[id]", params: { id: row.id } })}
    />
  );
}

const s = StyleSheet.create({
  filters: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  /* Without this a horizontal ScrollView in a column takes a share of the
     height and the chips get squeezed to a sliver. */
  strip: { flexGrow: 0, flexShrink: 0 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginHorizontal: space.lg,
    marginBottom: space.md,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  search: { flex: 1, paddingVertical: 9, color: colors.ink },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
