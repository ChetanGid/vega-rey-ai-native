import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshControl, ScrollView, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { Button, Empty, errorParts, ErrorState, Loading, OfflineBar, Pill, Row, Screen, Section, Stat } from "../../../src/components/ui";
import { useOnline } from "../../../src/lib/useOnline";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { AddPerson } from "../../../src/components/AddPerson";
import { AddDepartment } from "../../../src/components/AddDepartment";
import { CompanySheet } from "../../../src/components/CompanySheet";
import { AssignSheet } from "../../../src/components/AssignSheet";
import { api, errorText, type IndustryBreakdownTeamPerson } from "../../../src/lib/api";
import { useAuth } from "../../../src/lib/auth";
import { useBreakdown } from "../../../src/lib/orgtree";
import { keys } from "../../../src/lib/query";
import { colors, hairline, space, type as t } from "../../../src/theme";

/* Workflow 20, screens 1 and 2 — the fourth level.
 *
 * Industries → ministers → companies → *this*. The drill-down stopped at the
 * company; the payload it was already fetching carried two more arrays the
 * phone never read:
 *
 *   teams[]      one per department that has somebody in it, each with its
 *                leader, its members, and subGroups for the sub-departments
 *   positions[]  the same people cut the other way, by designation and rank
 *
 * Both come down with the company, so neither costs a request. Which is why
 * the two cuts are a chip rather than a second screen: the data for both is
 * already here.
 *
 * Measured on the running server: Vega Rey has 48 departments but **10
 * teams** — a department with nobody in it is not a team — and four of those
 * ten have a leader. The empty ones are shown rather than hidden, because a
 * department with nobody in it is the thing somebody came here to find. */
export default function CompanyScreen() {
  const online = useOnline();
  const { id, industry } = useLocalSearchParams<{ id: string; industry: string }>();
  const { me } = useAuth();

  /* The breakdown is keyed by industry, and this screen is normally opened
     from an industry, which passes it along. Opened any other way — a deep
     link, a notification, a reload on the web — that param is absent, the
     query stays disabled, and the screen span forever on a spinner under a
     header reading "Company". So when it is missing, ask the company itself
     which industry it belongs to and carry on with that. */
  const owner = useQuery({
    /* keys.people(companyId) on purpose: the People screen already fetches
       this exact call under that key, so the two share one cache entry. */
    queryKey: keys.people(id),
    queryFn: () => api.structure(id),
    enabled: !industry && !!id,
  });
  const industryId = industry || owner.data?.company.industry.id || "";
  const q = useBreakdown(industryId);
  /* The sheet summary, which the website prints on this page rather than
     behind the member list — the seat counts, the hiring waves, the costs.
     Same call the Members screen makes and under the same key, so the two
     share one cache entry: fetching it here makes Members open on data it
     already has instead of a spinner.

     The screen does not wait on it. It is a summary beside the structure,
     not the structure, and a company whose sheet nobody has written still
     has departments worth reading. */
  const sheet = useQuery({
    queryKey: keys.companyMembers(id),
    queryFn: () => api.companyMembers(id),
    enabled: !!id,
  });

  const [cut, setCut] = useState<"teams" | "positions">("teams");
  const [assigning, setAssigning] = useState<{ id: string; name: string } | null>(null);
  /* Adding to *this* company, which is not always my own: both sheets are
     told which, or they would offer my company's departments. */
  const [addingPerson, setAddingPerson] = useState(false);
  const [addingDept, setAddingDept] = useState(false);

  const company = useMemo(
    () => (q.data?.companies ?? []).find((c) => c.id === id),
    [q.data, id],
  );

  const teams = company?.teams ?? [];
  const positions = company?.positions ?? [];
  const led = teams.filter((tm) => tm.leader).length;

  return (
    <Screen>
      {!online ? <OfflineBar /> : null}
      <Stack.Screen
        options={{
          headerShown: true,
          title: company?.name ?? "Company",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            tintColor={colors.accent}
            onRefresh={() => void q.refetch()}
          />
        }
      >
        {/* isLoading, never isPending.
            A query that is turned off does not resolve — it sits in `pending`
            for the life of the screen, so `owner.isPending` is true forever
            whenever `owner` is disabled, which is every time this screen is
            opened from an industry. That is the normal way in, and it left
            the company spinning under its own name with the data already
            fetched and sitting beside it. isLoading is pending *and*
            fetching, so a disabled query reads as false, which is the
            question being asked here. */}
        {q.isLoading || owner.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : owner.isError ? (
          /* Only reachable when no industry was passed: the lookup that would
             have told us which one failed, so say that rather than claim the
             company is not in an industry we never learnt. */
          <ErrorState
            message={errorText(owner.error)}
            {...errorParts(owner.error)}
            onRetry={() => void owner.refetch()}
          />
        ) : !company ? (
          <Empty title="Not in this industry" body="The company may have moved, or the link is old." />
        ) : (
          <>
            <View style={{ borderTopWidth: hairline, borderBottomWidth: hairline, borderColor: colors.line }}>
              <Stat first label="Departments" value={String(company.departmentCount)} />
              <Stat label="People" value={String(company.employeCount)} />
              <Stat label="Teams with a leader" value={`${led} of ${teams.length}`} />
              {company.ownerName ? <Stat label="Owner" value={company.ownerName} /> : null}
            </View>

            <CompanySheet about={sheet.data?.about} />

            <Section label="Everybody on the books">
              <Row
                first
                title="Members"
                meta={
                  sheet.data
                    ? `${sheet.data.members.length} positions, filled and waiting`
                    : "Every seat, filled or waiting"
                }
                meta2="Search, filter by department or status, and open any record"
                onPress={() => router.push({ pathname: "/org/members/[company]", params: { company: id } })}
              />
            </Section>

            {company.canManage ? (
              <View style={{ flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingTop: space.md }}>
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" icon="addPerson" label="Add person" onPress={() => setAddingPerson(true)} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" icon="plus" label="Add department" onPress={() => setAddingDept(true)} />
                </View>
              </View>
            ) : null}

            <View style={[chipRow, { paddingHorizontal: space.lg, paddingTop: space.lg }]}>
              <Chip label="By team" on={cut === "teams"} onPress={() => setCut("teams")} small />
              <Chip label="By position" on={cut === "positions"} onPress={() => setCut("positions")} small />
            </View>

            {cut === "teams" ? (
              teams.length === 0 ? (
                <Empty title="No teams yet" body="A department becomes a team once somebody is in it." />
              ) : (
                teams.map((tm) => (
                  <Section
                    key={tm.departmentId}
                    label={tm.departmentName}
                    right={
                      <Text style={t.label}>
                        {tm.members.length === 1 ? "1 person" : `${tm.members.length} people`}
                      </Text>
                    }
                  >
                    {/* The leader first and marked, because "who leads this" is
                        the question the screen exists to answer. */}
                    {tm.leader ? (
                      <Row
                        first
                        highlight
                        title={tm.leader.fullName}
                        meta={`${tm.leader.designationName} · leads this team`}
                        onPress={() => router.push({ pathname: "/person/[id]", params: { id: tm.leader!.id } })}
                        right={
                          <Button
                            label="Assign"
                            variant="quiet"
                            onPress={() => setAssigning({ id: tm.leader!.id, name: tm.leader!.fullName })}
                          />
                        }
                      />
                    ) : null}

                    {tm.members.length === 0 ? (
                      <Text style={[t.small, { paddingHorizontal: space.lg, paddingVertical: space.sm }]}>
                        {tm.leader ? "Nobody under them yet." : "Nobody in this department yet."}
                      </Text>
                    ) : tm.subGroups?.length ? (
                      /* Sub-departments, when the server grouped them. People
                         directly under the department come back under a null
                         name, which reads as "and the rest". */
                      tm.subGroups.map((g, gi) => (
                        <View key={g.subDepartmentName ?? `direct-${gi}`}>
                          <Text style={[t.label, s.sub]}>{g.subDepartmentName ?? "Directly under it"}</Text>
                          {g.people.map((person, i) => (
                            <PersonRow key={person.id} person={person} first={i === 0 && gi === 0 && !tm.leader} />
                          ))}
                        </View>
                      ))
                    ) : (
                      tm.members.map((person, i) => (
                        <PersonRow key={person.id} person={person} first={i === 0 && !tm.leader} />
                      ))
                    )}
                  </Section>
                ))
              )
            ) : positions.length === 0 ? (
              <Empty title="No positions yet" body="A position appears once somebody holds it." />
            ) : (
              /* The same people, by what they are rather than where they sit.
                 Rank is what the approval rules compare, so it is on the row. */
              positions.map((pos) => (
                <Section
                  key={pos.designationId}
                  label={pos.designationName}
                  right={<Text style={t.label}>Rank {pos.rank}</Text>}
                >
                  {pos.people.map((person, i) => (
                    <Row
                      key={person.id}
                      first={i === 0}
                      title={person.fullName}
                      meta={person.primaryDepartment.name}
                      onPress={() => router.push({ pathname: "/person/[id]", params: { id: person.id } })}
                      right={
                        person.roles.length ? (
                          <Pill label={person.roles[0]!.role} tone="accent" />
                        ) : !person.isActive ? (
                          <Pill label="Inactive" tone="default" />
                        ) : undefined
                      }
                    />
                  ))}
                </Section>
              ))
            )}
          </>
        )}
      </ScrollView>

      <AssignSheet
        visible={assigning !== null}
        onClose={() => setAssigning(null)}
        personId={assigning?.id ?? ""}
        personName={assigning?.name ?? ""}
        meId={me?.id}
        onAssigned={(task) => {
          setAssigning(null);
          router.push({ pathname: "/task/[id]", params: { id: task.id } });
        }}
      />
      <AddPerson
        visible={addingPerson}
        companyId={id}
        onClose={() => setAddingPerson(false)}
        onAdded={() => {
          setAddingPerson(false);
          void q.refetch();
        }}
      />

      <AddDepartment
        visible={addingDept}
        companyId={id}
        onClose={() => setAddingDept(false)}
        onAdded={() => void q.refetch()}
      />
    </Screen>
  );
}

function PersonRow({ person, first }: { person: IndustryBreakdownTeamPerson; first: boolean }) {
  return (
    <Row
      first={first}
      title={person.fullName}
      meta={person.designationName}
      onPress={() => router.push({ pathname: "/person/[id]", params: { id: person.id } })}
      right={!person.isActive ? <Pill label="Inactive" tone="default" /> : undefined}
    />
  );
}

const s = {
  sub: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: 4,
    color: colors.dim,
  },
};
