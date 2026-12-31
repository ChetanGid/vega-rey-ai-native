import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, LargeTitle, Loading, Pill, Row, Screen, Section } from "../../../src/components/ui";
import { Icon } from "../../../src/components/Icon";
import {
  api,
  errorText,
  fetchMyResume,
  fmtDay,
  fmtMoney,
  type FreelancerMe,
  type FreelancerProfileBody,
  type ResumeFields,
} from "../../../src/lib/api";
import { useAuth } from "../../../src/lib/auth";
import { fileSize, openBlob, pickDocument } from "../../../src/lib/attach";
import { useFlash } from "../../../src/lib/flash";
import { useNotifications } from "../../../src/lib/notifications";
import { keys } from "../../../src/lib/query";
import { colors, fonts, hairline, radius, space, type as t } from "../../../src/theme";

/* The four kinds of file the server reads (projects/resume.ts). Checked by
   name, which is how the server decides too — not by the MIME type, which on
   Android is whatever the app that handed the file over felt like saying. */
const RESUME_EXT = /\.(pdf|docx|txt|md)$/i;
/** The server's own ceiling for a résumé, under the 25 MB this app allows
 *  elsewhere. A phone should not spend a minute encoding 9 MB to be told no
 *  at the end of it. */
const MAX_RESUME = 5 * 1024 * 1024;

/** The fields a résumé can fill, in the order the review panel shows them.
 *  Email is not among them: the account's address is what you sign in with,
 *  and the profile call will not change it. */
type FoundKey = Exclude<keyof ResumeFields, "email">;
const FOUND: { key: FoundKey; label: string }[] = [
  { key: "fullName", label: "Full name" },
  { key: "headline", label: "Headline" },
  { key: "phone", label: "Mobile number" },
  { key: "location", label: "Location" },
  { key: "experienceYears", label: "Experience (years)" },
  { key: "skills", label: "Skills" },
  { key: "categories", label: "Work you want" },
  { key: "languages", label: "Languages" },
  { key: "bio", label: "Summary" },
  { key: "linkedinUrl", label: "LinkedIn" },
  { key: "githubUrl", label: "GitHub" },
  { key: "portfolioUrl", label: "Portfolio" },
];

const asText = (v: string | number | string[] | null) =>
  Array.isArray(v) ? v.join(", ") : v === null ? "" : String(v);

/** The server takes https:// links and nothing else. A résumé rarely writes
 *  one — it says "linkedin.com/in/jane", or an http:// link — and a row that
 *  would always be refused is worth less than one quietly made to work. */
function asLink(v: string | null): string | null {
  const s = (v ?? "").trim();
  if (!s) return null;
  if (/^https:\/\//i.test(s)) return s;
  if (/^http:\/\//i.test(s)) return `https://${s.slice(7)}`;
  return `https://${s.replace(/^\/+/, "")}`;
}

/** A found value as the panel shows it. Work categories come back as ids, so
 *  they are put through the catalog for the names the board uses. */
function textOf(f: ResumeFields, key: FoundKey, labelOf: (id: string) => string): string {
  if (key === "categories") return (f.categories ?? []).map(labelOf).join(", ");
  if (key === "linkedinUrl" || key === "githubUrl" || key === "portfolioUrl") return asLink(f[key]) ?? "";
  return asText(f[key]);
}

/** The same field as the profile has it now, so a row can say what it would
 *  be replacing rather than only what was read. */
function currentOf(me: FreelancerMe, key: FoundKey, labelOf: (id: string) => string): string {
  switch (key) {
    case "fullName": return me.fullName;
    case "headline": return me.headline ?? "";
    case "phone": return me.phone ?? "";
    case "location": return me.location ?? "";
    case "experienceYears": return me.experienceYears === null ? "" : String(me.experienceYears);
    case "skills": return me.skills.join(", ");
    case "categories": return me.requestedCategories.map(labelOf).join(", ");
    case "languages": return me.languages.join(", ");
    case "bio": return me.bio ?? "";
    case "linkedinUrl": return me.linkedinUrl ?? "";
    case "githubUrl": return me.githubUrl ?? "";
    case "portfolioUrl": return me.portfolioUrl ?? "";
  }
}

/* The web applies into a form and lets you press Save afterwards. There is no
   one form here — About you and Your work are two screens — so applying is
   the save, and it is a PATCH carrying the ticked fields only.

   Every bound below is the server's own. It validates the whole body at once,
   so one over-long skill read out of a PDF would throw away the other eleven
   fields with it; trimming here is what keeps an apply from failing wholesale
   on something nobody typed. */
function patchFrom(f: ResumeFields, picked: Set<FoundKey>, me: FreelancerMe): FreelancerProfileBody {
  const body: FreelancerProfileBody = {};
  // Lists are added to what is already there, never a replacement: a résumé
  // is a second source for these, not the only one.
  const merge = (now: string[], add: string[]) =>
    [...new Set([...now, ...add].map((x) => x.trim()).filter(Boolean))].filter((x) => x.length <= 40);
  for (const key of picked) {
    switch (key) {
      case "fullName": {
        const name = (f.fullName ?? "").trim();
        if (name.length >= 2) body.fullName = name.slice(0, 200);
        break;
      }
      case "headline": body.headline = (f.headline ?? "").trim().slice(0, 150) || null; break;
      case "location": body.location = (f.location ?? "").trim().slice(0, 150) || null; break;
      case "bio": body.bio = (f.bio ?? "").trim().slice(0, 1000) || null; break;
      case "phone": {
        // Ten characters at least, or the server refuses the whole patch over
        // one short number read out of a résumé.
        const phone = (f.phone ?? "").trim();
        if (phone.length >= 10) body.phone = phone.slice(0, 20);
        break;
      }
      case "experienceYears":
        body.experienceYears = f.experienceYears === null ? null : Math.max(0, Math.min(60, Math.round(f.experienceYears)));
        break;
      case "skills": body.skills = merge(me.skills, f.skills ?? []).slice(0, 40); break;
      case "languages": body.languages = merge(me.languages, f.languages ?? []).slice(0, 20); break;
      case "categories": body.requestedCategories = [...new Set([...me.requestedCategories, ...(f.categories ?? [])])]; break;
      case "linkedinUrl": body.linkedinUrl = asLink(f.linkedinUrl); break;
      case "githubUrl": body.githubUrl = asLink(f.githubUrl); break;
      case "portfolioUrl": body.portfolioUrl = asLink(f.portfolioUrl); break;
    }
  }
  return body;
}

/* Profile — the hub.
 *
 * The web puts all of this on one page in two columns. Stacked on a phone
 * that is about 3,400px of scrolling, with the two things people come for —
 * the résumé and the hourly rate — at opposite ends of it. So: what you are
 * owed an answer to without scrolling, and four screens behind it.
 *
 * The split is by who reads it. About you and Your work are what a leader
 * sees before approving; Signing in and The agreement only you ever touch. */
export default function Profile() {
  const { freelancer, signOut } = useAuth();
  const unread = useNotifications().data?.unreadCount ?? 0;
  const qc = useQueryClient();
  const say = useFlash();
  const [opening, setOpening] = useState(false);
  /* Kept on the card rather than thrown at the flash bar. A résumé that will
     not go up needs reading twice and acting on — the server's answer names
     the fix ("if it is a scanned PDF…"), and that is no use two seconds
     later from under a toast that holds two lines. */
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [found, setFound] = useState<ResumeFields | null>(null);
  const [picked, setPicked] = useState<Set<FoundKey>>(new Set());
  const [applied, setApplied] = useState(false);

  const q = useQuery({
    queryKey: keys.freelancerMe,
    queryFn: () => api.freelancerMe().then((r) => r.me),
    initialData: freelancer ?? undefined,
  });
  const me: FreelancerMe | undefined = q.data ?? freelancer ?? undefined;

  // Only for the names of the work categories a résumé is read as being
  // about; it is a fixed list, so it is worth an hour of not asking again.
  const catalog = useQuery({ queryKey: keys.freelanceCatalog, queryFn: () => api.freelanceCatalog(), staleTime: 60 * 60_000 });
  const labelOf = (id: string) => catalog.data?.categories.find((c) => c.id === id)?.label ?? id;

  const upload = useMutation({
    mutationFn: async () => {
      setUploadError(null);
      const got = await pickDocument();
      if (!got) return null;
      if (typeof got === "string") throw new Error(got);
      if (!RESUME_EXT.test(got.name)) throw new Error("Send the résumé as a PDF, a Word file (.docx) or a text file.");
      if (got.size > MAX_RESUME) throw new Error(`That is ${fileSize(got.size)}. The most is 5 MB.`);
      return api.freelancerUploadResume(got.name, got.data);
    },
    onSuccess: (r) => {
      if (!r) return;
      setUploadError(null);
      say("Résumé sent");
      void qc.invalidateQueries({ queryKey: keys.freelancerMe });
      const read: ResumeFields = {
        ...r.extracted,
        skills: r.extracted.skills ?? [],
        categories: r.extracted.categories ?? [],
        languages: r.extracted.languages ?? [],
      };
      setFound(read);
      setApplied(false);
      /* Ticked to begin with: everything read that is not already what the
         profile says. An empty field is the clearest case of that, and the
         commonest — this is a new account's first upload. */
      setPicked(
        new Set(
          FOUND.filter((f) => {
            const v = textOf(read, f.key, labelOf);
            return v !== "" && v !== currentOf(r.me, f.key, labelOf);
          }).map((f) => f.key),
        ),
      );
    },
    onError: (e) => setUploadError(errorText(e, e instanceof Error ? e.message : "That did not upload.")),
  });

  const apply = useMutation({
    mutationFn: () => (found && me ? api.freelancerUpdateProfile(patchFrom(found, picked, me)) : Promise.resolve(null)),
    onSuccess: (r) => {
      if (!r) return;
      setApplied(true);
      say("Saved to your profile");
      void qc.invalidateQueries({ queryKey: keys.freelancerMe });
    },
    onError: (e) => say(errorText(e, e instanceof Error ? e.message : "That did not save.")),
  });

  function toggle(key: FoundKey) {
    setApplied(false);
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function closePanel() {
    setFound(null);
    setPicked(new Set());
    setApplied(false);
  }

  async function openResume() {
    setOpening(true);
    try {
      const blob = await fetchMyResume();
      await openBlob(me?.resume?.fileName ?? "resume.pdf", me?.resume?.mime ?? "application/pdf", blob);
    } catch (e) {
      say(errorText(e, "That could not be opened."));
    } finally {
      setOpening(false);
    }
  }

  if (!me) return <Screen><Loading /></Screen>;

  const standing =
    me.status === "SUSPENDED"
      ? { tone: "warn" as const, label: "STOPPED" }
      : me.status === "APPROVED"
        ? { tone: "ok" as const, label: "APPROVED" }
        : { tone: "default" as const, label: "WAITING" };

  /* The same four the server's approve() refuses without. Shown here rather
     than only on the screen that fixes each, so nobody waits on a leader who
     is waiting on them. */
  const wanted = [
    me.mfaEnabled ? null : { what: "Set up your authenticator", go: "/freelancer/profile/security" as const },
    me.agreement.current ? null : { what: "Accept the agreement", go: "/freelancer/profile/agreement" as const },
    me.hourlyRate !== null && me.rateCurrency ? null : { what: "Set your hourly rate", go: "/freelancer/profile/about" as const },
    me.requestedCategories.length ? null : { what: "Say what you want to work on", go: "/freelancer/profile/work" as const },
  ].filter(Boolean) as { what: string; go: "/freelancer/profile/security" | "/freelancer/profile/agreement" | "/freelancer/profile/about" | "/freelancer/profile/work" }[];

  const rows = found ? FOUND.filter((f) => textOf(found, f.key, labelOf) !== "") : [];

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={colors.accent} />}
      >
        <LargeTitle title={me.fullName} kicker="YOUR PROFILE" right={<Pill label={standing.label} tone={standing.tone} />} />
        <Text style={[t.small, { paddingHorizontal: space.xl }]}>
          {me.headline ?? me.email ?? "No headline yet"}
        </Text>

        {wanted.length ? (
          <Section label={me.status === "SUSPENDED" ? "WHY IT IS STOPPED" : "BEFORE A LEADER CAN APPROVE YOU"}>
            {me.status === "SUSPENDED" ? (
              <Row first title={me.suspendedReason ?? "Ask a leader what is needed."} />
            ) : (
              wanted.map((w, i) => <Row key={w.what} first={i === 0} title={w.what} onPress={() => router.push(w.go)} />)
            )}
          </Section>
        ) : null}

        <Section label="INBOX">
          <Row
            first
            title="Notifications"
            meta="Everything the app has told you"
            onPress={() => router.push("/notifications")}
            right={unread > 0 ? <Pill label={`${unread} new`} tone="accent" /> : undefined}
          />
        </Section>

        <Section label="ALL OF YOUR PROFILE">
          <Row
            first
            title="About you"
            meta="Name, headline, rate, where you are"
            onPress={() => router.push("/freelancer/profile/about")}
          />
          <Row
            title="Your work"
            meta={me.requestedCategories.length ? me.requestedCategories.map(labelOf).join(", ") : "Bio, skills, links, what you want to do"}
            onPress={() => router.push("/freelancer/profile/work")}
          />
          <Row
            title="Signing in"
            meta={me.mfaEnabled ? "Password, authenticator, backup codes" : "Your authenticator is not set up"}
            onPress={() => router.push("/freelancer/profile/security")}
          />
          <Row
            title="The agreement"
            meta={
              me.agreement.current && me.agreement.acceptedAt
                ? `Accepted ${fmtDay(me.agreement.acceptedAt)}`
                : "Not accepted yet"
            }
            onPress={() => router.push("/freelancer/profile/agreement")}
          />
        </Section>

        {/* The rate sits here as well as in the form: the server will not
            approve without it, and the team sees it beside every bid. */}
        <View style={{ flexDirection: "row", gap: space.sm, paddingHorizontal: space.xl, marginTop: space.lg }}>
          <Fact label="PER HOUR" value={me.hourlyRate !== null && me.rateCurrency ? fmtMoney(me.hourlyRate, me.rateCurrency) : "Not set"} />
          <Fact label="EXPERIENCE" value={me.experienceYears !== null ? `${me.experienceYears} ${me.experienceYears === 1 ? "year" : "years"}` : "—"} />
          <Fact label="LANGUAGES" value={me.languages.length ? String(me.languages.length) : "—"} />
        </View>

        {/* Below the four, not above them. The résumé card is tall — two
            buttons and a line of help — and with it first the four screens
            fell under the fold on a phone, which is a fine way to be told
            they are missing. It is still the one thing a leader opens, and
            the quickest way to fill the rest in. */}
        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Text style={t.label}>YOUR RÉSUMÉ</Text>
          <View style={s.card}>
            {me.resume ? (
              <>
                <Text style={t.h3} numberOfLines={1}>{me.resume.fileName}</Text>
                <Text style={[t.small, { marginTop: 1 }]}>
                  {[me.resume.size ? fileSize(me.resume.size) : null, me.resume.uploadedAt ? `sent ${fmtDay(me.resume.uploadedAt)}` : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </>
            ) : (
              <>
                <Text style={t.h3}>Nothing sent yet</Text>
                <Text style={[t.small, { marginTop: 1 }]}>A leader reads it before approving you.</Text>
              </>
            )}
            {/* Primary, like the website's: on a new account this is the first
                thing to do, and it fills in most of the rest. */}
            <View style={{ marginTop: space.md }}>
              <Button
                icon="clip"
                label={me.resume ? "Upload a new résumé" : "Upload your résumé"}
                loading={upload.isPending}
                onPress={() => upload.mutate()}
              />
            </View>
            {me.resume ? (
              <View style={{ marginTop: space.sm }}>
                <Button variant="secondary" label="Open it" loading={opening} onPress={() => void openResume()} />
              </View>
            ) : null}
            {uploadError ? (
              <View style={s.trouble}>
                <Text style={[t.small, { color: colors.warn }]}>{uploadError}</Text>
              </View>
            ) : (
              <Text style={[t.small, { marginTop: space.sm }]}>
                PDF, Word (.docx) or text, up to 5 MB. We read it and offer what we find.
              </Text>
            )}
          </View>
        </View>

        {/* What the server read out of it. Offered, never applied on its own:
            nothing moves until something here is ticked. */}
        {found ? (
          <View style={{ paddingHorizontal: space.xl, marginTop: space.lg }}>
            <View style={[s.card, { marginTop: 0, padding: 0, backgroundColor: colors.wash, borderColor: colors.accent }]}>
              <View style={{ padding: space.md }}>
                <Text style={t.h3}>
                  {rows.length
                    ? `We found ${rows.length} ${rows.length === 1 ? "detail" : "details"} in your résumé`
                    : "We could not read any profile details from it"}
                </Text>
                <Text style={[t.small, { marginTop: 2 }]}>
                  {rows.length
                    ? "Tick what to use. Applying saves it to your profile."
                    : "The file is kept either way — a leader still reads it. Fill the rest in yourself below."}
                </Text>
              </View>

              {rows.map((f) => {
                const on = picked.has(f.key);
                const now = currentOf(me, f.key, labelOf);
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => toggle(f.key)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={f.label}
                    style={({ pressed }) => [s.found, s.foundRule, pressed ? { opacity: 0.6 } : null]}
                  >
                    <View style={[s.box, on ? s.boxOn : null]}>
                      {on ? <Icon name="tick" size={14} color={colors.accentInk} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={t.label}>{f.label}</Text>
                      <Text style={[t.body, { marginTop: 1 }]}>{textOf(found, f.key, labelOf)}</Text>
                      {now ? <Text style={[t.small, { marginTop: 1 }]} numberOfLines={2}>Now: {now}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}

              <View style={{ padding: space.md, gap: space.sm }}>
                {rows.length ? (
                  <Button
                    label={applied ? "Applied" : picked.size ? `Apply ${picked.size} to my profile` : "Tick something to apply"}
                    disabled={picked.size === 0 || applied}
                    loading={apply.isPending}
                    onPress={() => apply.mutate()}
                  />
                ) : null}
                <Button variant="quiet" label="Close" onPress={closePanel} />
                {applied ? (
                  <Text style={[t.small, { color: colors.ok }]}>
                    Saved. Check it in About you and Your work.
                  </Text>
                ) : null}
              </View>
            </View>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Button variant="secondary" label="Sign out" onPress={() => void signOut()} />
        </View>
      </ScrollView>
    </Screen>
  );
}

/* One of the three tiles under the résumé.
 *
 * A third of a phone's width, less the page margins and the gaps, leaves
 * about 75px inside a tile. The app's standard 11px label with its 0.8
 * letter-spacing needs more than that for a word like EXPERIENCE, and a
 * wrapped one reads as "EXPERIENC / E" — which is how it looked. So these
 * tiles use a tighter label of their own, held to one line and allowed to
 * shrink a little further on a narrow screen or at a large display size,
 * rather than breaking a word in half. Clipping it would be no better than
 * wrapping it: half a word either way. */
function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View style={[s.card, { flex: 1, paddingVertical: space.md, paddingHorizontal: space.sm }]}>
      <Text style={s.factLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {label}
      </Text>
      <Text style={s.factValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {value}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    marginTop: 6,
    padding: space.md,
    backgroundColor: colors.surface,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.card,
  },
  found: {
    flexDirection: "row",
    gap: space.sm,
    alignItems: "flex-start",
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  foundRule: { borderTopWidth: hairline, borderTopColor: colors.line },
  /* Big enough to hit without aiming: the whole row takes the tap, but the
     box is what says it is a choice rather than a link onwards. */
  box: {
    width: 22,
    height: 22,
    marginTop: 2,
    borderRadius: radius.button,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.accent },
  factLabel: {
    fontFamily: fonts.bodySemi,
    fontSize: 10,
    lineHeight: 13,
    letterSpacing: 0.3,
    textTransform: "uppercase",
    color: colors.muted,
  },
  factValue: { fontFamily: fonts.display, fontSize: 17, lineHeight: 22, color: colors.ink, marginTop: 2 },
  trouble: {
    marginTop: space.sm,
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderRadius: radius.button,
  },
});
