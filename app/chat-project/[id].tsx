import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  Row,
  Screen,
  Section,
  Skeleton,
} from "../../src/components/ui";
import { Sheet } from "../../src/components/Sheet";
import { api, errorText, fmtDay } from "../../src/lib/api";
import { useFlash } from "../../src/lib/flash";
import { keys } from "../../src/lib/query";
import { colors, radius, space, type as t } from "../../src/theme";

/* One project of chats: its instructions, and the chats inside it.
 *
 * The instructions are the point of the screen — they are what every chat in
 * here follows — so they are editable in place rather than behind a separate
 * settings screen. The chats are a list that leads out to the chat itself.
 */
export default function ChatProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const say = useFlash();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");

  const view = useQuery({ queryKey: keys.chatProject(id), queryFn: () => api.chatProject(id), enabled: !!id });

  function startEditing() {
    const p = view.data?.project;
    setName(p?.name ?? "");
    setDescription(p?.description ?? "");
    setInstructions(p?.instructions ?? "");
    setEditing(true);
  }

  const save = useMutation({
    mutationFn: () =>
      api.updateChatProject(id, {
        name: name.trim(),
        // Emptied on purpose means null, not "": the server stores the
        // difference and an empty string would read as instructions that say
        // nothing rather than none at all.
        description: description.trim() || null,
        instructions: instructions.trim() || null,
      }),
    onSuccess: () => {
      setEditing(false);
      say("Saved");
      void qc.invalidateQueries({ queryKey: keys.chatProject(id) });
      void qc.invalidateQueries({ queryKey: keys.chatProjects });
    },
    onError: (e) => say(errorText(e, "That could not be saved.")),
  });

  const remove = useMutation({
    mutationFn: () => api.deleteChatProject(id),
    onSuccess: () => {
      say("Project deleted");
      void qc.invalidateQueries({ queryKey: keys.chatProjects });
      router.back();
    },
    onError: (e) => say(errorText(e, "That could not be deleted.")),
  });

  const d = view.data;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {view.isPending ? (
        <Skeleton rows={5} />
      ) : view.isError || !d ? (
        <ErrorState message={errorText(view.error)} {...errorParts(view.error)} onRetry={() => void view.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={view.isRefetching} onRefresh={() => void view.refetch()} tintColor={colors.accent} />
          }
        >
          <LargeTitle
            title={d.project.name}
            kicker="CHAT PROJECT"
            right={<Button variant="quiet" label="Edit" onPress={startEditing} />}
          />
          {d.project.description ? (
            <Text style={[t.body, { paddingHorizontal: space.xl }]}>{d.project.description}</Text>
          ) : null}

          <Section label="WHAT EVERY CHAT IN HERE FOLLOWS">
            <View style={{ paddingHorizontal: space.xl, paddingTop: space.sm }}>
              {d.project.instructions ? (
                <View style={{ padding: space.md, backgroundColor: colors.wash, borderRadius: radius.card }}>
                  <Text style={t.body}>{d.project.instructions}</Text>
                </View>
              ) : (
                <Text style={t.small}>
                  No instructions yet. Without them a chat in here behaves like any other.
                </Text>
              )}
            </View>
          </Section>

          <Section label={`${d.chats.length} ${d.chats.length === 1 ? "CHAT" : "CHATS"}`}>
            {d.chats.length ? (
              d.chats.map((c, i) => (
                <Row
                  key={c.id}
                  first={i === 0}
                  title={c.title || "Untitled chat"}
                  meta={fmtDay(c.updatedAt)}
                  onPress={() => router.push({ pathname: "/chat/[id]", params: { id: c.id } })}
                />
              ))
            ) : (
              <Empty title="No chats yet" body="Start one from the chat tab and put it in this project." />
            )}
          </Section>

          <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
            <Button variant="quiet" label="Delete this project" onPress={() => setRemoving(true)} />
          </View>
        </ScrollView>
      )}

      <Sheet visible={editing} onClose={() => setEditing(false)} locked={save.isPending} title="Edit the project">
        <KeyboardAwareScrollView bottomOffset={24} keyboardShouldPersistTaps="handled">
          <Field label="NAME" value={name} onChangeText={setName} />
          <Field
            label="DESCRIPTION"
            value={description}
            onChangeText={setDescription}
            placeholder="Optional — what these chats are about"
          />
          <Field
            label="INSTRUCTIONS"
            value={instructions}
            onChangeText={setInstructions}
            placeholder="How Vega should answer in every chat in this project"
            multiline
            style={{ minHeight: 130, textAlignVertical: "top" }}
          />
        </KeyboardAwareScrollView>
        <Button label="Save" loading={save.isPending} disabled={name.trim().length < 2} onPress={() => save.mutate()} />
        <View style={{ height: space.sm }} />
        <Button variant="secondary" label="Cancel" onPress={() => setEditing(false)} />
      </Sheet>

      {/* Deleting the project does not delete its chats, and saying so is the
          difference between a confirmed tap and a regretted one. */}
      <Sheet
        visible={removing}
        onClose={() => setRemoving(false)}
        locked={remove.isPending}
        title="Delete this project?"
        subtitle="The chats in it stay. They just stop following its instructions."
      >
        <Button label="Delete it" loading={remove.isPending} onPress={() => remove.mutate()} />
        <View style={{ height: space.sm }} />
        <Button variant="secondary" label="Keep it" onPress={() => setRemoving(false)} />
      </Sheet>
    </Screen>
  );
}
