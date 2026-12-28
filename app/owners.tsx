import { useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack } from "expo-router";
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
  Section,
  Skeleton,
} from "../src/components/ui";
import { NewOwner } from "../src/components/NewOwner";
import { errorText } from "../src/lib/api";
import { canManageOrg, ownerTypeLabel, useOwners } from "../src/lib/org";
import { useAuth } from "../src/lib/auth";
import { useOnline } from "../src/lib/useOnline";
import { colors, space, type as t } from "../src/theme";

/* Workflow 19, screens 1–3 — Owners.
 *
 * The clients who own companies. On the running server this list is empty, so
 * the screen somebody will actually see first is the empty one; it is written
 * as the main case rather than as a placeholder.
 *
 * The search goes to the server (`?q=`), not to a filter over what arrived:
 * the list is capped at 200 rows, so filtering locally would quietly search
 * only the first 200 once there are more.
 *
 * An empty list means two different things depending on who is asking, and
 * the server does not distinguish them — it returns [] to everyone it will
 * not show owners to. canManageOrg is what tells the two apart here. */
export default function Owners() {
  const { me } = useAuth();
  const online = useOnline();
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const mayAdd = canManageOrg(me);

  const list = useOwners(q);
  const owners = list.data?.owners ?? [];
  /** Only once something has been searched for does an empty answer mean "no match". */
  const searching = q.trim().length > 0;

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          /* Empty on purpose: the large title below already says it, and two stacked copies read as a stutter. The header stays for the back button. */
          title: "",
          headerBackTitle: "More",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />
      {!online ? <OfflineBar /> : null}

      <LargeTitle
        title="Owners"
        kicker="The clients who own companies"
        right={
          mayAdd ? (
            <Button label="New" icon="plus" variant="quiet" onPress={() => setAdding(true)} />
          ) : undefined
        }
      />

      {/* Shown even when the list is empty: without it there is no way to tell
          a failed search from an empty screen. */}
      {(owners.length > 0 || searching) && (
        <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
          <Field
            label=""
            value={q}
            onChangeText={setQ}
            placeholder="Search owners"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      )}

      {list.isPending ? (
        <Skeleton rows={4} />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
      ) : owners.length === 0 ? (
        searching ? (
          <Empty title="No owner by that name" body="Try part of the name instead." />
        ) : mayAdd ? (
          <Empty
            title="No owners yet"
            body="Every company can name one. Vega Rey can add them too — “add owner Acme Holdings in Fintech”."
            action={{ label: "Add the first owner", onPress: () => setAdding(true) }}
          />
        ) : (
          <Empty
            title="Not your screen"
            body="Only the Founder and ministers see the owners of companies."
          />
        )
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching}
              onRefresh={() => void list.refetch()}
              tintColor={colors.accent}
            />
          }
        >
          <Section label={owners.length === 1 ? "1 owner" : `${owners.length} owners`}>
            {owners.map((o, i) => (
              <Row
                key={o.id}
                first={i === 0}
                title={o.name}
                meta={[
                  o.industryName ?? "No industry",
                  o.country,
                  o.companies.length
                    ? o.companies.map((c) => c.name).join(", ")
                    : "No companies",
                ]
                  .filter(Boolean)
                  .join(" · ")}
                right={<Pill label={ownerTypeLabel(o.ownerType)} tone={o.ownerType === "business" ? "default" : "default"} />}
              />
            ))}
          </Section>
          <Text style={[t.small, { textAlign: "center", paddingTop: space.md, paddingHorizontal: space.lg }]}>
            An owner is named when a company is created, or added here first.
          </Text>
        </ScrollView>
      )}

      <NewOwner
        visible={adding}
        onClose={() => setAdding(false)}
        onAdded={() => void list.refetch()}
        existing={owners.map((o) => o.name)}
      />
    </Screen>
  );
}
