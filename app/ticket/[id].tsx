import { Children, type ReactNode, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  Field,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Skeleton,
} from "../../src/components/ui";
import { Chip, chipRow, Sheet } from "../../src/components/Sheet";
import { fileSize } from "../../src/lib/attach";
import { useFlash } from "../../src/lib/flash";
import { api, errorText, fmtDay, fmtMoney, type Bid, type TicketView } from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { budgetText } from "../tickets";
import { colors, hairline, radius, space, type as t } from "../../src/theme";

/* One ticket, and who bid on it.
 *
 * The board draws the bids as a bordered card with the shortlisted ones
 * washed, and an action bar under it for whichever bid is selected. On a
 * phone the bar cannot also hold the bid's plan — which is the thing worth
 * reading before picking — so selecting a bid opens it, and the bar is
 * inside. Everything else is as drawn. */

export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const online = useOnline();
  const [openBid, setOpenBid] = useState<string | null>(null);
  const [answering, setAnswering] = useState<string | null>(null);
  /* One sheet at a time, named by what it is for. Four booleans would let
     two of them open at once, which on a phone means one invisible. */
  const [doing, setDoing] = useState<"none" | "cancel" | "hand-on" | "review">("none");
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const qc = useQueryClient();
  const say = useFlash();

  const view = useQuery({
    queryKey: keys.ticket(id),
    queryFn: () => api.ticket(id),
    enabled: !!id,
  });

  /* Every one of these answers with the ticket, so the screen is refreshed
     from the response rather than guessed at. */
  function after(message: string) {
    return () => {
      say(message);
      setDoing("none");
      setReason("");
      setNote("");
      setReviewing(null);
      void qc.invalidateQueries({ queryKey: keys.ticket(id) });
      void qc.invalidateQueries({ queryKey: ["tickets"] });
    };
  }
  const oops = (fallback: string) => (e: unknown) => say(errorText(e, fallback));

  const open = useMutation({ mutationFn: () => api.openTicket(id), onSuccess: after("Open to freelancers"), onError: oops("That could not be opened.") });
  const unpublish = useMutation({ mutationFn: () => api.unpublishTicket(id), onSuccess: after("Back to a draft"), onError: oops("That could not be pulled back.") });
  const cancel = useMutation({ mutationFn: () => api.cancelTicket(id, reason.trim()), onSuccess: after("Cancelled"), onError: oops("That could not be cancelled.") });
  const handOn = useMutation({ mutationFn: (to: string) => api.setTicketOwner(id, to), onSuccess: after("Handed on"), onError: oops("That could not be handed on.") });
  const share = useMutation({
    mutationFn: (f: { fileId: string; on: boolean }) => api.shareTicketFile(id, f.fileId, f.on),
    onSuccess: after("Changed"),
    onError: oops("That file could not be changed."),
  });
  const review = useMutation({
    mutationFn: (accept: boolean) => api.reviewDelivery(id, reviewing as string, { accept, ...(note.trim() ? { note: note.trim() } : {}) }),
    onSuccess: after("Sent"),
    onError: oops("That could not be sent."),
  });
  /* Only fetched while the sheet is up: it is a list of colleagues, and
     nothing else on this screen needs it. */
  const candidates = useQuery({
    queryKey: keys.ticketOwners(id),
    queryFn: () => api.ticketOwnerCandidates(id),
    enabled: doing === "hand-on",
  });

  const d: TicketView | undefined = view.data;
  const bid = d?.bids.find((b) => b.id === openBid) ?? null;
  const question = d?.ticket.questions.find((q) => q.id === answering) ?? null;
  /* Bids that are still ours to decide. A withdrawn one never comes back in
     the response; a rejected one does, and is listed below the live ones. */
  const live = (d?.bids ?? []).filter((b) => ["SUBMITTED", "SHORTLISTED"].includes(b.status));
  const settled = (d?.bids ?? []).filter((b) => !["SUBMITTED", "SHORTLISTED"].includes(b.status));

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}

      {view.isPending ? (
        <Skeleton rows={6} />
      ) : view.isError || !d ? (
        <ErrorState message={errorText(view.error)} {...errorParts(view.error)} onRetry={() => void view.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl
              refreshing={view.isRefetching}
              onRefresh={() => void view.refetch()}
              tintColor={colors.accent}
            />
          }
        >
          <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
            <View style={{ flexDirection: "row" }}>
              <Pill
                label={`${d.ticket.status.replace(/_/g, " ")}${live.length ? ` · ${live.length} ${live.length === 1 ? "BID" : "BIDS"}` : ""}`}
                tone="accent"
              />
            </View>
            <Text style={[t.h1, { marginTop: space.sm }]}>{d.ticket.title}</Text>
            <Text style={[t.small, { marginTop: 6 }]}>
              {[
                `Budget ${budgetText(d.ticket.budget)}`,
                d.ticket.parentTask?.title ? `from the task ${d.ticket.parentTask.title}` : null,
                d.ticket.application?.name,
                d.ticket.dueAt ? `due ${fmtDay(d.ticket.dueAt)}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
            {d.ticket.owner ? (
              <Text style={[t.small, { marginTop: 2 }]}>
                {d.ticket.ownerLeft ? `${d.ticket.owner} has left — hand this on` : `Owned by ${d.ticket.owner}`}
              </Text>
            ) : null}
          </View>

          {/* What can be done with the ticket itself, as against with a bid.
              Which of these is offered is the ticket's own state: a draft is
              edited and opened, an open one can be pulled back only while
              nobody has bid, and anything not yet paid can be cancelled.
              canManage is the server's answer to whether this person may do
              any of it, so nothing is offered that would come back 403. */}
          {d.ticket.canManage ? (
            <View style={s.doing}>
              {d.ticket.status === "DRAFT" ? (
                <>
                  <Button label="Open it to freelancers" loading={open.isPending} onPress={() => open.mutate()} />
                  <Button variant="secondary" label="Edit it" onPress={() => router.push({ pathname: "/ticket/new", params: { id } })} />
                </>
              ) : null}
              {d.ticket.status === "OPEN" ? (
                <>
                  <Button variant="secondary" label="Edit it" onPress={() => router.push({ pathname: "/ticket/new", params: { id } })} />
                  {/* Pulling it back once people have bid would throw their
                      work away, so it stops being offered the moment one lands. */}
                  {live.length === 0 ? (
                    <Button variant="secondary" label="Pull it back to a draft" loading={unpublish.isPending} onPress={() => unpublish.mutate()} />
                  ) : null}
                </>
              ) : null}
              {d.ticket.ownerLeft || d.ticket.status === "OPEN" || d.ticket.status === "DRAFT" ? (
                <Button variant="quiet" label="Hand it on to someone" onPress={() => setDoing("hand-on")} />
              ) : null}
              {!["PAID", "CANCELLED"].includes(d.ticket.status) ? (
                <Button variant="quiet" label="Cancel this ticket" onPress={() => setDoing("cancel")} />
              ) : null}
            </View>
          ) : null}

          {d.ticket.cancelReason ? (
            <View style={s.wash}>
              <Text style={[t.small, { color: colors.warn }]}>Cancelled — {d.ticket.cancelReason}</Text>
            </View>
          ) : null}

          <Section label="THE BRIEF" />
          <Text style={[t.body, { paddingHorizontal: space.lg }]}>{d.ticket.brief}</Text>

          {/* Questions first when any are unanswered: no freelancer bids past
              one, so answering is the thing holding the ticket up. */}
          {d.ticket.questions.length ? (
            <>
              <Section label="QUESTIONS" />
              {d.ticket.questions.map((q) => (
                <Pressable
                  key={q.id}
                  onPress={q.answeredAt ? undefined : () => setAnswering(q.id)}
                  style={({ pressed }) => [s.card, pressed && !q.answeredAt ? { opacity: 0.7 } : null]}
                >
                  <Text style={t.body}>{q.question}</Text>
                  <Text style={[t.small, { marginTop: 4 }]}>
                    {q.freelancer ?? "A freelancer"} · {fmtDay(q.createdAt)}
                  </Text>
                  {q.answer ? (
                    <Text style={[t.body, { marginTop: space.sm, color: colors.muted }]}>{q.answer}</Text>
                  ) : (
                    <Text style={[t.label, { marginTop: space.sm, color: colors.warn }]}>TAP TO ANSWER</Text>
                  )}
                </Pressable>
              ))}
            </>
          ) : null}

          <Section label="WHO BID" />
          {d.bids.length === 0 ? (
            <Empty
              title="No bids yet"
              body={
                d.ticket.status === "OPEN"
                  ? "Freelancers in its categories can see it now."
                  : "The ticket is not open to the board."
              }
            />
          ) : (
            <View style={s.bidBox}>
              {[...live, ...settled].map((b, i) => (
                <Pressable
                  key={b.id}
                  onPress={() => setOpenBid(b.id)}
                  style={({ pressed }) => [
                    s.bid,
                    i === 0 ? null : s.bidRule,
                    b.status === "SHORTLISTED" ? { backgroundColor: colors.wash } : null,
                    pressed ? { opacity: 0.7 } : null,
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.md }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={t.h3} numberOfLines={1}>
                        {b.freelancer.fullName ?? "A freelancer"}
                      </Text>
                      <Text style={[t.small, { marginTop: 3 }]} numberOfLines={1}>
                        {record(b)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end" }}>
                      <Text style={t.h3}>{fmtMoney(b.amount ?? 0, b.currency)}</Text>
                      <Text style={[t.small, { marginTop: 2, color: colors.dim }]}>
                        {b.timelineDays} {b.timelineDays === 1 ? "day" : "days"}
                      </Text>
                    </View>
                  </View>
                  {b.status !== "SUBMITTED" ? (
                    <View style={{ flexDirection: "row", marginTop: space.sm }}>
                      <Pill label={b.status} tone={b.status === "REJECTED" || b.status === "DECLINED" ? "default" : "accent"} />
                    </View>
                  ) : null}
                </Pressable>
              ))}
            </View>
          )}

          {/* Our files. Each one is ours by default and has to be let out on
              purpose: the brief is public to bidders, the attachments are not,
              and a contract or a customer list in here would otherwise go to
              everyone who bids. */}
          {d.ticket.files.length ? (
            <>
              <Section label="OUR FILES" />
              {d.ticket.files.map((f, i) => (
                <Row
                  key={f.id}
                  first={i === 0}
                  title={f.name}
                  meta={`${fileSize(f.size)} · ${f.shareable ? "freelancers can download it" : "only our team"}`}
                  right={
                    d.ticket.canManage ? (
                      <Chip
                        small
                        label={f.shareable ? "Shared" : "Share it"}
                        on={f.shareable}
                        onPress={() => share.mutate({ fileId: f.id, on: !f.shareable })}
                      />
                    ) : undefined
                  }
                />
              ))}
            </>
          ) : null}

          {/* What has been handed in, and what the owner said about it. */}
          {d.deliveries.length ? (
            <>
              <Section label="HANDED IN" />
              {d.deliveries.map((x) => (
                <View key={x.id} style={s.card}>
                  <Text style={t.h3}>
                    Version {x.version} · {x.status.replace(/_/g, " ").toLowerCase()}
                  </Text>
                  <Text style={[t.body, { marginTop: 4 }]}>{x.note}</Text>
                  {x.files.length ? (
                    <Text style={[t.small, { marginTop: 4 }]}>
                      {x.files.length} {x.files.length === 1 ? "file" : "files"}
                    </Text>
                  ) : null}
                  {x.reviewNote ? (
                    <Text style={[t.small, { marginTop: space.sm, color: colors.muted }]}>
                      {x.reviewedBy ? `${x.reviewedBy}: ` : ""}
                      {x.reviewNote}
                    </Text>
                  ) : null}
                  {/* Only the version still waiting on us gets buttons. An
                      accepted one is paid and done; a returned one is the
                      freelancer's move, not ours. */}
                  {d.ticket.canManage && x.status === "SUBMITTED" ? (
                    <View style={{ flexDirection: "row", gap: space.sm, marginTop: space.md }}>
                      <View style={{ flex: 1 }}>
                        <Button
                          label="Accept it"
                          onPress={() => {
                            setReviewing(x.id);
                            setNote("");
                            setDoing("review");
                          }}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Button
                          variant="secondary"
                          label="Send it back"
                          disabled={d.revisionsLeft <= 0}
                          onPress={() => {
                            setReviewing(x.id);
                            setNote("");
                            setDoing("review");
                          }}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
              <Text style={[t.small, { paddingHorizontal: space.lg, marginTop: space.sm }]}>
                {d.revisionsLeft} {d.revisionsLeft === 1 ? "round" : "rounds"} of changes left on this award. Accepting
                pays the freelancer at once.
              </Text>
            </>
          ) : null}

          {d.ticket.declines.length ? (
            <>
              <Section label="TURNED IT DOWN" />
              {d.ticket.declines.map((x, i) => (
                <Text key={i} style={[t.small, { paddingHorizontal: space.lg, marginTop: 4 }]}>
                  {[x.freelancer, x.reason].filter(Boolean).join(" — ")}
                </Text>
              ))}
            </>
          ) : null}
        </ScrollView>
      )}

      {bid && d ? (
        <BidSheet key={bid.id} ticketId={id} bid={bid} canPick={d.canPick} onClose={() => setOpenBid(null)} />
      ) : null}
      {question ? (
        <Answer key={question.id} ticketId={id} question={question} onClose={() => setAnswering(null)} />
      ) : null}

      {/* Cancelling wants a reason because it is the one action here that
          ends the ticket for everyone who bid, and they are told. */}
      <Sheet
        visible={doing === "cancel"}
        onClose={() => setDoing("none")}
        locked={cancel.isPending}
        title="Cancel this ticket"
        subtitle="Everyone who bid is told, and told why."
      >
        <Field
          label="WHY"
          value={reason}
          onChangeText={setReason}
          placeholder="The work is no longer needed"
          multiline
          style={{ minHeight: 90, textAlignVertical: "top" }}
        />
        <Button
          label="Cancel the ticket"
          loading={cancel.isPending}
          disabled={reason.trim().length < 3}
          onPress={() => cancel.mutate()}
        />
        <View style={{ height: space.sm }} />
        <Button variant="secondary" label="Keep it" onPress={() => setDoing("none")} />
      </Sheet>

      <Sheet
        visible={doing === "hand-on"}
        onClose={() => setDoing("none")}
        locked={handOn.isPending}
        title="Hand it on"
        subtitle="They become the owner, and decide the bids."
      >
        {candidates.isPending ? (
          <Skeleton rows={3} right={false} />
        ) : candidates.data?.people.length ? (
          <View style={[chipRow, { marginBottom: space.md }]}>
            {candidates.data.people.map((p) => (
              <Chip key={p.id} small label={`${p.fullName} · ${p.designation}`} on={false} onPress={() => handOn.mutate(p.id)} />
            ))}
          </View>
        ) : (
          <Text style={[t.small, { marginBottom: space.md }]}>Nobody here can take it on.</Text>
        )}
        <Button variant="secondary" label="Close" onPress={() => setDoing("none")} />
      </Sheet>

      {/* One sheet for both answers. Accepting pays at once and sending it
          back spends a round of changes, so neither should be a stray tap on
          a card — and the note belongs with whichever is chosen. */}
      <Sheet
        visible={doing === "review"}
        onClose={() => setDoing("none")}
        locked={review.isPending}
        title="What they handed in"
        subtitle={
          d && d.revisionsLeft > 0
            ? `${d.revisionsLeft} ${d.revisionsLeft === 1 ? "round" : "rounds"} of changes left.`
            : "No rounds of changes left."
        }
      >
        <Field
          label="A NOTE, IF ANYTHING"
          value={note}
          onChangeText={setNote}
          placeholder="What is right, or what needs changing"
          multiline
          style={{ minHeight: 90, textAlignVertical: "top" }}
        />
        <Button label="Accept it and pay" loading={review.isPending} onPress={() => review.mutate(true)} />
        <View style={{ height: space.sm }} />
        <Button
          variant="secondary"
          label="Send it back for changes"
          disabled={!d || d.revisionsLeft <= 0 || note.trim().length < 3}
          onPress={() => review.mutate(false)}
        />
        <View style={{ height: space.sm }} />
        <Button variant="quiet" label="Not now" onPress={() => setDoing("none")} />
      </Sheet>
    </Screen>
  );
}

/** "Brand design · 7 years · 4 jobs · 4.6★", from whatever the bid carries. */
const record = (b: Bid) => {
  const f = b.freelancer;
  return (
    [
      f.headline,
      f.location,
      // No record at all is not the same as a record of nothing: a bid write
      // answers without one, and "new here" would be a lie about somebody with
      // ten jobs behind them. Say nothing until the refetch brings it back.
      f.record ? (f.record.completed ? `${f.record.completed} ${f.record.completed === 1 ? "job" : "jobs"} here` : "new here") : null,
      f.record && f.record.rating !== null ? `${f.record.rating}★` : null,
    ]
      .filter(Boolean)
      .join(" · ") || "No profile yet"
  );
};

/** A heading between blocks. Section from ui.tsx draws rows; this draws text. */
function Section({ label }: { label: string }) {
  return (
    <View style={{ paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm }}>
      <Text style={t.label}>{label}</Text>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * Deciding one bid
 * ------------------------------------------------------------------ */
function BidSheet({
  ticketId,
  bid,
  canPick,
  onClose,
}: {
  ticketId: string;
  bid: Bid;
  canPick: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"none" | "counter" | "reject">("none");
  const [amount, setAmount] = useState(String(bid.amount ?? ""));
  const [days, setDays] = useState(String(bid.timelineDays));
  const [message, setMessage] = useState("");
  const [note, setNote] = useState<string | null>(null);

  /* Every bid write answers with the whole bid list, so the screen behind the
     sheet is right before the refetch lands.
     Its freelancers are leaner than the ticket's, though — no record on them —
     so the new list is laid over the old one bid by bid rather than swapped
     in. Otherwise picking a bid would blank every freelancer's history on the
     screen for the second it takes the refetch to arrive. */
  const merge = (old: TicketView, d: { canPick: boolean; bids: Bid[] }): TicketView => ({
    ...old,
    ...d,
    bids: d.bids.map((b) => {
      const had = old.bids.find((x) => x.id === b.id);
      return had ? { ...b, freelancer: { ...had.freelancer, ...b.freelancer } } : b;
    }),
  });

  const settle = (d: { canPick: boolean; bids: Bid[] }) => {
    qc.setQueryData<TicketView>(keys.ticket(ticketId), (old) => (old ? merge(old, d) : old));
    void qc.invalidateQueries({ queryKey: keys.ticket(ticketId) });
    void qc.invalidateQueries({ queryKey: keys.tickets("all") });
    onClose();
  };
  const failed = (e: unknown) => setNote(errorText(e));

  const shortlist = useMutation({
    mutationFn: () => api.shortlistBid(bid.id, bid.status !== "SHORTLISTED"),
    onSuccess: (d) => {
      qc.setQueryData<TicketView>(keys.ticket(ticketId), (old) => (old ? merge(old, d) : old));
      void qc.invalidateQueries({ queryKey: keys.ticket(ticketId) });
    },
    onError: failed,
  });
  const pick = useMutation({ mutationFn: () => api.pickBid(bid.id), onSuccess: settle, onError: failed });
  const counter = useMutation({
    mutationFn: () =>
      api.counterBid(bid.id, {
        amount: Number(amount),
        timelineDays: Number(days),
        ...(message.trim() ? { message: message.trim() } : {}),
      }),
    onSuccess: settle,
    onError: failed,
  });
  const reject = useMutation({
    mutationFn: () => api.rejectBid(bid.id, message),
    onSuccess: settle,
    onError: failed,
  });

  const busy = shortlist.isPending || pick.isPending || counter.isPending || reject.isPending;
  const numbersOk = Number(amount) > 0 && Number.isInteger(Number(days)) && Number(days) > 0;
  const f = bid.freelancer;

  return (
    <Sheet
      visible
      onClose={busy ? () => undefined : onClose}
      locked={busy}
      title={`${f.fullName ?? "A freelancer"} · ${fmtMoney(bid.amount ?? 0, bid.currency)}`}
      subtitle={`${bid.timelineDays} ${bid.timelineDays === 1 ? "day" : "days"} · bid ${fmtDay(bid.createdAt)}`}
    >
      <Text style={t.small}>{record(bid)}</Text>
      {f.hourlyRate !== null ? (
        <Text style={[t.small, { marginTop: 2 }]}>
          Usually {fmtMoney(f.hourlyRate, f.rateCurrency ?? bid.currency)} an hour
        </Text>
      ) : null}
      {/* Guarded, like the record above: a bid write answers with a leaner
          freelancer, and a missing list would take the sheet down with it. */}
      {f.skills?.length ? <Text style={[t.small, { marginTop: 2 }]}>{f.skills.join(", ")}</Text> : null}

      <Text style={[t.label, { marginTop: space.lg }]}>HOW THEY WOULD DO IT</Text>
      <Text style={[t.body, { marginTop: 4 }]}>{bid.plan}</Text>

      {/* The negotiation so far, oldest first: what we offered and what they
          came back with. */}
      {bid.offers.length > 1 ? (
        <>
          <Text style={[t.label, { marginTop: space.lg }]}>THE BACK AND FORTH</Text>
          {bid.offers.map((o) => (
            <Text key={o.id} style={[t.small, { marginTop: 4 }]}>
              {[
                o.side === "OURS" ? (o.by ?? "Us") : (f.fullName ?? "Them"),
                fmtMoney(o.amount, bid.currency),
                `${o.timelineDays} days`,
                o.message,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          ))}
        </>
      ) : null}

      {bid.approval ? (
        <Text style={[t.small, { marginTop: space.lg, color: colors.warn }]}>
          Budget {bid.approval.status.toLowerCase()}
          {bid.approval.approver ? ` by ${bid.approval.approver}` : ""}
          {bid.approval.note ? `: ${bid.approval.note}` : "."}
        </Text>
      ) : null}

      {note ? <Text style={[t.small, { marginTop: space.lg, color: colors.accent }]}>{note}</Text> : null}

      {mode === "counter" ? (
        <View style={{ marginTop: space.lg }}>
          <Field
            label="OUR OFFER"
            value={amount}
            onChangeText={setAmount}
            keyboardType="number-pad"
            placeholder="Amount"
            autoFocus
          />
          <Field label="DAYS" value={days} onChangeText={setDays} keyboardType="number-pad" placeholder="Working days" />
          <Field label="WHY, IF ANYTHING" value={message} onChangeText={setMessage} placeholder="Optional" multiline />
          <Bar>
            <Button
              label="Send the counter"
              onPress={() => counter.mutate()}
              loading={counter.isPending}
              disabled={!numbersOk}
            />
            <Button label="Back" variant="secondary" onPress={() => setMode("none")} />
          </Bar>
          <Text style={[t.small, { marginTop: space.sm }]}>
            They accept it or bid again. Their bid stays live either way.
          </Text>
        </View>
      ) : mode === "reject" ? (
        <View style={{ marginTop: space.lg }}>
          <Field
            label="WHY, IF ANYTHING"
            value={message}
            onChangeText={setMessage}
            placeholder="They are told, so it is worth a line"
            multiline
            autoFocus
          />
          <Bar>
            <Button label="Reject" onPress={() => reject.mutate()} loading={reject.isPending} />
            <Button label="Back" variant="secondary" onPress={() => setMode("none")} />
          </Bar>
        </View>
      ) : (
        <View style={{ marginTop: space.lg }}>
          <Bar>
            <Button
              label="Pick"
              onPress={() => pick.mutate()}
              loading={pick.isPending}
              disabled={!canPick || !["SUBMITTED", "SHORTLISTED"].includes(bid.status)}
            />
            <Button label="Counter" variant="secondary" onPress={() => setMode("counter")} />
            <Button label="Reject" variant="secondary" onPress={() => setMode("reject")} />
          </Bar>
          <View style={{ marginTop: space.sm }}>
            <Button
              label={bid.status === "SHORTLISTED" ? "Off the short list" : "Short-list"}
              variant="quiet"
              onPress={() => shortlist.mutate()}
              loading={shortlist.isPending}
              disabled={!["SUBMITTED", "SHORTLISTED"].includes(bid.status)}
            />
          </View>
          <Text style={[t.small, { marginTop: space.sm }]}>
            Picking above the budget sends it for approval first.
          </Text>
        </View>
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ *
 * Answering a question
 *
 * Every freelancer on the board sees the answer, not only the one who asked:
 * that is the point of answering here rather than in a message.
 * ------------------------------------------------------------------ */
function Answer({
  ticketId,
  question,
  onClose,
}: {
  ticketId: string;
  question: { id: string; question: string; freelancer: string | null };
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: () => api.answerTicketQuestion(ticketId, question.id, answer.trim()),
    onSuccess: (d) => {
      qc.setQueryData<TicketView>(keys.ticket(ticketId), (old) => (old ? { ...old, ticket: d.ticket } : old));
      void qc.invalidateQueries({ queryKey: keys.ticket(ticketId) });
      void qc.invalidateQueries({ queryKey: keys.tickets("all") });
      onClose();
    },
    onError: (e) => setNote(errorText(e)),
  });

  return (
    <Sheet
      visible
      onClose={send.isPending ? () => undefined : onClose}
      locked={send.isPending}
      title="Answer it"
      subtitle={`${question.freelancer ?? "A freelancer"} asked. Everyone on the board sees the answer.`}
    >
      <Text style={t.body}>{question.question}</Text>
      <Field
        label="YOUR ANSWER"
        value={answer}
        onChangeText={setAnswer}
        placeholder="Keep it to what they need to bid"
        multiline
        autoFocus
        style={{ marginTop: space.lg }}
      />
      {note ? <Text style={[t.small, { color: colors.accent, marginBottom: space.lg }]}>{note}</Text> : null}
      <Bar>
        <Button label="Answer" onPress={() => send.mutate()} loading={send.isPending} disabled={answer.trim().length < 2} />
        <Button label="Cancel" variant="secondary" onPress={onClose} />
      </Bar>
    </Sheet>
  );
}

/** The board's action bar: equal parts, however many are in it. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <View style={s.bar}>
      {Children.map(children, (c) => (c ? <View style={s.grow}>{c}</View> : null))}
    </View>
  );
}

const s = StyleSheet.create({
  /* The ticket's own actions, stacked. Side by side they would read as a
     pair of equal choices, and "Cancel this ticket" is not the twin of
     "Open it to freelancers". */
  doing: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm },
  wash: {
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderRadius: radius.button,
  },
  card: {
    marginHorizontal: space.lg,
    marginTop: space.sm,
    padding: space.md,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
  },
  bidBox: {
    marginHorizontal: space.lg,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
    overflow: "hidden",
  },
  bid: { paddingVertical: 13, paddingHorizontal: space.md },
  bidRule: { borderTopWidth: hairline, borderTopColor: colors.line },
  bar: { flexDirection: "row", gap: space.sm },
  grow: { flex: 1 },
});
