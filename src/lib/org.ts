import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Me } from "./api";
import { useAuth } from "./auth";
import { keys } from "./query";

/* Workflow 12 — adding someone who can sign in.
 *
 * Not a profile page: this is the act of creating a person who can sign in,
 * spend a department's tokens and, if you give them the role, approve other
 * people's work. Gated on me.pages.manageOrganization — measured, Priya gets
 * a flat 403 from POST /org/employe.
 *
 *   GET  /org/designations?companyId=   21 of them, rank 5 (Intern) to 100
 *                                       (Founder). Rank is what the approval
 *                                       rules compare, so it is the
 *                                       consequential field, not the title.
 *   GET  /org/companies/:id/structure   departments with their
 *                                       subDepartments, and every employee
 *   POST /org/employe                   loginId, fullName, password (>= 6),
 *                                       primaryDepartmentId, designationId,
 *                                       email?. 409 on a duplicate login id.
 *   POST /org/employe/:id/scopes        { role, scopeType, scopeId }. Role is
 *                                       one of FOUNDER, MINISTER, CEO, HEAD,
 *                                       ADMIN, QA, DEVOPS, ACCOUNTS; scopeId
 *                                       is required for anything but PLATFORM.
 *   DELETE /org/employe/:id/scopes/:id  takes the role away again
 *   PATCH /org/employe/:id              { isActive } deactivates rather than
 *                                       deletes, which is why inactive people
 *                                       stay in the list, marked.
 * ------------------------------------------------------------------ */

/** Every role the server will accept, and what each one actually unlocks. */
export const ROLES = [
  { id: "MINISTER", label: "Minister", scope: "INDUSTRY", what: "Approves spend and work in one industry" },
  { id: "CEO", label: "CEO", scope: "COMPANY", what: "Runs the company" },
  { id: "HEAD", label: "Head", scope: "DEPARTMENT", what: "Manages a department and its wallet" },
  { id: "ADMIN", label: "Admin", scope: "COMPANY", what: "Manages people and the organisation" },
  { id: "ACCOUNTS", label: "Accounts", scope: "COMPANY", what: "Sees money and payouts" },
  { id: "QA", label: "QA", scope: "COMPANY", what: "Reviews work for quality" },
  { id: "DEVOPS", label: "DevOps", scope: "COMPANY", what: "Runs deployments" },
] as const;

/* `of` names another company. Without it this is my own, which is what every
   caller wanted until the Industries drill-down let somebody add a person to
   a company they do not sit in. */
export function useStructure(of?: string) {
  const { me } = useAuth();
  const companyId = of || me?.company.id || "";
  const q = useQuery({
    queryKey: keys.people(companyId),
    queryFn: () => api.structure(companyId),
    enabled: !!companyId,
  });

  /* The picker wants one flat list: a sub-department is as valid a home as a
     top-level one, and the server does not care which you send. */
  const departments = useMemo(() => {
    const out: { id: string; name: string; parent: string | null; people: number }[] = [];
    for (const d of q.data?.departments ?? []) {
      out.push({ id: d.id, name: d.name, parent: null, people: d.activeEmployeCount });
      for (const sub of d.subDepartments ?? []) {
        out.push({ id: sub.id, name: sub.name, parent: d.name, people: sub.activeEmployeCount });
      }
    }
    return out;
  }, [q.data]);

  return { ...q, departments, employees: q.data?.employees ?? [], canManage: !!q.data?.canManage };
}

export function useDesignations(of?: string) {
  const { me } = useAuth();
  const companyId = of || me?.company.id || "";
  const q = useQuery({
    queryKey: keys.designations(companyId),
    queryFn: () => api.designations(companyId),
    enabled: !!companyId,
  });
  /* Highest rank first: the consequential ones should not be buried under
     twelve rank-30 engineers. */
  const designations = useMemo(
    () => [...(q.data?.designations ?? [])].sort((a, b) => b.rank - a.rank || a.name.localeCompare(b.name)),
    [q.data],
  );
  return { ...q, designations };
}

export function usePeopleActions(of?: string) {
  const qc = useQueryClient();
  const { me } = useAuth();
  const companyId = of || me?.company.id || "";
  const done = () => {
    void qc.invalidateQueries({ queryKey: keys.people(companyId) });
    void qc.invalidateQueries({ queryKey: ["people"] });
    // The org sheet lists the same person, under their seat; its key starts
    // with "org", which is also what the tree and the industries use.
    void qc.invalidateQueries({ queryKey: ["org"] });
  };

  const add = useMutation({
    mutationFn: (body: {
      loginId: string;
      fullName: string;
      password: string;
      primaryDepartmentId: string;
      designationId: string;
      email?: string;
    }) => api.addPerson(body),
    onSuccess: done,
  });
  const addRole = useMutation({
    mutationFn: ({ id, role, scopeType, scopeId }: { id: string; role: string; scopeType: string; scopeId?: string }) =>
      api.addRole(id, { role, scopeType, ...(scopeId ? { scopeId } : {}) }),
    onSuccess: done,
  });
  const removeRole = useMutation({
    mutationFn: ({ id, scopeId }: { id: string; scopeId: string }) => api.removeRole(id, scopeId),
    onSuccess: done,
  });
  const setActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.updatePerson(id, { isActive }),
    onSuccess: done,
  });

  return { add, addRole, removeRole, setActive };
}

/* Not a capitalise: "CEO", "QA" and "DevOps" are not words, and sentence-casing
   them reads as a typo. FOUNDER is not in ROLES — it cannot be granted — but it
   can be held, so it needs a label too. */
export const roleLabel = (r: string): string =>
  ROLES.find((x) => x.id === r)?.label ?? (r === "FOUNDER" ? "Founder" : r.charAt(0) + r.slice(1).toLowerCase());

/* ── Workflow 19 — owners and companies ───────────────────────────────────
 *
 * Both lists are the Founder's and the ministers', and the server says so in
 * two different ways, which is worth knowing before reading the screens:
 *
 *   GET /org/owners returns an **empty array** to anyone else — not a 403.
 *     (owners.service.ts: `if (!reach.all && !reach.industryIds.length) return []`)
 *   POST /org/owners and POST /org/companies throw forbidden.
 *
 * So an empty list means one of two things, and the phone has to say which:
 * nothing has been added yet, or this is not your screen. `canManageOrg` is
 * what tells them apart, and it is computed the way the website computes it —
 * founder, or a MINISTER role somewhere. */

/** Founder, or a minister of at least one industry. */
export const canManageOrg = (me: Me | null | undefined) =>
  !!me && (me.isFounder || me.roles.some((r) => r.role === "MINISTER"));

/** The industries a minister may add to. Empty for the founder, who may add to any. */
export const ministerOf = (me: Me | null | undefined) =>
  (me?.roles ?? []).filter((r) => r.role === "MINISTER" && r.scopeId).map((r) => r.scopeId!);

/** The owners list, searched server-side — the server caps it at 200 rows, so
 *  filtering locally would quietly search only the first 200 once there are more. */
export function useOwners(q: string, enabled = true) {
  return useQuery({
    queryKey: keys.owners(q.trim()),
    queryFn: () => api.owners(q.trim() || undefined),
    enabled,
    staleTime: 30_000,
  });
}

/** Every company, or one industry's. */
export function useCompanies(industryId?: string) {
  return useQuery({
    queryKey: keys.companies(industryId ?? ""),
    queryFn: () => api.companies(industryId || undefined),
    staleTime: 30_000,
  });
}

export function useIndustries() {
  return useQuery({ queryKey: keys.industries, queryFn: () => api.industries(), staleTime: 1000 * 60 * 10 });
}

/* The two creates.
 *
 * Both invalidate more than the list they wrote to: a new owner can be picked
 * as a company's owner, and a new company changes the industry breakdown the
 * Organisation screen draws. Invalidating the prefix rather than one key is
 * what keeps those in step without naming every screen here. */
export function useOrgActions() {
  const qc = useQueryClient();
  const settled = () => {
    void qc.invalidateQueries({ queryKey: ["org"] });
  };

  const addOwner = useMutation({
    mutationFn: (o: Parameters<typeof api.addOwner>[0]) => api.addOwner(o),
    onSuccess: settled,
  });

  const addCompany = useMutation({
    mutationFn: (c: { industryId: string; name: string; ownerId?: string }) =>
      api.addCompany(c.industryId, c.name, c.ownerId),
    onSuccess: settled,
  });

  return { addOwner, addCompany };
}

/** "Business" / "Individual" — the two words the website uses for ownerType. */
export const ownerTypeLabel = (t: "individual" | "business") => (t === "business" ? "Business" : "Individual");
