import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Dept } from "./api";
import { keys } from "./query";

/* Workflow 13 — industries, companies, departments.
 *
 * The structure everything else hangs off: who approves spend, which wallet a
 * request draws on, and who can see whom. Done once, then rarely — but wrong
 * here is wrong everywhere.
 *
 *   GET  /org/industries              companyCount, ministerCount, isActive
 *   GET  /org/industries/:id/breakdown  industry, ministers, companies
 *   POST /org/industries              { name }
 *   GET  /org/companies               industryName, ownerName, counts
 *   POST /org/companies               { industryId, name, ownerId? } — the
 *                                     industry is required ("Invalid industry
 *                                     id" without it), the owner is not
 *   GET  /org/departments             all 47 flat: parentId, parentName,
 *                                     level, heads, and an embedded wallet
 *   POST /org/departments             { companyId, name } for a top-level one,
 *                                     { parentId, name } for a sub
 *   PATCH /org/departments/:id        { name?, isActive? }
 *
 * Two things the board gets wrong, both measured:
 *
 *   - A third level is refused: "A sub-department can only sit under a main
 *     department, not under another sub-department." So the sheet never
 *     offers a sub-department as a parent.
 *   - A new department's wallet does not start at 0. It opens at the
 *     company's opening allowance — 200,000 on this workspace — so the sheet
 *     does not tell people to top it up before anyone can ask anything.
 *     The real figure comes back on the create response and is shown then.
 *
 * Reads are open to anyone with pages.organization (Priya included); every
 * write needs manageOrganization and 403s without it.
 * ------------------------------------------------------------------ */

export function useIndustries() {
  return useQuery({ queryKey: keys.industries, queryFn: () => api.industries() });
}

export function useBreakdown(industryId: string) {
  return useQuery({
    queryKey: keys.industry(industryId),
    queryFn: () => api.industryBreakdown(industryId),
    enabled: !!industryId,
  });
}

export interface DeptGroup {
  parentId: string | null;
  parentName: string;
  rows: Dept[];
}

export function useDepartments() {
  const q = useQuery({ queryKey: keys.departments, queryFn: () => api.allDepartments() });

  /* Top level first, then one group per parent that has children. A flat list
     of forty-seven names tells you nothing about the shape, which is the one
     thing this screen is for. */
  const groups = useMemo(() => {
    const all = q.data?.departments ?? [];
    const tops = all.filter((d) => d.level === "DEPARTMENT");
    const out: DeptGroup[] = [{ parentId: null, parentName: "Top level", rows: tops }];
    for (const top of tops) {
      const rows = all.filter((d) => d.parentId === top.id);
      if (rows.length) out.push({ parentId: top.id, parentName: `Under ${top.name}`, rows });
    }
    return out;
  }, [q.data]);

  return { ...q, groups, all: q.data?.departments ?? [] };
}

export function useOrgActions() {
  const qc = useQueryClient();
  const done = () => {
    void qc.invalidateQueries({ queryKey: ["org"] });
    void qc.invalidateQueries({ queryKey: ["people"] });
    void qc.invalidateQueries({ queryKey: keys.tokenWallets });
  };

  const addIndustry = useMutation({ mutationFn: (name: string) => api.addIndustry(name), onSuccess: done });
  /* Workflow 20. PATCH /org/industries/:id takes {name?, isActive?} and
     refuses an empty body with "Nothing to update." — measured — so the
     sheet sends only what moved, and sends nothing when nothing did.
     Retiring is not deleting: the industry keeps its companies and simply
     stops being offered. It also drops out of GET /org/industries, which is
     why the list it was on has to be re-read. */
  const updateIndustry = useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; isActive?: boolean }) =>
      api.updateIndustry(id, body),
    onSuccess: done,
  });
  const addCompany = useMutation({
    mutationFn: ({ industryId, name }: { industryId: string; name: string }) =>
      api.addCompany(industryId, name),
    onSuccess: done,
  });
  /* PATCH /org/companies/:id takes a name, an isActive, or both — and
     refuses an empty body, which is why these are two mutations and not one
     with everything optional. */
  const renameCompany = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.updateCompany(id, { name }),
    onSuccess: done,
  });
  const setCompanyActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => api.updateCompany(id, { isActive }),
    onSuccess: done,
  });
  const addDepartment = useMutation({
    mutationFn: (body: { companyId?: string; parentId?: string; name: string }) =>
      api.addDepartment(body),
    onSuccess: done,
  });
  const renameDepartment = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => api.updateDepartment(id, { name }),
    onSuccess: done,
  });
  const setDepartmentActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api.updateDepartment(id, { isActive }),
    onSuccess: done,
  });

  return { addIndustry, updateIndustry, addCompany, renameCompany, setCompanyActive, addDepartment, renameDepartment, setDepartmentActive };
}
