import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import {
  Button,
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
} from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { Bell } from "../../src/components/Bell";
import { AskSheet } from "../../src/components/AskSheet";
import { api, errorText, fmtDay, plainTitle, type ApprovalItem, type Task } from "../../src/lib/api";
import { useAuth, useRoles } from "../../src/lib/auth";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { colors, hairline, radius, space, type as t } from "../../src/theme";

/* Screen 2 — Home.
 *
 * One question: what is waiting for me. Approvals first because somebody is
 * blocked on them, then my own work. Everything else lives behind a tab. */
export default function Home() {
  const { me } = useAuth();
  const { canApprove, canSeeTasks } = useRoles();
  const online = useOnline();
  const [ask, setAsk] = useState<string | null>(null);

  const tasks = useQuery({
    queryKey: keys.tasks,
    queryFn: () => api.myTasks(true),
    enabled: canSeeTasks,
  });

  // Gated on me.pages.approvals, the same flag the web app routes on. A member
  // makes no call at all rather than collecting a 403.
  const approvals = useQuery({
    queryKey: keys.approvals("pending"),
    queryFn: () => api.approvals("pending"),
    enabled: canApprove,
  });

  const firstName = me?.fullName?.split(" ")[0] ?? "there";
  const waiting = approvals.data?.items.filter((a) => a.myStatus === "PENDING") ?? [];
  const refreshing = tasks.isRefetching || approvals.isRefetching;

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={colors.accent}
            onRefresh={() => {
              void tasks.refetch();
              void approvals.refetch();
            }}
          />
        }
      >
        <LargeTitle
          kicker={me?.company.name ?? "Vega Rey"}
          title={`Good day, ${firstName}`}
          right={<Bell />}
        />

        {/* Workflow 1, step 1. The one filled control on the screen, so there
            is never a question about where a question goes. */}
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
          {/* Three tap targets side by side, not one inside another: a
              Pressable nested in a Pressable is a button inside a button, which
              the web build rejects outright and which swallows the inner tap. */}
          <View style={s.ask}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ask Vega Rey"
              onPress={() => setAsk("")}
              style={({ pressed }) => [s.askHead, pressed ? { opacity: 0.6 } : null]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <Icon name="spark" size={17} color={colors.accent} />
                <Text style={[t.label, { color: colors.accent }]}>Ask Vega Rey</Text>
              </View>
              <Text style={[t.h2, { marginTop: space.sm }]}>What do you need?</Text>
            </Pressable>
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: space.md }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ask a person"
                onPress={() => setAsk("@")}
                style={({ pressed }) => [s.quick, pressed ? { opacity: 0.6 } : null]}
                hitSlop={6}
              >
                <Text style={[t.small, { color: colors.accent, fontFamily: "Inter_600SemiBold" }]}>Ask a person</Text>
              </Pressable>
              <View style={{ flex: 1 }} />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Write a question"
                onPress={() => setAsk("")}
                style={({ pressed }) => [s.sendDot, pressed ? { opacity: 0.8 } : null]}
              >
                <Icon name="send" size={19} color={colors.accentInk} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* The heading comes off with the last decision. A full Empty block here
            cost a third of the first screen to say "nothing", and pushed the
            work you do have below the fold; the section that follows this one
            hides itself the same way. Loading and failure still show, because
            those are not the same as "nothing waiting". */}
        {canApprove && !(approvals.isSuccess && waiting.length === 0) ? (
          <Section label={waiting.length ? `Waiting on you · ${waiting.length}` : "Waiting on you"}>
            {approvals.isPending ? (
              <Skeleton rows={2} />
            ) : approvals.isError ? (
              /* This used to be one oxblood sentence with nothing to press, while
                 the block eight lines below offered a full retry. Same screen,
                 same kind of failure, so now the same treatment. */
              <ErrorState
                message={errorText(approvals.error)}
                {...errorParts(approvals.error)}
                onRetry={() => void approvals.refetch()}
              />
            ) : (
              waiting.slice(0, 4).map((item, i) => <ApprovalRow key={item.requestId} item={item} first={i === 0} />)
            )}
          </Section>
        ) : null}

        {canSeeTasks ? (
          <Section
            label="Your work"
            right={<Button variant="quiet" iconOnly icon="list" label="All" onPress={() => router.push("/(tabs)/tasks")} />}
          >
            {tasks.isPending ? (
              <Skeleton rows={3} />
            ) : tasks.isError ? (
              <ErrorState message={errorText(tasks.error)} {...errorParts(tasks.error)} onRetry={() => void tasks.refetch()} />
            ) : tasks.data!.tasks.length === 0 ? (
              <Empty title="Nothing assigned" body="Work sent to you will appear here." />
            ) : (
              tasks.data!.tasks
                .slice(0, 6)
                .map((task, i) => <TaskRow key={task.id} task={task} first={i === 0} meId={me?.id} />)
            )}
          </Section>
        ) : null}

        {/* Always, not only when the screen would otherwise be bare.
            Measured: every account in the workspace has both pages.approvals
            and pages.tasks, so the "neither" case this started as could never
            be reached by anyone signed in — the empty Home it was drawn from
            was the signed-out state, which the gate in app/_layout.tsx now
            prevents. Your own questions are worth a section on their own. */}
        <Asked bare={!canApprove && !canSeeTasks} />

        {/* A third door, and the only one outside the More tab: a proposal
            waiting on you is work, and work belongs on Home. Silent when
            there is none, so Home does not grow a heading for nothing. */}
        <ProposalsWaiting />
      </ScrollView>

      <AskSheet
        visible={ask !== null}
        initialText={ask ?? ""}
        onClose={() => setAsk(null)}
        onSent={(sent) => {
          setAsk(null);
          router.push({
            pathname: "/(tabs)/requests",
            params: { sent: sent.requestId, conv: sent.conversationId, ref: sent.ref },
          });
        }}
      />
    </Screen>
  );
}

/* What you asked.
 *
 * Home only ever knew approvals and tasks, so somebody who has neither — most
 * of the workspace — got an ask card and one sentence on the screen they open
 * most. Their own questions are the thing they do have, and the Requests tab
 * has already put them in the cache under this exact key, so for anyone who
 * has opened that tab this block costs nothing. */
const MINE = { mine: "true" } as const;

function Asked({ bare }: { bare: boolean }) {
  const q = useQuery({ queryKey: keys.requests(MINE), queryFn: () => api.requests(MINE) });
  const rows = q.data?.requests ?? [];

  /* Quiet unless there is something to say. The blocks above already carry the
     screen for most people; a third heading reading "none" would be noise. The
     exception is a Home with nothing else on it, which still needs to say what
     the screen is for. */
  if (q.isPending) return bare ? <Skeleton rows={3} /> : null;
  if (q.isError) {
    return bare ? (
      <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
    ) : null;
  }
  if (rows.length === 0) {
    return bare ? (
      <Empty title="Ask Vega anything" body="Your questions and their answers will show up here." />
    ) : null;
  }

  return (
    <Section label="What you asked" right={<Button variant="quiet" iconOnly icon="list" label="All" onPress={() => router.push("/(tabs)/requests")} />}>
      {rows.slice(0, 5).map((r, i) => (
        <Row
          key={r.id}
          first={i === 0}
          title={plainTitle(r.description)}
          /* Where it went, not what state the row is in: "Sent to Ruskin" is
             what you remember about your own question, not "ASSIGNED". */
          meta={[r.ref, r.allocatedTo.label, fmtDay(r.sentAt)].filter(Boolean).join(" \u00b7 ")}
          right={<Pill label={r.statusLabel} tone={r.repliedAt ? "ok" : "default"} />}
          onPress={() => router.push({ pathname: "/request/[id]", params: { id: r.id } })}
        />
      ))}
    </Section>
  );
}

function ProposalsWaiting() {
  const { pages } = useRoles();
  const on = pages?.proposals !== false;
  const q = useQuery({ queryKey: keys.proposals, queryFn: () => api.proposals(), enabled: on });

  /* needsMe is the server's own answer, the same field the Proposals screen
     counts its "Waiting for me" chip from — not a guess made here. */
  const rows = (q.data?.proposals ?? []).filter((p) => p.needsMe);
  if (!on || rows.length === 0) return null;

  return (
    <Section
      label={`Proposals waiting · ${rows.length}`}
      right={<Button variant="quiet" iconOnly icon="list" label="All" onPress={() => router.push("/proposals")} />}
    >
      {rows.slice(0, 3).map((p, i) => (
        <Row
          key={p.id}
          first={i === 0}
          title={p.title}
          meta={[p.ref, p.createdBy.fullName].filter(Boolean).join(" · ")}
          onPress={() => router.push({ pathname: "/proposal/[id]", params: { id: p.id } })}
        />
      ))}
    </Section>
  );
}

function ApprovalRow({ item, first }: { item: ApprovalItem; first: boolean }) {
  const kinds = item.mine.map((m) => (m.kind === "BUDGET" ? "Budget" : m.industry ?? "Industry"));
  const amount = item.classification?.budget;
  return (
    <Row
      first={first}
      title={item.question}
      meta={[item.ref, item.asker?.fullName, fmtDay(item.askedAt)].filter(Boolean).join(" · ")}
      right={
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Pill label={kinds[0] ?? "Approval"} tone="accent" />
          {item.claim === "TAKEN" ? <Text style={t.label}>Taken</Text> : null}
          {amount ? <Text style={t.label}>{amount.currency}</Text> : null}
        </View>
      }
      onPress={() => router.push({ pathname: "/approval/[id]", params: { id: item.requestId } })}
    />
  );
}

function TaskRow({ task, first, meId }: { task: Task; first: boolean; meId?: string }) {
  const running = (task.timers?.length ?? 0) > 0;
  /* Who gave it, unless that was you: on Home the owner was your own name on
     every row, which told you nothing and crowded the date out. */
  const giver = task.owner.id === meId ? null : task.owner.fullName;
  return (
    <Row
      first={first}
      title={task.title}
      meta={[giver, fmtDay(task.dueAt), task.statusLabel].filter(Boolean).join(" · ")}
      right={
        running ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name="clock" size={16} color={colors.accent} />
            <Text style={[t.label, { color: colors.accent }]}>Running</Text>
          </View>
        ) : task.progress != null && task.progress > 0 ? (
          <Pill label={`${task.progress}%`} tight />
        ) : null
      }
      onPress={() => router.push({ pathname: "/task/[id]", params: { id: task.id } })}
    />
  );
}

const s = StyleSheet.create({
  ask: {
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
    padding: space.lg,
  },
  askHead: { paddingBottom: space.xs },
  quick: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.wash,
  },
  sendDot: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
});
