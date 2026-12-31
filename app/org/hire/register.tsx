import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  ErrorState,
  errorParts,
  Field,
  LargeTitle,
  Screen,
  Skeleton,
} from "../../../src/components/ui";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { rupees } from "../../../src/components/Hiring";
import { DateField } from "../../../src/components/DateField";
import {
  api,
  errorText,
  type EmploymentStatus,
  type EmploymentType,
  type Gender,
  type HireFile,
  type HireResult,
  type SalaryFrequency,
} from "../../../src/lib/api";
import { pickDocument, pickPhoto, type Picked } from "../../../src/lib/attach";
import { uuid } from "../../../src/lib/id";
import { keys } from "../../../src/lib/query";
import { colors, fonts, hairline, radius, space, type as t } from "../../../src/theme";

/* Registering somebody who took the job.
 *
 * This is the step that spends the money, so it is the one that checks it:
 * the approved budget, what is left of it, what the wallet holds beyond it,
 * and whether this hire fits. If it does not, the form says how much short it
 * is rather than letting the server refuse at the end.
 *
 * Two steps on purpose. Everything is typed in first, then shown back as one
 * sentence with the cost beside it, because confirming creates a person and
 * takes money out of a wallet and cannot be undone here.
 */

const EMPLOYMENT: Record<EmploymentType, string> = {
  PERMANENT: "Permanent",
  CONTRACT: "Contract",
  PART_TIME: "Part-time",
};
const GENDER: Record<Gender, string> = {
  FEMALE: "Female",
  MALE: "Male",
  OTHER: "Other",
  NOT_STATED: "Prefer not to say",
};
const STATUS: Record<EmploymentStatus, string> = {
  OFFER_ACCEPTED: "Offer accepted",
  JOINED: "Joined",
  ON_PROBATION: "On probation",
  CONFIRMED: "Confirmed",
};
const FREQUENCY: Record<SalaryFrequency, string> = { MONTHLY: "Monthly", ANNUALLY: "Annually" };
const PER: Record<SalaryFrequency, string> = { MONTHLY: "a month", ANNUALLY: "a year" };

const num = (v: string) => (v.trim() === "" ? NaN : Number(v));
const paise = (n: number) => Math.round(n * 100) / 100;
const asFile = (p: Picked): HireFile => ({ name: p.name, data: p.data });

export default function RegisterHire() {
  const { company, hire, title } = useLocalSearchParams<{ company: string; hire: string; title?: string }>();
  const qc = useQueryClient();

  const [step, setStep] = useState<"details" | "check">("details");
  const [trouble, setTrouble] = useState<string | null>(null);
  const [done, setDone] = useState<HireResult | null>(null);

  // Personal
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [born, setBorn] = useState("");
  const [gender, setGender] = useState<Gender>("NOT_STATED");
  const [permanent, setPermanent] = useState("");
  const [current, setCurrent] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [country, setCountry] = useState("");
  const [hometown, setHometown] = useState("");
  // Professional
  const [departmentId, setDepartmentId] = useState("");
  const [manager, setManager] = useState("");
  const [employment, setEmployment] = useState<EmploymentType>("PERMANENT");
  const [qualification, setQualification] = useState("");
  const [previousCompany, setPreviousCompany] = useState("");
  const [previousExperience, setPreviousExperience] = useState("");
  const [skills, setSkills] = useState("");
  // Joining
  const [offerDate, setOfferDate] = useState("");
  const [joiningDate, setJoiningDate] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState<EmploymentStatus>("OFFER_ACCEPTED");
  const [probation, setProbation] = useState("");
  const [notice, setNotice] = useState("");
  const [notes, setNotes] = useState("");
  // Money
  const [agreed, setAgreed] = useState("");
  const [frequency, setFrequency] = useState<SalaryFrequency>("MONTHLY");
  const [bonus, setBonus] = useState("");
  const [otherPay, setOtherPay] = useState("");
  const [cost, setCost] = useState("");
  // Papers
  const [photo, setPhoto] = useState<Picked | null>(null);
  const [resume, setResume] = useState<Picked | null>(null);
  const [papers, setPapers] = useState<Picked[]>([]);

  /* Made once, here, and sent with every attempt: a retry after a timeout
     must not hire the same person twice. */
  const [submissionId] = useState(uuid);

  const info = useQuery({
    queryKey: keys.hireForm(company, hire),
    queryFn: () => api.hireForm(company, hire),
    enabled: !!company && !!hire,
  });
  const b = info.data ?? null;

  const members = useQuery({
    queryKey: keys.companyMembers(company),
    queryFn: () => api.companyMembers(company),
    enabled: !!company && !!b?.needsDepartment,
  });

  /* Fill in what the request already said, once. */
  const [seeded, setSeeded] = useState(false);
  if (b && !seeded) {
    setSeeded(true);
    if (b.reportingManager) setManager(b.reportingManager);
    if (b.employmentType) setEmployment(b.employmentType);
    if (b.salaryFrequency) setFrequency(b.salaryFrequency);
  }

  const skillList = useMemo(
    () => [...new Set(skills.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))],
    [skills],
  );

  /* What this hire costs and where the money comes from. The budget pays
     first; anything over it comes out of whatever else is in the wallet, and
     if that is not enough the form says by how much. */
  const money = useMemo(() => {
    if (!b) return null;
    const salary = paise((num(agreed) * b.salaryMonths) / (frequency === "ANNUALLY" ? 12 : 1));
    const total = paise(salary + [bonus, otherPay, cost].reduce((n, x) => n + (num(x) || 0), 0));
    const fromBudget = Math.min(total, b.budgetLeft);
    const fromBalance = paise(total - fromBudget);
    const last = b.hired + 1 >= b.headcount;
    return {
      salary,
      total,
      fromBudget,
      fromBalance,
      unused: last ? paise(b.budgetLeft - fromBudget) : 0,
      short: paise(Math.max(0, fromBalance - b.freeBalance)),
      balanceAfter: paise(b.walletBalance - total),
    };
  }, [b, agreed, frequency, bonus, otherPay, cost]);

  /** Said here so the server's one-line refusal never has to be deciphered. */
  function wrong(): string | null {
    if (!b || !money) return "The form is still loading.";
    const need: [string, string][] = [
      [fullName, "Employee full name"],
      [born, "Date of birth"],
      [phone, "Mobile number"],
      [email, "Email address"],
      [permanent, "Permanent address"],
      [current, "Current address"],
      [city, "City"],
      [state, "State"],
      [country, "Country"],
      [manager, "Reporting manager"],
      [qualification, "Highest qualification"],
      [skills, "Skills"],
      [agreed, "Actual agreed salary"],
      [offerDate, "Offer date"],
      [joiningDate, "Joining date"],
    ];
    if (b.needsDepartment) need.push([departmentId, "Department"]);
    const missing = need.filter(([v]) => !v.trim()).map(([, label]) => label);
    if (!resume) missing.push("Resume / CV");
    if (missing.length) return `Fill in: ${missing.join(", ")}.`;
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Enter a valid email address.";
    if (!/^\+?\d[\d\s-]{6,18}$/.test(phone.trim())) return "Enter a valid mobile number.";
    if (!(num(agreed) > 0)) return "Actual agreed salary must be more than 0.";
    if (joiningDate < offerDate) return "The joining date must not be before the offer date.";
    if (money.short > 0)
      return `The hiring cost is ${rupees(money.short)} more than the money available. Lower the cost, or get more budget approved first.`;
    return null;
  }

  const save = useMutation({
    mutationFn: () =>
      api.hireEmployee(company, hire, {
        submissionId,
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        dateOfBirth: born,
        gender,
        permanentAddress: permanent.trim(),
        currentAddress: current.trim(),
        city: city.trim(),
        state: state.trim(),
        country: country.trim(),
        hometown: hometown.trim(),
        ...(b?.needsDepartment ? { departmentId } : {}),
        reportingManager: manager.trim(),
        employmentType: employment,
        highestQualification: qualification.trim(),
        previousCompany: previousCompany.trim(),
        previousExperience: previousExperience.trim(),
        skills: skillList,
        agreedSalary: num(agreed),
        salaryFrequency: frequency,
        joiningBonus: num(bonus) || 0,
        otherCompensation: num(otherPay) || 0,
        hiringExpenses: num(cost) || 0,
        offerDate,
        joiningDate,
        employmentStatus,
        ...(probation.trim() ? { probationMonths: num(probation) } : {}),
        ...(notice.trim() ? { noticeDays: num(notice) } : {}),
        notes: notes.trim(),
        ...(photo ? { photo: asFile(photo) } : {}),
        resume: asFile(resume!),
        documents: papers.map(asFile),
      }),
    onSuccess: (r) => {
      setDone(r);
      void qc.invalidateQueries({ queryKey: keys.companyMembers(company) });
    },
    onError: (e) =>
      setTrouble(errorText(e, "The employee could not be saved. Try again: nothing is saved twice.")),
  });

  const attach = async (
    pick: () => Promise<Picked | string | null>,
    put: (p: Picked) => void,
    mb: number,
  ) => {
    const got = await pick();
    if (!got) return;
    if (typeof got === "string") return setTrouble(got);
    if (got.size > mb * 1024 * 1024) return setTrouble(`“${got.name}” is larger than ${mb} MB.`);
    setTrouble(null);
    put(got);
  };

  /* ── Done ──────────────────────────────────────────────────────────── */
  if (done) {
    return (
      <Screen>
        <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
        <KeyboardAwareScrollView contentContainerStyle={{ paddingBottom: space.xxl }}>
          <LargeTitle title={`${fullName.trim()} is hired`} kicker={title ?? "THE POSITION"} />
          <Text style={[t.body, { paddingHorizontal: space.xl }]}>
            The employee is saved
            {done.seatStatus === "Appointed"
              ? " and the position is now Appointed"
              : ", and the position stays Open for the others"}
            . The Founder has been told.
          </Text>
          <View style={[s.sums, { marginHorizontal: space.xl, marginTop: space.lg }]}>
            <Sum label="Deducted from your wallet" value={done.totalCost} />
            {done.walletUsed > 0 ? <Sum label="Of which from unused balance" value={done.walletUsed} /> : null}
            {done.unused > 0 ? <Sum label="Unused budget, free for other hiring" value={done.unused} /> : null}
            <Sum label="Wallet balance" value={done.balanceAfter} strong />
          </View>
          <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
            <Button label="Done" onPress={() => router.back()} />
          </View>
        </KeyboardAwareScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle
          title={step === "check" ? "Check before hiring" : "Register hired employee"}
          kicker={[title, b?.department].filter(Boolean).join(" · ").toUpperCase() || undefined}
        />

        {info.isPending ? (
          <Skeleton rows={6} />
        ) : info.isError ? (
          <ErrorState
            message={errorText(info.error, "The hiring form could not be loaded.")}
            {...errorParts(info.error)}
            onRetry={() => void info.refetch()}
          />
        ) : !b || !money ? null : step === "check" ? (
          <>
            <Text style={[t.body, { paddingHorizontal: space.xl }]}>
              {fullName.trim()} joins as {title ?? "this position"} on {joiningDate}, reporting to {manager.trim()}.
              Agreed salary: {rupees(num(agreed))} {PER[frequency]}.
            </Text>

            <View style={[s.sums, { marginHorizontal: space.xl, marginTop: space.lg }]}>
              <Sum label="Approved budget" value={b.approvedBudget} />
              {b.budgetLeft !== b.approvedBudget ? <Sum label="Still left of it" value={b.budgetLeft} /> : null}
              <Sum label="Salary this budget pays" value={money.salary} />
              <Sum label="Total hiring cost" value={money.total} strong />
              {money.fromBalance > 0 ? <Sum label="Of which from wallet balance" value={money.fromBalance} /> : null}
              <Sum label="Wallet after this" value={money.balanceAfter} />
            </View>

            <Text style={[t.small, { paddingHorizontal: space.xl, marginTop: space.md }]}>
              Confirming creates the employee and deducts {rupees(money.total)} from your wallet. It cannot be undone
              here.
            </Text>

            {trouble ? <Trouble say={trouble} /> : null}

            <View style={{ paddingHorizontal: space.xl, marginTop: space.lg, gap: space.sm }}>
              <Button label="Confirm hiring" loading={save.isPending} onPress={() => save.mutate()} />
              <Button
                variant="quiet"
                label="Back"
                disabled={save.isPending}
                onPress={() => {
                  setStep("details");
                  setTrouble(null);
                }}
              />
            </View>
          </>
        ) : (
          <>
            <Group label="PERSONAL">
              <Field label="FULL NAME" value={fullName} onChangeText={setFullName} maxLength={200} />
              <Field
                label="EMAIL ADDRESS"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={255}
              />
              <Field label="MOBILE NUMBER" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={19} />
              {/* notBefore={null}, or the only birth dates on offer are
                  today and later. The picker defaults to today-or-later
                  because most dates in this app are deadlines; a date of
                  birth is the opposite kind of date. The website puts no
                  floor under any of these three, and neither does the
                  server: the only rule is that joining is not before the
                  offer, which this screen checks itself. */}
              <DateField label="DATE OF BIRTH" value={born} onChange={setBorn} notBefore={null} />

              <Text style={t.label}>GENDER</Text>
              <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
                {(Object.keys(GENDER) as Gender[]).map((k) => (
                  <Chip key={k} small label={GENDER[k]} on={gender === k} onPress={() => setGender(k)} />
                ))}
              </View>

              <Field
                label="PERMANENT ADDRESS"
                value={permanent}
                onChangeText={setPermanent}
                multiline
                maxLength={400}
                style={{ minHeight: 70 }}
              />
              <Field
                label="CURRENT ADDRESS"
                value={current}
                onChangeText={setCurrent}
                multiline
                maxLength={400}
                style={{ minHeight: 70 }}
              />
              <Button
                variant="quiet"
                label="Same as permanent address"
                onPress={() => setCurrent(permanent)}
              />
              <Field label="CITY" value={city} onChangeText={setCity} />
              <Field label="STATE" value={state} onChangeText={setState} />
              <Field label="COUNTRY" value={country} onChangeText={setCountry} />
              <Field label="HOMETOWN (OPTIONAL)" value={hometown} onChangeText={setHometown} />

              <Text style={t.label}>PROFILE PHOTO (OPTIONAL)</Text>
              <Text style={[t.small, { marginTop: 2, marginBottom: space.sm }]}>
                {photo ? photo.name : "JPG, PNG or WebP, up to 2 MB"}
              </Text>
              <Button
                variant="secondary"
                icon="image"
                label={photo ? "Another photo" : "Add a photo"}
                onPress={() => void attach(pickPhoto, setPhoto, 2)}
              />
            </Group>

            <Group label="PROFESSIONAL">
              {b.needsDepartment ? (
                <>
                  <Text style={t.label}>DEPARTMENT</Text>
                  <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
                    {(members.data?.departments ?? []).map((dep) => (
                      <Chip
                        key={dep.id}
                        small
                        label={dep.name}
                        on={departmentId === dep.id}
                        onPress={() => setDepartmentId(dep.id)}
                      />
                    ))}
                  </View>
                </>
              ) : b.department ? (
                <>
                  <Text style={t.label}>DEPARTMENT</Text>
                  <Text style={[t.body, { marginTop: 2, marginBottom: space.md }]}>{b.department}</Text>
                </>
              ) : null}

              <Field label="REPORTING MANAGER" value={manager} onChangeText={setManager} maxLength={200} />

              <Text style={t.label}>EMPLOYMENT TYPE</Text>
              <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
                {(Object.keys(EMPLOYMENT) as EmploymentType[]).map((k) => (
                  <Chip key={k} small label={EMPLOYMENT[k]} on={employment === k} onPress={() => setEmployment(k)} />
                ))}
              </View>

              <Field
                label="HIGHEST QUALIFICATION"
                value={qualification}
                onChangeText={setQualification}
                maxLength={300}
              />
              <Field
                label="PREVIOUS COMPANY (OPTIONAL)"
                value={previousCompany}
                onChangeText={setPreviousCompany}
                maxLength={200}
              />
              <Field
                label="PREVIOUS EXPERIENCE (OPTIONAL)"
                value={previousExperience}
                onChangeText={setPreviousExperience}
                multiline
                maxLength={2000}
                style={{ minHeight: 70 }}
              />
              <Field
                label="SKILLS"
                value={skills}
                onChangeText={setSkills}
                multiline
                maxLength={2000}
                placeholder="Separate them with commas"
              />

              <Text style={t.label}>RESUME / CV</Text>
              <Text style={[t.small, { marginTop: 2, marginBottom: space.sm }]}>
                {resume ? resume.name : "PDF or Word, up to 5 MB"}
              </Text>
              <Button
                variant="secondary"
                icon="clip"
                label={resume ? "Another file" : "Add the resume"}
                onPress={() => void attach(pickDocument, setResume, 5)}
              />

              <View style={{ height: space.md }} />
              <Text style={t.label}>OTHER DOCUMENTS (OPTIONAL)</Text>
              {papers.map((p, i) => (
                <View key={`${p.name}-${i}`} style={s.paper}>
                  <Text style={[t.small, { flex: 1 }]} numberOfLines={1}>
                    {p.name}
                  </Text>
                  <Button
                    variant="quiet"
                    label="Remove"
                    onPress={() => setPapers((xs) => xs.filter((_, j) => j !== i))}
                  />
                </View>
              ))}
              {papers.length < 5 ? (
                <View style={{ marginTop: space.sm }}>
                  <Button
                    variant="secondary"
                    icon="clip"
                    label={papers.length ? "Add another" : "Add documents"}
                    onPress={() => void attach(pickDocument, (p) => setPapers((xs) => [...xs, p]), 5)}
                  />
                  <Text style={[t.small, { marginTop: space.xs }]}>Up to 5 files, 5 MB each.</Text>
                </View>
              ) : null}
            </Group>

            <Group label="JOINING">
              <DateField label="OFFER DATE" value={offerDate} onChange={setOfferDate} notBefore={null} />
              <DateField label="JOINING DATE" value={joiningDate} onChange={setJoiningDate} notBefore={null} />

              <Text style={t.label}>EMPLOYMENT STATUS</Text>
              <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
                {(Object.keys(STATUS) as EmploymentStatus[]).map((k) => (
                  <Chip
                    key={k}
                    small
                    label={STATUS[k]}
                    on={employmentStatus === k}
                    onPress={() => setEmploymentStatus(k)}
                  />
                ))}
              </View>

              <Field
                label="PROBATION, IN MONTHS (OPTIONAL)"
                value={probation}
                onChangeText={setProbation}
                keyboardType="number-pad"
              />
              <Field
                label="NOTICE, IN DAYS (OPTIONAL)"
                value={notice}
                onChangeText={setNotice}
                keyboardType="number-pad"
              />
              <Field
                label="NOTES (OPTIONAL)"
                value={notes}
                onChangeText={setNotes}
                multiline
                maxLength={2000}
                placeholder="Seen by the Founder and this company's managers, not by the employee"
                style={{ minHeight: 70 }}
              />
            </Group>

            <Group label="SALARY AND COST">
              <Field
                label={`ACTUAL AGREED SALARY (₹ ${PER[frequency].toUpperCase()})`}
                value={agreed}
                onChangeText={setAgreed}
                keyboardType="decimal-pad"
              />
              {b.salaryMonths > 1 || frequency === "ANNUALLY" ? (
                <Text style={[t.small, { marginTop: -space.sm, marginBottom: space.md }]}>
                  The budget pays {b.salaryMonths} {b.salaryMonths === 1 ? "month" : "months"}:{" "}
                  {Number.isFinite(money.salary) ? rupees(money.salary) : "—"}
                </Text>
              ) : null}

              <Text style={t.label}>SALARY FREQUENCY</Text>
              <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
                {(Object.keys(FREQUENCY) as SalaryFrequency[]).map((k) => (
                  <Chip key={k} small label={FREQUENCY[k]} on={frequency === k} onPress={() => setFrequency(k)} />
                ))}
              </View>

              <Field
                label="JOINING BONUS (₹) (OPTIONAL)"
                value={bonus}
                onChangeText={setBonus}
                keyboardType="decimal-pad"
              />
              <Field
                label="OTHER PAY (₹) (OPTIONAL)"
                value={otherPay}
                onChangeText={setOtherPay}
                keyboardType="decimal-pad"
              />
              <Field
                label="RECRUITMENT COST (₹) (OPTIONAL)"
                value={cost}
                onChangeText={setCost}
                keyboardType="decimal-pad"
              />
              <Text style={[t.small, { marginTop: -space.sm }]}>
                What you spent to find this person.
                {b.recruitmentBudget > 0 ? ` ${rupees(b.recruitmentBudget)} was planned.` : ""}
              </Text>

              <View style={s.sums}>
                <Sum label="Approved budget" value={b.approvedBudget} />
                {b.budgetLeft !== b.approvedBudget ? <Sum label="Still left of it" value={b.budgetLeft} /> : null}
                <Sum label="Total hiring cost" value={money.total} strong />
                {money.short > 0 ? (
                  <Text style={[t.small, { color: colors.warn, marginTop: space.xs }]}>
                    {rupees(money.short)} more than the money available.
                  </Text>
                ) : null}
              </View>
            </Group>

            {trouble ? <Trouble say={trouble} /> : null}

            <View style={{ paddingHorizontal: space.xl, marginTop: space.lg, gap: space.sm }}>
              <Button
                label="Continue"
                onPress={() => {
                  const bad = wrong();
                  setTrouble(bad);
                  if (!bad) setStep("check");
                }}
              />
              <Button variant="quiet" label="Cancel" onPress={() => router.back()} />
            </View>
          </>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={s.group}>
      <Text style={[t.label, { marginBottom: space.md }]}>{label}</Text>
      {children}
    </View>
  );
}

function Sum({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <View style={[s.sum, strong ? s.sumStrong : null]}>
      <Text style={[t.small, strong ? { color: colors.ink } : null]}>{label}</Text>
      <Text style={[strong ? s.sumValue : t.small, { marginLeft: "auto" }]}>
        {Number.isFinite(value) ? rupees(value) : "—"}
      </Text>
    </View>
  );
}

function Trouble({ say }: { say: string }) {
  return (
    <View style={s.trouble}>
      <Text style={t.small}>{say}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  group: {
    marginHorizontal: space.xl,
    marginTop: space.lg,
    padding: space.md,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
    backgroundColor: colors.surface,
  },
  sums: {
    marginTop: space.sm,
    padding: space.md,
    backgroundColor: colors.wash,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  sum: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 3 },
  sumStrong: { marginTop: 4, paddingTop: space.sm, borderTopWidth: hairline, borderTopColor: colors.line },
  sumValue: { fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink },
  paper: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    marginTop: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderWidth: hairline,
    borderColor: colors.line,
    borderRadius: radius.button,
  },
  trouble: {
    marginHorizontal: space.xl,
    marginTop: space.lg,
    padding: space.sm,
    backgroundColor: colors.warnWash,
    borderWidth: hairline,
    borderColor: colors.warn,
    borderRadius: radius.button,
  },
});
