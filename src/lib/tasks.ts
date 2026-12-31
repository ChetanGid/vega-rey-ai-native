import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { fmtDay, type TaskDetail } from "./api";

/* Workflow 16 — the moves a task has after it has been given out.
 *
 * Four of them (suggest, edit, decide an edit, reassign) were already in
 * api.ts and had no screen; this file is the part that is not an HTTP call:
 * what a pending change means in words, and what the priority numbers are.
 *
 * The one rule worth stating: PATCH /tasks/:id/edit is the same request
 * whoever sends it, and the server decides whether it lands or waits. So the
 * screens read canManage to write the button's label and never to decide
 * what to send. If the guess is wrong the outcome is still correct — the task
 * comes back with or without a pendingChange and the screen redraws from it. */

export const PRIORITIES = [
  { value: 1, label: "Low" },
  { value: 2, label: "Normal" },
  { value: 3, label: "High" },
];

export const priorityLabel = (p: number | null | undefined) =>
  PRIORITIES.find((x) => x.value === p)?.label ?? "Normal";

/** The field names the server itself uses in its update history. */
const FIELD_LABEL: Record<string, string> = {
  title: "Title",
  description: "Description",
  startAt: "Start date",
  dueAt: "Due date",
  priority: "Priority",
  pillar: "Pillar",
  plannedMinutes: "Planned time",
  slaAt: "Deadline",
  headEmployeId: "Head agent",
};

const shownValue = (key: string, value: unknown): string => {
  if (value === null || value === undefined || value === "") return "nothing";
  if (key === "priority") return priorityLabel(Number(value));
  if (key === "startAt" || key === "dueAt" || key === "slaAt") return fmtDay(String(value)) || String(value);
  if (key === "plannedMinutes") return `${value} min`;
  const s = String(value);
  return s.length > 60 ? `${s.slice(0, 57)}…` : s;
};

/**
 * A waiting edit, as before-and-after lines rather than the raw JSON the API
 * sends. pendingChange holds only the fields that were touched, so the task's
 * own value is the "before" for each one.
 */
export function pendingLines(task: TaskDetail): { label: string; from: string; to: string; same: boolean }[] {
  const change = task.pendingChange;
  if (!change) return [];
  const before = task as unknown as Record<string, unknown>;
  return Object.entries(change).map(([key, to]) => {
    const was = shownValue(key, before[key]);
    const will = shownValue(key, to);
    /* A field can sit in a waiting change and no longer differ — the request
       named it, and the owner has since set it to that value anyway. It is
       still part of what will be written, so it is shown, marked rather than
       dropped. */
    return { label: FIELD_LABEL[key] ?? key, from: was, to: will, same: was === will };
  });
}

/** A date as the API wants it: a full ISO instant with an offset, or null. */
export const toInstant = (day: string): string | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day.trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

/** An instant back to the YYYY-MM-DD a field holds. */
export const toDay = (iso: string | null | undefined): string => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Pick a file and hand back its bytes.
 *
 * Fetching the picked uri gives a Blob on web (a blob: url) and on a device
 * (a file: url); where a device refuses that, the file-system reader is the
 * fallback. Lifted out of TaskExtras when the comment composer needed the
 * same four lines.
 */
export async function pickFile(): Promise<{ name: string; mime: string; body: Blob | ArrayBuffer } | null> {
  /* No cache copy on Android, for the reason attach.ts sets out at length:
     the picker copies into the *host* app's cache, and under Expo Go that is
     a directory this process may not read — the copy succeeds and every read
     of it is refused. The content:// URI the picker hands back needs no copy
     and no permission. Fall back the other way round for a provider that will
     not hand one over. */
  const copyToCacheDirectory = Platform.OS !== "android";
  let picked: DocumentPicker.DocumentPickerResult;
  try {
    picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory });
  } catch {
    picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: !copyToCacheDirectory });
  }
  if (picked.canceled || !picked.assets?.[0]) return null;
  const a = picked.assets[0];
  let body: Blob | ArrayBuffer;
  try {
    body = await (await fetch(a.uri)).blob();
  } catch {
    body = await new FileSystem.File(a.uri).arrayBuffer();
  }
  return { name: a.name, mime: a.mimeType || "application/octet-stream", body };
}
