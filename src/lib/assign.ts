import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ProjectSummary, type TaskDetail } from "./api";
import { keys } from "./query";

/* Workflow 2 — assign a task to a person.
 *
 * The board draws "Assign a task" as a button on someone's profile, as though
 * a task were a thing you hand to a person. In this backend it is not: a task
 * lives in a project, and POST /projects/:id/tasks enforces two rules
 * (projects.service.ts createTask) that the board does not show:
 *
 *   1. You must manage the project. `managed(actor, projectId)` throws first.
 *   2. The assignee must already be a member of it, unless it is you:
 *      400 NOT_PROJECT_MEMBER, "Add that person to the project first."
 *
 * Both are real; both were measured. So the sheet cannot just offer a person —
 * it has to offer the projects in which assigning them would actually work,
 * and name the one extra step for the ones where it would not. The way out
 * exists and is two calls: POST /projects/:id/members then the task. */

/** A project the current user manages, and whether this person can be given work in it. */
export interface Assignable {
  id: string;
  name: string;
  /** False means the task call would be refused until they are added. */
  isMember: boolean;
  /** The membership answer has not arrived yet; the row is not pressable. */
  loading: boolean;
}

/**
 * Which projects this person can be given a task in.
 *
 * Derived on the client, and worth saying why: nothing answers "which projects
 * is this person in". GET /projects lists projects with a `manages` flag but
 * only a member *count*; the member list arrives with GET /projects/:id. So
 * this fans out over the projects I manage — not over all of them — which is
 * both the smaller set and exactly the set the question is about.
 *
 * Each detail is fetched under keys.project(id), the same key the project
 * screen uses, so opening one afterwards is already warm.
 */
export function useAssignable(personId: string, meId?: string) {
  const list = useQuery({ queryKey: keys.projects, queryFn: () => api.projects() });
  const managed: ProjectSummary[] = (list.data?.projects ?? []).filter((p) => p.manages);

  const details = useQueries({
    queries: managed.map((p) => ({
      queryKey: keys.project(p.id),
      queryFn: () => api.project(p.id),
      staleTime: 60_000,
    })),
  });

  const options: Assignable[] = managed.map((p, i) => {
    const d = details[i]?.data?.project;
    return {
      id: p.id,
      name: p.name,
      // A manager can always give a task to themselves, member or not.
      isMember: personId === meId || !!d?.members.some((m) => m.id === personId),
      loading: !d,
    };
  });

  return {
    options,
    isPending: list.isPending || details.some((d) => d.isPending),
    isError: list.isError,
    error: list.error,
    refetch: () => void list.refetch(),
  };
}

export interface AssignVars {
  projectId: string;
  personId: string;
  title: string;
  description?: string;
  /** UTC ISO, or null for no due date. */
  dueAt: string | null;
  priority: 1 | 2 | 3;
  /** Add them to the project first. Only when `isMember` is false. */
  addFirst: boolean;
}

/**
 * Add them if needed, then create the task.
 *
 * Not one call, and not pretending to be: if the add succeeds and the task
 * fails, the person is left in the project. That is the lesser harm — a
 * spurious membership is visible and removable, whereas hiding the two steps
 * behind one spinner would make the failure unreadable. The sheet names the
 * two steps on the button for the same reason.
 *
 * Adding also notifies them (project.member_added), so this path tells the
 * person twice. Worth knowing; not worth suppressing, since both are true.
 */
export function useAssign() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: AssignVars): Promise<TaskDetail> => {
      if (v.addFirst) await api.addMember(v.projectId, v.personId, "VIEWER");
      const { task } = await api.addTask(v.projectId, {
        title: v.title.trim(),
        ...(v.description?.trim() ? { description: v.description.trim() } : {}),
        ...(v.dueAt ? { dueAt: v.dueAt } : {}),
        priority: v.priority,
        assigneeId: v.personId,
      });
      return task;
    },
    onSuccess: (_task, v) => {
      void qc.invalidateQueries({ queryKey: ["tasks"] });
      void qc.invalidateQueries({ queryKey: keys.project(v.projectId) });
      void qc.invalidateQueries({ queryKey: keys.projects });
    },
  });
}

/**
 * Every project this person is in, out of the ones I can see.
 *
 * The board's "Allocated to" list. Same client-side join as useAssignable and
 * for the same reason — no endpoint answers it — but over all visible projects
 * rather than only the ones I manage, because this is about their load, not
 * about what I am allowed to do. The two share keys.project(id), so react-query
 * fetches each project's detail once between them.
 *
 * This is a fan-out: one request per visible project. Fine at three, wrong at
 * three hundred, and the fix then is an endpoint, not a longer loop here.
 */
export function useProjectsOf(personId: string) {
  const list = useQuery({ queryKey: keys.projects, queryFn: () => api.projects() });
  const all: ProjectSummary[] = list.data?.projects ?? [];

  const details = useQueries({
    queries: all.map((p) => ({ queryKey: keys.project(p.id), queryFn: () => api.project(p.id), staleTime: 60_000 })),
  });

  const rows = all
    .map((p, i) => {
      const d = details[i]?.data?.project;
      const mine = d?.members.find((m) => m.id === personId);
      return mine ? { id: p.id, name: p.name, role: mine.role, openTasks: mine.openTasks } : null;
    })
    .filter((x): x is { id: string; name: string; role: string; openTasks: number } => !!x);

  return { rows, isPending: list.isPending || details.some((d) => d.isPending) };
}
