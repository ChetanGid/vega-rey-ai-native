import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Button } from "./ui";
import { Chip, chipRow, Sheet } from "./Sheet";
import { errorText } from "../lib/api";
import { ROLES, useStructure, usePeopleActions } from "../lib/org";
import { useAuth } from "../lib/auth";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Workflow 12, step 5 — roles grant power.
 *
 * A role is not a label: Minister unlocks approvals for an industry, Head
 * unlocks a department and its wallet, and both are checked on the server on
 * every call. So the sheet says what each one actually does, and makes the
 * scope an explicit second choice rather than something inferred — the server
 * refuses a role with no scope ("Pick the industry, company or department"),
 * and inferring it would be guessing on the user's behalf about who gets
 * power over what.
 *
 * Roles are additive: a person can hold several, across departments. Their
 * main department does not change. */
export function RoleSheet({
  visible,
  onClose,
  personId,
  personName,
}: {
  visible: boolean;
  onClose: () => void;
  personId: string;
  personName: string;
}) {
  const { addRole } = usePeopleActions();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={addRole.isPending}
      title="Give a role"
      subtitle={`${personName} keeps their main department`}
    >
      {visible ? (
        <Body
          busy={addRole.isPending}
          error={addRole.isError ? errorText(addRole.error) : null}
          onGive={(role, scopeType, scopeId) =>
            addRole.mutate({ id: personId, role, scopeType, ...(scopeId ? { scopeId } : {}) }, { onSuccess: onClose })
          }
          onCancel={onClose}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  busy,
  error,
  onGive,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onGive: (role: string, scopeType: string, scopeId?: string) => void;
  onCancel: () => void;
}) {
  const { me } = useAuth();
  const { departments, data } = useStructure();
  const [role, setRole] = useState<(typeof ROLES)[number] | null>(null);
  const [scopeId, setScopeId] = useState("");

  const industry = data?.company.industry;
  const company = data?.company ?? me?.company;

  /* What the chosen role's scope offers. INDUSTRY and COMPANY each have one
     answer, so they are shown rather than asked; DEPARTMENT is a real list. */
  const options =
    role?.scope === "DEPARTMENT"
      ? departments.map((d) => ({ id: d.id, label: d.name, sub: d.parent }))
      : role?.scope === "INDUSTRY"
        ? industry
          ? [{ id: industry.id, label: industry.name, sub: null }]
          : []
        : company
          ? [{ id: company.id, label: company.name, sub: null }]
          : [];

  const chosen = scopeId || (options.length === 1 ? options[0]!.id : "");

  return (
    <View>
      {ROLES.map((r) => (
        <Pressable
          key={r.id}
          onPress={() => {
            setRole(r);
            setScopeId("");
          }}
          disabled={busy}
          style={st.row}
          accessibilityRole="radio"
          accessibilityState={{ selected: role?.id === r.id }}
        >
          <View style={[st.dot, role?.id === r.id ? st.dotOn : null]}>
            {role?.id === r.id ? <View style={st.pip} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[t.body, role?.id === r.id ? { fontFamily: fonts.bodySemi } : null]}>
              {r.label}
            </Text>
            <Text style={t.small}>{r.what}</Text>
          </View>
        </Pressable>
      ))}

      {role ? (
        <View style={{ marginTop: space.lg }}>
          <Text style={[t.label, { marginBottom: 6 }]}>
            {role.scope === "DEPARTMENT"
              ? "Over which department?"
              : role.scope === "INDUSTRY"
                ? "Over which industry?"
                : "Over the company"}
          </Text>
          {options.length > 4 ? (
            <ScrollView style={st.picker} nestedScrollEnabled>
              {options.map((o) => (
                <Pressable
                  key={o.id}
                  onPress={() => setScopeId(o.id)}
                  disabled={busy}
                  style={[st.option, chosen === o.id ? st.optionOn : null]}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: chosen === o.id }}
                >
                  <Text style={[t.body, chosen === o.id ? { fontFamily: fonts.bodySemi } : null]}>
                    {o.label}
                  </Text>
                  {o.sub ? <Text style={t.small}>{o.sub}</Text> : null}
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <View style={chipRow}>
              {options.map((o) => (
                <Chip key={o.id} label={o.label} small on={chosen === o.id} onPress={() => setScopeId(o.id)} />
              ))}
            </View>
          )}
        </View>
      ) : null}

      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Give the role"
          disabled={!role || !chosen}
          loading={busy}
          onPress={() => role && onGive(role.id, role.scope, chosen)}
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
  picker: { maxHeight: 170, borderWidth: hairline, borderColor: colors.line },
  option: {
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  optionOn: { backgroundColor: colors.wash },
};
