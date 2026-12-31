import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button, Row, Section } from "./ui";
import { rupees } from "./Hiring";
import { fetchHireDocument, fmtDay, type HiringRecord } from "../lib/api";
import { openBlob } from "../lib/attach";
import { colors, hairline, radius, space, type as t } from "../theme";

/* How somebody came in.
 *
 * Only for a person hired through a hiring request — anybody added by hand
 * has none of this, and nor does an account made before hiring requests
 * existed. So the panel is absent rather than empty: a "Hiring record" with
 * nothing under it reads as missing data, which would be wrong.
 *
 * Read-only, and that is the point. Changing the agreed salary or the joining
 * date here would quietly rewrite what a wallet was debited against. Those
 * terms are what they were.
 */

const EMPLOYMENT: Record<string, string> = {
  PERMANENT: "Permanent",
  CONTRACT: "Contract",
  PART_TIME: "Part-time",
};
const STATUS: Record<string, string> = {
  OFFER_ACCEPTED: "offer accepted",
  JOINED: "joined",
  ON_PROBATION: "on probation",
  CONFIRMED: "confirmed",
};
const GENDER: Record<string, string> = {
  FEMALE: "Female",
  MALE: "Male",
  OTHER: "Other",
  NOT_STATED: "Not stated",
};
const PER: Record<string, string> = { MONTHLY: "a month", ANNUALLY: "a year" };
const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/* The record comes from the person screen's own query rather than a second
   one: /org/employe/:id/details already carries it, and asking twice for the
   same bytes to render half of them is waste the phone pays for. */
export function HiringRecordPanel({ hire }: { hire: HiringRecord | null | undefined }) {
  if (!hire) return null;
  return <Record h={hire} />;
}

function Record({ h }: { h: HiringRecord }) {
  const [opening, setOpening] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);

  const open = async (docId: string, name: string, mime?: string | null) => {
    setOpening(docId);
    setTrouble(null);
    try {
      const said = await openBlob(name, mime ?? "application/octet-stream", await fetchHireDocument(h.id, docId));
      if (said) setTrouble(said);
    } catch {
      setTrouble(`“${name}” could not be opened.`);
    } finally {
      setOpening(null);
    }
  };

  const where = [h.city, h.state, h.country].filter(Boolean).join(", ");
  /* Written out in pairs, and the empty ones dropped: a field with a dash
     beside it tells nobody anything they did not already see. */
  const lines: [string, string | null][] = [
    ["Position", h.position],
    ["Reports to", h.reportingManager],
    ["Employment", `${EMPLOYMENT[h.employmentType] ?? h.employmentType}, ${STATUS[h.employmentStatus] ?? ""}`.trim()],
    ["Agreed salary", `${rupees(h.agreedSalary)} ${PER[h.salaryFrequency] ?? ""}`.trim()],
    ["Joining bonus", h.joiningBonus ? rupees(h.joiningBonus) : null],
    ["Other compensation", h.otherCompensation ? rupees(h.otherCompensation) : null],
    ["Offer date", fmtDay(h.offerDate)],
    ["Joining date", fmtDay(h.joiningDate)],
    ["Probation", h.probationMonths ? many(h.probationMonths, "month") : null],
    ["Notice period", h.noticeDays ? many(h.noticeDays, "day") : null],
    ["Date of birth", h.dateOfBirth ? fmtDay(h.dateOfBirth) : null],
    ["Gender", h.gender ? (GENDER[h.gender] ?? null) : null],
    ["Lives in", where || null],
    ["Hometown", h.hometown],
    ["Highest qualification", h.highestQualification],
    ["Previous company", h.previousCompany],
    ["Previous experience", h.previousExperience],
    ["Permanent address", h.permanentAddress],
    ["Current address", h.currentAddress],
  ];
  const money: [string, string | null][] = h.money
    ? [
        ["Approved budget", rupees(h.money.approvedBudget)],
        ["Actual hiring cost", rupees(h.money.totalCost)],
        ["From unused wallet balance", h.money.walletUsed ? rupees(h.money.walletUsed) : null],
        ["Unused budget", h.money.unused ? rupees(h.money.unused) : null],
        ["Notes", h.money.notes],
      ]
    : [];

  const papers = h.documents.filter((d) => d.kind !== "PHOTO");

  return (
    <Section label="Hiring record" right={<Text style={t.label}>{h.ref}</Text>}>
      <Row
        first
        title={`Hired by ${h.hiredBy ?? "the team"}`}
        meta={fmtDay(h.hiredAt)}
      />

      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
        {[...lines, ...money]
          .filter((x): x is [string, string] => !!x[1])
          .map(([label, value]) => (
            <View key={label} style={s.pair}>
              <Text style={t.label}>{label}</Text>
              <Text style={[t.body, { marginTop: 1 }]}>{value}</Text>
            </View>
          ))}

        {papers.length ? (
          <View style={{ marginTop: space.md, gap: space.sm }}>
            <Text style={t.label}>PAPERS</Text>
            {papers.map((d) => (
              <Button
                key={d.id}
                variant="secondary"
                icon="download"
                label={`${d.kind === "RESUME" ? "Resume" : "Document"}: ${d.name}`}
                loading={opening === d.id}
                onPress={() => void open(d.id, d.name, d.mime)}
              />
            ))}
          </View>
        ) : null}

        {trouble ? (
          <View style={s.trouble}>
            <Text style={t.small}>{trouble}</Text>
          </View>
        ) : null}
      </View>
    </Section>
  );
}

const s = StyleSheet.create({
  pair: {
    marginBottom: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
  },
  trouble: {
    marginTop: space.md,
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderWidth: hairline,
    borderColor: colors.warn,
    borderRadius: radius.button,
  },
});
