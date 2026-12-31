import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Field,
  ErrorState,
  errorParts,
  LargeTitle,
  Loading,
  Pill,
  Row,
  Screen,
  Section,
} from "../../../src/components/ui";
import { Sheet } from "../../../src/components/Sheet";
import { WorkPanel } from "../../../src/components/WorkPanel";
import { api, errorText, fetchTicketFile, fmtDay, fmtMoney } from "../../../src/lib/api";
import { openBlob } from "../../../src/lib/attach";
import { useFlash } from "../../../src/lib/flash";
import { keys } from "../../../src/lib/query";
import { budgetText } from "../../tickets";
import { colors, space, type as t } from "../../../src/theme";

/* One ticket, and my bid on it.
 *
 * The freelancer's view is narrower than the team's by design: the brief, the
 * budget range, the shareable files, and my own questions. Never other
 * people's bids, never how many there are — a number like that changes what
 * someone asks for, which is the team's thumb on the scale.
 *
 * Everything that can be done here is one of four things, and only ever one
 * at a time: bid, change a bid, answer a counter, or take the award. The
 * server decides which by the bid's status, so the bar reads it rather than
 * guessing from the ticket. */
export default function FreelancerTicket() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const say = useFlash();

  const [bidding, setBidding] = useState(false);
  const [asking, setAsking] = useState(false);
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState("");
  const [plan, setPlan] = useState("");
  const [question, setQuestion] = useState("");

  const q = useQuery({ queryKey: keys.boardTicket(id), queryFn: () => api.freelancerTicket(id) });
  const ticket = q.data?.ticket;
  const bid = q.data?.bid ?? null;
  /* Null until the ticket is mine. The panel below is the whole of the
     delivery side, so there is nothing to draw before then. */
  const work = q.data?.work ?? null;

  /* The bytes, then the phone's own viewer. Whatever openBlob has to say —
     no app for this kind of file, usually — is said in the flash bar rather
     than swallowed. */
  const openFile = async (fileId: string, name: string, mime: string | null) => {
    try {
      const said = await openBlob(name, mime ?? "application/octet-stream", await fetchTicketFile(id, fileId));
      if (said) say(said);
    } catch (e) {
      say(errorText(e, "That file could not be opened."));
    }
  };

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: keys.boardTicket(id) });
    void qc.invalidateQueries({ queryKey: keys.myBids });
    void qc.invalidateQueries({ queryKey: keys.board });
  };

  const place = useMutation({
    mutationFn: () => {
      const body = { amount: Number(amount), timelineDays: Number(days), plan: plan.trim() };
      return bid ? api.freelancerReviseBid(id, body) : api.freelancerBid(id, body);
    },
    onSuccess: () => {
      say(bid ? "Bid changed" : "Bid sent");
      setBidding(false);
      refresh();
    },
    onError: (e) => say(errorText(e, "That bid did not go through.")),
  });

  const accept = useMutation({
    mutationFn: () => api.freelancerAcceptCounter(id),
    onSuccess: () => {
      say("Counter accepted");
      refresh();
    },
    onError: (e) => say(errorText(e, "That did not go through.")),
  });

  /* Pulling a bid. Only while the ticket is still taking them: once an award
     is on the table the answer is "turn it down", which says something
     different to the team and starts a different clock. */
  const withdraw = useMutation({
    mutationFn: () => api.freelancerWithdrawBid(id),
    onSuccess: () => {
      say("Bid withdrawn");
      void qc.invalidateQueries({ queryKey: keys.boardTicket(id) });
      void qc.invalidateQueries({ queryKey: keys.myBids });
    },
    onError: (e) => say(errorText(e, "That bid could not be withdrawn.")),
  });

  const award = useMutation({
    mutationFn: (take: boolean) => api.freelancerAward(id, take),
    onSuccess: (_d, take) => {
      say(take ? "It is yours" : "Handed back");
      refresh();
    },
    onError: (e) => say(errorText(e, "That did not go through.")),
  });

  const ask = useMutation({
    mutationFn: () => api.freelancerAsk(id, question.trim()),
    onSuccess: () => {
      say("Question sent");
      setAsking(false);
      setQuestion("");
      refresh();
    },
    onError: (e) => say(errorText(e, "That question did not send.")),
  });

  if (q.isPending) return <Screen><Loading /></Screen>;
  if (q.isError || !ticket) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }

  const open = ticket.status === "OPEN";
  const awaiting = bid?.award;
  const counter = bid?.counterOffer;
  const busy = place.isPending || accept.isPending || award.isPending;

  function openBidSheet() {
    setAmount(bid ? String(bid.amount) : "");
    setDays(bid ? String(bid.timelineDays) : "");
    setPlan(bid?.plan ?? "");
    setBidding(true);
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
      >
        <LargeTitle
          title={ticket.title}
          kicker={ticket.forYou ? "OFFERED TO YOU ALONE" : "OPEN TICKET"}
          right={<Pill label={open ? "TAKING BIDS" : ticket.status} tone={open ? "accent" : "default"} />}
        />

        <View style={{ paddingHorizontal: space.xl }}>
          <Text style={t.h3}>{budgetText(ticket.budget)}</Text>
          <Text style={[t.small, { marginTop: 2 }]}>
            {[
              ticket.dueAt ? `due ${fmtDay(ticket.dueAt)}` : null,
              ticket.closesAt ? `bidding closes ${fmtDay(ticket.closesAt)}` : null,
              ticket.application?.name ?? null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>

        {awaiting ? (
          <View style={{ margin: space.xl, padding: space.md, backgroundColor: colors.wash }}>
            <Text style={[t.label, { color: colors.accent }]}>YOURS IF YOU ACCEPT</Text>
            <Text style={[t.small, { marginTop: 4, color: colors.ink }]}>
              {awaiting.expiresAt ? `Decide by ${fmtDay(awaiting.expiresAt)}. ` : ""}
              Accepting starts the work at {fmtMoney(bid!.amount, bid!.currency)} over {bid!.timelineDays} days.
            </Text>
          </View>
        ) : null}

        {counter ? (
          <View style={{ margin: space.xl, padding: space.md, backgroundColor: colors.warnWash }}>
            <Text style={[t.label, { color: colors.warn }]}>THEY COUNTERED</Text>
            <Text style={[t.small, { marginTop: 4, color: colors.ink }]}>
              {fmtMoney(counter.amount, bid!.currency)} over {counter.timelineDays} days.
              {counter.message ? ` "${counter.message}"` : ""}
            </Text>
          </View>
        ) : null}

        <Section label="THE BRIEF">
          <Text style={[t.body, { paddingHorizontal: space.xl, paddingTop: space.sm }]}>{ticket.brief}</Text>
        </Section>

        {ticket.categories.length ? (
          <Section label="CATEGORIES">
            <Row first title={ticket.categories.join(", ")} />
          </Section>
        ) : null}

        {bid ? (
          <Section label="YOUR BID">
            <Row first title={`${fmtMoney(bid.amount, bid.currency)} over ${bid.timelineDays} days`} meta={bid.status} />
            <Row title={bid.plan} />
          </Section>
        ) : null}

        {ticket.files.length ? (
          <Section label="FILES THEY SHARED">
            {ticket.files.map((f, i) => (
              <Row
                key={f.id}
                first={i === 0}
                title={f.name}
                meta={f.mime ?? undefined}
                meta2="Tap to open"
                onPress={() => void openFile(f.id, f.name, f.mime)}
              />
            ))}
          </Section>
        ) : null}

        {work ? <WorkPanel ticketId={id} status={ticket.status} work={work} /> : null}

        <Section label="YOUR QUESTIONS" right={open ? <Button variant="quiet" iconOnly icon="plus" label="Ask something" onPress={() => setAsking(true)} /> : undefined}>
          {ticket.questions.length ? (
            ticket.questions.map((x, i) => (
              <Row key={x.id} first={i === 0} title={x.question} meta={x.answer ?? "Not answered yet"} />
            ))
          ) : (
            <Row first title="Nothing asked" meta={open ? "Ask before you bid, not after" : "Bidding is closed"} />
          )}
        </Section>

        {ticket.context ? (
          <Section label="WHAT THIS IS PART OF">
            {ticket.context.project ? <Row first title={ticket.context.project.name} meta="Application" /> : null}
            {ticket.context.task ? <Row title={ticket.context.task.title} meta="The running task" /> : null}
          </Section>
        ) : null}

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, gap: space.md }}>
          {awaiting ? (
            <>
              <Button label="Accept it" loading={award.isPending} disabled={busy} onPress={() => award.mutate(true)} />
              <Button variant="secondary" label="Turn it down" disabled={busy} onPress={() => award.mutate(false)} />
            </>
          ) : counter ? (
            <>
              <Button label="Accept their offer" loading={accept.isPending} disabled={busy} onPress={() => accept.mutate()} />
              <Button variant="secondary" label="Counter back" disabled={busy} onPress={openBidSheet} />
            </>
          ) : open ? (
            <>
              <Button label={bid ? "Change your bid" : "Bid on this"} disabled={busy} onPress={openBidSheet} />
              {bid ? (
                <Button
                  variant="quiet"
                  label="Withdraw my bid"
                  loading={withdraw.isPending}
                  disabled={busy}
                  onPress={() => withdraw.mutate()}
                />
              ) : null}
            </>
          ) : (
            <Text style={t.small}>This ticket is not taking bids.</Text>
          )}
        </View>
      </ScrollView>

      {bidding ? (
        <Sheet
          visible
          onClose={place.isPending ? () => undefined : () => setBidding(false)}
          locked={place.isPending}
          title={bid ? "Change your bid" : "Your bid"}
          subtitle={`Their range is ${budgetText(ticket.budget)}`}
        >
          <Field label="WHAT YOU CHARGE" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="25000" />
          <Field label="HOW MANY DAYS" value={days} onChangeText={setDays} keyboardType="number-pad" placeholder="14" />
          <Field
            label="HOW YOU WILL DO IT"
            value={plan}
            onChangeText={setPlan}
            multiline
            placeholder="What you will do, in what order. This is the part they read."
            style={{ minHeight: 90 }}
          />
          <Button
            label={bid ? "Send the change" : "Send the bid"}
            loading={place.isPending}
            disabled={!(Number(amount) > 0 && Number(days) > 0 && plan.trim().length >= 10)}
            onPress={() => place.mutate()}
          />
        </Sheet>
      ) : null}

      {asking ? (
        <Sheet
          visible
          onClose={ask.isPending ? () => undefined : () => setAsking(false)}
          locked={ask.isPending}
          title="Ask about this ticket"
          subtitle="Only you see the answer"
        >
          <Text style={[t.small, { marginBottom: space.lg }]}>
            Ask before you bid. A bid you have to revise reads worse than a question.
          </Text>
          <Field
            label="YOUR QUESTION"
            value={question}
            onChangeText={setQuestion}
            multiline
            autoFocus
            placeholder="What is not in the brief?"
            style={{ minHeight: 90 }}
          />
          <Button label="Send it" loading={ask.isPending} disabled={question.trim().length < 3} onPress={() => ask.mutate()} />
        </Sheet>
      ) : null}
    </Screen>
  );
}
