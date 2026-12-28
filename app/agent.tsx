import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { Empty, errorParts, ErrorState, OfflineBar, Row, Screen, Skeleton, Stat } from "../src/components/ui";
import { useOnline } from "../src/lib/useOnline";
import { useRoles } from "../src/lib/auth";
import { errorText, type EngineInfo } from "../src/lib/api";
import { useAgentDashboard } from "../src/lib/agent";
import { colors, hairline, space, type as t } from "../src/theme";

/* Workflow 9, steps 1 and 5 — the Central Agent's desk.
 *
 * Six numbers and the engines. Every figure is a live count; the engine list
 * reads the server's own status rather than drawing seven engines working.
 * Today six of the seven are NOT_CONNECTED and this screen says so — which is
 * also the honest footnote under workflow 6, where the plan screens draw them
 * running. */
export default function Agent() {
  const online = useOnline();
  const { canSeeAgent } = useRoles();
  const q = useAgentDashboard(undefined, "");
  const s = q.data?.stats;

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Central Agent",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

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

        {!canSeeAgent ? (
          /* The server 403s this page for anyone without it, so the screen says
             why rather than showing an error nobody can act on. */
          <Empty
            title="This desk is not yours"
            body="The Central Agent's pipeline is for whoever runs it. Your own requests are on the Requests tab, and anything routed to you is under Routed to you."
          />
        ) : q.isPending ? (
          <Skeleton rows={6} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : (
          <>
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingVertical: space.sm }]}>
              Every Vega Rey request lands here. Anything that spends, pays, publishes or hires waits
              for its ministers first.
            </Text>

            <View style={{ borderTopWidth: hairline, borderBottomWidth: hairline, borderColor: colors.line }}>
              <Stat first label="Agent choosing" value={String(s?.triage ?? 0)} />
              <Stat label="Awaiting approval" value={String(s?.awaitingApproval ?? 0)} />
              <Stat label="With a lead" value={String(s?.withLead ?? 0)} />
              <Stat label="Needs assigning" value={String(s?.unassigned ?? 0)} />
              <Stat label="Replied" value={String(s?.replied ?? 0)} />
              <Stat label="Average reply" value={s?.avgReply ?? "—"} />
            </View>

            <Row
              first
              title="Every request"
              meta="All, open, awaiting approval, with a lead, replied — and search"
              onPress={() => router.push("/agent/requests")}
            />

            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
              Engines
            </Text>
            {(q.data?.engines ?? []).map((e, i) => (
              <Engine key={e.id} e={e} first={i === 0} />
            ))}
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.md }]}>
              {(q.data?.engines ?? []).filter((e) => e.status !== "ACTIVE").length} of{" "}
              {(q.data?.engines ?? []).length} are not wired up yet. The screen reads their real
              status rather than drawing them working.
            </Text>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Engine({ e, first }: { e: EngineInfo; first: boolean }) {
  const on = e.status === "ACTIVE";
  return (
    <Row
      first={first}
      title={e.label}
      meta={e.role}
      highlight={on}
      right={
        <Text style={[t.small, on ? { color: colors.accent, fontWeight: "600" } : null]}>
          {on ? "Active" : "Not connected"}
        </Text>
      }
    />
  );
}
