import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Button } from "./ui";
import { Chip, Sheet, chipRow, sheetInput } from "./Sheet";
import { api, errorText } from "../lib/api";
import { useOrgActions } from "../lib/orgtree";
import { keys } from "../lib/query";
import { colors, space, type as t } from "../theme";

/* A new department, in any company.
 *
 * Lifted out of the Departments screen when the Industries drill-down needed
 * the same sheet for a company that is not my own. The company is told to it
 * rather than read from the session, which is the whole difference.
 *
 * Only main departments are offered as a parent: the server refuses a
 * sub-department under a sub-department, so offering one would be offering a
 * 400.
 */
export function AddDepartment({
  visible,
  onClose,
  companyId,
  onAdded,
}: {
  visible: boolean;
  onClose: () => void;
  companyId: string;
  onAdded?: () => void;
}) {
  const { addDepartment } = useOrgActions();
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);

  /* This company's own tree, under the key the rest of the app already uses
     for it, so the two share one cache entry. */
  const tree = useQuery({
    queryKey: keys.people(companyId),
    queryFn: () => api.structure(companyId),
    enabled: visible && !!companyId,
  });
  const tops = tree.data?.departments ?? [];

  const close = () => {
    setName("");
    setParentId(null);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={addDepartment.isPending ? () => undefined : close}
      locked={addDepartment.isPending}
      title="New department"
      subtitle="Top level, or under one that exists"
    >
      <Text style={[t.label, { marginBottom: 6 }]}>Name</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Platform"
        placeholderTextColor={colors.dim}
        editable={!addDepartment.isPending}
        style={sheetInput}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Where it sits</Text>
      <View style={chipRow}>
        <Chip label="Top level" small on={parentId === null} onPress={() => setParentId(null)} />
        {tops.map((d) => (
          <Chip
            key={d.id}
            label={`Under ${d.name}`}
            small
            on={parentId === d.id}
            onPress={() => setParentId(d.id)}
          />
        ))}
      </View>

      <Text style={[t.small, { marginTop: space.lg }]}>
        A wallet is created with it, at the company&rsquo;s opening allowance. Nothing needs topping up before people
        there can ask Vega Rey anything.
      </Text>

      {addDepartment.isError ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
          {errorText(addDepartment.error)}
        </Text>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Create"
          disabled={!name.trim()}
          loading={addDepartment.isPending}
          onPress={() =>
            addDepartment.mutate(
              parentId ? { parentId, name: name.trim() } : { companyId, name: name.trim() },
              {
                onSuccess: () => {
                  close();
                  onAdded?.();
                },
              },
            )
          }
        />
        <Button variant="quiet" label="Cancel" disabled={addDepartment.isPending} onPress={close} />
      </View>
    </Sheet>
  );
}
