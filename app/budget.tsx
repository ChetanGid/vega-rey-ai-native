import { Children, type ReactNode, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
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
  Screen,
  Skeleton,
} from "../src/components/ui";
import { Sheet } from "../src/components/Sheet";
import { api, errorText, fmtDay, fmtMoney, type BudgetApproval } from "../src/lib/api";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, hairline, radius, space, type as t } from "../src/theme";

/* Budget approvals — a pick above the agreed budget.
 *
 * The oldest one waiting is drawn in full, the rest as a short list: this is
 * a queue you work through one at a time, and a screen of equal cards makes
 * you choose where to start. */

/** The agreed ceiling: the top of the range, or the fixed price. */
const agreed = (a: BudgetApproval) => a.ticket.budget.max ?? a.ticket.budget.min ?? 0;

/** "+23%", by how far the pick is over. Zero when there was no budget to be over. */
const overBy = (a: BudgetApproval) => {
  const base = agreed(a);
  if (!base) return null;
  return Math.round(((a.bid.amount - base) / base) * 100);
};

export default function Budget() {
  const online = useOnline();
  const [deciding, setDeciding] = useState<{ id: string; approve: boolean } | null>(null);

  const list = useQuery({
    queryKey: keys.budgetApprovals("pending"),
    queryFn: () => api.budgetApprovals("pending"),
  });

  /* Oldest first: the one that has waited longest is the one to decide. */
  const waiting = [...(list.data?.approvals ?? [])]
    .filter((a) => a.status === "PENDING")
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  const [first, ...rest] = waiting;
  const open = waiting.find((a) => a.id === deciding?.id) ?? null;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={
          <RefreshControl
            refreshing={list.isRefetching}
            onRefresh={() => void list.refetch()}
            tintColor={colors.accent}
          />
        }
      >
        <LargeTitle title="Budget approvals" kicker={waiting.length ? "WAITING ON YOU" : "NOTHING WAITING"} />
        <Text style={[t.body, { paddingHorizontal: space.lg, color: colors.muted }]}>
          A pick above the agreed budget stops here until someone signs it off.
        </Text>

        {list.isPending ? (
          <Skeleton rows={4} />
        ) : list.isError ? (
          <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
        ) : !first ? (
          <Empty
            title="Nothing to sign off"
            body="A pick inside its budget is awarded without stopping here."
          />
        ) : (
          <>
            {/* The one to decide, in full. */}
            <View style={s.hero}>
              <Pressable
                onPress={() => router.push({ pathname: "/ticket/[id]", params: { id: first.ticket.id } })}
                style={({ pressed }) => (pressed ? { opacity: 0.7 } : null)}
              >
                <Text style={t.h3}>{first.ticket.title}</Text>
                <Text style={[t.small, { marginTop: 3 }]}>
                  {[
                    first.bid.freelancer ? `Picked ${first.bid.freelancer}` : null,
                    first.bid.pickedBy ? `asked by ${first.bid.pickedBy}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </Pressable>

              <View style={s.figures}>
                <View>
                  <Text style={t.label}>AGREED</Text>
                  <Text style={[t.h3, { marginTop: 2, color: colors.muted }]}>
                    {fmtMoney(agreed(first), first.ticket.budget.currency)}
                  </Text>
                </View>
                <View>
                  <Text style={t.label}>ASKED FOR</Text>
                  <Text style={[t.h2, { marginTop: 2, color: colors.accent }]}>
                    {fmtMoney(first.bid.amount, first.bid.currency)}
                  </Text>
                </View>
                {overBy(first) !== null ? (
                  <View>
                    <Text style={t.label}>OVER BY</Text>
                    <Text style={[t.h3, { marginTop: 2 }]}>{overBy(first)}%</Text>
                  </View>
                ) : null}
              </View>

              {/* The bar is the whole ask; the filled part is what was agreed.
                  The gap on the right is the over-run, to scale. */}
              <View style={s.track}>
                <View
                  style={[
                    s.fill,
                    { width: `${Math.max(0, Math.min(100, Math.round((agreed(first) / (first.bid.amount || 1)) * 100)))}%` },
                  ]}
                />
              </View>

              <Text style={[t.body, { marginTop: space.md }]}>
                {first.bid.freelancer ? `${first.bid.freelancer.split(" ")[0]}'s plan: ` : ""}
                {first.bid.plan}
              </Text>
              <Text style={[t.small, { marginTop: space.sm }]}>
                {first.bid.timelineDays} {first.bid.timelineDays === 1 ? "day" : "days"}
                {first.ticket.dueAt ? ` · the ticket is due ${fmtDay(first.ticket.dueAt)}` : ""}
                {first.bid.offers > 1 ? ` · ${first.bid.offers} rounds of offers` : ""}
              </Text>

              <View style={{ marginTop: space.md }}>
                <Bar>
                  <Button label="Approve" onPress={() => setDeciding({ id: first.id, approve: true })} />
                  <Button
                    label="Send back"
                    variant="secondary"
                    onPress={() => setDeciding({ id: first.id, approve: false })}
                  />
                </Bar>
              </View>
            </View>

            {rest.length ? (
              <>
                <View style={{ paddingHorizontal: space.lg, paddingTop: space.xl, paddingBottom: space.sm }}>
                  <Text style={t.label}>ALSO WAITING</Text>
                </View>
                <View style={s.box}>
                  {rest.map((a, i) => (
                    <Pressable
                      key={a.id}
                      onPress={() => setDeciding({ id: a.id, approve: true })}
                      style={({ pressed }) => [s.row, i === 0 ? null : s.rowRule, pressed ? { opacity: 0.7 } : null]}
                    >
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={t.h3} numberOfLines={1}>
                          {a.ticket.title}
                        </Text>
                        <Text style={[t.small, { marginTop: 3 }]} numberOfLines={1}>
                          {[
                            a.bid.freelancer ? `Picked ${a.bid.freelancer}` : null,
                            `${waitedDays(a.createdAt)} waiting`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </Text>
                      </View>
                      <Text style={t.h3}>{overBy(a) !== null ? `+${overBy(a)}%` : fmtMoney(a.bid.amount, a.bid.currency)}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.xl }]}>
              Sending one back returns it to the person who picked, with your reason attached.
            </Text>
          </>
        )}
      </ScrollView>

      {open && deciding ? (
        <Decide
          key={`${open.id}-${deciding.approve}`}
          approval={open}
          approve={deciding.approve}
          onClose={() => setDeciding(null)}
        />
      ) : null}
    </Screen>
  );
}

/** "2 days", "today" — how long it has sat here. */
const waitedDays = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "since today" : `${days} ${days === 1 ? "day" : "days"}`;
};

/* ------------------------------------------------------------------ *
 * Deciding one
 *
 * The first candidate to decide owns it, so the sheet closes on the answer
 * and the list is asked again — another minister may have taken it.
 * ------------------------------------------------------------------ */
function Decide({
  approval,
  approve,
  onClose,
}: {
  approval: BudgetApproval;
  approve: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [which, setWhich] = useState(approve);
  const [note, setNote] = useState("");
  const [said, setSaid] = useState<string | null>(null);

  const decide = useMutation({
    mutationFn: () => api.decideBudget(approval.id, which, note),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.budgetApprovals("pending") });
      void qc.invalidateQueries({ queryKey: keys.ticket(approval.ticket.id) });
      void qc.invalidateQueries({ queryKey: keys.tickets("all") });
      void qc.invalidateQueries({ queryKey: keys.notifications });
      onClose();
    },
    onError: (e) => setSaid(errorText(e)),
  });

  const over = overBy(approval);

  return (
    <Sheet
      visible
      onClose={decide.isPending ? () => undefined : onClose}
      locked={decide.isPending}
      title={which ? "Approve the budget" : "Send it back"}
      subtitle={`${approval.ticket.title} · ${fmtMoney(approval.bid.amount, approval.bid.currency)}${
        over !== null ? ` · ${over}% over` : ""
      }`}
    >
      <Text style={t.body}>
        {which
          ? `${approval.bid.freelancer ?? "The freelancer"} is awarded the ticket and has 48 hours to accept it.`
          : `It goes back to ${approval.bid.pickedBy ?? "whoever picked"}, who can counter or pick someone else.`}
      </Text>

      <Field
        label={which ? "NOTE, IF ANY" : "WHY"}
        value={note}
        onChangeText={setNote}
        placeholder={which ? "Optional" : "They see this"}
        multiline
        autoFocus={!which}
        style={{ marginTop: space.lg }}
      />

      {said ? <Text style={[t.small, { color: colors.accent, marginBottom: space.lg }]}>{said}</Text> : null}

      <Bar>
        <Button
          label={which ? "Approve" : "Send back"}
          onPress={() => decide.mutate()}
          loading={decide.isPending}
          disabled={!which && note.trim().length < 3}
        />
        <Button
          label={which ? "Send back instead" : "Approve instead"}
          variant="secondary"
          onPress={() => setWhich((w) => !w)}
        />
      </Bar>
    </Sheet>
  );
}

/** The board's action bar: equal parts. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <View style={s.bar}>
      {Children.map(children, (c) => (c ? <View style={s.grow}>{c}</View> : null))}
    </View>
  );
}

const s = StyleSheet.create({
  hero: {
    marginHorizontal: space.lg,
    marginTop: space.xl,
    padding: space.md,
    backgroundColor: colors.surface,
    /* The one card that is a decision, not a fact: an oxblood edge rather
       than the usual hairline. */
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.card,
  },
  figures: { marginTop: space.md, flexDirection: "row", alignItems: "flex-end", gap: space.lg, flexWrap: "wrap" },
  track: { marginTop: space.md, height: 8, backgroundColor: colors.wash, borderRadius: radius.pill, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.accent },
  box: {
    marginHorizontal: space.lg,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
    overflow: "hidden",
  },
  row: { padding: space.md, flexDirection: "row", alignItems: "flex-start", gap: space.md },
  rowRule: { borderTopWidth: hairline, borderTopColor: colors.line },
  bar: { flexDirection: "row", gap: space.sm },
  grow: { flex: 1 },
});
