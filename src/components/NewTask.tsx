import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Empty, Field, Loading, Row, Skeleton } from "./ui";
import { Chip, chipRow, Sheet, sheetInput } from "./Sheet";
import { api, errorText, type Match, type ProjectSummary } from "../lib/api";
import { useFlash } from "../lib/flash";
import { keys } from "../lib/query";
import { PRIORITIES, toInstant } from "../lib/tasks";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Workflow 16, steps 1 and 2 — giving a task out.
 *
 * Two steps, because the second one depends on the first: POST
 * /projects/:id/tasks/suggest reads the title and description for skill words
 * and ranks the project's members on what it finds. Asking who should do it
 * before the work has been described would be asking the server to rank on
 * nothing.
 *
 * What comes back is everybody, not a shortlist of matches: five rows, scores
 * that go negative, and reasons like "No matching skills (1 open task)". The
 * sheet prints the server's own reason under each name rather than a tidier
 * invention, because the honest version is the useful one — it tells you the
 * ranking is about who is free, and that nobody's skills are on file yet.
 *
 * The formula, for what the numbers mean: skills×3 + role words×2 + resume
 * mentions − open tasks×0.5. No AI call, no token cost, same answer every
 * time (skills.ts holds a fixed dictionary). */
export function NewTask({
  visible,
  onClose,
  projectId,
  projectName,
}: {
  visible: boolean;
  onClose: () => void;
  /* Both optional now. Opened from a project they arrive filled in and the
     sheet behaves exactly as it did; opened from the Tasks tab they are
     absent and the sheet asks which project first. The Tasks tab is where
     people think about work, and until this it was the one screen about
     tasks with no way to make one. */
  projectId?: string;
  projectName?: string;
}) {
  const qc = useQueryClient();
  const say = useFlash();
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);

  const pid = projectId ?? picked?.id ?? "";
  const pname = projectName ?? picked?.name ?? "";
  const asked = !projectId;          // did this sheet have to ask?

  const create = useMutation({
    mutationFn: (body: { title: string; description?: string; dueAt?: string; priority?: number; assigneeId?: string }) =>
      api.addTask(pid, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.projectTasks(pid) });
      void qc.invalidateQueries({ queryKey: keys.projects });
      void qc.invalidateQueries({ queryKey: keys.tasks });
    },
  });

  const shut = () => {
    create.reset();
    setPicked(null);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={shut}
      locked={create.isPending}
      title="Give a task"
      subtitle={pname || undefined}
    >
      {!visible ? null : !pid ? (
        <PickProject onPick={setPicked} onCancel={shut} />
      ) : (
        <Body
          key={pid}
          projectId={pid}
          steps={asked ? 3 : 2}
          busy={create.isPending}
          error={create.isError ? errorText(create.error) : null}
              onGive={(body) =>
            create.mutate(body, {
              onSuccess: (r) => {
                /* There is no delete-task endpoint, so no Undo is offered.
                   Open is the honest second action: the task that was just
                   made, with its assignee and the reason they were picked. */
                say(
                  r.task.assignee ? `Given to ${r.task.assignee.fullName}` : "Task created — nobody on it yet",
                  { action: { label: "Open", onPress: () => router.push({ pathname: "/task/[id]", params: { id: r.task.id } }) } },
                );
                shut();
              },
            })
          }
          onCancel={asked ? () => setPicked(null) : shut}
          cancelLabel={asked ? "Back" : "Cancel"}
        />
      )}
    </Sheet>
  );
}

/* Step one, when the sheet was not opened from a project.
 *
 * Only projects you manage: `manages` is the same flag that decides whether
 * the Add link is drawn on the project screen, so this list can never offer a
 * project whose own screen would refuse you. A project with nobody else in it
 * is listed and greyed with the reason rather than hidden — a project missing
 * from a list reads as a bug, a project that says why reads as an answer. */
function PickProject({
  onPick,
  onCancel,
}: {
  onPick: (p: { id: string; name: string }) => void;
  onCancel: () => void;
}) {
  const [term, setTerm] = useState("");
  const q = useQuery({ queryKey: keys.projects, queryFn: () => api.projects() });

  /* Projects you can actually give work in float to the top; the one-person
     ones stay in the list, greyed, under them. Server order would have put
     three unusable rows above the fold. */
  const mine = useMemo(() => {
    const all = (q.data?.projects ?? []).filter((p) => p.manages);
    return [...all.filter((p) => p.memberCount > 1), ...all.filter((p) => p.memberCount < 2)];
  }, [q.data]);
  const match = term.trim().toLowerCase();
  const shown = match ? mine.filter((p) => p.name.toLowerCase().includes(match)) : mine;

  return (
    <View>
      <Text style={[t.label, { marginBottom: space.md }]}>Step 1 of 3 — which project</Text>

      {mine.length > 4 ? (
        <TextInput
          value={term}
          onChangeText={setTerm}
          placeholder="Find a project…"
          placeholderTextColor={colors.dim}
          style={[sheetInput, { marginBottom: space.sm }]}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
        />
      ) : null}

      {q.isPending ? (
        <Skeleton rows={3} />
      ) : q.isError ? (
        <Text style={[t.small, { color: colors.accent }]}>{errorText(q.error)}</Text>
      ) : shown.length === 0 ? (
        <Empty
          title={match ? "Nothing by that name" : "No project to give work in"}
          body={
            match
              ? "Try part of the project's name."
              : "Tasks live inside projects, and you do not manage one yet. Ask whoever owns the project to make you a manager."
          }
        />
      ) : (
        <ScrollView style={{ maxHeight: 300 }} nestedScrollEnabled>
          {shown.map((p, i) => (
            <Pick key={p.id} p={p} first={i === 0} onPick={onPick} />
          ))}
        </ScrollView>
      )}

      <View style={{ marginTop: space.lg }}>
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

function Pick({
  p,
  first,
  onPick,
}: {
  p: ProjectSummary;
  first: boolean;
  onPick: (x: { id: string; name: string }) => void;
}) {
  /* memberCount counts you. One member is a project of one, and step three
     would have nobody to rank — so it is shown, and says so. */
  const alone = p.memberCount < 2;
  return (
    <View style={alone ? { opacity: 0.45 } : null} pointerEvents={alone ? "none" : "auto"}>
      <Row
        first={first}
        title={p.name}
        meta={
          alone
            ? "Nobody else here yet — nobody to give work to"
            : `${p.memberCount} people · ${p.tasks.open} open`
        }
        onPress={alone ? undefined : () => onPick({ id: p.id, name: p.name })}
      />
    </View>
  );
}

function Body({
  projectId,
  steps,
  busy,
  error,
  onGive,
  onCancel,
  cancelLabel,
}: {
  projectId: string;
  /* 2 when the project came with the sheet, 3 when the sheet had to ask. */
  steps: 2 | 3;
  busy: boolean;
  error: string | null;
  onGive: (body: { title: string; description?: string; dueAt?: string; priority?: number; assigneeId?: string }) => void;
  onCancel: () => void;
  cancelLabel: string;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [due, setDue] = useState("");
  const [priority, setPriority] = useState(2);
  const [chosen, setChosen] = useState<string | null>(null);

  const suggest = useMutation({
    mutationFn: () => api.suggest(projectId, { title: title.trim(), ...(about.trim() ? { description: about.trim() } : {}) }),
    onSuccess: (r) => setChosen(r.matches[0]?.id ?? null),
  });
  const matches: Match[] = suggest.data?.matches ?? [];

  const give = () => {
    const dueAt = due.trim() ? toInstant(due) : null;
    onGive({
      title: title.trim(),
      ...(about.trim() ? { description: about.trim() } : {}),
      ...(dueAt ? { dueAt } : {}),
      priority,
      ...(chosen ? { assigneeId: chosen } : {}),
    });
  };

  if (step === 1) {
    return (
      <View>
        <Text style={[t.label, { marginBottom: space.md }]}>
          Step {steps - 1} of {steps} — what needs doing
        </Text>
        <Field
          label="Title"
          value={title}
          onChangeText={setTitle}
          placeholder="Fix the login screen"
          autoCapitalize="sentences"
          autoFocus
          maxLength={200}
          editable={!busy}
        />
        <Field
          label="What is involved"
          value={about}
          onChangeText={setAbout}
          placeholder="Optional"
          autoCapitalize="sentences"
          multiline
          maxLength={4000}
          style={{ minHeight: 76 }}
          editable={!busy}
        />
        <Text style={[t.small, { marginTop: -space.sm, marginBottom: space.md }]}>
          These words are what the match is worked out from — name the tools and the thing that is broken.
        </Text>

        <View style={{ marginBottom: space.lg }}>
          <Text style={[t.label, { marginBottom: 6 }]}>Priority</Text>
          <View style={chipRow}>
            {PRIORITIES.map((p) => (
              <Chip key={p.value} small label={p.label} on={priority === p.value} onPress={() => setPriority(p.value)} />
            ))}
          </View>
        </View>

        <Field
          label="Due (YYYY-MM-DD)"
          value={due}
          onChangeText={setDue}
          placeholder="Optional"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={10}
          editable={!busy}
        />

        <View style={{ gap: space.sm }}>
          {/* A dead button with no reason beside it reads as a broken screen.
              The title field is the first thing on this step, and once the
              keyboard is up it has usually scrolled out of sight. */}
          {title.trim().length < 3 ? (
            <Text style={[t.small, { textAlign: "center" }]}>
              Give the task a title first — at least three characters.
            </Text>
          ) : null}
          <Button
            label="Next: who does it"
            disabled={title.trim().length < 3}
            onPress={() => {
              setStep(2);
              suggest.mutate();
            }}
          />
          <Button variant="quiet" label={cancelLabel} onPress={onCancel} />
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text style={[t.label, { marginBottom: space.md }]}>
        Step {steps} of {steps} — ranked by skills, role and how busy they are
      </Text>

      {suggest.isPending ? (
        <Loading />
      ) : suggest.isError ? (
        <Text style={[t.small, { color: colors.accent, marginBottom: space.md }]}>{errorText(suggest.error)}</Text>
      ) : matches.length === 0 ? (
        <Text style={[t.body, { marginBottom: space.md }]}>
          Nobody is in this project yet, so there is no one to give it to. It can still be created and handed out later.
        </Text>
      ) : (
        <ScrollView style={{ maxHeight: 260 }} nestedScrollEnabled>
          {matches.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => setChosen(m.id)}
              disabled={busy}
              style={[st.match, chosen === m.id ? st.matchOn : null]}
              accessibilityRole="radio"
              accessibilityState={{ selected: chosen === m.id }}
            >
              <Text style={[st.score, chosen === m.id ? { color: colors.accent } : null]}>
                {m.score > 0 ? m.score : m.score === 0 ? "0" : m.score}
              </Text>
              <View style={{ flex: 1 }}>
                <Text style={[t.body, chosen === m.id ? { fontFamily: fonts.bodySemi } : null]}>{m.fullName}</Text>
                <Text style={t.small}>{m.reason}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text> : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label={
            chosen
              ? `Give it to ${matches.find((m) => m.id === chosen)?.fullName ?? "them"}`
              : "Create it unassigned"
          }
          loading={busy}
          onPress={give}
        />
        <Button variant="quiet" label="Back" onPress={() => setStep(1)} />
      </View>
    </View>
  );
}

const st = {
  match: {
    flexDirection: "row" as const,
    alignItems: "flex-start" as const,
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.sm,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  matchOn: { backgroundColor: colors.wash },
  score: {
    width: 40,
    fontFamily: fonts.mono,
    fontSize: 13,
    color: colors.muted,
    fontVariant: ["tabular-nums"] as const,
  },
};
