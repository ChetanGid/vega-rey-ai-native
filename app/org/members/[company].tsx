import { useMemo, useState } from "react";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  Pill,
  Row,
  Screen,
  Skeleton,
} from "../../../src/components/ui";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { OrgMemberSheet, hireStage } from "../../../src/components/Hiring";
import { CompanySheet } from "../../../src/components/CompanySheet";
import { api, errorText, type OrgMember } from "../../../src/lib/api";
import { keys } from "../../../src/lib/query";
import { colors, space, type as t } from "../../../src/theme";

/* A company's people, seat by seat.
 *
 * The org sheet lists positions, not only accounts: a seat that nobody fills
 * yet is as real a part of the company as one that somebody does, and
 * leaving it out would make a half-built company look finished. So both are
 * listed, and the status says which is which.
 *
 * The web puts this in a wide table with a column per field. A phone has no
 * room for columns, so each person is a row and the detail that matters —
 * where they sit, who they report to — is the row's second line.
 */

/** The sheet's own words, grouped into the four states worth filtering by. */
const TONE: Record<string, "ok" | "warn" | "accent" | "default"> = {
  Appointed: "ok",
  "To confirm": "warn",
  "To hire": "accent",
  Open: "accent",
  Agent: "default",
};

export default function Members() {
  /* `seat` and `department` come from a notification: the website names both
     in the org tree's query string, and without them a notification about
     one position opened a sheet of a hundred with nothing picked out. */
  const { company, seat, department } = useLocalSearchParams<{
    company: string;
    seat?: string;
    department?: string;
  }>();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  /* Whose record is open. Any row, seat or account: the sheet's seven
     columns do not fit a phone-width row, so the row carries what you scan by
     and the record carries the rest. A row that could not be opened would be
     a row whose other five columns nobody could ever read. */
  const [open, setOpen] = useState<string | null>(seat ?? null);
  /* Which department, when one is picked. Search already matches a team's
     name, but on a sheet of a hundred seats "Compliance" is a column you want
     to stand in, not a word you want to keep retyping. */
  const [dept, setDept] = useState<string | null>(department ?? null);

  const view = useQuery({
    queryKey: keys.companyMembers(company),
    queryFn: () => api.companyMembers(company),
    enabled: !!company,
  });

  const d = view.data;
  const member = d?.members.find((m) => m.id === open) ?? null;

  /* The statuses this company actually uses, with their counts. Built from
     the data rather than from a fixed list: org sheets differ, and a chip
     for a status nobody holds is a dead end. */
  const statuses = useMemo(() => {
    const seen = new Map<string, number>();
    for (const m of d?.members ?? []) if (m.status) seen.set(m.status, (seen.get(m.status) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]);
  }, [d]);

  const deptName = useMemo(() => {
    const by = new Map((d?.departments ?? []).map((x) => [x.id, x.name]));
    return (m: OrgMember) =>
      [m.departmentId ? by.get(m.departmentId) : null, m.subDepartmentId ? by.get(m.subDepartmentId) : null]
        .filter(Boolean)
        .join(" · ");
  }, [d]);

  const shown = useMemo(() => {
    const all = d?.members ?? [];
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((m) => {
      if (status && m.status !== status) return false;
      // Either column of the sheet: a sub-department's rows belong to their
      // parent too, which is how the website's dropdown reads.
      if (dept && m.departmentId !== dept && m.subDepartmentId !== dept) return false;
      if (!words.length) return true;
      const text = `${m.name ?? ""} ${m.title} ${m.status ?? ""} ${deptName(m)}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [d, q, status, dept, deptName]);

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {view.isPending ? (
        <Skeleton rows={6} />
      ) : view.isError || !d ? (
        <ErrorState message={errorText(view.error)} {...errorParts(view.error)} onRetry={() => void view.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={view.isRefetching} onRefresh={() => void view.refetch()} tintColor={colors.accent} />
          }
        >
          <LargeTitle title="Members" kicker={d.company.name.toUpperCase()} />
          <Text style={[t.small, { paddingHorizontal: space.xl }]}>
            {d.members.length} in the org sheet · {d.company.industry.name}
          </Text>
          <Text style={[t.small, { paddingHorizontal: space.xl, paddingTop: 2 }]}>
            Tap anyone for the full record — department, reporting line, level and the rest.
          </Text>

          <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
            <Field label="" value={q} onChangeText={setQ} placeholder="Search by name, title or team" autoCapitalize="none" />
          </View>

          <CompanySheet about={d.about} />

          {d.departments.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[chipRow, { flexWrap: "nowrap", paddingHorizontal: space.lg, paddingTop: space.md }]}
            >
              <Chip label="All departments" small on={dept === null} onPress={() => setDept(null)} />
              {d.departments.map((x) => (
                <Chip
                  key={x.id}
                  label={x.name}
                  small
                  on={dept === x.id}
                  onPress={() => setDept(dept === x.id ? null : x.id)}
                />
              ))}
            </ScrollView>
          ) : null}

          {statuses.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[chipRow, { flexWrap: "nowrap", paddingHorizontal: space.lg, paddingTop: space.sm }]}
            >
              <Chip label={`Everyone ${d.members.length}`} small on={status === null} onPress={() => setStatus(null)} />
              {statuses.map(([name, count]) => (
                <Chip
                  key={name}
                  label={`${name} ${count}`}
                  small
                  on={status === name}
                  onPress={() => setStatus(status === name ? null : name)}
                />
              ))}
            </ScrollView>
          ) : null}

          <View style={{ height: space.md }} />

          {shown.length ? (
            shown.map((m, i) => (
              <Row
                key={m.id}
                first={i === 0}
                /* A seat nobody holds still has a title, and that is what it
                   is called until somebody fills it. */
                title={m.isAssigned && m.name ? m.name : m.title}
                meta={m.isAssigned && m.name ? m.title : "Nobody in this seat yet"}
                /* Where they sit, how senior, and what the hiring is doing:
                   the three a list is scanned for. Who they report to and how
                   they are engaged used to be crammed on here too, and on a
                   sheet whose departments are called things like "Compliance
                   & Regulatory" that single line ran off the screen before it
                   reached them. They are in the record, one tap away, whole. */
                meta2={[deptName(m), m.level, hireStage(m)].filter(Boolean).join(" · ") || undefined}
                onPress={() => setOpen(m.id)}
                right={
                  m.status ? (
                    <Pill label={m.isAi ? "AGENT" : m.status.toUpperCase()} tone={TONE[m.status] ?? "default"} />
                  ) : undefined
                }
              />
            ))
          ) : (
            <Empty
              title="Nobody matches"
              body={status ? "Try another status, or fewer words." : "Try fewer words."}
            />
          )}
        </ScrollView>
      )}

      {d && member ? <OrgMemberSheet view={d} member={member} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}
