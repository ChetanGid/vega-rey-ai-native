import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  Skeleton,
  OfflineBar,
  Pill,
  Row,
  Screen,
} from "../src/components/ui";
import { api, errorText, type Person } from "../src/lib/api";
import { AddPerson } from "../src/components/AddPerson";
import { useAuth, useRoles } from "../src/lib/auth";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { Icon } from "../src/components/Icon";
import { colors, hairline, space, type as t } from "../src/theme";

/* People — "search first, then A–Z", as the board has it.
 *
 * There is no flat /people endpoint: the org structure call is what returns
 * the roster, so that is what this uses. The board's rows read "allocated 4
 * projects"; that number is not in this response and is not computable without
 * one request per project, so the rows carry designation and department
 * instead. An invented count would have been worse than an honest one. */
export default function People() {
  const { me } = useAuth();
  const { pages } = useRoles();
  const companyId = me?.company.id ?? "";
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const online = useOnline();

  const query = useQuery({
    queryKey: keys.people(companyId),
    queryFn: () => api.structure(companyId),
    enabled: !!companyId,
  });

  const groups = useMemo(() => {
    const all = query.data?.employees ?? [];
    const needle = q.trim().toLowerCase();
    const matched = needle
      ? all.filter(
          (p) =>
            p.fullName.toLowerCase().includes(needle) ||
            p.loginId.toLowerCase().includes(needle) ||
            p.designation.name.toLowerCase().includes(needle) ||
            (p.primaryDepartment?.name ?? "").toLowerCase().includes(needle),
        )
      : all;

    const sorted = [...matched].sort((a, b) => a.fullName.localeCompare(b.fullName));
    const out: { letter: string; people: Person[] }[] = [];
    for (const person of sorted) {
      const letter = (person.fullName.trim()[0] ?? "#").toUpperCase();
      const last = out[out.length - 1];
      if (last && last.letter === letter) last.people.push(person);
      else out.push({ letter, people: [person] });
    }
    return out;
  }, [query.data, q]);

  const total = query.data?.employees.length ?? 0;

  return (
    <Screen>
      {/* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */}
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="People"
        kicker={total ? `${total} in ${query.data?.company.name}` : undefined}
        /* Workflow 12 starts here. Hidden unless the server would allow it:
           POST /org/employe is a flat 403 without manageOrganization. */
        right={
          pages?.manageOrganization ? (
            <Pressable
              onPress={() => setAdding(true)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Add a person"
            >
              <Icon name="plus" size={22} color={colors.accent} />
            </Pressable>
          ) : undefined
        }
      />

      <View style={{ paddingHorizontal: space.lg }}>
        <Field
          label="Search"
          value={q}
          onChangeText={setQ}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={total ? `Search ${total} people` : "Search"}
          returnKeyType="search"
        />
      </View>

      {query.isPending ? (
        <Skeleton rows={8} />
      ) : query.isError ? (
        <ErrorState message={errorText(query.error)} {...errorParts(query.error)} onRetry={() => void query.refetch()} />
      ) : groups.length === 0 ? (
        <Empty
          title={q ? "No one matches" : "No one here"}
          body={q ? "Try a name, a login, a role or a department." : undefined}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching}
              onRefresh={() => void query.refetch()}
              tintColor={colors.accent}
            />
          }
        >
          {groups.map((g) => (
            <View key={g.letter}>
              <View style={s.letter}>
                <Text style={t.label}>{g.letter}</Text>
              </View>
              {g.people.map((p, i) => (
                <Row
                  key={p.id}
                  first={i === 0}
                  title={p.fullName}
                  meta={[
                    p.id === me?.id ? "You" : `@${p.loginId}`,
                    p.designation.name,
                    p.primaryDepartment?.name,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  right={p.isActive ? undefined : <Pill label="Inactive" tone="warn" />}
                  onPress={() => router.push({ pathname: "/person/[id]", params: { id: p.id } })}
                />
              ))}
            </View>
          ))}
        </ScrollView>
      )}

      <AddPerson
        visible={adding}
        onClose={() => setAdding(false)}
        /* Straight to the person you just made: the next thing you do is
           almost always give them a role or check what you picked. */
        onAdded={(p) => router.push({ pathname: "/person/[id]", params: { id: p.id } })}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  letter: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    paddingBottom: space.xs,
    backgroundColor: colors.bg,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
});
