import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { Stack } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  ErrorState,
  errorParts,
  LargeTitle,
  OfflineBar,
  Row,
  Screen,
  Section,
  Skeleton,
} from "../../src/components/ui";
import { Sheet, sheetInput } from "../../src/components/Sheet";
import { api, errorText } from "../../src/lib/api";
import { useRoles } from "../../src/lib/auth";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { colors, space, type as t } from "../../src/theme";

/* Designations — the ranks the approval rules actually compare.
 *
 * This screen exists because POST /org/designations had no way in: every
 * other org list could be added to from the app, and this one could only be
 * read, which meant a new company could be set up here but nobody could be
 * given a title it did not already have.
 *
 * Rank is the whole point, and it is why the list is ordered by it rather
 * than alphabetically: two designations with the same rank approve each
 * other's work, and one with a higher rank approves downward. The server
 * takes 0 to 100 and defaults to 10. */
const BANDS: { from: number; label: string; what: string }[] = [
  { from: 90, label: "Founding", what: "Approves anything. Sees every company." },
  { from: 60, label: "Leadership", what: "Approves across departments." },
  { from: 30, label: "Senior", what: "Approves inside their own department." },
  { from: 0, label: "Everyone else", what: "Work goes up for approval." },
];

const bandOf = (rank: number) => BANDS.find((b) => rank >= b.from)!;

export default function Designations() {
  const online = useOnline();
  const { pages } = useRoles();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: keys.designations(""), queryFn: () => api.designations() });

  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [rank, setRank] = useState("10");

  const add = useMutation({
    mutationFn: (body: { name: string; rank: number }) => api.addDesignation(body.name, body.rank),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["people", "designations"] });
      setName("");
      setRank("10");
      setAdding(false);
    },
  });

  /* Grouped by what the rank buys, because "rank 45" means nothing on its own
     and "approves inside their own department" means everything. */
  const groups = useMemo(() => {
    const all = [...(q.data?.designations ?? [])].sort((a, b) => b.rank - a.rank);
    return BANDS.map((b) => ({ band: b, items: all.filter((d) => bandOf(d.rank).from === b.from) })).filter(
      (g) => g.items.length,
    );
  }, [q.data]);

  const total = q.data?.designations.length ?? 0;
  const n = Number(rank);
  const ready = name.trim().length >= 2 && Number.isInteger(n) && n >= 0 && n <= 100;

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          /* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */
          title: "",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />
      {!online ? <OfflineBar /> : null}
      <LargeTitle title="Designations" kicker={total ? `${total} in all` : undefined} />

      {q.isPending ? (
        <Skeleton rows={5} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />
          }
        >
          {groups.map((g) => (
            <Section key={g.band.from} label={`${g.band.label} · ${g.items.length}`}>
              <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
                <Text style={t.small}>{g.band.what}</Text>
              </View>
              {g.items.map((d, i) => (
                <Row key={d.id} first={i === 0} title={d.name} meta={`Rank ${d.rank}`} />
              ))}
            </Section>
          ))}

          {pages?.manageOrganization ? (
            <View style={{ padding: space.lg }}>
              <Button label="New designation" variant="secondary" onPress={() => setAdding(true)} />
            </View>
          ) : null}
        </ScrollView>
      )}

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        locked={add.isPending}
        title="New designation"
        subtitle="A title, and the rank that decides what it can approve"
      >
        <View>
          <Text style={[t.label, { marginBottom: 6 }]}>Title</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Principal Engineer"
            placeholderTextColor={colors.dim}
            editable={!add.isPending}
            style={sheetInput}
          />

          <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Rank</Text>
          <TextInput
            value={rank}
            onChangeText={(v) => setRank(v.replace(/[^\d]/g, "").slice(0, 3))}
            keyboardType="number-pad"
            placeholder="10"
            placeholderTextColor={colors.dim}
            editable={!add.isPending}
            style={[sheetInput, { fontVariant: ["tabular-nums"] }]}
          />
          <Text style={[t.small, { marginTop: 6 }]}>
            0 to 100. {Number.isFinite(n) && n >= 0 && n <= 100 ? `${bandOf(n).label}: ${bandOf(n).what}` : "Out of range."}
          </Text>

          {add.isError ? (
            <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{errorText(add.error)}</Text>
          ) : null}

          <View style={{ marginTop: space.lg, gap: space.sm }}>
            <Button
              label="Create"
              disabled={!ready}
              loading={add.isPending}
              onPress={() => add.mutate({ name: name.trim(), rank: n })}
            />
            <Button variant="quiet" label="Cancel" onPress={() => setAdding(false)} />
          </View>
        </View>
      </Sheet>
    </Screen>
  );
}
