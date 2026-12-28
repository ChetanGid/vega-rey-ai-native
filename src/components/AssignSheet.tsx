import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Button, Loading } from "./ui";
import { Chip, chipRow, Sheet, sheetInput } from "./Sheet";
import { errorText, type TaskDetail } from "../lib/api";
import { useAssign, useAssignable } from "../lib/assign";
import { duePresets } from "../lib/dates";
import { colors, space, type as t } from "../theme";

/* Workflow 2, step 3 — "Write the task".
 *
 * Title, due date, project, assign. The board's version has Due and Project as
 * two filled boxes "pre-filled from where you came from"; coming from a
 * profile there is nothing to pre-fill them from, so both are chips and the
 * project is a real choice — see assign.ts for why it has to be.
 *
 * The one honest addition to the board: a project this person is not in is
 * still listed, marked, and when picked the button changes to say that
 * assigning will add them first. Hiding those projects would leave someone
 * staring at an empty list with no idea why their colleague cannot be given
 * work; refusing after the fact would waste what they typed. */
export function AssignSheet({
  visible,
  onClose,
  onAssigned,
  personId,
  personName,
  meId,
}: {
  visible: boolean;
  onClose: () => void;
  onAssigned: (task: TaskDetail) => void;
  personId: string;
  personName: string;
  meId?: string;
}) {
  // See AskSheet: the scrim is the Sheet's, so the in-flight guard lives here.
  const [busy, setBusy] = useState(false);
  return (
    <Sheet visible={visible} onClose={onClose} title="Assign a task" subtitle={`To ${personName}`} locked={busy}>
      <Body onAssigned={onAssigned} personId={personId} personName={personName} meId={meId} onBusy={setBusy} />
    </Sheet>
  );
}

function Body({
  onAssigned,
  personId,
  personName,
  meId,
  onBusy,
}: {
  onAssigned: (task: TaskDetail) => void;
  personId: string;
  personName: string;
  meId?: string;
  onBusy: (busy: boolean) => void;
}) {
  const [title, setTitle] = useState("");
  const [dueKey, setDueKey] = useState("friday");
  const [projectId, setProjectId] = useState<string | null>(null);

  const presets = useMemo(() => duePresets(), []);
  const due = presets.find((p) => p.key === dueKey) ?? presets[0]!;
  const { options, isPending, isError, error, refetch } = useAssignable(personId, meId);
  const assign = useAssign();

  /* Prefer a project they are already in, so the common case is one tap and
     no membership change. Falling back to the first project rather than to
     nothing matters: for someone in none of them, "nothing selected" left the
     button disabled with no reason given. Selected, it reads "Add and assign"
     and the line below says what that means. */
  const picked =
    options.find((o) => o.id === projectId) ?? options.find((o) => o.isMember) ?? options[0] ?? null;
  const needsAdding = !!picked && !picked.isMember;
  const ready = title.trim().length > 0 && !!picked && !picked.loading && !assign.isPending;

  const go = () => {
    if (!ready || !picked) return;
    onBusy(true);
    assign.mutate(
      {
        projectId: picked.id,
        personId,
        title,
        dueAt: due.value,
        priority: 2,
        addFirst: needsAdding,
      },
      { onSuccess: onAssigned, onSettled: () => onBusy(false) },
    );
  };

  return (
    <>
  <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder="What needs doing?"
        placeholderTextColor={colors.dim}
        multiline
        autoFocus
        editable={!assign.isPending}
        style={s.input}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: space.sm }]}>Due</Text>
      <View style={s.chips}>
        {presets.map((p) => (
          <Chip key={p.key} label={p.label} on={p.key === dueKey} onPress={() => setDueKey(p.key)} />
        ))}
      </View>

      <Text style={[t.label, { marginTop: space.lg, marginBottom: space.sm }]}>Project</Text>
      {isPending ? (
        <Loading />
      ) : isError ? (
        <View>
          <Text style={[t.small, { color: colors.accent }]}>{errorText(error)}</Text>
          <Pressable onPress={refetch} hitSlop={8} style={{ marginTop: space.sm }}>
            <Text style={[t.small, { color: colors.accent, fontFamily: "Inter_600SemiBold" }]}>Try again</Text>
          </Pressable>
        </View>
      ) : options.length === 0 ? (
        <Text style={t.small}>
          You do not manage any project, so there is nowhere to put a task. Every task belongs to one.
        </Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={s.chips}>
            {options.map((o) => (
              <Chip
                key={o.id}
                label={o.isMember ? o.name : `${o.name} · not in it`}
                on={o.id === picked?.id}
                onPress={() => setProjectId(o.id)}
              />
            ))}
          </View>
        </ScrollView>
      )}

      {needsAdding ? (
        <Text style={[t.small, { marginTop: space.sm }]}>
          {personName.split(" ")[0]} is not in {picked!.name}. Assigning adds them as a viewer first, and they are
          told about both.
        </Text>
      ) : null}

      {assign.isError ? (
        <Text style={[t.small, { marginTop: space.sm, color: colors.accent }]}>{errorText(assign.error)}</Text>
      ) : null}

      <View style={{ marginTop: space.lg }}>
        <Button
          label={needsAdding ? "Add and assign" : "Assign and notify"}
          icon="tasks"
          onPress={go}
          loading={assign.isPending}
          disabled={!ready}
        />
      </View>
    </>
  );
}

const s = StyleSheet.create({
  input: { ...sheetInput, minHeight: 56 },
  chips: chipRow,
});
