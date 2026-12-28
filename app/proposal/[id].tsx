import { useState } from "react";
import { Linking, ScrollView, Text, TextInput, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import {
  Button,
  ErrorState,
  errorParts,
  Loading,
  Pill,
  Row,
  Screen,
  Section,
} from "../../src/components/ui";
import { Icon } from "../../src/components/Icon";
import { Sheet, sheetInput } from "../../src/components/Sheet";
import { openPaper } from "../../src/lib/attach";
import { errorText, fmtMoney, fmtTime, type Proposal, type ProposalStatus } from "../../src/lib/api";
import { useAuth } from "../../src/lib/auth";
import {
  amountOf,
  canAcceptOffer,
  confirmPresence,
  isAlreadyDecided,
  lastOffer,
  useProposal,
  useReviewProposal,
  wasNegotiated,
  type Settled,
} from "../../src/lib/proposals";
import { colors, fonts, hairline, radius, space, type as t } from "../../src/theme";

const LABEL: Record<ProposalStatus, string> = {
  SUBMITTED: "Submitted",
  NEGOTIATING: "Negotiating",
  PENDING_VERIFICATION: "Awaiting verification",
  VERIFIED_AND_CREDITED: "Paid",
  REJECTED: "Not approved",
};

const TONE: Record<ProposalStatus, "default" | "accent" | "ok" | "warn"> = {
  SUBMITTED: "warn",
  NEGOTIATING: "accent",
  PENDING_VERIFICATION: "warn",
  VERIFIED_AND_CREDITED: "ok",
  REJECTED: "warn",
};

/* Six things can be open over this screen. "offer" and "counter" are the same
 * endpoint from the two sides; "mismatch" is the accounts team saying the bank
 * details are wrong, which the board leaves out and the server supports. */
type Pending = "approve" | "reject" | "offer" | "counter" | "accept" | "mismatch" | null;

export default function ProposalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { me } = useAuth();
  const q = useProposal(id);
  const review = useReviewProposal(id);

  /* The confirmation the board draws as its own screen. Held here rather than
   * routed to, because the receipt is about *this* proposal and a route would
   * have to carry the whole result through params to say anything true. Set
   * from the mutation callback, which is an event, not an effect. */
  const [settled, setSettled] = useState<Settled | null>(null);
  const [sheet, setSheet] = useState<Pending>(null);
  const [note, setNote] = useState("");
  /* The figure being offered, kept as the typed string: a number would have
     to guess what "6,8" means halfway through being typed. */
  const [offer, setOffer] = useState("");

  const p = q.data?.proposal;
  const perms = q.data?.permissions;
  const last = p ? lastOffer(p) : null;
  const mine = !!p && p.createdBy.id === me?.id;
  const acceptable = !!p && canAcceptOffer(p, perms?.canProposerCounter);

  const close = () => {
    setSheet(null);
    setNote("");
    setOffer("");
  };

  const offered = Number(offer.replace(/[^\d.]/g, ""));
  /* The server's two rules for an offer: a positive amount, and a message of
     at least two characters. Both are checked here so the button can say so. */
  const offerReady = offered > 0 && note.trim().length >= 2;

  const sendOffer = () =>
    review.mutate(
      { kind: "negotiate", offeredBudget: offered, message: note.trim() },
      // No receipt: a counter-offer settles nothing. The screen simply shows
      // the new offer at the top of the record.
      { onSuccess: close },
    );

  const decide = async (kind: "approve" | "reject") => {
    const ok = await confirmPresence(
      kind === "approve" ? `Approve ${p?.ref ?? "this proposal"}` : `Decline ${p?.ref ?? "this proposal"}`,
    );
    if (!ok) return;
    review.mutate(
      kind === "approve"
        ? { kind: "approve", ...(note.trim() ? { founderNote: note.trim() } : {}) }
        : { kind: "reject", note: note.trim() },
      {
        onSuccess: (r) => {
          close();
          setSettled(r);
        },
      },
    );
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerShown: true,
          title: "Proposal",
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { fontFamily: "Fraunces_600SemiBold", color: colors.ink },
          headerTintColor: colors.accent,
        }}
      />

      {q.isPending ? (
        <Loading />
      ) : q.isError || !p ? (
        <ErrorState message={errorText(q.error)} {...errorParts(q.error)} onRetry={() => void q.refetch()} />
      ) : settled ? (
        <Receipt settled={settled} mine={mine} />
      ) : (
        <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
          {/* ---- the headline: ref, title, amount, where it stands ---- */}
          <View style={s.head}>
            <Text style={t.label}>{p.ref}</Text>
            <Text style={[t.h1, { marginTop: space.xs }]}>{p.title}</Text>
            <View style={s.amountRow}>
              <Text style={s.amount}>{fmtMoney(amountOf(p), p.currency)}</Text>
              {/* "Awaiting you" only to the one person it is actually waiting
                  on. The proposer sees their own submission as submitted,
                  because telling them it waits on them would be a lie. */}
              <Pill
                label={p.status === "SUBMITTED" && perms?.canFounderReview ? "Awaiting you" : LABEL[p.status]}
                tone={TONE[p.status]}
              />
            </View>
            {wasNegotiated(p) ? (
              <Text style={[t.small, { marginTop: space.xs }]}>
                Asked {fmtMoney(p.budget, p.currency)} · this is the latest offer
              </Text>
            ) : null}
          </View>

          <Section label="Terms">
            <Kv k="Raised by" v={p.createdBy.fullName} first />
            <Kv k="Their role" v={p.proposerPosition} />
            <Kv k="Raised" v={fmtTime(p.createdAt)} />
            <Kv k="Project" v={p.projectName} />
            {p.timeline ? <Kv k="Timeline" v={p.timeline} /> : null}
            {p.isFreelancer ? <Kv k="Engagement" v="Freelancer" /> : null}
          </Section>

          <Section label="What it covers">
            <View style={s.block}>
              <Text style={s.prose}>{p.relatedWork}</Text>
            </View>
          </Section>

          <Section label="Why it is worth it">
            <View style={s.block}>
              <Text style={t.body}>{p.expectedRoi}</Text>
            </View>
          </Section>

          {p.deliverables ? (
            <Section label="Deliverables">
              <View style={s.block}>
                <Text style={t.body}>{p.deliverables}</Text>
              </View>
            </Section>
          ) : null}

          {p.negotiations.length ? (
            <Section label={`Offers · ${p.negotiations.length}`}>
              {p.negotiations.map((n) => (
                <View key={n.id} style={s.block}>
                  <Text style={t.small}>
                    {n.by.fullName} · {n.side === "FOUNDER" ? "founder" : "proposer"} · {fmtTime(n.createdAt)}
                  </Text>
                  <Text style={[t.body, { marginTop: 3 }]}>{n.message}</Text>
                  <Text style={[t.h3, { marginTop: 4, color: colors.accent }]}>
                    Offered {fmtMoney(n.offeredBudget, p.currency)}
                  </Text>
                </View>
              ))}
            </Section>
          ) : null}

          <Papers documents={p.documents} />

          {/* Where the money would go.
           *
           * This was the last four digits only, with the tax id and the UPI
           * handle left in the payload — a judgement the phone was making on
           * its own. The web shows all four to the same people behind the
           * same permission, and a reviewer who cannot read the account they
           * are approving a payment to has to go and find a laptop. So it
           * matches the web now: same fields, same order. */}
          <Section label="Where it would be paid">
            <Kv k="Account holder" v={p.bankDetails.accountHolder} first />
            <Kv k="Bank" v={p.bankDetails.bankName} />
            <Kv k="Account" v={p.bankDetails.accountNumber} mono />
            <Kv k="IFSC / SWIFT" v={p.bankDetails.ifscOrSwift} mono />
            {p.bankDetails.upiId ? <Kv k="UPI" v={p.bankDetails.upiId} mono /> : null}
            {p.bankDetails.panOrTaxId ? <Kv k="PAN / Tax ID" v={p.bankDetails.panOrTaxId} mono /> : null}
          </Section>

          {p.founderNote ? (
            <Section label="Founder note">
              <View style={s.block}>
                <Text style={t.body}>{p.founderNote}</Text>
              </View>
            </Section>
          ) : null}

          {/* ---- what you can do about it ---- */}
          <View style={{ padding: space.lg, gap: space.sm }}>
            {perms?.canFounderReview ? (
              <>
                <Button label="Approve" icon="tick" onPress={() => setSheet("approve")} />
                {/* The way a founder gets a figure moved without turning the
                    whole thing down. It is also the only way the proposer's
                    counter-offer becomes possible at all: the server refuses
                    one until a founder has opened the negotiation. */}
                <Button
                  label={p.status === "NEGOTIATING" ? "Offer again" : "Offer a different figure"}
                  variant="secondary"
                  onPress={() => {
                    setOffer(String(amountOf(p)));
                    setSheet("offer");
                  }}
                />
                <Button label="Decline" variant="quiet" onPress={() => setSheet("reject")} />
              </>
            ) : perms?.canProposerCounter ? (
              <>
                {acceptable && last ? (
                  <>
                    <Text style={[t.small, { marginBottom: space.xs }]}>
                      {last.by.fullName} offered {fmtMoney(last.offeredBudget, p.currency)}. Accepting fixes
                      that figure and sends it to the accounts team.
                    </Text>
                    <Button
                      label={`Accept ${fmtMoney(last.offeredBudget, p.currency)}`}
                      icon="tick"
                      loading={review.isPending && sheet === null}
                      onPress={() => setSheet("accept")}
                    />
                  </>
                ) : (
                  <Text style={[t.small, { marginBottom: space.xs }]}>
                    Your counter-offer is the one on the table. Nothing to accept until the founder answers it.
                  </Text>
                )}
                <Button
                  label="Counter"
                  variant={acceptable ? "secondary" : undefined}
                  onPress={() => {
                    setOffer(String(p.budget));
                    setSheet("counter");
                  }}
                />
              </>
            ) : perms?.canVerify ? (
              <>
                <Text style={[t.small, { marginBottom: space.xs }]}>
                  Approved for {fmtMoney(amountOf(p), p.currency)}
                  {p.approvedAt ? ` on ${fmtTime(p.approvedAt)}` : ""}. Verifying the bank details credits the wallet.
                </Text>
                {/* The check is a comparison, so the two names are put next
                    to each other rather than left on opposite ends of the
                    screen. Nothing else from the bank block is repeated —
                    the account number is not what is being read against the
                    CV, and showing it again only spreads it further. */}
                <View style={s.check}>
                  <Kv k="Name on the account" v={p.bankDetails.accountHolder} first />
                  <Kv k="Who raised it" v={p.createdBy.fullName} />
                  {p.bankDetails.panOrTaxId ? <Kv k="PAN / tax id" v={p.bankDetails.panOrTaxId} mono /> : null}
                  {p.documents.hasCv || p.documents.hasSalarySlip ? (
                    <Text style={[t.small, { marginTop: space.sm }]}>
                      The papers are above, under Papers. Open them before you credit anything.
                    </Text>
                  ) : (
                    <Text style={[t.small, { marginTop: space.sm }]}>
                      Nothing was attached to this one, so there is no document to read the name against.
                    </Text>
                  )}
                </View>
                <Button
                  label="Verify and credit"
                  icon="tick"
                  loading={review.isPending && sheet === null}
                  onPress={() =>
                    review.mutate(
                      { kind: "verify" },
                      { onSuccess: (r) => setSettled(r) },
                    )
                  }
                />
                {/* The other half of the verify call, which the board never
                    draws: approved:false. Without it an accounts clerk who
                    finds the name and the account disagreeing can only credit
                    it or walk away. */}
                <Button label="The details do not match" variant="quiet" onPress={() => setSheet("mismatch")} />
              </>
            ) : (
              <Text style={t.small}>{standing(p)}</Text>
            )}

            {review.isError ? (
              <Text style={[t.small, { color: colors.accent }]}>
                {isAlreadyDecided(review.error)
                  ? "Someone decided this one first. Pull down to see where it stands now."
                  : errorText(review.error)}
              </Text>
            ) : null}
          </View>
        </ScrollView>
      )}

      {/* ---- step 3: say what it commits, then ask ---- */}
      <Sheet
        visible={sheet === "approve"}
        onClose={close}
        locked={review.isPending}
        title={`Approve ${p ? fmtMoney(amountOf(p), p.currency) : ""}?`}
        subtitle="This does not pay anything yet."
      >
        {p ? (
          <>
            <Text style={[t.body, { marginBottom: space.lg }]}>
              It sends {p.ref} to the accounts team to check {p.createdBy.fullName}&rsquo;s bank details, and tells
              them you approved it. The wallet is credited only once that check passes. Recorded against your name.
            </Text>
            <View style={s.summary}>
              <Kv k="Proposal" v={p.ref} first tight />
              <Kv k="Amount" v={fmtMoney(amountOf(p), p.currency)} mono tight />
              <Kv k="Approver" v={me?.fullName ?? "You"} tight />
            </View>
            <TextInput
              style={[sheetInput, { marginTop: space.lg, minHeight: 56 }]}
              placeholder="Add a note for them (optional)"
              placeholderTextColor={colors.dim}
              value={note}
              onChangeText={setNote}
              multiline
              editable={!review.isPending}
            />
            <View style={{ marginTop: space.lg, gap: space.sm }}>
              <Button
                label={`Approve ${p.ref}`}
                icon="faceId"
                loading={review.isPending}
                onPress={() => void decide("approve")}
              />
              <Button label="Cancel" variant="quiet" onPress={close} />
            </View>
          </>
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet === "reject"}
        onClose={close}
        locked={review.isPending}
        title="Decline this proposal?"
        subtitle={p ? `${p.ref} · ${p.createdBy.fullName} is told` : undefined}
      >
        <Text style={[t.body, { marginBottom: space.lg }]}>
          A reason is required, and it is the whole message they receive. Write the one sentence that saves them
          guessing.
        </Text>
        <TextInput
          style={[sheetInput, { minHeight: 72 }]}
          placeholder="Why not?"
          placeholderTextColor={colors.dim}
          value={note}
          onChangeText={setNote}
          multiline
          autoFocus
          editable={!review.isPending}
        />
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button
            // Named, not just "Decline": the trigger behind the scrim says
            // that too, and at the moment of deciding you want the screen to
            // tell you which one you are about to turn down.
            label={p ? `Decline ${p.ref}` : "Decline"}
            // The server requires 2 characters. Enforcing it here means the
            // button explains itself instead of the server doing it in red.
            disabled={note.trim().length < 2}
            loading={review.isPending}
            onPress={() => void decide("reject")}
          />
          <Button label="Cancel" variant="quiet" onPress={close} />
        </View>
      </Sheet>

      {/* ---- step 4: the haggling, from whichever side you are on ---- */}
      <Sheet
        visible={sheet === "offer" || sheet === "counter"}
        onClose={close}
        locked={review.isPending}
        title={sheet === "counter" ? "Counter-offer" : "Offer a different figure"}
        subtitle={p ? `${p.ref} · asked ${fmtMoney(p.budget, p.currency)}` : undefined}
      >
        {p ? (
          <>
            <Text style={[t.body, { marginBottom: space.lg }]}>
              {sheet === "counter"
                ? `${last?.by.fullName ?? "The founder"} offered ${fmtMoney(amountOf(p), p.currency)}. Name the figure you would take instead, and say why.`
                : `Nothing is approved by offering. ${p.createdBy.fullName} is told the figure and your message, and can accept it, counter it, or leave it.`}
            </Text>

            <Text style={[t.label, { marginBottom: 6 }]}>Figure</Text>
            <TextInput
              style={[sheetInput, { fontVariant: ["tabular-nums"] }]}
              value={offer}
              onChangeText={setOffer}
              keyboardType="number-pad"
              placeholder={String(p.budget)}
              placeholderTextColor={colors.dim}
              editable={!review.isPending}
            />

            <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Message</Text>
            <TextInput
              style={[sheetInput, { minHeight: 72 }]}
              placeholder={sheet === "counter" ? "Why that figure works and theirs does not" : "What the figure is based on"}
              placeholderTextColor={colors.dim}
              value={note}
              onChangeText={setNote}
              multiline
              editable={!review.isPending}
            />
            {/* Not optional, and worth saying before they tap a dead button. */}
            <Text style={[t.small, { marginTop: 6 }]}>Required — it is the whole of what they read.</Text>

            {review.isError ? (
              <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
                {errorText(review.error)}
              </Text>
            ) : null}

            <View style={{ marginTop: space.lg, gap: space.sm }}>
              <Button
                label={offered > 0 ? `Send ${fmtMoney(offered, p.currency)}` : "Send"}
                disabled={!offerReady}
                loading={review.isPending}
                onPress={sendOffer}
              />
              <Button label="Cancel" variant="quiet" onPress={close} />
            </View>
          </>
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet === "accept"}
        onClose={close}
        locked={review.isPending}
        title={last ? `Accept ${fmtMoney(last.offeredBudget, p?.currency ?? "INR")}?` : "Accept the offer?"}
        subtitle="This ends the negotiation"
      >
        {p && last ? (
          <>
            <Text style={[t.body, { marginBottom: space.lg }]}>
              {p.ref} is fixed at {fmtMoney(last.offeredBudget, p.currency)} and goes to the accounts team,
              who check your bank details before anything is credited. You cannot re-open it afterwards.
            </Text>
            <View style={s.summary}>
              <Kv k="Asked" v={fmtMoney(p.budget, p.currency)} first mono tight />
              <Kv k="Accepting" v={fmtMoney(last.offeredBudget, p.currency)} mono tight />
              <Kv k="Offered by" v={last.by.fullName} tight />
            </View>

            {review.isError ? (
              <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>
                {isAlreadyDecided(review.error)
                  ? "That offer is no longer the one on the table. Pull down to see where it stands now."
                  : errorText(review.error)}
              </Text>
            ) : null}

            <View style={{ marginTop: space.lg, gap: space.sm }}>
              <Button
                label={`Accept ${fmtMoney(last.offeredBudget, p.currency)}`}
                icon="tick"
                loading={review.isPending}
                onPress={() =>
                  review.mutate(
                    { kind: "accept" },
                    {
                      onSuccess: (r) => {
                        close();
                        setSettled(r);
                      },
                    },
                  )
                }
              />
              <Button label="Cancel" variant="quiet" onPress={close} />
            </View>
          </>
        ) : null}
      </Sheet>

      <Sheet
        visible={sheet === "mismatch"}
        onClose={close}
        locked={review.isPending}
        title="Send it back unpaid?"
        subtitle={p ? `${p.ref} · nothing is credited` : undefined}
      >
        <Text style={[t.body, { marginBottom: space.lg }]}>
          This records that the bank details did not check out and closes the proposal. It cannot be
          re-verified afterwards — the approval would have to be raised again.
        </Text>
        <TextInput
          style={[sheetInput, { minHeight: 72 }]}
          placeholder="What did not match?"
          placeholderTextColor={colors.dim}
          value={note}
          onChangeText={setNote}
          multiline
          autoFocus
          editable={!review.isPending}
        />
        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button
            label="Send it back"
            disabled={note.trim().length < 2}
            loading={review.isPending}
            onPress={() =>
              review.mutate(
                { kind: "verify", approved: false, verificationNotes: note.trim() },
                {
                  onSuccess: (r) => {
                    close();
                    setSettled(r);
                  },
                },
              )
            }
          />
          <Button label="Cancel" variant="quiet" onPress={close} />
        </View>
      </Sheet>
    </Screen>
  );
}

/* ------------------------------------------------------------------ *
 * Step 4 — the receipt
 * ------------------------------------------------------------------ */

function Receipt({ settled, mine }: { settled: Settled; mine: boolean }) {
  const p = settled.proposal;
  const rejected = p.status === "REJECTED";
  const credited = p.status === "VERIFIED_AND_CREDITED";

  return (
    <View style={s.receipt}>
      <View style={[s.seal, rejected ? { backgroundColor: colors.muted } : null]}>
        <Icon name={rejected ? "cross" : "tick"} size={30} color={colors.accentInk} />
      </View>

      <Text style={[t.h1, { textAlign: "center" }]}>
        {rejected
          ? `${p.ref} declined`
          : credited
            ? `${p.ref} credited`
            : /* The same status, reached two ways: a founder approved it, or
                 the proposer accepted the founder's figure. */
              mine
              ? `${p.ref} agreed`
              : `${p.ref} approved`}
      </Text>

      <Text style={[t.body, { textAlign: "center", marginTop: space.sm, color: colors.muted }]}>
        {rejected
          ? `${p.createdBy.fullName} has been told, with your reason.`
          : credited
            ? `${fmtMoney(amountOf(p), p.currency)} is in ${p.createdBy.fullName}'s wallet.`
            : mine
              ? `${fmtMoney(amountOf(p), p.currency)} agreed. The accounts team now checks your bank details; nothing is paid until that passes.`
              : `${fmtMoney(amountOf(p), p.currency)} approved and sent to the accounts team to verify ${p.createdBy.fullName}'s bank details. Nothing is paid until that passes.`}
      </Text>

      {credited && settled.walletBalance !== null ? (
        <Text style={[t.small, { textAlign: "center", marginTop: space.sm }]}>
          Their balance is now {fmtMoney(settled.walletBalance, p.currency)}.
        </Text>
      ) : null}

      <Text style={[t.mono, { textAlign: "center", marginTop: space.md, color: colors.muted }]}>
        {p.ref} · {fmtTime(p.approvedAt ?? p.updatedAt)}
      </Text>

      <View style={{ width: "100%", marginTop: space.xxl, gap: space.sm }}>
        <Button
          label="Back to proposals"
          variant="secondary"
          onPress={() => router.replace({ pathname: "/proposals", params: { decided: p.id } })}
        />
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ *
 * Bits
 * ------------------------------------------------------------------ */

/** What to say when there is nothing for this person to do. */
function standing(p: Proposal): string {
  switch (p.status) {
    case "PENDING_VERIFICATION":
      return "Approved. The accounts team is checking the bank details before it is paid.";
    case "VERIFIED_AND_CREDITED":
      return "Verified and credited.";
    case "REJECTED":
      return p.founderNote ? `Declined: ${p.founderNote}` : "Declined.";
    case "NEGOTIATING":
      return "An offer is on the table. Only the founder and the person who raised it can answer it.";
    default:
      return "Only the founder can approve a proposal.";
  }
}

/* Workflow 22 — the papers.
 *
 * Two shapes come back from the server and they are not interchangeable.
 * The list call sends names and flags only (cvFileName, hasCv); the detail
 * call sends those plus the bytes (cvData). So a row can know a CV exists
 * and still have nothing to open, which happens whenever this screen is
 * showing a cached list row while the detail is still in flight. The row
 * says so rather than opening onto nothing.
 *
 * The portfolio is a link, not a file, and goes out to the browser. */
function Papers({ documents }: { documents: Proposal["documents"] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const papers = [
    { key: "cv", label: "CV", name: documents.cvFileName, has: documents.hasCv, data: documents.cvData },
    {
      key: "slip",
      label: "Salary slip",
      name: documents.salarySlipFileName,
      has: documents.hasSalarySlip,
      data: documents.salarySlipData,
    },
  ].filter((d) => d.has);

  const count = papers.length + (documents.portfolioUrl ? 1 : 0);
  if (count === 0) return null;

  const open = (key: string, name: string, data: string) => {
    setFailed(null);
    setBusy(key);
    void openPaper(name, data)
      .then((err) => setFailed(err))
      .finally(() => setBusy(null));
  };

  return (
    <Section label={`Papers · ${count}`}>
      {papers.map((d, i) => {
        const name = d.name ?? `${d.label}.pdf`;
        const ready = !!d.data;
        return (
          <Row
            key={d.key}
            first={i === 0}
            title={name}
            meta={ready ? `${d.label} · tap to open` : `${d.label} · still loading`}
            right={busy === d.key ? <Text style={t.small}>Opening…</Text> : <Icon name="chevron" size={16} color={colors.dim} />}
            onPress={ready ? () => open(d.key, name, d.data as string) : undefined}
          />
        );
      })}
      {documents.portfolioUrl ? (
        <Row
          first={papers.length === 0}
          title={documents.portfolioUrl}
          meta="Portfolio · opens in your browser"
          right={<Icon name="chevron" size={16} color={colors.dim} />}
          onPress={() => void Linking.openURL(withScheme(documents.portfolioUrl as string))}
        />
      ) : null}
      {failed ? (
        <Text style={[t.small, { color: colors.accent, paddingHorizontal: space.lg, paddingTop: space.sm }]}>
          {failed}
        </Text>
      ) : null}
    </Section>
  );
}

/** "github.com/priya" is stored as typed, and Linking needs a scheme. */
const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

function Kv({
  k,
  v,
  first,
  mono,
  tight,
}: {
  k: string;
  v: string;
  first?: boolean;
  mono?: boolean;
  tight?: boolean;
}) {
  return (
    <View style={[s.kv, tight ? s.kvTight : null, first ? null : s.kvRule]}>
      <Text style={[t.small, { width: 118 }]}>{k}</Text>
      <Text style={[mono ? t.mono : t.body, { flex: 1, textAlign: "right" }]} numberOfLines={2}>
        {v}
      </Text>
    </View>
  );
}

const s = {
  head: { padding: space.lg },
  /* The verify comparison sits inside the action block, so it carries its
     own rule above rather than a Section heading. */
  check: {
    marginTop: space.sm,
    marginBottom: space.sm,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
    paddingTop: space.sm,
  },
  /* The amount is the one thing on this screen that must be unmissable, so
     it is set larger than h1 rather than reusing it. */
  amount: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36, color: colors.ink },
  /* Scope reads as prose, not as a field. Fraunces at body size, the way
     the boards set anything meant to be read rather than scanned. */
  prose: { fontFamily: fonts.displayMedium, fontSize: 15, lineHeight: 24, color: colors.ink },
  amountRow: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.md },
  block: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: hairline,
    borderTopColor: colors.line,
  },
  kv: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: 10,
    backgroundColor: colors.surface,
  },
  kvTight: { paddingHorizontal: space.md, paddingVertical: 8, backgroundColor: "transparent" },
  kvRule: { borderTopWidth: hairline, borderTopColor: colors.line },
  summary: { borderWidth: hairline, borderColor: colors.line, borderRadius: radius.button },
  receipt: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xl,
  },
  seal: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.accent,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.lg,
  },
} as const;
