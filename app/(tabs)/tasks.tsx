import { useEffect, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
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
import { api, errorText, fmtDay, fmtDuration, fmtTime, type Task, type TaskDetail } from "../../src/lib/api";
import { NewTask } from "../../src/components/NewTask";
import { ReassignTask } from "../../src/components/ReassignTask";
import { SwipeRow } from "../../src/components/SwipeRow";
import { TaskMenu } from "../../src/components/TaskMenu";
import { useFlash } from "../../src/lib/flash";
import { groupByDue } from "../../src/lib/dates";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { useAuth } from "../../src/lib/auth";
import { colors, space, type as t } from "../../src/theme";

/**
 * The running timer is server state: timerStart returns startedAt and
 * teamLive carries it for everyone. The ticking below is derived display,
 * not state — which is why no store appears anywhere in this file.
 */
function useTicker(startedAt: string | null) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!startedAt) return;
    const from = new Date(startedAt).getTime();
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - from) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt]);
  return seconds;
}

export default function Tasks() {
  const qc = useQueryClient();
  const online = useOnline();

  const tasks = useQuery({ queryKey: keys.tasks, queryFn: () => api.myTasks(true) });

  /* Workflow 2, step 4 - "Yours and theirs".
     /tasks?open=true&given=true is work I handed out. It includes tasks I gave
     myself, which are already in the list below, so those are dropped here
     rather than printed twice. */
  const given = useQuery({ queryKey: keys.given, queryFn: () => api.myTasks(true, true) });

  /* The one-beat highlight. Keyed on the id the assign sheet navigated with,
     so it marks the row that was just made and never fires again on a refresh
     - the param is gone the next time this screen is reached. */
  const { gave } = useLocalSearchParams<{ gave?: string }>();
  const live = useQuery({
    queryKey: keys.teamLive,
    queryFn: () => api.teamLive(),
    // Poll only while the app is in front; focusManager handles the rest.
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const { me } = useAuth();
  const handedOut = (given.data?.tasks ?? []).filter((task) => task.assignee && task.assignee.id !== me?.id);

  /* Waiting on you: the giver's side of the lifecycle. The backend has a
     dedicated filter for it — /tasks?open=true&approvals=true — so this is
     one request, not a scan of every task. */
  const approvals = useQuery({ queryKey: keys.taskApprovals, queryFn: () => api.myApprovals() });

  /* Same query key the Projects screen and the sheet's own picker use, so the
     three share one cache entry and this gate costs no extra request. */
  const projects = useQuery({ queryKey: keys.projects, queryFn: () => api.projects() });
  const canGive = (projects.data?.projects ?? []).some((p) => p.manages);
  const [giving, setGiving] = useState(false);

  const people = live.data?.people ?? [];
  // Pick my own timer by id. people[0] happened to be me only while I was the
  // only person running one.
  const mine = people.find((p) => p.employeId === me?.id) ?? null;
  const others = people.filter((p) => p.employeId !== me?.id);
  const elapsed = useTicker(mine?.startedAt ?? null);

  const say = useFlash();

  /* The row being held, and the task being handed on. Both hold the whole
     row rather than an id so the sheet's title stays right while it animates
     away — an id would read from a list the mutation has already changed. */
  const [held, setHeld] = useState<Task | null>(null);
  const [handing, setHanding] = useState<TaskDetail | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.tasks });
    void qc.invalidateQueries({ queryKey: keys.given });
    void qc.invalidateQueries({ queryKey: keys.teamLive });
    void qc.invalidateQueries({ queryKey: keys.taskApprovals });
  };

  /* Done, from the row. The request goes out at once — undo sends the
     reverse, it does not hold the first call back — and COMPLETED →
     IN_PROGRESS is a real inverse on the server, which is why this action is
     allowed to live behind a gesture at all.
     The one asymmetry: /tasks/:id/status takes IN_PROGRESS, BLOCKED,
     COMPLETED or CANCELLED and nothing else, so a task that was "To do"
     comes back as "In progress" rather than exactly where it was. The work
     is restored; the label moves one step. */
  const finish = useMutation({
    mutationFn: (task: Task) => api.taskStatus(task.id, "COMPLETED"),
    onSuccess: (_r, task) => {
      refresh();
      say(`${task.title} marked done`, {
        undo: async () => {
          await api.taskStatus(task.id, "IN_PROGRESS");
          refresh();
        },
      });
    },
    onError: (e) => say(errorText(e)),
  });

  /* The hold-menu's "hand it on" needs the full task (the reassign sheet
     ranks the project's members), and the list only carries the summary. */
  const open = useMutation({
    mutationFn: (id: string) => api.task(id),
    onSuccess: (r) => setHanding(r.task),
    onError: (e) => say(errorText(e)),
  });

  const start = useMutation({
    mutationFn: (taskId: string) => api.timerStart(taskId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.teamLive });
      void qc.invalidateQueries({ queryKey: keys.tasks });
    },
  });
  const stop = useMutation({
    mutationFn: (taskId: string) => api.timerStop(taskId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.teamLive });
      void qc.invalidateQueries({ queryKey: keys.tasks });
    },
  });

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={tasks.isRefetching || given.isRefetching}
            onRefresh={() => {
              void tasks.refetch();
              void given.refetch();
            }}
            tintColor={colors.accent}
          />
        }
        contentContainerStyle={{ paddingBottom: space.xxl }}
      >
        {/* Two doors. Tasks are only ever created inside a project — here and
            on the web both — and until now the one way to reach a project was
            the More tab, which is where a newcomer looking for "where do tasks
            come from" never thinks to look. "Give a task" skips that trip: the
            sheet asks which project as its first step. It appears only for
            people who manage a project, so it never offers work it cannot do. */}
        <LargeTitle
          title="Tasks"
          right={
            <View style={{ flexDirection: "row", gap: space.sm }}>
              {canGive ? <Button variant="quiet" iconOnly icon="addTask" label="Give a task" onPress={() => setGiving(true)} /> : null}
              <Button variant="quiet" iconOnly icon="folder" label="Projects" onPress={() => router.push("/projects")} />
            </View>
          }
        />

        {approvals.data?.tasks.length ? (
          <Section label={`Waiting on you · ${approvals.data.tasks.length}`}>
            {approvals.data.tasks.map((task, i) => (
              <Row
                key={task.id}
                first={i === 0}
                title={task.title}
                meta={[task.assignee?.fullName, "says it is done", fmtDay(task.dueAt)]
                  .filter(Boolean)
                  .join(" · ")}
                right={<Pill label="Decide" tone="warn" />}
                onPress={() => router.push({ pathname: "/task/[id]", params: { id: task.id } })}
              />
            ))}
          </Section>
        ) : null}

        {handedOut.length ? (
          <Section label={`Given by you \u00b7 ${handedOut.length}`}>
            {handedOut.slice(0, 8).map((task, i) => (
              <Row
                key={task.id}
                first={i === 0}
                highlight={task.id === gave}
                title={task.title}
                meta={[task.assignee?.fullName, task.project?.name, fmtDay(task.dueAt), task.statusLabel]
                  .filter(Boolean)
                  .join(" \u00b7 ")}
                right={task.id === gave ? <Pill label="New" tone="warn" /> : undefined}
                onPress={() => router.push({ pathname: "/task/[id]", params: { id: task.id } })}
              />
            ))}
          </Section>
        ) : null}

        {mine ? (
          <Section label="Your timer">
            <View style={{ paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface }}>
              <Text style={t.h3}>{mine.taskTitle}</Text>
              <Text style={[t.mono, { fontSize: 28, lineHeight: 34, color: colors.accent, marginTop: space.sm }]}>
                {fmtDuration(elapsed)}
              </Text>
              <View style={{ marginTop: space.md }}>
                <Button
                  label="Stop timer"
                  variant="secondary"
                  loading={stop.isPending}
                  onPress={() => stop.mutate(mine.taskId)}
                />
              </View>
            </View>
          </Section>
        ) : null}

        {/* Working now — live timers across the team.
            No presence and no green dots: a row appears here only because
            someone started a timer, which is a fact, not an inference from
            whether their phone is awake. */}
        {others.length ? (
          <Section label={`Working now · ${others.length}`}>
            {others.map((p, i) => (
              <Row
                key={p.timerId}
                first={i === 0}
                title={p.fullName}
                meta={[p.taskTitle, `since ${fmtTime(p.startedAt)}`].filter(Boolean).join(" · ")}
                right={<LiveFor startedAt={p.startedAt} />}
                onPress={() => router.push({ pathname: "/task/[id]", params: { id: p.taskId } })}
              />
            ))}
          </Section>
        ) : null}

        {tasks.isPending ? (
          <View style={{ paddingVertical: space.xl }}>
            <Skeleton rows={5} />
          </View>
        ) : tasks.isError ? (
          <ErrorState message={errorText(tasks.error)} {...errorParts(tasks.error)} onRetry={() => void tasks.refetch()} />
        ) : tasks.data!.tasks.length === 0 ? (
          <Empty title="Nothing assigned" body="Work sent to you will appear here." />
        ) : (
          /* Grouped by when it is due, not by status — a list sorted by status
             describes the system, a list grouped by date describes your day. */
          groupByDue(tasks.data!.tasks, (task) => task.dueAt).map(({ bucket, rows }) => (
            <Section key={bucket} label={bucket}>
              {rows.map((task, i) => {
                const isRunning = mine?.taskId === task.id;
                return (
                  /* Swipe left for the two actions this row is ever about.
                     The visible Start button stays: a gesture is a shortcut
                     for people who know it is there, never the only way. */
                  <SwipeRow
                    key={task.id}
                    actions={[
                      {
                        label: isRunning ? "Stop" : "Start",
                        color: colors.accent,
                        ink: colors.accentInk,
                        onPress: () => (isRunning ? stop.mutate(task.id) : start.mutate(task.id)),
                      },
                      { label: "Done", color: colors.ok, ink: colors.accentInk, onPress: () => finish.mutate(task) },
                    ]}
                  >
                    <Row
                      first={i === 0}
                      title={task.title}
                      meta={[task.project?.name, task.owner.fullName, fmtDay(task.dueAt), task.statusLabel]
                        .filter(Boolean)
                        .join(" · ")}
                      right={
                        isRunning ? (
                          <Pill label="Running" tone="accent" />
                        ) : (
                          <Button
                            label="Start"
                            variant="quiet"
                            loading={start.isPending && start.variables === task.id}
                            onPress={() => start.mutate(task.id)}
                          />
                        )
                      }
                      onPress={() => router.push({ pathname: "/task/[id]", params: { id: task.id } })}
                      onLongPress={() => setHeld(task)}
                    />
                  </SwipeRow>
                );
              })}
            </Section>
          ))
        )}
      </ScrollView>
      <NewTask visible={giving} onClose={() => setGiving(false)} />
      <TaskMenu
        task={held}
        onClose={() => setHeld(null)}
        running={mine?.taskId === held?.id}
        subtitle={[held?.project?.name, held ? fmtDay(held.dueAt) : null].filter(Boolean).join(" · ") || undefined}
        onStart={() => (mine?.taskId === held?.id ? stop.mutate(held!.id) : start.mutate(held!.id))}
        onDone={() => held && finish.mutate(held)}
        /* The list's task summary carries no canManage, and asking the server
           just to find out whether to draw a row would be a request per hold.
           Whoever gave the task can always hand it on, so that is the test
           here; a project manager who did not give it still reaches reassign
           inside the task, which is where it has always lived. */
        onReassign={held && held.owner.id === me?.id ? () => open.mutate(held.id) : undefined}
      />
      {handing ? (
        <ReassignTask
          visible
          task={handing}
          onClose={() => setHanding(null)}
          onTask={() => {
            setHanding(null);
            refresh();
          }}
        />
      ) : null}

    </Screen>
  );
}

/** One person's running clock, ticking in the row. */
function LiveFor({ startedAt }: { startedAt: string }) {
  const seconds = useTicker(startedAt);
  return <Text style={[t.mono, { color: colors.accent }]}>{fmtDuration(seconds)}</Text>;
}
