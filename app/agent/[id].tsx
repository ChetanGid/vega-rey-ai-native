import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { Stack, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { ErrorState, errorParts, Loading, Pill, Screen, Stat } from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { PersonSheet } from "../../src/components/PersonSheet";
import { Reading } from "../../src/components/Reading";
import { errorText, fmtTime, type RoutedDetail, type RoutedItem } from "../../src/lib/api";
import { routingLabel, routingTone, useAgentActions, useAgentRequest } from "../../src/lib/agent";
import { colors, fonts, hairline, radius, space, type as t } from "../../src/theme";

/* Workflow 9, steps 3 and 4 — one request, and the override.
 *
 * The Agent shows its working: who it went to, who decided, what the
 * classifier read, how long it took. Every field here is on the live
 * response — and where the classifier never ran, the screen says that
 * instead of drawing an empty chart. On this machine classification is null
 * for every request, because AI_SERVICE_URL is unset and the fallback never
 * classifies. */
export default function AgentRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useAgentRequest(id);
  const { assign, reply, draft } = useAgentActions(id);

  const [text, setText] = useState("");
  const [drafted, setDrafted] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  const d = q.data;
  const item = d?.item;

  async function send() {
    if (!text.trim()) return;
    await reply.mutateAsync(text.trim());
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setText("");
    setDrafted(null);
  }

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: item?.ref ?? "Request",
          headerBackTitle: "Requests",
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
        <ErrorState message="That request is not on the desk." onRetry={() => void q.refetch()} />
      ) : (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={90}>
          <View style={st.head}>
            <Text style={t.label}>
              {item.asker?.fullName ?? "Someone"}
              {item.asker?.department ? ` · ${item.asker.department}` : ""}
            </Text>
            <Text style={[t.h3, { marginTop: 6 }]}>{item.question}</Text>
            <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.sm }}>
              <Pill label={routingLabel(item.routingStatus)} tone={routingTone(item.routingStatus)} />
            </View>
          </View>

          <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
            <View style={{ borderBottomWidth: hairline, borderColor: colors.line }}>
              <Stat first label="Routed to" value={item.lead?.fullName ?? "Central Agent"} />
              <Stat
                label="Decided by"
                value={item.decidedBy === "PERSON" ? (item.decidedByName ?? "a manager") : "the Central Agent"}
              />
              <Stat label="Department" value={item.department?.name ?? "—"} />
              {/* "2 held" told you a number and not a thing you could act on.
                  The web names who is holding it and what each one is
                  approving — a minister for an industry, or the budget — and
                  both were already on the item. Pending first, because that
                  is the part somebody is waiting on. */}
              <Stat label="Approvals" value={approvalsLine(item.approvals)} />
              <Stat label="Sent" value={fmtTime(item.sentAt)} />
              <Stat label="Took" value={item.took ?? "—"} />
            </View>

            {item.reason ? (
              <View style={{ padding: space.lg }}>
                <Text style={[t.label, { marginBottom: 6 }]}>Why that call</Text>
                <Text style={t.body}>{item.reason}</Text>
              </View>
            ) : null}

            {/* What the classifier read — the same panel the approvals screen
                uses. Where it never ran the screen says so: this desk is the
                one place the absence is the point, so a missing panel would
                read as a bug rather than as an engine that is not wired up. */}
            <View style={{ paddingHorizontal: space.lg }}>
              {item.classification ? (
                <Reading c={item.classification} />
              ) : (
                <Text style={t.small}>
                  Nothing was classified. The Central Agent routed this on its own rules — the
                  classifier runs in the AI service, which is not connected here.
                </Text>
              )}
            </View>

            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
              The thread
            </Text>
            <View style={{ paddingHorizontal: space.lg }}>
              {d.messages.map((m) => (
                <Message key={m.id} m={m} />
              ))}
            </View>

            {d.timeline.length ? (
              <View style={{ padding: space.lg }}>
                <Text style={[t.label, { marginBottom: 6 }]}>Timeline</Text>
                {d.timeline.map((e, i) => (
                  <Text key={`${e.at}-${i}`} style={[t.small, { lineHeight: 20 }]}>
                    {fmtTime(e.at)} · {e.to.toLowerCase().replace(/_/g, " ")} · {e.by ?? "Vega Rey"}
                    {e.note ? ` — “${e.note}”` : ""}
                  </Text>
                ))}
              </View>
            ) : null}

            {!d.canAssign && !d.canAgentReply ? (
              <Text style={[t.small, { textAlign: "center", paddingHorizontal: space.lg }]}>
                This request is finished. Nothing here can be changed.
              </Text>
            ) : null}
          </ScrollView>

          {d.canAssign || d.canAgentReply ? (
            <View style={st.composer}>
              {d.canAgentReply ? (
                <TextInput
                  value={text}
                  onChangeText={(v) => {
                    setText(v);
                    if (drafted) setDrafted(null);
                  }}
                  placeholder="Answer it yourself…"
                  placeholderTextColor={colors.dim}
                  multiline
                  editable={!draft.isPending && !reply.isPending}
                  style={st.input}
                />
              ) : null}

              {drafted ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>
                  Drafted with {drafted}. Check it and edit before sending.
                </Text>
              ) : null}
              {draft.isError || reply.isError || assign.isError ? (
                <Text style={[t.small, { marginTop: 6, color: colors.accent }]}>
                  {errorText(draft.error ?? reply.error ?? assign.error)}
                </Text>
              ) : null}

              {d.canAssign ? (
                <View style={st.decisions}>
                  <Pressable onPress={() => setAssigning(true)} hitSlop={8} accessibilityRole="button">
                    <Text style={st.link}>Give it to someone else</Text>
                  </Pressable>
                </View>
              ) : null}

              {d.canAgentReply ? (
                <View style={st.tools}>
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
                        onPress={() =>
                          void draft.mutateAsync(p).then((r) => {
                            setText(r.draft);
                            setDrafted(p === "CLAUDE" ? "Claude" : "ChatGPT");
                          })
                        }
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
              ) : null}
            </View>
          ) : null}
        </KeyboardAvoidingView>
      )}

      {/* Step 4 — the override. Same sheet as forwarding, different verb: the
          timeline flips decidedBy from AGENT to PERSON and keeps your name. */}
      <PersonSheet
        visible={assigning}
        onClose={() => setAssigning(false)}
        busy={assign.isPending}
        error={assign.isError ? errorText(assign.error) : null}
        title="Give it to someone else"
        subtitle="Overrides the Agent — the timeline records that a person decided"
        verb="Assign"
        notePlaceholder="Yours — you ran the pilot"
        onPick={(employeId, note) =>
          assign.mutate({ employeId, ...(note ? { note } : {}) }, { onSuccess: () => setAssigning(false) })
        }
      />
    </Screen>
  );
}

function Message({ m }: { m: RoutedDetail["messages"][number] }) {
  if (m.senderType === "SYSTEM") {
    return (
      <Text style={[t.small, { textAlign: "center", fontStyle: "italic", marginVertical: space.sm }]}>
        {m.body} · {fmtTime(m.createdAt)}
      </Text>
    );
  }
  /* On this desk nothing is "yours": you are reading somebody else's thread.
     The asker goes left, every answer right, whoever wrote it. */
  const answer = m.senderType !== "USER";
  return (
    <View style={{ alignItems: answer ? "flex-end" : "flex-start", marginBottom: space.md }}>
      <Text style={[t.small, { marginBottom: 4 }]}>
        {m.senderName ?? (m.senderType === "AI" ? "Vega Rey" : "They")} · {fmtTime(m.createdAt)}
      </Text>
      <View style={answer ? st.answer : st.asked}>
        <Text style={[t.body, answer ? { color: colors.accentInk } : null]}>{m.body}</Text>
      </View>
    </View>
  );
}

const st = {
  head: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.md,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.ink,
  },
  asked: {
    maxWidth: "88%" as const,
    backgroundColor: colors.wash,
    padding: space.md,
    borderRadius: radius.card,
  },
  answer: {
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
  decisions: { flexDirection: "row" as const, alignItems: "center" as const, gap: space.lg, marginTop: space.md },
  link: {
    fontFamily: fonts.bodySemi,
    fontSize: 13,
    color: colors.accent,
    textDecorationLine: "underline" as const,
  },
  tools: { flexDirection: "row" as const, alignItems: "center" as const, gap: space.sm, marginTop: space.sm },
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

/** "Mira (Retail), Ravi (budget)" — who is holding this and what for. */
function approvalsLine(approvals: RoutedItem["approvals"]): string {
  if (!approvals || approvals.length === 0) return "None needed";
  const what = (a: NonNullable<RoutedItem["approvals"]>[number]) =>
    a.kind === "BUDGET" ? "budget" : (a.industry ?? "industry");
  const pending = approvals.filter((a) => a.status === "PENDING");
  if (pending.length) return `Waiting for ${pending.map((a) => `${a.approver} (${what(a)})`).join(", ")}`;
  return approvals.map((a) => `${a.approver} (${what(a)}) ${a.status.toLowerCase()}`).join(", ");
}
