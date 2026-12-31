import { useMemo, useState } from "react";
import { RefreshControl, SectionList, Text, TextInput, View } from "react-native";
import { router, Stack } from "expo-router";
import { Empty, errorParts, ErrorState, OfflineBar, Pill, Row, Screen, Skeleton } from "../src/components/ui";
import { useOnline } from "../src/lib/useOnline";
import { errorText, type Wallet } from "../src/lib/api";
import { fmtTokens, isLow, useWallets } from "../src/lib/tokens";
import { colors, fonts, hairline, space, type as t } from "../src/theme";

/* Workflow 10, step 1 — every department wallet.
 *
 * Yours pinned at the top, then the rest. The number on the right is the
 * balance and nothing else: held, used and the alert line are all on the
 * wallet's own screen, and six figures in a row reads as noise.
 *
 * Search filters what is already here — one request returns all forty-seven,
 * so there is nothing to ask the server for. */
export default function Tokens() {
  const online = useOnline();
  const q = useWallets();
  const [term, setTerm] = useState("");

  const match = term.trim().toLowerCase();
  const filter = useMemo(
    () => (list: Wallet[]) =>
      match
        ? list.filter(
            (w) =>
              w.departmentName.toLowerCase().includes(match) ||
              w.companyName.toLowerCase().includes(match),
          )
        : list,
    [match],
  );

  const mine = filter(q.mine);
  const others = filter(q.others);

  /* Department id → its name, so a sub-department wallet can name its
     parent. The web prints "Engineering › Platform" and the phone printed
     "Platform" alone, which reads as a top-level department when two
     companies both have one. Built from the list that is already loaded —
     no extra request. */
  const names = useMemo(
    () => new Map(q.wallets.map((w) => [w.departmentId, w.departmentName])),
    [q.wallets],
  );

  const sections = useMemo(
    () =>
      [
        { title: "Mine", data: mine },
        { title: `All departments · ${q.others.length}`, data: others },
      ]
        .filter((sec) => sec.data.length > 0)
        /* Whether to print the company name is a property of the group, not
           of a row: it earns its place only where the group spans more than
           one company. */
        .map((sec) => ({ ...sec, manyCompanies: new Set(sec.data.map((w) => w.companyName)).size > 1 })),
    [mine, others, q.others.length],
  );

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Wallets",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
        Each department has a wallet. Vega Rey holds tokens while it answers, then charges what it
        used.
      </Text>

      {q.wallets.length > 8 ? (
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
          <TextInput
            value={term}
            onChangeText={setTerm}
            placeholder="Find a department…"
            placeholderTextColor={colors.dim}
            autoCapitalize="none"
            style={search}
          />
        </View>
      ) : null}

      {q.isPending ? (
        <Skeleton rows={6} />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : mine.length + others.length === 0 ? (
        <Empty
          title={match ? "No department by that name" : "No wallets to show"}
          body={
            match
              ? "The search reads the department and the company, nothing else."
              : "Token wallets belong to departments. Yours appears here once you are in one."
          }
        />
      ) : (
        /* 48 rows, two groups. A SectionList gives the same two headings and
           renders only the window, where the ScrollView over .map() built
           every row on every render. */
        <SectionList
          sections={sections}
          keyExtractor={(w) => w.walletId}
          stickySectionHeadersEnabled={false}
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} tintColor={colors.accent} onRefresh={() => void q.refetch()} />
          }
          renderSectionHeader={({ section }) => (
            <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
              {section.title}
            </Text>
          )}
          renderItem={({ item, index, section }) => (
            <WalletRow w={item} first={index === 0} manyCompanies={section.manyCompanies} parent={item.parentId ? (names.get(item.parentId) ?? null) : null} />
          )}
          windowSize={9}
          initialNumToRender={14}
        />
      )}
    </Screen>
  );
}

/* The company name sat on all 47 rows, identical on every one — noise that
   pushed the only useful meta (what the wallet has spent) out of sight. It
   earns its place only when the group actually spans more than one company,
   which is a property of the group, so it is worked out once per section
   rather than once per row. */
function WalletRow({
  w,
  first,
  manyCompanies,
  parent,
}: {
  w: Wallet;
  first: boolean;
  manyCompanies: boolean;
  /** The department this one sits under, when it sits under one. */
  parent: string | null;
}) {
  return (
    <Row
      first={first}
      title={parent ? `${parent} \u203a ${w.departmentName}` : w.departmentName}
      meta={[
        w.mine ? "Yours" : null,
        manyCompanies ? w.companyName : null,
        w.used30d ? `${fmtTokens(w.used30d)} used in 30 days` : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      onPress={() => router.push({ pathname: "/tokens/[id]", params: { id: w.departmentId } })}
      right={
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Text style={[t.body, { fontVariant: ["tabular-nums"] }]}>{fmtTokens(w.balance)}</Text>
          {w.status === "FROZEN" ? (
            <Pill label="Frozen" tone="default" />
          ) : isLow(w) ? (
            <Pill label="Low" tone="warn" />
          ) : null}
        </View>
      }
    />
  );
}

const search = {
  borderWidth: hairline,
  borderColor: colors.line,
  backgroundColor: colors.surface,
  paddingHorizontal: space.md,
  paddingVertical: 10,
  fontFamily: fonts.body,
  fontSize: 15,
  color: colors.ink,
};
