import { useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { Button, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton } from "../../src/components/ui";
import { useOnline } from "../../src/lib/useOnline";
import { Chip, chipRow, Sheet, sheetInput } from "../../src/components/Sheet";
import { useAuth, useRoles } from "../../src/lib/auth";
import { errorText, type Dept } from "../../src/lib/api";
import { useDepartments, useOrgActions } from "../../src/lib/orgtree";
import { fmtTokens } from "../../src/lib/tokens";
import { colors, space, type as t } from "../../src/theme";

/* Workflow 13, steps 4 and 5 — two levels, not more.
 *
 * Departments and sub-departments, and nothing under those: the server
 * refuses a third level outright ("A sub-department can only sit under a main
 * department"), so the parent picker only ever offers top-level ones.
 *
 * Each department is also a wallet — the wallet comes back embedded in the
 * department row, which is the proof. The board says a new one starts at 0
 * and warns you to top it up; it does not. It opens at the company's opening
 * allowance, so the sheet says that instead, and the real figure is shown
 * from the create response rather than guessed. */
export default function Departments() {
  const online = useOnline();
  const { me } = useAuth();
  const { pages } = useRoles();
  const q = useDepartments();
  const { addDepartment, setDepartmentActive } = useOrgActions();

  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState<Dept | null>(null);

  const tops = q.all.filter((d) => d.level === "DEPARTMENT");

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Departments",
          headerBackTitle: "Industries",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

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
          <Skeleton rows={7} />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : (
        
          <>
            <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
              {q.all.length} in {me?.company.name} · each one has its own wallet
            </Text>
            {made ? (
              <View style={st.made}>
                <Text style={t.body}>
                  {made.name} created, with a wallet of {fmtTokens(made.wallet?.balance ?? 0)} tokens.
                </Text>
              </View>
            ) : null}
            {q.groups.map((g) => (
              <View key={g.parentId ?? "top"}>
                <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
                  {g.parentName}
                </Text>
                {g.rows.map((d, i) => (
                  <Row
                    key={d.id}
                    first={i === 0}
                    title={d.name}
                    meta={[
                      `${d.activeEmployeCount} ${d.activeEmployeCount === 1 ? "person" : "people"}`,
                      d.subDepartmentCount
                        ? `${d.subDepartmentCount} ${d.subDepartmentCount === 1 ? "sub-department" : "sub-departments"}`
                        : null,
                      d.heads.length ? `led by ${d.heads.map((h) => h.fullName).join(", ")}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    onPress={
                      pages?.manageOrganization
                        ? () => setDepartmentActive.mutate({ id: d.id, isActive: !d.isActive })
                        : undefined
                    }
                    right={
                      <View style={{ alignItems: "flex-end", gap: 4 }}>
                        {d.wallet ? (
                          <Text style={[t.body, { fontVariant: ["tabular-nums"] }]}>
                            {fmtTokens(d.wallet.balance)}
                          </Text>
                        ) : null}
                        {!d.isActive ? <Pill label="Inactive" tone="default" /> : null}
                      </View>
                    }
                  />
                ))}
              </View>
            ))}
            {pages?.manageOrganization ? (
              <View style={{ padding: space.lg }}>
                <Button label="New department" variant="secondary" onPress={() => setAdding(true)} />
                {setDepartmentActive.isError ? (
                  <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
                    {errorText(setDepartmentActive.error)}
                  </Text>
                ) : null}
              </View>
            ) : null}
        
          </>
        
        )}
      </ScrollView>

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        locked={addDepartment.isPending}
        title="New department"
        subtitle="Top level, or under one that exists"
      >
        {adding ? (
          <AddBody
            tops={tops}
            companyId={me?.company.id ?? ""}
            busy={addDepartment.isPending}
            error={addDepartment.isError ? errorText(addDepartment.error) : null}
            onCancel={() => setAdding(false)}
            onAdd={(body) =>
              addDepartment.mutate(body, {
                onSuccess: (r) => {
                  setMade(r.department);
                  setAdding(false);
                },
              })
            }
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

function AddBody({
  tops,
  companyId,
  busy,
  error,
  onAdd,
  onCancel,
}: {
  tops: Dept[];
  companyId: string;
  busy: boolean;
  error: string | null;
  onAdd: (b: { companyId?: string; parentId?: string; name: string }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<string | null>(null);

  return (
    <View>
      <Text style={[t.label, { marginBottom: 6 }]}>Name</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="Platform"
        placeholderTextColor={colors.dim}
        editable={!busy}
        style={sheetInput}
      />

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Where it sits</Text>
      <View style={chipRow}>
        <Chip label="Top level" small on={parentId === null} onPress={() => setParentId(null)} />
        {/* Only main departments. A sub-department under a sub-department is
            a 400, so it is not offered. */}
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

      <View style={st.wallet}>
        <Text style={t.body}>
          A wallet is created with it, at the company&rsquo;s opening allowance. Nothing needs
          topping up before people there can ask Vega Rey anything.
        </Text>
      </View>

      {error ? <Text style={[t.small, { color: colors.accent }]}>{error}</Text> : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Create"
          disabled={!name.trim()}
          loading={busy}
          onPress={() =>
            onAdd(
              parentId
                ? { parentId, name: name.trim() }
                : { companyId, name: name.trim() },
            )
          }
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

const st = {
  made: {
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.md,
    borderWidth: 1.5,
    borderColor: colors.ok,
  },
  wallet: {
    marginTop: space.md,
    padding: space.md,
    backgroundColor: colors.wash,
  },
};
