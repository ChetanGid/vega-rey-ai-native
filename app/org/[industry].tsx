import { useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Button, errorParts, ErrorState, Loading, OfflineBar, Pill, Row, Screen, Stat } from "../../src/components/ui";
import { useOnline } from "../../src/lib/useOnline";
import { Sheet, sheetInput } from "../../src/components/Sheet";
import { useRoles } from "../../src/lib/auth";
import { errorText } from "../../src/lib/api";
import { useBreakdown, useOrgActions } from "../../src/lib/orgtree";
import type { IndustryBreakdownCompany } from "../../src/lib/api";
import { colors, hairline, space, type as t } from "../../src/theme";

/* Workflow 13, steps 2 and 3 — one industry.
 *
 * Ministers first, because they are who the approval queue calls; then the
 * companies under it. Adding a company needs an industry and nothing else —
 * the owner is optional and the server will take it later. */
export default function IndustryScreen() {
  const online = useOnline();
  const { industry } = useLocalSearchParams<{ industry: string }>();
  const { pages } = useRoles();
  const q = useBreakdown(industry);
  const { addCompany, renameCompany, setCompanyActive } = useOrgActions();

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  /* The company being edited, held whole rather than by id: the sheet needs
     its name and whether it is active, and both come from this list. */
  const [editing, setEditing] = useState<IndustryBreakdownCompany | null>(null);
  const [newName, setNewName] = useState("");

  const d = q.data;
  const companies = d?.companies ?? [];
  const ministers = d?.ministers ?? [];
  const departments = companies.reduce((n, c) => n + c.departmentCount, 0);
  const people = companies.reduce((n, c) => n + c.employeCount, 0);

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: d?.industry.name ?? "Industry",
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
          <Loading />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : (
          <>
            <View style={{ borderTopWidth: hairline, borderBottomWidth: hairline, borderColor: colors.line, marginTop: space.sm }}>
              <Stat first label="Companies" value={String(companies.length)} />
              <Stat label="Ministers" value={String(ministers.length)} />
              <Stat label="Departments" value={String(departments)} />
              <Stat label="People" value={String(people)} />
            </View>

            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
              Ministers
            </Text>
            {ministers.length === 0 ? (
              <Text style={[t.small, { paddingHorizontal: space.lg }]}>
                Nobody approves spend here yet. Give someone the Minister role from their profile.
              </Text>
            ) : (
              ministers.map((m, i) => (
                <Row
                  key={m.id}
                  first={i === 0}
                  title={m.fullName}
                  meta={`${m.designation.name} · approves spend here · ${m.companyName}`}
                  onPress={() => router.push({ pathname: "/person/[id]", params: { id: m.id } })}
                />
              ))
            )}

            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
              Companies
            </Text>
            {companies.length === 0 ? (
              <Text style={[t.small, { paddingHorizontal: space.lg }]}>No companies yet.</Text>
            ) : (
              companies.map((c, i) => (
                <Row
                  key={c.id}
                  first={i === 0}
                  title={c.name}
                  meta={`${c.departmentCount} departments · ${c.employeCount} people${c.ownerName ? ` · ${c.ownerName}` : ""}`}
                  /* Workflow 20. Tapping now opens the level below — the teams
                     and who leads them — which is what a company row looks
                     like it should do. Renaming and retiring moved to a hold,
                     still gated on c.canManage: the server's own answer for
                     this company, narrower than the blanket
                     manageOrganization. */
                  onPress={() =>
                    router.push({ pathname: "/org/company/[id]", params: { id: c.id, industry } })
                  }
                  onLongPress={
                    c.canManage
                      ? () => {
                          setEditing(c);
                          setNewName(c.name);
                        }
                      : undefined
                  }
                  right={!c.isActive ? <Pill label="Retired" tone="default" /> : undefined}
                />
              ))
            )}
            {companies.length ? (
              <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
                Tap a company for its teams and who leads them. Hold one to rename or retire it.
              </Text>
            ) : null}
            {pages?.manageOrganization ? (
              <View style={{ padding: space.lg }}>
                <Button label="Add a company" variant="secondary" onPress={() => setAdding(true)} />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        locked={addCompany.isPending}
        title="New company"
        subtitle={d ? `Under ${d.industry.name}` : undefined}
      >
        <View>
          <Text style={[t.label, { marginBottom: 6 }]}>Company name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Northwind Logistics"
            placeholderTextColor={colors.dim}
            editable={!addCompany.isPending}
            style={sheetInput}
          />
          {/* The industry is not a choice here — you are already inside one,
              and it is what decides who approves the company's spend. */}
          <Text style={[t.small, { marginTop: space.md }]}>
            The industry decides who approves its spend. An owner is optional and can be added
            later.
          </Text>
          {addCompany.isError ? (
            <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
              {errorText(addCompany.error)}
            </Text>
          ) : null}
          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Button
              label="Create company"
              disabled={!name.trim()}
              loading={addCompany.isPending}
              onPress={() =>
                addCompany.mutate(
                  { industryId: industry, name: name.trim() },
                  {
                    onSuccess: () => {
                      setName("");
                      setAdding(false);
                    },
                  },
                )
              }
            />
            <Button variant="quiet" label="Cancel" onPress={() => setAdding(false)} />
          </View>
        </View>
      </Sheet>

      {/* Renaming or retiring one. Retiring is not deleting: the company, its
          departments and everything billed to them stay exactly where they
          are — it comes off the lists and nothing new can be filed under it. */}
      <Sheet
        visible={!!editing}
        onClose={() => setEditing(null)}
        locked={renameCompany.isPending || setCompanyActive.isPending}
        title={editing?.name ?? "Company"}
        subtitle={
          editing
            ? `${editing.departmentCount} departments · ${editing.employeCount} people`
            : undefined
        }
      >
        {editing ? (
          <View>
            <Text style={[t.label, { marginBottom: 6 }]}>Name</Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholderTextColor={colors.dim}
              editable={!renameCompany.isPending}
              style={sheetInput}
            />

            {renameCompany.isError || setCompanyActive.isError ? (
              <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
                {errorText(renameCompany.error ?? setCompanyActive.error)}
              </Text>
            ) : null}

            <View style={{ marginTop: space.lg, gap: space.sm }}>
              <Button
                label="Save the name"
                disabled={newName.trim().length < 2 || newName.trim() === editing.name}
                loading={renameCompany.isPending}
                onPress={() =>
                  renameCompany.mutate(
                    { id: editing.id, name: newName.trim() },
                    { onSuccess: () => setEditing(null) },
                  )
                }
              />
              <Button
                label={editing.isActive ? "Retire this company" : "Bring it back"}
                variant="secondary"
                loading={setCompanyActive.isPending}
                onPress={() =>
                  setCompanyActive.mutate(
                    { id: editing.id, isActive: !editing.isActive },
                    { onSuccess: () => setEditing(null) },
                  )
                }
              />
              <Button variant="quiet" label="Cancel" onPress={() => setEditing(null)} />
            </View>
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
