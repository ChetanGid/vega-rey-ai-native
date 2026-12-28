import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type EmployeeFullDetails } from "./api";
import { keys } from "./query";

/* Workflow 20, screens 4 and 5 — a person's record.
 *
 * GET /org/employe/:id/details brings down nineteen fields and the phone
 * could change none of them. This is the write side.
 *
 * Four things measured on the running server, all of which shape the sheet:
 *
 *   joiningDate must be a **full ISO datetime**. "2024-04-01" is rejected
 *     with "Invalid ISO datetime"; "2024-04-01T00:00:00.000Z" is taken. So a
 *     day typed as YYYY-MM-DD is widened here, not sent raw.
 *   salary must be a number. "lots" is a 400, and so is "18,00,000" —
 *     the digits are pulled out of whatever was typed.
 *   An empty PATCH answers **200**, unlike industries, which answer
 *     "Nothing to update." Nothing is sent anyway: a save that changed
 *     nothing should not write an audit line.
 *   canEdit is narrower than it looks. Measured: the founder and the person
 *     themselves can edit; Mira, who is a HEAD, cannot edit somebody in
 *     another department — she gets canEdit:false and a flat 403 from the
 *     PATCH. The screen goes by canEdit rather than by role.
 *
 * And one thing worth remembering: resumeFileName and skills on this payload
 * are the same row workflow 17 writes through /profiles. Two doors into one
 * table — so a save here invalidates the profile cache too, or the skills
 * panel on the same screen would go stale behind it. */

export type Profile = EmployeeFullDetails["profile"];

/** The sixteen fields PATCH will take, plus the two that live on the employee. */
export interface RecordPatch {
  email?: string | null;
  phone?: string | null;
  salary?: number | null;
  salaryCurrency?: string | null;
  bankAccountHolder?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankIfscOrSwift?: string | null;
  upiId?: string | null;
  panOrTaxId?: string | null;
  joiningDate?: string | null;
  address?: string | null;
  emergencyContact?: string | null;
  notes?: string | null;
}

/** The same key app/person/[id].tsx already reads on, so the screen and the
 *  sheet share one copy rather than fetching the record twice. */
export function useRecordActions(employeId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RecordPatch) => api.updateEmployeeDetails(employeId, body),
    onSuccess: (res) => {
      qc.setQueryData(keys.person(employeId), res);
      // The profile panel on the same screen reads the other door.
      void qc.invalidateQueries({ queryKey: ["profiles", employeId] });
      void qc.invalidateQueries({ queryKey: ["people"] });
    },
  });
}

/** "2024-04-01" → "2024-04-01T00:00:00.000Z"; anything else through unchanged
 *  so the server, not this, decides what is a date. */
export function toInstant(day: string): string | null {
  const clean = day.trim();
  if (!clean) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  return `${clean}T00:00:00.000Z`;
}

/** The other way, for the field: an instant shown as the day it falls on. */
export function toDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

/** "18,00,000" → 1800000; "" → null; "lots" → null, which the sheet refuses
 *  before sending rather than letting the server answer with a type error. */
export function toAmount(text: string): number | null {
  const digits = text.replace(/[^\d.]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  return Number.isFinite(n) ? n : null;
}

/** Only what moved. An unchanged field is left out, so a save that changes
 *  nothing sends nothing. */
export function changed(before: Record<string, unknown>, after: Record<string, unknown>): RecordPatch {
  const body: Record<string, unknown> = {};
  for (const key of Object.keys(after)) {
    const was = before[key] ?? null;
    const now = after[key] ?? null;
    if (was !== now) body[key] = now;
  }
  return body as RecordPatch;
}
