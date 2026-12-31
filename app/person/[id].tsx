import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  ErrorState,
  errorParts,
  LargeTitle,
  Loading,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Section,
} from "../../src/components/ui";
import { AskSheet } from "../../src/components/AskSheet";
import { RoleSheet } from "../../src/components/RoleSheet";
import { AssignSheet } from "../../src/components/AssignSheet";
import { ProfilePanel } from "../../src/components/ProfilePanel";
import { HiringRecordPanel } from "../../src/components/HiringRecordPanel";
import { EditRecord } from "../../src/components/EditRecord";
import { api, errorText, fmtDay, fmtMoney, fmtTime, OPEN_STATUSES, plainTitle } from "../../src/lib/api";
import { useProjectsOf } from "../../src/lib/assign";
import { useAuth, useRoles } from "../../src/lib/auth";
import { roleLabel, usePeopleActions } from "../../src/lib/org";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { colors, hairline, space, type as t } from "../../src/theme";

/* Person - one colleague. Workflow 2, step 2.
 *
 * Both of the board's buttons work, each by a route the board does not draw:
 *
 * 1. "Message" is not person-to-person messaging, which Vega Rey does not
 *    have. It opens the composer on the Vega Rey Assistant with "@name"
 *    already typed - the one choice GET /models reports as mentions:true -
 *    which is how a question reaches a colleague here. The button says
 *    "Ask them" rather than "Message" so it does not promise a chat thread.
 * 2. "Assign a task" needs a project and a membership; see assign.ts.
 *
 * "Allocated to" and "Open asks" are both real, the first joined on the client
 * (useProjectsOf) and the second from /requests?assigneeId=&open=true.
 *
 * The private block is deliberate. /org/employe/:id/details carries salary and
 * full bank details; the account number is shown masked and the tax id and UPI
 * handle are not rendered at all. A phone is lost and shoulder-surfed far more
 * often than a desktop. */
export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [showPrivate, setShowPrivate] = useState(false);
  const [ask, setAsk] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [givingRole, setGivingRole] = useState(false);
  /* Workflow 20. The record is read-only on this screen; writing it is a
     deliberate act behind the Edit row, which is also where the fields this
     screen will not render — the tax id and the UPI handle — become
     visible. Idle shoulder-surfing and typing into a form are different
     risks. */
  const [editing, setEditing] = useState(false);
  const online = useOnline();
  const { me } = useAuth();
  const { pages } = useRoles();
  const { removeRole, setActive } = usePeopleActions();

  const projects = useProjectsOf(id);
  /* What is already on this person's plate, so the load is visible before
     anything is added to it.
     status=pending is the open group, not the single PENDING status
     (requests.service.ts maps it to OPEN_STATUSES). This asked for open=true
     until a 400 on a sibling screen showed /requests has no such parameter:
     the validator dropped it and the call returned every request the person
     had ever been given, which is why a COMPLETED row sat in a list of open
     work. The client-side guard below stays as a belt to the braces.
     The board labels this section "Open asks" and draws a question in it; in
     practice almost every request addressed to a person has requestType TASK,
     so "Waiting on them" is what it actually is. */
  const asks = useQuery({
    queryKey: keys.requests({ assigneeId: id, status: "pending" }),
    queryFn: () => api.requests({ assigneeId: id, status: "pending" }),
    enabled: !!id,
  });
  const waiting = (asks.data?.requests ?? []).filter((r) => OPEN_STATUSES.includes(r.status));

  const q = useQuery({
    queryKey: keys.person(id),
    queryFn: () => api.employeeDetails(id),
    enabled: !!id,
  });

  const d = q.data;
  const p = d?.employee;

  return (
    <Screen>
      <Stack.Screen
        options={{ headerShown: true, title: p?.fullName ?? "Person", headerBackTitle: "Back" }}
      />
      {!online ? <OfflineBar /> : null}

      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : !d || !p ? (
        <ErrorState message="That person could not be loaded." onRetry={() => void q.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />
          }
        >
          <LargeTitle
            title={p.fullName}
            kicker={[p.designation.name, p.primaryDepartment?.name, p.companyName].filter(Boolean).join(" · ")}
          />

          {!p.isActive ? (
            <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
              <Pill label="Inactive" tone="warn" />
            </View>
          ) : null}

          {p.isActive && p.id !== me?.id ? (
            <View style={{ flexDirection: "row", gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.lg }}>
              <View style={{ flex: 1 }}>
                <Button label="Ask them" icon="send" onPress={() => setAsk(`@${p.loginId} `)} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="Assign a task" variant="secondary" onPress={() => setAssigning(true)} />
              </View>
            </View>
          ) : null}

          <ProfilePanel employeId={id} fullName={p.fullName} />

          <HiringRecordPanel hire={d.hire} />

          {projects.rows.length ? (
            <Section label="In these projects">
              {projects.rows.map((pr, i) => (
                <Row
                  key={pr.id}
                  first={i === 0}
                  title={pr.name}
                  meta={[pr.role, pr.openTasks ? `${pr.openTasks} open` : "nothing open"].filter(Boolean).join(" \u00b7 ")}
                  onPress={() => router.push({ pathname: "/project/[id]", params: { id: pr.id } })}
                />
              ))}
            </Section>
          ) : null}

          {waiting.length ? (
            <Section label={`Waiting on them \u00b7 ${waiting.length}`}>
              {waiting.slice(0, 5).map((r, i) => (
                <Row
                  key={r.id}
                  first={i === 0}
                  title={plainTitle(r.description)}
                  meta={[r.ref, r.asker?.fullName, fmtDay(r.sentAt)].filter(Boolean).join(" \u00b7 ")}
                  right={<Pill label={r.statusLabel} tone={r.status === "FAILED" ? "warn" : "accent"} />}
                  onPress={() => router.push({ pathname: "/request/[id]", params: { id: r.id } })}
                />
              ))}
            </Section>
          ) : null}

          <Section
            label="Details"
            right={
              d.canEdit ? (
                <Button label="Edit" variant="quiet" onPress={() => setEditing(true)} />
              ) : undefined
            }
          >
            <Fact first label="Login" value={`@${p.loginId}`} />
            <Fact label="Email" value={p.email} />
            <Fact label="Phone" value={p.phone} />
            <Fact label="Joined" value={d.profile.joiningDate ? fmtDay(d.profile.joiningDate) : null} />
            <Fact label="Address" value={d.profile.address} />
            <Fact label="Emergency contact" value={d.profile.emergencyContact} />
            <Fact label="Last seen" value={p.lastSeenAt ? fmtTime(p.lastSeenAt) : "Never"} />
          </Section>

          {/* A note somebody left about this person. Shown to anyone who can
              see the record, because that is who it was written for. */}
          {d.profile.notes ? (
            <Section label="Notes">
              <Text style={[t.body, { paddingHorizontal: space.lg, paddingBottom: space.md }]}>
                {d.profile.notes}
              </Text>
            </Section>
          ) : null}

          {p.departments.length ? (
            <Section label="Departments">
              {p.departments.map((dept, i) => (
                <Row
                  key={dept.id}
                  first={i === 0}
                  title={dept.name}
                  right={dept.isHead ? <Pill label="Head" tone="accent" /> : undefined}
                />
              ))}
            </Section>
          ) : null}

          {/* Workflow 12, step 5. Roles are the only thing on this screen
              that changes what somebody can do, so they are also the only
              thing you can edit here — and only if the server would let you.
              Tapping a role takes it away; there is nothing else it could
              mean, and a confirm for a reversible grant is noise. */}
          {p.roles.length || pages?.manageOrganization ? (
            <Section label="Roles">
              {p.roles.map((r, i) => (
                <Row
                  key={r.id}
                  first={i === 0}
                  title={roleLabel(r.role)}
                  meta={[r.scopeName, r.scopeType.toLowerCase()].filter(Boolean).join(" · ")}
                  onPress={
                    pages?.manageOrganization
                      ? () => removeRole.mutate({ id: p.id, scopeId: r.id })
                      : undefined
                  }
                  right={
                    pages?.manageOrganization ? (
                      <Text style={[t.small, { color: colors.accent }]}>Take away</Text>
                    ) : undefined
                  }
                />
              ))}
              {pages?.manageOrganization ? (
                <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
                  <Button label="Give a role" variant="secondary" onPress={() => setGivingRole(true)} />
                  {removeRole.isError ? (
                    <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
                      {errorText(removeRole.error)}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {!p.roles.length ? (
                <Text style={[t.small, { paddingHorizontal: space.lg, paddingTop: space.sm }]}>
                  No extra roles. Their designation still sets their rank.
                </Text>
              ) : null}
            </Section>
          ) : null}

          {/* Deactivating keeps the person and their history; the server has
              no delete, which is why inactive people stay in the list. */}
          {pages?.manageOrganization && p.id !== me?.id ? (
            <Section label="Access">
              <View style={{ paddingHorizontal: space.lg }}>
                <Button
                  label={p.isActive ? "Deactivate this person" : "Let them back in"}
                  variant="secondary"
                  loading={setActive.isPending}
                  onPress={() => setActive.mutate({ id: p.id, isActive: !p.isActive })}
                />
                <Text style={[t.small, { marginTop: space.sm }]}>
                  {p.isActive
                    ? "They cannot sign in. Everything they did stays, and they stay in the list, marked."
                    : "They will be able to sign in again with the same login."}
                </Text>
                {setActive.isError ? (
                  <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
                    {errorText(setActive.error)}
                  </Text>
                ) : null}
              </View>
            </Section>
          ) : null}

          {d.profile.skills.length ? (
            <Section label="Skills">
              <View style={s.chips}>
                {d.profile.skills.map((skill) => (
                  <Pill key={skill} label={skill} />
                ))}
              </View>
            </Section>
          ) : null}

          {d.wallet ? (
            <Section label="Wallet">
              <Fact
                first
                label="Balance"
                value={fmtMoney(d.wallet.balance, d.wallet.currency)}
              />
              {d.wallet.transactions.slice(0, 5).map((tx) => (
                <Row
                  key={tx.id}
                  title={tx.description || tx.type}
                  meta={fmtTime(tx.createdAt)}
                  right={
                    <Text style={[t.h3, { fontVariant: ["tabular-nums"] }]}>
                      {fmtMoney(tx.amount, d.wallet!.currency)}
                    </Text>
                  }
                />
              ))}
            </Section>
          ) : null}

          {d.canSeePrivate ? (
            <Section label="Private">
              {!showPrivate ? (
                <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}>
                  <Text style={[t.small, { marginBottom: space.md }]}>
                    Pay and bank details. Hidden until you ask for them.
                  </Text>
                  <Button label="Show private details" variant="secondary" onPress={() => setShowPrivate(true)} />
                </View>
              ) : (
                <>
                  <Fact
                    first
                    label="Salary"
                    value={
                      d.profile.salary != null
                        ? fmtMoney(d.profile.salary, d.profile.salaryCurrency ?? "INR")
                        : null
                    }
                  />
                  <Fact label="Account holder" value={d.profile.bankAccountHolder} />
                  <Fact label="Bank" value={d.profile.bankName} />
                  <Fact label="Account" value={mask(d.profile.bankAccountNumber)} />
                  <Fact label="IFSC or SWIFT" value={d.profile.bankIfscOrSwift} />
                  <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
                    <Text style={t.small}>
                      {d.profile.panOrTaxId || d.profile.upiId
                        ? "A tax id and a UPI handle are on file. Neither is drawn on a phone — open Edit to see or change them."
                        : "The tax id and the UPI handle are never drawn on a phone. Both can be filled in from Edit."}
                    </Text>
                  </View>
                </>
              )}
            </Section>
          ) : null}
        </ScrollView>
      )}

      {d ? <EditRecord visible={editing} onClose={() => setEditing(false)} details={d} employeId={id} /> : null}

      <AskSheet
        visible={ask !== null}
        initialText={ask ?? ""}
        onClose={() => setAsk(null)}
        onSent={(sent) => {
          setAsk(null);
          router.push({
            pathname: "/(tabs)/requests",
            params: { sent: sent.requestId, conv: sent.conversationId, ref: sent.ref },
          });
        }}
      />

      {p ? (
        <>
          <AssignSheet
          visible={assigning}
          personId={p.id}
          personName={p.fullName}
          meId={me?.id}
          onClose={() => setAssigning(false)}
          onAssigned={(task) => {
            setAssigning(false);
            router.push({ pathname: "/(tabs)/tasks", params: { gave: task.id } });
          }}
        />

          <RoleSheet
            visible={givingRole}
            onClose={() => setGivingRole(false)}
            personId={p.id}
            personName={p.fullName}
          />
        </>
      ) : null}

    </Screen>
  );
}

/** Last four digits only. An account number is not something a phone screen needs. */
const mask = (n: string | null) => (n ? `•••• ${n.slice(-4)}` : null);

function Fact({ label, value, first }: { label: string; value: string | null | undefined; first?: boolean }) {
  return (
    <View style={[s.fact, first ? null : { borderTopWidth: hairline, borderTopColor: colors.line }]}>
      <Text style={t.small}>{label}</Text>
      <Text style={[t.body, { flex: 1, textAlign: "right" }]} numberOfLines={2}>
        {value ?? "—"}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  fact: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
});
