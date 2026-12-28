import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  Skeleton,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Section,
} from "../src/components/ui";
import { api, errorText, fmtMoney, fmtTime, type UserWalletTransaction } from "../src/lib/api";
import { useRoles } from "../src/lib/auth";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, fonts, hairline, radius, space, type as t } from "../src/theme";

/* Wallet — from the "Paper · the rest" board.
 *
 * One correction to that board, which drew tokens: this is NOT the AI token
 * wallet. /user-wallets/me is a personal PAYOUT wallet, denominated in real
 * money (INR on this deployment), credited when the verification team passes a
 * proposal. Department token budgets are a different page entirely
 * (/tokens/wallets) and a different unit. Drawing one and calling it the other
 * would have shipped a screen that lies about what the number means.
 *
 * The board's "by model, this month" breakdown belongs to that other page and
 * is not invented here. */
export default function Wallet() {
  const { isFounder, isAccounts } = useRoles();
  const canSeeAll = isFounder || isAccounts;
  const [tab, setTab] = useState<"mine" | "all">("mine");
  const online = useOnline();

  const mine = useQuery({ queryKey: keys.wallet, queryFn: () => api.myWallet() });
  const all = useQuery({
    queryKey: keys.allWallets,
    queryFn: () => api.allUserWallets(),
    enabled: canSeeAll && tab === "all",
  });

  const active = tab === "mine" ? mine : all;

  return (
    <Screen>
      {/* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */}
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={
          <RefreshControl
            refreshing={active.isRefetching}
            onRefresh={() => void active.refetch()}
            tintColor={colors.accent}
          />
        }
      >
        <LargeTitle title="Wallet" kicker="Your payout balance" />

        {canSeeAll ? (
          <View style={s.tabs}>
            {(["mine", "all"] as const).map((k) => (
              <Pressable key={k} onPress={() => setTab(k)} style={[s.chip, tab === k ? s.chipOn : null]}>
                <Text style={[t.small, tab === k ? { color: colors.accentInk } : null]}>
                  {k === "mine" ? "Mine" : "Everyone"}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {tab === "mine" ? (
          mine.isPending ? (
            <Skeleton rows={5} />
          ) : mine.isError ? (
            <ErrorState message={errorText(mine.error)} {...errorParts(mine.error)} onRetry={() => void mine.refetch()} />
          ) : (
            <MyWallet data={mine.data!} />
          )
        ) : all.isPending ? (
          <Skeleton rows={5} />
        ) : all.isError ? (
          <ErrorState message={errorText(all.error)} {...errorParts(all.error)} onRetry={() => void all.refetch()} />
        ) : all.data!.wallets.length === 0 ? (
          <Empty title="No wallets yet" body="A wallet is created for each person the first time they are paid." />
        ) : (
          <Section label={`${all.data!.wallets.length} people`}>
            {all.data!.wallets.map((w, i) => (
              <Row
                key={w.id}
                first={i === 0}
                title={w.fullName}
                meta={[`@${w.loginId}`, w.designation, `${w.transactionCount} entries`].filter(Boolean).join(" · ")}
                right={
                  <View style={{ alignItems: "flex-end", gap: 4 }}>
                    <Text style={[t.h3, { fontVariant: ["tabular-nums"] }]}>
                      {fmtMoney(w.balance, w.currency)}
                    </Text>
                    {w.status === "FROZEN" ? <Pill label="Frozen" tone="warn" /> : null}
                  </View>
                }
              />
            ))}
          </Section>
        )}
      </ScrollView>
    </Screen>
  );
}

function MyWallet({
  data,
}: {
  data: { wallet: { balance: number; currency: string; status: string; updatedAt: string }; transactions: UserWalletTransaction[] };
}) {
  const { wallet, transactions } = data;
  return (
    <>
      {/* The number is the hero, as the board has it — Fraunces, large, and
          tabular so digits do not shuffle when it refreshes. */}
      <View style={s.hero}>
        <Text style={t.label}>Available balance</Text>
        <Text style={s.amount}>{fmtMoney(wallet.balance, wallet.currency)}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm }}>
          <Pill label={wallet.status === "ACTIVE" ? "Active" : "Frozen"} tone={wallet.status === "ACTIVE" ? "ok" : "warn"} />
          <Text style={t.small}>Updated {fmtTime(wallet.updatedAt)}</Text>
        </View>
      </View>

      <Section label={transactions.length ? `Ledger · ${transactions.length}` : "Ledger"}>
        {transactions.length === 0 ? (
          <Empty
            title="Nothing yet"
            body="Credits land here once the verification team passes one of your proposals."
          />
        ) : (
          transactions.map((tx, i) => (
            <Row
              key={tx.id}
              first={i === 0}
              title={tx.note ?? (tx.type === "CREDIT" ? "Credit" : "Debit")}
              meta={[tx.proposal ? `${tx.proposal.ref} · ${tx.proposal.projectName}` : null, fmtTime(tx.createdAt)]
                .filter(Boolean)
                .join(" · ")}
              right={
                <View style={{ alignItems: "flex-end", gap: 2 }}>
                  <Text
                    style={[
                      t.h3,
                      { fontVariant: ["tabular-nums"] },
                      tx.type === "CREDIT" ? { color: colors.ok } : null,
                    ]}
                  >
                    {tx.type === "CREDIT" ? "+" : "−"}
                    {fmtMoney(tx.amount, wallet.currency)}
                  </Text>
                  <Text style={t.label}>{fmtMoney(tx.balanceAfter, wallet.currency)}</Text>
                </View>
              }
            />
          ))
        )}
      </Section>
    </>
  );
}

const s = StyleSheet.create({
  tabs: { flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  chip: {
    paddingHorizontal: space.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  hero: {
    paddingHorizontal: space.lg,
    paddingVertical: space.lg,
    backgroundColor: colors.surface,
    borderTopWidth: hairline,
    borderBottomWidth: hairline,
    borderColor: colors.line,
  },
  amount: {
    fontFamily: fonts.display,
    fontSize: 40,
    lineHeight: 46,
    color: colors.ink,
    marginTop: space.sm,
    fontVariant: ["tabular-nums"],
  },
});
