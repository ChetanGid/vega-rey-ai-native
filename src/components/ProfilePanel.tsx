import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { Button, Empty, ErrorState, errorParts, Field, Loading, Row, Section } from "./ui";
import { Chip, chipRow, Sheet } from "./Sheet";
import { Icon } from "./Icon";
import { errorText, fmtDay } from "../lib/api";
import { pickFile } from "../lib/tasks";
import { RESUME_MAX_BYTES, resumeKind, toBase64, useProfile, useProfileActions } from "../lib/profile";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* Workflow 17 — a person's skills and resume, on their own screen.
 *
 * This is the thing every match is worked out from, and until now the phone
 * matched people without ever showing it. The section is the same for
 * everybody; what changes is canEdit, which the server works out per request.
 * Without it there is no Edit, and the resume row says plainly that you
 * cannot read it rather than offering a tap that would 403.
 *
 * The skills chips are not decoration: those words, and nothing else, are
 * what /tasks/suggest scores on. Showing them next to "nobody matched" on the
 * suggest screen is what makes that message make sense. */
export function ProfilePanel({ employeId, fullName }: { employeId: string; fullName: string }) {
  const q = useProfile(employeId);
  const [resumeOpen, setResumeOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const p = q.data?.profile;

  return (
    <>
      <Section
        label="Skills and resume"
        right={
          p?.canEdit ? (
            <Pressable
              onPress={() => setSkillsOpen(true)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Edit skills"
            >
              <Text style={[t.small, { color: colors.accent, fontFamily: fonts.bodySemi }]}>Edit</Text>
            </Pressable>
          ) : undefined
        }
      >
        {q.isPending ? (
          <Loading />
        ) : q.isError ? (
          <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
        ) : !p ? null : (
          <View>
            <View style={st.pad}>
              {p.skills.length === 0 ? (
                <Text style={t.small}>
                  No skills on file. Until there are, a task given out by matching falls back to whoever has the
                  fewest open ones.
                </Text>
              ) : (
                <View style={chipRow}>
                  {p.skills.map((sk) => (
                    <View key={sk} style={st.skill}>
                      <Text style={[t.small, { color: colors.ink }]}>{sk}</Text>
                    </View>
                  ))}
                </View>
              )}
            </View>

            {p.hasResume ? (
              <Row
                first
                title={p.resumeFileName ?? "Resume on file"}
                meta={
                  p.canEdit
                    ? [p.updatedAt ? `Read ${fmtDay(p.updatedAt)}` : null, "text only — the file was not kept"]
                        .filter(Boolean)
                        .join(" · ")
                    : "You cannot read it"
                }
                right={
                  p.canEdit ? (
                    <Icon name="file" size={16} color={colors.muted} />
                  ) : (
                    <Icon name="lock" size={16} color={colors.muted} />
                  )
                }
              />
            ) : (
              <Row first title="No resume" meta={p.canEdit ? "Add one to fill the skills in" : "Nothing on file"} />
            )}

            {p.canEdit ? (
              <View style={st.pad}>
                <Button
                  variant="secondary"
                  icon="file"
                  label={p.hasResume ? "Replace the resume" : "Add a resume"}
                  onPress={() => setResumeOpen(true)}
                />
              </View>
            ) : (
              <View style={st.pad}>
                <Text style={t.small}>
                  Skills are company-wide — everyone can see what everyone can do, because that is how work is
                  matched. The resume text is for {fullName} themselves, whoever manages them, and the owner or a
                  manager of a project they are in.
                </Text>
              </View>
            )}
          </View>
        )}
      </Section>

      <ResumeSheet
        visible={resumeOpen}
        onClose={() => setResumeOpen(false)}
        employeId={employeId}
        hasResume={!!p?.hasResume}
      />
      <SkillsSheet
        visible={skillsOpen}
        onClose={() => setSkillsOpen(false)}
        employeId={employeId}
        skills={p?.skills ?? []}
      />
    </>
  );
}

/* ------------------------------------------------------------------ *
 * The resume
 * ------------------------------------------------------------------ */

function ResumeSheet({
  visible,
  onClose,
  employeId,
  hasResume,
}: {
  visible: boolean;
  onClose: () => void;
  employeId: string;
  hasResume: boolean;
}) {
  const { upload } = useProfileActions(employeId);
  const [found, setFound] = useState<string[] | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const pick = useMutation({
    mutationFn: async () => {
      setRefused(null);
      const file = await pickFile();
      if (!file) return null;
      if (!resumeKind(file.name)) {
        setRefused("That is not a kind the reader takes. A PDF, a Word .docx, or plain text.");
        return null;
      }
      const buffer = file.body instanceof ArrayBuffer ? file.body : await file.body.arrayBuffer();
      if (buffer.byteLength > RESUME_MAX_BYTES) {
        setRefused("That file is over 5 MB, which the reader will not take.");
        return null;
      }
      return upload.mutateAsync({ fileName: file.name, data: toBase64(buffer) });
    },
    onSuccess: (r) => {
      if (r) setFound(r.profile.skillsFound ?? []);
    },
  });

  const busy = pick.isPending || upload.isPending;
  const error = refused ?? (upload.isError ? errorText(upload.error) : null);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={busy}
      title={found ? "Read" : hasResume ? "Replace the resume" : "Add a resume"}
      subtitle={found ? undefined : "PDF, Word (.docx) or plain text. Up to 5 MB."}
    >
      {visible ? (
        found ? (
          <View>
            {found.length === 0 ? (
              <Text style={t.body}>
                The text was read, but none of the words in it are skills the matcher knows. The resume is on file; add
                the skills by hand.
              </Text>
            ) : (
              <>
                <Text style={t.body}>
                  {found.length} {found.length === 1 ? "skill" : "skills"} read from it. Anything typed by hand is
                  still there.
                </Text>
                <View style={[chipRow, { marginTop: space.md }]}>
                  {found.map((sk) => (
                    <View key={sk} style={[st.skill, st.skillNew]}>
                      <Text style={[t.small, { color: colors.accent, fontFamily: fonts.bodySemi }]}>{sk}</Text>
                    </View>
                  ))}
                </View>
              </>
            )}
            <View style={{ marginTop: space.lg }}>
              <Button
                label="Done"
                onPress={() => {
                  setFound(null);
                  onClose();
                }}
              />
            </View>
          </View>
        ) : (
          <View>
            <Pressable
              onPress={() => pick.mutate()}
              disabled={busy}
              style={st.drop}
              accessibilityRole="button"
              accessibilityLabel="Choose a file"
            >
              <Icon name="file" size={26} color={colors.accent} />
              <Text style={[t.body, { fontFamily: fonts.bodySemi, marginTop: space.sm }]}>
                {busy ? "Reading it…" : "Choose a file"}
              </Text>
              <Text style={t.small}>From the phone, or a cloud drive</Text>
            </Pressable>

            <View style={st.note}>
              <Text style={t.small}>
                Only the text is kept. The file is read once, the skills it mentions are added to the list, and then
                it is dropped — it cannot be downloaded again, by anyone.
              </Text>
            </View>

            {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.md }]}>{error}</Text> : null}

            <View style={{ marginTop: space.lg }}>
              <Button variant="quiet" label="Cancel" onPress={onClose} />
            </View>
          </View>
        )
      ) : null}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ *
 * The skills
 * ------------------------------------------------------------------ */

function SkillsSheet({
  visible,
  onClose,
  employeId,
  skills,
}: {
  visible: boolean;
  onClose: () => void;
  employeId: string;
  skills: string[];
}) {
  const { setSkills } = useProfileActions(employeId);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={setSkills.isPending}
      title="Skills"
      subtitle="What work is matched on. Tap one to drop it."
    >
      {visible ? (
        <SkillsBody
          start={skills}
          busy={setSkills.isPending}
          error={setSkills.isError ? errorText(setSkills.error) : null}
          onSave={(list) => setSkills.mutate(list, { onSuccess: onClose })}
          onCancel={onClose}
        />
      ) : null}
    </Sheet>
  );
}

function SkillsBody({
  start,
  busy,
  error,
  onSave,
  onCancel,
}: {
  start: string[];
  busy: boolean;
  error: string | null;
  onSave: (list: string[]) => void;
  onCancel: () => void;
}) {
  const [list, setList] = useState(start);
  const [adding, setAdding] = useState("");

  const add = () => {
    const word = adding.trim().toLowerCase();
    if (!word || list.includes(word)) return setAdding("");
    setList((l) => [...l, word]);
    setAdding("");
  };

  return (
    <View>
      {list.length === 0 ? (
        <Empty title="Nothing yet" body="Add the tools and languages they actually work in." />
      ) : (
        <View style={chipRow}>
          {list.map((sk) => (
            <Chip key={sk} small label={`${sk}  ×`} on onPress={() => setList((l) => l.filter((x) => x !== sk))} />
          ))}
        </View>
      )}

      <View style={{ marginTop: space.lg }}>
        <Field
          label="Add one"
          value={adding}
          onChangeText={setAdding}
          placeholder="kubernetes"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="done"
          onSubmitEditing={add}
          editable={!busy}
        />
        <Button variant="quiet" label="Add" disabled={!adding.trim()} onPress={add} />
      </View>

      <Text style={[t.small, { marginTop: space.sm }]}>
        The list is cleaned on the way in — lower-cased, trimmed and de-duplicated — so &ldquo;React&rdquo; and
        &ldquo;react&rdquo; are one skill.
      </Text>

      {error ? <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text> : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button label="Save" icon="tick" loading={busy} onPress={() => onSave(list)} />
        <Button variant="quiet" label="Cancel" onPress={onCancel} />
      </View>
    </View>
  );
}

const st = {
  pad: { paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: colors.surface },
  skill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.bg,
  },
  skillNew: { borderColor: colors.accent, backgroundColor: colors.wash },
  drop: {
    borderWidth: 1,
    borderStyle: "dashed" as const,
    borderColor: colors.dim,
    paddingVertical: space.xl,
    alignItems: "center" as const,
  },
  note: {
    borderWidth: 1.5,
    borderColor: colors.warn,
    padding: space.md,
    marginTop: space.lg,
  },
};
