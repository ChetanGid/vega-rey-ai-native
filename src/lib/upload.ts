import { Platform } from "react-native";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";

/**
 * Picking files to upload, with the bytes attached.
 *
 * Separate from attach.ts, which turns a file into base64 for the chat. These
 * go up as raw bytes to a route that reads the body as a Buffer, so what the
 * caller wants is a Blob, not a string.
 *
 * `copyToCacheDirectory: false` on Android for the reason attach.ts gives at
 * length: the copy lands in the *host app's* cache, and under Expo Go that is
 * a directory this process may not read. The content:// URI the picker hands
 * back is readable without it.
 */
export interface Upload {
  name: string;
  mime: string;
  size: number;
  body: Blob | ArrayBuffer;
}

/** 50 MB a file, and 500 MB across one ticket — the server's own limits. */
export const MAX_FILE = 50 * 1024 * 1024;
export const MAX_TICKET = 500 * 1024 * 1024;

export function fileSizeWords(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

async function bytesOf(uri: string): Promise<Blob | ArrayBuffer> {
  // fetch() reads a content:// URI through the platform's own resolver, which
  // is the one path that does not go through a permission check we can fail.
  try {
    return await (await fetch(uri)).blob();
  } catch {
    return await new FileSystem.File(uri).arrayBuffer();
  }
}

/**
 * Open the file picker and read what comes back.
 *
 * Answers with every file it could read and a line about each one it could
 * not, rather than throwing: one unreadable file out of four should not lose
 * the other three.
 */
export async function pickUploads(opts: { multiple?: boolean } = {}): Promise<{ files: Upload[]; refused: string[] }> {
  const copyToCacheDirectory = Platform.OS !== "android";
  let picked: DocumentPicker.DocumentPickerResult;
  try {
    picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory, multiple: opts.multiple ?? true });
  } catch {
    // The other way round, for a provider that will not hand over a URI the
    // app may read directly.
    picked = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: !copyToCacheDirectory,
      multiple: opts.multiple ?? true,
    });
  }
  if (picked.canceled || !picked.assets?.length) return { files: [], refused: [] };

  const files: Upload[] = [];
  const refused: string[] = [];
  for (const a of picked.assets) {
    if ((a.size ?? 0) > MAX_FILE) {
      refused.push(`“${a.name}” is over 50 MB.`);
      continue;
    }
    try {
      const body = await bytesOf(a.uri);
      const size = a.size ?? (body instanceof ArrayBuffer ? body.byteLength : body.size);
      if (size === 0) {
        refused.push(`“${a.name}” is empty.`);
        continue;
      }
      if (size > MAX_FILE) {
        refused.push(`“${a.name}” is over 50 MB.`);
        continue;
      }
      files.push({ name: a.name, mime: a.mimeType || "application/octet-stream", size, body });
    } catch (e) {
      console.warn(`[upload] could not read ${a.uri}`, e);
      refused.push(`“${a.name}” could not be read.`);
    }
  }
  return { files, refused };
}
