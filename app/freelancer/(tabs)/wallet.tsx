import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Section,
  Skeleton,
} from "../../../src/components/ui";
import { Sheet } from "../../../src/components/Sheet";
import { PayoutSheet } from "../../../src/components/PayoutSheet";
import { api, errorText, fetchMyPayoutReceipt, fmtDay, fmtMoney, type MyWithdrawal } from "../../../src/lib/api";
import { openBlob } from "../../../src/lib/attach";
import { useFlash } from "../../../src/lib/flash";
import { keys } from "../../../src/lib/query";
import { useOnline } from "../../../src/lib/useOnline";
import { colors, fonts, space, type as t } from "../../../src/theme";

/* The wallet.
 *
 * Never gated on approval, and deliberately so — the server leaves it open
 * even to a stopped account, because money already earned is not a privilege
 * that can be withdrawn. This screen inherits that: it is the one tab that
 * works no matter what a leader has decided.
 *
 * Payout details are shown masked, as the server sends them (last four digits
 * only). Setting them needs a code to your email or mobile, which is two more
 * screens and is not here yet — so the button says where to go rather than
 * opening something half-built. */

const TONE: Record<string, "default" | "accent" | "ok" | "warn"> = {
  REQUESTED: "warn",
  PAID: "ok",
  REJECTED: "default",
  CANCELLED: "default",
};

export default function WalletScreen() {
  const online = useOnline();
  const qc = useQueryClient();
  const say = useFlash();

  const [asking, setAsking] = useState(false);
  const [amount, setAmount] = useState("");
  const [payout, setPayout] = useState(false);

  const q = useQuery({ queryKey: keys.myWallet, queryFn: () => api.freelancerWallet().then((r) => r.wallet) });
  const w = q.data;

  const refresh = () => void qc.invalidateQueries({ queryKey: keys.myWallet });

  /* The proof the money left: the same image Accounts uploaded when they
     marked it paid. Worth its own tap — a reference number is a claim, a
     receipt is the thing itself. */
  const receipt = async (x: MyWithdrawal) => {
    try {
      const said = await openBlob(
        x.receipt?.name ?? "receipt",
        x.receipt?.mime ?? "application/octet-stream",
        await fetchMyPayoutReceipt(x.id),
      );
      if (said) say(said);
    } catch (e) {
      say(errorText(e, "That receipt could not be opened."));
    }
  };

  const withdraw = useMutation({
    // Two decimals, like the web: paise are real but a third one is a typo the
    // server would refuse.
    mutationFn: () => api.freelancerWithdraw(Math.round(Number(amount) * 100) / 100),
    onSuccess: () => {
      say("Withdrawal requested");
      setAsking(false);
      setAmount("");
      refresh();
    },
    onError: (e) => say(errorText(e, "That withdrawal did not go through.")),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => api.freelancerCancelWithdrawal(id),
    onSuccess: () => {
      say("Withdrawal cancelled");
      refresh();
    },
    onError: (e) => say(errorText(e, "That did not go through.")),
  });

  if (q.isPending) return <Screen><LargeTitle title="Wallet" kicker="WHAT YOU HAVE EARNED" /><Skeleton /></Screen>;
  if (q.isError || !w) {
    return (
      <Screen>
        <LargeTitle title="Wallet" kicker="WHAT YOU HAVE EARNED" />
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      </Screen>
    );
  }

  const pending = w.withdrawals.find((x) => x.status === "REQUESTED") ?? null;
  const held = w.payout?.holdUntil && new Date(w.payout.holdUntil) > new Date() ? w.payout.holdUntil : null;
  const canAsk = !!w.payout && !held && !pending && w.balance >= w.minWithdrawal;

  /* Why the button is off, in the server's own terms. One reason at a time,
     in the order someone would fix them. */
  const blocked = !w.payout
    ? "Add where the money should go first."
    : held
      ? `Your payout details changed. Withdrawals open again on ${fmtDay(held)}.`
      : pending
        ? "You already have a withdrawal waiting."
        : w.balance < w.minWithdrawal
          ? `The least you can withdraw is ${fmtMoney(w.minWithdrawal, w.currency)}.`
          : null;

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
      >
        <LargeTitle title="Wallet" kicker="WHAT YOU HAVE EARNED" />

        <View style={{ paddingHorizontal: space.xl }}>
          <Text style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 40, color: colors.ink }}>
            {fmtMoney(w.balance, w.currency)}
          </Text>
          <Text style={[t.small, { marginTop: 2 }]}>Yours to withdraw</Text>

          <View style={{ marginTop: space.lg }}>
            <Button label="Withdraw" disabled={!canAsk} onPress={() => setAsking(true)} />
            {blocked ? <Text style={[t.small, { marginTop: space.sm }]}>{blocked}</Text> : null}
          </View>
        </View>

        <Section
          label="WHERE THE MONEY GOES"
          right={
            <Button
              variant="quiet"
              label={w.payout ? "Change" : "Add"}
              onPress={() => setPayout(true)}
            />
          }
        >
          {w.payout ? (
            <Row
              first
              title={w.payout.upi ?? `${w.payout.name} ···${w.payout.account ?? ""}`}
              meta={[w.payout.method, w.payout.ifsc ?? null, w.payout.updatedAt ? `set ${fmtDay(w.payout.updatedAt)}` : null]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : (
            <Row first title="Nothing set" meta="Add a bank account or UPI ID before you withdraw" />
          )}
        </Section>
        <Text style={[t.small, { paddingHorizontal: space.xl, paddingTop: space.sm }]}>
          Stored encrypted. Saving it needs a code sent to your email or mobile; changing it pauses withdrawals for a
          day.
        </Text>

        {w.withdrawals.length ? (
          <Section label="WITHDRAWALS">
            {w.withdrawals.map((x, i) => (
              <Withdrawal
                key={x.id}
                x={x}
                first={i === 0}
                currency={w.currency}
                onReceipt={x.hasReceipt ? () => void receipt(x) : undefined}
                onCancel={x.status === "REQUESTED" ? () => cancel.mutate(x.id) : undefined}
              />
            ))}
          </Section>
        ) : null}

        <Section label="EVERY MOVEMENT">
          {w.transactions.length ? (
            w.transactions.map((x, i) => (
              <Row
                key={x.id}
                first={i === 0}
                title={`${x.amount < 0 ? "−" : "+"}${fmtMoney(Math.abs(x.amount), w.currency)}`}
                meta={x.ticket?.title ?? x.note ?? x.type.replace(/_/g, " ").toLowerCase()}
                meta2={`${fmtDay(x.createdAt)} · left ${fmtMoney(x.balanceAfter, w.currency)}`}
              />
            ))
          ) : (
            <Row first title="Nothing yet" meta="Work you are paid for lands here" />
          )}
        </Section>
      </ScrollView>

      {asking ? (
        <Sheet
          visible
          onClose={withdraw.isPending ? () => undefined : () => setAsking(false)}
          locked={withdraw.isPending}
          title="Withdraw"
          subtitle={`${fmtMoney(w.balance, w.currency)} available`}
        >
          <Text style={[t.small, { marginBottom: space.lg }]}>
            It goes to {w.payout?.upi ?? `···${w.payout?.account ?? ""}`}. Someone has to pay it out by hand, so it is
            not instant.
          </Text>
          <Field
            label="HOW MUCH"
            value={amount}
            onChangeText={setAmount}
            keyboardType="decimal-pad"
            autoFocus
            placeholder={String(w.minWithdrawal)}
          />
          <Button
            label="Request it"
            loading={withdraw.isPending}
            disabled={!(Number(amount) >= w.minWithdrawal && Number(amount) <= w.balance)}
            onPress={() => withdraw.mutate()}
          />
          <View style={{ height: space.sm }} />
          <Button
            variant="quiet"
            label="All of it"
            disabled={withdraw.isPending}
            onPress={() => setAmount(String(w.balance))}
          />
        </Sheet>
      ) : null}

      <PayoutSheet
        wallet={w}
        visible={payout}
        onClose={() => setPayout(false)}
        onSaved={(fresh) => {
          qc.setQueryData(keys.myWallet, fresh);
          setPayout(false);
          say("Saved. Withdrawals are paused for a day.");
          refresh();
        }}
      />
    </Screen>
  );
}

function Withdrawal({
  x,
  first,
  currency,
  onCancel,
  onReceipt,
}: {
  x: MyWithdrawal;
  first: boolean;
  currency: string;
  onCancel?: () => void;
  onReceipt?: () => void;
}) {
  return (
    <Row
      first={first}
      title={fmtMoney(x.amount, currency)}
      meta={[x.reference ? `ref ${x.reference}` : null, x.note, fmtDay(x.processedAt ?? x.createdAt)]
        .filter(Boolean)
        .join(" · ")}
      meta2={onReceipt ? "Tap to see the receipt" : undefined}
      right={<Pill label={x.status} tone={TONE[x.status] ?? "default"} />}
      /* A receipt to show beats a cancel to offer: one is only on a request
         still waiting, the other only on money already sent, so the two never
         want the same row. */
      onPress={onReceipt ?? onCancel}
    />
  );
}
