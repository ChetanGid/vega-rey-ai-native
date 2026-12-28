import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Project } from "./api";
import { keys } from "./query";

/* Workflow 15 — starting a project and deciding who is in it.
 *
 * Four writes, and all four answer with the whole project, so each one replaces
 * the detail cache outright instead of patching a row into it. That is the
 * server's doing, not a convenience: addMember on somebody already in the
 * project quietly changes their role instead of failing, so a local "append a
 * member" would drift from what actually happened.
 *
 * Three refusals the screens have to mean rather than swallow:
 *   PROJECT_NAME_TAKEN       409 — names are unique per company.
 *   CANNOT_REMOVE_OWNER      409 — the owner's role is fixed; the sheet never
 *                                  offers it, but the guard is the server's.
 *   MEMBER_HAS_OPEN_TASKS    409 — "They still have 3 open tasks here. Give
 *                                  them to someone else first." Taking somebody
 *                                  out does NOT orphan their work; the server
 *                                  refuses until the work has moved.
 *
 * Anyone signed in may create a project — there is no permission flag for it,
 * so the plus on the list is not gated on one. */

/** The role words the API itself uses. The table's are OWNER/EDITOR/VIEWER. */
export const MEMBER_ROLES = [
  {
    key: "EDITOR" as const,
    label: "Manager",
    what: "Gives and follows every task in the project",
  },
  {
    key: "VIEWER" as const,
    label: "Member",
    what: "Does the tasks given to them, and sees only those",
  },
];

export const roleLabel = (key: string) => MEMBER_ROLES.find((r) => r.key === key)?.label ?? key;

export function useProjectActions(projectId?: string) {
  const qc = useQueryClient();

  /** A new or changed project touches the list, the detail and the addable set. */
  const landed = (res: { project: Project }) => {
    qc.setQueryData(keys.project(res.project.id), res);
    void qc.invalidateQueries({ queryKey: keys.projects });
    void qc.invalidateQueries({ queryKey: ["projects", res.project.id, "addable"] });
  };

  const create = useMutation({
    mutationFn: (body: { name: string; description?: string }) => api.addProject(body),
    onSuccess: landed,
  });

  const addMember = useMutation({
    mutationFn: ({ employeId, role }: { employeId: string; role: "EDITOR" | "VIEWER" }) =>
      api.addMember(projectId ?? "", employeId, role),
    onSuccess: landed,
  });

  const setRole = useMutation({
    mutationFn: ({ employeId, role }: { employeId: string; role: "EDITOR" | "VIEWER" }) =>
      api.setMemberRole(projectId ?? "", employeId, role),
    onSuccess: landed,
  });

  const remove = useMutation({
    mutationFn: (employeId: string) => api.removeMember(projectId ?? "", employeId),
    onSuccess: landed,
  });

  return { create, addMember, setRole, remove };
}

/** Who is left to add. The server filters out everybody already in, and searches. */
export function useAddable(projectId: string, q: string, enabled: boolean) {
  const term = q.trim();
  return useQuery({
    queryKey: keys.addable(projectId, term),
    queryFn: () => api.addable(projectId, term || undefined),
    enabled: enabled && !!projectId,
    staleTime: 15_000,
  });
}
