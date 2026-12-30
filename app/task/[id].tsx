import { useEffect, useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import Slider from "@react-native-community/slider";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  Loading,
  OfflineBar,
  Pill,
  Screen,
  Section,
} from "../../src/components/ui";
import { TaskAsk, TaskFiles, TaskRating } from "../../src/components/TaskExtras";
import { EditTask } from "../../src/components/EditTask";
import { ReassignTask } from "../../src/components/ReassignTask";
import { Icon } from "../../src/components/Icon";
import {
  api,
  errorText,
  fmtDay,
  fmtDuration,
  fmtTime,
  uploadTaskFile,
  type TaskDetail,
  type TaskFile,
} from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { pendingLines, pickFile } from "../../src/lib/tasks";
import { useOnline } from "../../src/lib/useOnline";
import { useAuth } from "../../src/lib/auth";
import { colors, fonts, hairline, radius, space, type as t } from "../../src/theme";

/* The task lifecycle — the "Paper · task lifecycle" board.
 *
 * Offered, Timer running, Thread and Done-waiting-on-you are not four screens
 * but four states of this one, because that is what the API models: a single
 * task whose status, timerRunning and doneRequested flags decide what you can
 * do with it. Routing between four routes would have meant inventing
 * navigation the data does not have.
 *
 * The states, measured against the backend rather than assumed:
 *
 *   ASSIGNED                      → Offered. Accept or decline.
 *   IN_PROGRESS                   → work. Timer, progress, thread.
 *   IN_PROGRESS + doneRequested   → said done, waiting on the giver.
 *   COMPLETED                     → closed.
 *
 * There is no OFFERED status: a new task arrives as ASSIGNED, labelled
 * "To do". And marking done does not always complete the task —
 * projects.service.ts:646 sends it for approval instead when the assignee
 * does not manage the project. Both paths are handled below. */
function useTicker(startedAt: string | null | undefined) {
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

export default function TaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const online = useOnline();

  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const [slider, setSlider] = useState<number | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  /* Files picked for the next comment. There is no staged upload: the file
     goes to the task the moment it is chosen and appears in Files above,
     where x-for-comment only stops the "a file was added" notification. The
     comment then claims it (POST /comments with fileIds), which moves it out
     of task.files and onto the thread entry. Abandon the comment and the file
     simply stays a task attachment — which is why this says "attached" and
     not "ready to send". */
  const [attached, setAttached] = useState<TaskFile[]>([]);

  const q = useQuery({ queryKey: keys.task(id), queryFn: () => api.task(id), enabled: !!id });
  const task = q.data?.task ?? null;

  const members = useQuery({
    queryKey: keys.project(task?.project?.id ?? ""),
    queryFn: () => api.project(task!.project!.id),
    enabled: !!task?.project?.id,
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.task(id) });
    void qc.invalidateQueries({ queryKey: keys.tasks });
    void qc.invalidateQueries({ queryKey: keys.teamLive });
    void qc.invalidateQueries({ queryKey: keys.taskApprovals });
  };

  const useAction = <T,>(fn: (v: T) => Promise<{ task: TaskDetail }>) =>
    // Every action returns the whole task, so the cache is written from the
    // response rather than refetched — the screen never shows a stale state
    // between the tap and the next GET.
    useMutation({
      mutationFn: fn,
      onSuccess: (res) => {
        qc.setQueryData(keys.task(id), res);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        refresh();
      },
    });

  /* Each is called unconditionally, once, in this order. */
  const accept = useAction(() => api.acceptTask(id));
  const decline = useAction((reason: string) => api.declineTask(id, reason));
  const startTimer = useAction(() => api.timerStart(id));
  const stopTimer = useAction(() => api.timerStop(id));
  const discardTimer = useAction(() => api.timerDiscard(id));
  const progress = useAction((v: number) => api.setProgress(id, v));
  const markDone = useAction((n: string) => api.taskStatus(id, "COMPLETED", n || undefined));
  const decide = useAction((v: { approve: boolean; note: string }) => api.decideDone(id, v.approve, v.note || undefined));
  const post = useAction((v: { body: string; ids: string[]; fileIds: string[] }) =>
    api.taskComment(id, v.body, v.ids, v.fileIds),
  );
  const decideEdit = useAction((v: { approve: boolean; note: string }) =>
    api.decideEdit(id, v.approve, v.note || undefined),
  );

  /* The files, rating and ask panels write the task back the same way every
     action here does, so they are handed the same setter rather than their
     own copy of the cache rules. */
  const { me } = useAuth();

  const onTask = (res: { task: TaskDetail }) => {
    qc.setQueryData(keys.task(id), res);
    refresh();
  };

  /* A file on a comment. Upload first with x-for-comment, hold the id, then
     send it with the comment body — there is no single call that does both. */
  const attach = useMutation({
    mutationFn: async () => {
      const file = await pickFile();
      if (!file) return null;
      return uploadTaskFile(id, file, { forComment: true });
    },
    onSuccess: (r) => {
      if (!r) return;
      qc.setQueryData(keys.task(id), r);
      /* task.files is every unclaimed file, oldest first, so the new one is
         last. Only a file with no event can be sent with a comment, and the
         server checks that again when the comment arrives. */
      const fresh = (r.task.files ?? []).at(-1);
      if (fresh) setAttached((f) => (f.some((x) => x.id === fresh.id) ? f : [...f, fresh]));
    },
  });

  const mine = task?.timers?.find((x) => x.mine) ?? null;
  const elapsed = useTicker(mine?.startedAt);
  const shown = slider ?? task?.progress ?? 0;

  const candidates = useMemo(
    () => (members.data?.project.members ?? []).filter((m) => !mentions.includes(m.id)),
    [members.data, mentions],
  );

  if (q.isPending) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "Task" }} />
        <Loading />
      </Screen>
    );
  }
  if (q.isError) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "Task" }} />
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }
  if (!task) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "Task" }} />
        <Empty title="Task not found" body="It may have been completed or reassigned." />
      </Screen>
    );
  }

  const offered = task.isAssignee && task.status === "ASSIGNED";
  const working = task.isAssignee && task.status === "IN_PROGRESS" && !task.doneRequested;
  const waitingOnMe = task.doneRequested && task.canApprove;
  const waitingOnThem = task.doneRequested && !task.canApprove;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: task.ref ?? "Task", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />
        }
      >
        <LargeTitle
          title={task.title}
          kicker={[task.project?.name, task.owner.fullName, fmtDay(task.dueAt)].filter(Boolean).join(" · ")}
        />

        <View style={{ flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md }}>
          <Pill
            label={task.doneRequested ? "Said done" : task.statusLabel}
            tone={task.doneRequested ? "warn" : task.status === "COMPLETED" ? "ok" : "default"}
          />
          {task.loggedSeconds ? <Pill label={`${Math.round(task.loggedSeconds / 60)}m logged`} /> : null}
          {task.pendingChange ? <Pill label="Change waiting" tone="warn" /> : null}
        </View>

        {/* Edit is open to anybody who can see the task — the server decides
            whether it lands or waits. Reassign is managers only and only while
            it is open, which is exactly when the server allows it. */}
        {task.status !== "COMPLETED" && task.status !== "CANCELLED" ? (
          <View style={{ flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md }}>
            <View style={{ flex: 1 }}>
              <Button
                variant="secondary"
                label={task.canManage ? "Change it" : "Ask for a change"}
                onPress={() => setEditOpen(true)}
              />
            </View>
            {task.canManage ? (
              <View style={{ flex: 1 }}>
                <Button variant="secondary" icon="swap" label="Reassign" onPress={() => setMoveOpen(true)} />
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Work that nobody here is going to do. The ticket form opens with
            the task's title and brief already in it, and is still filled in
            and sent by hand — the task itself is untouched either way. */}
        {task.canManage && me?.pages?.freelance && task.status !== "COMPLETED" && task.status !== "CANCELLED" ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
            <Button
              variant="quiet"
              icon="briefcase"
              label="Put it out to freelancers"
              onPress={() =>
                router.push({
                  pathname: "/ticket/new",
                  params: {
                    title: task.title,
                    ...(task.description ? { brief: task.description } : {}),
                    ...(task.project?.id ? { project: task.project.id } : {}),
                  },
                })
              }
            />
          </View>
        ) : null}

        {/* A change somebody else asked for, field by field. Only the owner or
            a manager sees the buttons (canApproveEdit); everybody else sees
            what is waiting and who it is with. */}
        {task.pendingChange ? (
          <Section label={task.canApproveEdit ? "A change is waiting for you" : "A change is waiting"}>
            <View style={s.pad}>
              {pendingLines(task).map((line) => (
                <View key={line.label} style={s.changeRow}>
                  <Text style={[t.small, { width: 96 }]}>{line.label}</Text>
                  <Text style={[t.body, { flex: 1 }, line.same ? { color: colors.muted } : null]}>
                    {line.same ? `${line.to} — unchanged` : `${line.from} → ${line.to}`}
                  </Text>
                </View>
              ))}
              {task.canApproveEdit ? (
                <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.md }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Approve"
                      loading={decideEdit.isPending && decideEdit.variables?.approve === true}
                      onPress={() => decideEdit.mutate({ approve: true, note: "" })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      variant="secondary"
                      label="Not this time"
                      loading={decideEdit.isPending && decideEdit.variables?.approve === false}
                      onPress={() => decideEdit.mutate({ approve: false, note: note.trim() })}
                    />
                  </View>
                </View>
              ) : (
                <Text style={[t.small, { marginTop: space.sm }]}>
                  {task.owner.fullName} decides. Only one change can wait at a time.
                </Text>
              )}
            </View>
          </Section>
        ) : null}

        {/* 1 · Offered — steps and "done when" up front, so accepting is informed. */}
        {offered ? (
          <Section label="Offered to you">
            {task.description ? (
              <View style={s.pad}>
                <Text style={t.body}>{task.description}</Text>
              </View>
            ) : (
              <View style={s.pad}>
                <Text style={t.small}>No brief was written. Ask before accepting.</Text>
              </View>
            )}
            <View style={[s.pad, { gap: space.sm }]}>
              <Button label="Accept" loading={accept.isPending} onPress={() => accept.mutate(undefined as never)} />
              <Field
                label="If you are declining, say why"
                value={note}
                onChangeText={setNote}
                placeholder="Reason"
                multiline
                style={{ minHeight: 64, textAlignVertical: "top" }}
              />
              <Button
                label="Decline"
                variant="secondary"
                disabled={!note.trim()}
                loading={decline.isPending}
                onPress={() => decline.mutate(note.trim())}
              />
            </View>
          </Section>
        ) : null}

        {/* 2 · Timer running — the elapsed time is the biggest thing on the screen. */}
        {working ? (
          <Section label="Time">
            {mine ? (
              <View style={s.timer}>
                <Text style={s.clock}>{fmtDuration(elapsed)}</Text>
                <Text style={[t.small, { marginTop: space.xs }]}>Running since {fmtTime(mine.startedAt)}</Text>
                <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.lg }}>
                  <View style={{ flex: 1 }}>
                    <Button label="Stop and save" loading={stopTimer.isPending} onPress={() => stopTimer.mutate(undefined as never)} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      label="Discard"
                      variant="secondary"
                      loading={discardTimer.isPending}
                      onPress={() => discardTimer.mutate(undefined as never)}
                    />
                  </View>
                </View>
                <Text style={[t.label, { marginTop: space.md }]}>
                  Saved time rounds up to the minute — a short spell still logs 1m.
                </Text>
              </View>
            ) : (
              <View style={s.pad}>
                <Button label="Start the timer" loading={startTimer.isPending} onPress={() => startTimer.mutate(undefined as never)} />
              </View>
            )}
          </Section>
        ) : null}

        {working ? (
          <Section label={`Progress — ${Math.round(shown)}%`}>
            <View style={s.pad}>
              <Slider
                value={shown}
                minimumValue={0}
                maximumValue={100}
                step={5}
                minimumTrackTintColor={colors.accent}
                maximumTrackTintColor={colors.line}
                thumbTintColor={colors.accent}
                onValueChange={setSlider}
                onSlidingComplete={(v) => progress.mutate(Math.round(v))}
              />
            </View>
          </Section>
        ) : null}

        {/* 3 · Say it is done. Whether that completes it or sends it for
            approval is the backend's call, not ours — so the copy does not
            promise either. */}
        {working ? (
          <Section label="Finish">
            <View style={[s.pad, { gap: space.sm }]}>
              <Field
                label="A note for whoever gave it to you"
                value={note}
                onChangeText={setNote}
                placeholder="What you did"
                multiline
                style={{ minHeight: 64, textAlignVertical: "top" }}
              />
              <Button label="It is done" loading={markDone.isPending} onPress={() => markDone.mutate(note.trim())} />
            </View>
          </Section>
        ) : null}

        {waitingOnThem ? (
          <Section label="Waiting">
            <View style={s.pad}>
              <Text style={t.body}>You said this is done. It is with the approver now.</Text>
            </View>
          </Section>
        ) : null}

        {/* 4 · Done, waiting on you — the giver decides. */}
        {waitingOnMe ? (
          <Section label="Waiting on you">
            <View style={[s.pad, { gap: space.sm }]}>
              <Text style={t.body}>
                {task.assignee?.fullName ?? "The assignee"} says this is done. Accept it, or send it back
                with what is missing.
              </Text>
              <Field
                label="Note"
                value={note}
                onChangeText={setNote}
                placeholder="Required if you send it back"
                multiline
                style={{ minHeight: 64, textAlignVertical: "top" }}
              />
              <Button
                label="Accept it"
                loading={decide.isPending && decide.variables?.approve === true}
                onPress={() => decide.mutate({ approve: true, note: note.trim() })}
              />
              <Button
                label="Send it back"
                variant="secondary"
                disabled={!note.trim()}
                loading={decide.isPending && decide.variables?.approve === false}
                onPress={() => decide.mutate({ approve: false, note: note.trim() })}
              />
            </View>
          </Section>
        ) : null}

        {/* 4b · Files. Anyone who can see the task can attach to it. */}
        <TaskFiles taskId={id} files={task.files ?? []} onTask={onTask} />

        {/* 4c · Stars, once it is done. Shown when there is a rating to read
            or one to give; hidden on a task nobody can rate and nobody has. */}
        {task.rating && (task.rating.canRate || task.rating.count > 0) ? (
          <TaskRating taskId={id} rating={task.rating} onTask={onTask} />
        ) : null}

        {/* 5 · Thread — comments with @mentions. */}
        <Section label={`Thread · ${task.thread.length}`}>
          {task.thread.length === 0 ? (
            <Empty title="Nothing yet" />
          ) : (
            task.thread.map((e, i) => (
              <View key={e.id} style={[s.entry, i === 0 ? null : { borderTopWidth: hairline, borderTopColor: colors.line }]}>
                <Text style={t.label}>
                  {(e.by?.fullName ?? "Vega Rey") + " · " + fmtTime(e.at) + (e.kind === "STATUS" ? " · status" : "")}
                </Text>
                <Text style={[t.body, { marginTop: 4 }, e.kind === "STATUS" ? { color: colors.muted } : null]}>
                  {e.body}
                </Text>
                {/* A comment can carry files of its own. They are listed, not
                    opened from here: the Files section above owns that. */}
                {e.files?.length ? (
                  <View style={{ marginTop: 6, gap: 4 }}>
                    {e.files.map((f) => (
                      <View key={f.id} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Icon name="file" size={14} color={colors.muted} />
                        <Text style={t.small} numberOfLines={1}>
                          {f.name}
                        </Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ))
          )}

          <View style={[s.pad, { gap: space.sm }]}>
            {candidates.length ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
                {candidates.slice(0, 6).map((m) => (
                  <Pressable
                    key={m.id}
                    onPress={() => {
                      setMentions((ids) => [...ids, m.id]);
                      setComment((c) => `${c}${c && !c.endsWith(" ") ? " " : ""}@${m.fullName} `);
                    }}
                    style={s.mention}
                  >
                    <Text style={t.small}>@{m.fullName.split(" ")[0]}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <Field
              label="Add to the thread"
              value={comment}
              onChangeText={setComment}
              placeholder="What changed?"
              multiline
              style={{ minHeight: 72, textAlignVertical: "top" }}
            />

            {attached.length ? (
              <View style={{ gap: 4 }}>
                <Text style={t.label}>Going with this comment</Text>
                {attached.map((f) => (
                  <View key={f.id} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Icon name="file" size={14} color={colors.accent} />
                    <Text style={[t.small, { flex: 1 }]} numberOfLines={1}>
                      {f.name}
                    </Text>
                    <Pressable
                      onPress={() => setAttached((list) => list.filter((x) => x.id !== f.id))}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Do not send ${f.name} with this comment`}
                    >
                      <Icon name="cross" size={14} color={colors.muted} />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : null}

            <Button
              variant="quiet"
              icon="file"
              label={attach.isPending ? "Uploading…" : "Attach a file"}
              loading={attach.isPending}
              onPress={() => attach.mutate()}
            />
            {attach.isError ? (
              <Text style={[t.small, { color: colors.accent }]}>{errorText(attach.error)}</Text>
            ) : null}

            <Button
              label={mentions.length ? `Post and notify ${mentions.length}` : "Post"}
              disabled={!comment.trim()}
              loading={post.isPending}
              onPress={() =>
                post.mutate(
                  { body: comment.trim(), ids: mentions, fileIds: attached.map((f) => f.id) },
                  {
                    onSuccess: () => {
                      setComment("");
                      setMentions([]);
                      setAttached([]);
                    },
                  },
                )
              }
            />
          </View>
        </Section>

        {/* 6 · The task put to Vega Rey itself. */}
        <TaskAsk taskId={id} />

        {task.project ? (
          <View style={s.pad}>
            <Button
              label={`Open ${task.project.name}`}
              variant="quiet"
              onPress={() => router.push({ pathname: "/project/[id]", params: { id: task.project!.id } })}
            />
          </View>
        ) : null}
      </ScrollView>

      <EditTask visible={editOpen} onClose={() => setEditOpen(false)} task={task} onTask={onTask} />
      <ReassignTask visible={moveOpen} onClose={() => setMoveOpen(false)} task={task} onTask={onTask} />
    </Screen>
  );
}

const s = StyleSheet.create({
  pad: { paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface },
  entry: { paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface },
  changeRow: { flexDirection: "row", alignItems: "baseline", gap: space.sm, paddingVertical: 4 },
  timer: { paddingHorizontal: space.lg, paddingVertical: space.lg, backgroundColor: colors.surface, alignItems: "flex-start" },
  clock: {
    fontFamily: fonts.mono,
    fontSize: 48,
    lineHeight: 54,
    color: colors.accent,
    fontVariant: ["tabular-nums"],
  },
  mention: {
    paddingHorizontal: space.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
});
