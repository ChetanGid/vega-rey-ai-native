import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system";
import * as LegacyFileSystem from "expo-file-system/legacy";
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

const reason = (e: unknown) => (e instanceof Error && e.message ? e.message : String(e));

/** The file as base64, read by the platform rather than in JavaScript.
 *
 *  Two readers, because on Android a file that one of them will not open the
 *  other often will. `expo-file-system`'s File class is the current one and
 *  its `base64()` is a single native read-and-encode: faster than a loop over
 *  a few hundred thousand bytes, and clear of the trap in its own
 *  `arrayBuffer()`, which hands back `bytes.buffer` — the whole buffer behind
 *  the array rather than the array's window onto it. Where those differ every
 *  byte sent is wrong, and the first thing to notice would be whatever reads
 *  the file at the far end. `readAsStringAsync` is the older API, still
 *  shipped, and it takes the `file://` URI the document picker writes into the
 *  cache. Neither wraps its output (Android passes NO_WRAP, iOS takes the
 *  default), so it goes straight into JSON.
 *
 *  If both refuse, both reasons are carried out: one of them names the cause,
 *  and there is no telling in advance which. */
async function bytesAsBase64(uri: string): Promise<string> {
  const refused: string[] = [];
  /* This one first because it is the one that takes both kinds of URI. A
     file:// path is what the picker writes when it copies into the cache;
     a content:// URI is what comes back when it does not, and only this
     reader goes through the content resolver to open it. */
  try {
    return await LegacyFileSystem.readAsStringAsync(uri, { encoding: "base64" });
  } catch (e) {
    refused.push(`read: ${reason(e)}`);
  }
  try {
    const file = new FileSystem.File(uri) as FileSystem.File & { base64?: () => Promise<string> };
    if (typeof file.base64 === "function") return await file.base64();
    return toBase64(await file.arrayBuffer());
  } catch (e) {
    refused.push(`file: ${reason(e)}`);
  }
  throw new Error(refused.join("; "));
}

/** What a base64 string weighs decoded, without decoding it. */
function sizeOf(b64: string): number {
  const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

async function read(uri: string, name: string, mime: string, size?: number): Promise<Picked | string> {
  if ((size ?? 0) > MAX_BYTES) return `"${name}" is larger than 25 MB.`;
  let data: string;
  try {
    data = await bytesAsBase64(uri);
  } catch (e) {
    /* Why it failed is the whole of what is useful here — a file that is
       gone, a permission, a URI the picker handed over that the reader will
       not take. Folding all of them into one sentence leaves nobody, the
       person or us, anything to act on. */
    /* Also to the log. The sentence goes on the screen for the person, but
       a reason read off a phone is a reason retyped by hand; in the terminal
       it can be copied. */
    console.warn(`[attach] could not read ${uri}`, e);
    return `"${name}" could not be read — ${reason(e)}`;
  }
  const bytes = sizeOf(data);
  if (bytes === 0) return `"${name}" is empty.`;
  if (bytes > MAX_BYTES) return `"${name}" is larger than 25 MB.`;
  return { name, size: bytes, mime, data, image: IMAGE.test(mime) };
}

/** A document of any kind. Returns the file, or the sentence to show instead.
 *
 *  Deliberately unfiltered, even where only some kinds are wanted. Android
 *  file providers are not reliable about the MIME type they report — a PDF
 *  out of Drive or a chat app often arrives as application/octet-stream —
 *  and a picker that greys out the very file someone came to send is a worse
 *  failure than one that takes it and says no afterwards. Whoever calls this
 *  checks the name. */
export async function pickDocument(): Promise<Picked | string | null> {
  /* On Android, do not let the picker copy the file anywhere first.
   *
   * Left to itself it writes a copy into the app's cache and hands back a
   * file:// path to that. In a build of this app that is our own cache and
   * reading it is allowed. Inside Expo Go it is *Expo Go's* cache —
   * /data/user/0/host.exp.exponent/cache/DocumentPicker/… — and Expo Go
   * replaces the permission service with one that confines each project to
   * its own sandbox folder. The file is written and then refused to the very
   * app that asked for it: "Missing 'READ' permission".
   *
   * Skipping the copy keeps the content:// URI the provider gave, and a
   * content URI is readable unconditionally — no path is checked at all
   * (FileSystemLegacyModule.kt: `uri.scheme == "content" -> EnumSet.of(READ)`).
   * The intent is ACTION_OPEN_DOCUMENT, so the grant holds well past the read
   * that follows, and it saves copying the file to read it once.
   *
   * iOS keeps the copy. There a URL that was not copied belongs to the
   * document provider and wants security-scoped access to open, which the
   * cache copy already settles. */
  const copyToCacheDirectory = Platform.OS !== "android";
  let picked: DocumentPicker.DocumentPickerResult;
  try {
    picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory });
  } catch (first) {
    /* Either way of picking can fail on its own — the copy needs a provider
       that will open the file, and going without it needs one that will hand
       over a URI. Whichever was tried, try the other before giving up. */
    try {
      picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: !copyToCacheDirectory });
    } catch (second) {
      console.warn("[attach] the picker refused", first, second);
      return `That file could not be opened — ${reason(second)}`;
    }
  }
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
 * Put bytes where the phone can open them.
 *
 * Returns null on success, or the sentence to show. A share sheet is used
 * rather than a viewer because there is no PDF viewer in this app and
 * shipping one to show two files would be the larger mistake; the sheet
 * offers whatever the phone already has.
 */
async function hand(name: string, mime: string, bytes: () => Promise<Uint8Array>): Promise<string | null> {
  try {
    const type = mime || paperMime(name);
    if (Platform.OS === "web") {
      const url = URL.createObjectURL(new Blob([(await bytes()) as unknown as BlobPart], { type }));
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      return null;
    }
    const out = new FileSystem.File(FileSystem.Paths.cache, name || "paper");
    if (out.exists) out.delete();
    out.create();
    out.write(await bytes());
    if (!(await Sharing.isAvailableAsync())) return "This phone has nothing that can open that file.";
    await Sharing.shareAsync(out.uri, { mimeType: type });
    return null;
  } catch {
    return `"${name}" could not be opened.`;
  }
}

/** A base64 paper, as the JSON endpoints return one. */
export const openPaper = (name: string, data: string) => hand(name, "", async () => fromBase64(data));

/** Text the server built, such as a CSV export. */
export const openText = (name: string, mime: string, text: string) =>
  hand(name, mime, async () => new TextEncoder().encode(text));

/** A file fetched as bytes, as the resume and task-file endpoints return one. */
export const openBlob = (name: string, mime: string, blob: Blob) =>
  hand(name, mime, async () => new Uint8Array(await blob.arrayBuffer()));
