import { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  Button,
  ErrorState,
  errorParts,
  Loading,
  Pill,
  Screen,
  Section,
} from "../../src/components/ui";
import { Sheet } from "../../src/components/Sheet";
import { Reading } from "../../src/components/Reading";
import { Check, Plan } from "../../src/components/Plan";
import { api, errorText, fmtMoney, fmtTime, type ReviewDecision } from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { colors, fonts, hairline, space, type as t } from "../../src/theme";

/* Workflow 6, steps 2 to 5 — one approval.
 *
 * The board draws four screens. They are four states of this one, because
 * which of them you are looking at is decided entirely by the server:
 *
 *   claim OPEN                  -> read why it is yours, then claim it
 *   claim MINE + promptOwner    -> approve the job prompts
 *   plan running                -> the engines work; this polls
 *   result + check              -> approve, revise or reject
 *
 * Making them four routes would mean the client deciding where you are, and
 * the client does not know: another minister may have claimed it a second ago.
 *
 * Endpoints, all typed in api.ts and probed on this backend:
 *   GET  /approvals?status=pending|decided|all   200; anything else 400
 *   GET  /approvals/:id
 *   POST /approvals/:id/accept                   claim it
 *   POST /approvals/:id/prompts   { tokens }     only the edited prompts
 *   POST /approvals/:id/decision  { decision, note?, body? }
 *
 * The last three could not be exercised here: with AI_SERVICE_URL unset the
 * classifier never runs, so no request is ever held for review and /approvals
 * is empty for every user and every status. */
export default function ApprovalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<null | "reject" | "revise">(null);
  const [note, setNote] = useState("");

  const q = useQuery({
    queryKey: keys.approval(id),
    queryFn: () => api.approval(id),
    enabled: !!id,
    /* Step 4: the board says "the page updates by itself". It polls rather
       than holding a stream open — a phone radio kept awake for a plan that
       takes minutes costs battery for no gain, and the server has no SSE
       channel for a plan in any case. Only while something is running. */
    refetchInterval: (query) => (isRunning(query.state.data) ? 5_000 : false),
  });

  const item = q.data;
  const budget = item?.classification?.budget ?? null;

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: keys.approval(id) });
    void qc.invalidateQueries({ queryKey: ["approvals"] });
  };

  const accept = useMutation({
    mutationFn: () => api.acceptApproval(id),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      invalidate();
    },
  });

  const prompts = useMutation({
    mutationFn: (tokens: { id: string; prompt: string }[]) => api.approvePrompts(id, tokens),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      invalidate();
    },
  });

  const decide = useMutation({
    mutationFn: (d: ReviewDecision) => api.decide(id, d),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSheet(null);
      setNote("");
      invalidate();
      router.back();
    },
  });

  const busy = accept.isPending || prompts.isPending || decide.isPending;
  /* The minister owns the prompts only while there is a plan whose prompts are
     still waiting. Once the engines are running, editing them is meaningless. */
  const canEditPrompts =
    !!item?.promptOwner &&
    !!item.plan &&
    item.plan.tokens.some((x) => x.status === "DRAFT" || x.status === "READY");

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Approval",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      {q.isPending ? (
        <Loading />
      ) : q.isError || !item ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
          <View style={{ padding: space.lg }}>
            <Text style={t.mono}>{item.ref}</Text>
            <Text style={[t.h2, { marginTop: 6 }]}>{item.question}</Text>
            <Text style={[t.small, { marginTop: space.sm }]}>
              {[item.asker?.fullName, item.asker?.designation, fmtTime(item.askedAt)]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {budget ? (
              <Text style={st.money}>{fmtMoney(budget.amount, budget.currency)}</Text>
            ) : null}
          </View>

          {/* Step 2 — why it is with you. One row per sign-off I am a
              candidate for, with the server's own reason, not a guess. */}
          {item.mine.length ? (
            <Section label="Why it is with you">
              {item.mine.map((m, i) => (
                <View key={i} style={s.block}>
                  <Text style={[t.h3, { color: colors.accent }]}>
                    {m.kind === "BUDGET" ? "Budget" : `Industry · ${m.industry ?? "—"}`}
                  </Text>
                  <Text style={[t.small, { marginTop: 3 }]}>{m.reason}</Text>
                </View>
              ))}
            </Section>
          ) : null}

          {item.classification ? (
            <Section label="What the classifier read">
              <View style={s.block}>
                {item.classification.summary ? (
                  <Text style={[t.body, { marginBottom: space.sm }]}>{item.classification.summary}</Text>
                ) : null}
                {/* Workflow 5's board draws this under a chat message. It
                    cannot go there: GET /conversations/:id/messages returns
                    requests through `requestSummary`, which has no
                    classification field. This endpoint does. */}
                <Reading c={item.classification} />
              </View>
            </Section>
          ) : null}

          {/* Steps 3 and 4 — the plan, and the engines working through it. */}
          {item.plan ? (
            <Section label={canEditPrompts ? "Approve the prompts" : "The plan"}>
              <View style={s.block}>
                {isRunning(item) ? (
                  <Text style={[t.small, { marginBottom: space.md, color: colors.warn }]}>
                    The engines are working and VEGA will combine their parts, then Sheliak checks it.
                    This can take a few minutes; the screen updates itself.
                  </Text>
                ) : null}
                <Plan
                  plan={item.plan}
                  canEditPrompts={canEditPrompts}
                  busy={prompts.isPending}
                  onApprovePrompts={(edits) => prompts.mutate(edits)}
                />
                {prompts.isError ? (
                  <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
                    {errorText(prompts.error)}
                  </Text>
                ) : null}
              </View>
            </Section>
          ) : null}

          {item.result?.body ? (
            /* version > 1 means somebody sent it back. The web says so in the
               heading and prints what they asked for; without it this screen
               showed a second, different answer with no sign that the first
               had been rejected or why. */
            <Section
              label={item.result.version > 1 ? `The result · revision ${item.result.version - 1}` : "The result"}
            >
              <View style={s.block}>
                {item.result.version > 1 && item.result.feedback ? (
                  <Text style={[t.small, { marginBottom: space.sm }]}>
                    Asked to change: {item.result.feedback}
                  </Text>
                ) : null}
                <Text style={st.prose}>{item.result.body}</Text>
                <Text style={[t.mono, { marginTop: space.sm }]}>
                  {[
                    item.result.model,
                    item.result.edited ? "edited" : null,
                    item.result.version > 1 ? `revision ${item.result.version - 1}` : null,
                    item.result.stopReason === "max_tokens" ? "cut off at the length limit" : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
            </Section>
          ) : null}

          {/* Step 5 — the check. */}
          {item.plan?.check ? (
            <View style={{ paddingHorizontal: space.lg }}>
              <Check check={item.plan.check} />
            </View>
          ) : null}

          <Section label="Sign-offs">
            {item.approvers.map((a, i) => (
              <View key={i} style={s.block}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.md }}>
                  <Text style={[t.h3, { flex: 1 }]}>
                    {a.name ??
                      `Offered to ${a.candidates} ${a.candidates === 1 ? "minister" : "ministers"}`}
                  </Text>
                  <Pill
                    label={a.status}
                    tone={a.status === "APPROVED" ? "ok" : a.status === "REJECTED" ? "warn" : "default"}
                  />
                </View>
                <Text style={[t.small, { marginTop: 2 }]}>
                  {[a.kind === "BUDGET" ? "Budget" : a.industry, a.designation, a.me ? "you" : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
                {a.note ? <Text style={[t.small, { marginTop: 4 }]}>“{a.note}”</Text> : null}
              </View>
            ))}
          </Section>

          <View style={{ padding: space.lg, gap: space.sm }}>
            {item.claim === "OPEN" ? (
              <>
                <Button
                  label="Claim this approval"
                  icon="lock"
                  loading={accept.isPending}
                  onPress={() => accept.mutate()}
                />
                <Text style={[t.small, { color: colors.dim }]}>
                  Offered to every minister for this industry. The first to claim it decides it.
                </Text>
              </>
            ) : item.claim === "TAKEN" ? (
              <Text style={[t.small, { color: colors.warn }]}>
                {item.acceptedBy ?? "Another minister"} claimed this one.
              </Text>
            ) : item.myStatus === "PENDING" ? (
              <>
                <Button
                  label="Approve"
                  icon="tick"
                  loading={decide.isPending}
                  disabled={busy}
                  onPress={() => decide.mutate({ decision: "APPROVE" })}
                />
                <Button
                  variant="secondary"
                  label="Send it back to be revised"
                  disabled={busy}
                  onPress={() => setSheet("revise")}
                />
                <Button
                  variant="quiet"
                  label="Reject"
                  disabled={busy}
                  onPress={() => setSheet("reject")}
                />
              </>
            ) : (
              <Text style={t.small}>
                You {item.myStatus.toLowerCase()} this on {fmtTime(item.decidedAt)}.
                {item.myNote ? ` “${item.myNote}”` : ""}
              </Text>
            )}
            {accept.isError ? (
              <Text style={[t.small, { color: colors.accent }]}>{errorText(accept.error)}</Text>
            ) : null}
          </View>
        </ScrollView>
      )}

      {/* Rejecting used to send a hardcoded "Rejected from the phone." The
          server requires a note on REJECT, and that note is the whole of what
          the asker is told — so it is typed, not generated. */}
      <Sheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        locked={decide.isPending}
        title={sheet === "reject" ? "Reject this request?" : "Send it back to be revised?"}
        subtitle={item?.ref}
      >
        <Text style={[t.body, { marginBottom: space.md }]}>
          {sheet === "reject"
            ? "A reason is required, and it is what the person who asked will read."
            : "Say what should change. Revising reruns the plan and keeps the spend already made."}
        </Text>
        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder={sheet === "reject" ? "Why not?" : "What should change?"}
          placeholderTextColor={colors.dim}
          multiline
          editable={!decide.isPending}
          style={st.note}
        />
        {decide.isError ? (
          <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
            {errorText(decide.error)}
          </Text>
        ) : null}
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button
            label={sheet === "reject" ? "Reject" : "Send it back"}
            /* REJECT needs a note server-side; REVISE does not, but one with
               nothing in it tells the engines nothing. */
            disabled={note.trim().length < 2}
            loading={decide.isPending}
            onPress={() =>
              decide.mutate(
                sheet === "reject"
                  ? { decision: "REJECT", note: note.trim() }
                  : { decision: "REVISE", note: note.trim() },
              )
            }
          />
          <Button variant="quiet" label="Cancel" onPress={() => setSheet(null)} />
        </View>
      </Sheet>
    </Screen>
  );
}

/** Something is still moving, so the screen should keep asking. */
function isRunning(item?: { plan: { tokens: { status: string }[] } | null; result: { status: string } | null }) {
  if (!item) return false;
  if (item.plan?.tokens.some((x) => x.status === "ACTIVE" || x.status === "IN_REVIEW")) return true;
  return item.result?.status === "PLANNING" || item.result?.status === "GENERATING";
}

const st = {
  money: { fontFamily: fonts.display, fontSize: 28, color: colors.ink, marginTop: space.lg },
  prose: { fontFamily: fonts.displayMedium, fontSize: 15, lineHeight: 24, color: colors.ink },
  note: {
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.bg,
    padding: space.md,
    minHeight: 90,
    fontFamily: fonts.displayMedium,
    fontSize: 15,
    lineHeight: 22,
    color: colors.ink,
    textAlignVertical: "top" as const,
  },
};

const s = {
  block: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
} as const;
