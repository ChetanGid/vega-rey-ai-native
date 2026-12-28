import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Profile } from "./api";

/* Workflow 17 — the skills and resume every task match is worked out from.
 *
 * GET /profiles/:employeId answers with canEdit, worked out per request from
 * four things at once: it is you, you lead the company, you head their
 * department, or you own or manage a project they are in. No combination of
 * designations reproduces that, so the screen reads the flag and never guesses.
 * resumeText comes back null for anybody who may not change the profile; the
 * skills are company-wide, because that is what matching needs.
 *
 * The resume is read once and dropped. unpdf for a PDF, mammoth for a .docx,
 * plain bytes for .txt and .md; only the extracted text is stored (50,000
 * characters at most) so there is nothing to download later. Four refusals
 * worth saying properly:
 *
 *   RESUME_TYPE        anything that is not PDF, .docx, .txt or .md
 *   RESUME_UNREADABLE  an empty file, or under 20 characters of text
 *   RESUME_TOO_LARGE   over 5 MB before encoding
 *   403                you may not change this person's profile
 *
 * The skills it finds are added to whatever was typed by hand, never instead
 * of them, and they come from a fixed dictionary in skills.ts — no AI call, no
 * token cost, the same answer every time. */

/** Biggest resume the server will read, before base64. */
export const RESUME_MAX_BYTES = 5 * 1024 * 1024;

export const RESUME_KINDS = ["pdf", "docx", "txt", "md", "text"];

export function useProfile(employeId: string) {
  return useQuery({
    queryKey: ["profiles", employeId] as const,
    queryFn: () => api.profile(employeId),
    enabled: !!employeId,
  });
}

export function useProfileActions(employeId: string) {
  const qc = useQueryClient();
  /* The person's row carries their skills too, and so does every project they
     are in, so a change here is not local to this screen. */
  const landed = (res: { profile: Profile }) => {
    qc.setQueryData(["profiles", employeId], res);
    void qc.invalidateQueries({ queryKey: ["people"] });
    void qc.invalidateQueries({ queryKey: ["projects"] });
  };

  const upload = useMutation({
    mutationFn: ({ fileName, data }: { fileName: string; data: string }) =>
      api.uploadResume(employeId, fileName, data),
    onSuccess: landed,
  });

  const setSkills = useMutation({
    mutationFn: (skills: string[]) => api.setSkills(employeId, skills),
    onSuccess: landed,
  });

  return { upload, setSkills };
}

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/**
 * Bytes to base64, which is how PUT /profiles/:id/resume wants the file.
 *
 * Written out rather than reached for: btoa is a browser API that React
 * Native only sometimes polyfills, and FileReader cannot take the ArrayBuffer
 * the file-system fallback hands back. Twenty lines that behave the same
 * everywhere beat a branch that works on the simulator and not on a device.
 */
export function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = "";
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const left = bytes.length - i;
  if (left === 1) {
    const n = bytes[i]! << 16;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + "==";
  } else if (left === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + "=";
  }
  return out;
}

/** The extension the server will accept, or null — checked before the upload
 *  so a .png does not travel 5 MB to be refused. */
export const resumeKind = (name: string) => {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  return RESUME_KINDS.includes(ext) ? ext : null;
};
