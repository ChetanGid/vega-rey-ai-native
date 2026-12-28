import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Button, Empty, ErrorState, errorParts, Field, Loading, Row } from "./ui";
import { Chip, chipRow, Sheet } from "./Sheet";
import { Icon } from "./Icon";
import { api, errorText } from "../lib/api";
import { useFlash } from "../lib/flash";
import { MEMBER_ROLES, useAddable, useProjectActions } from "../lib/projects";
import { colors, space, type as t } from "../theme";

/* Workflow 15, step 4 — who is left to add.
 *
 * The search is the server's (GET /projects/:id/addable?q=), not a filter over
 * a list held here: the endpoint already drops everybody who is in the project,
 * so filtering locally would mean fetching the whole company to throw most of
 * it away.
 *
 * The role is chosen once, at the top, and applies to each person tapped. Two
 * reasons: it is how people actually add — several members, then maybe one
 * manager — and the alternative, a role chooser per row, puts the same two
 * chips on screen fifteen times.
 *
 * Each add answers with the whole project, so the person simply leaves this
 * list on the next fetch. Nothing is removed optimistically. */
export function AddMembers({
  visible,
  onClose,
  projectId,
}: {
  visible: boolean;
  onClose: () => void;
  projectId: string;
}) {
  const { addMember } = useProjectActions(projectId);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={addMember.isPending}
      title="Add people"
      subtitle="Colleagues who are not in this project yet"
    >
      {visible ? <Body projectId={projectId} onDone={onClose} /> : null}
    </Sheet>
  );
}

function Body({ projectId, onDone }: { projectId: string; onDone: () => void }) {
  const say = useFlash();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<"EDITOR" | "VIEWER">("VIEWER");
  const [adding, setAdding] = useState<string | null>(null);
  const { addMember } = useProjectActions(projectId);
  const list = useAddable(projectId, q, true);
  const people = list.data?.people ?? [];

  return (
    <View>
      <View style={[chipRow, { marginBottom: space.md }]}>
        {MEMBER_ROLES.map((r) => (
          <Chip
            key={r.key}
            small
            label={`Add as ${r.label.toLowerCase()}`}
            on={role === r.key}
            onPress={() => setRole(r.key)}
          />
        ))}
      </View>
      <Text style={[t.small, { marginBottom: space.md }]}>
        {MEMBER_ROLES.find((r) => r.key === role)?.what}
      </Text>

      <Field
        label=""
        value={q}
        onChangeText={setQ}
        placeholder="Search by name, role or department"
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />

      {addMember.isError ? (
        <Text style={[t.small, { color: colors.accent, marginBottom: space.sm }]}>{errorText(addMember.error)}</Text>
      ) : null}

      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState
          message={errorText(list.error)}
          {...errorParts(list.error)}
          onRetry={() => void list.refetch()}
        />
      ) : people.length === 0 ? (
        <Empty
          title={q ? "Nobody matches" : "Everybody is in"}
          body={q ? "Try a name, a designation or a department." : "No one is left in the company to add."}
        />
      ) : (
        <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {people.map((p, i) => (
            <Row
              key={p.id}
              first={i === 0}
              title={p.fullName}
              meta={[p.designation, p.department, p.skills.length ? p.skills.slice(0, 3).join(", ") : null]
                .filter(Boolean)
                .join(" · ")}
              right={
                adding === p.id && addMember.isPending ? (
                  <Text style={t.small}>Adding…</Text>
                ) : (
                  <Icon name="plus" size={18} color={colors.accent} />
                )
              }
              onPress={() => {
                setAdding(p.id);
                /* This sheet stays open to add several, so the only sign a
                   tap worked is the row leaving the list. The bar says who,
                   and removeMember is a real inverse — one of the two places
                   in the app where Undo can be honestly offered. */
                addMember.mutate(
                  { employeId: p.id, role },
                  {
                    onSuccess: () =>
                      say(`${p.fullName} added as ${role === "EDITOR" ? "an editor" : "a viewer"}`, {
                        undo: () => api.removeMember(projectId, p.id),
                      }),
                  },
                );
              }}
            />
          ))}
        </ScrollView>
      )}

      <View style={{ marginTop: space.lg }}>
        <Button variant="quiet" label="Done" onPress={onDone} />
      </View>
    </View>
  );
}
