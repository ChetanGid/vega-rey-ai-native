import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { Button, Empty, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton } from "../src/components/ui";
import { useOnline } from "../src/lib/useOnline";
import { Icon } from "../src/components/Icon";
import { Sheet, sheetInput } from "../src/components/Sheet";
import { useRoles } from "../src/lib/auth";
import { errorText } from "../src/lib/api";
import { useIndustries, useOrgActions } from "../src/lib/orgtree";
import type { Industry } from "../src/lib/api";
import { colors, space, type as t } from "../src/theme";

/* Workflow 13, step 1 — the tree starts here.
 *
 * Industries → Ministers → Companies → Positions. Every approval rule hangs
 * off this, which is why the counts are on the row: they tell you which
 * industries are real and which are placeholders. */
export default function Org() {
  const online = useOnline();
  const { pages } = useRoles();
  const q = useIndustries();
  const { addIndustry, updateIndustry } = useOrgActions();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  /* Workflow 20. Held whole rather than by id: the sheet needs the name and
     whether it is active, and both are on this row already. */
  const [editing, setEditing] = useState<Industry | null>(null);
  const [editName, setEditName] = useState("");
  const [editActive, setEditActive] = useState(true);

  const industries = q.data?.industries ?? [];
  const canEdit = !!pages?.manageOrganization;

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Industries",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
        Industries → ministers → companies. Every approval rule hangs off this tree.
      </Text>

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            tintColor={colors.accent}
            onRefresh={() => void q.refetch()}
          />
        }
      >
        {q.isPending ? (
          <Skeleton rows={5} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : industries.length === 0 ? (
          <Empty title="No industries yet" body="An industry is the top of the tree. Everything else sits under one." />
        ) : (
          <>
            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
              {industries.length} industries
            </Text>
            {industries.map((ind, i) => (
              <Row
                key={ind.id}
                first={i === 0}
                title={ind.name}
                meta={[
                  ind.companyCount
                    ? `${ind.companyCount} ${ind.companyCount === 1 ? "company" : "companies"}`
                    : "No companies yet",
                  ind.ministerCount
                    ? `${ind.ministerCount} ${ind.ministerCount === 1 ? "minister" : "ministers"}`
                    : "no minister",
                ].join(" · ")}
                highlight={!!ind.companyCount}
                onPress={() => router.push({ pathname: "/org/[industry]", params: { industry: ind.id } })}
                onLongPress={
                  canEdit
                    ? () => {
                        setEditing(ind);
                        setEditName(ind.name);
                        setEditActive(ind.isActive);
                      }
                    : undefined
                }
                right={
                  !ind.isActive ? (
                    <Pill label="Inactive" tone="default" />
                  ) : (
                    <Icon name="chevron" size={16} color={colors.dim} />
                  )
                }
              />
            ))}
            {canEdit ? (
              <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.md }]}>
                Hold an industry to rename or retire it.
              </Text>
            ) : null}
            {/* The one thing worth saying on this screen: an industry with no
                minister silently parks every request classified into it. */}
            {industries.some((i) => !i.ministerCount) ? (
              <View style={st.note}>
                <Text style={t.body}>
                  An industry with no minister cannot approve anything. Requests classified into it
                  stop at Awaiting approval and wait.
                </Text>
              </View>
            ) : null}
            <View style={{ padding: space.lg, gap: space.sm }}>
              <Button
                label="Departments"
                variant="secondary"
                onPress={() => router.push("/org/departments")}
              />
              <Button
                label="Designations"
                variant="secondary"
                onPress={() => router.push("/org/designations")}
              />
              {canEdit ? (
                <Pressable onPress={() => setAdding(true)} hitSlop={8} accessibilityRole="button">
                  <Text style={st.link}>New industry</Text>
                </Pressable>
              ) : null}
            </View>
          </>
        )}
      </ScrollView>

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        locked={addIndustry.isPending}
        title="New industry"
        subtitle="Companies sit under it, and a minister approves its spend"
      >
        <View>
          <Text style={[t.label, { marginBottom: 6 }]}>Name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Logistics"
            placeholderTextColor={colors.dim}
            editable={!addIndustry.isPending}
            style={sheetInput}
          />
          {addIndustry.isError ? (
            <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
              {errorText(addIndustry.error)}
            </Text>
          ) : null}
          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Button
              label="Create"
              disabled={!name.trim()}
              loading={addIndustry.isPending}
              onPress={() =>
                addIndustry.mutate(name.trim(), {
                  onSuccess: () => {
                    setName("");
                    setAdding(false);
                  },
                })
              }
            />
            <Button variant="quiet" label="Cancel" onPress={() => setAdding(false)} />
          </View>
        </View>
      </Sheet>

      {/* Rename and retire, in one sheet because one PATCH takes both.
          Measured: an empty body is refused with "Nothing to update.", so
          Save is dead until something moves, and only what moved is sent. */}
      <Sheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        locked={updateIndustry.isPending}
        title={editing?.name ?? ""}
        subtitle="Renaming it does not move anybody."
      >
        <View>
          <Text style={[t.label, { marginBottom: 6 }]}>Name</Text>
          <TextInput
            value={editName}
            onChangeText={setEditName}
            placeholderTextColor={colors.dim}
            editable={!updateIndustry.isPending}
            style={sheetInput}
          />

          <View style={st.switchRow}>
            <Switch
              value={editActive}
              onValueChange={setEditActive}
              disabled={updateIndustry.isPending}
              trackColor={{ true: colors.accent, false: colors.line }}
              thumbColor={colors.surface}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={t.h3}>{editActive ? "Active" : "Retired"}</Text>
              <Text style={t.small}>
                A retired industry keeps the companies it has, stops taking new ones, and drops off this list.
              </Text>
            </View>
          </View>

          {updateIndustry.isError ? (
            <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
              {errorText(updateIndustry.error)}
            </Text>
          ) : null}

          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Button
              label={
                !editing
                  ? "Save"
                  : editName.trim() === editing.name && editActive === editing.isActive
                    ? "Nothing changed yet"
                    : editActive === editing.isActive
                      ? "Save the new name"
                      : editActive
                        ? "Bring it back"
                        : "Retire it"
              }
              disabled={
                !editName.trim() ||
                !editing ||
                (editName.trim() === editing.name && editActive === editing.isActive)
              }
              loading={updateIndustry.isPending}
              onPress={() =>
                updateIndustry.mutate(
                  {
                    id: editing!.id,
                    ...(editName.trim() !== editing!.name ? { name: editName.trim() } : {}),
                    ...(editActive !== editing!.isActive ? { isActive: editActive } : {}),
                  },
                  { onSuccess: () => setEditing(null) },
                )
              }
            />
            <Button variant="quiet" label="Cancel" onPress={() => setEditing(null)} />
          </View>
        </View>
      </Sheet>
    </Screen>
  );
}

const st = {
  note: {
    marginHorizontal: space.lg,
    marginTop: space.lg,
    padding: space.md,
    borderWidth: 1.5,
    borderColor: colors.warn,
  },
  switchRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.md,
    paddingVertical: space.md,
    marginTop: space.sm,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.line,
  },
  link: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
    color: colors.accent,
    textDecorationLine: "underline" as const,
    textAlign: "center" as const,
    paddingVertical: space.sm,
  },
};
