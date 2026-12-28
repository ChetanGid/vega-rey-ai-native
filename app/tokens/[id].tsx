import { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import * as Haptics from "expo-haptics";
import { Button, Empty, ErrorState, errorParts, Loading, Screen, Stat } from "../../src/components/ui";
import { Sheet, sheetInput } from "../../src/components/Sheet";
import { errorText, fmtTime, type LedgerEntry } from "../../src/lib/api";
import {
  entryLabel,
  entryTone,
  fmtSigned,
  fmtTokens,
  isLow,
  useLedger,
  useWalletActions,
  useWallets,
} from "../../src/lib/tokens";
import { dayOf } from "../../src/lib/notifications";
import { colors, hairline, space, type as t } from "../../src/theme";

/* Workflow 10, steps 2 to 5 — one department's wallet.
 *
 * The board draws the summary and the ledger as two screens. They are one
 * here: the summary is six short rows, and making you tap again to see the
 * movement that produced them is a hop with nothing on the other side of it.
 * The day headings the board puts on its ledger screen are kept.
 *
 * Grant and the alert line are both hidden unless the server says canGrant —
 * measured, Priya sees her own wallet with canGrant false and granting into
 * it 404s. */
export default function TokenWallet() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const list = useWallets();
  const ledger = useLedger(id);
  const { grant, update } = useWalletActions(id);

  const [granting, setGranting] = useState(false);
  const [editing, setEditing] = useState(false);

  const w = list.wallets.find((x) => x.departmentId === id);

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: w?.departmentName ?? "Wallet",
          headerBackTitle: "Wallets",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      {list.isPending ? (
        <Loading />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
      ) : !w ? (
        <ErrorState message="That wallet is not one you can see." onRetry={() => void list.refetch()} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
          <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
            {w.companyName}
            {w.status === "FROZEN" ? " · frozen" : ""}
          </Text>

          {/* Step 5 — low. Derived from the wallet's own alert line, not a
              fixed number, and it says plainly that nothing is blocked yet. */}
          {isLow(w) ? (
            <View style={st.low}>
              <Text style={[t.label, { color: colors.warn }]}>Below its alert line</Text>
              <Text style={[t.body, { marginTop: 4 }]}>
                {fmtTokens(w.balance)} left against an alert set at {fmtTokens(w.lowBalanceAlert)}.
                Requests still run until the balance cannot cover a hold.
              </Text>
            </View>
          ) : null}

          <View style={{ borderTopWidth: hairline, borderBottomWidth: hairline, borderColor: colors.line, marginTop: space.md }}>
            <Stat first label="Balance" value={fmtTokens(w.balance)} />
            {/* Held is not spent. It has its own row because a balance can sit
                still while tokens are in flight. */}
            <Stat label="Held now" value={fmtTokens(w.held)} />
            <Stat label="Used (30 days)" value={fmtTokens(w.used30d)} />
            <Stat label="Requests (30 days)" value={fmtTokens(w.requests30d)} />
            <Stat label="Low alert at" value={fmtTokens(w.lowBalanceAlert)} />
            <Stat label="Status" value={w.status === "ACTIVE" ? "Active" : "Frozen"} />
          </View>

          {w.canGrant ? (
            <View style={{ padding: space.lg, gap: space.sm }}>
              <Button label="Grant tokens" onPress={() => setGranting(true)} />
              <Button variant="quiet" label="Change the alert line" onPress={() => setEditing(true)} />
              <Button
                variant="quiet"
                label={w.status === "ACTIVE" ? "Freeze this wallet" : "Unfreeze this wallet"}
                loading={update.isPending}
                onPress={() => update.mutate({ status: w.status === "ACTIVE" ? "FROZEN" : "ACTIVE" })}
              />
            </View>
          ) : null}

          <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm }]}>
            Every movement
          </Text>
          {ledger.isPending ? (
            <Loading />
          ) : ledger.isError ? (
            <ErrorState
              message={errorText(ledger.error)}
              {...errorParts(ledger.error)}
              onRetry={() => void ledger.refetch()}
            />
          ) : (ledger.data?.entries ?? []).length === 0 ? (
            <Empty
              title="Nothing has moved yet"
              body="Grants, holds, releases and charges all land here, each tied to the request that caused it."
            />
          ) : (
            <Entries entries={ledger.data?.entries ?? []} />
          )}
        </ScrollView>
      )}

      {/* Step 3 — grant. Two fields; the note is what the ledger shows
          forever, which is why it is worth a line of its own. */}
      <Sheet
        visible={granting}
        onClose={() => setGranting(false)}
        locked={grant.isPending}
        title="Grant tokens"
        subtitle={w ? `To ${w.departmentName}` : undefined}
      >
        {granting ? (
          <GrantBody
            busy={grant.isPending}
            error={grant.isError ? errorText(grant.error) : null}
            onGrant={(tokens, note) =>
              grant.mutate(
                { tokens, ...(note ? { note } : {}) },
                {
                  onSuccess: () => {
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                    setGranting(false);
                  },
                },
              )
            }
            onCancel={() => setGranting(false)}
          />
        ) : null}
      </Sheet>

      <Sheet
        visible={editing}
        onClose={() => setEditing(false)}
        locked={update.isPending}
        title="Change the alert line"
        subtitle={w ? `${w.departmentName} · now ${fmtTokens(w.lowBalanceAlert)}` : undefined}
      >
        {editing && w ? (
          <AlertBody
            current={w.lowBalanceAlert}
            busy={update.isPending}
            error={update.isError ? errorText(update.error) : null}
            onSave={(lowBalanceAlert) =>
              update.mutate({ lowBalanceAlert }, { onSuccess: () => setEditing(false) })
            }
            onCancel={() => setEditing(false)}
          />
        ) : null}
      </Sheet>
    </Screen>
  );
}

/* Step 4 — every movement, typed, under the day it happened. */
function Entries({ entries }: { entries: LedgerEntry[] }) {
  /* The day heading is worked out before the render rather than by carrying a
     variable through the map: React's compiler rightly refuses the latter. */
  const rows = entries.map((e, i) => {
    const day = dayOf(e.at);
    return { e, heading: i > 0 && dayOf(entries[i - 1]!.at) === day ? null : day };
  });

  return (
    <View>
      {rows.map(({ e, heading }) => {
        const tone = entryTone(e);
        return (
          <View key={e.id}>
            {heading ? (
              <Text style={[t.label, { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: 4 }]}>
                {heading}
              </Text>
            ) : null}
            <View style={st.entry}>
              <View style={{ flex: 1 }}>
                <Text style={t.body}>{entryLabel(e)}</Text>
                <Text style={[t.small, { marginTop: 2 }]}>
                  {e.entryType} · {fmtTime(e.at)}
                </Text>
              </View>
              <Text
                style={[
                  t.body,
                  { fontVariant: ["tabular-nums"], fontWeight: "600" },
                  tone === "in"
                    ? { color: colors.ok }
                    : tone === "out"
                      ? { color: colors.accent }
                      : { color: colors.dim },
                ]}
              >
                {fmtSigned(e.tokens)}
              </Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function GrantBody({
  busy,
  error,
  onGrant,
  onCancel,
}: {
  busy: boolean;
  error: string | null;
  onGrant: (tokens: number, note?: string) => void;
  onCancel: () => void;
}) {
  const [tokens, setTokens] = useState("");
  const [note, setNote] = useState("");
  /* The server takes integers of at least 1. Checking here means the button
     explains itself instead of the server doing it in red. */
  const n = Number(tokens.replace(/[^0-9]/g, ""));
  const ok = Number.isInteger(n) && n >= 1;

  return (
    <View>
      <Text style={[t.label, { marginBottom: 6 }]}>Tokens</Text>
      <TextInput
        value={tokens}
        onChangeText={setTokens}
        placeholder="200000"
        placeholderTextColor={colors.dim}
        keyboardType="number-pad"
        editable={!busy}
        style={sheetInput}
      />
      {tokens && !ok ? (
        <Text style={[t.small, { marginTop: 6 }]}>Grant at least 1 token.</Text>
      ) : ok ? (
        <Text style={[t.small, { marginTop: 6 }]}>{fmtTokens(n)} tokens</Text>
      ) : null}

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Note (optional)</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="December top-up"
        placeholderTextColor={colors.dim}
        editable={!busy}
        maxLength={300}
        style={st.note}
      />
      <Text style={[t.small, { marginTop: 6 }]}>
        This is what the ledger shows forever.
      </Text>

      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label={ok ? `Grant ${fmtTokens(n)}` : "Grant"}
          disabled={!ok}
          loading={busy}
          onPress={() => onGrant(n, note.trim() || undefined)}
        />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

function AlertBody({
  current,
  busy,
  error,
  onSave,
  onCancel,
}: {
  current: number;
  busy: boolean;
  error: string | null;
  onSave: (n: number) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(String(current));
  const n = Number(value.replace(/[^0-9]/g, ""));
  const ok = Number.isInteger(n) && n >= 0;

  return (
    <View>
      <Text style={[t.body, { marginBottom: space.md }]}>
        Below this the wallet is flagged. Nothing is blocked until the balance cannot cover a hold.
      </Text>
      <Text style={[t.label, { marginBottom: 6 }]}>Alert when the balance falls below</Text>
      <TextInput
        value={value}
        onChangeText={setValue}
        keyboardType="number-pad"
        editable={!busy}
        style={sheetInput}
      />
      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}
      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button label="Save" disabled={!ok} loading={busy} onPress={() => onSave(n)} />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

const st = {
  low: {
    marginHorizontal: space.lg,
    marginTop: space.md,
    padding: space.md,
    borderWidth: 1.5,
    borderColor: colors.warn,
  },
  entry: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    backgroundColor: colors.surface,
  },
  note: {
    borderWidth: hairline,
    borderColor: colors.line,
    padding: space.md,
    fontSize: 15,
    color: colors.ink,
  },
};
