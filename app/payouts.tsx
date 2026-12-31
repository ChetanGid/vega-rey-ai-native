import { Children, type ReactNode, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Skeleton,
} from "../src/components/ui";
import { Chip, Sheet, chipRow } from "../src/components/Sheet";
import {
  api,
  errorText,
  fetchPayoutCsv,
  fetchPayoutReceipt,
  fmtDay,
  fmtMoney,
  type Withdrawal,
  type WithdrawalStatus,
} from "../src/lib/api";
import { openBlob, openText, pickDocument, pickPhoto, type Picked } from "../src/lib/attach";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, fonts, radius, space, type as t } from "../src/theme";

/* Payouts — money out to freelancers.
 *
 * Two lists, not one. The server orders the queue oldest-first only when it
 * is asked for REQUESTED alone, which is the order a queue has to be in; the
 * paid list is newest-first and is here for the month's figure. Asking for
 * both in one call would lose that ordering, so it is two calls.
 *
 * The Founder and Accounts only. Everyone else gets a flat 403. */

const TONE: Record<WithdrawalStatus, "warn" | "ok" | "accent" | "default"> = {
  REQUESTED: "warn",
  PAID: "ok",
  REJECTED: "accent",
  CANCELLED: "default",
};

/** What the row calls it. "WAITING" reads better than the server's REQUESTED. */
const WORD: Record<WithdrawalStatus, string> = {
  REQUESTED: "WAITING",
  PAID: "PAID",
  REJECTED: "NOT PAID",
  CANCELLED: "CANCELLED",
};

/** "HDFC0000123 · ••••6789", or the UPI id. The board's second line. */
const where = (w: Withdrawal) =>
  w.payout.method === "UPI"
    ? (w.payout.upi ?? "UPI")
    : [w.payout.ifsc, w.payout.accountNumber ? `••••${w.payout.accountNumber.slice(-4)}` : null]
        .filter(Boolean)
        .join(" · ") || "Bank transfer";

const thisMonth = (iso: string) => {
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
};

export default function Payouts() {
  const online = useOnline();
  const [openId, setOpenId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"none" | "paid" | "ledger">("none");
  const [note, setNote] = useState<string | null>(null);
  /* Which list is on screen. The two figures above never change with it —
     they are what Accounts opens this page for, and a filter should not move
     the number somebody is reading off it. */
  const [cut, setCut] = useState<"REQUESTED" | "PAID" | "REJECTED" | "ALL">("REQUESTED");

  const queue = useQuery({
    queryKey: keys.payouts("REQUESTED"),
    queryFn: () => api.payouts("REQUESTED"),
  });
  const paid = useQuery({ queryKey: keys.payouts("PAID"), queryFn: () => api.payouts("PAID") });
  /* The list below, which is the queue itself when nothing is filtered — one
     query, not two, so the common case costs nothing extra. */
  const listed = useQuery({
    queryKey: keys.payouts(cut),
    queryFn: () => api.payouts(cut === "ALL" ? undefined : cut),
    enabled: cut !== "REQUESTED",
  });
  const shown = cut === "REQUESTED" ? queue : cut === "PAID" ? paid : listed;
  const rows = useMemo(() => shown.data?.withdrawals ?? [], [shown.data]);

  const waiting = useMemo(() => queue.data?.withdrawals ?? [], [queue.data]);
  const month = useMemo(
    () => (paid.data?.withdrawals ?? []).filter((w) => thisMonth(w.processedAt ?? w.createdAt)),
    [paid.data],
  );
  // Only ever one that is still waiting: the sheet acts on it, and acting on
  // one already paid is not a thing the server allows.
  const open = waiting.find((w) => w.id === openId) ?? null;

  /* Amounts in different currencies are never summed. In practice every
     payout is INR — the server allows nothing else yet — but the total is
     built per currency so the day that changes it does not quietly add
     rupees to dirhams. */
  const sum = (rows: Withdrawal[]) => {
    const by = new Map<string, number>();
    for (const r of rows) by.set(r.currency, (by.get(r.currency) ?? 0) + r.amount);
    return [...by].map(([c, n]) => fmtMoney(n, c)).join(" + ") || fmtMoney(0);
  };

  /* Two books, not one. export.csv is the withdrawals that were paid;
     ledger.csv is every wallet movement behind them. Accounts needs both and
     they do not reconcile against each other by accident. */
  const exportCsv = async (which: "export.csv" | "ledger.csv") => {
    setExporting(which === "export.csv" ? "paid" : "ledger");
    setNote(null);
    try {
      const csv = await fetchPayoutCsv(which);
      const stem = which === "export.csv" ? "payouts" : "wallet-ledger";
      const said = await openText(`${stem}-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv", csv);
      if (said) setNote(said);
    } catch (e) {
      setNote(errorText(e));
    } finally {
      setExporting("none");
    }
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="Payouts"
        kicker="MONEY OUT"
        right={
          <Button
            variant="quiet"
            iconOnly
            icon="download"
            label="Paid withdrawals as a CSV"
            loading={exporting === "paid"}
            onPress={() => void exportCsv("export.csv")}
          />
        }
      />

      {/* The two figures Accounts opens this screen for. */}
      <View style={s.card}>
        <View style={{ flex: 1 }}>
          <Text style={t.label}>TO PAY</Text>
          <Text style={[t.h2, { marginTop: 4 }]}>{sum(waiting)}</Text>
          <Text style={[t.small, { marginTop: 2 }]}>{count(waiting.length)}</Text>
        </View>
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Text style={t.label}>PAID THIS MONTH</Text>
          <Text style={[t.h2, { marginTop: 4 }]}>{paid.isPending ? "—" : sum(month)}</Text>
          <Text style={[t.small, { marginTop: 2 }]}>{paid.isPending ? " " : count(month.length)}</Text>
        </View>
      </View>

      {note ? (
        <Text style={[t.small, { color: colors.accent, paddingHorizontal: space.lg, paddingTop: space.md }]}>{note}</Text>
      ) : null}

      <View style={[chipRow, { paddingHorizontal: space.lg, paddingTop: space.xl }]}>
        <Chip label="To pay" on={cut === "REQUESTED"} onPress={() => setCut("REQUESTED")} small />
        <Chip label="Paid" on={cut === "PAID"} onPress={() => setCut("PAID")} small />
        <Chip label="Not paid" on={cut === "REJECTED"} onPress={() => setCut("REJECTED")} small />
        <Chip label="All" on={cut === "ALL"} onPress={() => setCut("ALL")} small />
      </View>

      <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm, flexDirection: "row", alignItems: "center" }}>
        <Text style={t.label}>
          {cut === "REQUESTED" ? "WAITING" : cut === "PAID" ? "SENT" : cut === "REJECTED" ? "TURNED DOWN" : "EVERYTHING"}
        </Text>
        <View style={{ marginLeft: "auto" }}>
          <Button
            variant="quiet"
            label="Wallet ledger"
            icon="download"
            loading={exporting === "ledger"}
            onPress={() => void exportCsv("ledger.csv")}
          />
        </View>
      </View>

      {shown.isPending ? (
        <Skeleton rows={4} />
      ) : shown.isError ? (
        <ErrorState
          message={errorText(shown.error)}
          {...errorParts(shown.error)}
          onRetry={() => void shown.refetch()}
        />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl
              refreshing={shown.isRefetching}
              onRefresh={() => {
                void queue.refetch();
                void paid.refetch();
                if (cut !== "REQUESTED" && cut !== "PAID") void listed.refetch();
              }}
              tintColor={colors.accent}
            />
          }
        >
          {rows.length === 0 ? (
            <Empty
              title={cut === "REQUESTED" ? "Nothing waiting" : "Nothing here"}
              body={
                cut === "REQUESTED"
                  ? "Every payout asked for has been handled."
                  : cut === "PAID"
                    ? "No payout has been sent yet."
                    : cut === "REJECTED"
                      ? "No payout has been turned down."
                      : "Nobody has asked for money out yet."
              }
            />
          ) : (
            rows.map((w, i) => (
              <Row
                key={w.id}
                first={i === 0}
                title={w.person.fullName ?? w.payout.name}
                meta={where(w)}
                meta2={`Asked ${fmtDay(w.createdAt)}`}
                right={
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={t.h3}>{fmtMoney(w.amount, w.currency)}</Text>
                    <View style={{ marginTop: 4 }}>
                      <Pill label={WORD[w.status]} tone={TONE[w.status]} />
                    </View>
                  </View>
                }
                onPress={w.status === "REQUESTED" ? () => setOpenId(w.id) : undefined}
              />
            ))
          )}
        </ScrollView>
      )}

      {open ? <Pay key={open.id} w={open} onClose={() => setOpenId(null)} /> : null}
    </Screen>
  );
}

const count = (n: number) => `${n} ${n === 1 ? "request" : "requests"}`;

/* ------------------------------------------------------------------ *
 * Paying one
 *
 * Marking it paid takes a bank reference and the transfer receipt, both
 * required by the server. The receipt is the point: the freelancer sees it in
 * their wallet, which is how they know the money left.
 * ------------------------------------------------------------------ */
function Pay({ w, onClose }: { w: Withdrawal; onClose: () => void }) {
  const qc = useQueryClient();
  const [reference, setReference] = useState("");
  const [memo, setMemo] = useState("");
  const [receipt, setReceipt] = useState<Picked | null>(null);
  const [arming, setArming] = useState(false);
  const [why, setWhy] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const settle = (d: { withdrawals: Withdrawal[] }) => {
    qc.setQueryData(keys.payouts("REQUESTED"), d);
    void qc.invalidateQueries({ queryKey: keys.payouts("PAID") });
    void qc.invalidateQueries({ queryKey: keys.notifications });
    onClose();
  };

  const markPaid = useMutation({
    mutationFn: () =>
      api.markPayoutPaid(w.id, {
        reference: reference.trim(),
        ...(memo.trim() ? { note: memo.trim() } : {}),
        receipt: { fileName: receipt!.name, data: receipt!.data },
      }),
    onSuccess: settle,
    onError: (e) => setNote(errorText(e)),
  });
  const refuse = useMutation({
    mutationFn: () => api.rejectPayout(w.id, why.trim()),
    onSuccess: settle,
    onError: (e) => setNote(errorText(e)),
  });

  const busy = markPaid.isPending || refuse.isPending || reading;

  /* Picking the receipt and reading the UTR off it are one step: the server
     can read the reference from an image, and typing a 22-character UTR off a
     phone screen is where the mistakes are. It is only ever a suggestion —
     the field stays editable. */
  const attach = async (pick: () => Promise<Picked | string | null>) => {
    setNote(null);
    const got = await pick();
    if (!got) return;
    if (typeof got === "string") return setNote(got);
    setReceipt(got);
    if (!got.image) return;
    setReading(true);
    try {
      const read = await api.readReceipt(got.name, got.data);
      if (read.utr) setReference((r) => r || read.utr!);
      else if (read.reason) setNote(read.reason);
    } catch {
      /* The reference can be typed. A failed read is not worth a sentence. */
    } finally {
      setReading(false);
    }
  };

  const openReceipt = async () => {
    if (!w.receipt) return;
    try {
      const said = await openBlob(w.receipt.name, w.receipt.mime, await fetchPayoutReceipt(w.id));
      if (said) setNote(said);
    } catch (e) {
      setNote(errorText(e));
    }
  };

  return (
    <Sheet
      visible
      onClose={busy ? () => undefined : onClose}
      locked={busy}
      title={`${w.person.fullName ?? w.payout.name} · ${fmtMoney(w.amount, w.currency)}`}
      subtitle={`Asked ${fmtDay(w.createdAt)}`}
    >
      {/* The details Accounts types into the bank. Monospaced, because that is
          what an account number is read in. */}
      <Text style={t.label}>PAY TO</Text>
      <Text style={[t.body, { marginTop: 4 }]}>{w.payout.name}</Text>
      <Text style={[{ fontFamily: fonts.mono, fontSize: 13, color: colors.muted }, { marginTop: 2 }]} selectable>
        {w.payout.method === "UPI"
          ? (w.payout.upi ?? "")
          : [w.payout.accountNumber, w.payout.ifsc].filter(Boolean).join(" · ")}
      </Text>

      {w.receipt ? (
        <View style={{ marginTop: space.lg }}>
          <Button label="Open the receipt" variant="secondary" icon="file" onPress={() => void openReceipt()} />
        </View>
      ) : null}

      {note ? <Text style={[t.small, { marginTop: space.lg, color: colors.accent }]}>{note}</Text> : null}

      {arming ? (
        <View style={{ marginTop: space.lg }}>
          <Field
            label="WHY NOT"
            value={why}
            onChangeText={setWhy}
            placeholder="Wrong details, say"
            multiline
            autoFocus
          />
          <Bar>
            <Button
              label="Not paying"
              onPress={() => refuse.mutate()}
              loading={refuse.isPending}
              disabled={why.trim().length < 3}
            />
            <Button label="Back" variant="secondary" onPress={() => setArming(false)} />
          </Bar>
          <Text style={[t.small, { marginTop: space.sm }]}>
            The amount goes back to their wallet and they are told why.
          </Text>
        </View>
      ) : (
        <View style={{ marginTop: space.lg }}>
          <Field
            label="BANK REFERENCE"
            value={reference}
            onChangeText={setReference}
            placeholder="The UTR from the transfer"
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <Text style={[t.label, { marginBottom: 6 }]}>RECEIPT</Text>
          {receipt ? (
            <Text style={[t.small, { marginBottom: space.md }]}>{receipt.name}</Text>
          ) : (
            <Text style={[t.small, { marginBottom: space.md }]}>
              A photo or a PDF of the transfer, up to 5 MB. The freelancer sees it.
            </Text>
          )}
          <Bar>
            <Button
              label={receipt?.image ? "Another photo" : "Photo"}
              variant="secondary"
              icon="image"
              loading={reading}
              onPress={() => void attach(pickPhoto)}
            />
            <Button label="File" variant="secondary" icon="clip" onPress={() => void attach(pickDocument)} />
          </Bar>
          <Field
            label="NOTE, IF ANY"
            value={memo}
            onChangeText={setMemo}
            placeholder="Optional"
            style={{ marginTop: space.lg }}
          />
          <Bar>
            <Button
              label="Mark paid"
              onPress={() => markPaid.mutate()}
              loading={markPaid.isPending}
              disabled={reference.trim().length < 4 || !receipt}
            />
            <Button label="Not paying" variant="secondary" onPress={() => setArming(true)} />
          </Bar>
          <Text style={[t.small, { marginTop: space.sm }]}>
            Marking it paid asks for the receipt, which the freelancer then sees in their wallet.
          </Text>
        </View>
      )}
    </Sheet>
  );
}

/** The board's action bar: equal halves, however many are in it. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <View style={s.bar}>
      {Children.map(children, (c) => (c ? <View style={s.grow}>{c}</View> : null))}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    marginHorizontal: space.lg,
    marginTop: space.lg,
    padding: space.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.card,
    flexDirection: "row",
    gap: space.md,
  },
  bar: { flexDirection: "row", gap: space.sm, marginTop: space.md },
  grow: { flex: 1 },
});
