import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  LargeTitle,
  OfflineBar,
  Pill,
  Screen,
  Section,
  Skeleton,
} from "../src/components/ui";
import { Chip, chipRow } from "../src/components/Sheet";
import { NewCompany } from "../src/components/NewCompany";
import { errorText } from "../src/lib/api";
import { canManageOrg, useCompanies, useIndustries } from "../src/lib/org";
import { useAuth } from "../src/lib/auth";
import { useOnline } from "../src/lib/useOnline";
import { colors, hairline, space, type as t } from "../src/theme";

/* Workflow 19, screens 4–5 — every company at once.
 *
 * The Organisation screen reaches companies one industry at a time. This is
 * the other way round: all of them, with an industry chip to narrow. That is
 * the whole reason the website has both.
 *
 * On the counts. The website makes "48 departments" and "15 employees" links
 * into those lists filtered by company. The phone's own Departments and
 * People screens read me.company.id and take no company — so the counts are
 * only tappable on your own company, and are plain facts on the rest. An
 * offered link that lands on the wrong company's people would be worse than
 * no link. */
export default function Companies() {
  const { me } = useAuth();
  const online = useOnline();
  /* The website links here from one industry, naming it in the query; the
     chip below is the same filter, so it starts where the link pointed. */
  const { industry } = useLocalSearchParams<{ industry?: string }>();
  const [industryId, setIndustryId] = useState(industry ?? "");
  const [adding, setAdding] = useState(false);

  const industries = useIndustries();
  const list = useCompanies(industryId || undefined);
  const companies = list.data?.companies ?? [];
  const mayAdd = canManageOrg(me);
  const mine = me?.company.id;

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
        title="Companies"
        kicker="Each has its departments, sub-departments and people"
        right={mayAdd ? <Button label="New" icon="plus" variant="quiet" onPress={() => setAdding(true)} /> : undefined}
      />

      {/* Every industry, not only the ones with a company in them: an industry
          that is empty is a fact worth being able to look at. */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[chipRow, { paddingHorizontal: space.lg, paddingBottom: space.md }]}
      >
        <Chip label="Every industry" on={!industryId} onPress={() => setIndustryId("")} small />
        {(industries.data?.industries ?? [])
          .filter((i) => i.isActive)
          .map((i) => (
            <Chip
              key={i.id}
              label={i.name}
              on={industryId === i.id}
              onPress={() => setIndustryId(i.id)}
              small
            />
          ))}
      </ScrollView>

      {list.isPending ? (
        <Skeleton rows={3} />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
      ) : companies.length === 0 ? (
        <Empty
          title={industryId ? "No company in this industry yet" : "No companies yet"}
          body={mayAdd ? "A company sits under one industry and may name an owner." : undefined}
          {...(mayAdd ? { action: { label: "Create one", onPress: () => setAdding(true) } } : {})}
        />
      ) : (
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
          <Section label={companies.length === 1 ? "1 company" : `${companies.length} companies`}>
            {companies.map((c, i) => (
              <View key={c.id} style={[s.card, i === 0 ? null : s.rule]}>
                <View style={s.head}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={t.h3} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={[t.small, { marginTop: 2 }]} numberOfLines={1}>
                      {[c.industryName, c.ownerName ? `Owner: ${c.ownerName}` : null, c.country]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  </View>
                  {!c.isActive ? <Pill label="Retired" tone="default" /> : null}
                </View>

                <View style={s.counts}>
                  <Count
                    label={c.departmentCount === 1 ? "1 department" : `${c.departmentCount} departments`}
                    onPress={c.id === mine ? () => router.push("/org/departments") : undefined}
                  />
                  <Count
                    label={c.employeCount === 1 ? "1 person" : `${c.employeCount} people`}
                    onPress={c.id === mine ? () => router.push("/people") : undefined}
                  />
                  {c.id === mine ? <Text style={t.label}>Yours</Text> : null}
                </View>
              </View>
            ))}
          </Section>
          <Text style={[t.small, { textAlign: "center", paddingTop: space.md, paddingHorizontal: space.lg }]}>
            The counts open only for your own company — the phone&apos;s Departments and People screens read the
            company you are in.
          </Text>
        </ScrollView>
      )}

      <NewCompany
        visible={adding}
        onClose={() => setAdding(false)}
        onAdded={() => void list.refetch()}
        initialIndustryId={industryId || undefined}
      />
    </Screen>
  );
}

function Count({ label, onPress }: { label: string; onPress?: () => void }) {
  if (!onPress) return <Text style={[t.small, { color: colors.muted }]}>{label}</Text>;
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="link" accessibilityLabel={label}>
      <Text style={[t.small, { color: colors.accent, textDecorationLine: "underline" }]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface },
  rule: { borderTopWidth: hairline, borderTopColor: colors.line },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  counts: { flexDirection: "row", alignItems: "center", gap: space.lg, marginTop: space.sm },
});
