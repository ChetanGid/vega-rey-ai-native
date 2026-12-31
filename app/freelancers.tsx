import { Children, type ReactNode, useMemo, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Empty,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  OfflineBar,
  Pill,
  Row,
  Screen,
  Skeleton,
} from "../src/components/ui";
import { Chip, chipRow, Sheet } from "../src/components/Sheet";
import {
  api,
  errorText,
  fetchFreelancerResume,
  fmtDay,
  type Freelancer,
  type FreelancerStatus,
} from "../src/lib/api";
import { openBlob } from "../src/lib/attach";
import { keys } from "../src/lib/query";
import { useOnline } from "../src/lib/useOnline";
import { colors, radius, space, type as t } from "../src/theme";

/* Freelancers — the people outside the company who bid for work.
 *
 * A separate kind of person from everyone on /people: they have their own
 * login, their own app, and no department. This screen is the staff side of
 * that — who is waiting, who may bid on what, and who has been stopped.
 *
 * One request, filtered on the phone. The server does take ?status, but the
 * whole roster is capped at 500 rows and the three chips are the same screen
 * seen three ways: fetching per chip would make switching cost a round trip
 * and lose the waiting count that the banner is built on. */

const CHIPS: { key: FreelancerStatus; label: string }[] = [
  { key: "PENDING", label: "Waiting" },
  { key: "APPROVED", label: "Approved" },
  { key: "SUSPENDED", label: "Suspended" },
];

const TONE: Record<FreelancerStatus, "warn" | "ok" | "accent"> = {
  PENDING: "warn",
  APPROVED: "ok",
  SUSPENDED: "accent",
};

/** "signed up today", "signed up Dec 28" — fmtDay already says Today and Yesterday. */
const since = (verb: string, at: string | null) => {
  if (!at) return "";
  const day = fmtDay(at);
  return /^(Today|Tomorrow|Yesterday)$/.test(day) ? `${verb} ${day.toLowerCase()}` : `${verb} ${day}`;
};

export default function Freelancers() {
  const qc = useQueryClient();
  const online = useOnline();
  const [tab, setTab] = useState<FreelancerStatus>("PENDING");
  const [openId, setOpenId] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const list = useQuery({ queryKey: keys.freelancers, queryFn: () => api.freelancers() });
  /* The category vocabulary is fixed in the server's source, not in its data:
     it changes on a deploy, never during a session. */
  const catalog = useQuery({
    queryKey: keys.freelanceCatalog,
    queryFn: () => api.freelanceCatalog(),
    staleTime: 1000 * 60 * 60 * 24,
  });

  const label = useMemo(() => {
    const m = new Map((catalog.data?.categories ?? []).map((c) => [c.id, c.label]));
    return (id: string) => m.get(id) ?? id;
  }, [catalog.data]);

  const all = useMemo(() => list.data?.freelancers ?? [], [list.data]);
  const waiting = all.filter((f) => f.status === "PENDING").length;
  const shown = useMemo(() => all.filter((f) => f.status === tab), [all, tab]);
  const open = all.find((f) => f.id === openId) ?? null;

  /* Every write answers with the whole freelancer, so the row is correct before
     the refetch lands and the sheet stays open on the new state. */
  const settle = (f: Freelancer) => {
    qc.setQueryData<{ freelancers: Freelancer[] }>(keys.freelancers, (old) =>
      old ? { freelancers: old.freelancers.map((x) => (x.id === f.id ? f : x)) } : old,
    );
    void qc.invalidateQueries({ queryKey: keys.freelancers });
  };

  const meta = (f: Freelancer) => {
    const cats = (f.status === "PENDING" ? f.requestedCategories : f.categories).map(label);
    const jobs = f.work.length;
    return [
      cats.slice(0, 2).join(", ") || undefined,
      f.location ?? undefined,
      f.status === "SUSPENDED"
        ? since("stopped", f.suspendedAt)
        : f.status === "APPROVED"
          ? jobs
            ? `${jobs} ${jobs === 1 ? "job" : "jobs"}`
            : "no jobs yet"
          : since(f.joinedVia === "INVITE" ? "invited" : "signed up", f.createdAt),
    ]
      .filter(Boolean)
      .join(" · ");
  };

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      {!online ? <OfflineBar /> : null}
      <LargeTitle
        title="Freelancers"
        kicker="PEOPLE OUTSIDE"
        right={
          <Button variant="quiet" iconOnly icon="addPerson" label="Invite someone" onPress={() => setInviting(true)} />
        }
      />

      <View style={[chipRow, { paddingHorizontal: space.lg, paddingTop: space.md }]}>
        {CHIPS.map((c) => (
          <Chip key={c.key} label={c.label} small on={tab === c.key} onPress={() => setTab(c.key)} />
        ))}
      </View>

      {/* The one thing this screen is for. Only while there is something to do,
          and only on the Waiting chip, where the rows below it are the answer. */}
      {waiting > 0 && tab === "PENDING" ? (
        <View style={s.banner}>
          <Text style={[t.label, { color: colors.accent }]}>WAITING ON YOU</Text>
          <Text style={[t.body, { marginTop: 6 }]}>
            {waiting === 1
              ? "One person is waiting and cannot bid until someone checks them."
              : `${waiting} people are waiting and cannot bid until someone checks them.`}
          </Text>
        </View>
      ) : null}

      {list.isPending ? (
        <Skeleton rows={6} />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} {...errorParts(list.error)} onRetry={() => void list.refetch()} />
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingTop: space.lg, paddingBottom: space.xxl }}
          refreshControl={
            <RefreshControl
              refreshing={list.isRefetching}
              onRefresh={() => void list.refetch()}
              tintColor={colors.accent}
            />
          }
        >
          {shown.length === 0 ? (
            <Empty
              title={
                tab === "PENDING"
                  ? "No one is waiting"
                  : tab === "APPROVED"
                    ? "No one is approved yet"
                    : "No one is suspended"
              }
              body={
                all.length
                  ? "The other chips above hold the rest."
                  : "Invite someone, or wait for a sign-up. Nobody can bid until a leader approves them."
              }
            />
          ) : (
            shown.map((f, i) => (
              <Row
                key={f.id}
                first={i === 0}
                title={f.fullName}
                meta={meta(f)}
                right={<Pill label={f.status} tone={TONE[f.status]} />}
                onPress={() => setOpenId(f.id)}
              />
            ))
          )}
        </ScrollView>
      )}

      <Person
        person={open}
        label={label}
        categories={catalog.data?.categories ?? []}
        onClose={() => setOpenId(null)}
        onSettled={settle}
      />
      <Invite visible={inviting} onClose={() => setInviting(false)} />
    </Screen>
  );
}

/* ------------------------------------------------------------------ *
 * One freelancer
 *
 * The board draws an action bar pinned under the list, acting on whichever
 * person is selected. On a phone that bar has no room for the thing it needs
 * most — what the person actually asked to work on — so it is a sheet, which
 * is the same bar with the facts above it.
 * ------------------------------------------------------------------ */
function Person({
  person,
  label,
  categories,
  onClose,
  onSettled,
}: {
  person: Freelancer | null;
  label: (id: string) => string;
  categories: { id: string; label: string }[];
  onClose: () => void;
  onSettled: (f: Freelancer) => void;
}) {
  /* Mounted only while someone is open, so every field in it starts from that
     person with no effect resetting anything. */
  return person ? (
    <PersonBody
      key={person.id}
      person={person}
      label={label}
      categories={categories}
      onClose={onClose}
      onSettled={onSettled}
    />
  ) : null;
}

function PersonBody({
  person,
  label,
  categories,
  onClose,
  onSettled,
}: {
  person: Freelancer;
  label: (id: string) => string;
  categories: { id: string; label: string }[];
  onClose: () => void;
  onSettled: (f: Freelancer) => void;
}) {
  const [picked, setPicked] = useState<string[]>(
    person.categories.length ? person.categories : person.requestedCategories,
  );
  const [reason, setReason] = useState("");
  const [arming, setArming] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);

  const done = (f: Freelancer) => {
    onSettled(f);
    setArming(false);
    setReason("");
    setNote(null);
  };
  const failed = (e: unknown) => setNote(errorText(e));

  const approve = useMutation({
    mutationFn: () => api.approveFreelancer(person.id, picked),
    onSuccess: (d) => done(d.freelancer),
    onError: failed,
  });
  const recategorise = useMutation({
    mutationFn: () => api.setFreelancerCategories(person.id, picked),
    onSuccess: (d) => done(d.freelancer),
    onError: failed,
  });
  const suspend = useMutation({
    mutationFn: () => api.suspendFreelancer(person.id, reason.trim()),
    onSuccess: (d) => done(d.freelancer),
    onError: failed,
  });
  const reinstate = useMutation({
    mutationFn: () => api.reinstateFreelancer(person.id),
    onSuccess: (d) => done(d.freelancer),
    onError: failed,
  });

  const busy =
    approve.isPending || recategorise.isPending || suspend.isPending || reinstate.isPending || fetching;

  /* The three things the server checks before it will approve anyone. Said
     here rather than discovered by pressing a button that then refuses: all
     three are in the record already. */
  const missing = [
    person.mfaEnabled ? null : "set up their authenticator app",
    person.agreement.current ? null : "accepted the current agreement",
    person.hourlyRate !== null && person.rateCurrency ? null : "set their hourly rate",
  ].filter(Boolean) as string[];

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const readResume = async () => {
    if (!person.resume) return;
    setFetching(true);
    setNote(null);
    try {
      const blob = await fetchFreelancerResume(person.id);
      const said = await openBlob(person.resume.fileName, person.resume.mime ?? "", blob);
      if (said) setNote(said);
    } catch (e) {
      failed(e);
    } finally {
      setFetching(false);
    }
  };

  const facts = [
    person.headline,
    person.location,
    person.experienceYears !== null ? `${person.experienceYears} years` : null,
    person.hourlyRate !== null ? `${person.rateCurrency ?? ""} ${person.hourlyRate}/hr`.trim() : null,
  ].filter(Boolean) as string[];

  return (
    <Sheet
      visible
      onClose={busy ? () => undefined : onClose}
      locked={busy}
      title={person.fullName}
      subtitle={[person.email, person.joinedVia === "INVITE" ? "joined from an invite" : "signed up"]
        .filter(Boolean)
        .join(" · ")}
    >
      {facts.length ? <Text style={t.body}>{facts.join(" · ")}</Text> : null}
      {person.bio ? <Text style={[t.body, { marginTop: space.sm, color: colors.muted }]}>{person.bio}</Text> : null}
      {person.skills.length ? (
        <Text style={[t.small, { marginTop: space.sm }]}>Skills: {person.skills.join(", ")}</Text>
      ) : null}
      {person.status === "SUSPENDED" && person.suspendedReason ? (
        <Text style={[t.small, { marginTop: space.sm, color: colors.accent }]}>
          Stopped: {person.suspendedReason}
        </Text>
      ) : null}

      {/* What they asked for, against what they may have. The chips are the
          decision: approving sends exactly these. */}
      {person.status !== "SUSPENDED" ? (
        <>
          <Text style={[t.label, { marginTop: space.lg }]}>
            {person.status === "PENDING" ? "THEY ASKED TO WORK ON" : "MAY BID ON"}
          </Text>
          {person.status === "PENDING" && person.requestedCategories.length ? (
            <Text style={[t.small, { marginTop: 4 }]}>
              {person.requestedCategories.map(label).join(", ")}
            </Text>
          ) : null}
          <View style={[chipRow, { marginTop: space.sm }]}>
            {categories.map((c) => (
              <Chip key={c.id} label={c.label} small on={picked.includes(c.id)} onPress={() => toggle(c.id)} />
            ))}
          </View>
          {picked.length === 0 ? (
            <Text style={[t.small, { marginTop: space.sm }]}>Allow at least one, or there is nothing to bid on.</Text>
          ) : null}
        </>
      ) : null}

      {person.work.length ? (
        <>
          <Text style={[t.label, { marginTop: space.lg }]}>WORKING ON</Text>
          {person.work.map((w) => (
            <Text key={w.ticketId} style={[t.small, { marginTop: 4 }]}>
              {[w.title, w.project?.name, w.status].filter(Boolean).join(" · ")}
            </Text>
          ))}
        </>
      ) : null}

      {person.status === "PENDING" && missing.length ? (
        <Text style={[t.small, { marginTop: space.lg, color: colors.warn }]}>
          Not ready yet: they have not {missing.join(", nor ")}. Approving will be refused until they do.
        </Text>
      ) : null}

      {note ? <Text style={[t.small, { marginTop: space.lg, color: colors.accent }]}>{note}</Text> : null}

      {/* Suspending asks why, because the server stores the reason and shows it
          back on the row. Armed in two steps so a mis-tap cannot end someone. */}
      {arming ? (
        <View style={{ marginTop: space.lg }}>
          <Field
            label="WHY"
            value={reason}
            onChangeText={setReason}
            placeholder="What stops them bidding"
            multiline
            autoFocus
          />
          <Bar>
            <Button
              label="Suspend"
              onPress={() => suspend.mutate()}
              loading={suspend.isPending}
              disabled={reason.trim().length < 3}
            />
            <Button label="Keep them" variant="secondary" onPress={() => setArming(false)} />
          </Bar>
          <Text style={[t.small, { marginTop: space.sm }]}>
            Suspending someone keeps their history and stops new bids.
          </Text>
        </View>
      ) : (
        <View style={{ marginTop: space.lg }}>
          <Bar>
            {person.status === "PENDING" ? (
              <Button
                label="Approve"
                onPress={() => approve.mutate()}
                loading={approve.isPending}
                disabled={!picked.length || missing.length > 0}
              />
            ) : person.status === "APPROVED" ? (
              <Button
                label="Save categories"
                onPress={() => recategorise.mutate()}
                loading={recategorise.isPending}
                disabled={!picked.length || same(picked, person.categories)}
              />
            ) : (
              <Button label="Reinstate" onPress={() => reinstate.mutate()} loading={reinstate.isPending} />
            )}
            <Button
              label={person.resume ? "Read résumé" : "No résumé"}
              variant="secondary"
              icon="file"
              onPress={() => void readResume()}
              loading={fetching}
              disabled={!person.resume}
            />
          </Bar>
          {person.status !== "SUSPENDED" ? (
            <>
              <View style={{ marginTop: space.sm }}>
                <Button label="Suspend" variant="quiet" onPress={() => setArming(true)} />
              </View>
              <Text style={[t.small, { marginTop: space.sm }]}>
                Suspending someone keeps their history and stops new bids.
              </Text>
            </>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

/** The board's action bar: equal halves, however many are in it. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <View style={s.bar}>
      {Children.map(children, (c) => (c ? <View style={s.grow}>{c}</View> : null))}
    </View>
  );
}

/** Same members, order ignored. */
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/* ------------------------------------------------------------------ *
 * Inviting one
 *
 * The server stores the invite and hands back the link; it sends nothing. So
 * the link is the result, and copying it is the last step — a sheet that
 * closed on success would throw away the only copy of it.
 * ------------------------------------------------------------------ */
function Invite({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return visible ? <InviteBody onClose={onClose} /> : null;
}

function InviteBody({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const invite = useMutation({
    mutationFn: () => api.inviteFreelancer(email.trim(), fullName),
    onSuccess: (d) => {
      setLink(d.link);
      setNote(null);
      void qc.invalidateQueries({ queryKey: keys.freelancerInvites });
    },
    onError: (e) => setNote(errorText(e)),
  });

  /* The invites already out. Worth showing beside the form rather than on a
     screen of their own: the question "has this person been invited already?"
     only ever comes up while inviting somebody. */
  const pending = useQuery({ queryKey: keys.freelancerInvites, queryFn: () => api.freelancerInvites() });
  const revoke = useMutation({
    mutationFn: (inviteId: string) => api.revokeFreelancerInvite(inviteId),
    onSuccess: () => {
      setNote(null);
      void qc.invalidateQueries({ queryKey: keys.freelancerInvites });
    },
    onError: (e) => setNote(errorText(e)),
  });
  const open = (pending.data?.invites ?? []).filter((x) => x.status === "OPEN");

  const ok = /\S+@\S+\.\S+/.test(email.trim());

  return (
    <Sheet
      visible
      onClose={invite.isPending ? () => undefined : onClose}
      locked={invite.isPending}
      title={link ? "Pass this on" : "Invite a freelancer"}
      subtitle={
        link
          ? "The link works once, for this address, and expires."
          : "They set their own password, accept the agreement and set up an authenticator before they can bid."
      }
    >
      {link ? (
        <>
          <Text style={[t.mono, { color: colors.ink }]} selectable>
            {link}
          </Text>
          <View style={{ marginTop: space.lg }}>
            <Bar>
              <Button
                label={copied ? "Copied" : "Copy the link"}
                icon={copied ? "tick" : "copy"}
                onPress={() => {
                  void Clipboard.setStringAsync(link).then(() => setCopied(true));
                }}
              />
              <Button label="Done" variant="secondary" onPress={onClose} />
            </Bar>
          </View>
        </>
      ) : (
        <>
          <Field
            label="EMAIL"
            value={email}
            onChangeText={setEmail}
            placeholder="them@example.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoFocus
          />
          <Field
            label="NAME, IF YOU KNOW IT"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Optional"
            autoCapitalize="words"
          />
          {note ? <Text style={[t.small, { color: colors.accent, marginBottom: space.lg }]}>{note}</Text> : null}
          <Bar>
            <Button label="Send the invite" onPress={() => invite.mutate()} loading={invite.isPending} disabled={!ok} />
            <Button label="Cancel" variant="secondary" onPress={onClose} />
          </Bar>
          <Text style={[t.small, { marginTop: space.sm }]}>
            A new link for the same address replaces any earlier one still open.
          </Text>

          {open.length ? (
            <>
              <Text style={[t.label, { marginTop: space.xl, marginBottom: space.sm }]}>STILL OUT THERE</Text>
              {open.map((x, i) => (
                <Row
                  key={x.id}
                  first={i === 0}
                  title={x.fullName ?? x.email}
                  meta={[x.fullName ? x.email : null, `runs out ${fmtDay(x.expiresAt)}`].filter(Boolean).join(" · ")}
                  right={
                    <Button
                      variant="quiet"
                      label="Revoke"
                      loading={revoke.isPending && revoke.variables === x.id}
                      onPress={() => revoke.mutate(x.id)}
                    />
                  }
                />
              ))}
              <Text style={[t.small, { marginTop: space.sm }]}>
                Revoking kills the link. Nobody who has it can sign up with it afterwards.
              </Text>
            </>
          ) : null}
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  banner: {
    marginHorizontal: space.lg,
    marginTop: space.lg,
    padding: space.md,
    backgroundColor: colors.wash,
    borderRadius: radius.card,
  },
  bar: { flexDirection: "row", gap: space.sm },
  grow: { flex: 1 },
});
