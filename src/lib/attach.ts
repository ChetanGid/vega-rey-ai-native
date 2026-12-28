import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

/* Workflow 18, step 3 — files on a chat message.
 *
 * The chat endpoint takes attachments inline, as base64 in the JSON body —
 * not as a multipart upload, which is what tasks use. So the whole file has
 * to be read into memory and encoded before the send. That is why the limits
 * below are enforced here rather than left to the server: a 40 MB video read
 * into a string on a phone is a crash, and the refusal should arrive before
 * the read, not after it.
 *
 * The server keeps a picture whole (it is sent to the model and handed back
 * with its bytes) and keeps only the text of anything else. */

/** Five files, 25 MB each — the website's limits, which the server shares. */
export const MAX_FILES = 5;
export const MAX_BYTES = 25 * 1024 * 1024;

export type Picked = { name: string; size: number; mime: string; data: string; image: boolean };

const IMAGE = /^image\/(png|jpeg|webp|gif|svg\+xml)$/;

/** Hand-rolled because btoa is not reliably polyfilled in React Native and
 *  FileReader cannot take an ArrayBuffer. Same encoder as profile.ts. */
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += CHARS[a >> 2];
    out += CHARS[((a & 3) << 4) | ((b ?? 0) >> 4)];
    out += b === undefined ? "=" : CHARS[((b & 15) << 2) | ((c ?? 0) >> 6)];
    out += c === undefined ? "=" : CHARS[c & 63];
  }
  return out;
}

async function read(uri: string, name: string, mime: string, size?: number): Promise<Picked | string> {
  const bytes = size ?? 0;
  if (bytes > MAX_BYTES) return `"${name}" is larger than 25 MB.`;
  try {
    const buffer = await new FileSystem.File(uri).arrayBuffer();
    if (buffer.byteLength > MAX_BYTES) return `"${name}" is larger than 25 MB.`;
    return {
      name,
      size: buffer.byteLength,
      mime,
      data: toBase64(buffer),
      image: IMAGE.test(mime),
    };
  } catch {
    return `"${name}" could not be read.`;
  }
}

/** A document of any kind. Returns the file, or the sentence to show instead. */
export async function pickDocument(): Promise<Picked | string | null> {
  const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
  if (picked.canceled || !picked.assets?.[0]) return null;
  const a = picked.assets[0];
  return read(a.uri, a.name || "file", a.mimeType || "application/octet-stream", a.size ?? undefined);
}

/** A photo from the library. Permission is asked for here, once, on first use. */
export async function pickPhoto(): Promise<Picked | string | null> {
  const allowed = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!allowed.granted) return "Vega Rey has no access to your photos. You can allow it in Settings.";
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    // No editing step: cropping a screenshot before the model reads it loses
    // the part that was being asked about more often than it helps.
    quality: 0.9,
  });
  if (picked.canceled || !picked.assets?.[0]) return null;
  const a = picked.assets[0];
  const name = a.fileName || `photo-${Date.now()}.jpg`;
  return read(a.uri, name, a.mimeType || "image/jpeg", a.fileSize ?? undefined);
}

/** "12 KB", "1.4 MB" — the size as the composer shows it. */
export const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/* ------------------------------------------------------------------ *
 * Workflow 22 — opening a paper that arrived as base64
 *
 * Proposal documents do not have a URL. The detail call hands back the
 * bytes inline (cvData, salarySlipData), so there is nothing to link to and
 * nothing to stream: to show a CV the app has to decode it, put it on disk
 * and hand the file to whatever can read a PDF.
 * ------------------------------------------------------------------ */

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** base64 → bytes. Hand-rolled for the same reason toBase64 is: atob is not
 *  dependable across the RN runtimes this app runs on. */
function fromBase64(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/]/g, "");
  const pad = input.endsWith("==") ? 2 : input.endsWith("=") ? 1 : 0;
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4) - pad);
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64.indexOf(clean[i] ?? "A") << 18) |
      (B64.indexOf(clean[i + 1] ?? "A") << 12) |
      (B64.indexOf(clean[i + 2] ?? "A") << 6) |
      B64.indexOf(clean[i + 3] ?? "A");
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/** Guess from the name, because the server stores no media type for these. */
export function paperMime(name: string | null) {
  const ext = (name ?? "").toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "application/pdf";
  if (ext === "png") return "image/png";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "doc") return "application/msword";
  if (ext === "docx") return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "application/octet-stream";
}

/**
 * Put a base64 paper where the phone can open it.
 *
 * Returns null on success, or the sentence to show. A share sheet is used
 * rather than a viewer because there is no PDF viewer in this app and
 * shipping one to show two files would be the larger mistake; the sheet
 * offers whatever the phone already has.
 */
export async function openPaper(name: string, data: string): Promise<string | null> {
  try {
    const mime = paperMime(name);
    if (Platform.OS === "web") {
      const blob = new Blob([fromBase64(data) as unknown as BlobPart], { type: mime });
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      return null;
    }
    const out = new FileSystem.File(FileSystem.Paths.cache, name || "paper");
    if (out.exists) out.delete();
    out.create();
    out.write(fromBase64(data));
    if (!(await Sharing.isAvailableAsync())) return "This phone has nothing that can open that file.";
    await Sharing.shareAsync(out.uri, { mimeType: mime });
    return null;
  } catch {
    return `"${name}" could not be opened.`;
  }
}
