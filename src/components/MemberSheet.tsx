import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Button } from "./ui";
import { Sheet } from "./Sheet";
import { errorText, type ProjectMember } from "../lib/api";
import { MEMBER_ROLES, useProjectActions } from "../lib/projects";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Workflow 15, step 5 — one member's row, tapped.
 *
 * Changing a role and taking somebody out are the same gesture in the website,
 * so they are one sheet here. The owner never reaches it: their role cannot be
 * changed and they cannot be removed (CANNOT_REMOVE_OWNER), and a sheet whose
 * every button is refused is worse than no sheet.
 *
 * Remove is guarded by the server, not by this screen: somebody with open tasks
 * in the project comes back 409 MEMBER_HAS_OPEN_TASKS — "They still have 3 open
 * tasks here. Give them to someone else first." The count is on the row already,
 * so the button is disabled when it is non-zero and the reason is written out;
 * the server is still the one that decides. */
export function MemberSheet({
  visible,
  onClose,
  projectId,
  member,
  onOpenProfile,
}: {
  visible: boolean;
  onClose: () => void;
  projectId: string;
  member: ProjectMember | null;
  onOpenProfile: (id: string) => void;
}) {
  const { setRole, remove } = useProjectActions(projectId);
  const busy = setRole.isPending || remove.isPending;

  return (
    <Sheet
      visible={visible && !!member}
      onClose={onClose}
      locked={busy}
      title={member?.fullName ?? ""}
      subtitle={[member?.designation, member?.departments.join(", ")].filter(Boolean).join(" · ")}
    >
      {visible && member ? (
        <Body
          member={member}
          busy={busy}
          error={
            setRole.isError
              ? errorText(setRole.error)
              : remove.isError
                ? errorText(remove.error)
                : null
          }
          onSave={(role) => {
            setRole.reset();
            remove.reset();
            setRole.mutate({ employeId: member.id, role }, { onSuccess: onClose });
          }}
          onRemove={() => {
            setRole.reset();
            remove.reset();
            remove.mutate(member.id, { onSuccess: onClose });
          }}
          onProfile={() => {
            onClose();
            onOpenProfile(member.id);
          }}
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  member,
  busy,
  error,
  onSave,
  onRemove,
  onProfile,
}: {
  member: ProjectMember;
  busy: boolean;
  error: string | null;
  onSave: (role: "EDITOR" | "VIEWER") => void;
  onRemove: () => void;
  onProfile: () => void;
}) {
  const current = member.roleKey === "EDITOR" ? "EDITOR" : "VIEWER";
  const [role, setRole] = useState<"EDITOR" | "VIEWER">(current);
  const [confirm, setConfirm] = useState(false);
  const blocked = member.openTasks > 0;

  return (
    <View>
      {MEMBER_ROLES.map((r) => (
        <Pressable
          key={r.key}
          onPress={() => setRole(r.key)}
          disabled={busy}
          style={st.row}
          accessibilityRole="radio"
          accessibilityState={{ selected: role === r.key }}
        >
          <View style={[st.dot, role === r.key ? st.dotOn : null]}>
            {role === r.key ? <View style={st.pip} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[t.body, role === r.key ? { fontFamily: fonts.bodySemi } : null]}>{r.label}</Text>
            <Text style={t.small}>{r.what}</Text>
          </View>
        </Pressable>
      ))}

      {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text> : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label={role === current ? "No change to save" : `Make them a ${role === "EDITOR" ? "manager" : "member"}`}
          disabled={role === current}
          loading={busy}
          onPress={() => onSave(role)}
        />
        <Button variant="quiet" label="Open their profile" onPress={onProfile} />

        <View style={st.rule} />
        {blocked ? (
          <Text style={[t.small, { marginBottom: space.xs }]}>
            They have {member.openTasks} open {member.openTasks === 1 ? "task" : "tasks"} here. Hand those to somebody
            else before taking them out.
          </Text>
        ) : null}
        {confirm ? (
          <>
            <Text style={[t.small, { marginBottom: space.xs }]}>
              Take {member.fullName} out of this project? They keep their account and everything they finished here.
            </Text>
            <Button variant="secondary" label="Yes, remove them" loading={busy} onPress={onRemove} />
            <Button variant="quiet" label="Keep them" onPress={() => setConfirm(false)} />
          </>
        ) : (
          <Button
            variant="secondary"
            label="Remove from project"
            disabled={blocked || busy}
            onPress={() => setConfirm(true)}
          />
        )}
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
  rule: { height: hairline, backgroundColor: colors.line, marginVertical: space.sm },
};
