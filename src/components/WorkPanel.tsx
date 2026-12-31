import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Field, Pill, Row, Section } from "./ui";
import { Sheet } from "./Sheet";
import {
  api,
  errorText,
  fetchTicketFile,
  fmtDay,
  uploadDeliveryFile,
  type Delivery,
  type FreelancerTicketView,
  type MyWork,
} from "../lib/api";
import { keys } from "../lib/query";
import { MAX_TICKET, fileSizeWords, pickUploads } from "../lib/upload";
import { openBlob } from "../lib/attach";
import { colors, hairline, radius, space, type as t } from "../theme";

/**
 * Your work — the freelancer's half of a delivery.
 *
 * Files are staged first and handed in second, which is the server's order and
 * also the honest one: an upload is not a submission, and nobody on the team
 * sees a staged file. So the panel keeps the two plainly apart — a list of
 * what is waiting to go, with a way to take any of it back off, and below it
 * the note and links that turn the pile into a delivery.
 *
 * What shows depends only on the ticket's status, never on the bid:
 *   IN_PROGRESS  the form, because the work is mine and not yet in
 *   SUBMITTED    it is with the team; nothing to do but wait
 *   PAID         done, and the money is in the wallet
 * A delivery sent back marked CHANGES_REQUESTED puts the form back, with a
 * line about how many rounds are left.
 */
export function WorkPanel({
  ticketId,
  status,
  work,
}: {
  ticketId: string;
  status: string;
  work: MyWork;
}) {
  const qc = useQueryClient();
  const [note, setNote] = useState("");
  const [links, setLinks] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [why, setWhy] = useState("");

  const working = status === "IN_PROGRESS";
  const staged = work.pendingFiles.reduce((n, f) => n + f.size, 0);

  /* Every one of these answers with the work as it now stands, so the panel is
     right before the refetch lands — and the refetch is still asked for, since
     the ticket's own status changes with it. */
  const settle = (w: MyWork) => {
    qc.setQueryData<FreelancerTicketView>(keys.boardTicket(ticketId), (old) => (old ? { ...old, work: w } : old));
    void qc.invalidateQueries({ queryKey: keys.boardTicket(ticketId) });
  };

  const add = useMutation({
    mutationFn: async () => {
      const { files, refused } = await pickUploads();
      if (!files.length) return { refused, sent: 0 };
      let room = MAX_TICKET - staged;
      let sent = 0;
      for (const f of files) {
        if (f.size > room) {
          refused.push(`“${f.name}” would put this ticket over 500 MB.`);
          continue;
        }
        const r = await uploadDeliveryFile(ticketId, f);
        settle(r.work);
        room -= f.size;
        sent += 1;
      }
      return { refused, sent };
    },
    onMutate: () => {
      setAdding(true);
      setTrouble(null);
    },
    onSuccess: (r) => setTrouble(r.refused.length ? r.refused.join("\n") : null),
    onError: (e) => setTrouble(errorText(e, "The file could not be sent.")),
    onSettled: () => setAdding(false),
  });

  const remove = useMutation({
    mutationFn: (fileId: string) => api.freelancerRemoveWorkFile(ticketId, fileId),
    onSuccess: (r) => settle(r.work),
    onError: (e) => setTrouble(errorText(e)),
  });

  const hand = useMutation({
    mutationFn: () => {
      const list = links
        .split(/\s+/)
        .map((x) => x.trim())
        .filter(Boolean);
      return api.freelancerDeliver(ticketId, {
        note: note.trim(),
        links: list,
        fileIds: work.pendingFiles.map((f) => f.id),
      });
    },
    onSuccess: (r) => {
      settle(r.work);
      setNote("");
      setLinks("");
      setTrouble(null);
    },
    onError: (e) => setTrouble(errorText(e, "That could not be handed in.")),
  });

  const drop = useMutation({
    mutationFn: () => api.freelancerDropWork(ticketId, why.trim()),
    onSuccess: () => {
      setDropping(false);
      setWhy("");
      void qc.invalidateQueries({ queryKey: keys.boardTicket(ticketId) });
      void qc.invalidateQueries({ queryKey: keys.myBids });
      void qc.invalidateQueries({ queryKey: keys.board });
    },
    onError: (e) => setTrouble(errorText(e)),
  });

  /** Everything the server would refuse, said here instead of by a 400. */
  function wrong(): string | null {
    const list = links.split(/\s+/).map((x) => x.trim()).filter(Boolean);
    if (note.trim().length < 3) return "Say what you are handing in.";
    if (!list.length && !work.pendingFiles.length) return "Add a file or a link to the work.";
    if (list.some((u) => !/^https?:\/\//i.test(u))) return "Links must start with http:// or https://.";
    return null;
  }

  const sentBack = work.deliveries.some((d) => d.status === "CHANGES_REQUESTED");
  const busy = add.isPending || hand.isPending || remove.isPending || adding;

  return (
    <>
      <Section
        label="YOUR WORK"
        right={work.deliveries.length ? <Text style={t.label}>{work.deliveries.length} HANDED IN</Text> : undefined}
      >
        {status === "PAID" ? (
          <View style={s.good}>
            <Text style={[t.body, { color: colors.ink }]}>Accepted and paid.</Text>
            <Text style={[t.small, { marginTop: 2 }]}>
              The full amount is in your wallet. Withdraw it whenever you like.
            </Text>
          </View>
        ) : null}

        {status === "SUBMITTED" ? (
          <View style={s.wash}>
            <Text style={t.body}>Your work is with the team.</Text>
            <Text style={[t.small, { marginTop: 2 }]}>You will hear back when they have looked at it.</Text>
          </View>
        ) : null}

        {/* Newest first: the one being talked about is the last one sent. */}
        {[...work.deliveries].reverse().map((d, i) => (
          <DeliveryCard
            key={d.id}
            d={d}
            ticketId={ticketId}
            first={i === 0 && status !== "PAID" && status !== "SUBMITTED"}
          />
        ))}

        {!work.deliveries.length && !working ? (
          <Row first title="Nothing handed in yet" meta="It appears here once you send it" />
        ) : null}
      </Section>

      {working ? (
        <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.md }}>
          {sentBack ? (
            <Text style={t.small}>
              {work.revisionsLeft > 0
                ? `The team can ask for changes ${work.revisionsLeft} more ${work.revisionsLeft === 1 ? "time" : "times"}.`
                : "This is the last round of changes."}
            </Text>
          ) : null}

          <View>
            <Text style={t.label}>FILES</Text>
            {work.pendingFiles.map((f) => (
              <View key={f.id} style={s.staged}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={t.body} numberOfLines={1}>
                    {f.name}
                  </Text>
                  <Text style={[t.small, { marginTop: 1 }]}>{fileSizeWords(f.size)} · only you can see it</Text>
                </View>
                <Button
                  variant="quiet"
                  label="Remove"
                  loading={remove.isPending && remove.variables === f.id}
                  disabled={busy}
                  onPress={() => remove.mutate(f.id)}
                />
              </View>
            ))}
            <View style={{ marginTop: work.pendingFiles.length ? space.sm : space.xs }}>
              <Button
                variant="secondary"
                icon="clip"
                label={adding ? "Sending…" : "Add files"}
                loading={adding}
                disabled={busy}
                onPress={() => add.mutate()}
              />
            </View>
            <Text style={[t.small, { marginTop: space.xs }]}>
              Up to 50 MB a file, 500 MB on this ticket. Documents, images, design files, media and archives; put code
              in a .zip or share a repository link. Only you see them until you hand them in.
            </Text>
          </View>

          <Field
            label="LINKS (OPTIONAL)"
            value={links}
            onChangeText={setLinks}
            placeholder="https://"
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={{ minHeight: 60 }}
          />
          <Text style={[t.small, { marginTop: -space.sm }]}>
            A preview, a repository or a design file. One per line.
          </Text>

          <Field
            label="NOTE TO THE TEAM"
            value={note}
            onChangeText={setNote}
            placeholder="What's done, how to check it, anything left out…"
            multiline
            maxLength={4000}
            style={{ minHeight: 90 }}
          />

          {trouble ? (
            <View style={s.trouble}>
              <Text style={t.small}>{trouble}</Text>
            </View>
          ) : null}

          <Button
            label="Hand in the work"
            loading={hand.isPending}
            disabled={busy}
            onPress={() => {
              const bad = wrong();
              if (bad) return setTrouble(bad);
              setTrouble(null);
              hand.mutate();
            }}
          />
          <Button variant="quiet" label="Stop work" disabled={busy} onPress={() => setDropping(true)} />
        </View>
      ) : null}

      <Sheet
        visible={dropping}
        onClose={() => setDropping(false)}
        title="Stop work on this ticket?"
        subtitle="You will not be paid for it, and the ticket goes back on the board for someone else. This cannot be undone."
      >
        <Field
          label="WHY YOU ARE STOPPING"
          value={why}
          onChangeText={setWhy}
          placeholder="In a few words"
          maxLength={300}
          multiline
        />
        <Button
          label="Stop work"
          loading={drop.isPending}
          disabled={why.trim().length < 3}
          onPress={() => drop.mutate()}
        />
        <View style={{ height: space.sm }} />
        <Button variant="quiet" label="Keep working" onPress={() => setDropping(false)} />
      </Sheet>
    </>
  );
}

/** One delivery already sent, and what the team said about it. */
function DeliveryCard({ d, ticketId, first }: { d: Delivery; ticketId: string; first: boolean }) {
  const [opening, setOpening] = useState<string | null>(null);
  const open = async (fileId: string, name: string, mime: string) => {
    setOpening(fileId);
    try {
      await openBlob(name, mime || "application/octet-stream", await fetchTicketFile(ticketId, fileId));
    } catch {
      // Nothing to say here that the row does not already show: the file is
      // listed either way, and a card is not the place for an error bar.
    } finally {
      setOpening(null);
    }
  };
  const tone = d.status === "ACCEPTED" ? "ok" : d.status === "CHANGES_REQUESTED" ? "warn" : "default";
  const label = d.status === "ACCEPTED" ? "Accepted" : d.status === "CHANGES_REQUESTED" ? "Changes asked for" : "With the team";
  return (
    <View style={[s.card, first ? null : { borderTopWidth: hairline, borderTopColor: colors.line }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
        <Text style={t.h3}>Version {d.version}</Text>
        <Pill label={label} tone={tone} />
        <Text style={[t.small, { marginLeft: "auto" }]}>{fmtDay(d.createdAt)}</Text>
      </View>
      <Text style={[t.body, { marginTop: space.xs }]}>{d.note}</Text>

      {d.links.map((u) => (
        <Text key={u} style={[t.small, { marginTop: 2, color: colors.accent }]} numberOfLines={1} onPress={() => void Linking.openURL(u)}>
          {u}
        </Text>
      ))}
      {d.files.map((f) => (
        <Text
          key={f.id}
          style={[t.small, { marginTop: 2, color: colors.accent }]}
          numberOfLines={1}
          onPress={() => void open(f.id, f.name, f.mime)}
        >
          {f.name} · {opening === f.id ? "opening…" : fileSizeWords(f.size)}
        </Text>
      ))}

      {d.reviewNote ? (
        <View style={s.said}>
          <Text style={t.small}>
            {d.reviewedBy ? `${d.reviewedBy}: ` : "Review: "}
            {d.reviewNote}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { paddingHorizontal: space.xl, paddingVertical: space.md },
  said: {
    marginTop: space.sm,
    paddingLeft: space.sm,
    borderLeftWidth: 2,
    borderLeftColor: colors.line,
  },
  staged: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginTop: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderWidth: hairline,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    borderRadius: radius.button,
  },
  good: {
    marginHorizontal: space.xl,
    marginTop: space.sm,
    padding: space.md,
    backgroundColor: colors.okWash,
    borderWidth: hairline,
    borderColor: colors.ok,
    borderRadius: radius.button,
  },
  wash: {
    marginHorizontal: space.xl,
    marginTop: space.sm,
    padding: space.md,
    backgroundColor: colors.wash,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  trouble: {
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderWidth: hairline,
    borderColor: colors.warn,
    borderRadius: radius.button,
  },
});
