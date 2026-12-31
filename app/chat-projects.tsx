import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Stack, router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  OfflineBar,
  Row,
  Screen,
  Skeleton,
} from "../src/components/ui";
import { Sheet } from "../src/components/Sheet";
import { api, errorText, fmtDay } from "../src/lib/api";
import { useFlash } from "../src/lib/flash";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, space } from "../src/theme";

/* Projects of chats.
 *
 * Not the work projects on /projects — those have members, tasks and a
 * budget. These only group conversations and give them shared instructions,
 * the way Claude and ChatGPT do: everything said in a chat inside a project
 * follows what the project says.
 *
 * The search box is local, over a list that is already in hand. These are
 * somebody's own projects, so there are tens of them at most and a round
 * trip for each keystroke would buy nothing.
 */
export default function ChatProjects() {
  const online = useOnline();
  const qc = useQueryClient();
  const say = useFlash();
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");

  const list = useQuery({ queryKey: keys.chatProjects, queryFn: () => api.chatProjects() });

  const make = useMutation({
    mutationFn: () =>
      api.createChatProject({
        name: name.trim(),
        ...(instructions.trim() ? { instructions: instructions.trim() } : {}),
      }),
    onSuccess: (r) => {
      setAdding(false);
      setName("");
      setInstructions("");
      void qc.invalidateQueries({ queryKey: keys.chatProjects });
      router.push({ pathname: "/chat-project/[id]", params: { id: r.project.id } });
    },
    onError: (e) => say(errorText(e, "That project could not be made.")),
  });

  const shown = useMemo(() => {
    const all = list.data?.projects ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    // Every word has to appear somewhere, in any order: people type half a
    // name and a word from the description.
    const words = q.split(/\s+/);
    return all.filter((p) => {
      const text = `${p.name} ${p.description ?? ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [list.data, search]);

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="Chat projects"
        kicker="CHATS, GROUPED"
        right={<Button label="New" icon="plus" onPress={() => setAdding(true)} />}
      />

      {list.isPending ? (
        <Skeleton rows={5} />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} tintColor={colors.accent} />
          }
        >
          {list.data.projects.length ? (
            <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
              <Field
                label=""
                value={search}
                onChangeText={setSearch}
                placeholder="Search your projects"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          ) : null}

          {shown.length ? (
            shown.map((p, i) => (
              <Row
                key={p.id}
                first={i === 0}
                title={p.name}
                meta={p.description ?? (p.instructions ? "Has instructions" : "No instructions yet")}
                meta2={`${p.chats} ${p.chats === 1 ? "chat" : "chats"} · last touched ${fmtDay(p.updatedAt)}`}
                onPress={() => router.push({ pathname: "/chat-project/[id]", params: { id: p.id } })}
              />
            ))
          ) : list.data.projects.length ? (
            <Empty title="Nothing matches" body="Try fewer words." />
          ) : (
            <Empty
              title="No projects yet"
              body="Put related chats together and give them instructions every chat inside follows."
              action={{ label: "Make one", onPress: () => setAdding(true) }}
            />
          )}
        </ScrollView>
      )}

      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        locked={make.isPending}
        title="New chat project"
        subtitle="Every chat in it follows its instructions."
      >
        <Field label="NAME" value={name} onChangeText={setName} placeholder="What these chats are about" autoFocus />
        <Field
          label="INSTRUCTIONS"
          value={instructions}
          onChangeText={setInstructions}
          placeholder="How Vega should answer in these chats. You can add this later."
          multiline
          style={{ minHeight: 110, textAlignVertical: "top" }}
        />
        <Button label="Make it" loading={make.isPending} disabled={name.trim().length < 2} onPress={() => make.mutate()} />
        <View style={{ height: space.sm }} />
        <Button variant="secondary" label="Cancel" onPress={() => setAdding(false)} />
      </Sheet>
    </Screen>
  );
}
