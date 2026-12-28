import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  Empty,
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
import { AddMembers } from "../../src/components/AddMembers";
import { MemberSheet } from "../../src/components/MemberSheet";
import { NewTask } from "../../src/components/NewTask";
import { api, errorText, fmtDay, type ProjectMember } from "../../src/lib/api";
import { keys } from "../../src/lib/query";
import { useOnline } from "../../src/lib/useOnline";
import { colors, fonts, hairline, radius, space, type as t } from "../../src/theme";

/* Project.
 *
 * The board draws milestones, a budget in pounds and a token figure. None of
 * the three exist: GET /projects/:id returns name, description, owner, my role
 * and members, and GET /projects/:id/tasks returns the work. There is no
 * milestone table and no budget column anywhere in the schema.
 *
 * So progress is computed honestly — done over total tasks, the same figure
 * the list screen shows — and the sections below are the ones the data can
 * actually fill. Milestones and spend need backend work before they can be
 * drawn, not a front-end pass. */
export default function ProjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const online = useOnline();
  const [addOpen, setAddOpen] = useState(false);
  const [picked, setPicked] = useState<ProjectMember | null>(null);
  const [taskOpen, setTaskOpen] = useState(false);

  const project = useQuery({ queryKey: keys.project(id), queryFn: () => api.project(id), enabled: !!id });
  const tasks = useQuery({ queryKey: keys.projectTasks(id), queryFn: () => api.projectTasks(id), enabled: !!id });

  const p = project.data?.project;
  const rows = tasks.data?.tasks ?? [];
  const done = rows.filter((r) => r.completedAt).length;
  const pct = rows.length ? Math.round((done / rows.length) * 100) : null;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: p?.name ?? "Project", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}

      {project.isPending ? (
        <Loading />
      ) : project.isError ? (
        <ErrorState message={errorText(project.error)} {...errorParts(project.error)} onRetry={() => void project.refetch()} />
      ) : !p ? (
        <ErrorState message="That project could not be loaded." onRetry={() => void project.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl
              refreshing={project.isRefetching}
              onRefresh={() => {
                void project.refetch();
                void tasks.refetch();
              }}
              tintColor={colors.accent}
            />
          }
        >
          <LargeTitle
            title={p.name}
            kicker={[p.owner.fullName, p.myRole, fmtDay(p.createdAt)].filter(Boolean).join(" · ")}
          />

          {p.description ? (
            <View style={{ paddingHorizontal: space.lg, paddingBottom: space.lg }}>
              <Text style={t.body}>{p.description}</Text>
            </View>
          ) : null}

          {pct != null ? (
            <View style={s.progressWrap}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
                <Text style={t.label}>Progress</Text>
                <Text style={[t.h2, { fontVariant: ["tabular-nums"] }]}>{pct}%</Text>
              </View>
              <View style={s.track}>
                <View style={[s.fill, { width: `${pct}%` }]} />
              </View>
              <Text style={[t.small, { marginTop: space.sm }]}>
                {done} of {rows.length} tasks done
              </Text>
            </View>
          ) : null}

          <Section
            label={`Team · ${p.members.length}`}
            right={
              p.manages ? (
                <Pressable
                  onPress={() => setAddOpen(true)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Add people"
                >
                  <Text style={[t.small, { color: colors.accent, fontFamily: fonts.bodySemi }]}>Add</Text>
                </Pressable>
              ) : undefined
            }
          >
            {p.members.length === 0 ? (
              <Empty
                title="Nobody else yet"
                body="Tap Add to bring colleagues in. Until then there is nobody to give work to."
                {...(p.manages ? { action: { label: "Add people", onPress: () => setAddOpen(true) } } : {})}
              />
            ) : (
              /* Tapping a member you manage opens the role sheet, which offers
                 their profile as its second button; tapping anybody else goes
                 straight there. The owner is never editable, so their row keeps
                 the plain behaviour. */
              p.members.map((m, i) => (
                <Row
                  key={m.id}
                  first={i === 0}
                  title={m.fullName}
                  meta={[m.designation, m.departments.join(", "), `${m.openTasks} open`]
                    .filter(Boolean)
                    .join(" · ")}
                  right={<Pill label={m.role} tone={m.roleKey === "OWNER" ? "accent" : "default"} />}
                  onPress={() =>
                    p.manages && m.roleKey !== "OWNER"
                      ? setPicked(m)
                      : router.push({ pathname: "/person/[id]", params: { id: m.id } })
                  }
                />
              ))
            )}
          </Section>

          <Section
            label={rows.length ? `Tasks · ${rows.length}` : "Tasks"}
            right={
              p.manages ? (
                <Pressable
                  onPress={() => setTaskOpen(true)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Give a task"
                >
                  <Text style={[t.small, { color: colors.accent, fontFamily: fonts.bodySemi }]}>Add</Text>
                </Pressable>
              ) : undefined
            }
          >
            {tasks.isPending ? (
              <Loading />
            ) : tasks.isError ? (
              <ErrorState message={errorText(tasks.error)} {...errorParts(tasks.error)} onRetry={() => void tasks.refetch()} />
            ) : rows.length === 0 ? (
              <Empty
                title="No tasks"
                body="Work added to this project appears here."
                {...(p.manages && p.members.length > 1
                  ? { action: { label: "Give the first one", onPress: () => setTaskOpen(true) } }
                  : {})}
              />
            ) : (
              rows.map((task, i) => (
                <Row
                  key={task.id}
                  first={i === 0}
                  title={task.title}
                  meta={[task.assignee?.fullName, fmtDay(task.dueAt)].filter(Boolean).join(" · ")}
                  right={<Pill label={task.statusLabel} tone={task.completedAt ? "ok" : "default"} />}
                  onPress={() => router.push({ pathname: "/task/[id]", params: { id: task.id } })}
                />
              ))
            )}
          </Section>
        </ScrollView>
      )}

      <AddMembers visible={addOpen} onClose={() => setAddOpen(false)} projectId={id} />
      <NewTask visible={taskOpen} onClose={() => setTaskOpen(false)} projectId={id} projectName={p?.name ?? ""} />
      <MemberSheet
        visible={!!picked}
        onClose={() => setPicked(null)}
        projectId={id}
        member={picked}
        onOpenProfile={(pid) => router.push({ pathname: "/person/[id]", params: { id: pid } })}
      />
    </Screen>
  );
}

const s = StyleSheet.create({
  progressWrap: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: hairline,
    borderBottomWidth: hairline,
    borderColor: colors.line,
  },
  track: { height: 4, backgroundColor: colors.wash, borderRadius: radius.pill, marginTop: space.md, overflow: "hidden" },
  fill: { height: 4, backgroundColor: colors.accent, borderRadius: radius.pill },
});
