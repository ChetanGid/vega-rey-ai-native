import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, Field, LargeTitle, Loading, Row, Screen, Section } from "../../../src/components/ui";
import { Sheet } from "../../../src/components/Sheet";
import { Icon } from "../../../src/components/Icon";
import { api, errorText, fmtDay } from "../../../src/lib/api";
import { useAuth } from "../../../src/lib/auth";
import { openText } from "../../../src/lib/attach";
import { useFlash } from "../../../src/lib/flash";
import { keys } from "../../../src/lib/query";
import { colors, radius, space, type as t } from "../../../src/theme";

/* Signing in.
 *
 * Backup codes come first, above the password, and not because they are
 * commoner. "You have none yet" is the only thing on this screen that is
 * already wrong: lose the phone the authenticator lives on with no backup
 * codes and nobody but a leader can let you back in. The password is a thing
 * you might change; this is a thing you have not done. */
export default function Security() {
  const { signOut } = useAuth();
  const say = useFlash();

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [reveal, setReveal] = useState(false);
  const [code, setCode] = useState("");
  const [making, setMaking] = useState(false);
  const [codes, setCodes] = useState<string[] | null>(null);

  const q = useQuery({ queryKey: keys.freelancerMe, queryFn: () => api.freelancerMe().then((r) => r.me) });
  const me = q.data;

  const password = useMutation({
    mutationFn: () => api.freelancerChangePassword(current, next),
    onSuccess: () => {
      say("Password changed");
      setCurrent("");
      setNext("");
    },
    onError: (e) => say(errorText(e, "That did not go through.")),
  });

  const backup = useMutation({
    mutationFn: () => api.freelancerBackupCodes(code.trim()),
    onSuccess: ({ codes: made }) => {
      /* Shown once. The server does not keep them in a readable form, so
         there is no screen that can show them again — hence the sheet stays
         open until they have been saved somewhere. */
      setCodes(made);
      setCode("");
      setMaking(false);
    },
    onError: (e) => say(errorText(e, "That code did not work.")),
  });

  if (!me) return <Screen><Loading /></Screen>;

  return (
    <Screen>
      <Stack.Screen options={{ headerShown: true, title: "", headerBackTitle: "Back" }} />
      <KeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: space.xxl }}
        keyboardShouldPersistTaps="handled"
        bottomOffset={24}
      >
        <LargeTitle title="Signing in" kicker="YOUR PROFILE" />

        <View style={{ paddingHorizontal: space.xl, marginTop: space.md }}>
          <View style={{ padding: space.md, backgroundColor: colors.warnWash, borderRadius: radius.card }}>
            <Text style={[t.label, { color: colors.warn }]}>BACKUP CODES</Text>
            <Text style={[t.small, { marginTop: 4, color: colors.ink }]}>
              Lose the phone your authenticator is on and only a leader can let you back in. Make a set now — each one
              works once, and a new set makes the old ones useless.
            </Text>
            <View style={{ marginTop: space.md }}>
              <Button label="Make backup codes" disabled={!me.mfaEnabled} onPress={() => setMaking(true)} />
            </View>
            {me.mfaEnabled ? null : (
              <Text style={[t.small, { marginTop: space.sm, color: colors.warn }]}>
                Set up your authenticator first.
              </Text>
            )}
          </View>
        </View>

        <Section label="YOUR PASSWORD">
          <View style={{ paddingHorizontal: space.xl, paddingTop: space.md }}>
            <View>
              <Field
                label="CURRENT PASSWORD"
                value={current}
                onChangeText={setCurrent}
                secureTextEntry={!reveal}
                autoCapitalize="none"
                textContentType="password"
              />
              <Pressable
                onPress={() => setReveal((r) => !r)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={reveal ? "Hide passwords" : "Show passwords"}
                style={{ position: "absolute", right: space.md, top: 30 }}
              >
                <Icon name={reveal ? "eyeOff" : "eye"} size={20} color={colors.dim} />
              </Pressable>
            </View>
            <View style={{ marginTop: -space.md, marginBottom: space.lg }}>
              <Field
                label="NEW PASSWORD"
                value={next}
                onChangeText={setNext}
                secureTextEntry={!reveal}
                autoCapitalize="none"
                textContentType="newPassword"
                style={{ marginBottom: 0 }}
              />
              <Text style={[t.small, { marginTop: 6 }]}>Six characters at the least.</Text>
            </View>
            <Button
              variant="secondary"
              label="Change it"
              loading={password.isPending}
              disabled={current.length === 0 || next.length < 6}
              onPress={() => password.mutate()}
            />
          </View>
        </Section>

        <Section label="SECOND FACTOR">
          <Row
            first
            title={me.mfaEnabled ? "Authenticator app" : "Not set up"}
            meta={me.mfaEnabled ? "Only a leader can reset it" : "Your account cannot be approved without it"}
            right={me.mfaEnabled ? <Icon name="tick" size={20} color={colors.ok} /> : null}
          />
          <Row title={me.email ?? "No email"} meta="You sign in with this" />
          {me.lastSeenAt ? <Row title={fmtDay(me.lastSeenAt)} meta="Last seen" /> : null}
        </Section>

        <View style={{ paddingHorizontal: space.xl, marginTop: space.xl }}>
          <Button variant="secondary" label="Sign out" onPress={() => void signOut()} />
        </View>
      </KeyboardAwareScrollView>

      {making ? (
        <Sheet
          visible
          onClose={backup.isPending ? () => undefined : () => setMaking(false)}
          locked={backup.isPending}
          title="Make backup codes"
          subtitle="This makes any old ones useless"
        >
          <Text style={[t.small, { marginBottom: space.lg }]}>
            Type what your authenticator shows right now.
          </Text>
          <Field
            label="THE 6-DIGIT CODE"
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            autoFocus
            maxLength={6}
            placeholder="123456"
            style={{ marginBottom: space.lg, fontFamily: "Fraunces_500Medium", fontSize: 21, letterSpacing: 4 }}
          />
          <Button
            label="Make them"
            loading={backup.isPending}
            disabled={!/^\d{6}$/.test(code)}
            onPress={() => backup.mutate()}
          />
        </Sheet>
      ) : null}

      {codes ? (
        <Sheet visible onClose={() => setCodes(null)} title="Your backup codes" subtitle="Shown once, and never again">
          <View style={{ padding: space.md, backgroundColor: colors.surface, borderRadius: radius.card, marginBottom: space.lg }}>
            {codes.map((c) => (
              <Text key={c} style={[t.mono, { color: colors.ink, fontSize: 15, lineHeight: 24 }]} selectable>
                {c}
              </Text>
            ))}
          </View>
          <Text style={[t.small, { marginBottom: space.lg }]}>
            Keep them somewhere that is not this phone. Each works once.
          </Text>
          <Button
            label="Save them to a file"
            onPress={() => void openText("vega-rey-backup-codes.txt", "text/plain", codes.join("\n"))}
          />
          <View style={{ height: space.md }} />
          <Button variant="secondary" label="I have kept them" onPress={() => setCodes(null)} />
        </Sheet>
      ) : null}
    </Screen>
  );
}
