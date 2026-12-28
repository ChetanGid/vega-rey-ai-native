import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { Button, Pill } from "./ui";
import { Chip, chipRow } from "./Sheet";
import { api, errorText, fmtDay, type ChatCard, type Task } from "../lib/api";
import { useTrackerStatus } from "../lib/notifications";
import { keys } from "../lib/query";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Confirm cards.
 *
 * Vega Rey never changes anything on its own. When the model wants to act it
 * pushes a card into the message stream with status "pending", and the person
 * decides. Confirming is one call:
 *
 *   POST /conversations/{cid}/messages/{mid}/cards/{index}  { decision }
 *
 * Probed live, with the server's exact answers:
 *   confirm            -> 200, card state "done", and for update_task the
 *                         updated task comes back in the same response
 *   cancel             -> 200, state "cancelled", no entity
 *   either, twice      -> 400 "This card was already used."
 *   index > 20         -> 400 (the server caps the index at 20)
 *   decision: anything -> 400 "expected one of \"confirm\"|\"cancel\""
 *   add_person, no pw  -> 400 "Password must be at least 6 characters."
 *
 * The card lives in the stream rather than in a modal, which is why it is
 * still there after a reload and why its outcome is part of the history. */

type Decision = "confirm" | "cancel";

export function CardList({
  conversationId,
  messageId,
  cards,
}: {
  conversationId: string;
  messageId: string;
  cards: ChatCard[];
}) {
  return (
    <View style={{ gap: space.md, marginTop: space.sm }}>
      {cards.map((card, index) => (
        <CardView
          key={`${messageId}-${index}`}
          conversationId={conversationId}
          messageId={messageId}
          index={index}
          card={card}
        />
      ))}
    </View>
  );
}

/** The tracker card that creates a task — the only one with a field to fill.
 *  Matched on the request it would make, exactly as the website matches it. */
const isTrackerTaskCreate = (c: ChatCard) =>
  c.type === "tracker" && c.request.method === "POST" && c.request.path === "/admin/tasks";

function CardView({
  conversationId,
  messageId,
  index,
  card,
}: {
  conversationId: string;
  messageId: string;
  index: number;
  card: ChatCard;
}) {
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  /* add_person and add_company create an account or a company record. The
     server asks for the password of the person confirming — this card is the
     one place in the app where a decision is re-authenticated, so it is not
     enough to be signed in on an unlocked phone. */
  const needsPassword = card.type === "add_person" || card.type === "add_company";
  const status = statusOf(card);

  /* A tracker card that creates a task is the one card whose body this app
     edits before confirming. Everything else is confirmed exactly as it was
     drafted; this one needs a department, the model has no way to know
     which, and a tracker task filed under nothing is a task nobody sees.
     The list comes from the tracker itself, so it is only asked for when
     the tracker is connected — the endpoint 404s otherwise. */
  const taskCreate = isTrackerTaskCreate(card);
  const [dept, setDept] = useState<string | null>(null);
  const trackerOn = useTrackerStatus();
  const departments = useQuery({
    queryKey: keys.trackerDepartments,
    queryFn: () => api.trackerDepartments(),
    enabled: taskCreate && status === "pending" && !!trackerOn.data?.allowed,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const decide = useMutation({
    mutationFn: (decision: Decision) =>
      api.decideCard(conversationId, messageId, index, {
        decision,
        ...(decision === "confirm" && needsPassword ? { password } : {}),
        // Only when something was actually chosen: sending the body back
        // unchanged would overwrite whatever the draft already had.
        ...(decision === "confirm" && taskCreate && dept
          ? { body: { ...(card.type === "tracker" ? card.body : {}), departmentIds: [dept] } }
          : {}),
      }),
    onSuccess: (res) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPassword("");
      setError(null);
      /* The thread holds the card's new state; a task that came back with it
         changes two other screens. Invalidate rather than patch: the server
         has just rewritten rows this client does not model. */
      void qc.invalidateQueries({ queryKey: keys.messages(conversationId) });
      if ((res as { task?: Task }).task) {
        void qc.invalidateQueries({ queryKey: keys.tasks });
        void qc.invalidateQueries({ queryKey: keys.projects });
      }
    },
    onError: (e) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorText(e, "That could not be done."));
    },
  });

  const open = status === "pending";

  return (
    <View style={[st.card, open ? st.cardOpen : null]}>
      <View style={st.head}>
        <Text style={t.label}>{titleOf(card)}</Text>
        {status === "done" ? (
          <Pill label="Done" tone="ok" />
        ) : status === "cancelled" ? (
          <Pill label="Cancelled" />
        ) : null}
      </View>

      <Body card={card} />

      {open ? (
        <>
          {needsPassword ? (
            <View style={{ marginTop: space.md }}>
              <Text style={[t.label, { marginBottom: 6 }]}>Your password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoCapitalize="none"
                textContentType="password"
                placeholder="Required to confirm"
                placeholderTextColor={colors.dim}
                editable={!decide.isPending}
                style={st.input}
              />
              <Text style={[t.small, { marginTop: 4 }]}>
                Creating an account asks for your password again, even on an unlocked phone.
              </Text>
            </View>
          ) : null}

          {taskCreate ? (
            <View style={{ marginTop: space.md }}>
              <Text style={[t.label, { marginBottom: 6 }]}>Department</Text>
              {!trackerOn.data?.allowed ? (
                <Text style={t.small}>
                  The Tracker is not connected, so there are no departments to choose from. Confirming files
                  the task without one.
                </Text>
              ) : departments.isPending ? (
                <Text style={t.small}>Loading the Tracker&rsquo;s departments…</Text>
              ) : departments.isError || departments.data?.departments.length === 0 ? (
                <Text style={t.small}>
                  The Tracker&rsquo;s departments could not be loaded. Confirming files the task without one.
                </Text>
              ) : (
                <>
                  <View style={chipRow}>
                    {departments.data?.departments.map((d) => (
                      <Chip
                        key={d.id}
                        small
                        label={d.companyName ? `${d.name} · ${d.companyName}` : d.name}
                        on={dept === d.id}
                        onPress={() => setDept(dept === d.id ? null : d.id)}
                      />
                    ))}
                  </View>
                  <Text style={[t.small, { marginTop: 6 }]}>
                    {dept ? "The task is filed here." : "Optional — without one it goes in unfiled."}
                  </Text>
                </>
              )}
            </View>
          ) : null}

          {error ? (
            <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
          ) : null}

          <View style={st.actions}>
            <View style={{ flex: 1 }}>
              <Button
                label={confirmLabel(card)}
                icon="tick"
                loading={decide.isPending && decide.variables === "confirm"}
                disabled={decide.isPending || (needsPassword && password.length < 6)}
                onPress={() => decide.mutate("confirm")}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                variant="secondary"
                label="Cancel"
                loading={decide.isPending && decide.variables === "cancel"}
                disabled={decide.isPending}
                onPress={() => decide.mutate("cancel")}
              />
            </View>
          </View>

          <Text style={[t.small, { marginTop: space.sm, color: colors.dim }]}>
            Nothing happens until you confirm.
          </Text>
        </>
      ) : null}
    </View>
  );
}

/** `update_task` calls it `state`; every other card calls it `status`. */
function statusOf(card: ChatCard) {
  return card.type === "update_task" ? card.state : card.status;
}

function titleOf(card: ChatCard): string {
  switch (card.type) {
    case "assign_task":
      return "New task for";
    case "update_task":
      return "Change a task";
    case "route_request":
      return "Send to a colleague";
    case "add_person":
      return "Add a person";
    case "add_owner":
      return "Add an owner";
    case "add_company":
      return "Add a company";
    case "tracker":
      return card.label;
  }
}

function confirmLabel(card: ChatCard): string {
  switch (card.type) {
    case "assign_task":
      return "Create the task";
    case "update_task":
      return "Change it";
    case "route_request":
      return "Send it";
    case "tracker":
      return "Do it";
    default:
      return "Add";
  }
}

const PRIORITY = { 1: "High", 2: "Normal", 3: "Low" } as const;

function Body({ card }: { card: ChatCard }) {
  switch (card.type) {
    /* The board's step 3: title, steps, due date, project and priority, all of
       it visible before anything exists. */
    case "assign_task":
      return (
        <View>
          <Text style={[t.h3, { marginTop: 2 }]}>{card.assigneeName}</Text>
          <Text style={st.headline}>{card.title}</Text>
          {card.description ? (
            <Text style={[t.small, { marginTop: space.xs }]}>{card.description}</Text>
          ) : null}
          {card.steps.length ? (
            <View style={{ marginTop: space.md }}>
              <Text style={t.label}>Steps</Text>
              {card.steps.map((step, i) => (
                <View key={i} style={st.step}>
                  <Text style={[t.mono, { width: 16 }]}>{i + 1}</Text>
                  <Text style={[t.small, { flex: 1, color: colors.ink }]}>{step}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {card.acceptanceCriteria.length ? (
            <View style={{ marginTop: space.md }}>
              <Text style={t.label}>Done when</Text>
              {card.acceptanceCriteria.map((line, i) => (
                <Text key={i} style={[t.small, { color: colors.ink, marginTop: 2 }]}>
                  {line}
                </Text>
              ))}
            </View>
          ) : null}
          <View style={st.pills}>
            {card.dueAt ? <Pill label={`Due ${fmtDay(card.dueAt)}`} tone="warn" /> : null}
            {card.projectName ? <Pill label={card.projectName} tone="accent" /> : null}
            <Pill label={PRIORITY[card.priority]} tone="accent" />
          </View>
        </View>
      );

    case "update_task":
      return (
        <View>
          <Text style={st.headline}>{card.title}</Text>
          <View style={st.pills}>
            <Pill label={card.status.replace("_", " ")} tone="accent" />
          </View>
          {card.note ? (
            <Text style={[t.small, { marginTop: space.sm }]}>“{card.note}”</Text>
          ) : null}
        </View>
      );

    case "route_request":
      return (
        <View>
          <Text style={[t.h3, { marginTop: 2 }]}>{card.employeName}</Text>
          <Text style={[t.small, { marginTop: 2 }]}>{card.department}</Text>
          <Text style={[st.headline, { fontSize: 16, lineHeight: 22 }]}>{card.summary}</Text>
        </View>
      );

    case "add_person":
      return (
        <View>
          <Text style={st.headline}>{card.fullName}</Text>
          <Kv label="Login" value={card.loginId} />
          <Kv label="Department" value={card.department} />
          <Kv label="Designation" value={card.designation} />
        </View>
      );

    case "add_owner":
      return (
        <View>
          <Text style={st.headline}>{card.name}</Text>
          <Kv label="Kind" value={card.ownerType === "business" ? "Business" : "Individual"} />
          <Kv label="Industry" value={card.industryName} />
          {card.email ? <Kv label="Email" value={card.email} /> : null}
          {card.country ? <Kv label="Country" value={card.country} /> : null}
        </View>
      );

    case "add_company":
      return (
        <View>
          <Text style={st.headline}>{card.name}</Text>
          <Kv label="Industry" value={card.industryName} />
          {card.ownerName ? <Kv label="Owner" value={card.ownerName} /> : null}
          {card.plan ? <Kv label="Plan" value={card.plan} /> : null}
        </View>
      );

    /* A tracker card is a request to another system. The method and path are
       shown because confirming one is, literally, making that call. */
    case "tracker":
      return (
        <View>
          <Text style={st.headline}>{card.title}</Text>
          {card.summary.map((row, i) => (
            <Kv key={i} label={row.label} value={row.value} />
          ))}
          <Text style={[t.mono, { marginTop: space.sm }]}>
            {card.request.method} {card.request.path}
          </Text>
        </View>
      );
  }
}

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <View style={st.kv}>
      <Text style={[t.small, { width: 104 }]}>{label}</Text>
      <Text style={[t.small, { flex: 1, color: colors.ink, textAlign: "right" }]}>{value}</Text>
    </View>
  );
}

const st = {
  card: {
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    padding: space.md,
  },
  /* An open card is the only thing on the screen waiting on you, so it gets
     the one oxblood border in the thread. */
  cardOpen: { borderWidth: 1.5, borderColor: colors.accent },
  head: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    marginBottom: space.sm,
  },
  headline: {
    fontFamily: fonts.display,
    fontSize: 18,
    lineHeight: 24,
    color: colors.ink,
    marginTop: space.xs,
  },
  step: { flexDirection: "row" as const, gap: space.sm, paddingVertical: 3 },
  pills: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: space.sm,
    marginTop: space.md,
  },
  kv: {
    flexDirection: "row" as const,
    alignItems: "baseline" as const,
    paddingVertical: 6,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  actions: { flexDirection: "row" as const, gap: space.sm, marginTop: space.md },
  input: {
    borderWidth: hairline,
    borderColor: colors.ink,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
};
