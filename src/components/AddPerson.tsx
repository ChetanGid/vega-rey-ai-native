import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Button, Pill } from "./ui";
import { Sheet, sheetInput } from "./Sheet";
import { errorText, type Person } from "../lib/api";
import { useFlash } from "../lib/flash";
import { useDesignations, usePeopleActions, useStructure } from "../lib/org";
import { colors, fonts, hairline, space, type as t } from "../theme";

/* Workflow 12, steps 2 and 3 — creating someone who can sign in.
 *
 * Two steps, because they are two different kinds of decision. The first is
 * identity: a login id, not an email, is who they are, and the first password
 * is temporary by design — the server sets mustChangePassword and the app
 * already blocks the rest of itself on it (workflow 4).
 *
 * The second is power. Rank is what the approval rules compare, so picking a
 * designation quietly decides who can approve whose work, and the department
 * decides whose wallet their requests spend from. Both are said out loud
 * rather than left as two dropdowns. */
export function AddPerson({
  visible,
  onClose,
  onAdded,
  companyId,
}: {
  visible: boolean;
  onClose: () => void;
  onAdded: (p: Person) => void;
  /** Another company than my own. The departments and designations offered
   *  must be that company's, or the new person lands in a team the company
   *  does not have. */
  companyId?: string;
}) {
  const { add } = usePeopleActions(companyId);
  const say = useFlash();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      locked={add.isPending}
      title="New employee"
      subtitle="They will be able to sign in straight away"
    >
      {visible ? (
        <Body
          companyId={companyId}
          busy={add.isPending}
          error={add.isError ? errorText(add.error) : null}
          onCancel={onClose}
          onCreate={(body) =>
            add.mutate(body, {
              onSuccess: (r) => {
                say(`${r.employee.fullName} can sign in now`, {
                  action: { label: "Open", onPress: () => router.push({ pathname: "/person/[id]", params: { id: r.employee.id } }) },
                });
                onAdded(r.employee);
                onClose();
              },
            })
          }
        />
      ) : null}
    </Sheet>
  );
}

function Body({
  busy,
  error,
  onCreate,
  onCancel,
  companyId,
}: {
  busy: boolean;
  error: string | null;
  companyId?: string;
  onCreate: (b: {
    loginId: string;
    fullName: string;
    password: string;
    primaryDepartmentId: string;
    designationId: string;
    email?: string;
  }) => void;
  onCancel: () => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [designationId, setDesignationId] = useState("");
  const [departmentId, setDepartmentId] = useState("");

  const { designations } = useDesignations(companyId);
  const { departments } = useStructure(companyId);

  /* The three server rules, checked here so the button explains itself:
     a name, a login id of two or more, a password of six or more. */
  const step1 = fullName.trim().length >= 1 && loginId.trim().length >= 2 && password.length >= 6;
  const step2 = !!designationId && !!departmentId;

  if (step === 1) {
    return (
      <View>
        <Text style={[t.label, { marginBottom: 6 }]}>Full name</Text>
        <TextInput
          value={fullName}
          onChangeText={setFullName}
          placeholder="Ananya Rao"
          placeholderTextColor={colors.dim}
          editable={!busy}
          style={sheetInput}
        />

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Login ID</Text>
        <TextInput
          value={loginId}
          onChangeText={(v) => setLoginId(v.toLowerCase().replace(/\s/g, ""))}
          placeholder="ananya"
          placeholderTextColor={colors.dim}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          style={st.line}
        />
        <Text style={[t.small, { marginTop: 6 }]}>They sign in with this, not an email.</Text>

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>First password</Text>
        <TextInput
          value={password}
          onChangeText={setPassword}
          placeholder="At least 6 characters"
          placeholderTextColor={colors.dim}
          autoCapitalize="none"
          editable={!busy}
          style={st.line}
        />
        <Text style={[t.small, { marginTop: 6 }]}>
          Temporary by design: they are asked to change it the first time they sign in.
        </Text>

        <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Email (optional)</Text>
        <TextInput
          value={email}
          onChangeText={setEmail}
          placeholder="ananya@example.com"
          placeholderTextColor={colors.dim}
          autoCapitalize="none"
          keyboardType="email-address"
          editable={!busy}
          style={st.line}
        />

        <View style={{ marginTop: space.lg, gap: space.sm }}>
          <Button label="Next" disabled={!step1} onPress={() => setStep(2)} />
          <Button variant="quiet" label="Cancel" onPress={onCancel} />
        </View>
      </View>
    );
  }

  return (
    <View>
      <Text style={[t.small, { marginBottom: space.sm }]}>Step 2 of 2 · {fullName.trim()}</Text>

      <Text style={[t.label, { marginBottom: 6 }]}>Designation</Text>
      <ScrollView style={st.picker} nestedScrollEnabled>
        {designations.map((d) => (
          <Pressable
            key={d.id}
            onPress={() => setDesignationId(d.id)}
            disabled={busy}
            style={[st.option, designationId === d.id ? st.optionOn : null]}
            accessibilityRole="radio"
            accessibilityState={{ selected: designationId === d.id }}
          >
            <View style={{ flex: 1 }}>
              <Text style={[t.body, designationId === d.id ? { fontFamily: fonts.bodySemi } : null]}>
                {d.name}
              </Text>
              <Text style={t.small}>Rank {d.rank}</Text>
            </View>
            {designationId === d.id ? <Pill label="Chosen" tone="accent" /> : null}
          </Pressable>
        ))}
      </ScrollView>
      {/* Worth saying plainly: this is the field people get wrong. */}
      <Text style={[t.small, { marginTop: 6 }]}>
        Rank is what decides who can approve whose work. It is not a job title — picking the wrong
        one quietly changes who sees what.
      </Text>

      <Text style={[t.label, { marginTop: space.lg, marginBottom: 6 }]}>Main department</Text>
      <ScrollView style={st.picker} nestedScrollEnabled>
        {departments.map((d) => (
          <Pressable
            key={d.id}
            onPress={() => setDepartmentId(d.id)}
            disabled={busy}
            style={[st.option, departmentId === d.id ? st.optionOn : null]}
            accessibilityRole="radio"
            accessibilityState={{ selected: departmentId === d.id }}
          >
            <View style={{ flex: 1 }}>
              <Text style={[t.body, departmentId === d.id ? { fontFamily: fonts.bodySemi } : null]}>
                {d.name}
              </Text>
              <Text style={t.small}>
                {[d.parent, `${d.people} ${d.people === 1 ? "person" : "people"}`]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </View>
            {departmentId === d.id ? <Pill label="Chosen" tone="accent" /> : null}
          </Pressable>
        ))}
      </ScrollView>
      <Text style={[t.small, { marginTop: 6 }]}>
        Their requests spend from this department&rsquo;s wallet.
      </Text>

      {error ? (
        <Text style={[t.small, { color: colors.accent, marginTop: space.sm }]}>{error}</Text>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        <Button
          label="Create"
          disabled={!step2}
          loading={busy}
          onPress={() =>
            onCreate({
              loginId: loginId.trim(),
              fullName: fullName.trim(),
              password,
              primaryDepartmentId: departmentId,
              designationId,
              ...(email.trim() ? { email: email.trim() } : {}),
            })
          }
        />
        <Button variant="quiet" label="Back" onPress={() => setStep(1)} />
      </View>
    </View>
  );
}

const st = {
  line: {
    borderWidth: hairline,
    borderColor: colors.line,
    padding: space.md,
    fontFamily: fonts.body,
    fontSize: 15,
    color: colors.ink,
  },
  picker: {
    maxHeight: 190,
    borderWidth: hairline,
    borderColor: colors.line,
  },
  option: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: space.sm,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderBottomWidth: hairline,
    borderBottomColor: colors.line,
  },
  optionOn: { backgroundColor: colors.wash },
};
