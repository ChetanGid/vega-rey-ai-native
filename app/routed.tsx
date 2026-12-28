import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { Empty, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton } from "../src/components/ui";
import { useOnline } from "../src/lib/useOnline";
import { Chip, chipRow } from "../src/components/Sheet";
import { errorText, fmtTime, type RoutedItem } from "../src/lib/api";
import { isWithYou, useRouted } from "../src/lib/routed";
import { colors, space, type as t } from "../src/theme";

/* Workflow 8, step 1 — the queue the Central Agent aimed at you.
 *
 * "Waiting for me" is the client filtering on routingStatus === WITH_LEAD,
 * not a server parameter: /routed?open=false already returns WITH_LEAD and
 * REPLIED together, so both chips come out of one request. */
export default function Routed() {
  const online = useOnline();
  const q = useRouted();
  const [chip, setChip] = useState(0);

  const shown = chip === 0 ? q.items.filter(isWithYou) : q.items;

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Routed to you",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
        Requests the Central Agent sent to you because you lead that department
      </Text>

      <View style={[chipRow, { paddingHorizontal: space.lg, paddingVertical: space.md }]}>
        <Chip
          label={`Waiting for me${q.waiting ? ` (${q.waiting})` : ""}`}
          on={chip === 0}
          onPress={() => setChip(0)}
        />
        <Chip label="Everything" on={chip === 1} onPress={() => setChip(1)} />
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
          <Skeleton rows={4} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : shown.length === 0 ? (
          <Empty
            title={chip === 0 ? "Nothing waiting on you" : "Nothing has been routed to you"}
            body={
              chip === 0
                ? "When the Agent decides a request belongs to your department, it lands here."
                : "The Agent routes a request to the lead of whichever department it reads the request as belonging to."
            }
          />
        ) : (
        
          shown.map((item, i) => (
            <Item key={item.id} item={item} first={i === 0} />
          ))
        
        )}
      </ScrollView>
    </Screen>
  );
}

function Item({ item, first }: { item: RoutedItem; first: boolean }) {
  const live = isWithYou(item);
  return (
    <Row
      first={first}
      title={item.question}
      /* Who asked and which department it was read as, in that order: you
         answer a person, and the department is why it came to you. */
      meta={`${item.ref} · ${item.asker?.fullName ?? "Someone"}${item.department?.name ? ` · ${item.department.name}` : ""}`}
      highlight={live}
      onPress={() => router.push({ pathname: "/routed/[id]", params: { id: item.id } })}
      right={
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Pill label={live ? "Waiting for you" : "Replied"} tone={live ? "warn" : "ok"} />
          <Text style={t.small}>{fmtTime(item.repliedAt ?? item.decidedAt ?? item.sentAt)}</Text>
        </View>
      }
    />
  );
}
