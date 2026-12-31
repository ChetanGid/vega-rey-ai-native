import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Field, Row } from "./ui";
import { Chip, Sheet, chipRow } from "./Sheet";
import { OrgMemberRecord } from "./OrgMemberRecord";
import { api, errorText, fmtDay, type CompanyMembers, type OrgMember } from "../lib/api";
import { keys } from "../lib/query";
import { colors, fonts, hairline, radius, space, type as t } from "../theme";

/* One member of the org sheet, in full, and whatever hiring it is waiting on.
 *
 * Opening this is how you read a row of the sheet: the record block prints
 * every column the website's wide table has, which no phone-width list row
 * can. An account — somebody already in a job — stops there, because there is
 * nothing to hire. A seat carries on into the hiring story below it.
 *
 * Four hands, in order: somebody asks, the Founder decides, a Minister opens
 * the position, and whoever fills it registers the person. This sheet shows
 * which hand it is waiting on and offers only that hand's action — the server
 * would refuse the rest, and a button that cannot work is worse than no
 * button.
 *
 * The two long forms are screens of their own. A twenty-field form inside a
 * sheet, over a keyboard, on a phone, is not a form anybody finishes.
 */

/** The server's word for a seat with nobody in it and nobody being found. */
const NEED_TO_HIRE = "Need to Hire";

export const rupees = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** The line under a seat's status in the list: where its hiring has got to. */
export function hireStage(m: OrgMember): string | null {
  const h = m.hire;
  if (!h) return null;
  if (m.status === "Open" && h.hired.length > 0) return `${h.hired.length} of ${h.headcount} hired`;
  if (m.status !== NEED_TO_HIRE) return null;
  if (h.status === "PENDING") return "Pending approval";
  if (h.status === "REJECTED") return "Not approved";
  return h.publishedAt ? null : "Budget approved";
}

export function OrgMemberSheet({
  view,
  member,
  onClose,
}: {
  view: CompanyMembers;
  member: OrgMember;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [doing, setDoing] = useState<"none" | "approve" | "reject" | "publish">("none");
  const [budget, setBudget] = useState("");
  const [minister, setMinister] = useState("");
  const [why, setWhy] = useState("");
  const [trouble, setTrouble] = useState<string | null>(null);

  const company = view.company.id;
  const h = member.hire ?? null;
  const d = h?.details ?? null;
  const ministers = view.hireMinisters ?? [];

  /* An account is a person in a job; a seat is a position on the sheet.
     Only a seat can be hired for, so only a seat gets the half of this sheet
     below the record. */
  const isSeat = member.kind === "SEAT";
  const needsHiring = member.status === NEED_TO_HIRE;
  const openForRecruitment = member.status === "Open" && !!h?.publishedAt;
  const pending = needsHiring && h?.status === "PENDING";
  const refused = needsHiring && h?.status === "REJECTED";
  const approved = needsHiring && h?.status === "APPROVED" && !h.publishedAt;
  const canAsk = !!view.canRequestHire && needsHiring && !pending && !approved;

  const done = () => {
    void qc.invalidateQueries({ queryKey: keys.companyMembers(company) });
    setDoing("none");
    setTrouble(null);
    onClose();
  };
  const oops = (fallback: string) => (e: unknown) => setTrouble(errorText(e, fallback));

  const approve = useMutation({
    mutationFn: () => api.approveHire(company, h!.id, { approvedBudget: Number(budget), ministerId: minister }),
    onSuccess: done,
    onError: oops("That could not be approved."),
  });
  const reject = useMutation({
    mutationFn: () => api.rejectHire(company, h!.id, why.trim()),
    onSuccess: done,
    onError: oops("That could not be rejected."),
  });
  const publish = useMutation({
    mutationFn: () => api.publishHire(company, h!.id),
    onSuccess: done,
    onError: oops("The position could not be opened."),
  });

  const asked = d?.requestedBudget ?? null;
  const want = Number(budget);
  /* Less than was asked for is allowed; more is not, and nor is nothing. */
  const budgetOk = asked !== null && want > 0 && want <= asked;
  const busy = approve.isPending || reject.isPending || publish.isPending;

  /* Which sentence describes where this stands. Written out rather than
     assembled from fragments: each state is read by somebody deciding what to
     do next, and half a sentence helps nobody. */
  const standing = pending
    ? `Pending approval. Asked by ${h!.requestedBy ?? "someone"} on ${fmtDay(h!.requestedAt)}. The Founder decides on the request and its budget.`
    : refused
      ? `Not approved by ${h!.decidedBy ?? "the Founder"} on ${fmtDay(h!.decidedAt)}.`
      : approved
        ? `Approved by ${h!.decidedBy ?? "the Founder"} on ${fmtDay(h!.decidedAt)}.${
            d?.approvedBudget != null
              ? ` ${rupees(d.approvedBudget)} was credited to ${d.creditedTo ?? "the Minister"}'s wallet.`
              : ""
          } Recruitment starts when a Minister opens the position.`
        : openForRecruitment
          ? `Open for recruitment since ${fmtDay(h!.publishedAt)}, opened by ${h!.publishedBy ?? "the Minister"}.`
          : h && h.hired.length > 0
            ? `Hired. ${many(h.hired.length, "employee")} joined on this request.`
            : "Hiring has not started. It needs a hiring request with a budget, the Founder's approval, and a Minister to open the position.";

  return (
    <Sheet
      visible
      onClose={busy ? () => undefined : onClose}
      locked={busy}
      title={member.isAssigned && member.name ? member.name : member.title}
      subtitle={h ? `${view.company.name} · ${h.ref}` : view.company.name}
    >
      <OrgMemberRecord view={view} member={member} />

      {isSeat ? <Text style={[t.body, { marginTop: space.md }]}>{standing}</Text> : null}

      {refused && d?.rejectionReason ? (
        <View style={s.wash}>
          <Text style={t.small}>Reason: {d.rejectionReason}</Text>
        </View>
      ) : null}

      {h && h.hired.length > 0 ? (
        <View style={{ marginTop: space.md }}>
          <Text style={t.label}>WHO JOINED</Text>
          {h.hired.map((p, i) => (
            <Row
              key={p.employeId}
              first={i === 0}
              title={p.fullName}
              meta={`Joined ${fmtDay(p.joiningDate)}`}
              onPress={() => {
                onClose();
                router.push({ pathname: "/person/[id]", params: { id: p.employeId } });
              }}
            />
          ))}
        </View>
      ) : null}

      {/* What the money did, once some of it has been spent. */}
      {d?.spent != null ? (
        <View style={s.money}>
          <Line label="Approved budget" value={rupees(d.approvedBudget ?? 0)} />
          <Line label="Actual hiring cost" value={rupees(d.spent)} />
          {d.spentFromBalance > 0 ? (
            <Line label="Of which from unused balance" value={rupees(d.spentFromBalance)} />
          ) : null}
          {d.unused !== null ? <Line label="Unused budget" value={rupees(d.unused)} strong /> : null}
        </View>
      ) : null}

      {trouble ? (
        <View style={s.trouble}>
          <Text style={t.small}>{trouble}</Text>
        </View>
      ) : null}

      {/* ── The one action this seat is waiting on ───────────────────── */}

      {doing === "approve" ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          <Field
            label="APPROVED BUDGET (₹)"
            value={budget}
            onChangeText={setBudget}
            keyboardType="decimal-pad"
            autoFocus
          />
          <Text style={[t.small, { marginTop: -space.sm, marginBottom: space.md }]}>
            Requested: {rupees(asked)}. You can approve this amount or less.
          </Text>

          {ministers.length === 0 ? (
            <View style={s.trouble}>
              <Text style={t.small}>
                This company&apos;s industry has no active Minister to receive the budget. Add a Minister first.
              </Text>
            </View>
          ) : ministers.length > 1 ? (
            <>
              <Text style={t.label}>MINISTER WHO RECEIVES THE BUDGET</Text>
              <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
                {ministers.map((p) => (
                  <Chip
                    key={p.id}
                    small
                    label={p.fullName}
                    on={minister === p.id}
                    onPress={() => setMinister(p.id)}
                  />
                ))}
              </View>
            </>
          ) : null}

          {budgetOk && minister ? (
            <Text style={[t.small, { marginBottom: space.md }]}>
              {rupees(want)} will be credited to {ministers.find((p) => p.id === minister)?.fullName}&apos;s wallet.
              The position stays Need to Hire until a Minister opens it.
            </Text>
          ) : null}

          <Button
            label="Approve and credit wallet"
            loading={approve.isPending}
            disabled={!budgetOk || !minister || busy}
            onPress={() => approve.mutate()}
          />
          <Button variant="quiet" label="Cancel" disabled={busy} onPress={() => setDoing("none")} />
        </View>
      ) : doing === "reject" ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          <Field
            label="REASON"
            value={why}
            onChangeText={setWhy}
            multiline
            maxLength={1000}
            autoFocus
            placeholder="The person who asked will see it"
            style={{ minHeight: 80 }}
          />
          <Button
            label="Reject request"
            loading={reject.isPending}
            disabled={!why.trim() || busy}
            onPress={() => reject.mutate()}
          />
          <Button variant="quiet" label="Cancel" disabled={busy} onPress={() => setDoing("none")} />
        </View>
      ) : doing === "publish" ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          <Text style={t.body}>
            Open {h?.jobTitle} for recruitment? Check the approved details first. The status changes to Open for
            everyone.
          </Text>
          <View style={{ height: space.md }} />
          <Button
            label="Yes, open position"
            loading={publish.isPending}
            disabled={busy}
            onPress={() => publish.mutate()}
          />
          <Button variant="quiet" label="Not yet" disabled={busy} onPress={() => setDoing("none")} />
        </View>
      ) : (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          {pending && view.canDecideHire ? (
            asked === null ? (
              <Text style={[t.small, { marginBottom: space.md }]}>
                This request was made before hiring budgets, so it can only be rejected and asked again.
              </Text>
            ) : (
              <Button
                label="Approve"
                icon="tick"
                onPress={() => {
                  setBudget(String(asked));
                  /* The asker, if they are a Minister, else the only one
                     there is. Never a guess between several. */
                  const mine = ministers.find((p) => p.fullName === h?.requestedBy);
                  setMinister((mine ?? (ministers.length === 1 ? ministers[0] : undefined))?.id ?? "");
                  setDoing("approve");
                }}
              />
            )
          ) : null}
          {pending && view.canDecideHire ? (
            <Button variant="secondary" label="Reject" onPress={() => setDoing("reject")} />
          ) : null}

          {approved && view.canPublishHire ? (
            <Button label="Open position" icon="spark" onPress={() => setDoing("publish")} />
          ) : null}

          {openForRecruitment && h?.canHire ? (
            <>
              <Button
                label="Hired"
                icon="addPerson"
                onPress={() => {
                  onClose();
                  router.push({
                    pathname: "/org/hire/register",
                    params: { company, hire: h.id, title: member.title },
                  });
                }}
              />
              <Text style={[t.small, { marginTop: space.xs }]}>
                Someone got this job? Register them here with the salary you agreed.
              </Text>
            </>
          ) : null}

          {canAsk ? (
            <Button
              variant={pending || approved ? "secondary" : "primary"}
              label={refused ? "Change and ask again" : "Start hiring request"}
              icon="addPerson"
              onPress={() => {
                onClose();
                router.push({
                  pathname: "/org/hire/request",
                  params: { company, seat: member.id, title: member.title },
                });
              }}
            />
          ) : null}

          {/* The profile, when the server says this session may open it.
              Gated rather than always offered: `canOpen` is the server's own
              answer to that question and guessing it wrong sends somebody to
              a page that will refuse them. */}
          {member.account?.canOpen ? (
            <Button
              variant="secondary"
              icon="person"
              label="Open profile"
              onPress={() => {
                onClose();
                router.push({ pathname: "/person/[id]", params: { id: member.account!.id } });
              }}
            />
          ) : null}

          <Button variant="quiet" label="Close" onPress={onClose} />
        </View>
      )}
    </Sheet>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={[s.line, strong ? s.strong : null]}>
      <Text style={[t.small, strong ? { color: colors.ink } : null]}>{label}</Text>
      <Text style={[strong ? s.strongValue : t.small, { marginLeft: "auto" }]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wash: {
    marginTop: space.md,
    padding: space.md,
    backgroundColor: colors.wash,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  money: {
    marginTop: space.md,
    padding: space.md,
    backgroundColor: colors.wash,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  line: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 3 },
  strong: { marginTop: 4, paddingTop: space.sm, borderTopWidth: hairline, borderTopColor: colors.line },
  strongValue: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  trouble: {
    marginTop: space.md,
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderWidth: hairline,
    borderColor: colors.warn,
    borderRadius: radius.button,
  },
});
