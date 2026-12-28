import { useState } from "react";
import { Text, View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { Button, Field } from "./ui";
import { Chip, chipRow, Sheet } from "./Sheet";
import { api, errorText, type TaskDetail } from "../lib/api";
import { useFlash } from "../lib/flash";
import { PRIORITIES, toDay, toInstant } from "../lib/tasks";
import { colors, space, type as t } from "../theme";

/* Workflow 16, step 4 — changing a task that is already out.
 *
 * One sheet, two meanings. PATCH /tasks/:id/edit is the same request for
 * everybody; the server applies it when you own the task or manage its
 * project, and parks it in pendingChange for the owner otherwise. So the
 * button says which before it is pressed, and the subtitle says who decides.
 *
 * Only the fields that changed are sent — the server rejects an empty body
 * ("Nothing to change.") and records in the task's history which fields moved,
 * so sending the unchanged ones would write a false history line. A cleared
 * date is sent as null, which is a change; an untouched one is left out.
 *
 * Two refusals it can meet: "An edit is already waiting for approval." (only
 * one can wait at a time) and a 400 on a completed or cancelled task. */
export function EditTask({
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
  const mine = task.canManage;
  const edit = useMutation({
    mutationFn: (body: Parameters<typeof api.editTask>[1]) => api.editTask(task.id, body),
    onSuccess: (r) => {
      /* The same request means two different things, so the bar says which
         one happened — saved, or waiting on the owner. Undo would be wrong
         for either: a saved edit is already in the task's history, and a
         parked one is the owner's to decide. */
      say(mine ? "Saved." : `Sent to ${task.owner.fullName} to approve`);
      onTask(r);
      edit.reset();
      onClose();
    },
  });

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={edit.isPending}
      title={mine ? "Change the task" : "Ask for a change"}
      subtitle={
        mine
          ? "You manage this, so it saves straight away."
          : `${task.owner.fullName} has to approve it before it takes effect.`
      }
    >
      {visible ? (
        <Body
          task={task}
          mine={mine}
          busy={edit.isPending}
          error={edit.isError ? errorText(edit.error) : null}
          onSave={(body) => edit.mutate(body)}
          onCancel={() => {
            edit.reset();
            onClose();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  task,
  mine,
  busy,
  error,
  onSave,
  onCancel,
}: {
  task: TaskDetail;
  mine: boolean;
  busy: boolean;
  error: string | null;
  onSave: (body: Parameters<typeof api.editTask>[1]) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(task.title);
  const [about, setAbout] = useState(task.description ?? "");
  const [start, setStart] = useState(toDay(task.startAt));
  const [due, setDue] = useState(toDay(task.dueAt));
  const [priority, setPriority] = useState(task.priority ?? 2);

  /* What actually moved. A date field holds YYYY-MM-DD; emptying it means
     null, which is a change, and leaving it alone means the key is absent. */
  const body: Parameters<typeof api.editTask>[1] = {};
  if (title.trim() && title.trim() !== task.title) body.title = title.trim();
  if (about.trim() !== (task.description ?? "")) body.description = about.trim() || null;
  if (start !== toDay(task.startAt)) body.startAt = start.trim() ? toInstant(start) : null;
  if (due !== toDay(task.dueAt)) body.dueAt = due.trim() ? toInstant(due) : null;
  if (priority !== (task.priority ?? 2)) body.priority = priority;
  const changed = Object.keys(body).length;

  return (
    <View>
      <Field
        label="Title"
        value={title}
        onChangeText={setTitle}
        autoCapitalize="sentences"
        maxLength={200}
        editable={!busy}
      />
      <Field
        label="What is involved"
        value={about}
        onChangeText={setAbout}
        placeholder="Empty to clear it"
        autoCapitalize="sentences"
        multiline
        maxLength={4000}
        style={{ minHeight: 72 }}
        editable={!busy}
      />
      <View style={{ flexDirection: "row", gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Field
            label="Start"
            value={start}
            onChangeText={setStart}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={10}
            editable={!busy}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Field
            label="Due"
            value={due}
            onChangeText={setDue}
            placeholder="YYYY-MM-DD"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={10}
            editable={!busy}
          />
        </View>
      </View>

      <View style={{ marginBottom: space.lg }}>
        <Text style={[t.label, { marginBottom: 6 }]}>Priority</Text>
        <View style={chipRow}>
          {PRIORITIES.map((p) => (
            <Chip key={p.value} small label={p.label} on={priority === p.value} onPress={() => setPriority(p.value)} />
          ))}
        </View>
      </View>

      {error ? <Text style={[t.small, { color: colors.accent, marginBottom: space.sm }]}>{error}</Text> : null}

      <View style={{ gap: space.sm }}>
        <Button
          label={
            changed === 0
              ? "Nothing changed yet"
              : mine
                ? `Save ${changed === 1 ? "the change" : `${changed} changes`}`
                : "Send it for approval"
          }
          icon="tick"
          disabled={changed === 0}
          loading={busy}
          onPress={() => onSave(body)}
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}
