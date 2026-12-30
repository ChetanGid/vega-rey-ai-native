import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Field, LargeTitle, Screen, Section, Row } from "../../src/components/ui";
import { Chip, chipRow } from "../../src/components/Sheet";
import { DateField } from "../../src/components/DateField";
import { api, errorText } from "../../src/lib/api";
import { useFlash } from "../../src/lib/flash";
import { keys } from "../../src/lib/query";
import { colors, hairline, radius, space, type as t } from "../../src/theme";

/* A new freelance ticket.
 *
 * The website puts this in one wide modal with two columns. On a phone it is
 * one column, in the order the decisions are actually made: what the work is,
 * who may bid, what it pays, when it is wanted.
 *
 * It ends with two buttons rather than one because a ticket has two useful
 * states. "Save as a draft" keeps it to yourself; "Open it to freelancers"
 * publishes it, and only that one needs a category, because a ticket with no
 * category reaches nobody.
 */

/** A date typed as YYYY-MM-DD, sent as the end of that day. The server takes
 *  a datetime; people think in days. */
const toIso = (d: string) => {
  const clean = d.trim();
  if (!clean) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return undefined; // "undefined" = not a date yet
  const at = new Date(`${clean}T18:00:00`);
  return Number.isNaN(at.getTime()) ? undefined : at.toISOString();
};

const money = (s: string) => {
  const clean = s.replace(/[^\d.]/g, "");
  return clean ? Number(clean) : null;
};

/** Rupees, rounded to something a person would say out loud. */
function rupees(n: number | null): string | null {
  if (n === null || !Number.isFinite(n) || n <= 0) return null;
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(n % 10_000_000 === 0 ? 0 : 1)} cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(n % 100_000 === 0 ? 0 : 1)} lakh`;
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

export default function TicketForm() {
  /* Same screen for a new ticket and for changing one. The fields, the
     checks and the shape of the body are identical; only the call at the end
     differs, and which buttons are worth showing. Two copies of this form
     would drift apart by the second change to either. */
  /* `id` means an existing ticket. `title`/`brief`/`project` are a seed — a
     task somebody decided to hand outside the company — and nothing more: the
     form is still filled in and sent by hand, so a seed never writes anything
     on its own. */
  const { id, title: seedTitle, brief: seedBrief, project } = useLocalSearchParams<{
    id?: string;
    title?: string;
    brief?: string;
    project?: string;
  }>();
  const editing = typeof id === "string" && id.length > 0;
  const qc = useQueryClient();
  const say = useFlash();

  const [title, setTitle] = useState(editing ? "" : (seedTitle ?? ""));
  const [brief, setBrief] = useState(editing ? "" : (seedBrief ?? ""));
  const [picked, setPicked] = useState<string[]>([]);
  const [fixed, setFixed] = useState(false);
  const [price, setPrice] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [due, setDue] = useState("");
  const [closes, setCloses] = useState("");
  const [toEveryone, setToEveryone] = useState(true);
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const existing = useQuery({ queryKey: keys.ticket(id ?? ""), queryFn: () => api.ticket(id as string), enabled: editing });
  /* Fill the fields once, from the ticket as it arrived. After that they are
     the person's to change: re-seeding on every render would undo typing. */
  const [filled, setFilled] = useState(false);
  if (editing && !filled && existing.data) {
    const k = existing.data.ticket;
    setFilled(true);
    setTitle(k.title);
    setBrief(k.brief);
    setPicked(k.categories);
    setFixed(k.budget.fixed);
    if (k.budget.fixed) setPrice(k.budget.min === null ? "" : String(k.budget.min));
    else {
      setMin(k.budget.min === null ? "" : String(k.budget.min));
      setMax(k.budget.max === null ? "" : String(k.budget.max));
    }
    setDue(k.dueAt ? k.dueAt.slice(0, 10) : "");
    setCloses(k.closesAt ? k.closesAt.slice(0, 10) : "");
    setToEveryone(!k.assignedFreelancer);
    setAssigneeId(k.assignedFreelancer?.id ?? null);
  }

  const catalog = useQuery({ queryKey: keys.freelanceCatalog, queryFn: () => api.freelanceCatalog(), staleTime: 60 * 60_000 });
  const people = useQuery({ queryKey: keys.freelancerOptions, queryFn: () => api.freelancerOptions(), staleTime: 10 * 60_000 });

  /* What this company has paid for work like this before. Asked only once a
     category is picked — with none, the server has nothing to average over —
     and it is a hint, never a default: nobody's price is filled in for them. */
  const hint = useQuery({
    queryKey: keys.budgetHint(picked),
    queryFn: () => api.budgetHint(picked),
    enabled: picked.length > 0,
    staleTime: 30 * 60_000,
  });
  const paid = hint.data?.hint ?? null;

  /* The model drafts from the title, so it needs one. It suggests categories
     only when none are picked, which is why this sits under the brief rather
     than at the top: by then there is something for it to work from. */
  const draft = useMutation({
    mutationFn: () =>
      api.draftBrief({
        title: title.trim(),
        ...(brief.trim() ? { notes: brief.trim() } : {}),
        // Context, when the ticket came from a task on a project: the model
        // writes a better brief knowing what the work sits inside.
        ...(project ? { projectId: project } : {}),
      }),
    onSuccess: (r) => {
      setBrief(r.draft.brief);
      if (!picked.length && r.draft.categories.length) setPicked(r.draft.categories);
      setError(null);
    },
    onError: (e) => setError(errorText(e, "The draft could not be written. Try again.")),
  });

  const save = useMutation({
    mutationFn: (open: boolean) => {
      const budgetMin = fixed ? money(price) : money(min);
      const budgetMax = fixed ? money(price) : money(max);
      const fields = {
        title: title.trim(),
        brief: brief.trim(),
        categories: picked,
        budgetMin,
        budgetMax,
        fixedPrice: fixed,
        dueAt: toIso(due) ?? null,
        closesAt: toIso(closes) ?? null,
        assignedFreelancerId: toEveryone ? null : assigneeId,
      };
      // Editing never republishes: opening a draft is its own button on the
      // ticket, so that a save cannot put work in front of freelancers by
      // accident.
      return editing ? api.updateTicket(id as string, fields) : api.createTicket({ ...fields, open });
    },
    onSuccess: (r) => {
      // Every list, whatever it is filtered to: a ticket belongs in more than
      // one of them, and its own screen has just gone stale.
      void qc.invalidateQueries({ queryKey: ["tickets"] });
      say(editing ? "Saved" : "Ticket made");
      if (editing) router.back();
      else router.replace({ pathname: "/ticket/[id]", params: { id: r.ticket.id } });
    },
    onError: (e) => setError(errorText(e, "That ticket could not be made.")),
  });

  /** Everything the server would refuse, checked here first, because it
   *  validates the whole body at once and one bad field loses the rest. */
  function wrong(open: boolean): string | null {
    if (title.trim().length < 1) return "Give the ticket a title.";
    if (brief.trim().length < 1) return "Write the brief: it is what a freelancer bids on.";
    if (open && !picked.length) return "Pick at least one category, or nobody will see it.";
    if (toIso(due) === undefined) return "Write the due date as YYYY-MM-DD, or leave it empty.";
    if (toIso(closes) === undefined) return "Write the closing date as YYYY-MM-DD, or leave it empty.";
    if (fixed) {
      const p = money(price);
      if (p === null || !(p > 0)) return "Enter the fixed price.";
    } else {
      const lo = money(min);
      const hi = money(max);
      if (lo !== null && hi !== null && lo > hi) return "The lowest budget must not be above the highest.";
    }
    if (!toEveryone && !assigneeId) return "Pick the freelancer to send it to, or open it to everyone.";
    return null;
  }

  function go(open: boolean) {
    const bad = wrong(open);
    setError(bad);
    if (!bad) save.mutate(open);
  }

  const busy = save.isPending || draft.isPending;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {/* The same scroller every other form in the app uses: it lifts the
          field being typed in clear of the keyboard. Without it the dates sit
          under the keys, which is exactly where they ended up. */}
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title={editing ? "Edit ticket" : "New ticket"} kicker="WORK PUT OUT" />
        <Text style={[t.small, { paddingHorizontal: space.xl, marginBottom: space.lg }]}>
          Freelancers see the title, brief, budget and due date. What project it belongs to stays with your team.
        </Text>

        <View style={{ paddingHorizontal: space.xl }}>
          <Field label="TITLE" value={title} onChangeText={setTitle} placeholder="What needs doing" />
          <Field
            label="THE BRIEF"
            value={brief}
            onChangeText={setBrief}
            placeholder="What the work is, what done looks like"
            multiline
            style={{ minHeight: 140, textAlignVertical: "top" }}
          />
          <View style={{ marginTop: -space.sm, marginBottom: space.lg }}>
            <Button
              variant="secondary"
              icon="spark"
              label={brief.trim() ? "Tidy this up" : "Draft it for me"}
              loading={draft.isPending}
              disabled={title.trim().length < 3}
              onPress={() => draft.mutate()}
            />
            <Text style={[t.small, { marginTop: 6 }]}>
              {title.trim().length < 3 ? "Write a title first — the draft comes from it." : "Written from the title. Read it before you send it."}
            </Text>
          </View>
        </View>

        <Text style={[t.label, { paddingHorizontal: space.xl, marginTop: space.md }]}>CATEGORIES</Text>
        <Text style={[t.small, { paddingHorizontal: space.xl, marginVertical: space.sm }]}>
          Who sees it on their board. Needed before it can open.
        </Text>
        <View style={[chipRow, { paddingHorizontal: space.xl }]}>
          {(catalog.data?.categories ?? []).map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              small
              on={picked.includes(c.id)}
              onPress={() => setPicked((v) => (v.includes(c.id) ? v.filter((x) => x !== c.id) : [...v, c.id]))}
            />
          ))}
        </View>

        <Section label="WHO MAY BID">
          <Row
            first
            title="Every freelancer"
            meta="Anyone approved in those categories"
            right={<Tick on={toEveryone} />}
            onPress={() => setToEveryone(true)}
          />
          <Row
            title="Just one of them"
            meta="Nobody else sees it"
            right={<Tick on={!toEveryone} />}
            onPress={() => setToEveryone(false)}
          />
        </Section>
        {!toEveryone ? (
          <View style={[chipRow, { paddingHorizontal: space.xl, paddingTop: space.md }]}>
            {(people.data?.freelancers ?? []).map((f) => (
              <Chip
                key={f.id}
                label={f.fullName}
                small
                on={assigneeId === f.id}
                onPress={() => setAssigneeId(f.id)}
              />
            ))}
            {people.data && !people.data.freelancers.length ? (
              <Text style={t.small}>No approved freelancers yet.</Text>
            ) : null}
          </View>
        ) : null}

        <Section label="WHAT IT PAYS">
          <Row
            first
            title="A range"
            meta="Freelancers bid inside it"
            right={<Tick on={!fixed} />}
            onPress={() => setFixed(false)}
          />
          <Row
            title="A fixed price"
            meta="Take it or leave it"
            right={<Tick on={fixed} />}
            onPress={() => setFixed(true)}
          />
        </Section>
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.md }}>
          {fixed ? (
            <Field label="THE PRICE" value={price} onChangeText={setPrice} placeholder="25000" keyboardType="number-pad" />
          ) : (
            <View style={{ flexDirection: "row", gap: space.sm }}>
              <View style={{ flex: 1 }}>
                <Field label="LOWEST" value={min} onChangeText={setMin} placeholder="Optional" keyboardType="number-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Field label="HIGHEST" value={max} onChangeText={setMax} placeholder="Optional" keyboardType="number-pad" />
              </View>
            </View>
          )}
        </View>

        {paid && paid.count > 0 ? (
          <View style={s.hint}>
            <Text style={t.label}>WHAT THIS COMPANY HAS PAID</Text>
            <Text style={[t.body, { marginTop: space.xs }]}>
              {rupees(paid.typical) ? `Usually around ${rupees(paid.typical)}` : "No usual figure"}
              {rupees(paid.low) && rupees(paid.high) ? `, between ${rupees(paid.low)} and ${rupees(paid.high)}` : ""}
              {paid.typicalDays ? `, finished in about ${paid.typicalDays} ${paid.typicalDays === 1 ? "day" : "days"}` : ""}.
            </Text>
            <Text style={[t.small, { marginTop: space.xs }]}>
              Across {paid.count === 1 ? "one job" : `${paid.count} jobs`} in these categories over the last year.
            </Text>
          </View>
        ) : null}

        <Text style={[t.label, { paddingHorizontal: space.xl, marginTop: space.lg }]}>DATES</Text>
        {/* Full width each, not side by side. A month grid wants the room,
            and two half-width dates read as one range, which they are not:
            one is when the work is wanted, the other when bidding stops. */}
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.md }}>
          <DateField label="WANTED BY" value={due} onChange={setDue} hint="When the work is needed." />
          <DateField label="BIDS CLOSE" value={closes} onChange={setCloses} hint="After this, no more bids. Leave it empty to keep taking them." />
        </View>

        {error ? (
          <View style={s.trouble}>
            <Text style={[t.small, { color: colors.warn }]}>{error}</Text>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: space.xl, marginTop: space.lg, gap: space.sm }}>
          {editing ? (
            <Button label="Save" loading={save.isPending} disabled={busy} onPress={() => go(false)} />
          ) : (
            <>
              <Button label="Open it to freelancers" loading={save.isPending} disabled={busy} onPress={() => go(true)} />
              <Button variant="secondary" label="Save as a draft" disabled={busy} onPress={() => go(false)} />
            </>
          )}
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

/** The chosen one of a pair. A radio, drawn the way the rest of the app
 *  draws a settled choice rather than as a hollow circle nobody can hit. */
function Tick({ on }: { on: boolean }) {
  return <View style={[s.dot, on ? s.dotOn : null]}>{on ? <View style={s.pip} /> : null}</View>;
}

const s = StyleSheet.create({
  dot: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  dotOn: { borderColor: colors.accent },
  pip: { width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.accent },
  hint: {
    marginHorizontal: space.xl,
    marginTop: space.lg,
    padding: space.md,
    backgroundColor: colors.wash,
    borderRadius: radius.button,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  trouble: {
    marginHorizontal: space.xl,
    marginTop: space.lg,
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderRadius: radius.button,
    borderWidth: hairline,
    borderColor: colors.warn,
  },
});
