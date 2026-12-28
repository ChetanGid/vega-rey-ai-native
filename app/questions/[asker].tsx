import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Stack, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { Button, ErrorState, errorParts, Loading, Pill, Screen } from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { Sheet } from "../../src/components/Sheet";
import { errorText, fmtTime, modelName, type Assignment } from "../../src/lib/api";
import { isOpen, useAnswerActions, useDraft, useQuestions } from "../../src/lib/questions";
import { colors, fonts, hairline, radius, space, type as t } from "../../src/theme";

/* Workflow 7, steps 2 to 5 — one colleague's thread.
 *
 * Everything they ever asked you, oldest first, with your answers under them.
 * Only the one still on you is ringed, because only one of them is a decision.
 *
 *   POST /assignments/:id/accept          OFFERED -> ACCEPTED,
 *                                         and the request ASSIGNED -> WAITING_EMPLOYE
 *   POST /assignments/:id/assist          202 + streamUrl; SSE delta, then done
 *   POST /assignments/:id/answer          { body, usedAi? }
 *   POST /assignments/:id/decline         { note? }, note optional
 *
 * Declining something already answered is a 409 ("This question has already
 * been answered, declined or withdrawn"), so the buttons disappear the moment
 * the status leaves OFFERED or ACCEPTED rather than failing on tap. */
export default function QuestionThread() {
  const { asker } = useLocalSearchParams<{ asker: string }>();
  const q = useQuestions();
  const { accept, decline, answer } = useAnswerActions();

  const [reply, setReply] = useState("");
  const [declining, setDeclining] = useState<Assignment | null>(null);
  const [note, setNote] = useState("");

  const draft = useDraft(setReply);

  const thread = q.threads.find((x) => x.askerId === asker);
  /* The one you are answering: accepted first, then merely offered. There is
     only ever one — the server will not offer a second while one is live. */
  const live =
    thread?.items.find((a) => a.status === "ACCEPTED") ??
    thread?.items.find((a) => a.status === "OFFERED") ??
    null;

  async function send() {
    if (!live || !reply.trim()) return;
    await answer.mutateAsync({
      id: live.id,
      body: reply.trim(),
      /* Only when a model actually wrote it. Passing the model id for text the
         person typed themselves would put someone else's name on their words. */
      ...(draft.model ? { usedAi: draft.model } : {}),
    });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setReply("");
    draft.clearModel();
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: thread?.askerName ?? "Question",
          headerBackTitle: "Questions",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : !thread ? (
        <ErrorState message="That thread is not in your questions." onRetry={() => void q.refetch()} />
      ) : (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={90}>
          <View style={st.head}>
            <Text style={t.label}>
              {thread.askerName}
              {thread.designation ? ` · ${thread.designation}` : ""} ·{" "}
              {thread.waiting > 0 ? `${thread.waiting} waiting for you` : "nothing waiting"}
            </Text>
          </View>

          <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}>
            {thread.items.map((a) => (
              <Item
                key={a.id}
                a={a}
                live={live?.id === a.id}
                busy={accept.isPending || decline.isPending}
                onAccept={() => accept.mutate(a.id)}
                onDecline={() => {
                  setNote("");
                  setDeclining(a);
                }}
              />
            ))}

            {thread.waiting === 0 ? (
              <Text style={[t.small, { textAlign: "center", marginTop: space.xl }]}>
                Nothing waiting from {thread.askerName}. Their next question will appear here.
              </Text>
            ) : null}
          </ScrollView>

          {/* Step 3 — the composer, open only once you have said you will answer.
              Before that the question is still offered and the server would
              refuse an answer anyway. */}
          {live?.status === "ACCEPTED" ? (
            <View style={st.composer}>
              <Text style={[t.small, { marginBottom: 6 }]}>
                Answering <Text style={t.mono}>{live.request.ref}</Text>
              </Text>

              <TextInput
                value={reply}
                onChangeText={setReply}
                placeholder={`Reply to ${thread.askerName}…`}
                placeholderTextColor={colors.dim}
                multiline
                editable={draft.state === "idle" && !answer.isPending}
                style={st.input}
              />

              {draft.model ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>
                  Drafted with {modelName(draft.model)}. Check it and edit before sending.
                </Text>
              ) : null}
              {draft.error ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>{draft.error}</Text>
              ) : null}
              {answer.isError ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>
                  {errorText(answer.error)}
                </Text>
              ) : null}

              <View style={st.tools}>
                {draft.state === "drafting" ? (
                  <Pressable onPress={draft.stop} style={st.tool} accessibilityRole="button">
                    <ActivityIndicator size="small" color={colors.accent} />
                    <Text style={[t.small, { color: colors.accent, fontWeight: "600" }]}>Stop</Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      onPress={() => void draft.start(live.id, "CLAUDE")}
                      style={st.tool}
                      accessibilityRole="button"
                    >
                      <Icon name="spark" size={14} color={colors.muted} />
                      <Text style={[t.small, { fontWeight: "600" }]}>Claude</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => void draft.start(live.id, "CHATGPT")}
                      style={st.tool}
                      accessibilityRole="button"
                    >
                      <Icon name="spark" size={14} color={colors.muted} />
                      <Text style={[t.small, { fontWeight: "600" }]}>ChatGPT</Text>
                    </Pressable>
                  </>
                )}

                <View style={{ flex: 1 }} />

                <Pressable
                  onPress={() => void send()}
                  disabled={!reply.trim() || answer.isPending || draft.state === "drafting"}
                  style={[
                    st.send,
                    !reply.trim() || answer.isPending || draft.state === "drafting"
                      ? { opacity: 0.35 }
                      : null,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Send the answer"
                >
                  {answer.isPending ? (
                    <ActivityIndicator size="small" color={colors.accentInk} />
                  ) : (
                    <Icon name="send" size={17} color={colors.accentInk} />
                  )}
                </Pressable>
              </View>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      )}

      {/* Step 5 — decline. The note is optional, as the server has it, and
          declining does not kill the question: it goes back to the asker. */}
      <Sheet
        visible={declining !== null}
        onClose={() => setDeclining(null)}
        locked={decline.isPending}
        title="Decline this question"
        subtitle={declining?.request.ref}
      >
        <Text style={[t.body, { marginBottom: space.md }]}>
          {declining?.asker?.fullName ?? "They"} will be told, and can send it to Vega Rey or
          somebody else.
        </Text>
        <Text style={[t.label, { marginBottom: 6 }]}>Why can&rsquo;t you take it? (optional)</Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="On leave until the 5th"
          placeholderTextColor={colors.dim}
          multiline
          editable={!decline.isPending}
          maxLength={500}
          style={st.note}
        />
        {decline.isError ? (
          <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
            {errorText(decline.error)}
          </Text>
        ) : null}
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button
            label="Decline"
            loading={decline.isPending}
            onPress={() => {
              if (!declining) return;
              decline.mutate(
                { id: declining.id, ...(note.trim() ? { note: note.trim() } : {}) },
                { onSuccess: () => setDeclining(null) },
              );
            }}
          />
          <Button variant="quiet" label="Cancel" onPress={() => setDeclining(null)} />
        </View>
      </Sheet>
    </Screen>
  );
}

function Item({
  a,
  live,
  busy,
  onAccept,
  onDecline,
}: {
  a: Assignment;
  live: boolean;
  busy: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const open = isOpen(a);
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={[t.small, { marginBottom: 4 }]}>
        <Text style={{ fontWeight: "600" }}>{a.asker?.fullName ?? "Someone"}</Text> ·{" "}
        <Text style={t.mono}>{a.request.ref}</Text> · {fmtTime(a.offeredAt)}
      </Text>

      {/* Only the live one is ringed. A thread where every bubble has a border
          tells you nothing about which one is a decision. */}
      <View style={[st.theirs, live ? st.ringed : null]}>
        <Text style={t.body}>{a.request.question}</Text>
      </View>

      {open ? (
        <View style={st.actions}>
          <Pill label={a.status === "ACCEPTED" ? "You’re answering" : "Waiting for you"} tone="warn" />
          {a.status === "OFFERED" ? (
            <>
              <Pressable onPress={onAccept} disabled={busy} hitSlop={8} accessibilityRole="button">
                <Text style={st.link}>I’ll answer</Text>
              </Pressable>
              <Pressable onPress={onDecline} disabled={busy} hitSlop={8} accessibilityRole="button">
                <Text style={st.link}>Decline</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={onDecline} disabled={busy} hitSlop={8} accessibilityRole="button">
              <Text style={st.link}>Hand it back</Text>
            </Pressable>
          )}
        </View>
      ) : null}

      {a.answer ? (
        <View style={{ alignItems: "flex-end", marginTop: space.sm }}>
          <Text style={[t.small, { marginBottom: 4 }]}>
            You{a.answer.usedAi ? ` · with ${modelName(a.answer.usedAi)}` : ""} ·{" "}
            {fmtTime(a.answer.at)}
          </Text>
          <View style={st.mine}>
            <Text style={[t.body, { color: colors.accentInk }]}>{a.answer.body}</Text>
          </View>
        </View>
      ) : null}

      {!open && !a.answer ? (
        <Text style={[t.small, { marginTop: 4 }]}>
          {a.status === "DECLINED" ? "You declined this" : a.status.toLowerCase()}
          {a.note ? ` — “${a.note}”` : ""}
        </Text>
      ) : null}
    </View>
  );
}

const st = {
  head: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  theirs: {
    alignSelf: "flex-start" as const,
    maxWidth: "88%" as const,
    backgroundColor: colors.wash,
    padding: space.md,
    borderRadius: radius.card,
  },
  ringed: { borderWidth: 1.5, borderColor: colors.accent },
  mine: {
    maxWidth: "88%" as const,
    backgroundColor: colors.accent,
    padding: space.md,
    borderRadius: radius.card,
  },
  actions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.md,
    marginTop: space.sm,
    flexWrap: "wrap" as const,
  },
  link: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    color: colors.accent,
    textDecorationLine: "underline" as const,
  },
  composer: {
    padding: space.lg,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  input: {
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.bg,
    padding: space.md,
    minHeight: 72,
    maxHeight: 160,
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
    textAlignVertical: "top" as const,
  },
  tools: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.sm,
    marginTop: space.md,
  },
  tool: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    height: 32,
    paddingHorizontal: space.md,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  send: {
    width: 36,
    height: 36,
    backgroundColor: colors.accent,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  note: {
    borderWidth: hairline,
    borderColor: colors.ink,
    backgroundColor: colors.bg,
    padding: space.md,
    minHeight: 72,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    textAlignVertical: "top" as const,
  },
};
