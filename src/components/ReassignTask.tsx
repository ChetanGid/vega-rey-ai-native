import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button } from "./ui";
import { Sheet } from "./Sheet";
import { api, errorText, type TaskDetail } from "../lib/api";
import { useFlash } from "../lib/flash";
import { keys } from "../lib/query";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Workflow 16, step 5 — handing a task to somebody else.
 *
 * POST /tasks/:id/reassign with no body is not a shortcut for "pick the first
 * one": the server ranks the project's members again, leaves out whoever has
 * it now, and writes the reason onto the assignment — the same reason that
 * shows under the name on the task screen. So "let Vega Rey pick" is offered
 * first and explained, rather than buried under a people list.
 *
 * Picking by hand is the second option and, for a task with no project, the
 * only one: there is no member list to rank, and the server says so
 * ("Pick who should do it."). Managers only, and only while the task is open. */
export function ReassignTask({
  visible,
  onClose,
  task,
  onTask,
}: {
  visible: boolean;
  onClose: () => void;
  task: TaskDetail;
  onTask: (r: { task: TaskDetail }) => void;
}) {
  const say = useFlash();
  /* Read before the move, because r.task.assignee is the new one. */
  const was = task.assignee?.id;
  const move = useMutation({
    mutationFn: (assigneeId?: string) => api.reassign(task.id, assigneeId),
    onSuccess: (r) => {
      /* One of the two places the server really does have an inverse:
         reassign it back to whoever had it. Offered only when somebody did —
         handing back an unassigned task has nothing to hand it to. */
      const name = r.task.assignee?.fullName ?? "nobody";
      say(
        `Now with ${name}`,
        was
          ? {
              undo: async () => {
                const back = await api.reassign(task.id, was);
                onTask(back);
              },
            }
          : undefined,
      );
      onTask(r);
      move.reset();
      onClose();
    },
  });

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={move.isPending}
      title="Hand it to somebody else"
      subtitle={task.assignee ? `${task.assignee.fullName} has it now` : "Nobody has it"}
    >
      {visible ? (
        <Body
          task={task}
          busy={move.isPending}
          error={move.isError ? errorText(move.error) : null}
          onMove={(id) => move.mutate(id)}
          onCancel={() => {
            move.reset();
            onClose();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  task,
  busy,
  error,
  onMove,
  onCancel,
}: {
  task: TaskDetail;
  busy: boolean;
  error: string | null;
  onMove: (id?: string) => void;
  onCancel: () => void;
}) {
  const projectId = task.project?.id ?? "";
  /* With no project there is nobody to rank, so the server refuses the
     automatic form — the choice is not offered where it cannot work. */
  const canAuto = !!projectId;
  const [auto, setAuto] = useState(canAuto);
  const [picked, setPicked] = useState<string | null>(null);

  const project = useQuery({
    queryKey: keys.project(projectId),
    queryFn: () => api.project(projectId),
    enabled: !!projectId,
  });
  const people = (project.data?.project.members ?? []).filter((m) => m.id !== task.assignee?.id);

  return (
    <View>
      {canAuto ? (
        <Pressable
          onPress={() => setAuto(true)}
          disabled={busy}
          style={st.row}
          accessibilityRole="radio"
          accessibilityState={{ selected: auto }}
        >
          <View style={[st.dot, auto ? st.dotOn : null]}>{auto ? <View style={st.pip} /> : null}</View>
          <View style={{ flex: 1 }}>
            <Text style={[t.body, auto ? { fontFamily: fonts.bodySemi } : null]}>Let Vega Rey pick</Text>
            <Text style={t.small}>
              Ranks the project&rsquo;s members on skills, role and how busy they are, and saves the reason
            </Text>
          </View>
        </Pressable>
      ) : null}

      <Pressable
        onPress={() => setAuto(false)}
        disabled={busy}
        style={st.row}
        accessibilityRole="radio"
        accessibilityState={{ selected: !auto }}
      >
        <View style={[st.dot, !auto ? st.dotOn : null]}>{!auto ? <View style={st.pip} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={[t.body, !auto ? { fontFamily: fonts.bodySemi } : null]}>Choose the person myself</Text>
          {!canAuto ? <Text style={t.small}>This task has no project, so there is no list to rank</Text> : null}
        </View>
      </Pressable>

      {!auto ? (
        <ScrollView style={{ maxHeight: 220, marginTop: space.sm }} nestedScrollEnabled>
          {people.length === 0 ? (
            <Text style={[t.small, { paddingVertical: space.md }]}>
              {projectId
                ? "Nobody else is in this project. Add somebody first."
                : "Open the person from People and hand it over from there."}
            </Text>
          ) : (
            people.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => setPicked(m.id)}
                disabled={busy}
                style={[st.person, picked === m.id ? st.personOn : null]}
                accessibilityRole="radio"
                accessibilityState={{ selected: picked === m.id }}
              >
                <Text style={[t.body, picked === m.id ? { fontFamily: fonts.bodySemi } : null]}>{m.fullName}</Text>
                <Text style={t.small}>
                  {[m.designation, m.role, `${m.openTasks} open`].filter(Boolean).join(" · ")}
                </Text>
              </Pressable>
            ))
          )}
        </ScrollView>
      ) : null}

      {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text> : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Reassign"
          icon="swap"
          disabled={!auto && !picked}
          loading={busy}
          onPress={() => onMove(auto ? undefined : (picked ?? undefined))}
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

const st = {
  row: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: space.md,
    paddingVertical: space.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.dim,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginTop: 2,
  },
  dotOn: { borderColor: colors.accent },
  pip: { width: 9, height: 9, borderRadius: 4.5, backgroundColor: colors.accent },
  person: {
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  personOn: { backgroundColor: colors.wash },
};
