import { useState } from "react";
import { Text, View } from "react-native";
import { Button, Field } from "./ui";
import { Sheet } from "./Sheet";
import { errorText } from "../lib/api";
import { useProjectActions } from "../lib/projects";
import { colors, space, type as t } from "../theme";

/* Workflow 15, step 2 — a new project.
 *
 * Two fields and nothing else. POST /projects also takes memberIds, but adding
 * people is its own screen with a search and a role behind it, so making the
 * create sheet carry a people-picker would be two jobs in one sheet and a
 * longer wait before anything exists. You get the project, then you fill it.
 *
 * The name is unique per company and the server says so (PROJECT_NAME_TAKEN),
 * which is the one error worth showing in place rather than as a toast — it is
 * fixed by editing the field the message is under. */
export function NewProject({
  visible,
  onClose,
  onCreated,
}: {
  visible: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { create } = useProjectActions();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={create.isPending}
      title="New project"
      subtitle="You become its owner. Add people once it exists."
    >
      {visible ? (
        <Body
          busy={create.isPending}
          error={create.isError ? errorText(create.error) : null}
          onCreate={(name, description) =>
            create.mutate(
              { name, ...(description ? { description } : {}) },
              {
                onSuccess: (res) => {
                  create.reset();
                  onClose();
                  onCreated(res.project.id);
                },
              },
            )
          }
          onCancel={() => {
            create.reset();
            onClose();
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  busy,
  error,
  onCreate,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onCreate: (name: string, description: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");

  return (
    <View>
      <Field
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="Native app rollout"
        autoCapitalize="sentences"
        autoFocus
        maxLength={150}
        returnKeyType="next"
        editable={!busy}
      />
      <Field
        label="What it is for"
        value={about}
        onChangeText={setAbout}
        placeholder="Optional"
        autoCapitalize="sentences"
        multiline
        maxLength={2000}
        style={{ minHeight: 76 }}
        editable={!busy}
      />

      {error ? <Text style={[t.small, { color: colors.accent, marginBottom: space.sm }]}>{error}</Text> : null}

      <View style={{ gap: space.sm }}>
        <Button
          label="Create"
          icon="tick"
          disabled={name.trim().length < 2}
          loading={busy}
          onPress={() => onCreate(name.trim(), about.trim())}
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}
