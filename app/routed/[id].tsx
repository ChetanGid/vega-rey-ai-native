import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { router, Stack, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { Button, ErrorState, errorParts, Loading, Pill, Screen } from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { Sheet } from "../../src/components/Sheet";
import { PersonSheet } from "../../src/components/PersonSheet";
import { errorText, fmtTime, type RoutedDetail } from "../../src/lib/api";
import { useRoutedActions, useRoutedDetail } from "../../src/lib/routed";
import { colors, fonts, hairline, radius, space, type as t } from "../../src/theme";

/* Workflow 8, steps 2 to 5 — one routed request.
 *
 * The reason the Agent picked you sits above the thread, because that is the
 * first thing you want to know. Then the thread, then four things you can do:
 * reply, have a model draft the reply, forward it, mark it done.
 *
 * The board's step 5 says replying moves it to Replied and drops it off your
 * queue. Measured, it does not: POST /reply leaves the routing WITH_LEAD so
 * follow-ups work, and POST /close is what finishes it. The screen follows
 * the API — "Mark done" is a separate button and the composer stays open
 * after you send. */
export default function RoutedRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useRoutedDetail(id);
  const { reply, close, forward, draft } = useRoutedActions(id);

  const [text, setText] = useState("");
  const [drafted, setDrafted] = useState<string | null>(null);
  const [forwarding, setForwarding] = useState(false);
  const [closing, setClosing] = useState(false);

  const d = q.data;
  const item = d?.item;

  async function send() {
    if (!text.trim()) return;
    await reply.mutateAsync(text.trim());
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setText("");
    setDrafted(null);
  }

  async function writeDraft(provider: "CLAUDE" | "OPENAI") {
    const res = await draft.mutateAsync(provider);
    setText(res.draft);
    setDrafted(provider === "CLAUDE" ? "Claude" : "ChatGPT");
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: item?.ref ?? "Request",
          headerBackTitle: "Routed",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : !d || !item ? (
        <ErrorState message="That request is not in your queue." onRetry={() => void q.refetch()} />
      ) : (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={90}>
          <View style={st.head}>
            <Text style={t.label}>
              {item.asker?.fullName ?? "Someone"}
              {item.asker?.department ? ` · ${item.asker.department}` : ""} · {fmtTime(item.sentAt)}
            </Text>
            <Text style={[t.h3, { marginTop: 6 }]}>{item.question}</Text>
            <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.sm }}>
              <Pill
                label={d.canReply ? "Waiting for you" : statusLabel(item.routingStatus)}
                tone={d.canReply ? "warn" : "ok"}
              />
            </View>
          </View>

          <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.xxl }}>
            {/* Step 2 — why you, before what. The Agent's own reason, with the
                name of whoever decided: a person override reads differently
                from the model's own call, and you should be able to tell. */}
            {item.reason || item.decidedByName ? (
              <View style={{ marginBottom: space.lg }}>
                <Text style={[t.label, { marginBottom: 6 }]}>Why it came to you</Text>
                {item.reason ? <Text style={t.body}>{item.reason}</Text> : null}
                <Text style={[t.small, { marginTop: 4 }]}>
                  Decided by{" "}
                  {item.decidedBy === "PERSON"
                    ? (item.decidedByName ?? "a manager")
                    : "the Central Agent"}
                  {item.decidedAt ? ` · ${fmtTime(item.decidedAt)}` : ""}
                </Text>
              </View>
            ) : null}

            <Text style={[t.label, { marginBottom: space.sm }]}>The thread</Text>
            {d.messages.map((m) => (
              <Message key={m.id} m={m} />
            ))}

            {d.timeline.length ? (
              <View style={{ marginTop: space.lg }}>
                <Text style={[t.label, { marginBottom: 6 }]}>
                  Details{item.took ? ` · answered in ${item.took}` : ""}
                </Text>
                {d.timeline.map((e, i) => (
                  <Text key={`${e.at}-${i}`} style={[t.small, { lineHeight: 20 }]}>
                    {fmtTime(e.at)} · {e.to.toLowerCase().replace(/_/g, " ")} · {e.by ?? "Vega Rey"}
                    {e.note ? ` — “${e.note}”` : ""}
                  </Text>
                ))}
              </View>
            ) : null}

            {!d.canReply ? (
              <Text style={[t.small, { textAlign: "center", marginTop: space.xl }]}>
                This request has been answered. Nothing more is needed from you.
              </Text>
            ) : null}
          </ScrollView>

          {/* Steps 3 to 5 — the four actions, only while it is still yours.
              Every one of them 409s after close, so they disappear instead. */}
          {d.canReply ? (
            <View style={st.composer}>
              <TextInput
                value={text}
                onChangeText={(v) => {
                  setText(v);
                  if (drafted) setDrafted(null);
                }}
                placeholder={`Reply to ${item.asker?.fullName ?? "them"}…`}
                placeholderTextColor={colors.dim}
                multiline
                editable={!draft.isPending && !reply.isPending}
                style={st.input}
              />

              {drafted ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>
                  Drafted with {drafted}. Check it and edit before sending.
                </Text>
              ) : null}
              {draft.isError ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>
                  {errorText(draft.error)}
                </Text>
              ) : null}
              {reply.isError ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>
                  {errorText(reply.error)}
                </Text>
              ) : null}

              {/* Passing it on and finishing it are not composer tools — they
                  are what you do instead of writing. Four buttons plus send
                  wrapped onto two rows at 390pt; these two read better as the
                  same underlined decisions the questions thread uses. */}
              <View style={st.decisions}>
                <Pressable onPress={() => setForwarding(true)} hitSlop={8} accessibilityRole="button">
                  <Text style={st.link}>Forward</Text>
                </Pressable>
                <Pressable onPress={() => setClosing(true)} hitSlop={8} accessibilityRole="button">
                  <Text style={st.link}>Mark done</Text>
                </Pressable>
              </View>

              <View style={st.tools}>
                {/* Only the writers the server says are connected. Live this
                    is ['CLAUDE','OPENAI']; anything else is a 400. */}
                {draft.isPending ? (
                  <View style={st.tool}>
                    <ActivityIndicator size="small" color={colors.accent} />
                    <Text style={[t.small, { color: colors.accent, fontWeight: "600" }]}>
                      Drafting
                    </Text>
                  </View>
                ) : (
                  d.drafters.map((p) => (
                    <Pressable
                      key={p}
                      onPress={() => void writeDraft(p)}
                      style={st.tool}
                      accessibilityRole="button"
                    >
                      <Icon name="spark" size={14} color={colors.muted} />
                      <Text style={[t.small, { fontWeight: "600" }]}>
                        {p === "CLAUDE" ? "Claude" : "ChatGPT"}
                      </Text>
                    </Pressable>
                  ))
                )}

                <View style={{ flex: 1 }} />

                <Pressable
                  onPress={() => void send()}
                  disabled={!text.trim() || reply.isPending || draft.isPending}
                  style={[
                    st.send,
                    !text.trim() || reply.isPending || draft.isPending ? { opacity: 0.35 } : null,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Send the reply"
                >
                  {reply.isPending ? (
                    <ActivityIndicator size="small" color={colors.accentInk} />
                  ) : (
                    <Icon name="send" size={17} color={colors.accentInk} />
                  )}
                </Pressable>
              </View>

              <Text style={[t.small, { marginTop: space.sm }]}>
                Your reply goes into {item.asker ? `${item.asker.fullName}\u2019s` : "their"} own
                chat. Mark it done when there is nothing left to say.
              </Text>
            </View>
          ) : null}
        </KeyboardAvoidingView>
      )}

      {/* Step 4 — forward. Same sheet the Agent's desk uses to override the
          routing; only the verb differs. */}
      <PersonSheet
        visible={forwarding}
        onClose={() => setForwarding(false)}
        busy={forward.isPending}
        error={forward.isError ? errorText(forward.error) : null}
        title="Forward to someone else"
        subtitle="Leads are listed first"
        verb="Forward"
        notePlaceholder="You have the lane data already"
        onPick={(employeId, note) =>
          forward.mutate(
            { employeId, ...(note ? { note } : {}) },
            {
              onSuccess: () => {
                setForwarding(false);
                /* It is somebody else's now — reading it again 404s, so go
                   back to the queue rather than show a dead screen. */
                router.back();
              },
            },
          )
        }
      />

      <Sheet
        visible={closing}
        onClose={() => setClosing(false)}
        locked={close.isPending}
        title="Mark this done"
        subtitle={item?.ref}
      >
        <Text style={[t.body, { marginBottom: space.md }]}>
          The request closes and leaves your queue. Everything you sent stays in{" "}
          {item?.asker ? `${item.asker.fullName}\u2019s` : "their"} chat, and a new request can be
          started if there is more.
        </Text>
        {close.isError ? (
          <Text style={[t.small, { color: colors.accent }]}>{errorText(close.error)}</Text>
        ) : null}
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button
            label="Mark done"
            loading={close.isPending}
            onPress={() => close.mutate(undefined, { onSuccess: () => setClosing(false) })}
          />
          <Button variant="quiet" label="Cancel" onPress={() => setClosing(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}

function Message({
  m,
}: {
  m: RoutedDetail["messages"][number];
}) {
  /* A SYSTEM line is the Agent narrating what it did — centred and italic, so
     it reads as a note about the thread rather than part of it. */
  if (m.senderType === "SYSTEM") {
    return (
      <Text style={[t.small, { textAlign: "center", fontStyle: "italic", marginVertical: space.sm }]}>
        {m.body} · {fmtTime(m.createdAt)}
      </Text>
    );
  }
  const mine = m.senderType === "EMPLOYE";
  return (
    <View style={{ alignItems: mine ? "flex-end" : "flex-start", marginBottom: space.md }}>
      <Text style={[t.small, { marginBottom: 4 }]}>
        {mine ? "You" : (m.senderName ?? (m.senderType === "AI" ? "Vega Rey" : "They"))} ·{" "}
        {fmtTime(m.createdAt)}
      </Text>
      <View style={mine ? st.mine : st.theirs}>
        <Text style={[t.body, mine ? { color: colors.accentInk } : null]}>{m.body}</Text>
      </View>
    </View>
  );
}

const statusLabel = (s: string) =>
  s === "REPLIED" ? "Replied" : s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ");

const st = {
  head: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.ink,
  },
  theirs: {
    maxWidth: "88%" as const,
    backgroundColor: colors.wash,
    padding: space.md,
    borderRadius: radius.card,
  },
  mine: {
    maxWidth: "88%" as const,
    backgroundColor: colors.accent,
    padding: space.md,
    borderRadius: radius.card,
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
    marginTop: space.sm,
  },
  decisions: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.lg,
    marginTop: space.md,
  },
  link: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    color: colors.accent,
    textDecorationLine: "underline" as const,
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
};
