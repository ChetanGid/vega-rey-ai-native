import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button, Field, LargeTitle, Screen } from "../../../src/components/ui";
import { Chip, chipRow } from "../../../src/components/Sheet";
import { rupees } from "../../../src/components/Hiring";
import { api, errorText, type EmploymentType, type SalaryFrequency, type WorkMode } from "../../../src/lib/api";
import { keys } from "../../../src/lib/query";
import { colors, fonts, hairline, radius, space, type as t } from "../../../src/theme";

/* Asking for somebody to be hired.
 *
 * Long, and it has to be: the Founder approves a budget off the back of it,
 * and a request that leaves out what the job pays is a request nobody can
 * decide on. The web puts it in a wide modal with four boxed groups; here it
 * is one column of the same four, because a phone has one column.
 *
 * Everything is checked here before it is sent. Not to be clever — the server
 * checks it all again — but because a twenty-field form that fails on the
 * server comes back as one sentence with no idea which field it meant.
 */

const EMPLOYMENT: Record<EmploymentType, string> = {
  PERMANENT: "Permanent",
  CONTRACT: "Contract",
  PART_TIME: "Part-time",
};
const WORK: Record<WorkMode, string> = { OFFICE: "Office", HYBRID: "Hybrid", REMOTE: "Remote" };
const FREQUENCY: Record<SalaryFrequency, string> = { MONTHLY: "Monthly", ANNUALLY: "Annually" };
const PER: Record<SalaryFrequency, string> = { MONTHLY: "a month", ANNUALLY: "a year" };

const num = (v: string) => (v.trim() === "" ? NaN : Number(v));
const paise = (n: number) => Math.round(n * 100) / 100;

export default function HireRequest() {
  const { company, seat, title } = useLocalSearchParams<{ company: string; seat: string; title?: string }>();
  const qc = useQueryClient();

  const [jobTitle, setJobTitle] = useState(title ?? "");
  const [manager, setManager] = useState("");
  const [headcount, setHeadcount] = useState("1");
  const [employment, setEmployment] = useState<EmploymentType>("PERMANENT");
  const [mode, setMode] = useState<WorkMode>("OFFICE");
  const [summary, setSummary] = useState("");
  const [duties, setDuties] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [experience, setExperience] = useState("");
  const [skills, setSkills] = useState("");
  const [expertise, setExpertise] = useState("");
  const [industry, setIndustry] = useState("");
  const [other, setOther] = useState("");
  const [frequency, setFrequency] = useState<SalaryFrequency>("MONTHLY");
  const [proposed, setProposed] = useState("");
  const [salaryMin, setSalaryMin] = useState("");
  const [salaryMax, setSalaryMax] = useState("");
  const [benefits, setBenefits] = useState("");
  const [months, setMonths] = useState("1");
  const [recruitment, setRecruitment] = useState("0");
  const [extras, setExtras] = useState("0");
  const [trouble, setTrouble] = useState<string | null>(null);

  const skillList = useMemo(
    () => [...new Set(skills.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))],
    [skills],
  );

  /* The budget, worked out as you type. An annual salary is divided down to a
     month before it is multiplied by the months the budget covers, which is
     the one sum people get wrong by a factor of twelve. */
  const sums = useMemo(() => {
    const per = frequency === "ANNUALLY" ? 12 : 1;
    const everyMonth = paise((num(proposed) * num(headcount)) / per);
    const salary = paise(everyMonth * num(months));
    const oneTime = paise((num(recruitment) || 0) + (num(extras) || 0));
    return { everyMonth, salary, oneTime, total: paise(salary + oneTime) };
  }, [frequency, proposed, headcount, months, recruitment, extras]);

  /** Everything the server would send back as one unhelpful sentence. */
  function wrong(): string | null {
    if ([jobTitle, manager, summary, duties, qualifications, experience].some((x) => !x.trim()) || !skillList.length)
      return "Fill in every field that is not marked optional.";
    if (!(num(headcount) >= 1 && Number.isInteger(num(headcount))))
      return "Number of employees must be a whole number, 1 or more.";
    if (![proposed, salaryMin, salaryMax].every((x) => num(x) > 0))
      return "Enter the minimum, maximum and proposed salary.";
    if (num(salaryMin) > num(salaryMax)) return "Maximum salary must not be less than the minimum.";
    if (num(proposed) < num(salaryMin) || num(proposed) > num(salaryMax))
      return "Proposed salary must be between the minimum and the maximum.";
    if (!(num(months) >= 1 && num(months) <= 36 && Number.isInteger(num(months))))
      return "Months of salary must be a whole number from 1 to 36.";
    return null;
  }

  const send = useMutation({
    mutationFn: () =>
      api.requestHire(company, seat, {
        jobTitle: jobTitle.trim(),
        reportingManager: manager.trim(),
        headcount: num(headcount),
        employmentType: employment,
        workMode: mode,
        summary: summary.trim(),
        responsibilities: duties.trim(),
        qualifications: qualifications.trim(),
        experience: experience.trim(),
        skills: skillList,
        expertise: expertise.trim(),
        industryExperience: industry.trim(),
        otherCriteria: other.trim(),
        salaryFrequency: frequency,
        salaryMin: num(salaryMin),
        salaryMax: num(salaryMax),
        proposedSalary: num(proposed),
        benefits: benefits.trim(),
        budgetMonths: num(months),
        recruitmentExpenses: num(recruitment) || 0,
        otherExpenses: num(extras) || 0,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.companyMembers(company) });
      router.back();
    },
    onError: (e) => setTrouble(errorText(e, "The hiring request could not be sent.")),
  });

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title="Hiring request" kicker="THE FOUNDER APPROVES IT AND ITS BUDGET" />

        <Group label="POSITION">
          <Field label="JOB TITLE" value={jobTitle} onChangeText={setJobTitle} maxLength={200} />
          <Field label="REPORTING MANAGER" value={manager} onChangeText={setManager} maxLength={200} />

          <Text style={t.label}>EMPLOYMENT TYPE</Text>
          <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
            {(Object.keys(EMPLOYMENT) as EmploymentType[]).map((k) => (
              <Chip key={k} small label={EMPLOYMENT[k]} on={employment === k} onPress={() => setEmployment(k)} />
            ))}
          </View>

          <Text style={t.label}>WORK LOCATION</Text>
          <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
            {(Object.keys(WORK) as WorkMode[]).map((k) => (
              <Chip key={k} small label={WORK[k]} on={mode === k} onPress={() => setMode(k)} />
            ))}
          </View>

          <Field
            label="NUMBER OF EMPLOYEES"
            value={headcount}
            onChangeText={setHeadcount}
            keyboardType="number-pad"
          />
          <Field
            label="JOB DESCRIPTION"
            value={summary}
            onChangeText={setSummary}
            multiline
            maxLength={2000}
            style={{ minHeight: 80 }}
          />
          <Field
            label="JOB RESPONSIBILITIES"
            value={duties}
            onChangeText={setDuties}
            multiline
            maxLength={4000}
            style={{ minHeight: 100 }}
          />
        </Group>

        <Group label="WHO YOU NEED">
          <Field
            label="REQUIRED QUALIFICATIONS"
            value={qualifications}
            onChangeText={setQualifications}
            multiline
            maxLength={2000}
            style={{ minHeight: 80 }}
          />
          <Field
            label="REQUIRED EXPERIENCE"
            value={experience}
            onChangeText={setExperience}
            maxLength={1000}
            placeholder="For example: 3 to 5 years"
          />
          <Field
            label="REQUIRED SKILLS"
            value={skills}
            onChangeText={setSkills}
            multiline
            maxLength={2000}
            placeholder="Separate them with commas"
          />
          <Field
            label="EXPERTISE (OPTIONAL)"
            value={expertise}
            onChangeText={setExpertise}
            multiline
            maxLength={2000}
          />
          <Field
            label="PREFERRED INDUSTRY EXPERIENCE (OPTIONAL)"
            value={industry}
            onChangeText={setIndustry}
            maxLength={1000}
          />
          <Field
            label="OTHER SELECTION CRITERIA (OPTIONAL)"
            value={other}
            onChangeText={setOther}
            maxLength={2000}
          />
        </Group>

        <Group label="SALARY PER EMPLOYEE">
          <Text style={t.label}>SALARY FREQUENCY</Text>
          <View style={[chipRow, { marginTop: space.sm, marginBottom: space.md }]}>
            {(Object.keys(FREQUENCY) as SalaryFrequency[]).map((k) => (
              <Chip key={k} small label={FREQUENCY[k]} on={frequency === k} onPress={() => setFrequency(k)} />
            ))}
          </View>
          <Field
            label={`PROPOSED SALARY (₹ ${PER[frequency].toUpperCase()})`}
            value={proposed}
            onChangeText={setProposed}
            keyboardType="decimal-pad"
          />
          <Field label="MINIMUM SALARY (₹)" value={salaryMin} onChangeText={setSalaryMin} keyboardType="decimal-pad" />
          <Field label="MAXIMUM SALARY (₹)" value={salaryMax} onChangeText={setSalaryMax} keyboardType="decimal-pad" />
          <Field
            label="BENEFITS (OPTIONAL)"
            value={benefits}
            onChangeText={setBenefits}
            multiline
            maxLength={2000}
            placeholder="Described only — put their cost under other costs"
          />
        </Group>

        <Group label="HIRING BUDGET">
          <Field
            label="MONTHS OF SALARY"
            value={months}
            onChangeText={setMonths}
            keyboardType="number-pad"
          />
          <Field
            label="RECRUITMENT (₹)"
            value={recruitment}
            onChangeText={setRecruitment}
            keyboardType="decimal-pad"
          />
          <Field label="OTHER COSTS (₹)" value={extras} onChangeText={setExtras} keyboardType="decimal-pad" />

          <View style={s.sums}>
            <Text style={t.label}>RECURRING SALARY</Text>
            <Sum
              label={`Every month, for ${Number.isFinite(num(headcount)) ? `${num(headcount)} ${num(headcount) === 1 ? "employee" : "employees"}` : "all employees"}`}
              value={sums.everyMonth}
            />
            <Sum
              label={`Budget for ${Number.isFinite(num(months)) ? `${num(months)} ${num(months) === 1 ? "month" : "months"}` : "the months"}`}
              value={sums.salary}
            />
            <Text style={[t.label, { marginTop: space.sm }]}>ONE-TIME COSTS</Text>
            <Sum label="Recruitment expenses" value={num(recruitment) || 0} />
            <Sum label="Other hiring expenses" value={num(extras) || 0} />
            <Sum label="Total requested budget" value={sums.total} strong />
          </View>
        </Group>

        {trouble ? (
          <View style={s.trouble}>
            <Text style={t.small}>{trouble}</Text>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: space.xl, marginTop: space.lg, gap: space.sm }}>
          <Button
            label="Send to the Founder"
            loading={send.isPending}
            onPress={() => {
              const bad = wrong();
              if (bad) return setTrouble(bad);
              setTrouble(null);
              send.mutate();
            }}
          />
          <Button variant="quiet" label="Cancel" disabled={send.isPending} onPress={() => router.back()} />
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}

/** One of the form's four boxes. */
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
