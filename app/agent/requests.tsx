import { useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { Empty, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton } from "../../src/components/ui";
import { useOnline } from "../../src/lib/useOnline";
import { Chip, chipRow } from "../../src/components/Sheet";
import { errorText, fmtTime, type RoutedItem } from "../../src/lib/api";
import { FILTERS, routingLabel, routingTone, useAgentDashboard } from "../../src/lib/agent";
import { colors, fonts, hairline, space, type as t } from "../../src/theme";

/* Workflow 9, step 2 — every request, filtered.
 *
 * The chips are the server's own status values, not a client-side slice:
 * open, with_lead, awaiting_approval and replied are each a query, and "All"
 * sends no status at all. The search box is ?q=, which matches the question
 * text — measured: ?q=onboarding finds one, ?q=zzzz finds none. */
export default function AgentRequests() {
  const online = useOnline();
  const [chip, setChip] = useState(0);
  const [term, setTerm] = useState("");
  const [typed, setTyped] = useState("");

  const q = useAgentDashboard(FILTERS[chip]?.status, term);
  const items = q.data?.items ?? [];

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Requests",
          headerBackTitle: "Agent",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
        <TextInput
          value={typed}
          onChangeText={setTyped}
          /* Searching on every keystroke would fire a request a letter at a
             time against a 200-row query. The server searches on submit. */
          onSubmitEditing={() => setTerm(typed)}
          onBlur={() => setTerm(typed)}
          returnKeyType="search"
          placeholder="Search the question…"
          placeholderTextColor={colors.dim}
          style={search}
        />
      </View>

      <View style={[chipRow, { paddingHorizontal: space.lg, paddingVertical: space.md }]}>
        {FILTERS.map((f, i) => (
          <Chip key={f.label} label={f.label} small on={chip === i} onPress={() => setChip(i)} />
        ))}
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
        ) : items.length === 0 ? (
          <Empty
            title={term ? "Nothing matches that" : "Nothing under this filter"}
            body={
              term
                ? "The search reads the question text, not the reply."
                : "Try All — the other chips each ask the server for one routing status."
            }
          />
        ) : (
        
          <>
            <Text style={[t.label, { paddingHorizontal: space.lg, paddingBottom: space.sm }]}>
              {items.length} {items.length === 1 ? "request" : "requests"}
            </Text>
            {items.map((item, i) => (
              <Item key={item.id} item={item} first={i === 0} />
            ))}
        
          </>
        
        )}
      </ScrollView>
    </Screen>
  );
}

function Item({ item, first }: { item: RoutedItem; first: boolean }) {
  /* Who it went to matters more than who asked, on this screen: you are
     reading the Agent's decisions, not your own inbox. */
  const to =
    item.lead?.fullName ??
    (item.routingStatus === "UNASSIGNED" ? "Nothing points to one department" : "Central Agent");
  return (
    <Row
      first={first}
      title={item.question}
      meta={`${item.ref} · ${item.asker?.fullName ?? "Someone"} · ${to}`}
      /* The web gives the reply its own column, two lines clamped. On a
         phone it goes under the meta: reading the Agent's decisions without
         what it actually said means opening every row to find out. */
      meta2={item.reply ? item.reply.replace(/\s+/g, " ").trim() : undefined}
      onPress={() => router.push({ pathname: "/agent/[id]", params: { id: item.id } })}
      right={
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Pill label={routingLabel(item.routingStatus)} tone={routingTone(item.routingStatus)} />
          <Text style={t.small}>{fmtTime(item.repliedAt ?? item.sentAt)}</Text>
        </View>
      }
    />
  );
}

const search = {
  borderWidth: hairline,
  borderColor: colors.line,
  backgroundColor: colors.surface,
  paddingHorizontal: space.md,
  paddingVertical: 10,
  fontFamily: fonts.body,
  fontSize: 15,
  color: colors.ink,
};
