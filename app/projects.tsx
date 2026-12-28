import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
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
import { Icon } from "../src/components/Icon";
import { NewProject } from "../src/components/NewProject";
import { api, errorText } from "../src/lib/api";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, space, type as t } from "../src/theme";

/* The list the board's "Project" screen opens from.
 *
 * Two things the list gained in workflow 15: a plus, and a search.
 *
 * The plus is not gated on a permission because there is no permission —
 * POST /projects takes anybody signed in and makes them the owner. Inventing a
 * flag here would hide a button the server would have honoured.
 *
 * The search is local. GET /projects takes no q and returns every project you
 * can see in one go, so filtering what is already in hand beats a round trip;
 * People searches the server because the company can be far longer than the
 * handful of projects anyone is in. */
export default function Projects() {
  const online = useOnline();
  const [q, setQ] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const query = useQuery({ queryKey: keys.projects, queryFn: () => api.projects() });
  const all = useMemo(() => query.data?.projects ?? [], [query.data]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return all;
    return all.filter((p) =>
      [p.name, p.description ?? "", p.owner.fullName, p.myRole ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(term),
    );
  }, [all, q]);

  return (
    <Screen>
      {/* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */}
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="Projects"
        kicker={all.length ? `${all.length} in all` : undefined}
        right={
          <Pressable
            onPress={() => setNewOpen(true)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="New project"
          >
            <Icon name="plus" size={22} color={colors.accent} />
          </Pressable>
        }
      />

      {all.length > 3 ? (
        <View style={{ paddingHorizontal: space.lg }}>
          <Field
            label="Search"
            value={q}
            onChangeText={setQ}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={`Search ${all.length} projects`}
            returnKeyType="search"
          />
        </View>
      ) : null}

      {query.isPending ? (
        <Skeleton rows={4} />
      ) : query.isError ? (
        <ErrorState
          message={errorText(query.error)}
          {...errorParts(query.error)}
          onRetry={() => void query.refetch()}
        />
      ) : rows.length === 0 ? (
        <Empty
          title={q ? "No project matches" : "No projects"}
          body={q ? "Try a name, an owner or your role in it." : "Projects you own or are a member of appear here."}
          {...(q ? {} : { action: { label: "Start one", onPress: () => setNewOpen(true) } })}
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
          {rows.map((p, i) => {
            const total = p.tasks.open + p.tasks.done;
            const pct = total ? Math.round((p.tasks.done / total) * 100) : null;
            return (
              <Row
                key={p.id}
                first={i === 0}
                title={p.name}
                meta={[p.owner.fullName, `${p.memberCount} people`, `${p.tasks.open} open`]
                  .filter(Boolean)
                  .join(" · ")}
                right={
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    {pct != null ? (
                      <Text style={[t.h3, { fontVariant: ["tabular-nums"] }]}>{pct}%</Text>
                    ) : null}
                    {p.manages ? <Pill label="You manage" tone="accent" /> : null}
                  </View>
                }
                onPress={() => router.push({ pathname: "/project/[id]", params: { id: p.id } })}
              />
            );
          })}
        </ScrollView>
      )}

      <NewProject
        visible={newOpen}
        onClose={() => setNewOpen(false)}
        onCreated={(id) => router.push({ pathname: "/project/[id]", params: { id } })}
      />
    </Screen>
  );
}
