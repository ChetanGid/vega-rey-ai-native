import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Redirect, Stack, router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, ErrorState, errorParts, Field, LargeTitle, Row, Screen, Section, Skeleton } from "../src/components/ui";
import { Chip, chipRow } from "../src/components/Sheet";
import { api, errorText } from "../src/lib/api";
import { keys } from "../src/lib/query";
import { colors, radius, space, type as t } from "../src/theme";

/* What the account is for.
 *
 * Asked once, after signing up, so answers can fit the person: somebody
 * using this for work wants different replies from somebody who isn't, and
 * an organization's answers should know what the organization does.
 *
 * Skippable, and skipping is a real answer the server records — `onboarded`
 * goes true either way, so nobody is asked twice. A screen that asks again
 * after being dismissed is worse than one that never asked.
 *
 * Two steps, and which two depends on the kind of account. A personal
 * account is asked how it will be used and then, only if that is work, what
 * kind. An organization is asked what it works in, then what to help with.
 */
export default function Welcome() {
  const qc = useQueryClient();
  const [step, setStep] = useState(0);
  const [usage, setUsage] = useState<"work" | "general" | null>(null);
  const [workKind, setWorkKind] = useState<string | null>(null);
  const [fields, setFields] = useState<string[]>([]);
  const [focus, setFocus] = useState<string[]>([]);
  const [own, setOwn] = useState("");

  const account = useQuery({ queryKey: keys.myAccount, queryFn: () => api.myAccount() });
  const profile = account.data?.profile;
  const options = account.data?.options;
  const personal = profile?.kind === "PERSONAL";

  const save = useMutation({
    mutationFn: (skip: boolean) =>
      skip
        ? api.updateAccount({ skip: true })
        : personal
          ? api.updateAccount({ usage, workKind: usage === "work" ? workKind : null })
          : api.updateAccount({ fields, focusAreas: focus }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.myAccount });
      router.replace("/");
    },
  });

  /* Coming back to change an answer — from More, long after signing up —
     should show what is on file, not an empty form that would blank it. Once
     only: after that the fields are the person's to edit. */
  const seeded = useRef(false);
  useEffect(() => {
    if (seeded.current || !profile) return;
    seeded.current = true;
    setUsage(profile.usage);
    setWorkKind(profile.workKind);
    setFields(profile.fields);
    setFocus(profile.focusAreas);
  }, [profile]);

  const addOwn = () => {
    const v = own.trim();
    if (!v) return;
    // Their own words go in the same list as the offered ones; the server
    // takes free text here.
    if (personal) setWorkKind(v);
    else if (!focus.includes(v)) setFocus((f) => [...f, v]);
    setOwn("");
  };

  const toggle = (list: string[], set: (v: string[]) => void, key: string) =>
    set(list.includes(key) ? list.filter((x) => x !== key) : [...list, key]);

  /* No profile means this account has nothing to ask about — a freelancer, or
     a seat made for someone by a leader. Straight through to the gate rather
     than a screen with one working button on it. */
  if (account.isSuccess && !profile) return <Redirect href="/" />;

  const title = !profile
    ? "Welcome"
    : personal
      ? step === 0
        ? "How will you use Vega Rey?"
        : "What kind of work?"
      : step === 0
        ? "What does your organization work in?"
        : "What should Vega Rey help with?";

  // Step 0 of a personal account is answerable with one tap, and "general"
  // ends it there: there is no second question to ask.
  const canGo = !profile ? false : personal ? (step === 0 ? usage !== null : true) : step === 0 ? fields.length > 0 : true;
  const last = personal ? (usage === "general" ? step === 0 : step === 1) : step === 1;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: false }} />
      <KeyboardAwareScrollView contentContainerStyle={{ paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled" bottomOffset={24}>
        {account.isPending ? (
          <Skeleton rows={4} right={false} />
        ) : account.isError ? (
          <ErrorState message={errorText(account.error)} {...errorParts(account.error)} onRetry={() => void account.refetch()} />
        ) : (
          <>
            <LargeTitle title={title} kicker={`STEP ${step + 1} OF ${personal && usage === "general" ? 1 : 2}`} />
            <Text style={[t.small, { paddingHorizontal: space.xl }]}>
              This only shapes how answers are written. You can skip it.
            </Text>

            {personal && step === 0 ? (
              <Section label="PICK ONE">
                <Row first title="For work" meta="Answers lean practical, and know your trade" right={<Dot on={usage === "work"} />} onPress={() => setUsage("work")} />
                <Row title="For everything else" meta="Answers stay general" right={<Dot on={usage === "general"} />} onPress={() => setUsage("general")} />
              </Section>
            ) : null}

            {personal && step === 1 ? (
              <>
                <View style={[chipRow, { paddingHorizontal: space.xl, paddingTop: space.lg }]}>
                  {(options?.workKinds ?? []).map((k) => (
                    <Chip key={k.key} small label={k.label} on={workKind === k.key} onPress={() => setWorkKind(k.key)} />
                  ))}
                </View>
                <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg }}>
                  <Field label="OR SAY IT YOURSELF" value={own} onChangeText={setOwn} placeholder="What you do" onSubmitEditing={addOwn} returnKeyType="done" />
                  {workKind && !(options?.workKinds ?? []).some((k) => k.key === workKind) ? (
                    <Text style={[t.small, { marginTop: -space.sm }]}>Using “{workKind}”.</Text>
                  ) : null}
                </View>
              </>
            ) : null}

            {!personal && step === 0 ? (
              <View style={[chipRow, { paddingHorizontal: space.xl, paddingTop: space.lg }]}>
                {(options?.fields ?? []).map((f) => (
                  <Chip key={f.key} small label={f.label} on={fields.includes(f.key)} onPress={() => toggle(fields, setFields, f.key)} />
                ))}
              </View>
            ) : null}

            {!personal && step === 1 ? (
              <>
                <View style={[chipRow, { paddingHorizontal: space.xl, paddingTop: space.lg }]}>
                  {focus.map((f) => (
                    <Chip key={f} small label={f} on onPress={() => toggle(focus, setFocus, f)} />
                  ))}
                </View>
                <View style={{ paddingHorizontal: space.xl, paddingTop: space.lg }}>
                  <Field label="ADD ONE" value={own} onChangeText={setOwn} placeholder="Hiring, invoices, customer email…" onSubmitEditing={addOwn} returnKeyType="done" />
                  <Button variant="secondary" label="Add it" disabled={!own.trim()} onPress={addOwn} />
                </View>
              </>
            ) : null}

            <View style={{ paddingHorizontal: space.xl, marginTop: space.xl, gap: space.sm }}>
              {last ? (
                <Button label="Done" loading={save.isPending} disabled={!canGo} onPress={() => save.mutate(false)} />
              ) : (
                <Button label="Next" disabled={!canGo} onPress={() => setStep(1)} />
              )}
              {step === 1 ? <Button variant="secondary" label="Back" onPress={() => setStep(0)} /> : null}
              <Button variant="quiet" label="Skip this" loading={save.isPending} onPress={() => save.mutate(true)} />
            </View>
          </>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

function Dot({ on }: { on: boolean }) {
  return (
    <View style={{ width: 22, height: 22, borderRadius: radius.pill, borderWidth: 1.5, borderColor: on ? colors.accent : colors.line, alignItems: "center", justifyContent: "center" }}>
      {on ? <View style={{ width: 10, height: 10, borderRadius: radius.pill, backgroundColor: colors.accent }} /> : null}
    </View>
  );
}
